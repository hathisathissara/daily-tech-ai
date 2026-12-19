import { TOKENROUTER_BASE_URL } from "./providers/tokenrouter";
import { OPENROUTER_BASE_URL } from "./providers/openrouter";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextProviderId,
} from "./text-generation/types";
import { resolveProviderKey } from "./provider-keys";
import { fetchWithTimeout } from "./providers/http";
import { redactSecrets } from "./text-generation/errors";

export type ProviderModelInfo = {
  id: string;
  label: string;
  provider: TextProviderId;
  contextLength?: number | null;
  pricingPrompt?: number | null;
  pricingCompletion?: number | null;
  isFree?: boolean;
  available: boolean;
  note?: string;
};

function safeError(error: unknown): string {
  return redactSecrets(error instanceof Error ? error.message : String(error))
    .slice(0, 300);
}

function isFreeTokenRouterModel(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower === TOKENROUTER_DEFAULT_MODEL.toLowerCase() ||
    lower.endsWith("-free") ||
    lower.endsWith(":free") ||
    lower.endsWith("/free") ||
    /(?:^|[-/:_])free(?:$|[-/:_.])/.test(lower)
  );
}

function isFreeOpenRouterModel(
  id: string,
  pricingPrompt?: number | null,
  pricingCompletion?: number | null
): boolean {
  const lower = id.toLowerCase();
  if (lower === OPENROUTER_DEFAULT_MODEL.toLowerCase()) return true;
  if (lower === "openrouter/free") return true;
  if (
    typeof pricingPrompt === "number" &&
    typeof pricingCompletion === "number" &&
    pricingPrompt === 0 &&
    pricingCompletion === 0
  ) {
    return true;
  }
  return (
    lower.endsWith(":free") ||
    lower.endsWith("/free") ||
    /(?:^|[-/:_])free(?:$|[-/:_.])/.test(lower)
  );
}

function fallbackTokenRouterModels(note: string): ProviderModelInfo[] {
  return [
    {
      id: TOKENROUTER_DEFAULT_MODEL,
      label: `${TOKENROUTER_DEFAULT_MODEL} (default)`,
      provider: "tokenrouter",
      isFree: true,
      available: true,
      note,
    },
  ];
}

function fallbackOpenRouterModels(note: string): ProviderModelInfo[] {
  return [
    {
      id: OPENROUTER_DEFAULT_MODEL,
      label: `${OPENROUTER_DEFAULT_MODEL} (default)`,
      provider: "openrouter",
      isFree: true,
      available: true,
      note,
    },
  ];
}

