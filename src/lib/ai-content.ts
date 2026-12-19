import { z } from "zod";
import { connectDB } from "./mongodb";
import { AISettings, IAISettings } from "@/models/AISettings";
import { Post, type IPost } from "@/models/Post";
import { Topic } from "@/models/Topic";
import { logActivity } from "./activity";
import { normalizeGeneratedImagePrompt } from "./image-prompt";
import { resolveTopicForGeneration } from "./topic-selection";
import type { DayOfWeek, TopicSelectionMode } from "./topic-constants";
import {
  generateTextWithFallback,
  listTextProviders,
} from "./ai/text-generation";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextProviderId,
} from "./ai/text-generation/types";
import { isFreeModelId } from "./ai/model-policy";
import { testProviderConnectionForAdmin } from "./ai/provider-service";

const generatedPostSchema = z.object({
  title: z.string().min(8).max(140),
  topic: z.string().min(4).max(120),
  category: z.string().min(2),
  caption: z.string().min(60).max(2200),
  hashtags: z.array(z.string().min(2)).min(1).max(15),
  imagePrompt: z.string().min(20).max(2000),
});

export type GeneratedPostPayload = z.infer<typeof generatedPostSchema> & {
  sourceUrls: string[];
  isEvergreen: boolean;
  selectedTopicId?: string;
  topicSelectionMode: TopicSelectionMode;
  selectionDay?: DayOfWeek;
  provider: TextProviderId;
  model: string;
  requestedModel: string;
  primaryProvider: "tokenrouter";
  primaryModel: string;
  primaryFailureKind: string;
  primaryFailureReason: string;
  usedFallback: boolean;
  fallbackFrom: "tokenrouter" | null;
};

export interface TextGenerationConfig {
  primaryProvider: "tokenrouter";
  primaryModel: string;
  fallbackProvider: "openrouter";
  fallbackModel: string;
  allowPaidModels: boolean;
}

export function getTextGenerationConfig(
  settings: Pick<
    IAISettings,
    "primaryTextModel" | "textModel" | "fallbackTextModel" | "allowPaidModels"
  >
): TextGenerationConfig {
  const primaryModel = (
    settings.primaryTextModel ||
    settings.textModel ||
    TOKENROUTER_DEFAULT_MODEL
  ).trim();
  const fallbackModel = (
    settings.fallbackTextModel || OPENROUTER_DEFAULT_MODEL
  ).trim();
  return {
    primaryProvider: "tokenrouter",
    primaryModel,
    fallbackProvider: "openrouter",
    fallbackModel,
    allowPaidModels: Boolean(settings.allowPaidModels),
  };
}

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

function isLegacyPrimaryModel(model: string): boolean {
  const value = (model || "").trim().toLowerCase();
  if (!value) return true;
  // Only migrate clearly legacy non-TokenRouter primary IDs. Valid TokenRouter
  // model IDs (including namespaced openai/meta-llama/etc. free models) must be
  // preserved. `openrouter/free` is valid only as the OpenRouter fallback.
  return (
    value === "openrouter/free" ||
    value.startsWith("openrouter/") ||
    value.startsWith("gemini") ||
    value.startsWith("groq") ||
    value.startsWith("llama-") ||
    value.startsWith("mixtral-")
  );
}

function normalizeGeneratedPayload(
  parsedJson: unknown
): z.infer<typeof generatedPostSchema> {
  const validated = generatedPostSchema.parse(parsedJson);

  let title = validated.title.trim().replace(/\s+/g, " ");
  if (!isValidTitle(title)) {
    title = validated.topic.trim().replace(/\s+/g, " ");
  }

  let caption = validated.caption.trim();
  if (caption.toLowerCase().startsWith(title.toLowerCase())) {
    caption = caption.slice(title.length).trim().replace(/^[,:;.\-\s]+/, "");
  }

  const imagePrompt = normalizeGeneratedImagePrompt(validated.imagePrompt, 700);

  return { ...validated, title, caption, imagePrompt };
}

