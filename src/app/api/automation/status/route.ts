// src/app/api/automation/status/route.ts
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import { AutomationJob } from "@/models/AutomationJob";

export async function GET() {
    try {
        await requireAdmin();
        await connectDB();

        const [settings, recentJobs] = await Promise.all([
            Automation.findOne().lean(),
            AutomationJob.find().sort({ createdAt: -1 }).limit(15).lean(),
        ]);

        return NextResponse.json({
            settings,
            recentJobs,
            cronConfigured: Boolean(process.env.CRON_SECRET),
        });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to load automation status." },
            { status: 500 }
        );
    }
}