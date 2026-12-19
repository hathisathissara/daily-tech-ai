import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { SpecialDate } from "@/models/SpecialDate";
import { ensureSpecialDateRuns, getSpecialDateDashboardData } from "@/lib/special-dates";

const schema = z.object({
  name: z.string().min(2).max(120),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  enabled: z.boolean().optional(),
  repeatsYearly: z.boolean().optional(),
  customInstructions: z.string().max(2000).optional(),
});

export async function GET() {
  try {
    await requireAdmin();
    const data = await getSpecialDateDashboardData();
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load special dates." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid special date." }, { status: 400 });
    }
    await connectDB();
    const doc = await SpecialDate.create({
      ...parsed.data,
      enabled: parsed.data.enabled ?? true,
      repeatsYearly: parsed.data.repeatsYearly ?? true,
      customInstructions: parsed.data.customInstructions || "",
    });
    await ensureSpecialDateRuns(60);
    return NextResponse.json({ specialDate: doc }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create special date." }, { status: 500 });
  }
}
