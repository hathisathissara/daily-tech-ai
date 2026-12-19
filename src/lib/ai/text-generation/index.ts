import { createTokenRouterProvider } from "../providers/tokenrouter";
import { createOpenRouterProvider } from "../providers/openrouter";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextGenerationRequest,
  type TextGenerationResult,
  type TextProvider,
  type TextProviderId,
} from "./types";
import {
  TextProviderError,
  classifyThrown,
  redactSecrets,
  shouldActivateFallback,
} from "./errors";
import { PROVIDER_META, PROVIDER_IDS } from "../provider-meta";
import { resolveProviderKey } from "../provider-keys";
import { modelPolicyError } from "../model-policy";
import { logActivity } from "@/lib/activity";
import { connectDB } from "@/lib/mongodb";
import {
  TextGenerationLog,
  type ITextGenerationAttempt,
} from "@/models/TextGenerationLog";

const providers: Record<TextProviderId, TextProvider> = {
  tokenrouter: createTokenRouterProvider(),
  openrouter: createOpenRouterProvider(),
};

export function getTextProvider(
  id: TextProviderId = "tokenrouter"
): TextProvider {
  const provider = providers[id];
  if (!provider) {
    throw new TextProviderError({
      provider: String(id),
      message: `Unsupported text provider "${id}".`,
      retryable: false,
      kind: "invalid_request",
    });
  }
  return provider;
}

export async function listTextProviders() {
  const results = await Promise.all(
    PROVIDER_IDS.map(async (id) => {
      const meta = PROVIDER_META[id];
      const resolved = await resolveProviderKey(id).catch(() => ({
        apiKey: null,
      }));
      const envFallback = process.env[meta.envKey]?.trim();
      return {
        id,
        label: meta.label,
        role: meta.role,
        envKey: meta.envKey,
        baseUrl: meta.baseUrl,
        defaultModel: meta.defaultModel,
        configured: Boolean(resolved.apiKey || envFallback),
      };
    })
  );
  return results;
}

export type TextGenerationOperation =
  | "research"
  | "content"
  | "regenerate"
  | "test";

export interface GenerateTextWithFallbackOptions<T = string> {
  operation: TextGenerationOperation;
  primaryModel?: string;
  fallbackModel?: string;
  allowPaidModels?: boolean;
  request: Omit<TextGenerationRequest, "model"> & { model?: string };
  parse?: (raw: string) => T;
}

export interface GenerateTextWithFallbackResult<T = string> {
  value: T;
  text: string;
  provider: TextProviderId;
  /** Actual model ID returned by the provider. */
  model: string;
  requestedModel: string;
  durationMs: number;
  usedFallback: boolean;
  fallbackFrom: "tokenrouter" | null;
  primaryProvider: "tokenrouter";
  primaryModel: string;
  primaryFailureKind: string;
  primaryFailureReason: string;
  operation: TextGenerationOperation;
}

const PRIMARY_MAX_ATTEMPTS = 2;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeError(error: unknown): string {
  return redactSecrets(
    error instanceof Error ? error.message : String(error)
  ).slice(0, 500);
}

