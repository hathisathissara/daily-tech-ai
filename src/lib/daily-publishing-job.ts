import { connectDB } from "./mongodb";
import { Automation } from "@/models/Automation";
import { AutomationJob } from "@/models/AutomationJob";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Post } from "@/models/Post";
import { decryptText } from "./crypto";
import { publishPostToFacebook } from "./facebook";
import {
  DEFAULT_APP_TIMEZONE,
  getColomboDateKey,
  getZonedDateTime,
} from "./colombo-time";
import { logActivity } from "./activity";
import {
  ExecutionTracker,
  PUBLISHING_STEPS,
  classifyExecutionError,
} from "./automation-execution";
import type { ExecutionTriggerType } from "@/models/AutomationExecution";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";
const STALE_PUBLISH_JOB_MS = 10 * 60 * 1000;

function getZonedDayStart(dateKey: string, timeZone: string): Date {
  return getZonedDateTime(dateKey, "00:00", timeZone);
}

/**
 * If a previous publish request timed out while status was "Publishing",
 * check recent Facebook Page posts before retrying to avoid duplicate posts.
 */
async function reconcileTimedOutPost(postId: string): Promise<boolean> {
  const post = await Post.findById(postId);
  if (!post || post.status !== "Publishing") return false;

  const account = await FacebookAccount.findOne({
    connectionStatus: "Connected",
  });
  if (!account) return false;

  try {
    const token = decryptText(account.encryptedPageAccessToken);
    const res = await fetch(
      `${GRAPH_BASE}/${encodeURIComponent(
        account.pageId
      )}/posts?fields=id,message,created_time,permalink_url&limit=5&access_token=${encodeURIComponent(
        token
      )}`
    );
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.data)) return false;

    const snippet = post.caption.slice(0, 60).trim();
    const matched = data.data.find(
      (item: { id: string; message?: string; permalink_url?: string }) =>
        item.message && item.message.includes(snippet)
    );

    if (matched) {
      post.status = "Published";
      post.facebookPostId = matched.id;
      post.facebookPermalink =
        matched.permalink_url || `https://www.facebook.com/${matched.id}`;
      post.publishedAt = new Date(matched.created_time || Date.now());
      post.errorMessage = "";
      await post.save();

      await logActivity({
        action: "FACEBOOK_RECONCILED",
        description: `Reconciled timed-out post "${post.title}" from Facebook Page`,
        status: "success",
        metadata: { postId: post._id.toString(), facebookPostId: matched.id },
      });
      return true;
    }
  } catch (err) {
    console.warn("Reconciliation check failed:", err);
  }
  return false;
}

