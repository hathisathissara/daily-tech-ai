import { connectDB } from "@/lib/mongodb";
import { AISettings } from "@/models/AISettings";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextProviderId,
} from "./text-generation/types";
import { getTextProvider } from "./text-generation";
import {
  TextProviderError,
  classifyThrown,
  redactSecrets,
} from "./text-generation/errors";
import { PROVIDER_META } from "./provider-meta";
import {
  getProviderKeyState,
  getProviderKeyStates,
  maskProviderKey,
  saveProviderKeyExpiry,
  saveProviderKeyRecord,
  updateProviderKeyTestMetadata,
  type ProviderKeyState,
} from "./provider-keys";
import {
  clearKeyExpirationAlerts,
  getKeyExpirationWarnings,
  resolveExpiryDate,
  type KeyExpirationWarning,
} from "./key-expiration";
import { logActivity } from "@/lib/activity";

export interface ProviderConnectionTestResult {
  ok: true;
  provider: TextProviderId;
  message: string;
  /** Actual model ID returned by the provider. */
  model: string;
  returnedModel: string;
  requestedModel: string;
  durationMs: number;
}

export interface ProviderKeysOverview {
  states: Record<TextProviderId, ProviderKeyState>;
  warnings: KeyExpirationWarning[];
}

function safeError(error: unknown): string {
  return redactSecrets(error instanceof Error ? error.message : String(error))
    .slice(0, 500);
}

async function getConfiguredModel(
  provider: TextProviderId
): Promise<string> {
  try {
    await connectDB();
    const settings = await AISettings.findOne().lean();
    if (provider === "tokenrouter") {
      return (
        settings?.primaryTextModel ||
        settings?.textModel ||
        TOKENROUTER_DEFAULT_MODEL
      ).trim();
    }
    return (
      settings?.fallbackTextModel || OPENROUTER_DEFAULT_MODEL
    ).trim();
  } catch {
    return provider === "tokenrouter"
      ? TOKENROUTER_DEFAULT_MODEL
      : OPENROUTER_DEFAULT_MODEL;
  }
}

/**
 * Tests a provider connection. When `apiKey` is provided (key update flow), the
 * new key is tested without being stored. Otherwise the saved/environment key
 * is tested and its last-test metadata is updated.
 */
export async function testProviderConnectionForAdmin(params: {
  provider: TextProviderId;
  model?: string;
  apiKey?: string;
  updateMetadata?: boolean;
  userEmail?: string;
}): Promise<ProviderConnectionTestResult> {
  const { provider } = params;
  const meta = PROVIDER_META[provider];
  const apiKeyOverride = params.apiKey?.trim() || undefined;
  const requestedModel =
    (params.model || "").trim() || (await getConfiguredModel(provider));
  const shouldUpdateMetadata =
    params.updateMetadata !== false && !apiKeyOverride;
  const impl = getTextProvider(provider);

  try {
    const result = await impl.testConnection(requestedModel, apiKeyOverride);
    if (shouldUpdateMetadata) {
      await updateProviderKeyTestMetadata({
        provider,
        status: "success",
        message: result.message,
        model: result.returnedModel,
        durationMs: result.durationMs,
      }).catch(() => undefined);
    }

    await logActivity({
      action: "AI_PROVIDER_CONNECTION_TESTED",
      description: `${meta.label} connection test succeeded (${result.returnedModel}) in ${result.durationMs}ms.`,
      status: "success",
      metadata: {
        provider,
        requestedModel,
        returnedModel: result.returnedModel,
        durationMs: result.durationMs,
        adminEmail: params.userEmail || "",
      },
    });

    return {
      ok: true,
      provider,
      message: result.message,
      model: result.returnedModel,
      returnedModel: result.returnedModel,
      requestedModel,
      durationMs: result.durationMs,
    };
  } catch (error) {
    const err =
      error instanceof TextProviderError
        ? error
        : classifyThrown(provider, error);

    if (shouldUpdateMetadata) {
      await updateProviderKeyTestMetadata({
        provider,
        status: "failed",
        message: safeError(err),
        model: requestedModel,
        durationMs: null,
      }).catch(() => undefined);
    }

    await logActivity({
      action: "AI_PROVIDER_CONNECTION_TEST_FAILED",
      description: `${meta.label} connection test failed (${err.kind}): ${safeError(err)}`,
      status: "error",
      metadata: {
        provider,
        requestedModel,
        errorKind: err.kind,
        statusCode: err.status ?? null,
        adminEmail: params.userEmail || "",
      },
    });

    throw err;
  }
}

