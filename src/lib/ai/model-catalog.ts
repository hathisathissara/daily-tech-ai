export type ProviderModelInfo = {
  id: string;
  label: string;
  provider: "gemini" | "groq" | "openrouter";
  contextLength?: number | null;
  pricingPrompt?: number | null;
  pricingCompletion?: number | null;
  isFree?: boolean;
  available: boolean;
  note?: string;
};

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

export async function listGroqModels(): Promise<ProviderModelInfo[]> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return [];
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Groq models API failed (${res.status}): ${text.slice(0, 200)}`);
  const data = JSON.parse(text) as { data?: Array<{ id: string; active?: boolean; context_window?: number; owned_by?: string }> };
  return (data.data || [])
    .filter((m) => m && typeof m.id === "string")
    .map((m) => ({
      id: m.id,
      label: m.id,
      provider: "groq" as const,
      contextLength: typeof m.context_window === "number" ? m.context_window : null,
      isFree: false, // Groq API access/pricing depends on account plan; do not mark as free.
      available: m.active !== false,
      note: m.owned_by ? `owned by ${m.owned_by}` : undefined,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export async function listOpenRouterModels(): Promise<ProviderModelInfo[]> {
  const headers: Record<string, string> = {};
  if (process.env.OPENROUTER_API_KEY) headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`;
  const res = await fetch("https://openrouter.ai/api/v1/models", { headers, cache: "no-store" });
  const text = await res.text();
  if (!res.ok) throw new Error(`OpenRouter models API failed (${res.status}): ${text.slice(0, 200)}`);
  const data = JSON.parse(text) as { data?: Array<{ id: string; name?: string; context_length?: number; pricing?: { prompt?: string; completion?: string; request?: string }; top_provider?: { is_moderated?: boolean } }> };
  const models = (data.data || [])
    .filter((m) => m && typeof m.id === "string")
    .map((m) => {
      const prompt = num(m.pricing?.prompt);
      const completion = num(m.pricing?.completion);
      const isFree = (prompt === 0 && completion === 0) || m.id.endsWith(":free") || m.id === "openrouter/free";
      return {
        id: m.id,
        label: m.name || m.id,
        provider: "openrouter" as const,
        contextLength: typeof m.context_length === "number" ? m.context_length : null,
        pricingPrompt: prompt,
        pricingCompletion: completion,
        isFree,
        available: true,
        note: isFree ? "free" : "paid",
      };
    });

  // Ensure the routing option is present even if not returned by the catalog.
  if (!models.some((m) => m.id === "openrouter/free")) {
    models.unshift({
      id: "openrouter/free",
      label: "OpenRouter Free Router",
      provider: "openrouter",
      contextLength: null,
      pricingPrompt: 0,
      pricingCompletion: 0,
      isFree: true,
      available: true,
      note: "Routes to available free models (may have no providers at times)",
    });
  }
  return models.sort((a, b) => {
    if (a.id === "openrouter/free") return -1;
    if (b.id === "openrouter/free") return 1;
    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

export async function listGeminiModels(): Promise<ProviderModelInfo[]> {
  // Gemini SDK/model listing is not wired; return configured/common IDs as advisory.
  const configured = process.env.GEMINI_TEXT_MODEL || "gemini-2.0-flash";
  const ids = Array.from(new Set([configured, "gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-1.5-flash"]));
  return ids.map((id) => ({ id, label: id, provider: "gemini" as const, available: true, note: "availability depends on API key/project" }));
}
