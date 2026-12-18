import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import {
    GeminiQuotaError,
    isGeminiQuotaError,
    sanitizeGeminiErrorText,
} from "@/lib/gemini-quota";
import { logActivity } from "@/lib/activity";

export async function POST() {
  try {
    await requireAdmin();
    const result = await runDailyContentGenerationJob();

    if (result.quotaExceeded) {
      return NextResponse.json(
        {
          success: false,
          ...result,
          error:
            "Gemini quota exceeded. Generation was skipped safely; please retry after the quota resets.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { success: !result.imageWarning, ...result },
      { status: result.imageWarning ? 500 : 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const quotaExceeded =
      error instanceof GeminiQuotaError || isGeminiQuotaError(error);
    const message = quotaExceeded
      ? "Gemini quota exceeded. Generation was skipped safely; please retry after the quota resets."
      : sanitizeGeminiErrorText(
          error instanceof Error ? error.message : "AI generation failed."
        );

    await logActivity({
      action: quotaExceeded ? "GEMINI_QUOTA_EXCEEDED" : "AI_GENERATION_FAILED",
      description: message,
      status: "error",
    });

    return NextResponse.json({ error: message }, { status: quotaExceeded ? 429 : 500 });
  }
}
