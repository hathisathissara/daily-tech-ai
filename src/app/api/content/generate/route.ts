import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import {
    GeminiQuotaError,
    isGeminiQuotaError,
    sanitizeGeminiErrorText,
} from "@/lib/gemini-quota";
import { logActivity } from "@/lib/activity";
import { TextProviderError } from "@/lib/ai/text-generation/errors";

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
            result.error ||
            "AI provider quota/rate limit exceeded. Generation was skipped safely; please retry later.",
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

    if (error instanceof TextProviderError) {
      const quotaLike = error.kind === "rate_limit" || error.kind === "quota";
      const configLike = error.kind === "auth" || error.kind === "invalid_request";
      const unavailable = error.kind === "unavailable" || error.kind === "network" || error.kind === "timeout";
      const message = configLike
        ? `AI provider configuration error (${error.provider}): ${error.message}`
        : error.message;
      await logActivity({
        action: configLike ? "AI_PROVIDER_CONFIG_ERROR" : quotaLike ? "AI_PROVIDER_RATE_LIMITED" : "AI_GENERATION_FAILED",
        description: message,
        status: "error",
        metadata: { provider: error.provider, kind: error.kind, statusCode: error.status },
      });
      return NextResponse.json({ error: message, provider: error.provider, kind: error.kind }, { status: quotaLike ? 429 : configLike ? 400 : unavailable ? 503 : 500 });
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
