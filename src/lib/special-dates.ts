
import { connectDB } from "./mongodb";
import { SpecialDate } from "@/models/SpecialDate";
import { SpecialDateRun } from "@/models/SpecialDateRun";
import { Post } from "@/models/Post";
import { ImageAsset } from "@/models/ImageAsset";
import { getAISettings } from "./ai-content";
import { generateTextWithFallback } from "./ai/text-generation";
import { TextProviderError } from "./ai/text-generation/errors";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
} from "./ai/text-generation/types";
import { normalizeGeneratedImagePrompt, MAX_IMAGE_PROMPT_CHARS } from "./image-prompt";
import { buildCloudflareTechPrompt, generateDailyImageWithBackoff, normalizeDimensions } from "./image-generator";
import { recordImageUsage } from "./image-usage";
import { publishPostToFacebook } from "./facebook";
import { logActivity } from "./activity";
import { getColomboDateKey, getZonedDateTime } from "./colombo-time";
import { ExecutionTracker, GENERATION_STEPS, PUBLISHING_STEPS, classifyExecutionError } from "./automation-execution";
import { z } from "zod";

export const SPECIAL_DATE_TIMEZONE = "Asia/Colombo";
const GENERATE_DAYS_AHEAD = 3;
const STALE_MS = 10 * 60 * 1000;

const schema = z.object({
  title: z.string().min(8).max(140),
  topic: z.string().min(4).max(120),
  category: z.string().min(2),
  caption: z.string().min(60).max(2200),
  hashtags: z.array(z.string().min(2)).min(1).max(15),
  imagePrompt: z.string().min(20).max(700),
});

function safeDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
}

function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
}

function daysUntil(fromKey: string, toKey: string) {
  const a = new Date(`${fromKey}T00:00:00Z`).getTime();
  const b = new Date(`${toKey}T00:00:00Z`).getTime();
  return Math.round((b-a)/86400000);
}

function getOccurrenceYear(month: number, day: number, todayKey: string) {
  const year = Number(todayKey.slice(0,4));
  const thisYearKey = safeDateKey(year, month, day);
  // if date already passed more than 1 day ago, schedule for next year (for yearly recurring)
  return daysUntil(thisYearKey, todayKey) > 1 ? year + 1 : year;
}

export function getSpecialDatePublishAt(year:number, month:number, day:number) {
  const key = safeDateKey(year, month, day);
  return { key, at: getZonedDateTime(key, "00:00", SPECIAL_DATE_TIMEZONE) };
}

