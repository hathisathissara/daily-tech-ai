import { NextRequest, NextResponse } from "next/server";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import { getSessionUser } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import {
    GeminiQuotaError,
    isGeminiQuotaError,
} from "@/lib/gemini-quota";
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
        // Special-date generation runs independently (per-date enabled flag) so it still works
        // even when regular daily automation is disabled.
        const specialDates = await processDueSpecialDateGenerations({ triggerType: cronOk ? "Scheduled" : "Manual" }).catch((e) => ({ checked: 0, generated: 0, errors: [e instanceof Error ? e.message : String(e)] }));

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

        // A quota error is a controlled outcome, not a crash: the cron receives
        // a clear status and will try again on the next scheduled window.
        if (result.quotaExceeded) {
            return NextResponse.json(
                {
                    success: false,
                    ...result,
                    specialDates,
                    error:
                        "Gemini quota exceeded. Generation was skipped without publishing incomplete content.",
                },
                { status: 429 }
            );
        }

        return NextResponse.json({ success: true, ...result, specialDates });
    } catch (error) {
        const quotaExceeded =
            error instanceof GeminiQuotaError || isGeminiQuotaError(error);
        const message = quotaExceeded
            ? "Gemini quota exceeded. Generation was skipped without publishing incomplete content."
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
