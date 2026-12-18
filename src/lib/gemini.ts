import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { connectDB } from "./mongodb";
import { AISettings, IAISettings } from "@/models/AISettings";
import { Post } from "@/models/Post";
import { Topic } from "@/models/Topic";
import { logActivity } from "./activity";
import {
    generateWithGeminiRetry,
    isGeminiQuotaError,
    sanitizeGeminiErrorText,
} from "./gemini-quota";
import { resolveTopicForGeneration } from "./topic-selection";
import type { DayOfWeek, TopicSelectionMode } from "./topic-constants";

const generatedPostSchema = z.object({
  title: z.string().min(8).max(140),
  topic: z.string().min(4).max(120),
  category: z.string().min(2),
  caption: z.string().min(60).max(2200),
  hashtags: z.array(z.string().min(2)).min(1).max(15),
  imagePrompt: z.string().min(20).max(700),
});

export type GeneratedPostPayload = z.infer<typeof generatedPostSchema> & {
  sourceUrls: string[];
  isEvergreen: boolean;
  selectedTopicId?: string;
  topicSelectionMode: TopicSelectionMode;
  selectionDay?: DayOfWeek;
};

const EMOJI_PATTERN =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/u;

function isValidTitle(title: string): boolean {
  const wordCount = title.trim().split(/\s+/).filter(Boolean).length;
  return (
    wordCount >= 6 &&
    wordCount <= 14 &&
    !title.includes("#") &&
    !EMOJI_PATTERN.test(title)
  );
}

function normalizeGeneratedPayload(
  parsedJson: unknown
): z.infer<typeof generatedPostSchema> {
  const validated = generatedPostSchema.parse(parsedJson);

  let title = validated.title.trim().replace(/\s+/g, " ");
  if (!isValidTitle(title)) {
    // Keep generation resilient: fall back to the topic when the model ignores title rules.
    title = validated.topic.trim().replace(/\s+/g, " ");
  }

  let caption = validated.caption.trim();
  if (caption.toLowerCase().startsWith(title.toLowerCase())) {
    caption = caption.slice(title.length).trim().replace(/^[,:;.\-\s]+/, "");
  }

  return { ...validated, title, caption };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
  }
  return new GoogleGenAI({ apiKey });
}

export async function getAISettings(): Promise<IAISettings> {
  await connectDB();
  let settings = await AISettings.findOne();
  if (!settings) {
    settings = await AISettings.create({});
  }
  return settings;
}