export async function runDailyPublishingJob(options?: {
  ignoreAutomationToggle?: boolean;
  triggerType?: ExecutionTriggerType;
}) {
  await connectDB();

  const automation = await Automation.findOne().lean();
  const timeZone = automation?.timezone || DEFAULT_APP_TIMEZONE;
  const dateKey = getColomboDateKey(new Date(), timeZone);
  const dayStart = getZonedDayStart(dateKey, timeZone);

  const tracker = await ExecutionTracker.start({
    jobType: "publish",
    triggerType: options?.triggerType ?? "Manual",
    isTest: false,
    timezone: timeZone,
    dateKey,
    stepsTemplate: PUBLISHING_STEPS,
    publishingStatus: "Pending",
  });

  if (
    !options?.ignoreAutomationToggle &&
    (!automation?.enabled || !automation?.automaticPublishing)
  ) {
    await tracker.skipRemainingSteps(
      "Automation or automatic publishing is disabled."
    );
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: "Automation or automatic publishing is disabled.",
    };
  }

  const uniqueJobKey = `daily-publish-${dateKey}`;

  // 1. Check if today's publish job already completed
  const existingJob = await AutomationJob.findOne({ uniqueJobKey });
  if (existingJob?.status === "completed") {
    await tracker.skipRemainingSteps(`Already published for ${dateKey}.`);
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: `Already published for ${dateKey}.`,
    };
  }

  // 2. Check if any non-test post was already published today in configured timezone
  const alreadyPublishedToday = await Post.findOne({
    isTest: { $ne: true },
    status: "Published",
    publishedAt: { $gte: dayStart },
  });
  if (alreadyPublishedToday) {
    await tracker.setTopicContext({
      selectedTopic: alreadyPublishedToday.topic,
      selectedCategory: alreadyPublishedToday.category,
      postId: alreadyPublishedToday._id.toString(),
    });
    await tracker.skipRemainingSteps(
      `Post "${alreadyPublishedToday.title}" already published today.`
    );
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
      facebookPostId: alreadyPublishedToday.facebookPostId,
      facebookPermalink: alreadyPublishedToday.facebookPermalink,
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: `Post "${alreadyPublishedToday.title}" already published today.`,
    };
  }

  // 3. Atomically claim the publish job to prevent concurrent duplicate publishes
  const staleBefore = new Date(Date.now() - STALE_PUBLISH_JOB_MS);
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
        jobType: "publish",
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
      "Daily publishing is already running in another worker."
    );
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: "Daily publishing is already running in another worker.",
    };
  }

  try {
    await tracker.startStep("reconcile_check");
    // Reconcile any stuck "Publishing" non-test post first
    const stuckPost = await Post.findOne({
      isTest: { $ne: true },
      status: "Publishing",
    });
    if (stuckPost) {
      const reconciled = await reconcileTimedOutPost(stuckPost._id.toString());
      if (reconciled) {
        const updatedStuck = await Post.findById(stuckPost._id).lean();
        await tracker.setTopicContext({
          selectedTopic: stuckPost.topic,
          selectedCategory: stuckPost.category,
          postId: stuckPost._id.toString(),
        });
        await tracker.completeStep("reconcile_check", "Success", {
          details: `Reconciled post ${stuckPost._id.toString()}`,
        });
        await tracker.skipRemainingSteps("Post reconciled from Facebook.");
        await tracker.finish({
          status: "Success",
          publishingStatus: "Success",
          facebookPostId: updatedStuck?.facebookPostId || "",
          facebookPermalink: updatedStuck?.facebookPermalink || "",
        });
        job.status = "completed";
        job.completedAt = new Date();
        await job.save();
        return {
          reconciled: true,
          executionId: tracker.executionId,
          postId: stuckPost._id.toString(),
        };
      }
    }
    await tracker.completeStep("reconcile_check", "Success", {
      details: "No stuck posts found",
    });

    await tracker.startStep("load_scheduled_post");
    // Find next due Scheduled non-test post with complete content and image.
    // Exclude special-date posts (handled by special-date publisher) to avoid duplicate publishing.
    const post = await Post.findOne({
      isTest: { $ne: true },
      status: "Scheduled",
      scheduledAt: { $lte: new Date() },
      imageUrl: { $exists: true, $ne: "" },
      title: { $exists: true, $ne: "" },
      caption: { $exists: true, $ne: "" },
      $and: [
        { $or: [{ idempotencyKey: { $exists: false } }, { idempotencyKey: null }, { idempotencyKey: { $not: /^special-date-/ } }] },
      ],
    }).sort({ scheduledAt: 1 });

    if (!post) {
      const msg = "No complete scheduled post due for publishing.";
      await tracker.completeStep("load_scheduled_post", "Skipped", {
        details: msg,
      });
      await tracker.completeStep("facebook_publish", "Skipped", {
        details: msg,
      });
      await tracker.finish({
        status: "Skipped",
        publishingStatus: "Skipped",
      });
      job.status = "failed";
      job.errorMessage = msg;
      await job.save();
      return {
        skipped: true,
        executionId: tracker.executionId,
        reason: msg,
      };
    }

    await tracker.setTopicContext({
      selectedTopic: post.topic,
      selectedCategory: post.category,
      postId: post._id.toString(),
    });
    await tracker.completeStep("load_scheduled_post", "Success", {
      details: `Post ${post._id.toString()} (${post.category})`,
    });

    // Assign idempotency key before publishing
    if (!post.idempotencyKey) {
      post.idempotencyKey = `fb-publish-${dateKey}-${post._id.toString()}`;
      await post.save();
    }

    await tracker.startStep("facebook_publish");
    const result = await publishPostToFacebook(post._id.toString());

    await tracker.completeStep("facebook_publish", "Success", {
      details: `FB Post ID: ${result.post.facebookPostId || "N/A"}`,
    });
    await tracker.finish({
      status: "Success",
      publishingStatus: "Success",
      facebookPostId: result.post.facebookPostId || "",
      facebookPermalink: result.post.facebookPermalink || "",
    });

    job.status = "completed";
    job.completedAt = new Date();
    await job.save();

    return {
      success: true,
      executionId: tracker.executionId,
      postId: result.post._id.toString(),
      facebookPostId: result.post.facebookPostId,
      facebookPermalink: result.post.facebookPermalink,
    };
  } catch (err) {
    const classified = classifyExecutionError(err, "facebook");
    const message =
      err instanceof Error ? err.message : "Automated publishing failed.";

    await tracker.completeStep("facebook_publish", "Failed", {
      error: message,
    });
    await tracker.finish({
      status: "Failed",
      publishingStatus: "Failed",
      errorProvider: classified.provider,
      errorMessage: message,
      errorDetails: classified.details,
    });

    job.status = "failed";
    job.errorMessage = message;
    await job.save();

    await logActivity({
      action: "DAILY_PUBLISH_JOB_FAILED",
      description: message,
      status: "error",
      metadata: {
        dateKey,
        uniqueJobKey,
        timeZone,
        executionId: tracker.executionId,
      },
    });

    throw err;
  }
}

