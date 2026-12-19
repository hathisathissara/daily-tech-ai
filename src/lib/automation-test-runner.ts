import { connectDB } from "./mongodb";
import { Automation } from "@/models/Automation";
import { Post } from "@/models/Post";
import { ImageAsset } from "@/models/ImageAsset";
import { generateTechPostWithGemini, getAISettings } from "./gemini";
import { TextProviderError } from "./ai/text-generation/errors";
import {
  buildCloudflareTechPrompt,
  generateDailyImageWithBackoff,
  normalizeDimensions,
} from "./image-generator";
import { recordImageUsage } from "./image-usage";
import { publishPostToFacebook } from "./facebook";
import { DEFAULT_APP_TIMEZONE, getColomboDateKey } from "./colombo-time";
import { logActivity } from "./activity";
import {
  ExecutionTracker,
  GENERATION_STEPS,
  classifyExecutionError,
} from "./automation-execution";

export interface AutomationTestResult {
  success: boolean;
  executionId: string;
  mode: "test_run" | "publish_test";
  postId?: string;
  title?: string;
  topic?: string;
  category?: string;
  provider?: string;
  model?: string;
  usedFallback?: boolean;
  fallbackFrom?: string | null;
  imageUrl?: string;
  facebookPostId?: string;
  facebookPermalink?: string;
  errorProvider?: string | null;
  error?: string;
}

