export type TextProviderErrorKind =
  | "auth"
  | "key_expired"
  | "ip_not_allowed"
  | "invalid_request"
  | "rate_limit"
  | "quota"
  | "unavailable"
  | "network"
  | "timeout"
  | "empty_response"
  | "invalid_response"
  | "unknown";

export class TextProviderError extends Error {
  readonly provider: string;
  readonly status?: number;
  readonly code?: string;
  readonly retryable: boolean;
  readonly kind: TextProviderErrorKind;
  readonly primaryFailureKind?: string;
  readonly primaryFailureReason?: string;
  readonly fallbackFailureReason?: string;

  constructor(params: {
    provider: string;
    message: string;
    status?: number;
    code?: string;
    retryable: boolean;
    kind: TextProviderErrorKind;
    cause?: unknown;
    primaryFailureKind?: string;
    primaryFailureReason?: string;
    fallbackFailureReason?: string;
  }) {
    super(params.message);
    this.name = "TextProviderError";
    this.provider = params.provider;
    this.status = params.status;
    this.code = params.code;
    this.retryable = params.retryable;
    this.kind = params.kind;
    this.primaryFailureKind = params.primaryFailureKind;
    this.primaryFailureReason = params.primaryFailureReason;
    this.fallbackFailureReason = params.fallbackFailureReason;
    if (params.cause) (this as Error & { cause?: unknown }).cause = params.cause;
  }
}

