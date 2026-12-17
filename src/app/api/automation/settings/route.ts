import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Automation } from "@/models/Automation";
import { logActivity } from "@/lib/activity";

const automationPatchSchema = z.object({
    enabled: z.boolean().optional(),
    frequency: z.enum(["daily"]).optional(),
    generationTime: z.string().optional(),
    publishingTime: z.string().optional(),
    timezone: z.string().optional(),
    retryLimit: z.number().int().min(1).max(10).optional(),
    enabledCategories: z.array(z.string()).min(1).optional(),
    automaticPublishing: z.boolean().optional(),
});

export async function GET() {
    try {
        await requireAdmin();
        await connectDB();
        let settings = await Automation.findOne();
        if (!settings) settings = await Automation.create({});
        return NextResponse.json({ settings });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to load automation settings." },
            { status: 500 }
        );
    }
}

export async function PATCH(request: NextRequest) {
    try {
        await requireAdmin();
        await connectDB();
        const body = await request.json();
        const parsed = automationPatchSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
        }

        let settings = await Automation.findOne();
        if (!settings) settings = await Automation.create({});
        Object.assign(settings, parsed.data);
        await settings.save();

        await logActivity({
            action: "AUTOMATION_SETTINGS_UPDATED",
            description: `Automation updated (enabled: ${settings.enabled}, autoPublish: ${settings.automaticPublishing})`,
            status: "info",
        });

        return NextResponse.json({ settings });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to update automation settings." },
            { status: 500 }
        );
    }
}