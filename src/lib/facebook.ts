import { connectDB } from "./mongodb";
import { FacebookAccount } from "@/models/FacebookAccount";
import { Post } from "@/models/Post";
import { decryptText, encryptText } from "./crypto";
import { logActivity } from "./activity";

const GRAPH_VERSION = "v21.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export const REQUIRED_FB_PERMISSIONS = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
];

export function isFacebookAppConfigured(): boolean {
    return Boolean(
        process.env.FACEBOOK_APP_ID &&
        process.env.FACEBOOK_APP_SECRET &&
        process.env.FACEBOOK_REDIRECT_URI
    );
}

export function buildFacebookOAuthUrl(state: string): string {
    const appId = process.env.FACEBOOK_APP_ID;
    const redirectUri = process.env.FACEBOOK_REDIRECT_URI;
    if (!appId || !redirectUri) {
        throw new Error(
            "FACEBOOK_APP_ID and FACEBOOK_REDIRECT_URI must be configured."
        );
    }

    const params = new URLSearchParams({
        client_id: appId,
        redirect_uri: redirectUri,
        state,
        scope: REQUIRED_FB_PERMISSIONS.join(","),
        response_type: "code",
    });

    return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

export interface FetchedPageOption {
    id: string;
    name: string;
    access_token: string;
}

export async function exchangeCodeAndFetchPages(code: string): Promise<{
    pages: FetchedPageOption[];
    grantedPermissions: string[];
}> {
    const appId = process.env.FACEBOOK_APP_ID;
    const appSecret = process.env.FACEBOOK_APP_SECRET;
    const redirectUri = process.env.FACEBOOK_REDIRECT_URI;

    if (!appId || !appSecret || !redirectUri) {
        throw new Error("Facebook OAuth environment variables are missing.");
    }

    // 1. Exchange code for short-lived user token
    const tokenParams = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
    });

    const shortRes = await fetch(
        `${GRAPH_BASE}/oauth/access_token?${tokenParams.toString()}`
    );
    const shortData = await shortRes.json();
    if (!shortRes.ok || !shortData.access_token) {
        throw new Error(
            shortData?.error?.message || "Failed to exchange OAuth code."
        );
    }

    // 2. Exchange for long-lived user token
    const longParams = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortData.access_token,
    });

    const longRes = await fetch(
        `${GRAPH_BASE}/oauth/access_token?${longParams.toString()}`
    );
    const longData = await longRes.json();
    const userToken = longData.access_token || shortData.access_token;

    // 3. Fetch Pages managed by user & granted permissions
    const [pagesRes, permsRes] = await Promise.all([
        fetch(
            `${GRAPH_BASE}/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(
                userToken
            )}`
        ),
        fetch(
            `${GRAPH_BASE}/me/permissions?access_token=${encodeURIComponent(
                userToken
            )}`
        ),
    ]);

    const pagesData = await pagesRes.json();
    if (!pagesRes.ok) {
        throw new Error(
            pagesData?.error?.message || "Failed to fetch Facebook Pages."
        );
    }

    const permsData = await permsRes.json();
    const grantedPermissions: string[] = Array.isArray(permsData?.data)
        ? permsData.data
            .filter((p: { permission: string; status: string }) => p.status === "granted")
            .map((p: { permission: string }) => p.permission)
        : [];

    return {
        pages: pagesData.data ?? [],
        grantedPermissions,
    };
}

export async function saveConnectedFacebookPage(params: {
    pageId: string;
    pageName: string;
    pageAccessToken: string;
    grantedPermissions?: string[];
}) {
    await connectDB();

    const encryptedPageAccessToken = encryptText(params.pageAccessToken);

    // Keep a single active primary page connection
    await FacebookAccount.deleteMany({ pageId: { $ne: params.pageId } });

    const account = await FacebookAccount.findOneAndUpdate(
        { pageId: params.pageId },
        {
            $set: {
                pageName: params.pageName,
                pageId: params.pageId,
                encryptedPageAccessToken,
                grantedPermissions: params.grantedPermissions ?? REQUIRED_FB_PERMISSIONS,
                connectionStatus: "Connected",
                connectedAt: new Date(),
            },
        },
        { upsert: true, returnDocument: "after" }
    );

    await logActivity({
        action: "FACEBOOK_CONNECTED",
        description: `Connected Facebook Page "${params.pageName}" (${params.pageId})`,
        status: "success",
        metadata: { pageId: params.pageId },
    });

    return account;
}

export async function verifyAndSaveManualPageToken(params: {
    pageId: string;
    pageAccessToken: string;
}) {
    // Verify token directly against Meta Graph API before saving
    const verifyRes = await fetch(
        `${GRAPH_BASE}/${encodeURIComponent(
            params.pageId
        )}?fields=id,name&access_token=${encodeURIComponent(
            params.pageAccessToken
        )}`
    );
    const verifyData = await verifyRes.json();

    if (!verifyRes.ok || !verifyData.id) {
        throw new Error(
            verifyData?.error?.message ||
            "Meta Graph API rejected the Page ID or Page Access Token."
        );
    }

    return saveConnectedFacebookPage({
        pageId: verifyData.id,
        pageName: verifyData.name || `Page ${verifyData.id}`,
        pageAccessToken: params.pageAccessToken,
    });
}

