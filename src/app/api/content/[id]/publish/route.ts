import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { publishPostToFacebook } from "@/lib/facebook";

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    try {
        await requireAdmin();
        const { id } = await context.params;
        const body = await request.json().catch(() => ({}));

        if (body?.confirmed !== true) {
            return NextResponse.json(
                { error: "Explicit administrator confirmation is required to publish." },
                { status: 400 }
            );
        }

        const result = await publishPostToFacebook(id);
        return NextResponse.json({
            success: true,
            post: result.post,
            alreadyPublished: result.alreadyPublished,
        });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const msg = error instanceof Error ? error.message : "Publishing failed.";
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}