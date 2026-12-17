"use client";

import { useEffect, useState } from "react";
import {
  Share2,
  CheckCircle2,
  RefreshCw,
  Unplug,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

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
  const { success, error: toastError, warning } = useToast();
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [account, setAccount] = useState<ConnectedAccount | null>(null);
  const [pendingPages, setPendingPages] = useState<PendingPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [selectingPage, setSelectingPage] = useState<string | null>(null);

  // Secure server-side manual setup state
  const [manualPageId, setManualPageId] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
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
    } catch {
      toastError("Could not load Facebook connection status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("error")) {
        setError(params.get("error"));
        toastError("Facebook connection failed", params.get("error") ?? undefined);
      }
      if (params.get("connected")) {
        setMessage("Facebook Page connected successfully via OAuth.");
        success("Facebook connected", "Your Page is ready for publishing.");
      }
      return loadStatus();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTest = async () => {
    setTesting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/facebook/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const text = data.error || "Connection test failed.";
        setError(text);
        toastError("Connection test failed", text);
      } else {
        const text = `Connection verified for "${data.pageName}" (${data.pageId}).`;
        setMessage(text);
        success("Connection verified", text);
      }
    } catch {
      toastError("Connection test failed", "Network error. Please try again.");
    } finally {
      await loadStatus();
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await fetch("/api/facebook/disconnect", { method: "POST" });
      setMessage("Facebook Page disconnected.");
      warning("Page disconnected");
      setConfirmDisconnect(false);
      await loadStatus();
    } catch {
      toastError("Could not disconnect Page", "Please try again.");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSelectPage = async (pageId: string) => {
    setSelectingPage(pageId);
    setError(null);
    try {
      const res = await fetch("/api/facebook/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId }),
      });
      const data = await res.json();
      if (!res.ok) {
        const text = data.error || "Failed to select Page.";
        setError(text);
        toastError("Could not connect Page", text);
      } else {
        setMessage(`Connected "${data.pageName}".`);
        success("Page connected", `Connected "${data.pageName}".`);
        setPendingPages([]);
        await loadStatus();
      }
    } catch {
      toastError("Could not connect Page", "Network error. Please try again.");
    } finally {
      setSelectingPage(null);
    }
  };

  const handleManualConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingManual(true);
    setError(null);
    setMessage(null);
    try {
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
        const text = data.error || "Failed to verify Page token.";
        setError(text);
        toastError("Token verification failed", text);
      } else {
        const text = `Verified & encrypted connection for "${data.pageName}".`;
        setMessage(text);
        success("Connection secured", text);
        setManualToken("");
        await loadStatus();
      }
    } catch {
      toastError("Token verification failed", "Network error. Please try again.");
    } finally {
      setSavingManual(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Facebook Integration"
        description="Connect a Facebook Page for automated daily image publishing."
      />

      {message && (
        <div className="flex items-start gap-2 rounded-[10px] border border-success/20 bg-success/10 px-3 py-2.5 text-xs leading-relaxed text-success">
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
          {message}
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-[10px] border border-danger/20 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-danger">
          <Unplug className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </div>
      )}

      {/* OAuth page selector */}
      {pendingPages.length > 0 && (
        <Card className="ring-brand/25">
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle>Select a Facebook Page to connect</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-4">
            {pendingPages.map((page) => (
              <div
                key={page.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-2/50 p-3 ring-1 ring-line"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {page.name}
                  </p>
                  <p className="truncate font-mono text-[11px] text-ink-3">
                    {page.id}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => handleSelectPage(page.id)}
                  disabled={selectingPage === page.id}
                >
                  {selectingPage === page.id ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Share2 className="size-4" />
                  )}
                  Connect page
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Main connection card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div>
            <CardTitle>Meta Graph API connection</CardTitle>
            <p className="mt-1 text-xs text-ink-3">
              Connect your Page for automated daily publishing.
            </p>
          </div>
          {loading ? (
            <Skeleton className="h-5 w-24 rounded-full" />
          ) : (
            <StatusBadge
              status={
                account?.connectionStatus === "Connected"
                  ? "Operational"
                  : account?.connectionStatus === "Error"
                    ? "Error"
                    : "Disconnected"
              }
            />
          )}
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-8 w-32" />
            </div>
          ) : account ? (
            <div className="space-y-5">
              <div className="grid gap-4 rounded-lg bg-canvas/50 p-4 ring-1 ring-line sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Page name
                  </p>
                  <p className="mt-1 truncate text-sm font-medium text-ink">
                    {account.pageName}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Page ID
                  </p>
                  <p className="mt-1 truncate font-mono text-sm text-ink-2">
                    {account.pageId}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-ink-2">
                  Granted permissions
                </p>
                <div className="flex flex-wrap gap-2">
                  {account.grantedPermissions.map((permission) => (
                    <Badge key={permission} variant="outline">
                      <CheckCircle2 className="text-success" />
                      {permission}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-line/70 pt-4">
                <Button variant="outline" size="sm" onClick={handleTest} disabled={testing}>
                  {testing ? <Loader2 className="animate-spin" /> : <RefreshCw className="size-4" />}
                  {testing ? "Testing..." : "Test connection"}
                </Button>

                {oauthConfigured && (
                  <Button variant="outline" size="sm" nativeButton={false} render={<a href="/api/facebook/connect" />}>
                    <Share2 className="size-4" />
                    Reconnect OAuth
                  </Button>
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDisconnect(true)}
                  className="text-danger hover:bg-danger/10 hover:text-danger"
                >
                  <Unplug className="size-4" />
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <p className="text-xs leading-relaxed text-ink-3">
                No Facebook Page is currently connected. Use OAuth for
                production, or verify a Page ID and token in the secure form
                below.
              </p>
              <Button
                nativeButton={false}
                disabled={!oauthConfigured}
                render={<a href="/api/facebook/connect" />}
              >
                <Share2 className="size-4" />
                {oauthConfigured
                  ? "Connect Facebook Page (OAuth)"
                  : "OAuth not configured"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Secure server-side initial token setup */}
      <Card>
        <CardHeader className="border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-ink-3" />
            Secure initial setup
          </CardTitle>
          <p className="mt-1 text-xs leading-relaxed text-ink-3">
            Tokens are verified directly with Meta Graph API, encrypted, and
            stored server-side. They are never exposed to the browser.
          </p>
        </CardHeader>
        <CardContent className="pt-5">
          <form onSubmit={handleManualConnect} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="page-id">Facebook Page ID</Label>
                <Input
                  id="page-id"
                  value={manualPageId}
                  onChange={(event) => setManualPageId(event.target.value)}
                  placeholder="e.g. 799469456577007"
                  required
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="page-token">Page access token</Label>
                <Input
                  id="page-token"
                  type="password"
                  value={manualToken}
                  onChange={(event) => setManualToken(event.target.value)}
                  placeholder="Paste Page Access Token"
                  autoComplete="off"
                  required
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-3">
                <ShieldCheck className="size-3.5 text-success" />
                Token is encrypted before storage
              </span>
              <Button type="submit" variant="outline" disabled={savingManual}>
                {savingManual ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <KeyRound className="size-4" />
                )}
                {savingManual ? "Verifying..." : "Verify & save token"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect Facebook Page?"
        description="Automated publishing will stop until a Page is connected again. Manual publishing from existing posts will also require a connection."
        confirmLabel="Disconnect"
        destructive
        loading={disconnecting}
        onConfirm={handleDisconnect}
      />
    </div>
  );
}
