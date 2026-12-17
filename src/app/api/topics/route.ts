import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Topic } from "@/models/Topic";

const createTopicSchema = z.object({
  title: z.string().min(3).max(150),
  category: z.string().min(2),
  status: z.enum(["available", "used", "excluded"]).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const category = searchParams.get("category");

    const filter: Record<string, string> = {};
    if (status && status !== "all") filter.status = status;
    if (category && category !== "all") filter.category = category;

    const topics = await Topic.find(filter).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ topics });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to fetch topics." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    await connectDB();

    const body = await request.json();
    const parsed = createTopicSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid topic data." },
        { status: 400 }
      );
    }

    const exists = await Topic.findOne({
      title: { $regex: `^${parsed.data.title.trim()}$`, $options: "i" },
    });
    if (exists) {
      return NextResponse.json(
        { error: "This topic already exists." },
        { status: 409 }
      );
    }

    const topic = await Topic.create({
      title: parsed.data.title.trim(),
      category: parsed.data.category,
      status: parsed.data.status ?? "available",
    });

    return NextResponse.json({ topic }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create topic." }, { status: 500 });
  }
}