import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { getImageUsage } from "@/lib/image-usage";
import { ImageAsset } from "@/models/ImageAsset";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const { searchParams } = new URL(request.url);
    const parsedLimit = Number(searchParams.get("limit") || 24);
    const limit = Math.min(
      100,
      Math.max(1, Number.isFinite(parsedLimit) ? parsedLimit : 24)
    );
    const kind = searchParams.get("kind");
    const postId = searchParams.get("postId");

    const filter: Record<string, unknown> = { status: "completed" };
    if (kind === "generated" || kind === "edited" || kind === "uploaded") {
      filter.kind = kind;
    }
    if (postId) filter.postId = postId;

    const [assets, usage] = await Promise.all([
      ImageAsset.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
      getImageUsage(),
    ]);

    return NextResponse.json({ assets, usage });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load images." }, { status: 500 });
  }
}
