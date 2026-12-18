import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { AISettings } from "@/models/AISettings";
import { logActivity } from "@/lib/activity";
import { Automation } from "@/models/Automation";
import { DEFAULT_APP_TIMEZONE } from "@/lib/colombo-time";
import { getGeminiQuotaStatus } from "@/lib/gemini-quota";
import {
  TOPIC_SELECTION_MODES,
  getDayKeyInTimeZone,
  normalizeWeeklySchedule,
} from "@/lib/topic-constants";

const weeklyScheduleSchema = z
  .object({
    monday: z.string().min(1),
    tuesday: z.string().min(1),
    wednesday: z.string().min(1),
    thursday: z.string().min(1),
    friday: z.string().min(1),
    saturday: z.string().min(1),
    sunday: z.string().min(1),
  })
  .partial();

const settingsSchema = z.object({
  textModel: z.string().min(2).optional(),
  imageModel: z.string().min(2).optional(),
  language: z.string().min(2).optional(),
  writingTone: z.string().min(4).optional(),
  captionLength: z.enum(["short", "medium", "long"]).optional(),
  hashtagCount: z.number().int().min(1).max(15).optional(),
  imageStyle: z.string().min(5).optional(),
  imageQuality: z.enum(["standard", "high"]).optional(),
  useWebResearch: z.boolean().optional(),
  enabledCategories: z.array(z.string().min(1)).min(1).optional(),
  imageWidth: z.number().int().min(256).max(1920).optional(),
  imageHeight: z.number().int().min(256).max(1920).optional(),
  topicMode: z.enum(TOPIC_SELECTION_MODES).optional(),
  weeklySchedule: weeklyScheduleSchema.optional(),
});

export async function GET() {
  try {
    await requireAdmin();
    await connectDB();

    const [existingSettings, automation, geminiQuota] = await Promise.all([
      AISettings.findOne().lean(),
      Automation.findOne().select("timezone").lean(),
      getGeminiQuotaStatus(),
    ]);

    const settings =
      existingSettings || (await AISettings.create({})).toObject();

    const normalizedSchedule = normalizeWeeklySchedule(settings.weeklySchedule);
    const topicMode = settings.topicMode === "random" ? "random" : "weekly";
    const timezone = automation?.timezone || DEFAULT_APP_TIMEZONE;
    const currentDay = getDayKeyInTimeZone(new Date(), timezone);

    return NextResponse.json({
      settings: {
        ...settings,
        topicMode,
        weeklySchedule: normalizedSchedule,
      },
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      geminiQuota,
      scheduleContext: {
        timezone,
        currentDay,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to fetch AI settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings." },
        { status: 400 }
      );
    }

    await connectDB();
    let settings = await AISettings.findOne();
    if (!settings) {
      settings = await AISettings.create({});
    }
    const { weeklySchedule, ...rest } = parsed.data;
    Object.assign(settings, rest);

    if (weeklySchedule) {
      settings.weeklySchedule = normalizeWeeklySchedule({
        ...normalizeWeeklySchedule(settings.weeklySchedule),
        ...weeklySchedule,
      });
      settings.markModified("weeklySchedule");
    }

    await settings.save();

    if (parsed.data.enabledCategories) {
      await Automation.updateMany(
        {},
        { $set: { enabledCategories: parsed.data.enabledCategories } }
      );
    }

    await logActivity({
      action: "AI_SETTINGS_UPDATED",
      description: "Administrator updated Gemini AI and topic selection configuration",
      status: "info",
      metadata: {
        topicMode: settings.topicMode,
        enabledCategoriesCount: settings.enabledCategories?.length ?? 0,
      },
    });

    return NextResponse.json({
      settings: {
        ...settings.toObject(),
        topicMode: settings.topicMode === "random" ? "random" : "weekly",
        weeklySchedule: normalizeWeeklySchedule(settings.weeklySchedule),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to update AI settings." },
      { status: 500 }
    );
  }
}
