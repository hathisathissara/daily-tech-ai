import { connectDB } from "./mongodb";
import { Post } from "@/models/Post";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Automation } from "@/models/Automation";
import { ActivityLog } from "@/models/ActivityLog";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { AISettings } from "@/models/AISettings";
import { AutomationExecution } from "@/models/AutomationExecution";
import { TextGenerationLog } from "@/models/TextGenerationLog";
import { listTextProviders } from "./ai/text-generation";
import { getColomboDateKey } from "./colombo-time";
import { getImageUsage } from "./image-usage";
import { getGeminiQuotaStatus } from "./gemini-quota";
import {
  ActivityItem,
  AIEngineStatusPreview,
  DailyMetric,
  DashboardStats,
  GeminiQuotaStatusPreview,
  ImageUsageSummary,
  PublishedPostPreview,
  ScheduledPostPreview,
  TextProviderType,
} from "@/types/dashboard";

function getColomboDayBounds() {
  // Asia/Colombo is UTC+05:30
  const now = new Date();
  const colomboOffsetMs = 5.5 * 60 * 60 * 1000;
  const colomboNow = new Date(now.getTime() + colomboOffsetMs);

  const startOfColomboDay = new Date(
    Date.UTC(
      colomboNow.getUTCFullYear(),
      colomboNow.getUTCMonth(),
      colomboNow.getUTCDate()
    ) - colomboOffsetMs
  );

  const startOfColomboMonth = new Date(
    Date.UTC(colomboNow.getUTCFullYear(), colomboNow.getUTCMonth(), 1) -
      colomboOffsetMs
  );

  return { startOfColomboDay, startOfColomboMonth };
}

