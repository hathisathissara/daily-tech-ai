import { connectDB } from "./mongodb";
import { Post } from "@/models/Post";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Automation } from "@/models/Automation";
import { ActivityLog } from "@/models/ActivityLog";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { AISettings } from "@/models/AISettings";
import { AutomationExecution } from "@/models/AutomationExecution";
import { TextGenerationLog } from "@/models/TextGenerationLog";
import { getTextGenerationConfig } from "./ai-content";
import { getProviderKeysOverview } from "./ai/provider-service";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextProviderId,
} from "./ai/text-generation/types";
import { getColomboDateKey } from "./colombo-time";
import { getImageUsage } from "./image-usage";
import {
  ActivityItem,
  AIEngineStatusPreview,
  DailyMetric,
  DashboardStats,
  ImageUsageSummary,
  KeyExpirationWarningPreview,
  PublishedPostPreview,
  ScheduledPostPreview,
} from "@/types/dashboard";

function getColomboDayBounds() {
  const now = new Date();
  const colomboOffsetMs = 5.5 * 60 * 60 * 1000;
  const colomboNow = new Date(now.getTime() + colomboOffsetMs);
  const startOfColomboDay = new Date(Date.UTC(colomboNow.getUTCFullYear(), colomboNow.getUTCMonth(), colomboNow.getUTCDate()) - colomboOffsetMs);
  const startOfColomboMonth = new Date(Date.UTC(colomboNow.getUTCFullYear(), colomboNow.getUTCMonth(), 1) - colomboOffsetMs);
  return { startOfColomboDay, startOfColomboMonth };
}

function providerLabelFor(provider: TextProviderId | null): string {
  return provider === "openrouter" ? "OpenRouter Fallback" : "TokenRouter AI Engine";
}

