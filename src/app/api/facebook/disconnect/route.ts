import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { FacebookAccount } from "@/models/FacebookAccount";
import { logActivity } from "@/lib/activity";

export async function POST() {
    try {
        await requireAdmin();
        await connectDB();

        const existing = await FacebookAccount.findOne();
        if (existing) {
            await FacebookAccount.deleteMany({});
            await logActivity({
                action: "FACEBOOK_DISCONNECTED",
                description: `Disconnected Facebook Page "${existing.pageName}" (${existing.pageId})`,
                status: "info",
            });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to disconnect Facebook Page." },
            { status: 500 }
        );
    }
}