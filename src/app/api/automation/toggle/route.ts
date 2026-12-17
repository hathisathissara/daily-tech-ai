// src/app/api/automation/toggle/route.ts
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import { logActivity } from "@/lib/activity";

export async function POST() {
    try {
        await requireAdmin();
        await connectDB();
        let settings = await Automation.findOne();
        if (!settings) settings = await Automation.create({});

        settings.enabled = !settings.enabled;
        await settings.save();

        await logActivity({
            action: "AUTOMATION_TOGGLED",
            description: `Automation ${settings.enabled ? "enabled" : "disabled"}`,
            status: "info",
        });

        return NextResponse.json({ enabled: settings.enabled, settings });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json({ error: "Toggle failed." }, { status: 500 });
    }
}