export function redactSecrets(
  message: string,
  extraSecrets: Array<string | null | undefined> = []
): string {
  let clean = (message || "").replace(/\s+/g, " ").trim();
  const secrets = [
    process.env.TOKENROUTER_API_KEY,
    process.env.OPENROUTER_API_KEY,
    process.env.TOKEN_ENCRYPTION_KEY,
    ...extraSecrets,
  ];
  for (const secret of secrets) {
    const value = typeof secret === "string" ? secret.trim() : "";
    if (value && value.length >= 4) {
      clean = clean.split(value).join("[REDACTED]");
    }
  }
  clean = clean
    .replace(/[?&](key|api_key|apikey|token)=([^\s&]+)/gi, "$1=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(sk-or-v1-|sk-)[A-Za-z0-9._\-]{6,}/g, "$1[REDACTED]");
  return clean.slice(0, 700);
}

export function classifyHttpError(
  provider: string,
  status: number,
  bodyText: string,
  extraSecrets: Array<string | null | undefined> = []
): TextProviderError {
  let extracted = bodyText || `HTTP ${status}`;
  let code = "";
  let type = "";
  try {
    const parsed = JSON.parse(bodyText) as {
      error?:
        | {
            message?: string;
            code?: string | number;
            type?: string;
            metadata?: { raw?: string };
          }
        | string;
      message?: string;
      code?: string | number;
      type?: string;
    };
    if (typeof parsed?.error === "string") {
      extracted = parsed.error;
    } else if (parsed?.error?.message) {
      extracted = parsed.error.message;
      if (parsed.error.code !== undefined) code = String(parsed.error.code);
      if (parsed.error.type) type = parsed.error.type;
    } else if (parsed?.message) {
      extracted = parsed.message;
      if (parsed?.code !== undefined) code = String(parsed.code);
      if (parsed?.type) type = parsed.type;
    }
  } catch {
    // Keep raw text when response is not JSON
  }

  const msg = redactSecrets(extracted, extraSecrets);
  const haystack = `${msg} ${code} ${type}`.toLowerCase();

  const isIpNotAllowed =
    /ip_not_allowed|ip not allowed|ip.*allowlist|allowlist.*ip|ip.*not.*allowed|forbidden ip|ip address.*not.*(allowed|whitelist)|not.*whitelist/.test(
      haystack
    ) ||
    (status === 403 && /\bip\b/.test(haystack));

  const isKeyExpired =
    /key[_ -]?expired|api[_ -]?key.*expir|expired.*api[_ -]?key|token.*expired|expired.*token|expiration.*key/.test(
      haystack
    );

  const isAuth =
    status === 401 ||
    status === 403 ||
    /invalid api key|unauthorized|forbidden|authentication|invalid_api_key|invalid token|invalid_auth|no auth credentials/.test(
      haystack
    );

  const isQuota =
    status === 402 ||
    /insufficient[_ -]?quota|quota.*(exceed|exhaust)|insufficient.*(balance|credit|fund)|credit.*(exhaust|insufficient)|balance.*insufficient|payment required|billing.*(limit|exceed)|out of credits/.test(
      haystack
    );

  const isRate =
    !isQuota &&
    (status === 429 || /rate[_ -]?limit|too many requests/.test(haystack));

  const isInvalid =
    status === 400 ||
    status === 404 ||
    status === 422 ||
    /invalid request|model.*not found|unknown model|unavailable model|malformed|invalid[_ -]?model|model_not_found|does not exist|no endpoints found|invalid[_ -]?request/.test(
      haystack
    );

  const isUnavailable =
    status === 408 ||
    status === 409 ||
    status >= 500 ||
    /overloaded|temporar|unavailable|capacity|service.*unavailable|upstream|provider.*error/.test(
      haystack
    );

  let kind: TextProviderErrorKind = "unknown";
  if (isIpNotAllowed) kind = "ip_not_allowed";
  else if (isKeyExpired) kind = "key_expired";
  else if (isAuth) kind = "auth";
  else if (isQuota) kind = "quota";
  else if (isRate) kind = "rate_limit";
  else if (isInvalid) kind = "invalid_request";
  else if (isUnavailable) kind = "unavailable";

  const retryable = kind === "unavailable";

  return new TextProviderError({
    provider,
    message: msg,
    status,
    code: code || undefined,
    retryable,
    kind,
  });
}

export function classifyThrown(
  provider: string,
  error: unknown,
  extraSecrets: Array<string | null | undefined> = []
): TextProviderError {
  if (error instanceof TextProviderError) return error;
  const err = error as {
    status?: number;
    code?: string;
    message?: string;
    name?: string;
    cause?: unknown;
  };
  const message = redactSecrets(err?.message || String(error), extraSecrets);
  const lower = message.toLowerCase();
  if (err?.name === "AbortError" || err?.name === "TimeoutError" || /timeout|timed out/.test(lower)) {
    return new TextProviderError({
      provider,
      message: message || "Provider request timed out.",
      code: err?.code,
      retryable: true,
      kind: "timeout",
      cause: error,
    });
  }
  if (/network|fetch failed|econnreset|enotfound|eai_again|socket|connect/.test(lower)) {
    return new TextProviderError({
      provider,
      message,
      code: err?.code,
      retryable: true,
      kind: "network",
      cause: error,
    });
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status) return classifyHttpError(provider, status, message, extraSecrets);
  return new TextProviderError({
    provider,
    message,
    code: err?.code,
    retryable: false,
    kind: "unknown",
    cause: error,
  });
}

const FALLBACK_ELIGIBLE_KINDS: ReadonlySet<TextProviderErrorKind> = new Set([
  "auth",
  "key_expired",
  "ip_not_allowed",
  "invalid_request",
  "rate_limit",
  "quota",
  "unavailable",
  "network",
  "timeout",
  "empty_response",
  "invalid_response",
  "unknown",
]);

/**
 * OpenRouter fallback is eligible for every classified provider failure:
 * expiry/auth, IP allowlist, rate limits, quota/balance, 5xx, and
 * empty/unusable/invalid generations. Permanent errors are not retried on the
 * primary provider, but the fallback is still attempted once.
 */
export function shouldActivateFallback(error: TextProviderError): boolean {
  return FALLBACK_ELIGIBLE_KINDS.has(error.kind);
}

export function isConfigError(error: unknown): boolean {
  return (
    error instanceof TextProviderError &&
    (error.kind === "auth" ||
      error.kind === "key_expired" ||
      error.kind === "ip_not_allowed" ||
      error.kind === "invalid_request")
  );
}

