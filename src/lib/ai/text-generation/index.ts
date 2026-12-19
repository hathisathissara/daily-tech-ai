import { createGeminiTextProvider } from "../providers/gemini";
import { createGroqProvider } from "../providers/groq";
import { createOpenRouterProvider } from "../providers/openrouter";
import type { TextProvider, TextProviderId, TextGenerationRequest, TextGenerationResult } from "./types";
import { shouldFallback, TextProviderError, classifyThrown } from "./errors";
import { logActivity } from "@/lib/activity";
import { connectDB } from "@/lib/mongodb";
import { TextGenerationLog } from "@/models/TextGenerationLog";

const providers: Record<TextProviderId, TextProvider> = {
  gemini: createGeminiTextProvider(),
  groq: createGroqProvider(),
  openrouter: createOpenRouterProvider(),
};

export function getTextProvider(id: TextProviderId): TextProvider {
  return providers[id];
}

export function listTextProviders() {
  return (Object.values(providers) as TextProvider[]).map((p) => ({
    id: p.id,
    label: p.label,
    envKey: p.envKey,
    configured: p.isConfigured(),
  }));
}

export interface GenerateWithFallbackOptions {
  primaryProvider: TextProviderId;
  primaryModel: string;
  fallbackProvider?: TextProviderId | "none" | null;
  fallbackModel?: string | null;
  enableFallback?: boolean;
  operation: "research" | "content" | "regenerate" | "test";
  request: Omit<TextGenerationRequest, "model"> & { model?: string };
}

export interface GenerateWithFallbackResult extends TextGenerationResult {
  usedFallback: boolean;
  fallbackFrom?: TextProviderId;
  attempts: Array<{ provider: TextProviderId; model: string; durationMs: number; error?: string; status?: number }>;
}

function toProviderError(provider: TextProviderId, e: unknown): TextProviderError {
  return e instanceof TextProviderError ? e : classifyThrown(provider, e);
}

async function recordUsage(entry: {
  provider: TextProviderId;
  model: string;
  operation: GenerateWithFallbackOptions["operation"];
  durationMs: number;
  success: boolean;
  status?: number;
  errorType?: string;
  errorMessage?: string;
  usedFallback?: boolean;
  fallbackFrom?: TextProviderId;
}) {
  try {
    await connectDB();
    await TextGenerationLog.create({
      provider: entry.provider,
      modelName: entry.model,
      operation: entry.operation,
      status: entry.success ? "success" : "error",
      durationMs: entry.durationMs,
      statusCode: entry.status ?? null,
      errorType: entry.errorType ?? "",
      errorMessage: (entry.errorMessage || "").slice(0, 500),
      usedFallback: Boolean(entry.usedFallback),
      fallbackFrom: entry.fallbackFrom ?? null,
    });
  } catch {
    // never break generation for logging
  }

  await logActivity({
    action: entry.success ? "AI_TEXT_GENERATION_SUCCESS" : "AI_TEXT_GENERATION_FAILED",
    description: `${entry.provider}/${entry.model} ${entry.operation} ${entry.success ? "succeeded" : "failed"}${entry.usedFallback ? ` (fallback from ${entry.fallbackFrom})` : ""}${entry.errorMessage ? `: ${entry.errorMessage}` : ""}`,
    status: entry.success ? (entry.usedFallback ? "warning" : "success") : "error",
    metadata: {
      provider: entry.provider,
      modelName: entry.model,
      operation: entry.operation,
      durationMs: entry.durationMs,
      statusCode: entry.status,
      errorType: entry.errorType,
      usedFallback: Boolean(entry.usedFallback),
      fallbackFrom: entry.fallbackFrom || null,
    },
  });
}

export async function generateTextWithFallback(options: GenerateWithFallbackOptions): Promise<GenerateWithFallbackResult> {
  const primaryModel = options.request.model || options.primaryModel;
  const attempts: GenerateWithFallbackResult["attempts"] = [];

  const run = async (providerId: TextProviderId, model: string, usedFallback: boolean, fallbackFrom?: TextProviderId): Promise<TextGenerationResult> => {
    const provider = getTextProvider(providerId);
    const started = Date.now();
    try {
      const result = await provider.generateText({ ...options.request, model });
      attempts.push({ provider: providerId, model, durationMs: result.durationMs });
      await recordUsage({ provider: providerId, model, operation: options.operation, durationMs: result.durationMs, success: true, usedFallback, fallbackFrom });
      return result;
    } catch (e) {
      const err = toProviderError(providerId, e);
      const durationMs = Date.now() - started;
      attempts.push({ provider: providerId, model, durationMs, error: err.message, status: err.status });
      await recordUsage({ provider: providerId, model, operation: options.operation, durationMs, success: false, status: err.status, errorType: err.kind, errorMessage: err.message, usedFallback: false });
      throw err;
    }
  };

  try {
    const result = await run(options.primaryProvider, primaryModel, false);
    return { ...result, usedFallback: false, attempts };
  } catch (primaryErr) {
    const err = toProviderError(options.primaryProvider, primaryErr);
    const fallbackProvider = options.fallbackProvider && options.fallbackProvider !== "none" ? options.fallbackProvider : null;
    const canFallback = Boolean(options.enableFallback && fallbackProvider && fallbackProvider !== options.primaryProvider && shouldFallback(err));
    if (!canFallback || !fallbackProvider) throw err;

    const fallbackModel = options.fallbackModel || (fallbackProvider === "groq" ? "openai/gpt-oss-120b" : fallbackProvider === "openrouter" ? "openrouter/free" : (process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite"));
    const fallbackResult = await run(fallbackProvider, fallbackModel, true, options.primaryProvider);
    return { ...fallbackResult, usedFallback: true, fallbackFrom: options.primaryProvider, attempts };
  }
}
