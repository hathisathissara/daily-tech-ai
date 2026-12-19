import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { listProviderModels } from "@/lib/ai/model-catalog";

export async function GET() {
  try {
    await requireAdmin();
    const { models, errors } = await listProviderModels();
    return NextResponse.json({ ok: true, models, errors });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load models." },
      { status: 500 }
    );
  }
}
