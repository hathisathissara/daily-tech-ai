import { connectDB } from "@/lib/mongodb";
import { getColomboDateKey, getZonedDateTime } from "@/lib/colombo-time";
import { ProviderKey, type ProviderKeyName } from "@/models/ProviderKey";
import {
  ProviderKeyAlert,
  type ProviderKeyAlertThreshold,
} from "@/models/ProviderKeyAlert";
import { logActivity } from "@/lib/activity";
import { PROVIDER_META } from "./provider-meta";

export type KeyExpirationLevel =
  | "ok"
  | "upcoming"
  | "prominent"
  | "critical"
  | "expired"
  | "unset";

export interface KeyExpirationWarning {
  provider: ProviderKeyName;
  level: Exclude<KeyExpirationLevel, "ok" | "unset">;
  title: string;
  message: string;
  notice: string;
  remainingDays: number;
  expiresAtLabel: string;
}

export interface KeyExpirationState {
  expiresAt: Date | null;
  expiresAtIso: string | null;
  expiresAtLabel: string | null;
  expiresAtDate: string | null;
  remainingDays: number | null;
  expirationLevel: KeyExpirationLevel;
  expirationTitle: string;
  expirationMessage: string;
  expirationNotice: string;
  isExpirationWarning: boolean;
  warning: KeyExpirationWarning | null;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export function formatColomboDate(date: Date | null | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATE_FORMATTER.format(parsed);
}

export function formatColomboDateTime(
  date: Date | null | undefined
): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATE_TIME_FORMATTER.format(parsed);
}

export function toColomboDateInputValue(
  date: Date | null | undefined
): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return getColomboDateKey(parsed);
}

/**
 * Whole-day difference in Asia/Colombo between the expiry date and today.
 * Negative values mean the reminder date has already passed.
 */
