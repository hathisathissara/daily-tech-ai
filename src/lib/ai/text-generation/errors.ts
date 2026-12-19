export class TextProviderError extends Error {
  readonly provider: string;
  readonly status?: number;
  readonly code?: string;
  readonly retryable: boolean;
  readonly kind:
    | "auth"
    | "invalid_request"
    | "rate_limit"
    | "quota"
    | "unavailable"
    | "network"
    | "timeout"
    | "unknown";

  constructor(params: {
    provider: string;
    message: string;
    status?: number;
    code?: string;
    retryable: boolean;
    kind: TextProviderError["kind"];
    cause?: unknown;
  }) {
    super(params.message);
    this.name = "TextProviderError";
    this.provider = params.provider;
    this.status = params.status;
    this.code = params.code;
    this.retryable = params.retryable;
    this.kind = params.kind;
    if (params.cause) (this as Error & { cause?: unknown }).cause = params.cause;
  }
}

export function redactSecrets(message: string): string {
  let clean = (message || "").replace(/\s+/g, " ").trim();
  for (const key of ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"]) {
    const val = process.env[key];
    if (val) clean = clean.split(val).join("[REDACTED]");
  }
  clean = clean
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED]")
    .replace(/gsk_[A-Za-z0-9_-]{10,}/g, "[REDACTED]")
    .replace(/sk-or-v1-[A-Za-z0-9_-]{10,}/g, "[REDACTED]")
    .replace(/[?&](key|api_key|apikey)=([^\s&]+)/gi, "$1=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]");
  return clean.slice(0, 500);
}

export function classifyHttpError(provider: string, status: number, bodyText: string): TextProviderError {
  const msg = redactSecrets(bodyText || `HTTP ${status}`);
  const lower = msg.toLowerCase();
  const isAuth = status === 401 || status === 403 || /invalid api key|unauthorized|forbidden|authentication/.test(lower);
  const isInvalid = status === 400 || status === 404 || status === 422 || /invalid request|model.*not found|unknown model|malformed/.test(lower);
  const isRate = status === 429 || /rate limit|too many requests/.test(lower);
  const isQuota = /quota|insufficient_quota|resource_exhausted|credit/.test(lower) && (status === 402 || status === 429 || /exceed|exhaust/.test(lower));
  const isUnavailable = status === 408 || status === 409 || status >= 500 || /overloaded|temporar|unavailable|capacity|service/.test(lower);

  let kind: TextProviderError["kind"] = "unknown";
  if (isAuth) kind = "auth";
  else if (isQuota) kind = "quota";
  else if (isRate) kind = "rate_limit";
  else if (isInvalid) kind = "invalid_request";
  else if (isUnavailable) kind = "unavailable";

  // Never fallback on bad config/auth/malformed request.
  const retryable = kind === "rate_limit" || kind === "quota" || kind === "unavailable";
  return new TextProviderError({ provider, message: msg, status, retryable, kind });
}

export function classifyThrown(provider: string, error: unknown): TextProviderError {
  if (error instanceof TextProviderError) return error;
  const err = error as { status?: number; code?: string; message?: string; name?: string; cause?: unknown };
  const message = redactSecrets(err?.message || String(error));
  const lower = message.toLowerCase();
  if (err?.name === "AbortError" || /timeout|timed out/.test(lower)) {
    return new TextProviderError({ provider, message, code: err?.code, retryable: true, kind: "timeout", cause: error });
  }
  if (/network|fetch failed|econnreset|enotfound|eai_again|socket/.test(lower)) {
    return new TextProviderError({ provider, message, code: err?.code, retryable: true, kind: "network", cause: error });
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status) return classifyHttpError(provider, status, message);
  return new TextProviderError({ provider, message, code: err?.code, retryable: false, kind: "unknown", cause: error });
}

export function shouldFallback(error: unknown): boolean {
  if (!(error instanceof TextProviderError)) return false;
  return error.retryable && ["rate_limit", "quota", "unavailable", "network", "timeout"].includes(error.kind);
}

export function isConfigError(error: unknown): boolean {
  return error instanceof TextProviderError && (error.kind === "auth" || error.kind === "invalid_request");
}
