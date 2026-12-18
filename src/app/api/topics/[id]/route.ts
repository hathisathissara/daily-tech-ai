import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Topic } from "@/models/Topic";

const updateTopicSchema = z.object({
  title: z.string().min(3).max(150).optional(),
  category: z.string().min(2).optional(),
  status: z.enum(["available", "used", "excluded"]).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    await connectDB();
    const { id } = await context.params;

    const body = await request.json();
    const parsed = updateTopicSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
    }

    const updatePayload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status === "available") {
      updatePayload.usedAt = null;
    }

    const topic = await Topic.findByIdAndUpdate(id, updatePayload, {
      returnDocument: "after",
    });
    if (!topic) {
      return NextResponse.json({ error: "Topic not found." }, { status: 404 });
    }
    return NextResponse.json({ topic });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update topic." }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    await connectDB();
    const { id } = await context.params;

    const deleted = await Topic.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ error: "Topic not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete topic." }, { status: 500 });
  }
}