import { connectDB } from "@/lib/mongodb";
import {
  decryptTokenSecret,
  encryptTokenSecret,
  isTokenEncryptionConfigured,
} from "@/lib/crypto";
import {
  ProviderKey,
  type IProviderKey,
  type ProviderKeyName,
  type ProviderKeyTestStatus,
} from "@/models/ProviderKey";
import { PROVIDER_META } from "./provider-meta";
import {
  buildKeyExpirationState,
  formatColomboDateTime,
  type KeyExpirationLevel,
} from "./key-expiration";

export type ProviderKeySource = "database" | "environment" | "none";

export interface ResolvedProviderKey {
  provider: ProviderKeyName;
  apiKey: string | null;
  source: ProviderKeySource;
  encryptedInDatabase: boolean;
  storageError: string | null;
  error: string | null;
}

export interface ProviderKeyState {
  provider: ProviderKeyName;
  label: string;
  role: "Primary" | "Fallback";
  envKey: string;
  baseUrl: string;
  defaultModel: string;
  configured: boolean;
  source: ProviderKeySource;
  maskedKey: string | null;
  encryptedInDatabase: boolean;
  encryptionConfigured: boolean;
  createdAt: string | null;
  createdAtLabel: string | null;
  expiresAt: string | null;
  expiresAtLabel: string | null;
  expiresAtDate: string | null;
  remainingDays: number | null;
  expirationLevel: KeyExpirationLevel;
  expirationTitle: string;
  expirationMessage: string;
  expirationNotice: string;
  isExpirationWarning: boolean;
  lastTestedAt: string | null;
  lastTestedAtLabel: string | null;
  lastTestStatus: ProviderKeyTestStatus | null;
  lastTestMessage: string;
  lastTestModel: string;
  lastTestDurationMs: number | null;
  updatedAt: string | null;
  storageError: string | null;
  ipAllowlistNotice: string;
  keyValidityNotice: string;
}

/**
 * Masks a provider API key for display. The full key is never returned by the
 * API, stored in browser storage, or written to logs.
 */
export function maskProviderKey(apiKey: string): string {
  const key = (apiKey || "").trim();
  if (!key) return "";
  const last4 = key.slice(-4);
  if (key.length <= 8) return `••••${last4}`;
  return `${key.slice(0, 4)}…${last4}`;
}

function safeStorageError(error: unknown): string {
  if (error instanceof Error && error.message.includes("TOKEN_ENCRYPTION_KEY")) {
    return "TOKEN_ENCRYPTION_KEY is not configured correctly. Stored provider keys cannot be decrypted until it is set.";
  }
  return "The stored provider key could not be decrypted. Save the key again in AI Settings.";
}

/**
 * Resolves the active key for a provider: encrypted MongoDB key first, then the
 * secure environment variable fallback. Never logs or returns ciphertext.
 */
export async function resolveProviderKey(
  provider: ProviderKeyName
): Promise<ResolvedProviderKey> {
  const meta = PROVIDER_META[provider];
  let storageError: string | null = null;
  let encryptedInDatabase = false;

  try {
    await connectDB();
    const doc = await ProviderKey.findOne({ provider })
      .select("+encryptedKey")
      .lean();
    if (doc?.encryptedKey) {
      encryptedInDatabase = true;
      if (!isTokenEncryptionConfigured()) {
        storageError =
          "TOKEN_ENCRYPTION_KEY is not configured. The stored provider key cannot be decrypted.";
      } else {
        try {
          const apiKey = decryptTokenSecret(doc.encryptedKey).trim();
          if (apiKey) {
            return {
              provider,
              apiKey,
              source: "database",
              encryptedInDatabase: true,
              storageError: null,
              error: null,
            };
          }
        } catch (error) {
          storageError = safeStorageError(error);
        }
      }
    }
  } catch (error) {
    storageError = safeStorageError(error);
  }

  const envKey = process.env[meta.envKey]?.trim();
  if (envKey) {
    return {
      provider,
      apiKey: envKey,
      source: "environment",
      encryptedInDatabase,
      storageError,
      error: storageError,
    };
  }

  return {
    provider,
    apiKey: null,
    source: "none",
    encryptedInDatabase,
    storageError,
    error:
      storageError ||
      `${meta.envKey} is not configured. Save a ${meta.label} API key in AI Settings or set ${meta.envKey}.`,
  };
}

