import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { runDailyPublishingJob } from "@/lib/daily-publishing-job";
import { processDueSpecialDatePublications } from "@/lib/special-dates";

function isAuthorizedCron(request: NextRequest): boolean {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handlePublish(request: NextRequest) {
    const cronOk = isAuthorizedCron(request);
    const admin = cronOk ? null : await getSessionUser();

    if (!cronOk && !admin) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const specialDatePublish = await processDueSpecialDatePublications({ triggerType: cronOk ? "Scheduled" : "Manual" }).catch((e) => ({ checked: 0, published: 0, errors: [e instanceof Error ? e.message : String(e)] }));
        const result = await runDailyPublishingJob({
            ignoreAutomationToggle: !cronOk,
            triggerType: cronOk ? "Scheduled" : "Manual",
        });
        return NextResponse.json({ success: true, ...result, specialDatePublish });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Automated publishing failed.";
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function GET(request: NextRequest) {
    return handlePublish(request);
}

export async function POST(request: NextRequest) {
    return handlePublish(request);
}