async function fetchTokenRouterModels(): Promise<ProviderModelInfo[]> {
  const resolved = await resolveProviderKey("tokenrouter");
  const apiKey = resolved.apiKey;
  if (!apiKey) {
    throw new Error(
      resolved.error ||
        "TOKENROUTER_API_KEY is not configured; showing configured default model only."
    );
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${TOKENROUTER_BASE_URL}/models`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: "no-store",
      },
      15_000
    );
  } catch (error) {
    throw new Error(
      `Could not reach TokenRouter models endpoint: ${safeError(error)}`
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `TokenRouter models request failed (${res.status}): ${safeError(body)}`
    );
  }

  const data = (await res.json()) as {
    data?: Array<Record<string, unknown>>;
    models?: Array<Record<string, unknown>>;
  };
  const list = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
    ? data.models
    : [];

  const models: ProviderModelInfo[] = [];
  for (const m of list) {
    const id = String(m.id || "").trim();
    if (!id) continue;
    const contextLength =
      typeof m.context_length === "number"
        ? m.context_length
        : typeof m.context_window === "number"
        ? m.context_window
        : null;
    models.push({
      id,
      label: id,
      provider: "tokenrouter",
      contextLength,
      isFree: isFreeTokenRouterModel(id),
      available: true,
    });
  }

  const seen = new Set(models.map((m) => m.id.toLowerCase()));
  if (!seen.has(TOKENROUTER_DEFAULT_MODEL.toLowerCase())) {
    models.unshift({
      id: TOKENROUTER_DEFAULT_MODEL,
      label: `${TOKENROUTER_DEFAULT_MODEL} (default)`,
      provider: "tokenrouter",
      isFree: true,
      available: true,
      note: "Configured default model",
    });
  }
  return models;
}

async function fetchOpenRouterModels(): Promise<ProviderModelInfo[]> {
  const resolved = await resolveProviderKey("openrouter");
  const apiKey = resolved.apiKey;
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${OPENROUTER_BASE_URL}/models`,
      { headers, cache: "no-store" },
      15_000
    );
  } catch (error) {
    throw new Error(
      `Could not reach OpenRouter models endpoint: ${safeError(error)}`
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `OpenRouter models request failed (${res.status}): ${safeError(body)}`
    );
  }

  const data = (await res.json()) as {
    data?: Array<Record<string, unknown>>;
  };
  const list = Array.isArray(data.data) ? data.data : [];

  const models: ProviderModelInfo[] = [];
  for (const m of list) {
    const id = String(m.id || "").trim();
    if (!id) continue;
    const pricing =
      m.pricing && typeof m.pricing === "object"
        ? (m.pricing as Record<string, unknown>)
        : null;
    const pricingPrompt =
      pricing && pricing.prompt !== undefined && pricing.prompt !== null
        ? Number(pricing.prompt)
        : null;
    const pricingCompletion =
      pricing && pricing.completion !== undefined && pricing.completion !== null
        ? Number(pricing.completion)
        : null;
    const contextLength =
      typeof m.context_length === "number" ? m.context_length : null;
    models.push({
      id,
      label: id,
      provider: "openrouter",
      contextLength,
      pricingPrompt:
        pricingPrompt !== null && Number.isFinite(pricingPrompt)
          ? pricingPrompt
          : null,
      pricingCompletion:
        pricingCompletion !== null && Number.isFinite(pricingCompletion)
          ? pricingCompletion
          : null,
      isFree: isFreeOpenRouterModel(
        id,
        Number.isFinite(pricingPrompt as number) ? pricingPrompt : null,
        Number.isFinite(pricingCompletion as number) ? pricingCompletion : null
      ),
      available: true,
    });
  }

  const seen = new Set(models.map((m) => m.id.toLowerCase()));
  if (!seen.has(OPENROUTER_DEFAULT_MODEL.toLowerCase())) {
    models.unshift({
      id: OPENROUTER_DEFAULT_MODEL,
      label: `${OPENROUTER_DEFAULT_MODEL} (default)`,
      provider: "openrouter",
      isFree: true,
      available: true,
      note: "Configured default free fallback router",
    });
  }
  return models;
}

export async function listTokenRouterModels(): Promise<ProviderModelInfo[]> {
  try {
    return await fetchTokenRouterModels();
  } catch (error) {
    return fallbackTokenRouterModels(
      `${safeError(error)} Showing configured default model.`
    );
  }
}

export async function listOpenRouterModels(): Promise<ProviderModelInfo[]> {
  try {
    return await fetchOpenRouterModels();
  } catch (error) {
    return fallbackOpenRouterModels(
      `${safeError(error)} Showing configured default model.`
    );
  }
}

export async function listProviderModels(): Promise<{
  models: Record<TextProviderId, ProviderModelInfo[]>;
  errors: Record<TextProviderId, string | null>;
}> {
  const [tokenrouter, openrouter] = await Promise.all([
    fetchTokenRouterModels()
      .then((models) => ({ models, error: null as string | null }))
      .catch((error) => ({
        models: fallbackTokenRouterModels(
          `${safeError(error)} Showing configured default model.`
        ),
        error: safeError(error),
      })),
    fetchOpenRouterModels()
      .then((models) => ({ models, error: null as string | null }))
      .catch((error) => ({
        models: fallbackOpenRouterModels(
          `${safeError(error)} Showing configured default model.`
        ),
        error: safeError(error),
      })),
  ]);
  return {
    models: { tokenrouter: tokenrouter.models, openrouter: openrouter.models },
    errors: { tokenrouter: tokenrouter.error, openrouter: openrouter.error },
  };
}