export async function runAutomationTest(options: {
  publishToFacebook: boolean;
}): Promise<AutomationTestResult> {
  await connectDB();

  const automation = await Automation.findOne().lean();
  const timeZone = automation?.timezone || DEFAULT_APP_TIMEZONE;
  const dateKey = getColomboDateKey(new Date(), timeZone);
  const jobType = options.publishToFacebook ? "publish_test" : "test_run";

  const tracker = await ExecutionTracker.start({
    jobType,
    triggerType: "Manual",
    isTest: true,
    timezone: timeZone,
    dateKey,
    stepsTemplate: GENERATION_STEPS,
    publishingStatus: options.publishToFacebook ? "Pending" : "Skipped",
  });

  const settings = await getAISettings();
  const primaryProvider = settings.primaryTextProvider || "openrouter";
  const primaryModel = settings.primaryTextModel || settings.textModel || "";

  let generated;
  try {
    await tracker.startStep("topic_selection");
    await tracker.startStep("gemini_research");
    await tracker.startStep("gemini_content");

    generated = await generateTechPostWithGemini({ timeZone });

    await tracker.setTopicContext({
      selectedTopic: generated.topic,
      selectedCategory: generated.category,
      topicSelectionMode: generated.topicSelectionMode,
      selectionDay: generated.selectionDay,
    });
    await tracker.setProviderContext({
      primaryProvider,
      primaryModel,
      aiProvider: generated.provider,
      aiModel: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
    });

    await tracker.completeStep("topic_selection", "Success", {
      details: `${generated.category} · ${generated.topic} (${generated.topicSelectionMode})`,
    });
    await tracker.completeStep("gemini_research", "Success", {
      details: generated.isEvergreen
        ? "Evergreen fallback"
        : `${generated.sourceUrls.length} grounded source(s)`,
    });
    await tracker.completeStep("gemini_content", "Success", {
      details: `${generated.title} (${generated.provider}/${generated.model}${generated.usedFallback ? " · fallback" : ""})`,
    });
  } catch (err) {
    const classified = classifyExecutionError(err, "gemini");
    const msg = err instanceof TextProviderError && (err.kind === "auth" || err.kind === "invalid_request")
      ? `AI provider configuration error (${err.provider}): ${err.message}`
      : classified.message;
    await tracker.setProviderContext({
      primaryProvider,
      primaryModel,
    });
    await tracker.completeStep("gemini_content", "Failed", {
      error: msg,
    });
    await tracker.skipRemainingSteps("Aborted after Gemini failure.");
    await tracker.finish({
      status: "Failed",
      publishingStatus: options.publishToFacebook ? "Failed" : "Skipped",
      errorProvider: classified.provider,
      errorMessage: msg,
      errorDetails: classified.details,
    });

    return {
      success: false,
      executionId: tracker.executionId,
      mode: jobType,
      errorProvider: classified.provider,
      error: msg,
    };
  }

  let uploaded: { imageUrl: string; cloudinaryPublicId: string };
  const modelName =
    process.env.CLOUDFLARE_IMAGE_MODEL ||
    settings.imageModel ||
    "@cf/black-forest-labs/flux-2-klein-4b";
  const dimensions = normalizeDimensions(
    settings.imageWidth || 1080,
    settings.imageHeight || 1350
  );
  const fullPrompt = buildCloudflareTechPrompt(
    generated.imagePrompt || `Modern futuristic visualization of ${generated.topic}`,
    settings.imageStyle,
    generated.title,
    dimensions
  );

  try {
    await tracker.startStep("image_generation");
    await tracker.startStep("image_optimization");
    await tracker.startStep("cloudinary_upload");

    uploaded = await generateDailyImageWithBackoff({
      prompt: fullPrompt,
      model: modelName,
      title: generated.title,
      dimensions,
      maxRetries: 1,
    });

    await recordImageUsage({ operation: "generate", success: true }).catch(
      () => undefined
    );

    await tracker.completeStep("image_generation", "Success", {
      details: modelName,
    });
    await tracker.completeStep("image_optimization", "Success", {
      details: `${dimensions.width}x${dimensions.height} WebP + headline`,
    });
    await tracker.completeStep("cloudinary_upload", "Success", {
      details: uploaded.cloudinaryPublicId,
    });
  } catch (err) {
    await recordImageUsage({
      operation: "generate",
      success: false,
      error: err,
    }).catch(() => undefined);

    const classified = classifyExecutionError(err, "cloudflare");
    await tracker.completeStep(
      classified.provider === "cloudinary"
        ? "cloudinary_upload"
        : "image_generation",
      "Failed",
      { error: classified.message }
    );
    await tracker.skipRemainingSteps("Aborted after image pipeline failure.");
    await tracker.finish({
      status: "Failed",
      publishingStatus: options.publishToFacebook ? "Failed" : "Skipped",
      errorProvider: classified.provider,
      errorMessage: classified.message,
      errorDetails: classified.details,
    });

    return {
      success: false,
      executionId: tracker.executionId,
      mode: jobType,
      topic: generated.topic,
      category: generated.category,
      errorProvider: classified.provider,
      error: classified.message,
    };
  }

  let post;
  try {
    await tracker.startStep("mongo_save");

    post = await Post.create({
      title: generated.title,
      topic: generated.topic,
      caption: generated.caption,
      hashtags: generated.hashtags,
      category: generated.category,
      imageUrl: uploaded.imageUrl,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      imagePrompt: fullPrompt,
      sourceUrls: generated.sourceUrls,
      status: "Generated",
      scheduledAt: null,
      generatedAt: new Date(),
      isTest: true,
      aiProvider: generated.provider,
      aiModel: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
    });

    await ImageAsset.create({
      kind: "generated",
      status: "completed",
      sourceType: "post",
      postId: post._id,
      parentAssetId: null,
      prompt: fullPrompt,
      negativePrompt:
        "text, letters, words, numbers, typography, captions, labels, watermarks, logos, brand marks",
      modelName,
      imageUrl: uploaded.imageUrl,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      mimeType: "image/webp",
      width: dimensions.width,
      height: dimensions.height,
      createdBy: "admin",
    });

    await tracker.setTopicContext({ postId: post._id.toString() });
    await tracker.completeStep("mongo_save", "Success", {
      details: `Test Post ${post._id.toString()}`,
    });
  } catch (err) {
    const classified = classifyExecutionError(err, "database");
    await tracker.completeStep("mongo_save", "Failed", {
      error: classified.message,
    });
    await tracker.skipRemainingSteps("Aborted after MongoDB save failure.");
    await tracker.finish({
      status: "Failed",
      publishingStatus: options.publishToFacebook ? "Failed" : "Skipped",
      errorProvider: classified.provider,
      errorMessage: classified.message,
      errorDetails: classified.details,
    });

    return {
      success: false,
      executionId: tracker.executionId,
      mode: jobType,
      topic: generated.topic,
      category: generated.category,
      imageUrl: uploaded.imageUrl,
      errorProvider: classified.provider,
      error: classified.message,
    };
  }

  if (!options.publishToFacebook) {
    await tracker.completeStep("facebook_publish", "Skipped", {
      details: "Test Run mode (Facebook publishing intentionally skipped)",
    });
    await tracker.finish({
      status: "Success",
      publishingStatus: "Skipped",
    });

    await logActivity({
      action: "AUTOMATION_TEST_RUN",
      description: `Test Run completed: "${post.title}" (${post.category} · ${post.topic})`,
      status: "success",
      metadata: {
        executionId: tracker.executionId,
        postId: post._id.toString(),
        isTest: true,
      },
    });

    return {
      success: true,
      executionId: tracker.executionId,
      mode: "test_run",
      postId: post._id.toString(),
      title: post.title,
      topic: post.topic,
      category: post.category,
      provider: generated.provider,
      model: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
      imageUrl: post.imageUrl,
    };
  }

  try {
    await tracker.startStep("facebook_publish");
    const published = await publishPostToFacebook(post._id.toString());

    await tracker.completeStep("facebook_publish", "Success", {
      details: `FB Post ID: ${published.post.facebookPostId || "N/A"}`,
    });
    await tracker.finish({
      status: "Success",
      publishingStatus: "Success",
      facebookPostId: published.post.facebookPostId || "",
      facebookPermalink: published.post.facebookPermalink || "",
    });

    await logActivity({
      action: "AUTOMATION_PUBLISH_TEST",
      description: `Publish Test completed: "${post.title}" (FB ID: ${published.post.facebookPostId})`,
      status: "success",
      metadata: {
        executionId: tracker.executionId,
        postId: post._id.toString(),
        facebookPostId: published.post.facebookPostId,
        isTest: true,
      },
    });

    return {
      success: true,
      executionId: tracker.executionId,
      mode: "publish_test",
      postId: post._id.toString(),
      title: post.title,
      topic: post.topic,
      category: post.category,
      provider: generated.provider,
      model: generated.model,
      usedFallback: Boolean(generated.usedFallback),
      fallbackFrom: generated.fallbackFrom || null,
      imageUrl: post.imageUrl,
      facebookPostId: published.post.facebookPostId,
      facebookPermalink: published.post.facebookPermalink,
    };
  } catch (err) {
    const classified = classifyExecutionError(err, "facebook");
    await tracker.completeStep("facebook_publish", "Failed", {
      error: classified.message,
    });
    await tracker.finish({
      status: "Failed",
      publishingStatus: "Failed",
      errorProvider: classified.provider,
      errorMessage: classified.message,
      errorDetails: classified.details,
    });

    return {
      success: false,
      executionId: tracker.executionId,
      mode: "publish_test",
      postId: post._id.toString(),
      title: post.title,
      topic: post.topic,
      category: post.category,
      imageUrl: post.imageUrl,
      errorProvider: classified.provider,
      error: classified.message,
    };
  }
}
