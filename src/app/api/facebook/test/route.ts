import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { testFacebookConnection } from "@/lib/facebook";

export async function POST() {
    try {
        await requireAdmin();
        const result = await testFacebookConnection();
        return NextResponse.json(result);
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const msg = error instanceof Error ? error.message : "Connection test failed.";
        return NextResponse.json({ error: msg }, { status: 400 });
    }
}