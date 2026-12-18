import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { runRecoveryJob } from "@/lib/daily-publishing-job";

function isAuthorizedCron(request: NextRequest): boolean {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    return request.headers.get("authorization") === `Bearer ${secret}`;
}

async function handleRecovery(request: NextRequest) {
    const cronOk = isAuthorizedCron(request);
    const admin = cronOk ? null : await getSessionUser();

    if (!cronOk && !admin) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const result = await runRecoveryJob({
            triggerType: cronOk ? "Scheduled" : "Manual",
        });
        return NextResponse.json({ success: true, ...result });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Recovery job failed.";
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function GET(request: NextRequest) {
    return handleRecovery(request);
}

export async function POST(request: NextRequest) {
    return handleRecovery(request);
}