export async function getProviderKeyState(
  provider: ProviderKeyName
): Promise<ProviderKeyState> {
  const meta = PROVIDER_META[provider];
  const [resolved, doc] = await Promise.all([
    resolveProviderKey(provider),
    (async () => {
      try {
        await connectDB();
        return await ProviderKey.findOne({ provider }).lean();
      } catch {
        return null;
      }
    })(),
  ]);

  const expiration = buildKeyExpirationState(provider, doc?.expiresAt ?? null);
  const keyCreatedAt =
    doc?.keyCreatedAt || (doc?.maskedKey ? doc.createdAt : null);

  return {
    provider,
    label: meta.label,
    role: meta.role,
    envKey: meta.envKey,
    baseUrl: meta.baseUrl,
    defaultModel: meta.defaultModel,
    configured: Boolean(resolved.apiKey),
    source: resolved.source,
    maskedKey:
      doc?.maskedKey ||
      (resolved.apiKey ? maskProviderKey(resolved.apiKey) : null),
    encryptedInDatabase: resolved.encryptedInDatabase,
    encryptionConfigured: isTokenEncryptionConfigured(),
    createdAt: keyCreatedAt ? new Date(keyCreatedAt).toISOString() : null,
    createdAtLabel: formatColomboDateTime(keyCreatedAt ?? null),
    expiresAt: expiration.expiresAtIso,
    expiresAtLabel: expiration.expiresAtLabel,
    expiresAtDate: expiration.expiresAtDate,
    remainingDays: expiration.remainingDays,
    expirationLevel: expiration.expirationLevel,
    expirationTitle: expiration.expirationTitle,
    expirationMessage: expiration.expirationMessage,
    expirationNotice: expiration.expirationNotice,
    isExpirationWarning: expiration.isExpirationWarning,
    lastTestedAt: doc?.lastTestedAt
      ? new Date(doc.lastTestedAt).toISOString()
      : null,
    lastTestedAtLabel: formatColomboDateTime(doc?.lastTestedAt ?? null),
    lastTestStatus: doc?.lastTestStatus ?? null,
    lastTestMessage: doc?.lastTestMessage || "",
    lastTestModel: doc?.lastTestModel || "",
    lastTestDurationMs: doc?.lastTestDurationMs ?? null,
    updatedAt: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    storageError: resolved.storageError,
    ipAllowlistNotice: meta.ipAllowlistNotice,
    keyValidityNotice: meta.keyValidityNotice,
  };
}

export async function getProviderKeyStates(): Promise<
  Record<ProviderKeyName, ProviderKeyState>
> {
  const [tokenrouter, openrouter] = await Promise.all([
    getProviderKeyState("tokenrouter"),
    getProviderKeyState("openrouter"),
  ]);
  return { tokenrouter, openrouter };
}

/** Encrypts and stores a validated provider key. */
export async function saveProviderKeyRecord(params: {
  provider: ProviderKeyName;
  apiKey: string;
  expiresAt?: Date | null;
  createdBy?: string;
}): Promise<IProviderKey> {
  await connectDB();
  const apiKey = params.apiKey.trim();
  if (!apiKey) throw new Error("API key is required.");
  const encryptedKey = encryptTokenSecret(apiKey);

  const doc = await ProviderKey.findOneAndUpdate(
    { provider: params.provider },
    {
      $set: {
        encryptedKey,
        keyLast4: apiKey.slice(-4),
        maskedKey: maskProviderKey(apiKey),
        keyCreatedAt: new Date(),
        expiresAt: params.expiresAt ?? null,
        createdBy: params.createdBy || "",
      },
      $setOnInsert: { provider: params.provider },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );

  return doc;
}

/**
 * Stores expiry reminder metadata without touching the encrypted key. This also
 * works for environment-variable keys (metadata-only document).
 */
export async function saveProviderKeyExpiry(params: {
  provider: ProviderKeyName;
  expiresAt: Date | null;
}): Promise<{ changed: boolean }> {
  await connectDB();
  const existing = await ProviderKey.findOne({ provider: params.provider })
    .select("expiresAt")
    .lean();
  const previous = existing?.expiresAt
    ? new Date(existing.expiresAt).getTime()
    : null;
  const next = params.expiresAt ? params.expiresAt.getTime() : null;
  const changed = previous !== next;

  await ProviderKey.findOneAndUpdate(
    { provider: params.provider },
    {
      $set: { expiresAt: params.expiresAt },
      $setOnInsert: { provider: params.provider },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );

  return { changed };
}

export async function updateProviderKeyTestMetadata(params: {
  provider: ProviderKeyName;
  status: ProviderKeyTestStatus;
  message: string;
  model: string;
  durationMs: number | null;
}): Promise<void> {
  await connectDB();
  await ProviderKey.findOneAndUpdate(
    { provider: params.provider },
    {
      $set: {
        lastTestedAt: new Date(),
        lastTestStatus: params.status,
        lastTestMessage: params.message.slice(0, 500),
        lastTestModel: params.model,
        lastTestDurationMs: params.durationMs,
      },
      $setOnInsert: { provider: params.provider },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );
}
