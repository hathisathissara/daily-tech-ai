import { connectDB } from "./mongodb";
import { Automation } from "@/models/Automation";
import { AutomationJob } from "@/models/AutomationJob";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Post } from "@/models/Post";
import { decryptText } from "./crypto";
import { publishPostToFacebook } from "./facebook";
import { getColomboDateKey } from "./daily-image-service";
import { logActivity } from "./activity";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

function getColomboDayStart(): Date {
    const dateKey = getColomboDateKey();
    return new Date(`${dateKey}T00:00:00+05:30`);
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
}) {
    await connectDB();

    const automation = await Automation.findOne();
    if (
        !options?.ignoreAutomationToggle &&
        (!automation?.enabled || !automation?.automaticPublishing)
    ) {
        return {
            skipped: true,
            reason: "Automation or automatic publishing is disabled.",
        };
    }

    const dateKey = getColomboDateKey();
    const uniqueJobKey = `daily-publish-${dateKey}`;

    // 1. Check if today's publish job already completed
    const existingJob = await AutomationJob.findOne({ uniqueJobKey });
    if (existingJob?.status === "completed") {
        return { skipped: true, reason: `Already published for ${dateKey}.` };
    }

    // 2. Check if any post was already published today (Asia/Colombo)
    const alreadyPublishedToday = await Post.findOne({
        status: "Published",
        publishedAt: { $gte: getColomboDayStart() },
    });
    if (alreadyPublishedToday) {
        return {
            skipped: true,
            reason: `Post "${alreadyPublishedToday.title}" already published today.`,
        };
    }

    let job = existingJob;
    if (!job) {
        job = await AutomationJob.create({
            jobType: "publish",
            scheduledAt: new Date(),
            status: "running",
            uniqueJobKey,
            attempts: 1,
            lastAttemptAt: new Date(),
        });
    } else {
        job.status = "running";
        job.attempts += 1;
        job.lastAttemptAt = new Date();
        job.errorMessage = "";
        await job.save();
    }

    try {
        // Reconcile any stuck "Publishing" post first
        const stuckPost = await Post.findOne({ status: "Publishing" });
        if (stuckPost) {
            const reconciled = await reconcileTimedOutPost(stuckPost._id.toString());
            if (reconciled) {
                job.status = "completed";
                job.completedAt = new Date();
                await job.save();
                return { reconciled: true, postId: stuckPost._id.toString() };
            }
        }

        // Find next due Scheduled post
        const post = await Post.findOne({
            status: "Scheduled",
            scheduledAt: { $lte: new Date() },
        }).sort({ scheduledAt: 1 });

        if (!post) {
            job.status = "failed";
            job.errorMessage = "No scheduled post due for publishing.";
            await job.save();
            return { skipped: true, reason: "No scheduled post due for publishing." };
        }

        // Assign idempotency key before publishing
        if (!post.idempotencyKey) {
            post.idempotencyKey = `fb-publish-${dateKey}-${post._id.toString()}`;
            await post.save();
        }

        const result = await publishPostToFacebook(post._id.toString());

        job.status = "completed";
        job.completedAt = new Date();
        await job.save();

        return {
            success: true,
            postId: result.post._id.toString(),
            facebookPostId: result.post.facebookPostId,
        };
    } catch (err) {
        const message =
            err instanceof Error ? err.message : "Automated publishing failed.";
        job.status = "failed";
        job.errorMessage = message;
        await job.save();

        await logActivity({
            action: "DAILY_PUBLISH_JOB_FAILED",
            description: message,
            status: "error",
            metadata: { dateKey, uniqueJobKey },
        });

        throw err;
    }
}

export async function runRecoveryJob() {
    await connectDB();

    const automation = await Automation.findOne();
    if (!automation?.enabled || !automation?.automaticPublishing) {
        return { skipped: true, reason: "Automation disabled." };
    }

    const retryLimit = automation.retryLimit ?? 3;
    const dateKey = getColomboDateKey();

    // Check if already published today
    const publishedToday = await Post.findOne({
        status: "Published",
        publishedAt: { $gte: getColomboDayStart() },
    });
    if (publishedToday) {
        return { skipped: true, reason: "Already published today." };
    }

    // Reconcile any timed-out "Publishing" post
    const stuck = await Post.findOne({ status: "Publishing" });
    if (stuck) {
        const reconciled = await reconcileTimedOutPost(stuck._id.toString());
        if (reconciled) {
            return { recovered: true, reconciled: true, postId: stuck._id.toString() };
        }
        stuck.status = "Failed";
        await stuck.save();
    }

    // Retry failed scheduled post within retryLimit (reusing existing image)
    const failedPost = await Post.findOne({
        status: "Failed",
        scheduledAt: { $gte: getColomboDayStart(), $lte: new Date() },
        retryCount: { $lt: retryLimit },
    }).sort({ updatedAt: 1 });

    if (!failedPost) {
        return { skipped: true, reason: "No eligible failed post to recover." };
    }

    // Exponential backoff with jitter (1.5s–3.5s before retry)
    const delay = 1500 + Math.floor(Math.random() * 2000);
    await new Promise((r) => setTimeout(r, delay));

    await logActivity({
        action: "RECOVERY_RETRY",
        description: `Retrying failed post "${failedPost.title}" (attempt ${failedPost.retryCount + 1
            }/${retryLimit})`,
        status: "warning",
        metadata: { dateKey, postId: failedPost._id.toString() },
    });

    const result = await publishPostToFacebook(failedPost._id.toString());
    return {
        recovered: true,
        postId: result.post._id.toString(),
        facebookPostId: result.post.facebookPostId,
    };
}