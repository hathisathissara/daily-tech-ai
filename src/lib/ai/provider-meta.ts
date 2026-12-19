import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
  type TextProviderId,
} from "./text-generation/types";

export interface ProviderMeta {
  id: TextProviderId;
  label: string;
  role: "Primary" | "Fallback";
  envKey: string;
  baseUrl: string;
  defaultModel: string;
  ipAllowlistNotice: string;
  keyValidityNotice: string;
}

/**
 * Static, non-secret provider metadata. This is safe to expose to the admin UI
 * and to use across the server-side provider stack.
 */
export const PROVIDER_META: Record<TextProviderId, ProviderMeta> = {
  tokenrouter: {
    id: "tokenrouter",
    label: "TokenRouter",
    role: "Primary",
    envKey: "TOKENROUTER_API_KEY",
    baseUrl: "https://api.tokenrouter.com/v1",
    defaultModel: TOKENROUTER_DEFAULT_MODEL,
    ipAllowlistNotice:
      "TokenRouter IP Allowlist is managed in the TokenRouter Console. Updating or rotating the API key does not renew IP Allowlist validity. If your server IP changes, update the allowlist in the TokenRouter Console.",
    keyValidityNotice:
      "The local expiry date is a reminder only; it does not extend or change actual TokenRouter key validity.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    role: "Fallback",
    envKey: "OPENROUTER_API_KEY",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: OPENROUTER_DEFAULT_MODEL,
    ipAllowlistNotice:
      "OpenRouter is used as a fallback only. Check OpenRouter account/key restrictions in the OpenRouter dashboard if requests are rejected.",
    keyValidityNotice:
      "The local expiry date is a reminder only; it does not extend or change actual OpenRouter key validity.",
  },
};

export const PROVIDER_IDS: TextProviderId[] = ["tokenrouter", "openrouter"];

export const PRIMARY_PROVIDER_ID = "tokenrouter" as const;
export const FALLBACK_PROVIDER_ID = "openrouter" as const;

export function providerLabel(provider: TextProviderId | null | undefined): string {
  if (!provider) return "Not configured";
  return PROVIDER_META[provider].label;
}
