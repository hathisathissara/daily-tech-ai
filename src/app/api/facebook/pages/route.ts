import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { decryptText } from "@/lib/crypto";
import {
    FetchedPageOption,
    saveConnectedFacebookPage,
    verifyAndSaveManualPageToken,
} from "@/lib/facebook";

export async function GET(request: NextRequest) {
    try {
        await requireAdmin();
        const raw = request.cookies.get("fb_pending_pages")?.value;
        if (!raw) {
            return NextResponse.json({ pages: [] });
        }

        const parsed = JSON.parse(decryptText(raw)) as {
            pages: FetchedPageOption[];
        };

        // Never expose page access tokens to the browser
        return NextResponse.json({
            pages: parsed.pages.map((p) => ({ id: p.id, name: p.name })),
        });
    } catch {
        return NextResponse.json({ pages: [] });
    }
}

const selectSchema = z.object({
    pageId: z.string().min(3),
    manualPageAccessToken: z.string().optional(),
});

export async function POST(request: NextRequest) {
    try {
        await requireAdmin();
        const body = await request.json();
        const parsed = selectSchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid Page selection." }, { status: 400 });
        }

        // Option 1: Secure server-side manual token setup (for initial Graph API Explorer testing)
        if (parsed.data.manualPageAccessToken) {
            const account = await verifyAndSaveManualPageToken({
                pageId: parsed.data.pageId.trim(),
                pageAccessToken: parsed.data.manualPageAccessToken.trim(),
            });
            return NextResponse.json({
                success: true,
                pageName: account.pageName,
                pageId: account.pageId,
            });
        }

        // Option 2: OAuth page selection from encrypted HttpOnly cookie
        const raw = request.cookies.get("fb_pending_pages")?.value;
        if (!raw) {
            return NextResponse.json(
                { error: "Page selection session expired. Please reconnect." },
                { status: 400 }
            );
        }

        const pending = JSON.parse(decryptText(raw)) as {
            pages: FetchedPageOption[];
            grantedPermissions: string[];
        };

        const selected = pending.pages.find((p) => p.id === parsed.data.pageId);
        if (!selected) {
            return NextResponse.json({ error: "Selected page not found." }, { status: 404 });
        }

        const account = await saveConnectedFacebookPage({
            pageId: selected.id,
            pageName: selected.name,
            pageAccessToken: selected.access_token,
            grantedPermissions: pending.grantedPermissions,
        });

        const res = NextResponse.json({
            success: true,
            pageName: account.pageName,
            pageId: account.pageId,
        });
        res.cookies.delete("fb_pending_pages");
        return res;
    } catch (error) {
        if (error instanceof Error && error.message === "UNAUTHORIZED") {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const msg = error instanceof Error ? error.message : "Failed to connect page.";
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}