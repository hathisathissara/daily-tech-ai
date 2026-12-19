import type { TextProvider, TextGenerationRequest, TextGenerationResult } from "../text-generation/types";
import { classifyThrown } from "../text-generation/errors";

const DEFAULT_BASE = "https://openrouter.ai/api/v1";

export function createOpenRouterProvider(): TextProvider {
  return {
    id: "openrouter",
    label: "OpenRouter",
    envKey: "OPENROUTER_API_KEY",
    isConfigured() {
      return Boolean(process.env.OPENROUTER_API_KEY);
    },
    async generateText(req: TextGenerationRequest): Promise<TextGenerationResult> {
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) {
        throw classifyThrown("openrouter", new Error("OPENROUTER_API_KEY is not configured."));
      }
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
            "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
            "X-Title": "Daily Tech AI",
          },
          body: JSON.stringify(body),
        });
      } catch (e) {
        throw classifyThrown("openrouter", e);
      }
      const textBody = await res.text();
      if (!res.ok) {
        throw classifyThrown("openrouter", Object.assign(new Error(textBody || `OpenRouter HTTP ${res.status}`), { status: res.status }));
      }
      let data: unknown = null;
      try { data = JSON.parse(textBody); } catch { data = null; }
      const rec = data as { choices?: Array<{ message?: { content?: unknown } }> } | null;
      const content = rec?.choices?.[0]?.message?.content;
      const text = typeof content === "string"
        ? content.trim()
        : Array.isArray(content)
          ? content.map((c) => (typeof c === "object" && c && "text" in c ? String((c as { text?: unknown }).text || "") : "")).join("").trim()
          : "";
      if (!text) throw classifyThrown("openrouter", new Error("OpenRouter returned an empty response."));
      return { text, provider: "openrouter", model: req.model, durationMs: Date.now() - started, raw: data };
    },
    async testConnection(model: string) {
      const r = await this.generateText({ prompt: "Reply with OK.", model, temperature: 0, jsonMode: false });
      return { ok: true, model, message: `Connected to OpenRouter (${model}). Response: ${r.text.slice(0, 40)}` };
    },
  };
}
