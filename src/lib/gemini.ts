import { z } from "zod";
import { connectDB } from "./mongodb";
import { AISettings, IAISettings } from "@/models/AISettings";
import { Post } from "@/models/Post";
import { Topic } from "@/models/Topic";
import { logActivity } from "./activity";
import {
    isGeminiQuotaError,
    sanitizeGeminiErrorText,
} from "./gemini-quota";
import { resolveTopicForGeneration } from "./topic-selection";
import type { DayOfWeek, TopicSelectionMode } from "./topic-constants";
import { generateTextWithFallback, getTextProvider, listTextProviders } from "./ai/text-generation";
import { generateGeminiGroundedText } from "./ai/providers/gemini";
import { TextProviderError, isConfigError, redactSecrets } from "./ai/text-generation/errors";
import type { TextProviderId } from "./ai/text-generation/types";
import { MAX_IMAGE_PROMPT_CHARS, normalizeGeneratedImagePrompt } from "./image-prompt";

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
  provider?: TextProviderId;
  model?: string;
  usedFallback?: boolean;
  fallbackFrom?: TextProviderId;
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
  const source = (parsedJson && typeof parsedJson === "object") ? { ...(parsedJson as Record<string, unknown>) } : parsedJson;
  if (source && typeof source === "object") {
    const rec = source as Record<string, unknown>;
    const rawPrompt = rec.imagePrompt;
    const normalizedPrompt = normalizeGeneratedImagePrompt(rawPrompt, MAX_IMAGE_PROMPT_CHARS);
    rec.imagePrompt = normalizedPrompt;
    const originalLength = typeof rawPrompt === "string" ? rawPrompt.length : 0;
    const logPayload = {
      originalLength,
      finalLength: normalizedPrompt.length,
      max: MAX_IMAGE_PROMPT_CHARS,
      hadValue: typeof rawPrompt === "string" && rawPrompt.trim().length > 0,
      compacted: originalLength > MAX_IMAGE_PROMPT_CHARS,
    };
    if (originalLength > MAX_IMAGE_PROMPT_CHARS) {
      console.warn("[image-prompt] generated prompt exceeded limit; compacted", logPayload);
    } else {
      console.info("[image-prompt] normalized generated prompt", logPayload);
    }
  }

  const validated = generatedPostSchema.parse(source);

  let title = validated.title.trim().replace(/\s+/g, " ");
  if (!isValidTitle(title)) {
    // Keep generation resilient: fall back to the topic when the model ignores title rules.
    title = validated.topic.trim().replace(/\s+/g, " ");
  }

  let caption = validated.caption.trim();
  if (caption.toLowerCase().startsWith(title.toLowerCase())) {
    caption = caption.slice(title.length).trim().replace(/^[,:;.\-\s]+/, "");
  }

  const imagePrompt = normalizeGeneratedImagePrompt(validated.imagePrompt, MAX_IMAGE_PROMPT_CHARS);

  return { ...validated, title, caption, imagePrompt };
}

