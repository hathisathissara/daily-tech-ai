import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAISettings } from "@/lib/gemini";
import { logActivity } from "@/lib/activity";

const settingsSchema = z.object({
  textModel: z.string().min(2).optional(),
  imageModel: z.string().min(2).optional(),
  language: z.string().min(2).optional(),
  writingTone: z.string().min(4).optional(),
  captionLength: z.enum(["short", "medium", "long"]).optional(),
  hashtagCount: z.number().int().min(1).max(15).optional(),
  imageStyle: z.string().min(5).optional(),
  imageQuality: z.enum(["standard", "high"]).optional(),
  useWebResearch: z.boolean().optional(),
  enabledCategories: z.array(z.string()).min(1).optional(),
});

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getAISettings();
    return NextResponse.json({
      settings,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to fetch AI settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings." },
        { status: 400 }
      );
    }

    const settings = await getAISettings();
    Object.assign(settings, parsed.data);
    await settings.save();

    await logActivity({
      action: "AI_SETTINGS_UPDATED",
      description: "Administrator updated Gemini AI configuration",
      status: "info",
    });

    return NextResponse.json({ settings });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to update AI settings." },
      { status: 500 }
    );
  }
}