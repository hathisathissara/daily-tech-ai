import { connectDB } from "./mongodb";
import { Automation } from "@/models/Automation";
import { Post } from "@/models/Post";
import { ImageAsset } from "@/models/ImageAsset";
import { getAISettings, getTextGenerationConfig, generateTechPostWithAI } from "./ai-content";
import { TextProviderError } from "./ai/text-generation/errors";
import { buildCloudflareTechPrompt, generateDailyImageWithBackoff, normalizeDimensions } from "./image-generator";
import { recordImageUsage } from "./image-usage";
import { publishPostToFacebook } from "./facebook";
import { DEFAULT_APP_TIMEZONE, getColomboDateKey } from "./colombo-time";
import { logActivity } from "./activity";
import { ExecutionTracker, GENERATION_STEPS, classifyExecutionError } from "./automation-execution";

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
  imageUrl?: string;
  facebookPostId?: string;
  facebookPermalink?: string;
  errorProvider?: string | null;
  error?: string;
}

export async function runAutomationTest(options: { publishToFacebook: boolean; }): Promise<AutomationTestResult> {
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
  const generationConfig = getTextGenerationConfig(settings);
  const primaryProvider = generationConfig.primaryProvider;
  const primaryModel = generationConfig.primaryModel;

  let generated;
  try {
    await tracker.startStep("topic_selection");
    await tracker.startStep("topic_context");
    await tracker.startStep("text_generation");
    generated = await generateTechPostWithAI({ timeZone });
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
      aiRequestedModel: generated.requestedModel,
      usedFallback: generated.usedFallback,
      fallbackFrom: generated.fallbackFrom,
      primaryFailureKind: generated.primaryFailureKind || "",
      primaryFailureReason: generated.primaryFailureReason || "",
    });
    await tracker.completeStep("topic_selection", "Success", { details: `${generated.category} - ${generated.topic} (${generated.topicSelectionMode})` });
    await tracker.completeStep("topic_context", "Success", { details: "Topic context prepared" });
    await tracker.completeStep("text_generation", "Success", { details: `${generated.title} (${generated.provider}/${generated.model})` });
  } catch (err) {
    const classified = classifyExecutionError(err, "tokenrouter");
    const providerErr = err instanceof TextProviderError ? err : null;
    const bothProvidersFailed = Boolean(
      providerErr &&
        providerErr.provider === "openrouter" &&
        (providerErr.fallbackFailureReason ||
          providerErr.message.startsWith(
            "Both TokenRouter primary and OpenRouter fallback failed."
          ))
    );
    const msg = providerErr
      ? bothProvidersFailed
        ? providerErr.message
        : providerErr.kind === "auth" ||
          providerErr.kind === "invalid_request" ||
          providerErr.kind === "key_expired" ||
          providerErr.kind === "ip_not_allowed"
        ? `${
            providerErr.provider === "openrouter"
              ? "OpenRouter fallback"
              : "TokenRouter primary"
          } configuration error: ${providerErr.message}`
        : providerErr.message
      : classified.message;
    await tracker.setProviderContext({
      primaryProvider,
      primaryModel,
      aiProvider:
        providerErr?.provider === "openrouter" ? "openrouter" : "tokenrouter",
      aiRequestedModel: primaryModel,
      usedFallback: bothProvidersFailed,
      fallbackFrom: bothProvidersFailed ? "tokenrouter" : null,
      primaryFailureKind:
        providerErr?.primaryFailureKind ||
        (bothProvidersFailed ? "" : providerErr?.kind || ""),
      primaryFailureReason:
        providerErr?.primaryFailureReason ||
        (providerErr ? providerErr.message : msg),
    });
    await tracker.completeStep("text_generation", "Failed", { error: msg });
    await tracker.skipRemainingSteps("Aborted after AI text generation failure.");
    await tracker.finish({ status: "Failed", publishingStatus: options.publishToFacebook ? "Failed" : "Skipped", errorProvider: classified.provider, errorMessage: msg, errorDetails: classified.details });
    return { success: false, executionId: tracker.executionId, mode: jobType, errorProvider: classified.provider, error: msg };
  }

  let uploaded: { imageUrl: string; cloudinaryPublicId: string } | null = null;
  const modelName = process.env.CLOUDFLARE_IMAGE_MODEL || settings.imageModel || "@cf/black-forest-labs/flux-2-klein-4b";
  const dimensions = normalizeDimensions(settings.imageWidth || 1080, settings.imageHeight || 1350);
  const fullPrompt = buildCloudflareTechPrompt(generated.imagePrompt || `Modern futuristic visualization of ${generated.topic}`, settings.imageStyle, generated.title, dimensions);

  try {
    await tracker.startStep("image_generation");
    await tracker.startStep("image_optimization");
    await tracker.startStep("cloudinary_upload");
    uploaded = await generateDailyImageWithBackoff({ prompt: fullPrompt, model: modelName, title: generated.title, dimensions, maxRetries: 1 });
    await recordImageUsage({ operation: "generate", success: true }).catch(() => undefined);
    await tracker.completeStep("image_generation", "Success", { details: modelName });
    await tracker.completeStep("image_optimization", "Success", { details: `${dimensions.width}x${dimensions.height} WebP + headline` });
    await tracker.completeStep("cloudinary_upload", "Success", { details: uploaded.cloudinaryPublicId });
  } catch (err) {
    await recordImageUsage({ operation: "generate", success: false, error: err }).catch(() => undefined);
    const classified = classifyExecutionError(err, "cloudflare");
    await tracker.completeStep(classified.provider === "cloudinary" ? "cloudinary_upload" : "image_generation", "Failed", { error: classified.message });
    await tracker.skipRemainingSteps("Aborted after image pipeline failure.");
    await tracker.finish({ status: "Failed", publishingStatus: options.publishToFacebook ? "Failed" : "Skipped", errorProvider: classified.provider, errorMessage: classified.message, errorDetails: classified.details });
    return { success: false, executionId: tracker.executionId, mode: jobType, topic: generated.topic, category: generated.category, imageUrl: uploaded?.imageUrl, errorProvider: classified.provider, error: classified.message };
  }

  let post;
  const image = uploaded;
  if (!image) {
    return {
      success: false,
      executionId: tracker.executionId,
      mode: jobType,
      topic: generated.topic,
      category: generated.category,
      errorProvider: "cloudflare",
      error: "Image generation failed before an image was produced.",
    };
  }
  try {
    await tracker.startStep("mongo_save");
    post = await Post.create({
      title: generated.title,
      topic: generated.topic,
      caption: generated.caption,
      hashtags: generated.hashtags,
      category: generated.category,
      imageUrl: image.imageUrl,
      cloudinaryPublicId: image.cloudinaryPublicId,
      imagePrompt: fullPrompt,
      sourceUrls: generated.sourceUrls,
      status: "Generated",
      scheduledAt: null,
      generatedAt: new Date(),
      isTest: true,
      aiProvider: generated.provider,
      aiModel: generated.model,
      aiRequestedModel: generated.requestedModel,
      primaryProvider: generated.primaryProvider,
      primaryModel: generated.primaryModel,
      primaryFailureKind: generated.primaryFailureKind || "",
      primaryFailureReason: generated.primaryFailureReason || "",
      usedFallback: generated.usedFallback,
      fallbackFrom: generated.fallbackFrom,
    });
    await ImageAsset.create({
      kind: "generated", status: "completed", sourceType: "post", postId: post._id, parentAssetId: null,
      prompt: fullPrompt, negativePrompt: "text, letters, words, numbers, typography, captions, labels, watermarks, logos, brand marks",
      modelName, imageUrl: image.imageUrl, cloudinaryPublicId: image.cloudinaryPublicId, mimeType: "image/webp",
      width: dimensions.width, height: dimensions.height, createdBy: "admin",
    });
    await tracker.setTopicContext({ postId: post._id.toString() });
    await tracker.completeStep("mongo_save", "Success", { details: `Test Post ${post._id.toString()}` });
  } catch (err) {
    const classified = classifyExecutionError(err, "database");
    await tracker.completeStep("mongo_save", "Failed", { error: classified.message });
    await tracker.skipRemainingSteps("Aborted after MongoDB save failure.");
    await tracker.finish({ status: "Failed", publishingStatus: options.publishToFacebook ? "Failed" : "Skipped", errorProvider: classified.provider, errorMessage: classified.message, errorDetails: classified.details });
    return { success: false, executionId: tracker.executionId, mode: jobType, topic: generated.topic, category: generated.category, imageUrl: uploaded?.imageUrl, errorProvider: classified.provider, error: classified.message };
  }

  if (!options.publishToFacebook) {
    await tracker.completeStep("facebook_publish", "Skipped", { details: "Test Run mode (Facebook publishing intentionally skipped)" });
    await tracker.finish({ status: "Success", publishingStatus: "Skipped" });
    await logActivity({ action: "AUTOMATION_TEST_RUN", description: `Test Run completed: "${post.title}" (${post.category} - ${post.topic})`, status: "success", metadata: { executionId: tracker.executionId, postId: post._id.toString(), isTest: true } });
    return { success: true, executionId: tracker.executionId, mode: "test_run", postId: post._id.toString(), title: post.title, topic: post.topic, category: post.category, provider: generated.provider, model: generated.model, imageUrl: post.imageUrl };
  }

  try {
    await tracker.startStep("facebook_publish");
    const published = await publishPostToFacebook(post._id.toString());
    await tracker.completeStep("facebook_publish", "Success", { details: `FB Post ID: ${published.post.facebookPostId || "N/A"}` });
    await tracker.finish({ status: "Success", publishingStatus: "Success", facebookPostId: published.post.facebookPostId || "", facebookPermalink: published.post.facebookPermalink || "" });
    await logActivity({ action: "AUTOMATION_PUBLISH_TEST", description: `Publish Test completed: "${post.title}" (FB ID: ${published.post.facebookPostId})`, status: "success", metadata: { executionId: tracker.executionId, postId: post._id.toString(), facebookPostId: published.post.facebookPostId, isTest: true } });
    return { success: true, executionId: tracker.executionId, mode: "publish_test", postId: post._id.toString(), title: post.title, topic: post.topic, category: post.category, provider: generated.provider, model: generated.model, imageUrl: post.imageUrl, facebookPostId: published.post.facebookPostId, facebookPermalink: published.post.facebookPermalink };
  } catch (err) {
    const classified = classifyExecutionError(err, "facebook");
    await tracker.completeStep("facebook_publish", "Failed", { error: classified.message });
    await tracker.finish({ status: "Failed", publishingStatus: "Failed", errorProvider: classified.provider, errorMessage: classified.message, errorDetails: classified.details });
    return { success: false, executionId: tracker.executionId, mode: "publish_test", postId: post._id.toString(), title: post.title, topic: post.topic, category: post.category, imageUrl: post.imageUrl, errorProvider: classified.provider, error: classified.message };
  }
}
