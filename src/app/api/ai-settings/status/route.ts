import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAISettings, getTextGenerationConfig } from "@/lib/ai-content";
import { getProviderKeyState } from "@/lib/ai/provider-keys";

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getAISettings();
    const config = getTextGenerationConfig(settings);
    const [tokenrouter, openrouter] = await Promise.all([
      getProviderKeyState("tokenrouter").catch(() => null),
      getProviderKeyState("openrouter").catch(() => null),
    ]);
    return NextResponse.json({
      provider: "tokenrouter",
      model: config.primaryModel,
      configured: Boolean(tokenrouter?.configured),
      primaryProvider: "tokenrouter",
      primaryModel: config.primaryModel,
      primaryConfigured: Boolean(tokenrouter?.configured),
      fallbackProvider: "openrouter",
      fallbackModel: config.fallbackModel,
      fallbackConfigured: Boolean(openrouter?.configured),
      allowPaidModels: config.allowPaidModels,
      providers: {
        tokenrouter: tokenrouter
          ? {
              configured: tokenrouter.configured,
              maskedKey: tokenrouter.maskedKey,
              source: tokenrouter.source,
              expiresAtLabel: tokenrouter.expiresAtLabel,
              remainingDays: tokenrouter.remainingDays,
            }
          : null,
        openrouter: openrouter
          ? {
              configured: openrouter.configured,
              maskedKey: openrouter.maskedKey,
              source: openrouter.source,
              expiresAtLabel: openrouter.expiresAtLabel,
              remainingDays: openrouter.remainingDays,
            }
          : null,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to fetch AI status." }, { status: 500 });
  }
}
