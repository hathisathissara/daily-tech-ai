import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getDashboardOverview } from "@/lib/dashboard-data";

export async function GET() {
  try {
    await requireAdmin();
    const data = await getDashboardOverview();
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to load dashboard statistics." },
      { status: 500 }
    );
  }
}