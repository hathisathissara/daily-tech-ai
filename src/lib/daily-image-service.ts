import { connectDB } from "./mongodb";
import { DailyImageGeneration } from "@/models/DailyImageGeneration";
import { ImageAsset } from "@/models/ImageAsset";
import { Post } from "@/models/Post";
import { getAISettings } from "./ai-content";
import { recordImageUsage } from "./image-usage";
import {
    buildCloudflareTechPrompt,
    generateDailyImageWithBackoff,
} from "./image-generator";
import { logActivity } from "./activity";
import { getColomboDateKey } from "./colombo-time";

export { getColomboDateKey };

const STALE_LOCK_MS = 5 * 60 * 1000; // 5 minutes

export async function ensureSingleDailyImageForPost(
    postId: string,
    dateKey = getColomboDateKey()
) {
    await connectDB();

    const post = await Post.findById(postId);
    if (!post) throw new Error("Post not found.");

    // 1. Check if today's image was already generated successfully
    const existing = await DailyImageGeneration.findOne({ dateKey });
    if (existing?.status === "completed" && existing.imageUrl) {
        // Reuse today's existing image without calling Cloudflare again
        const cloudinaryPublicId = existing.cloudinaryPublicId || "";
        const imagePrompt =
            existing.prompt || post.imagePrompt || `Modern futuristic visualization of ${post.topic}`;
        if (
            post.imageUrl !== existing.imageUrl ||
            post.cloudinaryPublicId !== cloudinaryPublicId ||
            post.imagePrompt !== imagePrompt ||
            post.status !== "Scheduled"
        ) {
            post.imageUrl = existing.imageUrl;
            post.cloudinaryPublicId = cloudinaryPublicId;
            post.imagePrompt = imagePrompt;
            post.status = "Scheduled";
            await post.save();
        }
        return {
            reused: true,
            record: existing,
            post,
        };
    }

    // 2. Check if another cron worker currently holds a fresh lock
    if (
        existing?.status === "locked" &&
        existing.lockedAt &&
        Date.now() - existing.lockedAt.getTime() < STALE_LOCK_MS
    ) {
        throw new Error(
            `Daily image generation for ${dateKey} is already in progress.`
        );
    }

    const settings = await getAISettings();
    const modelName =
        process.env.CLOUDFLARE_IMAGE_MODEL ||
        settings.imageModel ||
        "@cf/black-forest-labs/flux-2-klein-4b";

    const generationDimensions = {
        width: settings.imageWidth || 1080,
        height: settings.imageHeight || 1350,
    };

    // 3. Acquire atomic lock
    let lockDoc = null;
    if (!existing) {
        try {
            lockDoc = await DailyImageGeneration.create({
                dateKey,
                status: "locked",
                postId: post._id,
                modelName,
                attempts: 1,
                lockedAt: new Date(),
            });
        } catch (err: unknown) {
            // Unique index collision (11000) means another concurrent worker just created it
            if (
                typeof err === "object" &&
                err !== null &&
                "code" in err &&
                (err as { code?: number }).code === 11000
            ) {
                throw new Error(
                    `Concurrent daily image generation detected for ${dateKey}.`
                );
            }
            throw err;
        }
    } else {
        const staleBefore = new Date(Date.now() - STALE_LOCK_MS);
        lockDoc = await DailyImageGeneration.findOneAndUpdate(
            {
                _id: existing._id,
                $or: [
                    { status: "failed" },
                    { status: "locked", lockedAt: { $lt: staleBefore } },
                ],
            },
            {
                $set: {
                    status: "locked",
                    lockedAt: new Date(),
                    postId: post._id,
                    modelName,
                    errorMessage: "",
                },
                $inc: { attempts: 1 },
            },
            { returnDocument: "after" }
        );

        if (!lockDoc) {
            throw new Error(
                `Could not acquire daily image lock for ${dateKey}.`
            );
        }
    }

    // 4. Generate exactly ONE background image via Cloudflare Workers AI (no text),
    //    then composite the exact generated title with Sharp+SVG and upload.
    const title = (post.title || "").trim();
    if (!title) {
        const message = `Post "${post._id.toString()}" is missing a title; cannot compose headline image.`;
        lockDoc.status = "failed";
        lockDoc.errorMessage = message;
        await lockDoc.save();
        await logActivity({
            action: "IMAGE_COMPOSITION_FAILED",
            description: message,
            status: "error",
            metadata: { dateKey, postId: post._id.toString(), modelName },
        });
        throw new Error(message);
    }

    const fullPrompt = buildCloudflareTechPrompt(
        post.imagePrompt || `Modern futuristic visualization of ${post.topic}`,
        settings.imageStyle,
        title,
        generationDimensions
    );

    let uploaded: { imageUrl: string; cloudinaryPublicId: string };
    try {
        uploaded = await generateDailyImageWithBackoff({
            prompt: fullPrompt,
            model: modelName,
            title,
            dimensions: generationDimensions,
            maxRetries: 2,
        });
    } catch (err) {
        const message =
            err instanceof Error ? err.message : "Daily image generation failed.";

        await recordImageUsage({
            operation: "generate",
            success: false,
            error: err,
        }).catch(() => undefined);

        lockDoc.status = "failed";
        lockDoc.errorMessage = message;
        await lockDoc.save();

        await logActivity({
            action: "DAILY_IMAGE_FAILED",
            description: `Daily image generation failed (${dateKey}): ${message}`,
            status: "error",
            metadata: { dateKey, postId: post._id.toString(), modelName },
        });

        throw err;
    }

    lockDoc.status = "completed";
    lockDoc.imageUrl = uploaded.imageUrl;
    lockDoc.cloudinaryPublicId = uploaded.cloudinaryPublicId;
    lockDoc.prompt = fullPrompt;
    lockDoc.generatedAt = new Date();
    lockDoc.errorMessage = "";
    await lockDoc.save();

    await recordImageUsage({ operation: "generate", success: true });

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
        width: generationDimensions.width,
        height: generationDimensions.height,
        createdBy: "system",
    });

    post.imageUrl = uploaded.imageUrl;
    post.cloudinaryPublicId = uploaded.cloudinaryPublicId;
    post.imagePrompt = fullPrompt;
    post.status = "Scheduled";
    await post.save();

    await logActivity({
        action: "DAILY_IMAGE_GENERATED",
        description: `Generated daily 4:5 background via ${modelName} and composited exact title`,
        status: "success",
        metadata: {
            dateKey,
            postId: post._id.toString(),
            publicId: uploaded.cloudinaryPublicId,
            titleComposited: true,
        },
    });

    return {
        reused: false,
        record: lockDoc,
        post,
    };
}






