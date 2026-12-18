import { createHash } from "node:crypto";
import { connectDB } from "./mongodb";
import { getColomboDateKey } from "./colombo-time";
import { logActivity } from "./activity";
import {
    GeminiQuotaState,
    type GeminiQuotaOperation,
} from "@/models/GeminiQuotaState";

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 15000;

export class GeminiQuotaError extends Error {
    readonly status: number;
    readonly operation: GeminiQuotaOperation;
    readonly retryAfterMs: number | null;
    readonly dailyQuotaExhausted: boolean;

    constructor(
        message: string,
        options: {
            status: number;
            operation: GeminiQuotaOperation;
            retryAfterMs: number | null;
            dailyQuotaExhausted: boolean;
        }
    ) {
        super(message);
        this.name = "GeminiQuotaError";
        this.status = options.status;
        this.operation = options.operation;
        this.retryAfterMs = options.retryAfterMs;
        this.dailyQuotaExhausted = options.dailyQuotaExhausted;
    }
}

export interface GeminiQuotaStatus {
    status: "ok" | "limited" | "exceeded";
    dateKey: string;
    dailyQuotaExhausted: boolean;
    lastStatusCode?: number;
    lastQuotaErrorAt?: string;
    retryAfterAt?: string;
    operation?: GeminiQuotaOperation | null;
    message?: string;
}

type ErrorRecord = Record<string, unknown>;

function asRecord(value: unknown): ErrorRecord {
    if (value && typeof value === "object") {
        return value as ErrorRecord;
    }
    return {};
}

function readStatusCode(error: unknown): number {
    const record = asRecord(error);
    const candidates = [
        record.status,
        record.statusCode,
        asRecord(record.error).status,
        asRecord(record.error).statusCode,
        asRecord(record.cause).status,
    ];
    for (const candidate of candidates) {
        const value = Number(candidate);
        if (Number.isFinite(value) && value > 0) return value;
    }
    return 0;
}

function errorText(error: unknown): string {
    const record = asRecord(error);
    const parts = [
        record.message,
        record.body,
        typeof record.error === "string" ? record.error : asRecord(record.error).message,
        asRecord(record.cause).message,
    ];
    return parts
        .filter((part): part is string => typeof part === "string")
        .join(" ");
}

/** Removes secrets and limits length before anything is logged or sent to the UI. */
function sanitizeMessage(message: string): string {
    let clean = message.replace(/\s+/g, " ").trim();
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) clean = clean.split(apiKey).join("[REDACTED]");
    clean = clean
        .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED]")
        .replace(/[?&](key|api_key|apikey)=[^\s&]+/gi, "$1=[REDACTED]");
    return clean.slice(0, 300);
}

export function isGeminiQuotaError(error: unknown): boolean {
    const status = readStatusCode(error);
    const text = errorText(error);
    return (
        status === 429 ||
        /RESOURCE_EXHAUSTED/i.test(text) ||
        /quota\s+(?:has\s+been\s+)?exceeded/i.test(text) ||
        /rate\s+limit\s+exceeded/i.test(text)
    );
}

function readHeader(error: unknown, name: string): string | null {
    const headers = asRecord(error).headers;
    if (!headers) return null;
    if (typeof (headers as Headers).get === "function") {
        return (headers as Headers).get(name);
    }
    const record = asRecord(headers);
    const match = Object.entries(record).find(
        ([key]) => key.toLowerCase() === name.toLowerCase()
    );
    return typeof match?.[1] === "string" ? match[1] : null;
}

function parseDurationToMs(value: string): number | null {
    const match = value
        .trim()
        .match(/^(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|secs|seconds?|m|min|mins|minutes?)$/i);
    if (!match) return null;
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (unit.startsWith("ms")) return Math.round(amount);
    if (unit.startsWith("m")) return Math.round(amount * 60 * 1000);
    return Math.round(amount * 1000);
}

/** Reads Retry-After from headers first, then from the error message/body. */
export function getRetryAfterMs(error: unknown): number | null {
    const header = readHeader(error, "retry-after");
    if (header) {
        const seconds = Number(header);
        if (Number.isFinite(seconds)) {
            return Math.max(0, Math.round(seconds * 1000));
        }
        const dateMs = Date.parse(header);
        if (Number.isFinite(dateMs)) {
            return Math.max(0, dateMs - Date.now());
        }
    }

    const text = errorText(error);
    const patterns = [
        /retry\s*(?:in|after)\s*:?\s*(\d+(?:\.\d+)?\s*(?:ms|milliseconds?|s|sec|secs|seconds?|m|min|mins|minutes?))/i,
        /(\d+(?:\.\d+)?\s*(?:ms|milliseconds?|s|sec|secs|seconds?|m|min|mins|minutes?))\s*(?:until|before)\s*retry/i,
    ];
    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) {
            const parsed = parseDurationToMs(match[1]);
            if (parsed !== null) return parsed;
        }
    }
    return null;
}

