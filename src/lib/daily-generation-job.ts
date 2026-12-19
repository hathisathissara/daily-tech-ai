import { connectDB } from "./mongodb";
import { AutomationJob } from "@/models/AutomationJob";
import { Automation } from "@/models/Automation";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { Post, type IPost } from "@/models/Post";
import { createGeneratedPostRecord, getAISettings } from "./gemini";
import { ensureSingleDailyImageForPost } from "./daily-image-service";
import {
  DEFAULT_APP_TIMEZONE,
  getColomboDateKey,
  getZonedDateTime,
} from "./colombo-time";
import {
  GeminiQuotaError,
  isGeminiQuotaError,
  sanitizeGeminiErrorText,
} from "./gemini-quota";
import { TextProviderError } from "./ai/text-generation/errors";
import { logActivity } from "./activity";
import {
  ExecutionTracker,
  GENERATION_STEPS,
  classifyExecutionError,
} from "./automation-execution";
import type { ExecutionTriggerType } from "@/models/AutomationExecution";

const STALE_JOB_MS = 10 * 60 * 1000;

export function getTodayColomboPublishTime(
  dateKey = getColomboDateKey(),
  publishingTime = "08:00",
  timeZone = DEFAULT_APP_TIMEZONE
): Date {
  return getZonedDateTime(dateKey, publishingTime, timeZone);
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) return sanitizeGeminiErrorText(error.message);
  return sanitizeGeminiErrorText(String(error));
}

