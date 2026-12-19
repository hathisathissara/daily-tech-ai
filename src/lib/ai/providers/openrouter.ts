import type {
  TextProvider,
  TextGenerationRequest,
  TextGenerationResult,
} from "../text-generation/types";
import {
  TextProviderError,
  classifyHttpError,
  classifyThrown,
} from "../text-generation/errors";
import { resolveProviderKey } from "../provider-keys";
import { fetchWithTimeout } from "./http";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_TIMEOUT_MS = 45_000;

type ChatCompletionPayload = {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: {
      content?: unknown;
      reasoning?: unknown;
    } | null;
    text?: unknown;
    finish_reason?: string | null;
  }>;
  error?:
    | {
        message?: string;
        code?: string | number;
        type?: string;
      }
    | string;
};

export function extractOpenRouterContent(data: unknown): {
  text: string;
  returnedModel: string | null;
  apiError: string | null;
  errorCode: string | null;
  errorType: string | null;
} {
  if (!data || typeof data !== "object") {
    return {
      text: "",
      returnedModel: null,
      apiError: null,
      errorCode: null,
      errorType: null,
    };
  }

  const rec = data as ChatCompletionPayload;
  if (rec.error) {
    const errMsg =
      typeof rec.error === "string"
        ? rec.error
        : rec.error.message || "OpenRouter API returned an error.";
    const errorCode =
      typeof rec.error === "object" && rec.error.code !== undefined
        ? String(rec.error.code)
        : null;
    const errorType =
      typeof rec.error === "object" && rec.error.type
        ? rec.error.type
        : null;
    return {
      text: "",
      returnedModel: rec.model || null,
      apiError: errMsg,
      errorCode,
      errorType,
    };
  }

  const content = rec.choices?.[0]?.message?.content;
  let text = "";
  if (typeof content === "string") {
    text = content.trim();
  } else if (Array.isArray(content)) {
    text = content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: unknown }).text || "");
        }
        return "";
      })
      .join("")
      .trim();
  } else if (typeof rec.choices?.[0]?.text === "string") {
    text = rec.choices[0].text.trim();
  }

  const returnedModel =
    typeof rec.model === "string" && rec.model.trim() ? rec.model.trim() : null;

  return {
    text,
    returnedModel,
    apiError: null,
    errorCode: null,
    errorType: null,
  };
}

export async function openRouterChatCompletion(params: {
  apiKey: string;
  model: string;
  system?: string;
  prompt: string;
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<TextGenerationResult> {
  const started = Date.now();
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      ...(params.system ? [{ role: "system", content: params.system }] : []),
      { role: "user", content: params.prompt },
    ],
    temperature: params.temperature ?? 0.7,
  };
  if (params.jsonMode) {
    body.response_format = { type: "json_object" };
  }
  if (typeof params.maxTokens === "number") {
    body.max_tokens = params.maxTokens;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
    "X-Title": "Daily Tech AI",
  };
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) headers["HTTP-Referer"] = appUrl;

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${OPENROUTER_BASE_URL}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      },
      params.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );
  } catch (e) {
    throw classifyThrown("openrouter", e, [params.apiKey]);
  }

  const textBody = await res.text();
  if (!res.ok) {
    throw classifyHttpError("openrouter", res.status, textBody, [
      params.apiKey,
    ]);
  }

  let data: unknown = null;
  try {
    data = textBody ? JSON.parse(textBody) : null;
  } catch {
    throw new TextProviderError({
      provider: "openrouter",
      message: "OpenRouter returned a non-JSON response.",
      retryable: false,
      kind: "invalid_response",
    });
  }

  if (!data) {
    throw new TextProviderError({
      provider: "openrouter",
      message: "OpenRouter returned a null or empty payload.",
      retryable: false,
      kind: "empty_response",
    });
  }

  const { text, returnedModel, apiError, errorCode, errorType } =
    extractOpenRouterContent(data);

  if (apiError) {
    const numericCode = Number(errorCode);
    const errorStatus =
      Number.isInteger(numericCode) &&
      numericCode >= 400 &&
      numericCode <= 599
        ? numericCode
        : 400;
    throw classifyHttpError(
      "openrouter",
      errorStatus,
      JSON.stringify({
        error: { message: apiError, code: errorCode, type: errorType },
      }),
      [params.apiKey]
    );
  }

  if (!text) {
    throw new TextProviderError({
      provider: "openrouter",
      message:
        "OpenRouter returned an empty or unusable completion message (no content).",
      retryable: false,
      kind: "empty_response",
    });
  }

  return {
    text,
    provider: "openrouter",
    model: returnedModel || params.model,
    requestedModel: params.model,
    durationMs: Date.now() - started,
    raw: data,
  };
}

export function createOpenRouterProvider(): TextProvider {
  return {
    id: "openrouter",
    label: "OpenRouter",
    envKey: "OPENROUTER_API_KEY",
    async isConfigured() {
      const resolved = await resolveProviderKey("openrouter");
      return Boolean(resolved.apiKey);
    },
    async generateText(
      req: TextGenerationRequest
    ): Promise<TextGenerationResult> {
      const resolved = await resolveProviderKey("openrouter");
      const apiKey = resolved.apiKey;
      if (!apiKey) {
        throw new TextProviderError({
          provider: "openrouter",
          message:
            resolved.error ||
            "OPENROUTER_API_KEY is not configured. Save an OpenRouter API key in AI Settings or set OPENROUTER_API_KEY.",
          retryable: false,
          kind: "auth",
        });
      }

      const model = req.model?.trim();
      if (!model) {
        throw new TextProviderError({
          provider: "openrouter",
          message: "No OpenRouter model ID was specified.",
          retryable: false,
          kind: "invalid_request",
        });
      }

      return openRouterChatCompletion({
        apiKey,
        model,
        system: req.system,
        prompt: req.prompt,
        temperature: req.temperature,
        jsonMode: req.jsonMode,
        maxTokens: req.maxTokens,
        timeoutMs: req.timeoutMs,
      });
    },
    async testConnection(model: string, apiKeyOverride?: string) {
      let apiKey = apiKeyOverride?.trim();
      if (!apiKey) {
        const resolved = await resolveProviderKey("openrouter");
        apiKey = resolved.apiKey || undefined;
        if (!apiKey) {
          throw new TextProviderError({
            provider: "openrouter",
            message:
              resolved.error ||
              "OPENROUTER_API_KEY is not configured. Save an OpenRouter API key in AI Settings or set OPENROUTER_API_KEY.",
            retryable: false,
            kind: "auth",
          });
        }
      }
      const targetModel = (model || "").trim();
      if (!targetModel) {
        throw new TextProviderError({
          provider: "openrouter",
          message:
            "No OpenRouter model ID was specified for the connection test.",
          retryable: false,
          kind: "invalid_request",
        });
      }
      const started = Date.now();
      const r = await openRouterChatCompletion({
        apiKey,
        prompt: "Reply with exactly: OK",
        model: targetModel,
        temperature: 0,
        jsonMode: false,
        // Free OpenRouter models may emit reasoning tokens first; allow enough
        // room for an actual content completion.
        maxTokens: 256,
        timeoutMs: 45_000,
      });
      return {
        ok: true,
        model: r.model,
        returnedModel: r.model,
        requestedModel: targetModel,
        durationMs: Date.now() - started,
        message: `Connected to OpenRouter (${r.model}). Response: ${r.text.slice(0, 40)}`,
      };
    },
  };
}
