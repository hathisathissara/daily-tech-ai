import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { FacebookAccount } from "@/models/FacebookAccount";
import { isFacebookAppConfigured } from "@/lib/facebook";

export async function GET() {
    try {
        await requireAdmin();
        await connectDB();

        const account = await FacebookAccount.findOne()
            .select(
                "pageName pageId grantedPermissions connectionStatus tokenExpiresAt connectedAt updatedAt"
            )
            .lean();

        return NextResponse.json({
            oauthConfigured: isFacebookAppConfigured(),
            account: account ?? null,
        });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to fetch Facebook status." },
            { status: 500 }
        );
    }
}