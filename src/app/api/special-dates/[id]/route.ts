import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { SpecialDate } from "@/models/SpecialDate";
import { SpecialDateRun } from "@/models/SpecialDateRun";
import { ensureSpecialDateRuns } from "@/lib/special-dates";

const schema = z.object({
  name: z.string().min(2).max(120).optional(),
  month: z.number().int().min(1).max(12).optional(),
  day: z.number().int().min(1).max(31).optional(),
  enabled: z.boolean().optional(),
  repeatsYearly: z.boolean().optional(),
  customInstructions: z.string().max(2000).optional(),
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input." }, { status: 400 });
    await connectDB();
    const doc = await SpecialDate.findByIdAndUpdate(id, { $set: parsed.data }, { returnDocument: "after" });
    if (!doc) return NextResponse.json({ error: "Special date not found." }, { status: 404 });
    await ensureSpecialDateRuns(60);
    return NextResponse.json({ specialDate: doc });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: "Failed to update special date." }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;
    await connectDB();
    const doc = await SpecialDate.findByIdAndDelete(id);
    if (!doc) return NextResponse.json({ error: "Special date not found." }, { status: 404 });
    // Keep historical runs/posts; mark pending runs as skipped so they don't publish.
    await SpecialDateRun.updateMany({ specialDateId: id, publishStatus: { $ne: "published" } }, { $set: { publishStatus: "skipped", generationStatus: "skipped" } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: "Failed to delete special date." }, { status: 500 });
  }
}
