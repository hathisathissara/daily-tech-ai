import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { FacebookAccount } from "@/models/FacebookAccount";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isCloudflareConfigured } from "@/lib/image-generator";
import { isFacebookAppConfigured } from "@/lib/facebook";
import { resolveProviderKey } from "@/lib/ai/provider-keys";

export async function GET() {
  try {
    await requireAdmin();
    await connectDB();
    const [fbAccount, tokenrouter, openrouter] = await Promise.all([
      FacebookAccount.findOne({ connectionStatus: "Connected" }).lean(),
      resolveProviderKey("tokenrouter").catch(() => ({ apiKey: null })),
      resolveProviderKey("openrouter").catch(() => ({ apiKey: null })),
    ]);
    return NextResponse.json({
      mongodb: true,
      tokenrouter: Boolean(tokenrouter.apiKey),
      openrouter: Boolean(openrouter.apiKey),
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
