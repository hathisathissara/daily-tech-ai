import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, getSessionUser } from "@/lib/auth";
import {
  saveProviderExpiryMetadata,
  testProviderConnectionForAdmin,
  validateAndSaveProviderKey,
} from "@/lib/ai/provider-service";
import { getProviderKeyState } from "@/lib/ai/provider-keys";
import { TextProviderError, redactSecrets } from "@/lib/ai/text-generation/errors";

const bodySchema = z.object({
  action: z.enum(["test", "update", "expiry"]),
  provider: z.enum(["tokenrouter", "openrouter"]),
  apiKey: z.string().optional(),
  model: z.string().optional(),
  expiresAt: z.string().nullable().optional(),
  validityDays: z.number().int().min(1).max(3650).nullable().optional(),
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

function isEncryptionConfigError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes("TOKEN_ENCRYPTION_KEY")
  );
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const user = await getSessionUser().catch(() => null);
    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Invalid key request." },
        { status: 400 }
      );
    }

    const { action, provider } = parsed.data;

    if (action === "test") {
      const result = await testProviderConnectionForAdmin({
        provider,
        model: parsed.data.model,
        updateMetadata: true,
        userEmail: user?.email,
      });
      const state = await getProviderKeyState(provider).catch(() => undefined);
      return NextResponse.json({
        ok: true,
        provider,
        message: result.message,
        test: result,
        state,
      });
    }

    if (action === "update") {
      const apiKey = (parsed.data.apiKey || "").trim();
      if (!apiKey) {
        return NextResponse.json(
          { ok: false, error: "Enter the new API key before updating." },
          { status: 400 }
        );
      }
      const { state, test } = await validateAndSaveProviderKey({
        provider,
        apiKey,
        expiresAt: parsed.data.expiresAt,
        validityDays: parsed.data.validityDays,
        userEmail: user?.email,
      });
      return NextResponse.json({
        ok: true,
        provider,
        message: `${state.label} API key validated and saved. It is active immediately.`,
        state,
        test,
      });
    }

    if (
      parsed.data.expiresAt === undefined &&
      parsed.data.validityDays === undefined
    ) {
      return NextResponse.json(
        { ok: false, error: "Provide an expiry date or validity days." },
        { status: 400 }
      );
    }
    const state = await saveProviderExpiryMetadata({
      provider,
      expiresAt: parsed.data.expiresAt,
      validityDays: parsed.data.validityDays,
      userEmail: user?.email,
    });
    return NextResponse.json({
      ok: true,
      provider,
      message: `${state.label} expiry reminder updated. This reminder does not extend actual key validity.`,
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
      return NextResponse.json(
        {
          ok: false,
          provider: error.provider,
          kind: error.kind,
          status: error.status ?? null,
          retryable: error.retryable,
          error: redactSecrets(error.message),
          state,
        },
        { status: statusForError(error.kind) }
      );
    }
    const message = redactSecrets(
      error instanceof Error ? error.message : "API key operation failed."
    );
    return NextResponse.json(
      { ok: false, error: message },
      { status: isEncryptionConfigError(error) ? 500 : 400 }
    );
  }
}