/**
 * Validates a replacement key against the provider first and only then stores
 * it encrypted. A failed validation never overwrites a working key.
 */
export async function validateAndSaveProviderKey(params: {
  provider: TextProviderId;
  apiKey: string;
  expiresAt?: string | null;
  validityDays?: number | null;
  model?: string;
  userEmail?: string;
}): Promise<{ state: ProviderKeyState; test: ProviderConnectionTestResult }> {
  const { provider } = params;
  const meta = PROVIDER_META[provider];
  const apiKey = (params.apiKey || "").trim();

  if (!apiKey) {
    throw new Error("Enter the new API key before updating.");
  }
  if (apiKey.length < 8) {
    throw new Error("The API key is too short to be valid.");
  }
  if (/\s/.test(apiKey)) {
    throw new Error("The API key must not contain spaces or line breaks.");
  }

  // Validate against the provider before touching the stored key.
  const test = await testProviderConnectionForAdmin({
    provider,
    model: params.model,
    apiKey,
    updateMetadata: false,
    userEmail: params.userEmail,
  });

  const expiresAt = resolveExpiryDate({
    expiresAt: params.expiresAt,
    validityDays: params.validityDays,
    fallbackDays: 30,
  });

  await saveProviderKeyRecord({
    provider,
    apiKey,
    expiresAt,
    createdBy: params.userEmail || "",
  });
  await updateProviderKeyTestMetadata({
    provider,
    status: "success",
    message: test.message,
    model: test.returnedModel,
    durationMs: test.durationMs,
  }).catch(() => undefined);
  // A new key starts a fresh expiry-alert cycle.
  await clearKeyExpirationAlerts(provider);

  const state = await getProviderKeyState(provider);

  await logActivity({
    action: "PROVIDER_API_KEY_UPDATED",
    description: `${meta.label} API key was validated and saved (${state.maskedKey || maskProviderKey(
      apiKey
    )}). It is active immediately.`,
    status: "success",
    metadata: {
      provider,
      maskedKey: state.maskedKey || maskProviderKey(apiKey),
      expiresAt: state.expiresAt,
      expiresAtLabel: state.expiresAtLabel,
      adminEmail: params.userEmail || "",
    },
  });

  return { state, test };
}

/**
 * Saves or clears a local expiry reminder. This never extends or changes the
 * actual provider key validity.
 */
export async function saveProviderExpiryMetadata(params: {
  provider: TextProviderId;
  expiresAt?: string | null;
  validityDays?: number | null;
  userEmail?: string;
}): Promise<ProviderKeyState> {
  const { provider } = params;
  const meta = PROVIDER_META[provider];

  if (
    params.expiresAt === undefined &&
    (params.validityDays === undefined || params.validityDays === null)
  ) {
    throw new Error("Provide an expiry date or validity days.");
  }

  const expiresAt = resolveExpiryDate({
    expiresAt: params.expiresAt,
    validityDays: params.validityDays,
  });

  const { changed } = await saveProviderKeyExpiry({ provider, expiresAt });
  // Only start a fresh alert cycle when the reminder date actually changes;
  // re-saving the same date must not duplicate the same threshold alerts.
  if (changed) {
    await clearKeyExpirationAlerts(provider);
  }
  const state = await getProviderKeyState(provider);

  await logActivity({
    action: "PROVIDER_KEY_EXPIRY_UPDATED",
    description: expiresAt
      ? `${meta.label} expiry reminder saved for ${state.expiresAtLabel}. This reminder does not extend actual key validity.`
      : `${meta.label} expiry reminder cleared.`,
    status: "info",
    metadata: {
      provider,
      expiresAt: state.expiresAt,
      expiresAtLabel: state.expiresAtLabel,
      remainingDays: state.remainingDays,
      adminEmail: params.userEmail || "",
    },
  });

  return state;
}

export async function getProviderKeysOverview(): Promise<ProviderKeysOverview> {
  const [states, warnings] = await Promise.all([
    getProviderKeyStates(),
    getKeyExpirationWarnings(),
  ]);
  return { states, warnings };
}