/**
 * Daily quota exhaustion must not be retried in a loop. A short Retry-After
 * indicates a transient per-minute limit, which can be retried safely.
 */
function isDailyQuotaExhausted(error: unknown, retryAfterMs: number | null): boolean {
    const text = errorText(error);
    if (
        /per\s+day|daily\s+(?:quota|limit)|quota\s+.*\bday\b|rate\s+limit\s+.*\bday\b/i.test(
            text
        )
    ) {
        return true;
    }
    // A 429 without a usable Retry-After is treated as daily exhaustion so we
    // never hammer the API with blind retries.
    if (retryAfterMs === null) return true;
    return retryAfterMs > 60_000;
}

function getGeminiKeyFingerprint(): string {
    const key = process.env.GEMINI_API_KEY || "";
    if (!key) return "";
    return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function getSingletonQuery() {
    return { service: "gemini" as const };
}

async function markQuotaExceeded(params: {
    error: unknown;
    operation: GeminiQuotaOperation;
    dailyQuotaExhausted: boolean;
    retryAfterMs: number | null;
}): Promise<void> {
    try {
        await connectDB();
        const retryAfterAt = params.retryAfterMs
            ? new Date(Date.now() + params.retryAfterMs)
            : null;

        await GeminiQuotaState.findOneAndUpdate(
            getSingletonQuery(),
            {
                $set: {
                    apiKeyHash: getGeminiKeyFingerprint(),
                    status: "exceeded",
                    dateKey: getColomboDateKey(),
                    dailyQuotaExhausted: params.dailyQuotaExhausted,
                    lastStatusCode: readStatusCode(params.error) || 429,
                    lastErrorMessage: sanitizeMessage(errorText(params.error)),
                    lastQuotaErrorAt: new Date(),
                    retryAfterAt,
                    operation: params.operation,
                },
            },
            { upsert: true, new: true }
        );

        await logActivity({
            action: "GEMINI_QUOTA_EXCEEDED",
            description: `Gemini ${params.operation} request hit a quota limit${
                params.dailyQuotaExhausted ? " (daily quota exhausted)" : ""
            }.`,
            status: "error",
            metadata: {
                operation: params.operation,
                statusCode: readStatusCode(params.error) || 429,
                dailyQuotaExhausted: params.dailyQuotaExhausted,
                retryAfterMs: params.retryAfterMs,
                detail: sanitizeMessage(errorText(params.error)),
            },
        });
    } catch {
        // Quota bookkeeping must never break the content pipeline.
    }
}

async function clearQuotaState(): Promise<void> {
    try {
        await connectDB();
        await GeminiQuotaState.findOneAndUpdate(
            getSingletonQuery(),
            {
                $set: {
                    apiKeyHash: getGeminiKeyFingerprint(),
                    status: "ok",
                    dailyQuotaExhausted: false,
                    lastErrorMessage: "",
                    lastQuotaErrorAt: null,
                    retryAfterAt: null,
                    operation: null,
                },
            },
            { upsert: true, new: true }
        );
    } catch {
        // Ignore bookkeeping failures.
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns whether the daily Gemini quota is currently known to be exhausted.
 * Used to skip API calls entirely instead of retrying a doomed request.
 */
export async function isGeminiQuotaBlocked(): Promise<{
    blocked: boolean;
    retryAfterMs: number;
}> {
    try {
        await connectDB();
        const state = await GeminiQuotaState.findOne(getSingletonQuery()).lean();
        if (!state || state.status !== "exceeded") {
            return { blocked: false, retryAfterMs: 0 };
        }

        const currentHash = getGeminiKeyFingerprint();
        if (!state.apiKeyHash || (currentHash && state.apiKeyHash !== currentHash)) {
            await clearQuotaState();
            return { blocked: false, retryAfterMs: 0 };
        }

        const isToday = state.dateKey === getColomboDateKey();
        const retryAfterMs = state.retryAfterAt
            ? Math.max(0, state.retryAfterAt.getTime() - Date.now())
            : 0;

        if (state.dailyQuotaExhausted && isToday) {
            return { blocked: true, retryAfterMs };
        }
        if (retryAfterMs > 0) {
            return { blocked: true, retryAfterMs };
        }
        return { blocked: false, retryAfterMs: 0 };
    } catch {
        return { blocked: false, retryAfterMs: 0 };
    }
}

export async function getGeminiQuotaStatus(): Promise<GeminiQuotaStatus> {
    try {
        await connectDB();
        const state = await GeminiQuotaState.findOne(getSingletonQuery()).lean();
        if (!state) {
            return {
                status: "ok",
                dateKey: getColomboDateKey(),
                dailyQuotaExhausted: false,
            };
        }
        const currentHash = getGeminiKeyFingerprint();
        const keyChanged =
            state.status === "exceeded" &&
            (!state.apiKeyHash || (currentHash && state.apiKeyHash !== currentHash));
        if (keyChanged) {
            await clearQuotaState();
            return {
                status: "ok",
                dateKey: getColomboDateKey(),
                dailyQuotaExhausted: false,
            };
        }
        const stale =
            state.dateKey !== getColomboDateKey() &&
            state.status === "exceeded" &&
            !state.retryAfterAt;
        return {
            status: stale ? "ok" : state.status,
            dateKey: state.dateKey,
            dailyQuotaExhausted: stale ? false : state.dailyQuotaExhausted,
            lastStatusCode: state.lastStatusCode ?? undefined,
            lastQuotaErrorAt: state.lastQuotaErrorAt?.toISOString(),
            retryAfterAt: state.retryAfterAt?.toISOString(),
            operation: state.operation,
            message: state.lastErrorMessage
                ? sanitizeMessage(state.lastErrorMessage)
                : undefined,
        };
    } catch {
        return {
            status: "ok",
            dateKey: getColomboDateKey(),
            dailyQuotaExhausted: false,
        };
    }
}

export interface GeminiRetryOptions {
    maxRetries?: number;
    baseDelayMs?: number;
}

/**
 * Runs a Gemini request with bounded, respectful retries for HTTP 429 errors.
 * Retry-After is honoured when present; otherwise exponential backoff is used.
 * Once the daily quota is exhausted, no further requests are attempted.
 */
export async function generateWithGeminiRetry<T>(
    operation: GeminiQuotaOperation,
    request: () => Promise<T>,
    options?: GeminiRetryOptions
): Promise<T> {
    const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;
    const baseDelayMs = options?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;

    const gate = await isGeminiQuotaBlocked();
    if (gate.blocked) {
        throw new GeminiQuotaError(
            "Gemini daily quota is exhausted. Generation was skipped without additional API calls.",
            {
                status: 429,
                operation,
                retryAfterMs: gate.retryAfterMs,
                dailyQuotaExhausted: true,
            }
        );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
            const result = await request();
            await clearQuotaState();
            return result;
        } catch (error) {
            lastError = error;
            if (!isGeminiQuotaError(error)) throw error;

            const retryAfterMs = getRetryAfterMs(error);
            const dailyQuotaExhausted = isDailyQuotaExhausted(error, retryAfterMs);
            await markQuotaExceeded({
                error,
                operation,
                dailyQuotaExhausted,
                retryAfterMs,
            });

            if (dailyQuotaExhausted || attempt === maxRetries) {
                throw new GeminiQuotaError(
                    dailyQuotaExhausted
                        ? "Gemini daily quota is exhausted. No further retries were attempted."
                        : "Gemini rate limit persists after bounded retries.",
                    {
                        status: readStatusCode(error) || 429,
                        operation,
                        retryAfterMs,
                        dailyQuotaExhausted,
                    }
                );
            }

            const exponential = Math.min(
                baseDelayMs * 2 ** attempt,
                MAX_DELAY_MS
            );
            const jitter = Math.floor(Math.random() * Math.min(500, exponential));
            const delay = retryAfterMs
                ? Math.min(Math.max(retryAfterMs, 0), MAX_DELAY_MS)
                : exponential + jitter;
            await sleep(delay);
        }
    }

    throw new GeminiQuotaError("Gemini request failed after retries.", {
        status: 429,
        operation,
        retryAfterMs: null,
        dailyQuotaExhausted: true,
    });
}

export { sanitizeMessage as sanitizeGeminiErrorText };
