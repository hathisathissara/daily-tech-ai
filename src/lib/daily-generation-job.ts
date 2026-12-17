import { connectDB } from "./mongodb";
import { AutomationJob } from "@/models/AutomationJob";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { Post, type IPost } from "@/models/Post";
import { createGeneratedPostRecord } from "./gemini";
import {
    ensureSingleDailyImageForPost,
    getColomboDateKey,
} from "./daily-image-service";
import { logActivity } from "./activity";

export function getTodayColomboPublishTime(
    dateKey = getColomboDateKey()
): Date {
    // 08:00:00 Asia/Colombo (+05:30)
    return new Date(`${dateKey}T08:00:00+05:30`);
}

export async function runDailyContentGenerationJob() {
    await connectDB();

    const dateKey = getColomboDateKey();
    const uniqueJobKey = `daily-generate-${dateKey}`;
    const scheduledPublishAt = getTodayColomboPublishTime(dateKey);

    // Check if today's generation job already completed
    const existingJob = await AutomationJob.findOne({ uniqueJobKey });
    if (existingJob?.status === "completed") {
        const [existingPost, existingImage] = await Promise.all([
            Post.findOne({ scheduledAt: scheduledPublishAt }),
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

    let job = existingJob;
    if (!job) {
        job = await AutomationJob.create({
            jobType: "generate",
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

    let post: IPost;
    try {
        // Reuse today's scheduled post if text was already created on an earlier attempt
        const existingPost = await Post.findOne({
            scheduledAt: scheduledPublishAt,
        });
        post = existingPost ||
            await createGeneratedPostRecord({
                scheduledAt: scheduledPublishAt,
            });
    } catch (err) {
        const message =
            err instanceof Error ? err.message : "Daily generation job failed.";
        job.status = "failed";
        job.errorMessage = message;
        await job.save();

        await logActivity({
            action: "DAILY_GENERATION_JOB_FAILED",
            description: message,
            status: "error",
            metadata: { dateKey, uniqueJobKey },
        });

        throw err;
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
        const message =
            err instanceof Error ? err.message : "Daily image generation failed.";
        job.status = "failed";
        job.errorMessage = message;
        await job.save();

        await logActivity({
            action: "DAILY_GENERATION_JOB_FAILED",
            description: message,
            status: "error",
            metadata: { dateKey, uniqueJobKey },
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