export async function getDashboardOverview() {
  await connectDB();

  const { startOfColomboDay, startOfColomboMonth } = getColomboDayBounds();
  const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);

  const [
    totalPosts,
    publishedThisMonth,
    todaysPosts,
    scheduledPosts,
    failedPosts,
    fbAccount,
    automation,
    nextScheduledDoc,
    recentPublishedDocs,
    recentActivityDocs,
    recentPostDocs,
    aiSettingsDoc,
    latestGenExec,
    latestTextLog,
  ] = await Promise.all([
    Post.countDocuments(),
    Post.countDocuments({
      status: "Published",
      publishedAt: { $gte: startOfColomboMonth },
    }),
    Post.countDocuments({
      createdAt: { $gte: startOfColomboDay },
    }),
    Post.countDocuments({ status: "Scheduled" }),
    Post.countDocuments({ status: "Failed" }),
    FacebookAccount.findOne({ connectionStatus: "Connected" }).lean(),
    Automation.findOne().lean(),
    Post.findOne({ status: "Scheduled", scheduledAt: { $ne: null } })
      .sort({ scheduledAt: 1 })
      .lean(),
    Post.find({ status: "Published" })
      .sort({ publishedAt: -1 })
      .limit(5)
      .lean(),
    ActivityLog.find().sort({ createdAt: -1 }).limit(8).lean(),
    Post.find({
      $or: [
        { status: "Published", publishedAt: { $gte: sevenDaysAgo } },
        { status: "Failed", updatedAt: { $gte: sevenDaysAgo } },
      ],
    })
      .select("status publishedAt updatedAt")
      .lean(),
    AISettings.findOne().lean(),
    AutomationExecution.findOne({
      jobType: { $in: ["generate", "test_run", "publish_test"] },
      status: { $in: ["Success", "Failed"] },
    })
      .sort({ startedAt: -1 })
      .lean(),
    TextGenerationLog.findOne({
      operation: { $in: ["content", "regenerate"] },
    })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const geminiQuota: GeminiQuotaStatusPreview = await getGeminiQuotaStatus();

  const primaryProvider = ((aiSettingsDoc?.primaryTextProvider as TextProviderType | undefined) ||
    "openrouter") as TextProviderType;
  const primaryModel =
    (aiSettingsDoc?.primaryTextModel as string | undefined) ||
    (primaryProvider === "gemini"
      ? (aiSettingsDoc?.textModel as string | undefined) ||
        process.env.GEMINI_TEXT_MODEL ||
        "gemini-3.5-flash-lite"
      : primaryProvider === "groq"
      ? "openai/gpt-oss-120b"
      : "openrouter/free");

  const configuredProviders = listTextProviders();
  const isPrimaryConfigured = Boolean(
    configuredProviders.find((p) => p.id === primaryProvider)?.configured
  );

  const execTime = latestGenExec?.startedAt
    ? new Date(latestGenExec.startedAt).getTime()
    : 0;
  const logTime = latestTextLog?.createdAt
    ? new Date(latestTextLog.createdAt).getTime()
    : 0;

  let aiEngine: AIEngineStatusPreview;
  if (execTime >= logTime && latestGenExec) {
    if (latestGenExec.status === "Failed") {
      aiEngine = {
        primaryProvider,
        primaryModel,
        activeProvider: (latestGenExec.aiProvider || primaryProvider) as TextProviderType,
        activeModel: latestGenExec.aiModel || primaryModel,
        usedFallback: Boolean(latestGenExec.usedFallback),
        fallbackFrom: (latestGenExec.fallbackFrom as TextProviderType | null) || null,
        status: "Failed",
        errorMessage: latestGenExec.errorMessage || "Generation failed.",
        lastUpdatedAt: new Date(
          latestGenExec.completedAt || latestGenExec.startedAt
        ).toISOString(),
      };
    } else {
      const actualProvider = (latestGenExec.aiProvider || primaryProvider) as TextProviderType;
      const actualModel = latestGenExec.aiModel || primaryModel;
      const usedFallback = Boolean(latestGenExec.usedFallback);
      aiEngine = {
        primaryProvider,
        primaryModel,
        activeProvider: actualProvider,
        activeModel: actualModel,
        usedFallback,
        fallbackFrom: (latestGenExec.fallbackFrom as TextProviderType | null) || null,
        status: usedFallback ? "Active (Fallback)" : "Active",
        lastUpdatedAt: new Date(
          latestGenExec.completedAt || latestGenExec.startedAt
        ).toISOString(),
      };
    }
  } else if (latestTextLog) {
    if (latestTextLog.status === "error") {
      aiEngine = {
        primaryProvider,
        primaryModel,
        activeProvider: (latestTextLog.provider as TextProviderType) || primaryProvider,
        activeModel: latestTextLog.modelName || primaryModel,
        usedFallback: Boolean(latestTextLog.usedFallback),
        fallbackFrom: (latestTextLog.fallbackFrom as TextProviderType | null) || null,
        status: "Failed",
        errorMessage: latestTextLog.errorMessage || "Generation failed.",
        lastUpdatedAt: new Date(latestTextLog.createdAt).toISOString(),
      };
    } else {
      const actualProvider = (latestTextLog.provider as TextProviderType) || primaryProvider;
      const actualModel = latestTextLog.modelName || primaryModel;
      const usedFallback = Boolean(latestTextLog.usedFallback);
      aiEngine = {
        primaryProvider,
        primaryModel,
        activeProvider: actualProvider,
        activeModel: actualModel,
        usedFallback,
        fallbackFrom: (latestTextLog.fallbackFrom as TextProviderType | null) || null,
        status: usedFallback ? "Active (Fallback)" : "Active",
        lastUpdatedAt: new Date(latestTextLog.createdAt).toISOString(),
      };
    }
  } else {
    aiEngine = {
      primaryProvider,
      primaryModel,
      activeProvider: primaryProvider,
      activeModel: primaryModel,
      usedFallback: false,
      fallbackFrom: null,
      status: isPrimaryConfigured ? "Active" : "Not Configured",
    };
  }

  const stats: DashboardStats = {
    totalPosts,
    publishedThisMonth,
    todaysPosts,
    scheduledPosts,
    failedPosts,
    aiStatus:
      aiEngine.status === "Failed"
        ? "Error"
        : aiEngine.status === "Not Configured"
        ? "Not Configured"
        : "Operational",
    facebookStatus: fbAccount ? "Operational" : "Disconnected",
    automationEnabled: Boolean(automation?.enabled),
  };

  const nextScheduledPost: ScheduledPostPreview | null = nextScheduledDoc
    ? {
        id: nextScheduledDoc._id.toString(),
        title: nextScheduledDoc.title,
        category: nextScheduledDoc.category,
        scheduledAt: nextScheduledDoc.scheduledAt
          ? new Date(nextScheduledDoc.scheduledAt).toLocaleString("en-US", {
              timeZone: "Asia/Colombo",
            })
          : "",
        status: nextScheduledDoc.status,
        imageUrl: nextScheduledDoc.imageUrl,
      }
    : null;

  const recentPublished: PublishedPostPreview[] = recentPublishedDocs.map(
    (doc) => ({
      id: doc._id.toString(),
      title: doc.title,
      category: doc.category,
      publishedAt: doc.publishedAt
        ? new Date(doc.publishedAt).toLocaleDateString("en-US", {
            timeZone: "Asia/Colombo",
          })
        : "",
      facebookPostId: doc.facebookPostId,
      facebookPermalink: doc.facebookPermalink,
      imageUrl: doc.imageUrl,
    })
  );

  const recentActivity: ActivityItem[] = recentActivityDocs.map((doc) => ({
    id: doc._id.toString(),
    action: doc.action,
    description: doc.description,
    status: doc.status,
    createdAt: new Date(doc.createdAt).toLocaleTimeString("en-US", {
      timeZone: "Asia/Colombo",
      hour: "2-digit",
      minute: "2-digit",
    }),
  }));

  // Build 7-day metric buckets
  const buckets = new Map<string, { published: number; failed: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toLocaleDateString("en-US", {
      timeZone: "Asia/Colombo",
      month: "short",
      day: "numeric",
    });
    buckets.set(key, { published: 0, failed: 0 });
  }

  for (const p of recentPostDocs) {
    const refDate =
      p.status === "Published" && p.publishedAt ? p.publishedAt : p.updatedAt;
    const key = new Date(refDate).toLocaleDateString("en-US", {
      timeZone: "Asia/Colombo",
      month: "short",
      day: "numeric",
    });
    const entry = buckets.get(key);
    if (entry) {
      if (p.status === "Published") entry.published += 1;
      if (p.status === "Failed") entry.failed += 1;
    }
  }

  const performanceData: DailyMetric[] = Array.from(buckets.entries()).map(
    ([date, counts]) => ({
      date,
      published: counts.published,
      failed: counts.failed,
    })
  );
  const imageUsage: ImageUsageSummary = await getImageUsage();
  const todayKey = getColomboDateKey();
  const todayImageDoc = await DailyImageGeneration.findOne({
    dateKey: todayKey,
  }).lean();

  const dailyImage = {
    dateKey: todayKey,
    status: todayImageDoc?.status ?? ("not_run" as const),
    imageUrl: todayImageDoc?.imageUrl || undefined,
    modelName:
      todayImageDoc?.modelName ||
      process.env.CLOUDFLARE_IMAGE_MODEL ||
      "@cf/black-forest-labs/flux-2-klein-4b",
    generatedAt: todayImageDoc?.generatedAt
      ? new Date(todayImageDoc.generatedAt).toLocaleString("en-US", {
          timeZone: "Asia/Colombo",
        })
      : undefined,
    errorMessage: todayImageDoc?.errorMessage || undefined,
  };
  return {
    stats,
    aiEngine,
    nextScheduledPost,
    recentPublished,
    recentActivity,
    performanceData,
    dailyImage,
    imageUsage,
    geminiQuota,
  };
}
