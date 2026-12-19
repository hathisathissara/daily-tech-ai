import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { testTextProviderConnection, getAISettings } from "@/lib/gemini";
import { getTextProvider } from "@/lib/ai/text-generation";
import { TextProviderError } from "@/lib/ai/text-generation/errors";

const bodySchema = z.object({
  provider: z.enum(["gemini", "groq", "openrouter"]).default("gemini"),
  model: z.string().min(1).optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid test request." }, { status: 400 });
    }

    const settings = await getAISettings();
    const provider = parsed.data.provider;
    const model =
      parsed.data.model ||
      (provider === settings.primaryTextProvider
        ? settings.primaryTextModel || settings.textModel
        : provider === settings.fallbackTextProvider
          ? settings.fallbackTextModel
          : provider === "gemini"
            ? (process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite")
            : provider === "groq"
              ? "openai/gpt-oss-120b"
              : "openrouter/free");

    const p = getTextProvider(provider);
    if (!p.isConfigured()) {
      return NextResponse.json(
        { ok: false, provider, model, error: `${p.envKey} is not configured.` },
        { status: 400 }
      );
    }

    const result = await testTextProviderConnection(provider, model);
    return NextResponse.json({ ok: true, provider, model: result.model, message: result.message });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const err = error instanceof TextProviderError ? error : null;
    const message = err?.message || (error instanceof Error ? error.message : "Provider connection test failed.");

    const status = err?.kind === "rate_limit" || err?.kind === "quota" ? 429 : err?.kind === "auth" ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