export async function getAISettings(): Promise<IAISettings> {
  await connectDB();
  let settings = await AISettings.findOne();
  if (!settings) {
    settings = await AISettings.create({});
  }
  // Backward-compatible defaults for older documents
  let dirty = false;
  const doc = settings as unknown as {
    primaryTextProvider?: TextProviderId;
    primaryTextModel?: string;
    fallbackTextProvider?: TextProviderId | "none";
    fallbackTextModel?: string;
    enableFallback?: boolean;
    textModel?: string;
  };
  // Backward-compatible defaults for older documents ONLY.
  // IMPORTANT: do not overwrite explicit user-saved settings.
  if (!doc.primaryTextProvider) { doc.primaryTextProvider = DEFAULT_TEXT_PROVIDER; dirty = true; }
  if (!doc.primaryTextModel) {
    doc.primaryTextModel = doc.primaryTextProvider === "gemini"
      ? (doc.textModel || DEFAULT_TEXT_MODELS.gemini)
      : DEFAULT_TEXT_MODELS[doc.primaryTextProvider];
    dirty = true;
  }
  if (doc.fallbackTextProvider === undefined || doc.fallbackTextProvider === null) { doc.fallbackTextProvider = "none"; dirty = true; }
  if (doc.fallbackTextModel === undefined || doc.fallbackTextModel === null) { doc.fallbackTextModel = ""; dirty = true; }
  if (typeof doc.enableFallback !== "boolean") { doc.enableFallback = false; dirty = true; }
  // Keep legacy textModel in sync when primary is gemini.
  if (doc.primaryTextProvider === "gemini" && doc.primaryTextModel && doc.textModel !== doc.primaryTextModel) {
    doc.textModel = doc.primaryTextModel;
    dirty = true;
  }
  if (dirty) await settings.save();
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
    throw new Error("AI response did not contain a valid JSON object.");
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

export function getTextProviderStatus() {
  return listTextProviders();
}

export async function testTextProviderConnection(provider: TextProviderId, model: string) {
  const p = getTextProvider(provider);
  if (!p.isConfigured()) {
    throw new TextProviderError({ provider, message: `${p.envKey} is not configured.`, retryable: false, kind: "auth" });
  }
  const started = Date.now();
  const result = await p.testConnection(model);
  await logActivity({
    action: "AI_PROVIDER_TEST_SUCCESS",
    description: `${provider} connection test succeeded (${model}).`,
    status: "success",
    metadata: { provider, model, durationMs: Date.now() - started },
  });
  return result;
}

export const DEFAULT_TEXT_PROVIDER: TextProviderId = "openrouter";
export const DEFAULT_TEXT_MODELS: Record<TextProviderId, string> = {
  gemini: process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-120b",
  openrouter: "openrouter/free",
};

function resolveProviderConfig(settings: IAISettings) {
  const primaryProvider = (settings.primaryTextProvider || DEFAULT_TEXT_PROVIDER) as TextProviderId;
  const primaryModel = settings.primaryTextModel || (primaryProvider === "gemini" ? settings.textModel : "") || DEFAULT_TEXT_MODELS[primaryProvider];
  const fallbackProvider = (settings.fallbackTextProvider || "none") as TextProviderId | "none";
  const fallbackModel = settings.fallbackTextModel || (fallbackProvider !== "none" ? DEFAULT_TEXT_MODELS[fallbackProvider] : "");
  return {
    primaryProvider,
    primaryModel,
    fallbackProvider,
    fallbackModel,
    enableFallback: Boolean(settings.enableFallback && fallbackProvider !== "none"),
  };
}

export async function generateTechPostWithGemini(options?: {
  category?: string;
  customTopic?: string;
  timeZone?: string;
}): Promise<GeneratedPostPayload> {
  await connectDB();
  const settings = await getAISettings();
  const providerConfig = resolveProviderConfig(settings);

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

  // Step 1: Web Research. Preserve existing Gemini Google Search grounding.
  // If primary provider is Gemini and web research is enabled, use Gemini grounding.
  // If primary is not Gemini, we skip grounding (no automatic Gemini replacement) and generate evergreen/contextual content.
  if (settings.useWebResearch) {
    if (providerConfig.primaryProvider === "gemini") {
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
        const research = await generateGeminiGroundedText({ model: providerConfig.primaryModel, prompt: researchPrompt });
        researchSummary = research.text;
        sourceUrls = research.sourceUrls;
        if (researchSummary.includes("FALLBACK_EVERGREEN") || sourceUrls.length === 0) {
          isEvergreen = true;
        }
        await logActivity({
          action: "AI_TEXT_RESEARCH_SUCCESS",
          description: `Gemini grounded research completed (${sourceUrls.length} source(s)).`,
          status: "success",
          metadata: { provider: "gemini", model: providerConfig.primaryModel, durationMs: research.durationMs, sourceCount: sourceUrls.length },
        });
      } catch (err) {
        // Preserve existing behavior: quota/rate/network issues fall back to evergreen generation.
        const msg = redactSecrets(err instanceof Error ? err.message : String(err));
        if (isGeminiQuotaError(err) || (err instanceof TextProviderError && err.retryable)) {
          researchSummary = "";
          sourceUrls = [];
          isEvergreen = true;
          await logActivity({
            action: "GEMINI_RESEARCH_FALLBACK",
            description: "Web research failed with a retryable provider/quota issue; continued with evergreen content generation.",
            status: "warning",
            metadata: { category: selectedCategory, provider: "gemini", detail: msg },
          });
        } else {
          // Config/auth errors should surface.
          if (err instanceof TextProviderError && isConfigError(err)) throw err;
          console.warn("Web research failed, falling back to evergreen:", sanitizeGeminiErrorText(msg));
          isEvergreen = true;
        }
      }
    } else {
      // No Gemini grounding for non-Gemini primary providers; keep existing Gemini research feature intact by not faking it.
      isEvergreen = true;
      researchSummary = "";
      sourceUrls = [];
      await logActivity({
        action: "AI_RESEARCH_SKIPPED",
        description: `Web research grounding skipped because primary provider is ${providerConfig.primaryProvider}; Gemini grounding remains available when Gemini is primary.`,
        status: "info",
        metadata: { provider: providerConfig.primaryProvider },
      });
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
- "imagePrompt" must be concise and MUST be <= 700 characters total.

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

  const gen = await generateTextWithFallback({
    primaryProvider: providerConfig.primaryProvider,
    primaryModel: providerConfig.primaryModel,
    fallbackProvider: providerConfig.fallbackProvider,
    fallbackModel: providerConfig.fallbackModel,
    enableFallback: providerConfig.enableFallback,
    operation: "content",
    request: { prompt: generationPrompt, jsonMode: true, temperature: 0.7 },
  });

  const parsedJson = extractJsonFromText(gen.text);
  const validated = normalizeGeneratedPayload(parsedJson);

  return {
    ...validated,
    hashtags: normalizeHashtags(validated.hashtags, settings.hashtagCount),
    sourceUrls,
    isEvergreen,
    selectedTopicId: topicSelection.selectedTopicId,
    topicSelectionMode: topicSelection.mode,
    selectionDay: topicSelection.day,
    provider: gen.provider,
    model: gen.model,
    usedFallback: gen.usedFallback,
    fallbackFrom: gen.fallbackFrom,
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
      aiProvider: generated.provider,
      aiModel: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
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
    } post: "${generated.title}" (${generated.category} - ${generated.topic}) via ${generated.provider}${generated.usedFallback ? ` (fallback from ${generated.fallbackFrom})` : ""}`,
    status: "success",
    metadata: {
      postId: post._id.toString(),
      category: generated.category,
      topic: generated.topic,
      topicSelectionMode: generated.topicSelectionMode,
      selectionDay: generated.selectionDay,
      sourcesCount: generated.sourceUrls.length,
      provider: generated.provider,
      model: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
    },
  });

  return post;
}

export async function regeneratePostCaption(postId: string) {
  await connectDB();
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post not found.");

  const settings = await getAISettings();
  const providerConfig = resolveProviderConfig(settings);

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

  const gen = await generateTextWithFallback({
    primaryProvider: providerConfig.primaryProvider,
    primaryModel: providerConfig.primaryModel,
    fallbackProvider: providerConfig.fallbackProvider,
    fallbackModel: providerConfig.fallbackModel,
    enableFallback: providerConfig.enableFallback,
    operation: "regenerate",
    request: { prompt, jsonMode: true, temperature: 0.7 },
  });

  const parsed = extractJsonFromText(gen.text) as {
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
    description: `Regenerated caption for "${post.title}" via ${gen.provider}${gen.usedFallback ? ` (fallback from ${gen.fallbackFrom})` : ""}`,
    status: "info",
    metadata: { postId: post._id.toString(), provider: gen.provider, model: gen.model, usedFallback: Boolean(gen.usedFallback) },
  });

  return post;
}