function extractJsonFromText(raw: string): unknown {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error("Gemini response did not contain a valid JSON object.");
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

function normalizeHashtags(tags: string[], maxCount: number): string[] {
  const normalized = tags
    .map((t) => t.trim().replace(/\s+/g, ""))
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`));
  return Array.from(new Set(normalized)).slice(0, maxCount);
}

export async function generateTechPostWithGemini(options?: {
  category?: string;
  customTopic?: string;
  timeZone?: string;
}): Promise<GeneratedPostPayload> {
  await connectDB();
  const settings = await getAISettings();
  const ai = getGeminiClient();

  const topicSelection = await resolveTopicForGeneration({
    category: options?.category,
    customTopic: options?.customTopic,
    timeZone: options?.timeZone,
  });
  const selectedCategory = topicSelection.category;

  // Gather recent & excluded topics to prevent repetition
  const [recentPosts, blockedOrUsedTopics, availableTopics] = await Promise.all([
    Post.find()
      .sort({ createdAt: -1 })
      .limit(30)
      .select("topic title")
      .lean(),
    Topic.find({ status: { $in: ["used", "excluded"] } })
      .limit(100)
      .select("title")
      .lean(),
    Topic.find({ status: "available", category: selectedCategory })
      .limit(10)
      .select("title")
      .lean(),
  ]);

  const effectiveCustomTopic = options?.customTopic || topicSelection.customTopic;
  const avoidList = Array.from(
    new Set(
      [
        ...recentPosts.map((p) => p.topic),
        ...recentPosts.map((p) => p.title),
        ...blockedOrUsedTopics.map((t) => t.title),
      ].filter(Boolean)
    )
  )
    .filter(
      (item) =>
        !effectiveCustomTopic ||
        item.toLowerCase() !== effectiveCustomTopic.toLowerCase()
    )
    .slice(0, 40);

  const lengthGuide =
    settings.captionLength === "short"
      ? "60-110 words"
      : settings.captionLength === "long"
      ? "180-260 words"
      : "110-170 words";

  const topicInstruction = effectiveCustomTopic
    ? `Focus specifically on this topic: "${effectiveCustomTopic}".`
    : availableTopics.length > 0
    ? `You may pick one of these queued topics if relevant: ${availableTopics
        .map((t) => `"${t.title}"`)
        .join(", ")}, or research a fresh current topic in "${selectedCategory}".`
    : `Research a current, interesting, and verifiable topic in the category "${selectedCategory}".`;

  let sourceUrls: string[] = [];
  let isEvergreen = false;
  let researchSummary = "";

  // Step 1: Web Research with Google Search Grounding (if enabled)
  if (settings.useWebResearch) {
    try {
      const researchPrompt = `
You are a senior technology researcher for "Daily Tech AI".
${topicInstruction}

Avoid these previously covered or excluded topics:
${avoidList.length > 0 ? avoidList.map((t) => `- ${t}`).join("\n") : "- None"}

Find a real, verifiable, and engaging technology story or insight.
Summarize the verified facts clearly in 4-6 bullet points. Do NOT invent any statistics or unverified claims.
If no reliable current news can be verified, state "FALLBACK_EVERGREEN" and provide an evergreen educational technology topic summary instead.
`;

      const researchResponse = await generateWithGeminiRetry(
        "research",
        () =>
          ai.models.generateContent({
            model: settings.textModel,
            contents: researchPrompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
          }),
        { maxRetries: 1 }
      );

      researchSummary = researchResponse.text ?? "";

      const chunks =
        researchResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ??
        [];
      sourceUrls = Array.from(
        new Set(
          chunks
            .map((c) => c.web?.uri)
            .filter((uri): uri is string => Boolean(uri && uri.startsWith("http")))
        )
      ).slice(0, 5);

      if (
        researchSummary.includes("FALLBACK_EVERGREEN") ||
        sourceUrls.length === 0
      ) {
        isEvergreen = true;
      }
    } catch (err) {
      if (isGeminiQuotaError(err)) {
        // Quota exhaustion during research must gracefully fall back to the
        // existing evergreen content generation workflow.
        researchSummary = "";
        sourceUrls = [];
        isEvergreen = true;
        await logActivity({
          action: "GEMINI_RESEARCH_FALLBACK",
          description:
            "Web research hit a Gemini quota limit; continued with evergreen content generation.",
          status: "warning",
          metadata: { category: selectedCategory },
        });
      } else {
        console.warn(
          "Web research failed, falling back to evergreen:",
          sanitizeGeminiErrorText(err instanceof Error ? err.message : String(err))
        );
        isEvergreen = true;
      }
    }
  } else {
    isEvergreen = true;
  }

  // Step 2: Generate Structured Facebook Post & Image Prompt
  const generationPrompt = `
You are the lead content writer for "Daily Tech AI", a technology-focused Facebook Page.
Write in natural, engaging ${settings.language}.
Writing tone: ${settings.writingTone}.
Category: ${selectedCategory}
Target caption length: ${lengthGuide}.
Exact hashtag count: ${settings.hashtagCount}.

${
  researchSummary
    ? `Verified Research Context:\n${researchSummary}`
    : `${topicInstruction}\nGenerate accurate, evergreen educational technology content without fabricated statistics.`
}

Avoid repeating these topics:
${avoidList.slice(0, 20).join(", ") || "None"}

Rules:
- Produce two separate fields: "title" and "caption".
- "title" must be a short, engaging, meaningful headline (ideally 6-14 words), relevant to the actual topic, attention-grabbing but not clickbait, with no emojis and no hashtags.
- "caption" is the complete Facebook post body (hook + concise value + subtle call-to-engagement where appropriate). Do NOT repeat the title at the start of the caption or anywhere unnecessarily.
- The caption must NOT include hashtags at the end.
- Original writing only (never copy articles verbatim). No misleading claims or invented statistics.
- For "imagePrompt": describe a 4:5 portrait BACKGROUND scene only in this style: "${settings.imageStyle}". The scene should visually represent the topic with a premium dark technology editorial mood, cyan/neon-blue accents, and clear negative space in the lower third for a headline overlay added later. Do NOT include any text, letters, words, numbers, typography, captions, labels, UI, logos, watermarks, or copyrighted brand assets in the image.

Return ONLY valid JSON matching this exact structure:
{
  "title": "Headline (6-14 words, no emojis, no hashtags)",
  "topic": "short topic name",
  "category": "${selectedCategory}",
  "caption": "engaging Facebook caption body without the title repeated and without hashtags",
  "hashtags": ["#Tech", "#AI"],
  "imagePrompt": "detailed 4:5 background-only visual prompt with no text/letters/logos/watermarks and clear space for a headline overlay"
}
`;

  const genResponse = await generateWithGeminiRetry("content", () =>
    ai.models.generateContent({
      model: settings.textModel,
      contents: generationPrompt,
    })
  );

  const rawText = genResponse.text ?? "";
  const parsedJson = extractJsonFromText(rawText);
  const validated = normalizeGeneratedPayload(parsedJson);

  return {
    ...validated,
    hashtags: normalizeHashtags(validated.hashtags, settings.hashtagCount),
    sourceUrls,
    isEvergreen,
    selectedTopicId: topicSelection.selectedTopicId,
    topicSelectionMode: topicSelection.mode,
    selectionDay: topicSelection.day,
  };
}

export async function createGeneratedPostRecord(options?: {
  category?: string;
  customTopic?: string;
  scheduledAt?: Date | null;
  idempotencyKey?: string;
  timeZone?: string;
}) {
  const generated = await generateTechPostWithGemini(options);

  // A duplicate key means a concurrent retry already created this post; reuse it.
  if (options?.idempotencyKey) {
    const existing = await Post.findOne({
      idempotencyKey: options.idempotencyKey,
    });
    if (existing) return existing;
  }

  let post;
  try {
    post = await Post.create({
      title: generated.title,
      topic: generated.topic,
      caption: generated.caption,
      hashtags: generated.hashtags,
      category: generated.category,
      imagePrompt: generated.imagePrompt,
      sourceUrls: generated.sourceUrls,
      status: options?.scheduledAt ? "Scheduled" : "Generated",
      scheduledAt: options?.scheduledAt ?? null,
      generatedAt: new Date(),
      idempotencyKey: options?.idempotencyKey,
    });
  } catch (error) {
    if (
      options?.idempotencyKey &&
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: number }).code === 11000
    ) {
      const existing = await Post.findOne({
        idempotencyKey: options.idempotencyKey,
      });
      if (existing) return existing;
    }
    throw error;
  }

  // Track topic to prevent future duplicates
  if (generated.selectedTopicId) {
    await Topic.findByIdAndUpdate(generated.selectedTopicId, {
      $set: {
        status: "used",
        usedAt: new Date(),
      },
    });
  } else {
    await Topic.findOneAndUpdate(
      { title: generated.topic },
      {
        $set: {
          category: generated.category,
          status: "used",
          usedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after" }
    );
  }

  await logActivity({
    action: "AI_CONTENT_GENERATED",
    description: `Generated ${
      generated.isEvergreen ? "evergreen" : "researched"
    } post: "${generated.title}" (${generated.category} · ${generated.topic})`,
    status: "success",
    metadata: {
      postId: post._id.toString(),
      category: generated.category,
      topic: generated.topic,
      topicSelectionMode: generated.topicSelectionMode,
      selectionDay: generated.selectionDay,
      sourcesCount: generated.sourceUrls.length,
    },
  });

  return post;
}

export async function regeneratePostCaption(postId: string) {
  await connectDB();
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post not found.");

  const settings = await getAISettings();
  const ai = getGeminiClient();

  const prompt = `
Rewrite the Facebook caption and hashtags for this technology post.
Title: ${post.title}
Topic: ${post.topic}
Category: ${post.category}
Tone: ${settings.writingTone}
Language: ${settings.language}
Hashtag count: ${settings.hashtagCount}

Rules:
- Keep the existing title as-is (do not rewrite or repeat it).
- "caption" must be the post body only. Do NOT repeat the title at the start or anywhere unnecessarily.
- The caption must NOT include hashtags.
- Keep it suitable for a tech-focused Facebook Page (hook + concise value + subtle call-to-engagement where appropriate).

Return ONLY valid JSON:
{
  "caption": "new engaging caption body without the title repeated and without hashtags",
  "hashtags": ["#Tag1", "#Tag2"]
}
`;

  const response = await generateWithGeminiRetry("regenerate", () =>
    ai.models.generateContent({
      model: settings.textModel,
      contents: prompt,
    })
  );

  const parsed = extractJsonFromText(response.text ?? "") as {
    caption: string;
    hashtags: string[];
  };

  if (!parsed.caption || !Array.isArray(parsed.hashtags)) {
    throw new Error("Invalid caption regeneration output.");
  }

  post.caption = parsed.caption.trim();
  post.hashtags = normalizeHashtags(parsed.hashtags, settings.hashtagCount);
  await post.save();

  await logActivity({
    action: "AI_CAPTION_REGENERATED",
    description: `Regenerated caption for "${post.title}"`,
    status: "info",
    metadata: { postId: post._id.toString() },
  });

  return post;
}