export async function runDailyContentGenerationJob(options?: {
  triggerType?: ExecutionTriggerType;
}) {
  await connectDB();

  const automation = await Automation.findOne().lean();
  const timeZone = automation?.timezone || DEFAULT_APP_TIMEZONE;
  const dateKey = getColomboDateKey(new Date(), timeZone);
  const uniqueJobKey = `daily-generate-${dateKey}`;
  const scheduledPublishAt = getTodayColomboPublishTime(
    dateKey,
    automation?.publishingTime || "08:00",
    timeZone
  );

  const tracker = await ExecutionTracker.start({
    jobType: "generate",
    triggerType: options?.triggerType ?? "Manual",
    isTest: false,
    timezone: timeZone,
    dateKey,
    stepsTemplate: GENERATION_STEPS,
    publishingStatus: "Skipped",
  });

  // Check if today's generation job already completed
  const existingJob = await AutomationJob.findOne({ uniqueJobKey });
  if (existingJob?.status === "completed") {
    const [existingPost, existingImage] = await Promise.all([
      Post.findOne({
        isTest: { $ne: true },
        $or: [
          { scheduledAt: scheduledPublishAt },
          { idempotencyKey: `daily-${dateKey}` },
        ],
      }),
      DailyImageGeneration.findOne({ dateKey }),
    ]);

    if (existingPost) {
      await tracker.setTopicContext({
        selectedTopic: existingPost.topic,
        selectedCategory: existingPost.category,
        postId: existingPost._id.toString(),
      });
    }

    if (
      existingPost &&
      existingImage?.status === "completed" &&
      existingImage.imageUrl
    ) {
      const imageResult = await ensureSingleDailyImageForPost(
        existingPost._id.toString(),
        dateKey
      );
      await tracker.skipRemainingSteps(
        `Daily generation already completed for ${dateKey}; reused existing post and image.`
      );
      await tracker.finish({
        status: "Skipped",
        publishingStatus: "Skipped",
      });
      return {
        alreadyCompleted: true,
        executionId: tracker.executionId,
        dateKey,
        postId: imageResult.post._id.toString(),
        post: imageResult.post,
        imageUrl: imageResult.post.imageUrl,
        imageReused: true,
      };
    }

    await tracker.skipRemainingSteps(
      `Daily generation already completed for ${dateKey}, but daily image record is missing.`
    );
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });

    return {
      alreadyCompleted: true,
      executionId: tracker.executionId,
      dateKey,
      postId: existingPost?._id.toString() ?? null,
      post: existingPost,
      imageUrl: existingPost?.imageUrl || undefined,
      imageReused: false,
      imageWarning:
        "Today's job is marked complete, but its completed daily image record is missing. No new image was generated.",
    };
  }

  // Atomically claim the job. A second concurrent cron invocation receives
  // null and returns immediately instead of creating a duplicate post.
  const staleBefore = new Date(Date.now() - STALE_JOB_MS);
  const job = await AutomationJob.findOneAndUpdate(
    {
      uniqueJobKey,
      $or: [
        { status: { $ne: "running" } },
        { status: "running", lastAttemptAt: { $lt: staleBefore } },
      ],
    },
    {
      $set: {
        status: "running",
        jobType: "generate",
        scheduledAt: new Date(),
        lastAttemptAt: new Date(),
        errorMessage: "",
      },
      $setOnInsert: { uniqueJobKey },
      $inc: { attempts: 1 },
    },
    { upsert: true, new: true }
  );

  if (!job) {
    await tracker.skipRemainingSteps(
      "Daily generation is already running in another worker."
    );
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });
    return {
      alreadyRunning: true,
      executionId: tracker.executionId,
      dateKey,
      postId: null,
      post: null,
      skipped: true,
      reason: "Daily generation is already running in another worker.",
    };
  }

  let post: IPost;
  try {
    await tracker.startStep("topic_selection");
    await tracker.startStep("gemini_research");
    await tracker.startStep("gemini_content");

    // Reuse today's scheduled post if text was already created on an earlier attempt.
    const existingPost = await Post.findOne({
      isTest: { $ne: true },
      $or: [
        { scheduledAt: scheduledPublishAt },
        { idempotencyKey: `daily-${dateKey}` },
      ],
    });

    const aiSettings = await getAISettings();
    const primaryProvider = aiSettings.primaryTextProvider || "openrouter";
    const primaryModel = aiSettings.primaryTextModel || aiSettings.textModel || "";

    const reusedText = Boolean(existingPost);
    post =
      existingPost ||
      (await createGeneratedPostRecord({
        scheduledAt: scheduledPublishAt,
        idempotencyKey: `daily-${dateKey}`,
        timeZone,
      }));

    await tracker.setTopicContext({
      selectedTopic: post.topic,
      selectedCategory: post.category,
      postId: post._id.toString(),
    });
    await tracker.setProviderContext({
      primaryProvider,
      primaryModel,
      aiProvider: post.aiProvider || primaryProvider,
      aiModel: post.aiModel || primaryModel,
      usedFallback: Boolean(post.usedFallback),
      fallbackFrom: post.fallbackFrom || null,
    });

    await tracker.completeStep("topic_selection", "Success", {
      details: `${post.category} · ${post.topic}`,
    });
    await tracker.completeStep(
      "gemini_research",
      reusedText ? "Skipped" : "Success",
      {
        details: reusedText
          ? "Reused existing generated post"
          : `${post.sourceUrls?.length || 0} grounded source(s)`,
      }
    );
    await tracker.completeStep(
      "gemini_content",
      reusedText ? "Skipped" : "Success",
      {
        details: `${post.title} (${post.aiProvider || primaryProvider}/${post.aiModel || primaryModel}${post.usedFallback ? " · fallback" : ""})`,
      }
    );
  } catch (err) {
    const providerErr = err instanceof TextProviderError ? err : null;
    const quotaExceeded =
      providerErr ? (providerErr.kind === "quota" || providerErr.kind === "rate_limit") : (err instanceof GeminiQuotaError || isGeminiQuotaError(err));
    const classified = classifyExecutionError(err, "gemini");
    const message = providerErr
      ? (providerErr.kind === "auth" || providerErr.kind === "invalid_request"
          ? `AI provider configuration error (${providerErr.provider}): ${providerErr.message}`
          : providerErr.message)
      : quotaExceeded
        ? "AI provider quota/rate limit exceeded. Daily generation stopped safely; no incomplete post was created."
        : safeErrorMessage(err);

    await tracker.completeStep("gemini_content", "Failed", { error: message });
    await tracker.skipRemainingSteps("Aborted after content generation failure.");
    await tracker.finish({
      status: "Failed",
      publishingStatus: "Skipped",
      errorProvider: classified.provider,
      errorMessage: message,
      errorDetails: classified.details,
    });

    job.status = "failed";
    job.errorMessage = message;
    await job.save();

    await logActivity({
      action: providerErr
        ? (providerErr.kind === "auth" || providerErr.kind === "invalid_request" ? "AI_PROVIDER_CONFIG_ERROR" : (quotaExceeded ? "AI_PROVIDER_RATE_LIMITED" : "AI_GENERATION_FAILED"))
        : (quotaExceeded ? "GEMINI_QUOTA_EXCEEDED" : "DAILY_GENERATION_JOB_FAILED"),
      description: message,
      status: "error",
      metadata: {
        dateKey,
        uniqueJobKey,
        timeZone,
        executionId: tracker.executionId,
        provider: providerErr?.provider,
        kind: providerErr?.kind,
        detail: quotaExceeded ? undefined : safeErrorMessage(err),
      },
    });

    return {
      alreadyCompleted: false,
      executionId: tracker.executionId,
      dateKey,
      postId: null,
      post: null,
      imageUrl: undefined,
      quotaExceeded,
      error: message,
    };
  }

  try {
    await tracker.startStep("image_generation");
    await tracker.startStep("image_optimization");
    await tracker.startStep("cloudinary_upload");
    await tracker.startStep("mongo_save");

    // Generate or reuse today's single Cloudflare Workers AI image
    const imageResult = await ensureSingleDailyImageForPost(
      post._id.toString(),
      dateKey
    );

    if (!imageResult.post.imageUrl || !imageResult.post.caption || !imageResult.post.title) {
      throw new Error(
        "Generated post is incomplete (missing title, caption, or imageUrl)."
      );
    }

    const imageDetail = imageResult.reused
      ? "Reused today's existing daily image"
      : imageResult.post.imageUrl;

    await tracker.completeStep(
      "image_generation",
      imageResult.reused ? "Skipped" : "Success",
      { details: imageDetail }
    );
    await tracker.completeStep(
      "image_optimization",
      imageResult.reused ? "Skipped" : "Success",
      { details: "WebP optimization + headline overlay" }
    );
    await tracker.completeStep(
      "cloudinary_upload",
      imageResult.reused ? "Skipped" : "Success",
      { details: imageResult.post.cloudinaryPublicId || imageResult.post.imageUrl }
    );
    await tracker.completeStep("mongo_save", "Success", {
      details: `Post ${imageResult.post._id.toString()} (${imageResult.post.status})`,
    });
    await tracker.completeStep("facebook_publish", "Skipped", {
      details: `Scheduled for ${automation?.publishingTime || "08:00"} (${timeZone})`,
    });

    await tracker.finish({
      status: "Success",
      publishingStatus: "Skipped",
    });

    job.status = "completed";
    job.completedAt = new Date();
    await job.save();

    return {
      alreadyCompleted: false,
      executionId: tracker.executionId,
      dateKey,
      postId: imageResult.post._id.toString(),
      post: imageResult.post,
      imageUrl: imageResult.post.imageUrl,
      imageReused: imageResult.reused,
    };
  } catch (err) {
    const classified = classifyExecutionError(err, "cloudflare");
    const message = safeErrorMessage(err);

    await tracker.completeStep(
      classified.provider === "cloudinary"
        ? "cloudinary_upload"
        : "image_generation",
      "Failed",
      { error: message }
    );
    await tracker.skipRemainingSteps("Aborted after image pipeline failure.");
    await tracker.finish({
      status: "Failed",
      publishingStatus: "Skipped",
      errorProvider: classified.provider,
      errorMessage: message,
      errorDetails: classified.details,
    });

    job.status = "failed";
    job.errorMessage = message;
    await job.save();

    await logActivity({
      action: "DAILY_GENERATION_JOB_FAILED",
      description: message,
      status: "error",
      metadata: {
        dateKey,
        uniqueJobKey,
        timeZone,
        executionId: tracker.executionId,
      },
    });

    return {
      alreadyCompleted: false,
      executionId: tracker.executionId,
      dateKey,
      postId: post._id.toString(),
      post,
      imageUrl: post.imageUrl || undefined,
      imageReused: false,
      imageWarning: message,
    };
  }
}
