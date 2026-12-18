import { connectDB } from "./mongodb";
import { Post } from "@/models/Post";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Automation } from "@/models/Automation";
import { ActivityLog } from "@/models/ActivityLog";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { getColomboDateKey } from "./colombo-time";
import { getImageUsage } from "./image-usage";
import { getGeminiQuotaStatus } from "./gemini-quota";
import {
  ActivityItem,
  DailyMetric,
  DashboardStats,
  GeminiQuotaStatusPreview,
  ImageUsageSummary,
  PublishedPostPreview,
  ScheduledPostPreview,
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
  ]);

  const geminiQuota: GeminiQuotaStatusPreview = await getGeminiQuotaStatus();

  const stats: DashboardStats = {
    totalPosts,
    publishedThisMonth,
    todaysPosts,
    scheduledPosts,
    failedPosts,
    aiStatus:
      geminiQuota.status === "exceeded"
        ? "Error"
        : process.env.GEMINI_API_KEY
        ? "Operational"
        : "Not Configured",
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
    const refDate = p.status === "Published" && p.publishedAt ? p.publishedAt : p.updatedAt;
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
    nextScheduledPost,
    recentPublished,
    recentActivity,
    performanceData,
    dailyImage,
    imageUsage,
    geminiQuota,
  };
}





