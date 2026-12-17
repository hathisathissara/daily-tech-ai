import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import { logActivity } from "@/lib/activity";

export async function POST() {
  try {
    await requireAdmin();
    const result = await runDailyContentGenerationJob();
    return NextResponse.json(
      { success: !result.imageWarning, ...result },
      { status: result.imageWarning ? 500 : 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const message =
      error instanceof Error ? error.message : "AI generation failed.";
    await logActivity({
      action: "AI_GENERATION_FAILED",
      description: message,
      status: "error",
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}