export async function getAISettings(): Promise<IAISettings> {
  await connectDB();
  let settings = await AISettings.findOne();
  if (!settings) {
    settings = await AISettings.create({
      textModel: TOKENROUTER_DEFAULT_MODEL,
      primaryTextProvider: "tokenrouter",
      primaryTextModel: TOKENROUTER_DEFAULT_MODEL,
      fallbackTextProvider: "openrouter",
      fallbackTextModel: OPENROUTER_DEFAULT_MODEL,
      enableFallback: true,
      allowPaidModels: false,
    });
    return settings;
  }

  let dirty = false;
  if ((settings.primaryTextProvider as string) !== "tokenrouter") {
    settings.primaryTextProvider = "tokenrouter";
    dirty = true;
  }
  const currentModel = (
    settings.primaryTextModel ||
    settings.textModel ||
    ""
  ).trim();
  if (isLegacyPrimaryModel(currentModel)) {
    settings.primaryTextModel = TOKENROUTER_DEFAULT_MODEL;
    dirty = true;
  } else if (settings.primaryTextModel !== currentModel) {
    settings.primaryTextModel = currentModel;
    dirty = true;
  }
  if (
    !settings.allowPaidModels &&
    !isFreeModelId("tokenrouter", settings.primaryTextModel || "")
  ) {
    settings.primaryTextModel = TOKENROUTER_DEFAULT_MODEL;
    dirty = true;
  }
  if (settings.textModel !== settings.primaryTextModel) {
    settings.textModel = settings.primaryTextModel;
    dirty = true;
  }

  if ((settings.fallbackTextProvider as string) !== "openrouter") {
    settings.fallbackTextProvider = "openrouter";
    dirty = true;
  }
  const currentFallback = (settings.fallbackTextModel || "").trim();
  if (!currentFallback) {
    settings.fallbackTextModel = OPENROUTER_DEFAULT_MODEL;
    dirty = true;
  } else if (settings.fallbackTextModel !== currentFallback) {
    settings.fallbackTextModel = currentFallback;
    dirty = true;
  }
  if (
    !settings.allowPaidModels &&
    !isFreeModelId("openrouter", settings.fallbackTextModel || "")
  ) {
    settings.fallbackTextModel = OPENROUTER_DEFAULT_MODEL;
    dirty = true;
  }
  if (settings.enableFallback !== true) {
    settings.enableFallback = true;
    dirty = true;
  }
  if (dirty) {
    await settings.save();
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
    throw new Error("AI response did not contain a valid JSON object.");
  }
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  } catch {
    throw new Error("AI response contained malformed JSON.");
  }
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

export async function testTextProviderConnection(
  model?: string,
  provider: TextProviderId = "tokenrouter"
) {
  return testProviderConnectionForAdmin({
    provider,
    model,
    updateMetadata: true,
  });
}

export async function generateTechPostWithAI(options?: {
  category?: string;
  customTopic?: string;
  timeZone?: string;
}): Promise<GeneratedPostPayload> {
  await connectDB();
  const settings = await getAISettings();
  const config = getTextGenerationConfig(settings);

  const topicSelection = await resolveTopicForGeneration({
    category: options?.category,
    customTopic: options?.customTopic,
    timeZone: options?.timeZone,
  });
  const selectedCategory = topicSelection.category;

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
        .join(", ")}, or choose a fresh, interesting topic in "${selectedCategory}".`
    : `Choose a current, interesting, and accurate topic in the category "${selectedCategory}".`;

  const generationPrompt = `
You are the lead content writer for "Daily Tech AI", a technology-focused Facebook Page.
Write in natural, engaging ${settings.language}.
Writing tone: ${settings.writingTone}.
Category: ${selectedCategory}
Target caption length: ${lengthGuide}.
Exact hashtag count: ${settings.hashtagCount}.

