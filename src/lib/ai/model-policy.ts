import type { TextProviderId } from "./text-generation/types";
import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
} from "./text-generation/types";
import { PROVIDER_META } from "./provider-meta";

/**
 * Free-model policy: unless an administrator explicitly enables paid models,
 * only explicitly free model IDs are allowed. This prevents silently selecting
 * or billing a paid model.
 */
export function isFreeModelId(
  provider: TextProviderId,
  model: string
): boolean {
  const id = (model || "").trim().toLowerCase();
  if (!id) return false;

  if (provider === "tokenrouter") {
    if (id === TOKENROUTER_DEFAULT_MODEL.toLowerCase()) return true;
    return (
      id.endsWith("-free") ||
      id.endsWith(":free") ||
      id.endsWith("/free") ||
      /(?:^|[-/:_])free(?:$|[-/:_.])/.test(id)
    );
  }

  if (id === OPENROUTER_DEFAULT_MODEL.toLowerCase()) return true;
  if (id === "openrouter/free") return true;
  return (
    id.endsWith(":free") ||
    id.endsWith("/free") ||
    /(?:^|[-/:_])free(?:$|[-/:_.])/.test(id)
  );
}

export function modelPolicyError(
  provider: TextProviderId,
  model: string,
  allowPaidModels: boolean
): string | null {
  const id = (model || "").trim();
  const label = PROVIDER_META[provider].label;
  if (!id) return `${label} model ID is required.`;
  if (allowPaidModels) return null;
  if (isFreeModelId(provider, id)) return null;
  return `Model "${id}" is not an explicitly free ${label} model. The free-model policy blocks paid models unless an administrator explicitly enables "Allow paid text models" in AI Settings.`;
}
