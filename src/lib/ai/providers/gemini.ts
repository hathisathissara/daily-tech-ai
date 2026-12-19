import { GoogleGenAI } from "@google/genai";
import type { TextProvider, TextGenerationRequest, TextGenerationResult } from "../text-generation/types";
import { classifyThrown } from "../text-generation/errors";

export function createGeminiTextProvider(): TextProvider {
  return {
    id: "gemini",
    label: "Gemini",
    envKey: "GEMINI_API_KEY",
    isConfigured() {
      return Boolean(process.env.GEMINI_API_KEY);
    },
    async generateText(req: TextGenerationRequest): Promise<TextGenerationResult> {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw classifyThrown("gemini", new Error("GEMINI_API_KEY is not configured."));
      const started = Date.now();
      try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
          model: req.model,
          contents: req.prompt,
          config: {
            ...(req.system ? { systemInstruction: req.system } : {}),
            temperature: req.temperature ?? 0.7,
            ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        });
        const text = (response.text ?? "").trim();
        if (!text) throw classifyThrown("gemini", new Error("Gemini returned an empty response."));
        return { text, provider: "gemini", model: req.model, durationMs: Date.now() - started, raw: response };
      } catch (e) {
        throw classifyThrown("gemini", e);
      }
    },
    async testConnection(model: string) {
      const r = await this.generateText({ prompt: "Reply with OK.", model, temperature: 0 });
      return { ok: true, model, message: `Connected to Gemini (${model}). Response: ${r.text.slice(0, 40)}` };
    },
  };
}

/** Gemini-only: generate with Google Search grounding. Keeps existing web research feature. */
export async function generateGeminiGroundedText(params: {
  model: string;
  prompt: string;
}): Promise<{ text: string; sourceUrls: string[]; durationMs: number; raw: unknown }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw classifyThrown("gemini", new Error("GEMINI_API_KEY is not configured."));
  const started = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: params.model,
      contents: params.prompt,
      config: { tools: [{ googleSearch: {} }] },
    });
    const text = (response.text ?? "").trim();
    const chunks = (response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) as Array<{ web?: { uri?: string } }>;
    const sourceUrls = Array.from(new Set(
      chunks.map((c) => c?.web?.uri).filter((u): u is string => typeof u === "string" && u.startsWith("http"))
    )).slice(0, 5);
    return { text, sourceUrls, durationMs: Date.now() - started, raw: response };
  } catch (e) {
    throw classifyThrown("gemini", e);
  }
}
