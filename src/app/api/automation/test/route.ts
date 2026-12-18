import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { runAutomationTest } from "@/lib/automation-test-runner";

const testRequestSchema = z.object({
  mode: z.enum(["test_run", "publish_test"]).default("test_run"),
});

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const parsed = testRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid test mode." },
        { status: 400 }
      );
    }

    const result = await runAutomationTest({
      publishToFacebook: parsed.data.mode === "publish_test",
    });

    return NextResponse.json(result, {
      status: result.success ? 200 : 500,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Automation test failed.",
      },
      { status: 500 }
    );
  }
}
