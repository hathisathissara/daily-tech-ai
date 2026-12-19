import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { getAISettings } from "@/lib/ai-content";
import {
  editStandaloneImage,
  type CloudflareImageError,
} from "@/lib/image-generator";
import {
  getImageUsage,
  recordImageUsage,
  DAILY_IMAGE_TARGET,
  fetchImageAsBuffer,
  prepareReferenceImage,
} from "@/lib/image-usage";
import { uploadPostImageToCloudinary } from "@/lib/cloudinary";
import {
  isSupportedImageMimeType,
  optimizeImageBuffer,
  ImageOptimizationError,
} from "@/lib/image-optimizer";
import { ImageAsset } from "@/models/ImageAsset";
import { Post } from "@/models/Post";
import { logActivity } from "@/lib/activity";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-models";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const schema = z.object({
  prompt: z.string().min(5).max(2000),
  assetId: z.string().optional(),
  postId: z.string().optional(),
  imageUrl: z.string().url().optional(),
  width: z.number().int().min(256).max(1920).optional(),
  height: z.number().int().min(256).max(1920).optional(),
  preserveOriginal: z.boolean().optional().default(true),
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

    const formData = await request.formData();
    const raw = {
      prompt: formData.get("prompt"),
      assetId: formData.get("assetId") || undefined,
      postId: formData.get("postId") || undefined,
      imageUrl: formData.get("imageUrl") || undefined,
      width: formData.get("width"),
      height: formData.get("height"),
      preserveOriginal: formData.get("preserveOriginal"),
    };

    const parsed = schema.safeParse({
      prompt: raw.prompt,
      assetId: raw.assetId,
      postId: raw.postId,
      imageUrl: raw.imageUrl,
      width: raw.width ? Number(raw.width) : undefined,
      height: raw.height ? Number(raw.height) : undefined,
      preserveOriginal:
        raw.preserveOriginal === null || raw.preserveOriginal === undefined
          ? true
          : raw.preserveOriginal === "true" || raw.preserveOriginal === "1",
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid edit request." },
        { status: 400 }
      );
    }

    const uploadedFile = formData.get("image");
    let sourceBuffer: Buffer | null = null;
    let sourceMimeType = "image/webp";
    let sourceUrl = parsed.data.imageUrl;
    let sourceAlreadyOptimized = false;
    const sourceAssetId = parsed.data.assetId;

    if (uploadedFile instanceof File && uploadedFile.size > 0) {
      if (uploadedFile.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "Uploaded image must be smaller than 10 MB." },
          { status: 400 }
        );
      }
      if (!isSupportedImageMimeType(uploadedFile.type)) {
        return NextResponse.json(
          {
            error: "Unsupported file type. Upload a JPEG, JPG, PNG, or WebP image.",
          },
          { status: 400 }
        );
      }

      const optimizedUpload = await optimizeImageBuffer(
        Buffer.from(await uploadedFile.arrayBuffer())
      );
      sourceBuffer = optimizedUpload.buffer;
      sourceMimeType = optimizedUpload.mimeType;
      sourceAlreadyOptimized = true;
    } else if (sourceAssetId) {
      const asset = await ImageAsset.findById(sourceAssetId);
      if (!asset?.imageUrl) {
        return NextResponse.json(
          { error: "Selected image asset was not found." },
          { status: 404 }
        );
      }
      sourceUrl = asset.imageUrl;
      sourceAlreadyOptimized = asset.mimeType === "image/webp";
    } else if (parsed.data.postId) {
      const post = await Post.findById(parsed.data.postId);
      if (!post?.imageUrl) {
        return NextResponse.json(
          { error: "Selected post does not have an image." },
          { status: 404 }
        );
      }
      sourceUrl = post.imageUrl;
    }

    if (!sourceBuffer && sourceUrl) {
      const fetched = await fetchImageAsBuffer(sourceUrl);
      sourceBuffer = fetched.buffer;
      sourceMimeType = fetched.mimeType;
    }

    if (!sourceBuffer) {
      return NextResponse.json(
        { error: "Select an existing image or upload one to edit." },
        { status: 400 }
      );
    }

    if (!sourceAlreadyOptimized) {
      const optimizedSource = await optimizeImageBuffer(sourceBuffer);
      sourceBuffer = optimizedSource.buffer;
      sourceMimeType = optimizedSource.mimeType;
    }

    const prepared = await prepareReferenceImage(sourceBuffer, sourceMimeType);

    const settings = await getAISettings();
    const model =
      process.env.CLOUDFLARE_IMAGE_MODEL ||
      settings.imageModel ||
      DEFAULT_IMAGE_MODEL;
    const width = parsed.data.width ?? settings.imageWidth ?? 1024;
    const height = parsed.data.height ?? settings.imageHeight ?? 1024;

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

    const edited = await editStandaloneImage({
      prompt: parsed.data.prompt,
      inputImages: [
        {
          buffer: prepared.buffer,
          filename: `source.${prepared.mimeType === "image/png" ? "png" : "jpg"}`,
          mimeType: prepared.mimeType,
        },
      ],
      model,
      dimensions: { width, height },
      preserveOriginal: parsed.data.preserveOriginal,
    });
    modelCallSucceeded = true;
    await recordImageUsage({ operation: "edit", success: true });

    // Upload with a new public ID so the original asset is never overwritten.
    const uploaded = await uploadPostImageToCloudinary(edited.buffer);

    const sourceType = uploadedFile
      ? "upload"
      : sourceAssetId
      ? "asset"
      : parsed.data.postId
      ? "post"
      : "upload";

    const asset = await ImageAsset.create({
      kind: "edited",
      status: "completed",
      sourceType,
      postId: parsed.data.postId || null,
      parentAssetId: sourceAssetId || null,
      prompt: parsed.data.prompt,
      negativePrompt:
        "text, letters, words, numbers, typography, captions, labels, watermarks, logos, brand marks",
      modelName: model,
      imageUrl: uploaded.imageUrl,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      mimeType: uploaded.mimeType,
      width: uploaded.width,
      height: uploaded.height,
      createdBy: "admin",
    });

    await logActivity({
      action: "CLOUDFLARE_IMAGE_EDITED",
      description: `Edited image via ${model}`,
      status: "success",
      metadata: {
        assetId: asset._id.toString(),
        parentAssetId: sourceAssetId || undefined,
        publicId: uploaded.cloudinaryPublicId,
      },
    });

    return NextResponse.json({
      success: true,
      asset,
      usage: await getImageUsage(),
    });
  } catch (error) {
    if (!modelCallSucceeded && !(error instanceof ImageOptimizationError)) {
      await recordImageUsage({
        operation: "edit",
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
      error instanceof Error ? error.message : "Image editing failed.";

    await logActivity({
      action: "CLOUDFLARE_IMAGE_EDIT_FAILED",
      description: message,
      status: "error",
    }).catch(() => undefined);

    return NextResponse.json(
      { error: message },
      { status: isQuotaError(error) ? 429 : 500 }
    );
  }
}

