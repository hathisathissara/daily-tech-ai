import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import { logActivity } from "@/lib/activity";
import { TextProviderError, redactSecrets } from "@/lib/ai/text-generation/errors";

function statusForGenerationFailure(kind: string | undefined): number {
  if (kind === "quota" || kind === "rate_limit") return 429;
  if (
    kind === "auth" ||
    kind === "key_expired" ||
    kind === "ip_not_allowed" ||
    kind === "invalid_request"
  ) {
    return 400;
  }
  if (kind === "unavailable" || kind === "network" || kind === "timeout") {
    return 503;
  }
  return 500;
}

export async function POST() {
  try {
    await requireAdmin();
    const result = await runDailyContentGenerationJob();
    const failureMessage = (result as { error?: string }).error;
    const failureKind = (result as { failureKind?: string }).failureKind;
    // Text generation failed before any post was created. This must never be
    // reported as a successful generation.
    if (failureMessage && !result.post) {
      return NextResponse.json(
        {
          success: false,
          ...result,
          error: failureMessage,
        },
        {
          status: result.quotaExceeded
            ? 429
            : statusForGenerationFailure(failureKind),
        }
      );
    }
    if (result.quotaExceeded) {
      return NextResponse.json(
        {
          success: false,
          ...result,
          error:
            result.error ||
            "AI text generation quota/rate limit exceeded on TokenRouter primary and OpenRouter fallback did not produce content. Generation was skipped safely; please retry later.",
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
      const configLike =
        error.kind === "auth" ||
        error.kind === "invalid_request" ||
        error.kind === "key_expired" ||
        error.kind === "ip_not_allowed";
      const unavailable =
        error.kind === "unavailable" ||
        error.kind === "network" ||
        error.kind === "timeout";
      const bothProvidersFailed =
        error.provider === "openrouter" &&
        (Boolean(error.fallbackFailureReason) ||
          error.message.startsWith(
            "Both TokenRouter primary and OpenRouter fallback failed."
          ));
      const providerLabel =
        error.provider === "openrouter"
          ? "OpenRouter fallback"
          : "TokenRouter primary";
      const message =
        bothProvidersFailed || !configLike
          ? error.message
          : `${providerLabel} configuration error: ${error.message}`;
      await logActivity({
        action: configLike
          ? "AI_PROVIDER_CONFIG_ERROR"
          : quotaLike
          ? "AI_PROVIDER_RATE_LIMITED"
          : "AI_GENERATION_FAILED",
        description: message,
        status: "error",
        metadata: {
          primaryProvider: "tokenrouter",
          provider: error.provider,
          kind: error.kind,
          statusCode: error.status,
          usedFallback: bothProvidersFailed,
          primaryFailureReason: error.primaryFailureReason,
          fallbackFailureReason: error.fallbackFailureReason,
        },
      });
      return NextResponse.json(
        {
          error: message,
          provider: error.provider,
          primaryProvider: "tokenrouter",
          kind: error.kind,
        },
        {
          status: quotaLike ? 429 : configLike ? 400 : unavailable ? 503 : 500,
        }
      );
    }
    const message = redactSecrets(
      error instanceof Error ? error.message : "AI generation failed."
    );
    await logActivity({
      action: "AI_GENERATION_FAILED",
      description: message,
      status: "error",
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
