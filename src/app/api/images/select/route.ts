import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { ImageAsset } from "@/models/ImageAsset";
import { Post } from "@/models/Post";
import { logActivity } from "@/lib/activity";

const selectSchema = z.object({
  assetId: z.string().min(1),
  postId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const body = await request.json();
    const parsed = selectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Asset ID and post ID are required." },
        { status: 400 }
      );
    }

    const [asset, post] = await Promise.all([
      ImageAsset.findById(parsed.data.assetId),
      Post.findById(parsed.data.postId),
    ]);

    if (!asset?.imageUrl || asset.status !== "completed") {
      return NextResponse.json({ error: "Image asset not found." }, { status: 404 });
    }
    if (!post) {
      return NextResponse.json({ error: "Post not found." }, { status: 404 });
    }

    post.imageUrl = asset.imageUrl;
    post.cloudinaryPublicId = asset.cloudinaryPublicId || "";
    await post.save();

    await logActivity({
      action: "IMAGE_SELECTED_FOR_POST",
      description: `Selected image for "${post.title}"`,
      status: "info",
      metadata: {
        postId: post._id.toString(),
        assetId: asset._id.toString(),
        kind: asset.kind,
      },
    });

    return NextResponse.json({ success: true, post, asset });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to select final image." },
      { status: 500 }
    );
  }
}
