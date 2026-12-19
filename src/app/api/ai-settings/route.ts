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
import { listTextProviders } from "@/lib/ai/text-generation";
import { listGeminiModels, listGroqModels, listOpenRouterModels } from "@/lib/ai/model-catalog";
import { TextGenerationLog } from "@/models/TextGenerationLog";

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
  textModel: z.string().min(2).optional(), // legacy compat
  primaryTextProvider: z.enum(["gemini", "groq", "openrouter"]).optional(),
  primaryTextModel: z.string().min(2).optional(),
  fallbackTextProvider: z.enum(["gemini", "groq", "openrouter", "none"]).optional(),
  fallbackTextModel: z.string().optional(),
  enableFallback: z.boolean().optional(),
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

    const { getAISettings } = await import("@/lib/gemini");
    const [settings, automation, geminiQuota, usageLogs] = await Promise.all([
      getAISettings(),
      Automation.findOne().select("timezone").lean(),
      getGeminiQuotaStatus(),
      TextGenerationLog.find().sort({ createdAt: -1 }).limit(20).lean(),
    ]);

    const settingsObjRaw = settings.toObject() as unknown as Record<string, unknown>;

    const settingsObj = settingsObjRaw;
    const normalizedSchedule = normalizeWeeklySchedule((settingsObj.weeklySchedule as Parameters<typeof normalizeWeeklySchedule>[0]) ?? undefined);
    const topicMode = settingsObj.topicMode === "random" ? "random" : "weekly";
    const timezone = automation?.timezone || DEFAULT_APP_TIMEZONE;
    const currentDay = getDayKeyInTimeZone(new Date(), timezone);
    const providers = listTextProviders();

    // Include model catalog for settings UI (best-effort; per-provider errors returned).
    const [geminiModels, groqModels, openrouterModels] = await Promise.all([
      listGeminiModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })),
      listGroqModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })),
      listOpenRouterModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })),
    ]);

    // Back-compat shape for older UI/consumers
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);

    return NextResponse.json({
      settings: {
        ...settingsObj,
        primaryTextProvider: (settingsObj.primaryTextProvider as string) || "openrouter",
        primaryTextModel: (settingsObj.primaryTextModel as string) || (settingsObj.textModel as string) || "openrouter/free",
        fallbackTextProvider: (settingsObj.fallbackTextProvider as string) || "none",
        fallbackTextModel: (settingsObj.fallbackTextModel as string) || "",
        enableFallback: Boolean(settingsObj.enableFallback),
        writingTone: (settingsObj.writingTone as string) ?? "Informative, engaging, and clear technology journalism",
        imageStyle: (settingsObj.imageStyle as string) ?? "Premium modern technology aesthetic, dark cinematic background, black and charcoal tones with subtle cyan and neon-blue accent lighting, realistic 3D elements, professional studio lighting",
        imageHeight: typeof settingsObj.imageHeight === "number" ? settingsObj.imageHeight : 1350,
        imageWidth: typeof settingsObj.imageWidth === "number" ? settingsObj.imageWidth : 1080,
        topicMode,
        weeklySchedule: normalizedSchedule,
      },
      providers,
      models: {
        gemini: Array.isArray(geminiModels) ? geminiModels : [],
        groq: Array.isArray(groqModels) ? groqModels : [],
        openrouter: Array.isArray(openrouterModels) ? openrouterModels : [],
      },
      modelErrors: {
        gemini: !Array.isArray(geminiModels) && geminiModels ? geminiModels.error : null,
        groq: !Array.isArray(groqModels) && groqModels ? groqModels.error : null,
        openrouter: !Array.isArray(openrouterModels) && openrouterModels ? openrouterModels.error : null,
      },
      geminiConfigured,
      geminiQuota,
      providerUsage: usageLogs.map((l) => {
        const log = l as unknown as Record<string, unknown>;
        return {
          id: String(log._id),
          provider: log.provider,
          model: (log.modelName as string) || (log.model as string) || "",
          operation: log.operation,
          status: log.status,
          durationMs: log.durationMs,
          statusCode: (log.statusCode as number | null) ?? null,
          errorType: (log.errorType as string) || "",
          errorMessage: (log.errorMessage as string) || "",
          usedFallback: Boolean(log.usedFallback),
          fallbackFrom: (log.fallbackFrom as string | null) || null,
          createdAt: log.createdAt,
        };
      }),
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

    // Validate selected models against provider catalogs (prevents saving decommissioned IDs).
    const [groqModels, openrouterModels] = await Promise.all([
      listGroqModels().catch(() => []),
      listOpenRouterModels().catch(() => []),
    ]);
    const groqIds = new Set(Array.isArray(groqModels) ? groqModels.map((m) => m.id) : []);
    const orIds = new Set(Array.isArray(openrouterModels) ? openrouterModels.map((m) => m.id) : []);
    const settingsDoc = settings as unknown as Record<string, unknown>;
    const nextPrimaryProvider = rest.primaryTextProvider ?? (settingsDoc.primaryTextProvider as string | undefined) ?? "openrouter";
    const nextPrimaryModel = rest.primaryTextModel ?? (settingsDoc.primaryTextModel as string | undefined) ?? "";
    const nextFallbackProvider = rest.fallbackTextProvider ?? (settingsDoc.fallbackTextProvider as string | undefined) ?? "none";
    const nextFallbackModel = rest.fallbackTextModel ?? (settingsDoc.fallbackTextModel as string | undefined) ?? "";
    const nextEnableFallback = rest.enableFallback ?? (settingsDoc.enableFallback as boolean | undefined) ?? false;

    if (nextEnableFallback && nextFallbackProvider === "none") {
      return NextResponse.json({ error: "Select a fallback provider or disable automatic fallback." }, { status: 400 });
    }
    if (nextEnableFallback && nextFallbackProvider === nextPrimaryProvider) {
      return NextResponse.json({ error: "Fallback provider must be different from primary provider." }, { status: 400 });
    }
    if (nextPrimaryProvider === "groq" && nextPrimaryModel) {
      if (groqIds.size > 0 && !groqIds.has(nextPrimaryModel)) {
        return NextResponse.json({ error: `Groq model "${nextPrimaryModel}" is not available for this API key. Refresh models and select an available model.` }, { status: 400 });
      }
    }
    if (nextPrimaryProvider === "openrouter" && nextPrimaryModel) {
      if (orIds.size > 0 && !orIds.has(nextPrimaryModel)) {
        return NextResponse.json({ error: `OpenRouter model "${nextPrimaryModel}" is not currently available. Refresh models and select an available model.` }, { status: 400 });
      }
      if (nextPrimaryModel.endsWith(":free") || nextPrimaryModel === "openrouter/free") {
        // allowed; availability handled above
      }
    }
    if (nextEnableFallback && nextFallbackProvider === "groq") {
      if (!nextFallbackModel) return NextResponse.json({ error: "Select a Groq fallback model." }, { status: 400 });
      if (groqIds.size > 0 && !groqIds.has(nextFallbackModel)) {
        return NextResponse.json({ error: `Groq fallback model "${nextFallbackModel}" is not available for this API key.` }, { status: 400 });
      }
    }
    if (nextEnableFallback && nextFallbackProvider === "openrouter") {
      if (!nextFallbackModel) return NextResponse.json({ error: "Select an OpenRouter fallback model." }, { status: 400 });
      if (orIds.size > 0 && !orIds.has(nextFallbackModel)) {
        return NextResponse.json({ error: `OpenRouter fallback model "${nextFallbackModel}" is not currently available.` }, { status: 400 });
      }
    }

    Object.assign(settings, rest);

    // Keep legacy textModel aligned when Gemini is primary (existing code still reads it)
    if (settings.primaryTextProvider === "gemini" && settings.primaryTextModel) {
      settings.textModel = settings.primaryTextModel;
    } else if (rest.textModel && !settings.primaryTextModel) {
      settings.primaryTextModel = rest.textModel;
    }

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
      description: "Administrator updated AI provider and content configuration",
      status: "info",
      metadata: {
        primaryTextProvider: settings.primaryTextProvider,
        primaryTextModel: settings.primaryTextModel,
        fallbackTextProvider: settings.fallbackTextProvider,
        enableFallback: settings.enableFallback,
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