export async function runRecoveryJob(options?: {
  triggerType?: ExecutionTriggerType;
}) {
  await connectDB();

  const automation = await Automation.findOne().lean();
  const timeZone = automation?.timezone || DEFAULT_APP_TIMEZONE;
  const dateKey = getColomboDateKey(new Date(), timeZone);
  const dayStart = getZonedDayStart(dateKey, timeZone);

  const tracker = await ExecutionTracker.start({
    jobType: "recovery",
    triggerType: options?.triggerType ?? "Manual",
    isTest: false,
    timezone: timeZone,
    dateKey,
    stepsTemplate: PUBLISHING_STEPS,
    publishingStatus: "Pending",
  });

  if (!automation?.enabled || !automation?.automaticPublishing) {
    await tracker.skipRemainingSteps("Automation disabled.");
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: "Automation disabled.",
    };
  }

  const retryLimit = automation.retryLimit ?? 3;

  // Check if already published today (non-test)
  const publishedToday = await Post.findOne({
    isTest: { $ne: true },
    status: "Published",
    publishedAt: { $gte: dayStart },
  });
  if (publishedToday) {
    await tracker.skipRemainingSteps("Already published today.");
    await tracker.finish({
      status: "Skipped",
      publishingStatus: "Skipped",
      facebookPostId: publishedToday.facebookPostId || "",
      facebookPermalink: publishedToday.facebookPermalink || "",
    });
    return {
      skipped: true,
      executionId: tracker.executionId,
      reason: "Already published today.",
    };
  }

  try {
    await tracker.startStep("reconcile_check");
    const stuck = await Post.findOne({
      isTest: { $ne: true },
      status: "Publishing",
    });
    if (stuck) {
      const reconciled = await reconcileTimedOutPost(stuck._id.toString());
      if (reconciled) {
        const updated = await Post.findById(stuck._id).lean();
        await tracker.setTopicContext({
          selectedTopic: stuck.topic,
          selectedCategory: stuck.category,
          postId: stuck._id.toString(),
        });
        await tracker.completeStep("reconcile_check", "Success", {
          details: `Reconciled post ${stuck._id.toString()}`,
        });
        await tracker.skipRemainingSteps("Post reconciled from Facebook.");
        await tracker.finish({
          status: "Success",
          publishingStatus: "Success",
          facebookPostId: updated?.facebookPostId || "",
          facebookPermalink: updated?.facebookPermalink || "",
        });
        return {
          recovered: true,
          reconciled: true,
          executionId: tracker.executionId,
          postId: stuck._id.toString(),
        };
      }
      stuck.status = "Failed";
      await stuck.save();
    }
    await tracker.completeStep("reconcile_check", "Success", {
      details: "Reconciliation check complete",
    });

    await tracker.startStep("load_scheduled_post");
    // Retry failed scheduled post within retryLimit (reusing existing image)
    const failedPost = await Post.findOne({
      isTest: { $ne: true },
      status: "Failed",
      scheduledAt: { $gte: dayStart, $lte: new Date() },
      retryCount: { $lt: retryLimit },
      imageUrl: { $exists: true, $ne: "" },
    }).sort({ updatedAt: 1 });

    if (!failedPost) {
      const msg = "No eligible failed post to recover.";
      await tracker.completeStep("load_scheduled_post", "Skipped", {
        details: msg,
      });
      await tracker.completeStep("facebook_publish", "Skipped", {
        details: msg,
      });
      await tracker.finish({
        status: "Skipped",
        publishingStatus: "Skipped",
      });
      return {
        skipped: true,
        executionId: tracker.executionId,
        reason: msg,
      };
    }

    await tracker.setTopicContext({
      selectedTopic: failedPost.topic,
      selectedCategory: failedPost.category,
      postId: failedPost._id.toString(),
    });
    await tracker.completeStep("load_scheduled_post", "Success", {
      details: `Retrying post ${failedPost._id.toString()}`,
    });

    // Exponential backoff with jitter (1.5s–3.5s before retry)
    const delay = 1500 + Math.floor(Math.random() * 2000);
    await new Promise((r) => setTimeout(r, delay));

    await logActivity({
      action: "RECOVERY_RETRY",
      description: `Retrying failed post "${failedPost.title}" (attempt ${
        failedPost.retryCount + 1
      }/${retryLimit})`,
      status: "warning",
      metadata: {
        dateKey,
        postId: failedPost._id.toString(),
        executionId: tracker.executionId,
      },
    });

    await tracker.startStep("facebook_publish");
    const result = await publishPostToFacebook(failedPost._id.toString());

    await tracker.completeStep("facebook_publish", "Success", {
      details: `FB Post ID: ${result.post.facebookPostId || "N/A"}`,
    });
    await tracker.finish({
      status: "Success",
      publishingStatus: "Success",
      facebookPostId: result.post.facebookPostId || "",
      facebookPermalink: result.post.facebookPermalink || "",
    });

    return {
      recovered: true,
      executionId: tracker.executionId,
      postId: result.post._id.toString(),
      facebookPostId: result.post.facebookPostId,
      facebookPermalink: result.post.facebookPermalink,
    };
  } catch (err) {
    const classified = classifyExecutionError(err, "facebook");
    const message =
      err instanceof Error ? err.message : "Recovery publishing failed.";
    await tracker.completeStep("facebook_publish", "Failed", {
      error: message,
    });
    await tracker.finish({
      status: "Failed",
      publishingStatus: "Failed",
      errorProvider: classified.provider,
      errorMessage: message,
      errorDetails: classified.details,
    });
    throw err;
  }
}
