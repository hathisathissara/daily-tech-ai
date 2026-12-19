import type { TextProvider, TextGenerationRequest, TextGenerationResult } from "../text-generation/types";
import { classifyThrown, TextProviderError } from "../text-generation/errors";

const DEFAULT_BASE = "https://api.groq.com/openai/v1";

async function assertGroqModelAccessible(model: string, apiKey: string) {
  const res = await fetch(`${DEFAULT_BASE}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    throw classifyThrown("groq", Object.assign(new Error(text || `Groq models API failed (${res.status})`), { status: res.status }));
  }
  let data: unknown = null;
  try { data = JSON.parse(text); } catch { data = null; }
  const ids = new Set(((data as { data?: Array<{ id?: string; active?: boolean }> })?.data || [])
    .filter((m) => m?.active !== false && typeof m?.id === "string")
    .map((m) => m.id as string));
  if (ids.size > 0 && !ids.has(model)) {
    throw new TextProviderError({
      provider: "groq",
      message: `Groq model "${model}" is not available for this API key/account. Select an available Groq model.`,
      status: 400,
      retryable: false,
      kind: "invalid_request",
    });
  }
}

export function createGroqProvider(): TextProvider {
  return {
    id: "groq",
    label: "Groq",
    envKey: "GROQ_API_KEY",
    isConfigured() {
      return Boolean(process.env.GROQ_API_KEY);
    },
    async generateText(req: TextGenerationRequest): Promise<TextGenerationResult> {
      const apiKey = process.env.GROQ_API_KEY;
      if (!apiKey) {
        throw classifyThrown("groq", new Error("GROQ_API_KEY is not configured."));
      }
      await assertGroqModelAccessible(req.model, apiKey);
      const started = Date.now();
      const body: Record<string, unknown> = {
        model: req.model,
        messages: [
          ...(req.system ? [{ role: "system", content: req.system }] : []),
          { role: "user", content: req.prompt },
        ],
        temperature: req.temperature ?? 0.7,
      };
      if (req.jsonMode) {
        body.response_format = { type: "json_object" };
      }
      let res: Response;
      try {
        res = await fetch(`${DEFAULT_BASE}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
        });
      } catch (e) {
        throw classifyThrown("groq", e);
      }
      const textBody = await res.text();
      if (!res.ok) {
        const err = classifyThrown("groq", Object.assign(new Error(textBody || `Groq HTTP ${res.status}`), { status: res.status }));
        throw err;
      }
      let data: unknown = null;
      try { data = JSON.parse(textBody); } catch { data = null; }
      const rec = data as { choices?: Array<{ message?: { content?: string } }> } | null;
      const text = rec?.choices?.[0]?.message?.content?.trim?.() || "";
      if (!text) throw classifyThrown("groq", new Error("Groq returned an empty response."));
      return { text, provider: "groq", model: req.model, durationMs: Date.now() - started, raw: data };
    },
    async testConnection(model: string) {
      const r = await this.generateText({ prompt: "Reply with OK.", model, temperature: 0, jsonMode: false });
      return { ok: true, model, message: `Connected to Groq (${model}). Response: ${r.text.slice(0, 40)}` };
    },
  };
}