export async function testFacebookConnection() {
    await connectDB();
    const account = await FacebookAccount.findOne({
        connectionStatus: { $in: ["Connected", "Error"] },
    });

    if (!account) {
        throw new Error("No Facebook Page is currently connected.");
    }

    const token = decryptText(account.encryptedPageAccessToken);
    const res = await fetch(
        `${GRAPH_BASE}/${encodeURIComponent(
            account.pageId
        )}?fields=id,name&access_token=${encodeURIComponent(token)}`
    );
    const data = await res.json();

    if (!res.ok || !data.id) {
        account.connectionStatus = "Error";
        await account.save();

        const msg = data?.error?.message || "Facebook token verification failed.";
        await logActivity({
            action: "FACEBOOK_TEST_FAILED",
            description: msg,
            status: "error",
            metadata: { pageId: account.pageId },
        });
        throw new Error(msg);
    }

    account.pageName = data.name || account.pageName;
    account.connectionStatus = "Connected";
    await account.save();

    await logActivity({
        action: "FACEBOOK_TEST_SUCCESS",
        description: `Verified connection to "${account.pageName}" (${account.pageId})`,
        status: "success",
        metadata: { pageId: account.pageId },
    });

    return {
        ok: true,
        pageId: account.pageId,
        pageName: account.pageName,
    };
}

export async function publishPostToFacebook(postId: string) {
    await connectDB();

    const post = await Post.findById(postId);
    if (!post) throw new Error("Post not found.");

    // Duplicate publishing guard
    if (post.status === "Published" && post.facebookPostId) {
        return { post, alreadyPublished: true };
    }

    if (!post.imageUrl || !post.title?.trim() || !post.caption?.trim()) {
        throw new Error(
            "Post is incomplete (title, caption, and imageUrl are required before publishing)."
        );
    }

    const account = await FacebookAccount.findOne({
        connectionStatus: "Connected",
    });
    if (!account) {
        throw new Error("No connected Facebook Page found.");
    }

    const pageToken = decryptText(account.encryptedPageAccessToken);
    const title = (post.title || "").trim();
    const caption = (post.caption || "").trim();
    const hashtags = Array.isArray(post.hashtags) ? post.hashtags.filter(Boolean).join(" ") : "";

    // Format: TITLE + blank line + caption body + (optional blank line + hashtags)
    // Fallback for older/edge-case posts with no title: publish caption only.
    const parts: string[] = [];
    if (title) parts.push(title);
    if (caption) parts.push(caption);
    const bodyText = parts.join("\n\n");
    const fullMessage = hashtags ? `${bodyText}\n\n${hashtags}` : bodyText;

    post.status = "Publishing";
    await post.save();

    try {
        const body = new URLSearchParams({
            url: post.imageUrl,
            caption: fullMessage,
            access_token: pageToken,
        });

        const fbRes = await fetch(
            `${GRAPH_BASE}/${encodeURIComponent(account.pageId)}/photos`,
            {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: body.toString(),
            }
        );

        const fbData = await fbRes.json();

        if (!fbRes.ok || (!fbData.post_id && !fbData.id)) {
            const fbError =
                fbData?.error?.message || "Meta Graph API failed to publish photo.";
            const fbCode = fbData?.error?.code;
            const fbSubcode = fbData?.error?.error_subcode;

            // Mark token error if expired/revoked (code 190)
            if (fbCode === 190) {
                account.connectionStatus = "Error";
                await account.save();
            }

            const codeSuffix = fbCode
                ? ` (Graph code ${fbCode}${fbSubcode ? `/${fbSubcode}` : ""})`
                : "";
            throw new Error(`${fbError}${codeSuffix}`);
        }

        const fbPostId: string = fbData.post_id || fbData.id;
        const permalink = `https://www.facebook.com/${fbPostId}`;

        post.status = "Published";
        post.publishedAt = new Date();
        post.facebookPostId = fbPostId;
        post.facebookPermalink = permalink;
        post.errorMessage = "";
        await post.save();

        await logActivity({
            action: "FACEBOOK_PUBLISHED",
            description: `Published "${post.title}" to ${account.pageName}`,
            status: "success",
            metadata: {
                postId: post._id.toString(),
                facebookPostId: fbPostId,
            },
        });

        return { post, alreadyPublished: false };
    } catch (err) {
        const message =
            err instanceof Error ? err.message : "Facebook publishing failed.";
        post.status = "Failed";
        post.retryCount += 1;
        post.errorMessage = message;
        await post.save();

        await logActivity({
            action: "FACEBOOK_PUBLISH_FAILED",
            description: `Failed to publish "${post.title}": ${message}`,
            status: "error",
            metadata: { postId: post._id.toString() },
        });

        throw err;
    }
}