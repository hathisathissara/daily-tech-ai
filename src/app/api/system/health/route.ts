import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { FacebookAccount } from "@/models/FacebookAccount";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isCloudflareConfigured } from "@/lib/image-generator";
import { isFacebookAppConfigured } from "@/lib/facebook";

export async function GET() {
    try {
        await requireAdmin();
        await connectDB();

        const fbAccount = await FacebookAccount.findOne({
            connectionStatus: "Connected",
        }).lean();

        return NextResponse.json({
            mongodb: true,
            geminiText: Boolean(process.env.GEMINI_API_KEY),
            cloudflareImage: isCloudflareConfigured(),
            cloudinary: isCloudinaryConfigured(),
            facebookOAuth: isFacebookAppConfigured(),
            facebookPageConnected: Boolean(fbAccount),
            cronSecret: Boolean(process.env.CRON_SECRET),
        });
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json({ mongodb: false }, { status: 500 });
    }
}