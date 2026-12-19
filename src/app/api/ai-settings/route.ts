import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { AISettings } from "@/models/AISettings";
import { logActivity } from "@/lib/activity";
import { Automation } from "@/models/Automation";
import { DEFAULT_APP_TIMEZONE } from "@/lib/colombo-time";
import {
  TOPIC_SELECTION_MODES,
  getDayKeyInTimeZone,
  normalizeWeeklySchedule,
} from "@/lib/topic-constants";
import { listTextProviders } from "@/lib/ai/text-generation";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
} from "@/lib/ai/text-generation/types";
import { listProviderModels } from "@/lib/ai/model-catalog";
import { getProviderKeysOverview } from "@/lib/ai/provider-service";
import { modelPolicyError } from "@/lib/ai/model-policy";
import { TextGenerationLog } from "@/models/TextGenerationLog";

const weeklyScheduleSchema = z.object({
  monday: z.string().min(1),
  tuesday: z.string().min(1),
  wednesday: z.string().min(1),
  thursday: z.string().min(1),
  friday: z.string().min(1),
  saturday: z.string().min(1),
  sunday: z.string().min(1),
}).partial();

const settingsSchema = z.object({
  textModel: z.string().min(2).optional(),
  primaryTextProvider: z.enum(["tokenrouter"]).optional(),
  primaryTextModel: z.string().min(2).optional(),
  fallbackTextProvider: z.enum(["openrouter"]).optional(),
  fallbackTextModel: z.string().min(2).optional(),
  enableFallback: z.boolean().optional(),
  allowPaidModels: z.boolean().optional(),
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
    const { getAISettings } = await import("@/lib/ai-content");
    const [settings, automation, usageLogs, providerKeysOverview, modelCatalog, providers] = await Promise.all([
      getAISettings(),
      Automation.findOne().select("timezone").lean(),
      TextGenerationLog.find().sort({ createdAt: -1 }).limit(20).lean(),
      getProviderKeysOverview(),
      listProviderModels(),
      listTextProviders(),
    ]);

    const settingsObj = settings.toObject() as unknown as Record<string, unknown>;
    const normalizedSchedule = normalizeWeeklySchedule((settingsObj.weeklySchedule as Parameters<typeof normalizeWeeklySchedule>[0]) ?? undefined);
    const topicMode = settingsObj.topicMode === "random" ? "random" : "weekly";
    const timezone = automation?.timezone || DEFAULT_APP_TIMEZONE;
    const currentDay = getDayKeyInTimeZone(new Date(), timezone);
    const selectedModel = ((settingsObj.primaryTextModel as string) || (settingsObj.textModel as string) || TOKENROUTER_DEFAULT_MODEL).trim();
    const fallbackModel = ((settingsObj.fallbackTextModel as string) || OPENROUTER_DEFAULT_MODEL).trim();

    return NextResponse.json({
      settings: {
        ...settingsObj,
        primaryTextProvider: "tokenrouter",
        primaryTextModel: selectedModel,
        textModel: selectedModel,
        fallbackTextProvider: "openrouter",
        fallbackTextModel: fallbackModel,
        enableFallback: true,
        allowPaidModels: Boolean(settingsObj.allowPaidModels),
        writingTone: (settingsObj.writingTone as string) ?? "Informative, engaging, and clear technology journalism",
        imageStyle: (settingsObj.imageStyle as string) ?? "Premium modern technology aesthetic, dark cinematic background, black and charcoal tones with subtle cyan and neon-blue accent lighting, realistic 3D elements, professional studio lighting",
        imageHeight: typeof settingsObj.imageHeight === "number" ? settingsObj.imageHeight : 1350,
        imageWidth: typeof settingsObj.imageWidth === "number" ? settingsObj.imageWidth : 1080,
        topicMode,
        weeklySchedule: normalizedSchedule,
      },
      providers,
      providerKeys: providerKeysOverview.states,
      keyWarnings: providerKeysOverview.warnings,
      tokenrouterConfigured: providerKeysOverview.states.tokenrouter.configured,
      models: modelCatalog.models,
      modelErrors: modelCatalog.errors,
      providerUsage: usageLogs.map((l) => {
        const log = l as unknown as Record<string, unknown>;
        return {
          id: String(log._id),
          provider: log.provider,
          primaryProvider: log.primaryProvider || "tokenrouter",
          model: (log.modelName as string) || "",
          requestedModel: (log.requestedModel as string) || "",
          fallbackModel: (log.fallbackModel as string) || "",
          operation: log.operation,
          status: log.status,
          durationMs: log.durationMs,
          statusCode: (log.statusCode as number | null) ?? null,
          errorType: (log.errorType as string) || "",
          errorMessage: (log.errorMessage as string) || "",
          usedFallback: Boolean(log.usedFallback),
          fallbackFrom: (log.fallbackFrom as string | null) ?? null,
          primaryFailureKind: (log.primaryFailureKind as string) || "",
          primaryFailureReason: (log.primaryFailureReason as string) || "",
          createdAt: log.createdAt,
        };
      }),
      scheduleContext: { timezone, currentDay },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to fetch AI settings." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid settings." }, { status: 400 });
    }
    await connectDB();
    let settings = await AISettings.findOne();
    if (!settings) settings = await AISettings.create({});

    const { weeklySchedule, ...rest } = parsed.data;
    const allowPaidModels = rest.allowPaidModels ?? Boolean(settings.allowPaidModels);
    const chosenPrimaryModel = (rest.primaryTextModel || rest.textModel || settings.primaryTextModel || settings.textModel || TOKENROUTER_DEFAULT_MODEL).trim();
    const chosenFallbackModel = (rest.fallbackTextModel || settings.fallbackTextModel || OPENROUTER_DEFAULT_MODEL).trim();

    const primaryPolicyError = modelPolicyError("tokenrouter", chosenPrimaryModel, allowPaidModels);
    if (primaryPolicyError) {
      return NextResponse.json({ error: primaryPolicyError }, { status: 400 });
    }
    const fallbackPolicyError = modelPolicyError("openrouter", chosenFallbackModel, allowPaidModels);
    if (fallbackPolicyError) {
      return NextResponse.json({ error: fallbackPolicyError }, { status: 400 });
    }

    Object.assign(settings, rest);
    settings.primaryTextProvider = "tokenrouter";
    settings.primaryTextModel = chosenPrimaryModel;
    settings.textModel = chosenPrimaryModel;
    settings.fallbackTextProvider = "openrouter";
    settings.fallbackTextModel = chosenFallbackModel;
    // OpenRouter is always fallback-only and is never selected as primary.
    settings.enableFallback = true;
    settings.allowPaidModels = allowPaidModels;
    if (weeklySchedule) {
      settings.weeklySchedule = normalizeWeeklySchedule({ ...normalizeWeeklySchedule(settings.weeklySchedule), ...weeklySchedule });
      settings.markModified("weeklySchedule");
    }
    await settings.save();
    if (parsed.data.enabledCategories) {
      await Automation.updateMany({}, { $set: { enabledCategories: parsed.data.enabledCategories } });
    }
    await logActivity({
      action: "AI_SETTINGS_UPDATED",
      description: `Administrator updated AI configuration (primary TokenRouter/${settings.primaryTextModel}, fallback OpenRouter/${settings.fallbackTextModel}${settings.allowPaidModels ? ", paid models allowed" : ", free models only"}).`,
      status: "info",
      metadata: {
        primaryProvider: "tokenrouter",
        primaryModel: settings.primaryTextModel,
        fallbackProvider: "openrouter",
        fallbackModel: settings.fallbackTextModel,
        allowPaidModels: settings.allowPaidModels,
        topicMode: settings.topicMode,
        enabledCategoriesCount: settings.enabledCategories?.length ?? 0,
      },
    });
    return NextResponse.json({
      settings: {
        ...settings.toObject(),
        primaryTextProvider: "tokenrouter",
        primaryTextModel: settings.primaryTextModel,
        textModel: settings.primaryTextModel,
        fallbackTextProvider: "openrouter",
        fallbackTextModel: settings.fallbackTextModel,
        enableFallback: true,
        allowPaidModels: settings.allowPaidModels,
        topicMode: settings.topicMode === "random" ? "random" : "weekly",
        weeklySchedule: normalizeWeeklySchedule(settings.weeklySchedule),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update AI settings." }, { status: 500 });
  }
}
