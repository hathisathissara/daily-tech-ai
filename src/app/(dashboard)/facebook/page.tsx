"use client";

import { useEffect, useState } from "react";
import {
    Share2,
    CheckCircle2,
    RefreshCw,
    Unplug,
    KeyRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/dashboard/StatusBadge";

interface ConnectedAccount {
    pageName: string;
    pageId: string;
    grantedPermissions: string[];
    connectionStatus: "Connected" | "Disconnected" | "Error";
    connectedAt: string;
}

interface PendingPage {
    id: string;
    name: string;
}

export default function FacebookIntegrationPage() {
    const [oauthConfigured, setOauthConfigured] = useState(false);
    const [account, setAccount] = useState<ConnectedAccount | null>(null);
    const [pendingPages, setPendingPages] = useState<PendingPage[]>([]);
    const [loading, setLoading] = useState(true);
    const [testing, setTesting] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Secure server-side manual setup state
    const [manualPageId, setManualPageId] = useState("");
    const [manualToken, setManualToken] = useState("");
    const [savingManual, setSavingManual] = useState(false);

    const loadStatus = async () => {
        setLoading(true);
        const res = await fetch("/api/facebook/status");
        if (res.ok) {
            const data = await res.json();
            setOauthConfigured(Boolean(data.oauthConfigured));
            setAccount(data.account ?? null);
        }

        const pagesRes = await fetch("/api/facebook/pages");
        if (pagesRes.ok) {
            const pagesData = await pagesRes.json();
            setPendingPages(pagesData.pages ?? []);
        }
        setLoading(false);
    };

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get("error")) setError(params.get("error"));
        if (params.get("connected"))
            setMessage("Facebook Page connected successfully via OAuth.");
        loadStatus();
    }, []);

    const handleTest = async () => {
        setTesting(true);
        setError(null);
        setMessage(null);
        const res = await fetch("/api/facebook/test", { method: "POST" });
        const data = await res.json();
        if (!res.ok) {
            setError(data.error || "Connection test failed.");
        } else {
            setMessage(`Connection verified for "${data.pageName}" (${data.pageId}).`);
        }
        await loadStatus();
        setTesting(false);
    };

    const handleDisconnect = async () => {
        if (!confirm("Disconnect the current Facebook Page?")) return;
        await fetch("/api/facebook/disconnect", { method: "POST" });
        setMessage("Facebook Page disconnected.");
        await loadStatus();
    };

    const handleSelectPage = async (pageId: string) => {
        setError(null);
        const res = await fetch("/api/facebook/pages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pageId }),
        });
        const data = await res.json();
        if (!res.ok) {
            setError(data.error || "Failed to select Page.");
        } else {
            setMessage(`Connected "${data.pageName}".`);
            setPendingPages([]);
            await loadStatus();
        }
    };

    const handleManualConnect = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingManual(true);
        setError(null);
        setMessage(null);

        const res = await fetch("/api/facebook/pages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                pageId: manualPageId,
                manualPageAccessToken: manualToken,
            }),
        });
        const data = await res.json();

        if (!res.ok) {
            setError(data.error || "Failed to verify Page token.");
        } else {
            setMessage(`Verified & encrypted connection for "${data.pageName}".`);
            setManualToken("");
            await loadStatus();
        }
        setSavingManual(false);
    };

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            {message && (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-400">
                    {message}
                </div>
            )}
            {error && (
                <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400">
                    {error}
                </div>
            )}

            {/* OAuth Page Selector */}
            {pendingPages.length > 0 && (
                <Card className="border-sky-500/30 bg-[#0d0d10]">
                    <CardHeader>
                        <CardTitle className="text-sm text-zinc-100">
                            Select a Facebook Page to Connect
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {pendingPages.map((p) => (
                            <div
                                key={p.id}
                                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 p-3"
                            >
                                <div>
                                    <p className="text-sm font-medium text-zinc-100">{p.name}</p>
                                    <p className="font-mono text-xs text-zinc-500">{p.id}</p>
                                </div>
                                <Button
                                    size="sm"
                                    onClick={() => handleSelectPage(p.id)}
                                    className="bg-zinc-100 text-zinc-950 hover:bg-white"
                                >
                                    Connect Page
                                </Button>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}

            {/* Main Connection Card */}
            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="text-base text-zinc-100">
                            Meta Graph API Connection
                        </CardTitle>
                        <p className="mt-1 text-xs text-zinc-400">
                            Connect your Facebook Page for automated daily image publishing
                        </p>
                    </div>
                    <StatusBadge
                        status={
                            account?.connectionStatus === "Connected"
                                ? "Operational"
                                : account?.connectionStatus === "Error"
                                    ? "Error"
                                    : "Disconnected"
                        }
                    />
                </CardHeader>
                <CardContent className="space-y-5">
                    {loading ? (
                        <p className="text-xs text-zinc-400">Checking connection...</p>
                    ) : account ? (
                        <div className="space-y-4">
                            <div className="grid gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 sm:grid-cols-2">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                                        Page Name
                                    </p>
                                    <p className="mt-0.5 text-sm font-medium text-zinc-100">
                                        {account.pageName}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                                        Page ID
                                    </p>
                                    <p className="mt-0.5 font-mono text-sm text-zinc-200">
                                        {account.pageId}
                                    </p>
                                </div>
                            </div>

                            <div>
                                <p className="mb-2 text-xs text-zinc-400">Granted Permissions</p>
                                <div className="flex flex-wrap gap-2">
                                    {account.grantedPermissions.map((perm) => (
                                        <Badge
                                            key={perm}
                                            variant="outline"
                                            className="border-zinc-700 text-xs text-zinc-300"
                                        >
                                            <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-400" />
                                            {perm}
                                        </Badge>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleTest}
                                    disabled={testing}
                                    className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                                >
                                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                                    {testing ? "Testing..." : "Test Connection"}
                                </Button>

                                {oauthConfigured && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        asChild
                                        className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                                    >
                                        <a href="/api/facebook/connect">Reconnect OAuth</a>
                                    </Button>
                                )}

                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={handleDisconnect}
                                    className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
                                >
                                    <Unplug className="mr-1.5 h-3.5 w-3.5" />
                                    Disconnect
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <p className="text-xs text-zinc-400">
                                No Facebook Page is currently connected. Use Facebook OAuth for production, or enter a verified Page ID and Token below for initial setup.
                            </p>
                            <Button
                                asChild
                                disabled={!oauthConfigured}
                                className="bg-zinc-100 text-zinc-950 hover:bg-white"
                            >
                                <a href="/api/facebook/connect">
                                    <Share2 className="mr-2 h-4 w-4" />
                                    {oauthConfigured
                                        ? "Connect Facebook Page (OAuth)"
                                        : "OAuth Not Configured in .env"}
                                </a>
                            </Button>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Secure Server-Side Initial Token Setup */}
            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm text-zinc-200">
                        <KeyRound className="h-4 w-4 text-zinc-400" />
                        Secure Initial Setup (Page ID &amp; Token)
                    </CardTitle>
                    <p className="text-xs text-zinc-500">
                        Tokens are verified directly with Meta Graph API, encrypted with AES-256-GCM, and stored server-side in MongoDB. Never exposed to the browser.
                    </p>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleManualConnect} className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Facebook Page ID</Label>
                                <Input
                                    value={manualPageId}
                                    onChange={(e) => setManualPageId(e.target.value)}
                                    placeholder="e.g. 799469456577007"
                                    required
                                    className="border-zinc-800 bg-zinc-950 font-mono text-zinc-100"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Page Access Token</Label>
                                <Input
                                    type="password"
                                    value={manualToken}
                                    onChange={(e) => setManualToken(e.target.value)}
                                    placeholder="Paste Page Access Token"
                                    required
                                    className="border-zinc-800 bg-zinc-950 text-zinc-100"
                                />
                            </div>
                        </div>
                        <Button
                            type="submit"
                            disabled={savingManual}
                            variant="outline"
                            className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                        >
                            {savingManual ? "Verifying & Encrypting..." : "Verify & Save Token"}
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
}