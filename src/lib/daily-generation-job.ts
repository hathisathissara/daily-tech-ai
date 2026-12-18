import { connectDB } from "./mongodb";
import { AutomationJob } from "@/models/AutomationJob";
import { Automation } from "@/models/Automation";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { Post, type IPost } from "@/models/Post";
import { createGeneratedPostRecord } from "./gemini";
import {
    ensureSingleDailyImageForPost,
} from "./daily-image-service";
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
import { logActivity } from "./activity";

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

export async function runDailyContentGenerationJob() {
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

    // Check if today's generation job already completed
    const existingJob = await AutomationJob.findOne({ uniqueJobKey });
    if (existingJob?.status === "completed") {
        const [existingPost, existingImage] = await Promise.all([
            Post.findOne({
                $or: [
                    { scheduledAt: scheduledPublishAt },
                    { idempotencyKey: `daily-${dateKey}` },
                ],
            }),
            DailyImageGeneration.findOne({ dateKey }),
        ]);
        if (
            existingPost &&
            existingImage?.status === "completed" &&
            existingImage.imageUrl
        ) {
            const imageResult = await ensureSingleDailyImageForPost(
                existingPost._id.toString(),
                dateKey
            );
            return {
                alreadyCompleted: true,
                dateKey,
                postId: imageResult.post._id.toString(),
                post: imageResult.post,
                imageUrl: imageResult.post.imageUrl,
                imageReused: true,
            };
        }

        return {
            alreadyCompleted: true,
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
        return {
            alreadyRunning: true,
            dateKey,
            postId: null,
            post: null,
            skipped: true,
            reason: "Daily generation is already running in another worker.",
        };
    }

    let post: IPost;
    try {
        // Reuse today's scheduled post if text was already created on an earlier attempt.
        const existingPost = await Post.findOne({
            $or: [
                { scheduledAt: scheduledPublishAt },
                { idempotencyKey: `daily-${dateKey}` },
            ],
        });
        post =
            existingPost ||
            (await createGeneratedPostRecord({
                scheduledAt: scheduledPublishAt,
                idempotencyKey: `daily-${dateKey}`,
                timeZone,
            }));
    } catch (err) {
        const quotaExceeded =
            err instanceof GeminiQuotaError || isGeminiQuotaError(err);
        const message = quotaExceeded
            ? "Gemini quota exceeded. Daily generation stopped safely; no incomplete post was created."
            : safeErrorMessage(err);

        job.status = "failed";
        job.errorMessage = message;
        await job.save();

        await logActivity({
            action: quotaExceeded
                ? "GEMINI_QUOTA_EXCEEDED"
                : "DAILY_GENERATION_JOB_FAILED",
            description: message,
            status: "error",
            metadata: {
                dateKey,
                uniqueJobKey,
                timeZone,
                detail: quotaExceeded ? undefined : safeErrorMessage(err),
            },
        });

        return {
            alreadyCompleted: false,
            dateKey,
            postId: null,
            post: null,
            imageUrl: undefined,
            quotaExceeded,
            error: message,
        };
    }

    try {
        // Generate or reuse today's single Cloudflare Workers AI image
        const imageResult = await ensureSingleDailyImageForPost(
            post._id.toString(),
            dateKey
        );

        job.status = "completed";
        job.completedAt = new Date();
        await job.save();

        return {
            alreadyCompleted: false,
            dateKey,
            postId: imageResult.post._id.toString(),
            post: imageResult.post,
            imageUrl: imageResult.post.imageUrl,
            imageReused: imageResult.reused,
        };
    } catch (err) {
        const message = safeErrorMessage(err);
        job.status = "failed";
        job.errorMessage = message;
        await job.save();

        await logActivity({
            action: "DAILY_GENERATION_JOB_FAILED",
            description: message,
            status: "error",
            metadata: { dateKey, uniqueJobKey, timeZone },
        });

        return {
            alreadyCompleted: false,
            dateKey,
            postId: post._id.toString(),
            post,
            imageUrl: post.imageUrl || undefined,
            imageReused: false,
            imageWarning: message,
        };
    }
}
