import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Post } from "@/models/Post";

const createPostSchema = z.object({
  title: z.string().min(3).optional(),
  topic: z.string().min(2),
  caption: z.string().min(10),
  hashtags: z.array(z.string()).default([]),
  category: z.string().min(2),
  status: z.enum(["Draft", "Generated", "Scheduled"]).default("Draft"),
  scheduledAt: z.string().nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const filter: Record<string, string> = {};
    if (status && status !== "all") filter.status = status;

    const posts = await Post.find(filter).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ posts });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load posts." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const body = await request.json();
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid post data." },
        { status: 400 }
      );
    }

    const post = await Post.create({
      ...parsed.data,
      title: parsed.data.title?.trim() || parsed.data.topic,
      scheduledAt: parsed.data.scheduledAt
        ? new Date(parsed.data.scheduledAt)
        : null,
      generatedAt: new Date(),
    });

    return NextResponse.json({ post }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create post." }, { status: 500 });
  }
}