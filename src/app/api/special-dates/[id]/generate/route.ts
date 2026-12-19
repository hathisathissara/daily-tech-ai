import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { generateSpecialDateRun } from "@/lib/special-dates";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;
    const force = _request.nextUrl.searchParams.get("force") === "1";
    const result = await generateSpecialDateRun(id, { force, triggerType: "Manual" });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to generate special-date post." }, { status: 500 });
  }
}
