import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { getAISettings } from "@/lib/ai-content";
import {
  buildCloudflareTechPrompt,
  generateStandaloneImage,
  type CloudflareImageError,
} from "@/lib/image-generator";
import {
  getImageUsage,
  recordImageUsage,
  DAILY_IMAGE_TARGET,
} from "@/lib/image-usage";
import { uploadPostImageToCloudinary } from "@/lib/cloudinary";
import { overlayHeadlineOnImage } from "@/lib/image-compositor";
import { ImageOptimizationError } from "@/lib/image-optimizer";
import { ImageAsset } from "@/models/ImageAsset";
import { Post } from "@/models/Post";
import { logActivity } from "@/lib/activity";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-models";

const NO_TEXT_NEGATIVE =
  "text, letters, words, numbers, typography, captions, labels, watermarks, logos, brand marks, readable UI";

const requestSchema = z.object({
  prompt: z.string().min(5).max(2000),
  style: z.string().max(500).optional(),
  width: z.number().int().min(256).max(1920).optional(),
  height: z.number().int().min(256).max(1920).optional(),
  postId: z.string().optional(),
  addHeadline: z.boolean().optional().default(false),
});

function isQuotaError(error: unknown): boolean {
  const cfError = error as CloudflareImageError;
  return Boolean(cfError?.quota);
}

export async function POST(request: NextRequest) {
  let modelCallSucceeded = false;

  try {
    await requireAdmin();
    await connectDB();

    const body = await request.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const settings = await getAISettings();
    const model =
      process.env.CLOUDFLARE_IMAGE_MODEL ||
      settings.imageModel ||
      DEFAULT_IMAGE_MODEL;
    const width = parsed.data.width ?? settings.imageWidth ?? 1080;
    const height = parsed.data.height ?? settings.imageHeight ?? 1350;
    const style = parsed.data.style ?? settings.imageStyle;

    // The model only produces a text-free background. The exact generated title
    // is composited separately when requested.
    const prompt = buildCloudflareTechPrompt(
      parsed.data.prompt,
      style,
      undefined,
      { width, height }
    );

    const usage = await getImageUsage();
    if (usage.total >= DAILY_IMAGE_TARGET) {
      return NextResponse.json(
        {
          error: `Daily image target of ${DAILY_IMAGE_TARGET} has been reached. Cloudflare usage limits are respected.`,
          usage,
        },
        { status: 429 }
      );
    }

    const generated = await generateStandaloneImage({
      prompt,
      model,
      dimensions: { width, height },
    });
    modelCallSucceeded = true;
    await recordImageUsage({ operation: "generate", success: true });

    let finalBuffer = generated.buffer;
    let finalWidth = generated.dimensions.width;
    let finalHeight = generated.dimensions.height;
    let headlineComposited = false;

    if (parsed.data.addHeadline && parsed.data.postId) {
      const post = await Post.findById(parsed.data.postId);
      if (post?.title) {
        const composed = await overlayHeadlineOnImage({
          backgroundBuffer: generated.buffer,
          title: post.title,
        });
        finalBuffer = composed.buffer;
        finalWidth = composed.width;
        finalHeight = composed.height;
        headlineComposited = true;
      }
    }

    const uploaded = await uploadPostImageToCloudinary(finalBuffer);

    const asset = await ImageAsset.create({
      kind: "generated",
      status: "completed",
      sourceType: parsed.data.postId ? "post" : "prompt",
      postId: parsed.data.postId || null,
      parentAssetId: null,
      prompt,
      negativePrompt: NO_TEXT_NEGATIVE,
      modelName: model,
      imageUrl: uploaded.imageUrl,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      mimeType: uploaded.mimeType,
      width: uploaded.width,
      height: uploaded.height,
      createdBy: "admin",
    });

    await logActivity({
      action: "CLOUDFLARE_IMAGE_GENERATED",
      description: `Generated image via ${model} (${finalWidth}x${finalHeight})`,
      status: "success",
      metadata: {
        assetId: asset._id.toString(),
        model,
        publicId: uploaded.cloudinaryPublicId,
        headlineComposited,
      },
    });

    return NextResponse.json({
      success: true,
      asset,
      usage: await getImageUsage(),
    });
  } catch (error) {
    if (!modelCallSucceeded) {
      await recordImageUsage({
        operation: "generate",
        success: false,
        error,
      }).catch(() => undefined);
    }

    if (error instanceof ImageOptimizationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const message =
      error instanceof Error ? error.message : "Image generation failed.";

    await logActivity({
      action: "CLOUDFLARE_IMAGE_FAILED",
      description: message,
      status: "error",
    }).catch(() => undefined);

    return NextResponse.json(
      { error: message },
      { status: isQuotaError(error) ? 429 : 500 }
    );
  }
}


