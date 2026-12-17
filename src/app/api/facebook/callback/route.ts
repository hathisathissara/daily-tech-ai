import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
    exchangeCodeAndFetchPages,
    saveConnectedFacebookPage,
} from "@/lib/facebook";
import { encryptText } from "@/lib/crypto";

export async function GET(request: NextRequest) {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    try {
        await requireAdmin();

        const { searchParams } = new URL(request.url);
        const code = searchParams.get("code");
        const state = searchParams.get("state");
        const errorDesc = searchParams.get("error_description");

        if (errorDesc) {
            return NextResponse.redirect(
                `${baseUrl}/facebook?error=${encodeURIComponent(errorDesc)}`
            );
        }

        const storedState = request.cookies.get("fb_oauth_state")?.value;
        if (!code || !state || !storedState || state !== storedState) {
            return NextResponse.redirect(
                `${baseUrl}/facebook?error=${encodeURIComponent(
                    "Invalid OAuth state. Please try connecting again."
                )}`
            );
        }

        const { pages, grantedPermissions } = await exchangeCodeAndFetchPages(code);

        if (pages.length === 0) {
            return NextResponse.redirect(
                `${baseUrl}/facebook?error=${encodeURIComponent(
                    "No Facebook Pages found for this account."
                )}`
            );
        }

        // If exactly 1 page, connect automatically
        if (pages.length === 1) {
            await saveConnectedFacebookPage({
                pageId: pages[0].id,
                pageName: pages[0].name,
                pageAccessToken: pages[0].access_token,
                grantedPermissions,
            });

            const res = NextResponse.redirect(`${baseUrl}/facebook?connected=1`);
            res.cookies.delete("fb_oauth_state");
            return res;
        }

        // Multiple pages: store encrypted selection payload in HttpOnly cookie
        const encryptedPayload = encryptText(
            JSON.stringify({ pages, grantedPermissions })
        );

        const res = NextResponse.redirect(`${baseUrl}/facebook?selectPage=1`);
        res.cookies.delete("fb_oauth_state");
        res.cookies.set("fb_pending_pages", encryptedPayload, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 600,
        });
        return res;
    } catch (error) {
        const msg =
            error instanceof Error ? error.message : "Facebook callback failed.";
        return NextResponse.redirect(
            `${baseUrl}/facebook?error=${encodeURIComponent(msg)}`
        );
    }
}