${topicInstruction}
Generate accurate, educational technology content without fabricated statistics.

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
    operation: "content",
    primaryModel: config.primaryModel,
    fallbackModel: config.fallbackModel,
    allowPaidModels: config.allowPaidModels,
    request: { prompt: generationPrompt, jsonMode: true, temperature: 0.7 },
    parse: (raw) => normalizeGeneratedPayload(extractJsonFromText(raw)),
  });
  const validated = gen.value;

  return {
    ...validated,
    hashtags: normalizeHashtags(validated.hashtags, settings.hashtagCount),
    sourceUrls: [],
    isEvergreen: true,
    selectedTopicId: topicSelection.selectedTopicId,
    topicSelectionMode: topicSelection.mode,
    selectionDay: topicSelection.day,
    provider: gen.provider,
    model: gen.model,
    requestedModel: gen.requestedModel,
    primaryProvider: gen.primaryProvider,
    primaryModel: gen.primaryModel,
    primaryFailureKind: gen.primaryFailureKind,
    primaryFailureReason: gen.primaryFailureReason,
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
  const generated = await generateTechPostWithAI(options);

  if (options?.idempotencyKey) {
    const existing = await Post.findOne({
      idempotencyKey: options.idempotencyKey,
    });
    if (existing) return existing;
  }

  let post: IPost;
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
      aiRequestedModel: generated.requestedModel,
      primaryProvider: generated.primaryProvider,
      primaryModel: generated.primaryModel,
      primaryFailureKind: generated.primaryFailureKind,
      primaryFailureReason: generated.primaryFailureReason || "",
      usedFallback: generated.usedFallback,
      fallbackFrom: generated.fallbackFrom,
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
    description: `Generated post: "${generated.title}" (${generated.category} - ${generated.topic}) via ${
      generated.provider === "openrouter"
        ? "OpenRouter fallback"
        : "TokenRouter primary"
    }/${generated.model}${
      generated.usedFallback
        ? ` after TokenRouter failed (${generated.primaryFailureKind})`
        : ""
    }`,
    status: "success",
    metadata: {
      postId: post._id.toString(),
      category: generated.category,
      topic: generated.topic,
      topicSelectionMode: generated.topicSelectionMode,
      selectionDay: generated.selectionDay,
      sourcesCount: 0,
      primaryProvider: generated.primaryProvider,
      primaryModel: generated.primaryModel,
      provider: generated.provider,
      model: generated.model,
      requestedModel: generated.requestedModel,
      usedFallback: generated.usedFallback,
      fallbackFrom: generated.fallbackFrom,
      primaryFailureKind: generated.primaryFailureKind,
      primaryFailureReason: generated.primaryFailureReason,
    },
  });

  return post;
}

export async function regeneratePostCaption(postId: string) {
  await connectDB();
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post not found.");

  const settings = await getAISettings();
  const config = getTextGenerationConfig(settings);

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

  const gen = await generateTextWithFallback<{
    caption: string;
    hashtags: string[];
  }>({
    operation: "regenerate",
    primaryModel: config.primaryModel,
    fallbackModel: config.fallbackModel,
    allowPaidModels: config.allowPaidModels,
    request: { prompt, jsonMode: true, temperature: 0.7 },
    parse: (raw) => {
      const parsed = extractJsonFromText(raw) as {
        caption?: unknown;
        hashtags?: unknown;
      };
      if (
        !parsed ||
        typeof parsed !== "object" ||
        typeof parsed.caption !== "string" ||
        !Array.isArray(parsed.hashtags)
      ) {
        throw new Error("Invalid caption regeneration output.");
      }
      return {
        caption: parsed.caption.trim(),
        hashtags: parsed.hashtags.map((h) => String(h)),
      };
    },
  });

  post.caption = gen.value.caption;
  post.hashtags = normalizeHashtags(
    gen.value.hashtags,
    settings.hashtagCount
  );
  post.aiProvider = gen.provider;
  post.aiModel = gen.model;
  post.aiRequestedModel = gen.requestedModel;
  post.primaryProvider = gen.primaryProvider;
  post.primaryModel = gen.primaryModel;
  post.primaryFailureKind = gen.primaryFailureKind || "";
  post.primaryFailureReason = gen.primaryFailureReason || "";
  post.usedFallback = gen.usedFallback;
  post.fallbackFrom = gen.fallbackFrom;
  await post.save();

  await logActivity({
    action: "AI_CAPTION_REGENERATED",
    description: `Regenerated caption for "${post.title}" via ${
      gen.provider === "openrouter"
        ? "OpenRouter fallback"
        : "TokenRouter primary"
    }/${gen.model}${gen.usedFallback ? " (TokenRouter failed)" : ""}`,
    status: "info",
    metadata: {
      postId: post._id.toString(),
      primaryProvider: gen.primaryProvider,
      primaryModel: gen.primaryModel,
      provider: gen.provider,
      model: gen.model,
      requestedModel: gen.requestedModel,
      usedFallback: gen.usedFallback,
      fallbackFrom: gen.fallbackFrom,
      primaryFailureKind: gen.primaryFailureKind,
      primaryFailureReason: gen.primaryFailureReason,
    },
  });

  return post;
}
