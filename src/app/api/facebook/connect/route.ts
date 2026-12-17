import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
    buildFacebookOAuthUrl,
    isFacebookAppConfigured,
} from "@/lib/facebook";

export async function GET() {
    try {
        await requireAdmin();

        if (!isFacebookAppConfigured()) {
            return NextResponse.json(
                {
                    error:
                        "Facebook App credentials (FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_REDIRECT_URI) are not configured.",
                },
                { status: 400 }
            );
        }

        const state = crypto.randomBytes(24).toString("hex");
        const oauthUrl = buildFacebookOAuthUrl(state);

        const response = NextResponse.redirect(oauthUrl);
        response.cookies.set("fb_oauth_state", state, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 600,
        });

        return response;
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        return NextResponse.json(
            { error: "Failed to initiate Facebook OAuth." },
            { status: 500 }
        );
    }
}