function extractJsonFromText(raw: string): unknown {
  const cleaned = raw.replace(/^```json\s*/i,"").replace(/^```\s*/i,"").replace(/```\s*$/i,"").trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first === -1 || last === -1) throw new Error("AI response did not contain valid JSON.");
  return JSON.parse(cleaned.slice(first, last + 1));
}

function normalizeHashtags(tags: string[], maxCount: number): string[] {
  const normalized = tags.map((t)=>t.trim().replace(/\s+/g,""))
    .filter(Boolean).map((t)=>(t.startsWith("#")?t:`#${t}`));
  return Array.from(new Set(normalized)).slice(0,maxCount);
}

async function resolveProviderConfig() {
  const settings = await getAISettings();
  const model = (settings.primaryTextModel || settings.textModel || TOKENROUTER_DEFAULT_MODEL).trim();
  const fallbackModel = (settings.fallbackTextModel || OPENROUTER_DEFAULT_MODEL).trim();
  return {
    settings,
    model,
    fallbackModel,
    allowPaidModels: Boolean(settings.allowPaidModels),
  };
}

export async function generateSpecialDatePostPayload(params: { occasionName: string; month:number; day:number; year:number; customInstructions?: string; }) {
  const { settings, model, fallbackModel, allowPaidModels } = await resolveProviderConfig();
  const lengthGuide = settings.captionLength === "short" ? "60-110 words" : settings.captionLength === "long" ? "180-260 words" : "110-170 words";
  const dateLabel = new Date(Date.UTC(params.year, params.month-1, params.day)).toLocaleDateString("en-US", { month:"long", day:"numeric", year:"numeric", timeZone:"UTC" });
  const custom = (params.customInstructions || "").trim();
  const prompt = `You are the lead content writer for "Daily Tech AI", a technology-focused Facebook Page.
Create a special-occasion Facebook post for: ${params.occasionName} (${dateLabel}).
Write in natural, engaging ${settings.language}.
Writing tone: ${settings.writingTone}.
Category: Special Occasion
Target caption length: ${lengthGuide}.
Exact hashtag count: ${settings.hashtagCount}.

The post must connect the occasion to technology/AI/digital life in a meaningful, positive, respectful way (not generic corporate fluff).
${custom ? `Admin special instructions (must follow): ${custom}` : ""}

Rules:
- Produce two separate fields: "title" and "caption".
- "title" must be a short, engaging, meaningful headline (ideally 6-14 words), relevant to the occasion and tech angle, no emojis and no hashtags.
- "caption" is the complete Facebook post body (hook + concise value + warm occasion relevance + subtle call-to-engagement). Do NOT repeat the title at the start of the caption or anywhere unnecessarily.
- The caption must NOT include hashtags at the end.
- No misleading claims or invented statistics.
- For "imagePrompt": describe a 4:5 portrait BACKGROUND scene only in this style: "${settings.imageStyle}". The scene should visually represent ${params.occasionName} with a premium dark technology editorial mood, cyan/neon-blue accents, and clear negative space in the lower third for a headline overlay added later. Do NOT include any text, letters, words, numbers, typography, captions, labels, UI, logos, watermarks, or copyrighted brand assets in the image.
- "imagePrompt" must be concise and MUST be <= ${MAX_IMAGE_PROMPT_CHARS} characters total.

Return ONLY valid JSON matching this exact structure:
{
  "title": "Headline (6-14 words, no emojis, no hashtags)",
  "topic": "short topic name",
  "category": "Special Occasion",
  "caption": "engaging Facebook caption body without the title repeated and without hashtags",
  "hashtags": ["#Tech", "#AI"],
  "imagePrompt": "detailed 4:5 background-only visual prompt with no text/letters/logos/watermarks and clear space for a headline overlay"
}`;

  const gen = await generateTextWithFallback({
    operation: "content",
    primaryModel: model,
    fallbackModel,
    allowPaidModels,
    request: { prompt, jsonMode: true, temperature: 0.75 },
    parse: (raw) => {
      const parsed = extractJsonFromText(raw);
      const obj = (parsed && typeof parsed === "object") ? { ...(parsed as Record<string, unknown>) } : {};
      obj.imagePrompt = normalizeGeneratedImagePrompt(obj.imagePrompt, MAX_IMAGE_PROMPT_CHARS);
      const validated = schema.parse(obj);
      return {
        ...validated,
        hashtags: normalizeHashtags(validated.hashtags, settings.hashtagCount),
      };
    },
  });
  return {
    ...gen.value,
    sourceUrls: [] as string[],
    isEvergreen: true,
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

async function ensureImageForSpecialPost(postId: string, dateKey: string, occasionName: string) {
  await connectDB();
  const post = await Post.findById(postId);
  if (!post) throw new Error("Post not found.");
  if (post.imageUrl) return { reused: true, post };

  const settings = await getAISettings();
  const modelName = process.env.CLOUDFLARE_IMAGE_MODEL || settings.imageModel || "@cf/black-forest-labs/flux-2-klein-4b";
  const dimensions = normalizeDimensions(settings.imageWidth || 1080, settings.imageHeight || 1350);
  const title = (post.title || "").trim();
  if (!title) throw new Error("Post missing title for image composition.");
  const fullPrompt = buildCloudflareTechPrompt(post.imagePrompt || `Special occasion technology visual for ${occasionName}`, settings.imageStyle, title, dimensions);

  const uploaded = await generateDailyImageWithBackoff({ prompt: fullPrompt, model: modelName, title, dimensions, maxRetries: 2 });
  await recordImageUsage({ operation: "generate", success: true }).catch(()=>undefined);
  await ImageAsset.create({
    kind: "generated",
    status: "completed",
    sourceType: "post",
    postId: post._id,
    parentAssetId: null,
    prompt: fullPrompt,
    negativePrompt: "text, letters, words, numbers, typography, captions, labels, watermarks, logos, brand marks",
    modelName,
    imageUrl: uploaded.imageUrl,
    cloudinaryPublicId: uploaded.cloudinaryPublicId,
    mimeType: "image/webp",
    width: dimensions.width,
    height: dimensions.height,
    createdBy: "system",
  });
  post.imageUrl = uploaded.imageUrl;
  post.cloudinaryPublicId = uploaded.cloudinaryPublicId;
  post.imagePrompt = fullPrompt;
  post.status = "Scheduled";
  await post.save();
  await logActivity({ action: "SPECIAL_DATE_IMAGE_GENERATED", description: `Generated special-date image for "${post.title}" (${occasionName}, ${dateKey})`, status: "success", metadata: { postId: post._id.toString(), dateKey, modelName } });
  return { reused: false, post };
}


export async function ensureSpecialDateRuns(horizonDays = 30) {
  await connectDB();
  const todayKey = getColomboDateKey(new Date(), SPECIAL_DATE_TIMEZONE);
  const dates = await SpecialDate.find({ enabled: true }).lean();
  const ops: Parameters<typeof SpecialDateRun.bulkWrite>[0] = [];
  for (const sd of dates) {
    const year = getOccurrenceYear(sd.month, sd.day, todayKey);
    const occ = getSpecialDatePublishAt(year, sd.month, sd.day);
    const occurrenceDateKey = occ.key;
    const scheduledPublishAt = occ.at;
    const until = daysUntil(todayKey, occurrenceDateKey);
    if (until < -1 || until > horizonDays) continue;
    ops.push({
      updateOne: {
        filter: { specialDateId: sd._id, year },
        update: { $setOnInsert: { specialDateId: sd._id, year, occurrenceDateKey, scheduledPublishAt, generationStatus: "pending", publishStatus: "pending" } },
        upsert: true,
      }
    });
  }
  if (ops.length) await SpecialDateRun.bulkWrite(ops, { ordered: false }).catch(() => undefined);
}

function serializeRun(r: Record<string, unknown>) {
  const post = r.postId && typeof r.postId === "object" && !Array.isArray(r.postId) ? (r.postId as Record<string, unknown>) : null;
  const sid = r.specialDateId as unknown;
  const sidObj = sid && typeof sid === "object" ? (sid as Record<string, unknown>) : null;
  return {
    id: String(r._id),
    specialDateId: String((sidObj && sidObj._id) || sid),
    year: r.year as number,
    occurrenceDateKey: String(r.occurrenceDateKey || ""),
    scheduledPublishAt: r.scheduledPublishAt as Date,
    generationStatus: String(r.generationStatus || ""),
    publishStatus: String(r.publishStatus || ""),
    postId: post ? String(post._id) : (r.postId ? String(r.postId as unknown) : null),
    post: post ? { id: String(post._id), title: String(post.title || ""), caption: String(post.caption || ""), hashtags: Array.isArray(post.hashtags) ? (post.hashtags as string[]) : [], imageUrl: String(post.imageUrl || ""), status: String(post.status || ""), facebookPostId: String(post.facebookPostId || ""), facebookPermalink: String(post.facebookPermalink || "") } : null,
    facebookPostId: String(r.facebookPostId || ""),
    facebookPermalink: String(r.facebookPermalink || ""),
    generationError: String(r.generationError || ""),
    publishError: String(r.publishError || ""),
    generationAttempts: Number(r.generationAttempts || 0),
    publishAttempts: Number(r.publishAttempts || 0),
    generatedAt: (r.generatedAt as Date | null) || null,
    publishedAt: (r.publishedAt as Date | null) || null,
  };
}

export async function getSpecialDateDashboardData() {
  await connectDB();
  await ensureSpecialDateRuns(60);
  const todayKey = getColomboDateKey(new Date(), SPECIAL_DATE_TIMEZONE);
  const [dates, runs] = await Promise.all([
    SpecialDate.find().sort({ month: 1, day: 1, name: 1 }).lean(),
    SpecialDateRun.find().sort({ scheduledPublishAt: 1 }).limit(300).populate('postId').lean(),
  ]);
  const runsByDate = new Map<string, Record<string, unknown>[]>();
  for (const r of runs as unknown as Record<string, unknown>[]) { const k = String(r.specialDateId); const arr = runsByDate.get(k) || []; arr.push(r); runsByDate.set(k, arr); }
  const items = (dates as unknown as Record<string, unknown>[]).map((d) => {
    const dateRuns = (runsByDate.get(String(d._id)) || []).sort((a, b) => new Date(String(a.scheduledPublishAt)).getTime() - new Date(String(b.scheduledPublishAt)).getTime());
    const upcomingRun = dateRuns.find((r) => String(r.occurrenceDateKey) >= todayKey) || dateRuns[dateRuns.length - 1] || null;
    return Object.assign({}, d, { _id: String(d._id), upcomingRun: upcomingRun ? serializeRun(upcomingRun) : null });
  });
  const upcoming = (runs as unknown as Record<string, unknown>[]).filter((r) => String(r.occurrenceDateKey) >= todayKey && r.publishStatus !== 'published').slice(0, 10).map(serializeRun);
  const stats = {
    total: dates.length,
    upcoming: (runs as unknown as Record<string, unknown>[]).filter((r) => String(r.occurrenceDateKey) >= todayKey && r.publishStatus !== 'published').length,
    generated: (runs as unknown as Record<string, unknown>[]).filter((r) => r.generationStatus === 'generated').length,
    published: (runs as unknown as Record<string, unknown>[]).filter((r) => r.publishStatus === 'published').length,
    failed: (runs as unknown as Record<string, unknown>[]).filter((r) => r.generationStatus === 'failed' || r.publishStatus === 'failed').length,
  };
  return { items, upcoming, stats, todayKey, timezone: SPECIAL_DATE_TIMEZONE };
}

export async function generateSpecialDateRun(runId: string, opts?: { force?: boolean; triggerType?: "Manual" | "Scheduled" }) {
  await connectDB();
  await ensureSpecialDateRuns(60);
  const run = await SpecialDateRun.findById(runId);
  if (!run) throw new Error("Special date run not found.");
  const sd = await SpecialDate.findById(run.specialDateId);
  if (!sd) throw new Error("Special date not found.");
  if (!sd.enabled) throw new Error("Special date is disabled.");
  if (run.publishStatus === "published") return { skipped: true, reason: "Already published." };
  if (run.generationStatus === "generated" && run.postId && !(opts && opts.force)) {
    const post = await Post.findById(run.postId);
    if (post && post.imageUrl) return { skipped: true, reason: "Already generated.", postId: String(post._id) };
  }
  const staleBefore = new Date(Date.now() - STALE_MS);
  const claimed = await SpecialDateRun.findOneAndUpdate(
    { _id: run._id, $or: [{ generationStatus: { $ne: "generating" } }, { generationStatus: "generating", lastGenerationAttemptAt: { $lt: staleBefore } }] },
    { $set: { generationStatus: "generating", lastGenerationAttemptAt: new Date(), generationError: "" }, $inc: { generationAttempts: 1 } },
    { returnDocument: "after" }
  );
  if (!claimed) return { skipped: true, reason: "Generation already in progress." };

  const tracker = await ExecutionTracker.start({
    jobType: "special_date_generate",
    triggerType: (opts && opts.triggerType) || "Manual",
    timezone: SPECIAL_DATE_TIMEZONE,
    dateKey: claimed.occurrenceDateKey,
    stepsTemplate: GENERATION_STEPS,
    publishingStatus: "Skipped",
  });

  try {
    await tracker.startStep("topic_selection");
    await tracker.completeStep("topic_selection", "Success", { details: "Special date: " + sd.name + " (" + claimed.occurrenceDateKey + ")" });
    await tracker.startStep("topic_context");
    await tracker.completeStep("topic_context", "Skipped", { details: "Occasion-based generation (no news grounding required)." });
    await tracker.startStep("text_generation");

    let post = claimed.postId ? await Post.findById(claimed.postId) : null;
    if (!post || (opts && opts.force)) {
      const payload = await generateSpecialDatePostPayload({ occasionName: sd.name, month: sd.month, day: sd.day, year: claimed.year, customInstructions: sd.customInstructions });
      if (post) {
        post.title = payload.title;
        post.topic = payload.topic;
        post.caption = payload.caption;
        post.hashtags = payload.hashtags;
        post.category = "Special Occasion";
        post.imagePrompt = payload.imagePrompt;
        post.sourceUrls = [];
        post.status = "Scheduled";
        post.scheduledAt = claimed.scheduledPublishAt;
        post.imageUrl = "";
        post.cloudinaryPublicId = "";
        post.errorMessage = "";
        post.aiProvider = payload.provider;
        post.aiModel = payload.model;
        post.aiRequestedModel = payload.requestedModel;
        post.primaryProvider = payload.primaryProvider;
        post.primaryModel = payload.primaryModel;
        post.primaryFailureKind = payload.primaryFailureKind || "";
        post.primaryFailureReason = payload.primaryFailureReason || "";
        post.usedFallback = payload.usedFallback;
        post.fallbackFrom = payload.fallbackFrom;
        await post.save();
      } else {
        post = await Post.create({
          title: payload.title,
          topic: payload.topic,
          caption: payload.caption,
          hashtags: payload.hashtags,
          category: "Special Occasion",
          imagePrompt: payload.imagePrompt,
          sourceUrls: [],
          status: "Scheduled",
          scheduledAt: claimed.scheduledPublishAt,
          generatedAt: new Date(),
          idempotencyKey: "special-date-" + String(claimed._id),
          aiProvider: payload.provider,
          aiModel: payload.model,
          aiRequestedModel: payload.requestedModel,
          primaryProvider: payload.primaryProvider,
          primaryModel: payload.primaryModel,
          primaryFailureKind: payload.primaryFailureKind || "",
          primaryFailureReason: payload.primaryFailureReason || "",
          usedFallback: payload.usedFallback,
          fallbackFrom: payload.fallbackFrom,
        });
      }
      claimed.postId = post._id;
      await claimed.save();
      await tracker.setProviderContext({
        primaryProvider: payload.primaryProvider,
        primaryModel: payload.primaryModel,
        aiProvider: payload.provider,
        aiModel: payload.model,
        aiRequestedModel: payload.requestedModel,
        usedFallback: payload.usedFallback,
        fallbackFrom: payload.fallbackFrom,
        primaryFailureKind: payload.primaryFailureKind || "",
        primaryFailureReason: payload.primaryFailureReason,
      });
      await tracker.completeStep("text_generation", "Success", {
        details: `${post.title} (${payload.provider}/${payload.model})`,
      });
    } else {
      await tracker.setProviderContext({
        primaryProvider: "tokenrouter",
        primaryModel: post.primaryModel || post.aiModel || "",
        aiProvider: post.aiProvider || "tokenrouter",
        aiModel: post.aiModel || "",
        aiRequestedModel: post.aiRequestedModel || "",
        usedFallback: Boolean(post.usedFallback),
        fallbackFrom: post.fallbackFrom || null,
        primaryFailureKind: post.primaryFailureKind || "",
        primaryFailureReason: post.primaryFailureReason || "",
      });
      await tracker.completeStep("text_generation", "Skipped", { details: "Reused existing special-date post content." });
    }

    await tracker.startStep("image_generation");
    await tracker.startStep("image_optimization");
    await tracker.startStep("cloudinary_upload");
    await tracker.startStep("mongo_save");

    const img = await ensureImageForSpecialPost(String(post._id), claimed.occurrenceDateKey, sd.name);
    await tracker.completeStep("image_generation", img.reused ? "Skipped" : "Success", { details: img.reused ? "Reused existing image" : "Cloudflare image generated" });
    await tracker.completeStep("image_optimization", img.reused ? "Skipped" : "Success", { details: "WebP + title overlay" });
    await tracker.completeStep("cloudinary_upload", img.reused ? "Skipped" : "Success", { details: img.post.cloudinaryPublicId || img.post.imageUrl || "" });
    await tracker.completeStep("mongo_save", "Success", { details: "Post " + String(post._id) + " scheduled for " + claimed.occurrenceDateKey + " 00:00 " + SPECIAL_DATE_TIMEZONE });
    await tracker.completeStep("facebook_publish", "Skipped", { details: "Scheduled for midnight Asia/Colombo." });

    claimed.generationStatus = "generated";
    claimed.generatedAt = new Date();
    claimed.generationError = "";
    claimed.postId = post._id;
    claimed.publishStatus = claimed.publishStatus === "published" ? "published" : "pending";
    await claimed.save();

    await tracker.finish({ status: "Success", publishingStatus: "Skipped" });
    await logActivity({ action: "SPECIAL_DATE_GENERATED", description: "Generated special-date post for " + sd.name + " (" + claimed.occurrenceDateKey + ")", status: "success", metadata: { specialDateId: String(sd._id), runId: String(claimed._id), postId: String(post._id) } });
    return { success: true, runId: String(claimed._id), postId: String(post._id) };
  } catch (err) {
    const classified = classifyExecutionError(err, "tokenrouter");
    const providerErr = err instanceof TextProviderError ? err : null;
    const msg = providerErr ? providerErr.message : (err instanceof Error ? err.message : String(err));
    await tracker
      .setProviderContext({
        primaryProvider: "tokenrouter",
        primaryFailureKind: providerErr?.primaryFailureKind || providerErr?.kind || "",
        primaryFailureReason: providerErr?.primaryFailureReason || (providerErr ? providerErr.message : msg),
      })
      .catch(() => undefined);
    claimed.generationStatus = "failed";
    claimed.generationError = msg.slice(0, 1000);
    await claimed.save().catch(() => undefined);
    await tracker.skipRemainingSteps("Aborted after special-date generation failure.");
    await tracker.finish({ status: "Failed", publishingStatus: "Skipped", errorProvider: classified.provider, errorMessage: msg.slice(0,500), errorDetails: classified.details });
    await logActivity({ action: "SPECIAL_DATE_GENERATION_FAILED", description: "Special-date generation failed for " + sd.name + ": " + msg, status: "error", metadata: { specialDateId: String(sd._id), runId: String(claimed._id) } });
    throw err;
  }
}

export async function publishSpecialDateRun(runId: string, opts?: { force?: boolean; triggerType?: "Manual" | "Scheduled" }) {
  await connectDB();
  const run = await SpecialDateRun.findById(runId);
  if (!run) throw new Error("Special date run not found.");
  const sd = await SpecialDate.findById(run.specialDateId);
  if (!sd) throw new Error("Special date not found.");
  if (!sd.enabled && !(opts && opts.force)) return { skipped: true, reason: "Special date is disabled." };
  if (run.publishStatus === "published" && run.facebookPostId) return { skipped: true, reason: "Already published.", facebookPostId: run.facebookPostId };
  if (!run.postId) throw new Error("Special date post not generated yet.");

  const staleBefore = new Date(Date.now() - STALE_MS);
  const claimed = await SpecialDateRun.findOneAndUpdate(
    { _id: run._id, $or: [{ publishStatus: { $ne: "publishing" } }, { publishStatus: "publishing", lastPublishAttemptAt: { $lt: staleBefore } }] },
    { $set: { publishStatus: "publishing", lastPublishAttemptAt: new Date(), publishError: "" }, $inc: { publishAttempts: 1 } },
    { returnDocument: "after" }
  );
  if (!claimed) return { skipped: true, reason: "Publish already in progress." };

  const tracker = await ExecutionTracker.start({
    jobType: "special_date_publish",
    triggerType: (opts && opts.triggerType) || "Manual",
    timezone: SPECIAL_DATE_TIMEZONE,
    dateKey: claimed.occurrenceDateKey,
    stepsTemplate: PUBLISHING_STEPS,
    publishingStatus: "Pending",
  });

  try {
    await tracker.startStep("reconcile_check");
    await tracker.completeStep("reconcile_check", "Success", { details: "No reconciliation needed for special-date run." });
    await tracker.startStep("load_scheduled_post");
    const post = await Post.findById(claimed.postId);
    if (!post) throw new Error("Special date post not found.");
    if (!post.imageUrl || !post.caption || !post.title) throw new Error("Special date post is incomplete (missing title/caption/image).");
    await tracker.setTopicContext({ selectedTopic: post.topic, selectedCategory: post.category, postId: String(post._id) });
    await tracker.completeStep("load_scheduled_post", "Success", { details: "Post " + String(post._id) });

    await tracker.startStep("facebook_publish");
    const result = await publishPostToFacebook(String(post._id));
    await tracker.completeStep("facebook_publish", "Success", { details: "FB Post ID: " + (result.post.facebookPostId || "N/A") });

    claimed.publishStatus = "published";
    claimed.publishedAt = result.post.publishedAt || new Date();
    claimed.facebookPostId = result.post.facebookPostId || "";
    claimed.facebookPermalink = result.post.facebookPermalink || "";
    claimed.publishError = "";
    await claimed.save();

    await tracker.finish({ status: "Success", publishingStatus: "Success", facebookPostId: claimed.facebookPostId, facebookPermalink: claimed.facebookPermalink });
    await logActivity({ action: "SPECIAL_DATE_PUBLISHED", description: "Published special-date post for " + sd.name + " (" + claimed.occurrenceDateKey + ")", status: "success", metadata: { specialDateId: String(sd._id), runId: String(claimed._id), postId: String(post._id), facebookPostId: claimed.facebookPostId } });
    return { success: true, runId: String(claimed._id), postId: String(post._id), facebookPostId: claimed.facebookPostId, facebookPermalink: claimed.facebookPermalink };
  } catch (err) {
    const classified = classifyExecutionError(err, "facebook");
    const msg = err instanceof Error ? err.message : String(err);
    claimed.publishStatus = "failed";
    claimed.publishError = msg.slice(0, 1000);
    await claimed.save().catch(() => undefined);
    await tracker.completeStep("facebook_publish", "Failed", { error: msg.slice(0, 500) }).catch(()=>undefined);
    await tracker.finish({ status: "Failed", publishingStatus: "Failed", errorProvider: classified.provider, errorMessage: msg.slice(0,500), errorDetails: classified.details }).catch(()=>undefined);
    await logActivity({ action: "SPECIAL_DATE_PUBLISH_FAILED", description: "Special-date publish failed for " + sd.name + ": " + msg, status: "error", metadata: { specialDateId: String(sd._id), runId: String(claimed._id) } });
    throw err;
  }
}

export async function processDueSpecialDateGenerations(opts?: { triggerType?: "Manual" | "Scheduled" }) {
  await connectDB();
  await ensureSpecialDateRuns(60);
  const todayKey = getColomboDateKey(new Date(), SPECIAL_DATE_TIMEZONE);
  const maxDate = addDays(todayKey, GENERATE_DAYS_AHEAD);
  const runs = await SpecialDateRun.find({
    occurrenceDateKey: { $gte: todayKey, $lte: maxDate },
    generationStatus: { $in: ["pending", "failed"] },
  }).sort({ scheduledPublishAt: 1 }).limit(10).lean();
  let generated = 0;
  const errors: string[] = [];
  for (const r of runs) {
    const sd = await SpecialDate.findById(r.specialDateId).lean();
    if (!sd || !sd.enabled) continue;
    // don't regenerate endlessly; cap attempts
    if ((r.generationAttempts || 0) >= 5 && r.generationStatus === "failed") continue;
    try {
      const result = await generateSpecialDateRun(String(r._id), { triggerType: (opts && opts.triggerType) || "Scheduled" });
      if (result && result.success) generated++;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { checked: runs.length, generated, errors };
}

export async function processDueSpecialDatePublications(opts?: { triggerType?: "Manual" | "Scheduled" }) {
  await connectDB();
  await ensureSpecialDateRuns(60);
  const now = new Date();
  const runs = await SpecialDateRun.find({
    scheduledPublishAt: { $lte: now },
    publishStatus: { $in: ["pending", "failed"] },
    generationStatus: "generated",
  }).sort({ scheduledPublishAt: 1 }).limit(10).lean();
  let published = 0;
  const errors: string[] = [];
  for (const r of runs) {
    const sd = await SpecialDate.findById(r.specialDateId).lean();
    if (!sd || !sd.enabled) continue;
    if ((r.publishAttempts || 0) >= 5 && r.publishStatus === "failed") continue;
    try {
      const result = await publishSpecialDateRun(String(r._id), { triggerType: (opts && opts.triggerType) || "Scheduled" });
      if (result && result.success) published++;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { checked: runs.length, published, errors };
}