export async function getDashboardOverview() {
  await connectDB();
  const { startOfColomboDay, startOfColomboMonth } = getColomboDayBounds();
  const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);

  const [totalPosts, publishedThisMonth, todaysPosts, scheduledPosts, failedPosts, fbAccount, automation, nextScheduledDoc, recentPublishedDocs, recentActivityDocs, recentPostDocs, aiSettingsDoc, latestGenExec, latestTextLog, keyOverview] = await Promise.all([
    Post.countDocuments(),
    Post.countDocuments({ status: "Published", publishedAt: { $gte: startOfColomboMonth } }),
    Post.countDocuments({ createdAt: { $gte: startOfColomboDay } }),
    Post.countDocuments({ status: "Scheduled" }),
    Post.countDocuments({ status: "Failed" }),
    FacebookAccount.findOne({ connectionStatus: "Connected" }).lean(),
    Automation.findOne().lean(),
    Post.findOne({ status: "Scheduled", scheduledAt: { $ne: null } }).sort({ scheduledAt: 1 }).lean(),
    Post.find({ status: "Published" }).sort({ publishedAt: -1 }).limit(5).lean(),
    ActivityLog.find().sort({ createdAt: -1 }).limit(8).lean(),
    Post.find({ $or: [{ status: "Published", publishedAt: { $gte: sevenDaysAgo } }, { status: "Failed", updatedAt: { $gte: sevenDaysAgo } }] }).select("status publishedAt updatedAt").lean(),
    AISettings.findOne().lean(),
    AutomationExecution.findOne({ jobType: { $in: ["generate", "test_run", "publish_test", "special_date_generate"] }, status: { $in: ["Success", "Failed"] } }).sort({ startedAt: -1 }).lean(),
    TextGenerationLog.findOne({ operation: { $in: ["content", "regenerate"] } }).sort({ createdAt: -1 }).lean(),
    getProviderKeysOverview().catch(() => ({ states: null, warnings: [] })),
  ]);

  const generationConfig = getTextGenerationConfig({
    primaryTextModel:
      (aiSettingsDoc?.primaryTextModel as string | undefined) ||
      (aiSettingsDoc?.textModel as string | undefined) ||
      TOKENROUTER_DEFAULT_MODEL,
    textModel: (aiSettingsDoc?.textModel as string | undefined) || TOKENROUTER_DEFAULT_MODEL,
    fallbackTextModel:
      (aiSettingsDoc?.fallbackTextModel as string | undefined) ||
      OPENROUTER_DEFAULT_MODEL,
    allowPaidModels: Boolean(aiSettingsDoc?.allowPaidModels),
  });

  const primaryConfigured = Boolean(keyOverview.states?.tokenrouter.configured);
  const fallbackConfigured = Boolean(keyOverview.states?.openrouter.configured);
  const keyWarnings: KeyExpirationWarningPreview[] = keyOverview.warnings.map((warning) => ({
    provider: warning.provider,
    level: warning.level as KeyExpirationWarningPreview["level"],
    title: warning.title,
    message: warning.message,
    notice: warning.notice,
    remainingDays: warning.remainingDays,
    expiresAtLabel: warning.expiresAtLabel,
  }));

  const baseEngine = {
    primaryProvider: "tokenrouter" as const,
    primaryLabel: "TokenRouter",
    primaryModel: generationConfig.primaryModel,
    primaryConfigured,
    fallbackProvider: "openrouter" as const,
    fallbackLabel: "OpenRouter",
    fallbackModel: generationConfig.fallbackModel,
    fallbackConfigured,
    selectedModel: generationConfig.primaryModel,
    keyWarnings,
  };

  const execTime = latestGenExec?.startedAt ? new Date(latestGenExec.startedAt).getTime() : 0;
  const logTime = latestTextLog?.createdAt ? new Date(latestTextLog.createdAt).getTime() : 0;

  let aiEngine: AIEngineStatusPreview;
  if (execTime >= logTime && latestGenExec) {
    const failed = latestGenExec.status === "Failed";
    const usedFallback = Boolean(latestGenExec.usedFallback);
    const actualProvider =
      (latestGenExec.aiProvider as TextProviderId | undefined) ||
      (usedFallback ? "openrouter" : "tokenrouter");
    const activeProvider = failed ? null : actualProvider;
    aiEngine = {
      ...baseEngine,
      provider: actualProvider,
      providerLabel: providerLabelFor(activeProvider),
      returnedModel: latestGenExec.aiModel || undefined,
      requestedModel:
        latestGenExec.aiRequestedModel ||
        (usedFallback ? generationConfig.fallbackModel : generationConfig.primaryModel),
      configured: primaryConfigured,
      status: failed ? "Failed" : usedFallback ? "Active (Fallback)" : "Active",
      errorMessage: failed ? latestGenExec.errorMessage || "Generation failed." : undefined,
      lastUpdatedAt: new Date(latestGenExec.completedAt || latestGenExec.startedAt).toISOString(),
      activeProvider,
      activeProviderLabel: activeProvider ? providerLabelFor(activeProvider) : null,
      usedFallback,
      fallbackFrom: usedFallback ? "tokenrouter" : null,
      primaryFailureKind:
        latestGenExec.primaryFailureKind ||
        (latestGenExec.primaryFailureReason ? "fallback" : ""),
      primaryFailureReason: latestGenExec.primaryFailureReason || "",
    };
  } else if (latestTextLog) {
    const failed = latestTextLog.status === "error";
    const usedFallback = Boolean(latestTextLog.usedFallback);
    const actualProvider =
      (latestTextLog.provider as TextProviderId | undefined) ||
      (usedFallback ? "openrouter" : "tokenrouter");
    const activeProvider = failed ? null : actualProvider;
    aiEngine = {
      ...baseEngine,
      provider: actualProvider,
      providerLabel: providerLabelFor(activeProvider),
      returnedModel: latestTextLog.modelName || undefined,
      requestedModel:
        latestTextLog.requestedModel ||
        (usedFallback ? generationConfig.fallbackModel : generationConfig.primaryModel),
      configured: primaryConfigured,
      status: failed ? "Failed" : usedFallback ? "Active (Fallback)" : "Active",
      errorMessage: failed ? latestTextLog.errorMessage || "Generation failed." : undefined,
      lastUpdatedAt: new Date(latestTextLog.createdAt).toISOString(),
      activeProvider,
      activeProviderLabel: activeProvider ? providerLabelFor(activeProvider) : null,
      usedFallback,
      fallbackFrom: usedFallback ? "tokenrouter" : null,
      primaryFailureKind: latestTextLog.primaryFailureKind || "",
      primaryFailureReason: latestTextLog.primaryFailureReason || "",
    };
  } else {
    aiEngine = {
      ...baseEngine,
      provider: "tokenrouter",
      providerLabel: providerLabelFor(primaryConfigured ? "tokenrouter" : null),
      configured: primaryConfigured,
      status: primaryConfigured ? "Active" : "Not Configured",
      errorMessage: primaryConfigured
        ? undefined
        : fallbackConfigured
        ? "TokenRouter primary API key is not configured. Add a TokenRouter key to enable primary generation; OpenRouter fallback is configured."
        : "No text provider API keys are configured. Add a TokenRouter key in AI Settings.",
      activeProvider: primaryConfigured ? "tokenrouter" : null,
      activeProviderLabel: primaryConfigured ? providerLabelFor("tokenrouter") : null,
      usedFallback: false,
      fallbackFrom: null,
      primaryFailureKind: "",
      primaryFailureReason: "",
    };
  }

  const stats: DashboardStats = {
    totalPosts,
    publishedThisMonth,
    todaysPosts,
    scheduledPosts,
    failedPosts,
    aiStatus: aiEngine.status === "Failed" ? "Error" : aiEngine.status === "Not Configured" ? "Not Configured" : "Operational",
    facebookStatus: fbAccount ? "Operational" : "Disconnected",
    automationEnabled: Boolean(automation?.enabled),
  };

  const nextScheduledPost: ScheduledPostPreview | null = nextScheduledDoc ? {
    id: nextScheduledDoc._id.toString(),
    title: nextScheduledDoc.title,
    category: nextScheduledDoc.category,
    scheduledAt: nextScheduledDoc.scheduledAt ? new Date(nextScheduledDoc.scheduledAt).toLocaleString("en-US", { timeZone: "Asia/Colombo" }) : "",
    status: nextScheduledDoc.status,
    imageUrl: nextScheduledDoc.imageUrl,
  } : null;

  const recentPublished: PublishedPostPreview[] = recentPublishedDocs.map((doc) => ({
    id: doc._id.toString(),
    title: doc.title,
    category: doc.category,
    publishedAt: doc.publishedAt ? new Date(doc.publishedAt).toLocaleDateString("en-US", { timeZone: "Asia/Colombo" }) : "",
    facebookPostId: doc.facebookPostId,
    facebookPermalink: doc.facebookPermalink,
    imageUrl: doc.imageUrl,
  }));

  const recentActivity: ActivityItem[] = recentActivityDocs.map((doc) => ({
    id: doc._id.toString(),
    action: doc.action,
    description: doc.description,
    status: doc.status,
    createdAt: new Date(doc.createdAt).toLocaleTimeString("en-US", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }),
  }));

  const buckets = new Map<string, { published: number; failed: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toLocaleDateString("en-US", { timeZone: "Asia/Colombo", month: "short", day: "numeric" });
    buckets.set(key, { published: 0, failed: 0 });
  }
  for (const p of recentPostDocs) {
    const refDate = p.status === "Published" && p.publishedAt ? p.publishedAt : p.updatedAt;
    const key = new Date(refDate).toLocaleDateString("en-US", { timeZone: "Asia/Colombo", month: "short", day: "numeric" });
    const entry = buckets.get(key);
    if (entry) {
      if (p.status === "Published") entry.published += 1;
      if (p.status === "Failed") entry.failed += 1;
    }
  }
  const performanceData: DailyMetric[] = Array.from(buckets.entries()).map(([date, counts]) => ({ date, published: counts.published, failed: counts.failed }));
  const imageUsage: ImageUsageSummary = await getImageUsage();
  const todayKey = getColomboDateKey();
  const todayImageDoc = await DailyImageGeneration.findOne({ dateKey: todayKey }).lean();
  const dailyImage = {
    dateKey: todayKey,
    status: todayImageDoc?.status ?? ("not_run" as const),
    imageUrl: todayImageDoc?.imageUrl || undefined,
    modelName: todayImageDoc?.modelName || process.env.CLOUDFLARE_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b",
    generatedAt: todayImageDoc?.generatedAt ? new Date(todayImageDoc.generatedAt).toLocaleString("en-US", { timeZone: "Asia/Colombo" }) : undefined,
    errorMessage: todayImageDoc?.errorMessage || undefined,
  };

  return { stats, aiEngine, nextScheduledPost, recentPublished, recentActivity, performanceData, dailyImage, imageUsage };
}