export async function generateTextWithFallback<T = string>(
  options: GenerateTextWithFallbackOptions<T>
): Promise<GenerateTextWithFallbackResult<T>> {
  const primaryModel = (
    options.primaryModel ||
    options.request.model ||
    TOKENROUTER_DEFAULT_MODEL
  ).trim();
  const fallbackModel = (
    options.fallbackModel || OPENROUTER_DEFAULT_MODEL
  ).trim();
  const allowPaidModels = Boolean(options.allowPaidModels);

  const primaryPolicyError = modelPolicyError(
    "tokenrouter",
    primaryModel,
    allowPaidModels
  );
  if (primaryPolicyError) {
    throw new TextProviderError({
      provider: "tokenrouter",
      message: primaryPolicyError,
      retryable: false,
      kind: "invalid_request",
    });
  }

  const fallbackPolicyError = fallbackModel
    ? modelPolicyError("openrouter", fallbackModel, allowPaidModels)
    : "OpenRouter fallback model ID is required.";

  const startedOverall = Date.now();
  const attempts: ITextGenerationAttempt[] = [];

  const runAttempt = async (
    providerId: TextProviderId,
    model: string
  ): Promise<{ result: TextGenerationResult; value: T }> => {
    const impl = getTextProvider(providerId);
    const result = await impl.generateText({
      ...options.request,
      model,
    });
    let value: T;
    if (options.parse) {
      try {
        value = options.parse(result.text);
      } catch (parseError) {
        const message = redactSecrets(
          parseError instanceof Error
            ? parseError.message
            : String(parseError)
        );
        throw new TextProviderError({
          provider: providerId,
          message: `${impl.label} returned an invalid or unusable response: ${message}`,
          retryable: false,
          kind: "invalid_response",
        });
      }
    } else {
      value = result.text as unknown as T;
    }
    return { result, value };
  };

  const recordFailureLog = async (params: {
    provider: TextProviderId;
    modelName: string;
    requestedModel: string;
    statusCode: number | null;
    errorKind: string;
    errorMessage: string;
    usedFallback: boolean;
    primaryFailureKind: string;
    primaryFailureReason: string;
    primaryFailureStatus: number | null;
    durationMs: number;
  }) => {
    try {
      await connectDB();
      await TextGenerationLog.create({
        primaryProvider: "tokenrouter",
        primaryModel,
        provider: params.provider,
        modelName: params.modelName || primaryModel,
        requestedModel: params.requestedModel,
        fallbackModel,
        operation: options.operation,
        status: "error",
        durationMs: params.durationMs,
        statusCode: params.statusCode,
        errorType: params.errorKind,
        errorMessage: params.errorMessage.slice(0, 500),
        usedFallback: params.usedFallback,
        fallbackFrom: params.usedFallback ? "tokenrouter" : null,
        primaryFailureKind: params.primaryFailureKind,
        primaryFailureReason: params.primaryFailureReason.slice(0, 500),
        primaryFailureStatus: params.primaryFailureStatus,
        attempts,
      });
    } catch {
      // Never fail generation because logging failed.
    }
  };

  // ---------------------------------------------------------------------
  // 1. TokenRouter is ALWAYS attempted first (bounded retries only for
  //    transient/retryable errors).
  // ---------------------------------------------------------------------
  let primaryError: TextProviderError | null = null;
  for (let attempt = 0; attempt < PRIMARY_MAX_ATTEMPTS; attempt++) {
    const attemptStarted = Date.now();
    try {
      const { result, value } = await runAttempt("tokenrouter", primaryModel);
      const durationMs = Date.now() - startedOverall;
      attempts.push({
        provider: "tokenrouter",
        requestedModel: primaryModel,
        model: result.model,
        durationMs: Date.now() - attemptStarted,
        status: "success",
        statusCode: null,
        errorKind: "",
        errorMessage: "",
      });

      try {
        await connectDB();
        await TextGenerationLog.create({
          primaryProvider: "tokenrouter",
          primaryModel,
          provider: "tokenrouter",
          modelName: result.model,
          requestedModel: primaryModel,
          fallbackModel,
          operation: options.operation,
          status: "success",
          durationMs,
          statusCode: null,
          errorType: "",
          errorMessage: "",
          usedFallback: false,
          fallbackFrom: null,
          primaryFailureKind: "",
          primaryFailureReason: "",
          primaryFailureStatus: null,
          attempts,
        });
      } catch {
        // Never fail generation because logging failed.
      }

      await logActivity({
        action: "AI_TEXT_GENERATION_SUCCESS",
        description: `${options.operation} succeeded via TokenRouter primary (${result.model}) in ${durationMs}ms`,
        status: "success",
        metadata: {
          primaryProvider: "tokenrouter",
          provider: "tokenrouter",
          modelName: result.model,
          requestedModel: primaryModel,
          fallbackModel,
          operation: options.operation,
          usedFallback: false,
          fallbackFrom: null,
          durationMs,
          attempts: attempts.length,
        },
      }).catch(() => undefined);

      return {
        value,
        text: result.text,
        provider: "tokenrouter",
        model: result.model,
        requestedModel: primaryModel,
        durationMs,
        usedFallback: false,
        fallbackFrom: null,
        primaryProvider: "tokenrouter",
        primaryModel,
        primaryFailureKind: "",
        primaryFailureReason: "",
        operation: options.operation,
      };
    } catch (e) {
      const err =
        e instanceof TextProviderError
          ? e
          : classifyThrown("tokenrouter", e);
      primaryError = err;
      attempts.push({
        provider: "tokenrouter",
        requestedModel: primaryModel,
        model: primaryModel,
        durationMs: Date.now() - attemptStarted,
        status: "error",
        statusCode: err.status ?? null,
        errorKind: err.kind,
        errorMessage: safeError(err),
      });

      if (!err.retryable || attempt >= PRIMARY_MAX_ATTEMPTS - 1) break;
      await sleep(300 * (attempt + 1));
    }
  }

  const finalPrimaryError =
    primaryError ||
    new TextProviderError({
      provider: "tokenrouter",
      message: "TokenRouter generation failed.",
      retryable: false,
      kind: "unknown",
    });
  const primaryFailureReason = safeError(finalPrimaryError);
  const primaryFailureKind = finalPrimaryError.kind;
  const primaryFailureStatus = finalPrimaryError.status ?? null;

  const fallbackEligible =
    !fallbackPolicyError && shouldActivateFallback(finalPrimaryError);

  // ---------------------------------------------------------------------
  // 2. OpenRouter fallback is attempted at most once, only after
  //    TokenRouter fails. The next generation tries TokenRouter first again.
  // ---------------------------------------------------------------------
  if (fallbackEligible) {
    const fallbackAttemptStarted = Date.now();
    try {
      const { result, value } = await runAttempt("openrouter", fallbackModel);
      const durationMs = Date.now() - startedOverall;
      attempts.push({
        provider: "openrouter",
        requestedModel: fallbackModel,
        model: result.model,
        durationMs: Date.now() - fallbackAttemptStarted,
        status: "success",
        statusCode: null,
        errorKind: "",
        errorMessage: "",
      });

      try {
        await connectDB();
        await TextGenerationLog.create({
          primaryProvider: "tokenrouter",
          primaryModel,
          provider: "openrouter",
          modelName: result.model,
          requestedModel: fallbackModel,
          fallbackModel,
          operation: options.operation,
          status: "success",
          durationMs,
          statusCode: null,
          errorType: "",
          errorMessage: "",
          usedFallback: true,
          fallbackFrom: "tokenrouter",
          primaryFailureKind,
          primaryFailureReason,
          primaryFailureStatus,
          attempts,
        });
      } catch {
        // Never fail generation because logging failed.
      }

      await logActivity({
        action: "AI_TEXT_GENERATION_SUCCESS",
        description: `${options.operation} succeeded via OpenRouter fallback (${result.model}) in ${durationMs}ms after TokenRouter failed (${primaryFailureKind}: ${primaryFailureReason})`,
        status: "warning",
        metadata: {
          primaryProvider: "tokenrouter",
          provider: "openrouter",
          modelName: result.model,
          requestedModel: fallbackModel,
          primaryModel,
          fallbackModel,
          operation: options.operation,
          usedFallback: true,
          fallbackFrom: "tokenrouter",
          primaryFailureKind,
          primaryFailureReason,
          durationMs,
          attempts: attempts.length,
        },
      }).catch(() => undefined);

      return {
        value,
        text: result.text,
        provider: "openrouter",
        model: result.model,
        requestedModel: fallbackModel,
        durationMs,
        usedFallback: true,
        fallbackFrom: "tokenrouter",
        primaryProvider: "tokenrouter",
        primaryModel,
        primaryFailureKind,
        primaryFailureReason,
        operation: options.operation,
      };
    } catch (e) {
      const fallbackError =
        e instanceof TextProviderError
          ? e
          : classifyThrown("openrouter", e);
      const fallbackFailureReason = safeError(fallbackError);
      attempts.push({
        provider: "openrouter",
        requestedModel: fallbackModel,
        model: fallbackModel,
        durationMs: Date.now() - fallbackAttemptStarted,
        status: "error",
        statusCode: fallbackError.status ?? null,
        errorKind: fallbackError.kind,
        errorMessage: fallbackFailureReason,
      });

      const combinedMessage = `Both TokenRouter primary and OpenRouter fallback failed. TokenRouter: ${primaryFailureReason} OpenRouter: ${fallbackFailureReason}`;
      const combinedError = new TextProviderError({
        provider: "openrouter",
        message: combinedMessage,
        status: fallbackError.status ?? finalPrimaryError.status,
        code: fallbackError.code,
        retryable: false,
        kind: fallbackError.kind,
        primaryFailureKind,
        primaryFailureReason,
        fallbackFailureReason,
      });

      const durationMs = Date.now() - startedOverall;
      await recordFailureLog({
        provider: "openrouter",
        modelName: fallbackModel,
        requestedModel: fallbackModel,
        statusCode: fallbackError.status ?? null,
        errorKind: fallbackError.kind,
        errorMessage: combinedMessage,
        usedFallback: true,
        primaryFailureKind,
        primaryFailureReason,
        primaryFailureStatus,
        durationMs,
      });

      await logActivity({
        action: "AI_TEXT_GENERATION_FAILED",
        description: `${options.operation} failed via TokenRouter primary (${primaryFailureKind}) and OpenRouter fallback (${fallbackError.kind}) in ${durationMs}ms: ${combinedMessage}`,
        status: "error",
        metadata: {
          primaryProvider: "tokenrouter",
          provider: "openrouter",
          primaryModel,
          fallbackModel,
          operation: options.operation,
          usedFallback: true,
          fallbackFrom: "tokenrouter",
          primaryFailureKind,
          primaryFailureReason,
          primaryFailureStatus,
          fallbackFailureKind: fallbackError.kind,
          fallbackFailureReason,
          durationMs,
          attempts: attempts.length,
        },
      }).catch(() => undefined);

      throw combinedError;
    }
  }

  // ---------------------------------------------------------------------
  // 3. Fallback was not eligible (e.g. blocked by free-model policy).
  // ---------------------------------------------------------------------
  const fallbackNote = fallbackPolicyError
    ? ` OpenRouter fallback was not used: ${fallbackPolicyError}`
    : "";
  const failureMessage = `TokenRouter primary failed: ${primaryFailureReason}${fallbackNote}`;
  const finalError =
    fallbackNote && !finalPrimaryError.primaryFailureReason
      ? new TextProviderError({
          provider: "tokenrouter",
          message: failureMessage,
          status: finalPrimaryError.status,
          code: finalPrimaryError.code,
          retryable: finalPrimaryError.retryable,
          kind: finalPrimaryError.kind,
          primaryFailureKind,
          primaryFailureReason,
          fallbackFailureReason: fallbackPolicyError || undefined,
        })
      : finalPrimaryError;

  const durationMs = Date.now() - startedOverall;
  await recordFailureLog({
    provider: "tokenrouter",
    modelName: primaryModel,
    requestedModel: primaryModel,
    statusCode: finalPrimaryError.status ?? null,
    errorKind: primaryFailureKind,
    errorMessage: failureMessage,
    usedFallback: false,
    primaryFailureKind,
    primaryFailureReason,
    primaryFailureStatus,
    durationMs,
  });

  await logActivity({
    action: "AI_TEXT_GENERATION_FAILED",
    description: `${options.operation} failed via TokenRouter primary (${primaryFailureKind}) in ${durationMs}ms: ${failureMessage}`,
    status: "error",
    metadata: {
      primaryProvider: "tokenrouter",
      provider: "tokenrouter",
      primaryModel,
      fallbackModel,
      operation: options.operation,
      usedFallback: false,
      fallbackFrom: null,
      primaryFailureKind,
      primaryFailureReason,
      primaryFailureStatus,
      fallbackFailureReason: fallbackPolicyError || undefined,
      durationMs,
      attempts: attempts.length,
    },
  }).catch(() => undefined);

  throw finalError;
}
