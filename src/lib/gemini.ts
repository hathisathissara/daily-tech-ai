import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { connectDB } from "./mongodb";
import { AISettings, IAISettings } from "@/models/AISettings";
import { Post } from "@/models/Post";
import { Topic } from "@/models/Topic";
import { DEFAULT_TECH_CATEGORIES } from "@/models/Automation";
import { logActivity } from "./activity";

const generatedPostSchema = z.object({
  title: z.string().min(8).max(140),
  topic: z.string().min(4).max(120),
  category: z.string().min(2),
  caption: z.string().min(60).max(2200),
  hashtags: z.array(z.string().min(2)).min(1).max(15),
  imagePrompt: z.string().min(20).max(600),
});

export type GeneratedPostPayload = z.infer<typeof generatedPostSchema> & {
  sourceUrls: string[];
  isEvergreen: boolean;
};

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
}): Promise<GeneratedPostPayload> {
  await connectDB();
  const settings = await getAISettings();
  const ai = getGeminiClient();

  const categories =
    settings.enabledCategories.length > 0
      ? settings.enabledCategories
      : DEFAULT_TECH_CATEGORIES;

  const selectedCategory =
    options?.category ||
    categories[Math.floor(Math.random() * categories.length)];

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

  const avoidList = [
    ...recentPosts.map((p) => p.topic),
    ...blockedOrUsedTopics.map((t) => t.title),
  ]
    .filter(Boolean)
    .slice(0, 40);

  const lengthGuide =
    settings.captionLength === "short"
      ? "60-110 words"
      : settings.captionLength === "long"
      ? "180-260 words"
      : "110-170 words";

  const topicInstruction = options?.customTopic
    ? `Focus specifically on this topic: "${options.customTopic}".`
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

      const researchResponse = await ai.models.generateContent({
        model: settings.textModel,
        contents: researchPrompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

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
      console.warn("Web research failed, falling back to evergreen:", err);
      isEvergreen = true;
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
- Original title and caption (never copy articles verbatim).
- No misleading claims or invented statistics.
- Suitable for a tech-focused Facebook Page (hook + concise value + subtle call-to-engagement).
- For "imagePrompt": describe a 4:5 portrait visual in this style: "${settings.imageStyle}".
- Image prompt MUST explicitly avoid any text, letters, watermarks, logos, or copyrighted brand assets.

Return ONLY valid JSON matching this exact structure:
{
  "title": "string",
  "topic": "short topic name",
  "category": "${selectedCategory}",
  "caption": "engaging Facebook caption without hashtags at the end",
  "hashtags": ["#Tech", "#AI"],
  "imagePrompt": "detailed visual prompt with no text or logos"
}
`;

  const genResponse = await ai.models.generateContent({
    model: settings.textModel,
    contents: generationPrompt,
  });

  const rawText = genResponse.text ?? "";
  const parsedJson = extractJsonFromText(rawText);
  const validated = generatedPostSchema.parse(parsedJson);

  return {
    ...validated,
    hashtags: normalizeHashtags(validated.hashtags, settings.hashtagCount),
    sourceUrls,
    isEvergreen,
  };
}

export async function createGeneratedPostRecord(options?: {
  category?: string;
  customTopic?: string;
  scheduledAt?: Date | null;
}) {
  const generated = await generateTechPostWithGemini(options);

  const post = await Post.create({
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
  });

  // Track topic to prevent future duplicates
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

  await logActivity({
    action: "AI_CONTENT_GENERATED",
    description: `Generated ${
      generated.isEvergreen ? "evergreen" : "researched"
    } post: "${generated.title}"`,
    status: "success",
    metadata: {
      postId: post._id.toString(),
      category: generated.category,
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

Return ONLY valid JSON:
{
  "caption": "new engaging caption without hashtags",
  "hashtags": ["#Tag1", "#Tag2"]
}
`;

  const response = await ai.models.generateContent({
    model: settings.textModel,
    contents: prompt,
  });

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