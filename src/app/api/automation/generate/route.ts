import { NextRequest, NextResponse } from "next/server";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import { getSessionUser } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import { TextProviderError } from "@/lib/ai/text-generation/errors";
import { processDueSpecialDateGenerations } from "@/lib/special-dates";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handleGenerate(request: NextRequest) {
  const cronOk = isAuthorizedCron(request);
  const admin = cronOk ? null : await getSessionUser();

  if (!cronOk && !admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const specialDates = await processDueSpecialDateGenerations({
      triggerType: cronOk ? "Scheduled" : "Manual",
    }).catch((e) => ({
      checked: 0,
      generated: 0,
      errors: [e instanceof Error ? e.message : String(e)],
    }));

    if (cronOk) {
      await connectDB();
      const automation = await Automation.findOne();
      if (!automation?.enabled) {
        return NextResponse.json({
          skipped: true,
          reason: "Automation is disabled.",
          specialDates,
        });
      }
    }

    const result = await runDailyContentGenerationJob({
      triggerType: cronOk ? "Scheduled" : "Manual",
    });
    const failureMessage = (result as { error?: string }).error;
    const failureKind = (result as { failureKind?: string }).failureKind;

    // Never report a failed text generation as success (important for cron
    // observability as well as manual runs).
    if (failureMessage && !result.post) {
      const status =
        result.quotaExceeded
          ? 429
          : failureKind === "auth" ||
            failureKind === "key_expired" ||
            failureKind === "ip_not_allowed" ||
            failureKind === "invalid_request"
          ? 400
          : failureKind === "unavailable" ||
            failureKind === "network" ||
            failureKind === "timeout"
          ? 503
          : 500;
      return NextResponse.json(
        {
          success: false,
          ...result,
          specialDates,
          error: failureMessage,
        },
        { status }
      );
    }

    if (result.quotaExceeded) {
      return NextResponse.json(
        {
          success: false,
          ...result,
          specialDates,
          error:
            result.error ||
            "AI text generation failed on TokenRouter primary and OpenRouter fallback did not produce content. Generation was skipped without publishing incomplete content.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json({ success: true, ...result, specialDates });
  } catch (error) {
    const quotaExceeded =
      error instanceof TextProviderError &&
      (error.kind === "quota" || error.kind === "rate_limit");
    const message = quotaExceeded
      ? "AI text generation failed on TokenRouter due to quota/rate limit. Generation was skipped without publishing incomplete content."
      : "Daily generation failed. Check the activity log for details.";
    return NextResponse.json(
      { error: message },
      { status: quotaExceeded ? 429 : 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleGenerate(request);
}

export async function POST(request: NextRequest) {
  return handleGenerate(request);
}