export function computeRemainingDays(
  expiresAt: Date,
  now: Date = new Date()
): number {
  const expiryKey = getColomboDateKey(expiresAt);
  const todayKey = getColomboDateKey(now);
  const expiryUtc = Date.parse(`${expiryKey}T00:00:00Z`);
  const todayUtc = Date.parse(`${todayKey}T00:00:00Z`);
  return Math.round((expiryUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

export function resolveExpirationLevel(
  remainingDays: number
): Exclude<KeyExpirationLevel, "unset"> {
  if (remainingDays < 0) return "expired";
  if (remainingDays <= 1) return "critical";
  if (remainingDays <= 3) return "prominent";
  if (remainingDays <= 7) return "upcoming";
  return "ok";
}

function daysLabel(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

function buildWarning(
  provider: ProviderKeyName,
  expiresAt: Date,
  remainingDays: number,
  level: Exclude<KeyExpirationLevel, "ok" | "unset">
): KeyExpirationWarning {
  const meta = PROVIDER_META[provider];
  const expiresAtLabel = formatColomboDate(expiresAt) || "the configured date";

  if (level === "expired") {
    return {
      provider,
      level,
      title: `${meta.label} API key expiry date has passed`,
      message: `The ${meta.label} key reminder date (${expiresAtLabel}) has passed. Replace the API key and set a new expiry reminder.`,
      notice: meta.ipAllowlistNotice,
      remainingDays,
      expiresAtLabel,
    };
  }

  if (level === "critical") {
    return {
      provider,
      level,
      title: `${meta.label} API key expires ${daysLabel(remainingDays)}`,
      message: `Only ${Math.max(0, remainingDays)} day${
        remainingDays === 1 ? "" : "s"
      } remain before the ${meta.label} key reminder date (${expiresAtLabel}). Replace the key now to avoid interruption.`,
      notice: meta.ipAllowlistNotice,
      remainingDays,
      expiresAtLabel,
    };
  }

  if (level === "prominent") {
    return {
      provider,
      level,
      title: `${meta.label} API key expires in ${remainingDays} days`,
      message: `The ${meta.label} key reminder date is ${expiresAtLabel}. Prepare a replacement key before it expires.`,
      notice: meta.ipAllowlistNotice,
      remainingDays,
      expiresAtLabel,
    };
  }

  return {
    provider,
    level,
    title: `${meta.label} API key expires in ${remainingDays} days`,
    message: `Upcoming ${meta.label} key expiry on ${expiresAtLabel}. Plan the replacement during the next 7 days.`,
    notice: meta.ipAllowlistNotice,
    remainingDays,
    expiresAtLabel,
  };
}

export function buildKeyExpirationState(
  provider: ProviderKeyName,
  expiresAt: Date | null | undefined,
  now: Date = new Date()
): KeyExpirationState {
  const meta = PROVIDER_META[provider];

  if (!expiresAt) {
    return {
      expiresAt: null,
      expiresAtIso: null,
      expiresAtLabel: null,
      expiresAtDate: null,
      remainingDays: null,
      expirationLevel: "unset",
      expirationTitle: "No expiry reminder set",
      expirationMessage:
        "Set an expiry reminder to receive 7-day, 3-day, 1-day, and expired warnings.",
      expirationNotice: meta.keyValidityNotice,
      isExpirationWarning: false,
      warning: null,
    };
  }

  const parsed = new Date(expiresAt);
  const remainingDays = computeRemainingDays(parsed, now);
  const level = resolveExpirationLevel(remainingDays);
  const warning =
    level === "ok"
      ? null
      : buildWarning(provider, parsed, remainingDays, level);

  return {
    expiresAt: parsed,
    expiresAtIso: parsed.toISOString(),
    expiresAtLabel: formatColomboDate(parsed),
    expiresAtDate: toColomboDateInputValue(parsed),
    remainingDays,
    expirationLevel: level,
    expirationTitle: warning?.title || "Expiry reminder is healthy",
    expirationMessage:
      warning?.message ||
      `The ${meta.label} key reminder date is ${formatColomboDate(parsed)}.`,
    expirationNotice: warning?.notice || meta.keyValidityNotice,
    isExpirationWarning: Boolean(warning),
    warning,
  };
}

/** Parses a YYYY-MM-DD input into end-of-day Asia/Colombo. */
export function parseExpiryDateInput(value: string): Date {
  const dateKey = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new Error("Expiry date must use the YYYY-MM-DD format.");
  }
  const parsed = getZonedDateTime(dateKey, "23:59");
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Expiry date is invalid.");
  }
  // Extend to the last millisecond of the Colombo day.
  return new Date(parsed.getTime() + 59_999);
}

/** Computes an end-of-day expiry reminder N days from now (Asia/Colombo). */
export function expiryDateFromValidityDays(
  validityDays: number,
  now: Date = new Date()
): Date {
  if (!Number.isFinite(validityDays) || validityDays < 1) {
    throw new Error("Validity days must be a positive number.");
  }
  const target = new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);
  return parseExpiryDateInput(getColomboDateKey(target));
}

export function resolveExpiryDate(params: {
  expiresAt?: string | null;
  validityDays?: number | null;
  fallbackDays?: number;
  now?: Date;
}): Date | null {
  if (params.expiresAt !== undefined) {
    if (params.expiresAt === null || params.expiresAt.trim() === "") {
      return null;
    }
    return parseExpiryDateInput(params.expiresAt);
  }
  if (params.validityDays !== undefined && params.validityDays !== null) {
    return expiryDateFromValidityDays(params.validityDays, params.now);
  }
  if (typeof params.fallbackDays === "number") {
    return expiryDateFromValidityDays(params.fallbackDays, params.now);
  }
  return null;
}

let alertIndexPromise: Promise<unknown> | null = null;

async function ensureAlertIndex(): Promise<void> {
  if (!alertIndexPromise) {
    alertIndexPromise = ProviderKeyAlert.createIndexes().catch((error) => {
      alertIndexPromise = null;
      throw error;
    });
  }
  await alertIndexPromise;
}

export async function clearKeyExpirationAlerts(
  provider: ProviderKeyName
): Promise<void> {
  await connectDB();
  await ProviderKeyAlert.deleteMany({ provider }).catch(() => undefined);
}

const ALERT_PRIORITY: Record<ProviderKeyAlertThreshold, number> = {
  expired: 0,
  critical: 1,
  prominent: 2,
  upcoming: 3,
};

/**
 * Emits duplicate-safe expiration alerts for every stored key expiry date.
 * A unique {provider, expiresAtKey, threshold} index guarantees the same
 * threshold is only notified once per expiry cycle.
 */
export async function getKeyExpirationWarnings(): Promise<
  KeyExpirationWarning[]
> {
  await connectDB();
  await ensureAlertIndex().catch(() => undefined);
  const docs = await ProviderKey.find({ expiresAt: { $ne: null } })
    .select("provider expiresAt")
    .lean();

  const warnings: KeyExpirationWarning[] = [];

  for (const doc of docs) {
    if (!doc.expiresAt) continue;
    const state = buildKeyExpirationState(doc.provider, doc.expiresAt);
    const warning = state.warning;
    if (!warning) continue;
    warnings.push(warning);

    const expiresAtKey = getColomboDateKey(doc.expiresAt);
    try {
      await ProviderKeyAlert.create({
        provider: doc.provider,
        expiresAtKey,
        threshold: warning.level,
        expiresAt: doc.expiresAt,
        remainingDays: warning.remainingDays,
        title: warning.title,
        message: warning.message,
      });

      await logActivity({
        action: "PROVIDER_KEY_EXPIRATION_WARNING",
        description: warning.message,
        status: warning.level === "expired" ? "error" : "warning",
        metadata: {
          provider: doc.provider,
          level: warning.level,
          remainingDays: warning.remainingDays,
          expiresAt: state.expiresAtIso,
          expiresAtLabel: warning.expiresAtLabel,
        },
      });
    } catch (error) {
      const code = (error as { code?: number }).code;
      // 11000 = duplicate key: this threshold was already notified.
      if (code !== 11000) {
        console.error("Failed to record provider key expiration alert:", error);
      }
    }
  }

  return warnings.sort((a, b) => {
    const priority = ALERT_PRIORITY[a.level] - ALERT_PRIORITY[b.level];
    if (priority !== 0) return priority;
    return a.remainingDays - b.remainingDays;
  });
}
