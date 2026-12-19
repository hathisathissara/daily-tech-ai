import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, getSessionUser } from "@/lib/auth";
import { testProviderConnectionForAdmin } from "@/lib/ai/provider-service";
import { getProviderKeyState } from "@/lib/ai/provider-keys";
import { TextProviderError, redactSecrets } from "@/lib/ai/text-generation/errors";

const bodySchema = z.object({
  provider: z.enum(["tokenrouter", "openrouter"]).default("tokenrouter"),
  model: z.string().min(1).optional(),
});

function statusForError(kind: string | undefined): number {
  if (kind === "rate_limit" || kind === "quota") return 429;
  if (
    kind === "auth" ||
    kind === "key_expired" ||
    kind === "ip_not_allowed" ||
    kind === "invalid_request"
  ) {
    return 400;
  }
  if (kind === "unavailable" || kind === "network" || kind === "timeout") return 503;
  return 500;
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const user = await getSessionUser().catch(() => null);
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid test request." }, { status: 400 });
    }
    const { provider, model } = parsed.data;
    const result = await testProviderConnectionForAdmin({
      provider,
      model,
      updateMetadata: true,
      userEmail: user?.email,
    });
    const state = await getProviderKeyState(provider).catch(() => undefined);
    return NextResponse.json({
      ok: true,
      provider,
      model: result.returnedModel,
      requestedModel: result.requestedModel,
      durationMs: result.durationMs,
      message: result.message,
      test: result,
      state,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof TextProviderError) {
      const state = await getProviderKeyState(
        error.provider === "openrouter" ? "openrouter" : "tokenrouter"
      ).catch(() => undefined);
      return NextResponse.json({
        ok: false,
        provider: error.provider,
        kind: error.kind,
        status: error.status ?? null,
        retryable: error.retryable,
        error: redactSecrets(error.message),
        state,
      }, { status: statusForError(error.kind) });
    }
    return NextResponse.json({ ok: false, error: "Connection test failed." }, { status: 500 });
  }
}
