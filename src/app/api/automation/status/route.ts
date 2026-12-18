import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import { AutomationJob } from "@/models/AutomationJob";
import { AutomationExecution } from "@/models/AutomationExecution";
import { getNextScheduledExecution } from "@/lib/automation-execution";
import { DEFAULT_APP_TIMEZONE } from "@/lib/colombo-time";

export async function GET() {
  try {
    await requireAdmin();
    await connectDB();

    const [
      settings,
      recentJobs,
      executions,
      totalExecutions,
      successCount,
      failedCount,
      skippedCount,
      publishSuccessCount,
      publishFailedCount,
      durationAgg,
    ] = await Promise.all([
      Automation.findOne().lean(),
      AutomationJob.find().sort({ createdAt: -1 }).limit(15).lean(),
      AutomationExecution.find().sort({ startedAt: -1 }).limit(25).lean(),
      AutomationExecution.countDocuments(),
      AutomationExecution.countDocuments({ status: "Success" }),
      AutomationExecution.countDocuments({ status: "Failed" }),
      AutomationExecution.countDocuments({ status: "Skipped" }),
      AutomationExecution.countDocuments({ publishingStatus: "Success" }),
      AutomationExecution.countDocuments({ publishingStatus: "Failed" }),
      AutomationExecution.aggregate([
        { $match: { durationMs: { $ne: null, $gte: 0 } } },
        { $group: { _id: null, avgDurationMs: { $avg: "$durationMs" } } },
      ]),
    ]);

    const publishAttempts = publishSuccessCount + publishFailedCount;
    const publishingSuccessRate =
      publishAttempts > 0
        ? Math.round((publishSuccessCount / publishAttempts) * 100)
        : null;

    const averageDurationMs =
      durationAgg.length > 0 && typeof durationAgg[0].avgDurationMs === "number"
        ? Math.round(durationAgg[0].avgDurationMs)
        : null;

    const nextSchedule = getNextScheduledExecution({
      enabled: Boolean(settings?.enabled),
      generationTime: settings?.generationTime || "07:00",
      publishingTime: settings?.publishingTime || "08:00",
      timezone: settings?.timezone || DEFAULT_APP_TIMEZONE,
    });

    return NextResponse.json({
      settings,
      recentJobs,
      executions,
      cronConfigured: Boolean(process.env.CRON_SECRET),
      metrics: {
        status: settings?.enabled ? "Enabled" : "Disabled",
        lastExecutionAt: executions[0]?.startedAt || null,
        nextGenerationAt: nextSchedule.nextGenerationAt,
        nextPublishingAt: nextSchedule.nextPublishingAt,
        totalExecutions,
        successCount,
        failedCount,
        skippedCount,
        publishingSuccessRate,
        averageDurationMs,
      },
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
