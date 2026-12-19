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

export const TOKENROUTER_BASE_URL = "https://api.tokenrouter.com/v1";
// TokenRouter's free DeepSeek model can take ~50s even for a tiny prompt, so
// allow enough headroom for genuine primary completions before timing out.
const DEFAULT_TIMEOUT_MS = 120_000;
const CONNECTION_TEST_TIMEOUT_MS = 90_000;

type ChatCompletionPayload = {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: {
      content?: unknown;
      reasoning?: unknown;
    } | null;
    text?: unknown;
  }>;
  error?:
    | {
        message?: string;
        code?: string | number;
        type?: string;
      }
    | string;
};

export function extractChatCompletionContent(data: unknown): {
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
        : rec.error.message || "TokenRouter API returned an error.";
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

export async function tokenRouterChatCompletion(params: {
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

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${TOKENROUTER_BASE_URL}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(body),
      },
      params.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );
  } catch (e) {
    throw classifyThrown("tokenrouter", e, [params.apiKey]);
  }

  const textBody = await res.text();
  if (!res.ok) {
    throw classifyHttpError("tokenrouter", res.status, textBody, [
      params.apiKey,
    ]);
  }

  let data: unknown = null;
  try {
    data = textBody ? JSON.parse(textBody) : null;
  } catch {
    throw new TextProviderError({
      provider: "tokenrouter",
      message: "TokenRouter returned a non-JSON response.",
      retryable: false,
      kind: "invalid_response",
    });
  }

  if (!data) {
    throw new TextProviderError({
      provider: "tokenrouter",
      message: "TokenRouter returned a null or empty payload.",
      retryable: false,
      kind: "empty_response",
    });
  }

  const { text, returnedModel, apiError, errorCode, errorType } =
    extractChatCompletionContent(data);

  if (apiError) {
    throw classifyHttpError(
      "tokenrouter",
      400,
      JSON.stringify({
        error: { message: apiError, code: errorCode, type: errorType },
      }),
      [params.apiKey]
    );
  }

  if (!text) {
    throw new TextProviderError({
      provider: "tokenrouter",
      message: "TokenRouter returned an empty completion message.",
      retryable: false,
      kind: "empty_response",
    });
  }

  return {
    text,
    provider: "tokenrouter",
    model: returnedModel || params.model,
    requestedModel: params.model,
    durationMs: Date.now() - started,
    raw: data,
  };
}

export function createTokenRouterProvider(): TextProvider {
  return {
    id: "tokenrouter",
    label: "TokenRouter",
    envKey: "TOKENROUTER_API_KEY",
    async isConfigured() {
      const resolved = await resolveProviderKey("tokenrouter");
      return Boolean(resolved.apiKey);
    },
    async generateText(
      req: TextGenerationRequest
    ): Promise<TextGenerationResult> {
      const resolved = await resolveProviderKey("tokenrouter");
      const apiKey = resolved.apiKey;
      if (!apiKey) {
        throw new TextProviderError({
          provider: "tokenrouter",
          message:
            resolved.error ||
            "TOKENROUTER_API_KEY is not configured. Save a TokenRouter API key in AI Settings or set TOKENROUTER_API_KEY.",
          retryable: false,
          kind: "auth",
        });
      }

      const model = req.model?.trim();
      if (!model) {
        throw new TextProviderError({
          provider: "tokenrouter",
          message: "No TokenRouter model ID was specified.",
          retryable: false,
          kind: "invalid_request",
        });
      }

      return tokenRouterChatCompletion({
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
        const resolved = await resolveProviderKey("tokenrouter");
        apiKey = resolved.apiKey || undefined;
        if (!apiKey) {
          throw new TextProviderError({
            provider: "tokenrouter",
            message:
              resolved.error ||
              "TOKENROUTER_API_KEY is not configured. Save a TokenRouter API key in AI Settings or set TOKENROUTER_API_KEY.",
            retryable: false,
            kind: "auth",
          });
        }
      }
      const targetModel = (model || "").trim();
      if (!targetModel) {
        throw new TextProviderError({
          provider: "tokenrouter",
          message:
            "No TokenRouter model ID was specified for the connection test.",
          retryable: false,
          kind: "invalid_request",
        });
      }
      const started = Date.now();
      const r = await tokenRouterChatCompletion({
        apiKey,
        prompt: "Reply with exactly: OK",
        model: targetModel,
        temperature: 0,
        jsonMode: false,
        maxTokens: 64,
        timeoutMs: CONNECTION_TEST_TIMEOUT_MS,
      });
      return {
        ok: true,
        model: r.model,
        returnedModel: r.model,
        requestedModel: targetModel,
        durationMs: Date.now() - started,
        message: `Connected to TokenRouter (${r.model}). Response: ${r.text.slice(0, 40)}`,
      };
    },
  };
}
