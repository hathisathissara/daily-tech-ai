import { NextRequest, NextResponse } from "next/server";
import { runDailyContentGenerationJob } from "@/lib/daily-generation-job";
import { getSessionUser } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";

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
        if (cronOk) {
            await connectDB();
            const automation = await Automation.findOne();
            if (!automation?.enabled) {
                return NextResponse.json({
                    skipped: true,
                    reason: "Automation is disabled.",
                });
            }
        }

        const result = await runDailyContentGenerationJob();
        return NextResponse.json({ success: true, ...result });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Daily generation failed.";
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function GET(request: NextRequest) {
    return handleGenerate(request);
}

export async function POST(request: NextRequest) {
    return handleGenerate(request);
}