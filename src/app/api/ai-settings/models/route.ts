import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { listGeminiModels, listGroqModels, listOpenRouterModels } from "@/lib/ai/model-catalog";

const schema = z.object({
  provider: z.enum(["gemini", "groq", "openrouter"]).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const provider = request.nextUrl.searchParams.get("provider");
    const parsed = schema.safeParse({ provider: provider ?? undefined });
    if (!parsed.success) return NextResponse.json({ error: "Invalid provider." }, { status: 400 });

    const target = parsed.data.provider;
    const [gemini, groq, openrouter] = await Promise.all([
      !target || target === "gemini" ? listGeminiModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })) : Promise.resolve(null),
      !target || target === "groq" ? listGroqModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })) : Promise.resolve(null),
      !target || target === "openrouter" ? listOpenRouterModels().catch((e) => ({ error: e instanceof Error ? e.message : String(e) })) : Promise.resolve(null),
    ]);

    return NextResponse.json({
      ok: true,
      models: {
        gemini: Array.isArray(gemini) ? gemini : [],
        groq: Array.isArray(groq) ? groq : [],
        openrouter: Array.isArray(openrouter) ? openrouter : [],
      },
      errors: {
        gemini: !Array.isArray(gemini) && gemini ? gemini.error : null,
        groq: !Array.isArray(groq) && groq ? groq.error : null,
        openrouter: !Array.isArray(openrouter) && openrouter ? openrouter.error : null,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to load models." }, { status: 500 });
  }
}
