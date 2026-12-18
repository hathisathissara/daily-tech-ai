import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { uploadPostImageToCloudinary } from "@/lib/cloudinary";
import {
  isSupportedImageMimeType,
  optimizeImageBuffer,
  ImageOptimizationError,
} from "@/lib/image-optimizer";
import { getImageUsage } from "@/lib/image-usage";
import { ImageAsset } from "@/models/ImageAsset";
import { logActivity } from "@/lib/activity";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const formData = await request.formData();
    const file = formData.get("image");
    const rawPostId = formData.get("postId");
    const postId = typeof rawPostId === "string" ? rawPostId : undefined;

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Choose an image file to upload." },
        { status: 400 }
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Uploaded image must be smaller than 10 MB." },
        { status: 400 }
      );
    }
    if (!isSupportedImageMimeType(file.type)) {
      return NextResponse.json(
        {
          error: "Unsupported file type. Upload a JPEG, JPG, PNG, or WebP image.",
        },
        { status: 400 }
      );
    }

    // Convert and compress once, then upload that WebP buffer directly.
    const optimized = await optimizeImageBuffer(
      Buffer.from(await file.arrayBuffer())
    );
    const uploaded = await uploadPostImageToCloudinary(optimized.buffer, {
      alreadyOptimized: true,
    });

    const asset = await ImageAsset.create({
      kind: "uploaded",
      status: "completed",
      sourceType: "upload",
      postId: postId || null,
      parentAssetId: null,
      prompt: `Uploaded image: ${file.name}`,
      modelName: "manual-upload",
      imageUrl: uploaded.imageUrl,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      mimeType: uploaded.mimeType,
      width: uploaded.width,
      height: uploaded.height,
      createdBy: "admin",
    });

    await logActivity({
      action: "IMAGE_UPLOADED",
      description: "Uploaded and optimized a WebP image",
      status: "success",
      metadata: {
        assetId: asset._id.toString(),
        publicId: uploaded.cloudinaryPublicId,
        originalWidth: optimized.originalWidth,
        originalHeight: optimized.originalHeight,
        width: uploaded.width,
        height: uploaded.height,
      },
    });

    return NextResponse.json({
      success: true,
      asset,
      usage: await getImageUsage(),
    });
  } catch (error) {
    if (error instanceof ImageOptimizationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Image upload failed. Please try again." },
      { status: 500 }
    );
  }
}
