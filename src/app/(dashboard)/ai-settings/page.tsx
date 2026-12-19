"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  KeyRound,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

type ProviderId = "tokenrouter" | "openrouter";
type CaptionLength = "short" | "medium" | "long";
type ExpirationLevel =
  | "ok"
  | "upcoming"
  | "prominent"
  | "critical"
  | "expired"
  | "unset";

type ProviderKeyState = {
  provider: ProviderId;
  label: string;
  role: "Primary" | "Fallback";
  envKey: string;
  baseUrl: string;
  defaultModel: string;
  configured: boolean;
  source: "database" | "environment" | "none";
  maskedKey: string | null;
  encryptedInDatabase: boolean;
  encryptionConfigured: boolean;
  createdAt: string | null;
  createdAtLabel: string | null;
  expiresAt: string | null;
  expiresAtLabel: string | null;
  expiresAtDate: string | null;
  remainingDays: number | null;
  expirationLevel: ExpirationLevel;
  expirationTitle: string;
  expirationMessage: string;
  expirationNotice: string;
  isExpirationWarning: boolean;
  lastTestedAtLabel: string | null;
  lastTestStatus: "success" | "failed" | null;
  lastTestMessage: string;
  lastTestModel: string;
  lastTestDurationMs: number | null;
  updatedAt: string | null;
  storageError: string | null;
  ipAllowlistNotice: string;
  keyValidityNotice: string;
};

type KeyWarning = {
  provider: ProviderId;
  level: Exclude<ExpirationLevel, "ok" | "unset">;
  title: string;
  message: string;
  notice: string;
  remainingDays: number | null;
  expiresAtLabel: string | null;
};

type ModelInfo = {
  id: string;
  label: string;
  provider: ProviderId;
  contextLength?: number | null;
  isFree?: boolean;
  available: boolean;
  note?: string;
};

type UsageRow = {
  id: string;
  provider: string;
  primaryProvider: string;
  model: string;
  requestedModel: string;
  fallbackModel: string;
  operation: string;
  status: string;
  durationMs: number;
  statusCode: number | null;
  errorType: string;
  errorMessage: string;
  usedFallback: boolean;
  fallbackFrom: string | null;
  primaryFailureKind: string;
  primaryFailureReason: string;
  createdAt: string;
};

const DEFAULT_TOKENROUTER_MODEL = "deepseek/deepseek-v4.1-flash-1214-free";
const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

const PROVIDERS: Array<{
  id: ProviderId;
  label: string;
  role: "Primary" | "Fallback";
  description: string;
}> = [
  {
    id: "tokenrouter",
    label: "TokenRouter",
    role: "Primary",
    description: "Always attempted first for every text generation request.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    role: "Fallback",
    description:
      "Used only when TokenRouter fails. The next generation retries TokenRouter first.",
  },
];

function warningClasses(level: string): string {
  if (level === "expired" || level === "critical") {
    return "border-danger/30 bg-danger/10 text-danger";
  }
  if (level === "prominent") {
    return "border-warning/35 bg-warning/10 text-warning";
  }
  return "border-warning/20 bg-warning/5 text-warning";
}

function keyStatusLabel(state: ProviderKeyState | undefined): string {
  if (!state) return "Not Configured";
  if (!state.configured) return "Not Configured";
  if (state.expirationLevel === "expired") return "Expired";
  if (state.isExpirationWarning) return "Warning";
  return "Connected";
}

function keySourceLabel(state: ProviderKeyState | undefined): string {
  if (!state) return "-";
  if (state.source === "database") return "Encrypted in MongoDB";
  if (state.source === "environment") return `Environment (${state.envKey})`;
  return "Not configured";
}

export default function AISettingsPage() {
  const { success, error: toastError } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [models, setModels] = useState<Record<ProviderId, ModelInfo[]>>({
    tokenrouter: [],
    openrouter: [],
  });
  const [modelErrors, setModelErrors] = useState<Record<ProviderId, string | null>>({
    tokenrouter: null,
    openrouter: null,
  });
  const [providerKeys, setProviderKeys] = useState<Record<
    ProviderId,
    ProviderKeyState
  > | null>(null);
  const [keyWarnings, setKeyWarnings] = useState<KeyWarning[]>([]);
  const [keyInputs, setKeyInputs] = useState<Record<ProviderId, string>>({
    tokenrouter: "",
    openrouter: "",
  });
  const [expiryInputs, setExpiryInputs] = useState<Record<ProviderId, string>>({
    tokenrouter: "",
    openrouter: "",
  });
  const [keyBusy, setKeyBusy] = useState<
    Record<ProviderId, "test" | "update" | "expiry" | null>
  >({ tokenrouter: null, openrouter: null });
  const [testResults, setTestResults] = useState<
    Record<ProviderId, { ok: boolean; message: string } | null>
  >({ tokenrouter: null, openrouter: null });

  const [primaryModel, setPrimaryModel] = useState(DEFAULT_TOKENROUTER_MODEL);
  const [fallbackModel, setFallbackModel] = useState(DEFAULT_OPENROUTER_MODEL);
  const [allowPaidModels, setAllowPaidModels] = useState(false);
  const [imageModel, setImageModel] = useState(
    "@cf/black-forest-labs/flux-2-klein-4b"
  );
  const [writingTone, setWritingTone] = useState("");
  const [captionLength, setCaptionLength] = useState<CaptionLength>("medium");
  const [hashtagCount, setHashtagCount] = useState(5);
  const [imageStyle, setImageStyle] = useState("");
  const [imageWidth, setImageWidth] = useState(1080);
  const [imageHeight, setImageHeight] = useState(1350);

  const applySettings = (s: Record<string, unknown>) => {
    setPrimaryModel(
      String(s.primaryTextModel || s.textModel || DEFAULT_TOKENROUTER_MODEL)
    );
    setFallbackModel(
      String(s.fallbackTextModel || DEFAULT_OPENROUTER_MODEL)
    );
    setAllowPaidModels(Boolean(s.allowPaidModels));
    setImageModel(
      String(s.imageModel || "@cf/black-forest-labs/flux-2-klein-4b")
    );
    setWritingTone(String(s.writingTone ?? ""));
    setCaptionLength((s.captionLength as CaptionLength) || "medium");
    setHashtagCount(Number(s.hashtagCount ?? 5));
    setImageStyle(String(s.imageStyle ?? ""));
    setImageWidth(Number(s.imageWidth ?? 1080));
    setImageHeight(Number(s.imageHeight ?? 1350));
  };

  const applyProviderKeys = (
    keys: Record<ProviderId, ProviderKeyState> | null | undefined
  ) => {
    if (!keys) return;
    setProviderKeys(keys);
    setExpiryInputs({
      tokenrouter: keys.tokenrouter?.expiresAtDate || "",
      openrouter: keys.openrouter?.expiresAtDate || "",
    });
  };

  const load = async () => {
    try {
      const res = await fetch("/api/ai-settings", { cache: "no-store" });
      const data = res.ok ? await res.json() : null;
      if (!data) throw new Error("Fetch failed");
      setUsage(data.providerUsage || []);
      setModels({
        tokenrouter: data.models?.tokenrouter || [],
        openrouter: data.models?.openrouter || [],
      });
      setModelErrors({
        tokenrouter: data.modelErrors?.tokenrouter || null,
        openrouter: data.modelErrors?.openrouter || null,
      });
      setKeyWarnings(data.keyWarnings || []);
      applyProviderKeys(data.providerKeys);
      if (data.settings) applySettings(data.settings);
    } catch {
      toastError("Could not load AI settings");
    } finally {
      setLoading(false);
    }
  };

  // Lightweight background refresh for remaining days and expiry warnings.
  // Does not touch unsaved form inputs.
  const refreshKeyStatus = async () => {
    try {
      const res = await fetch("/api/ai-settings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.providerKeys) setProviderKeys(data.providerKeys);
      if (Array.isArray(data.keyWarnings)) setKeyWarnings(data.keyWarnings);
    } catch {
      // Non-critical background refresh.
    }
  };

  useEffect(() => {
    void Promise.resolve().then(load);
    const onFocus = () => {
      void refreshKeyStatus();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refreshKeyStatus();
    };
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void refreshKeyStatus();
    }, 60_000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshModels = async () => {
    setRefreshingModels(true);
    try {
      const res = await fetch("/api/ai-settings/models", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to refresh models");
      setModels({
        tokenrouter: data.models?.tokenrouter || [],
        openrouter: data.models?.openrouter || [],
      });
      setModelErrors({
        tokenrouter: data.errors?.tokenrouter || null,
        openrouter: data.errors?.openrouter || null,
      });
      success("Models refreshed", "TokenRouter and OpenRouter model lists were updated.");
    } catch (e) {
      toastError(
        "Could not refresh models",
        e instanceof Error ? e.message : "Please try again."
      );
    } finally {
      setRefreshingModels(false);
    }
  };

  const setProviderBusy = (
    provider: ProviderId,
    value: "test" | "update" | "expiry" | null
  ) => {
    setKeyBusy((prev) => ({ ...prev, [provider]: value }));
  };

  const applyProviderState = (provider: ProviderId, state?: ProviderKeyState) => {
    if (!state) return;
    setProviderKeys((prev) => (prev ? { ...prev, [provider]: state } : prev));
    setExpiryInputs((prev) => ({
      ...prev,
      [provider]: state.expiresAtDate || "",
    }));
  };

  const handleTest = async (provider: ProviderId) => {
    setProviderBusy(provider, "test");
    setTestResults((prev) => ({ ...prev, [provider]: null }));
    try {
      const model = provider === "tokenrouter" ? primaryModel : fallbackModel;
      const res = await fetch("/api/ai-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data.state) applyProviderState(provider, data.state);
        throw new Error(data.error || `${provider} connection test failed.`);
      }
      const msg =
        data.message ||
        `Connected to ${provider === "tokenrouter" ? "TokenRouter" : "OpenRouter"} (${data.model || model}).`;
      setTestResults((prev) => ({ ...prev, [provider]: { ok: true, message: msg } }));
      applyProviderState(provider, data.state);
      success(
        `${provider === "tokenrouter" ? "TokenRouter" : "OpenRouter"} connected`,
        msg
      );
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : `Network error while testing ${provider}.`;
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, message: msg },
      }));
      toastError(
        `${provider === "tokenrouter" ? "TokenRouter" : "OpenRouter"} test failed`,
        msg
      );
    } finally {
      setProviderBusy(provider, null);
    }
  };

  const handleUpdateKey = async (provider: ProviderId) => {
    const apiKey = keyInputs[provider].trim();
    if (!apiKey) {
      toastError("New API key required", "Paste the new key before updating.");
      return;
    }
    setProviderBusy(provider, "update");
    setTestResults((prev) => ({ ...prev, [provider]: null }));
    try {
      const expiry = expiryInputs[provider].trim();
      const res = await fetch("/api/ai-settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          provider,
          apiKey,
          ...(expiry ? { expiresAt: expiry } : { validityDays: 30 }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(
          data.error ||
            "The new API key failed validation. The existing key was not changed."
        );
      }
      applyProviderState(provider, data.state);
      setKeyInputs((prev) => ({ ...prev, [provider]: "" }));
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          ok: true,
          message:
            data.test?.message ||
            "New key validated and saved. It is active immediately.",
        },
      }));
      success(
        `${provider === "tokenrouter" ? "TokenRouter" : "OpenRouter"} API key updated`,
        "The new key passed validation, was encrypted in MongoDB, and is active immediately."
      );
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "API key update failed.";
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, message: msg },
      }));
      toastError("API key update rejected", msg);
    } finally {
      setProviderBusy(provider, null);
    }
  };

  const handleSaveExpiry = async (provider: ProviderId) => {
    setProviderBusy(provider, "expiry");
    try {
      const expiry = expiryInputs[provider].trim();
      const res = await fetch("/api/ai-settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "expiry",
          provider,
          expiresAt: expiry || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not save expiry reminder.");
      }
      applyProviderState(provider, data.state);
      success(
        "Expiry reminder saved",
        "This is a local reminder only and does not extend actual key validity."
      );
      await load();
    } catch (e) {
      toastError(
        "Could not save expiry reminder",
        e instanceof Error ? e.message : "Please try again."
      );
    } finally {
      setProviderBusy(provider, null);
    }
  };

  const handleThirtyDayReminder = async (provider: ProviderId) => {
    setProviderBusy(provider, "expiry");
    try {
      const res = await fetch("/api/ai-settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "expiry", provider, validityDays: 30 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not save 30-day reminder.");
      }
      applyProviderState(provider, data.state);
      success(
        "30-day reminder set",
        "This is a local reminder only; it does not extend actual key validity."
      );
      await load();
    } catch (e) {
      toastError(
        "Could not set 30-day reminder",
        e instanceof Error ? e.message : "Please try again."
      );
    } finally {
      setProviderBusy(provider, null);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/ai-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryTextProvider: "tokenrouter",
          primaryTextModel: primaryModel,
          textModel: primaryModel,
          fallbackTextProvider: "openrouter",
          fallbackTextModel: fallbackModel,
          allowPaidModels,
          imageModel,
          writingTone,
          captionLength,
          hashtagCount: Number(hashtagCount),
          imageStyle,
          imageWidth: Number(imageWidth),
          imageHeight: Number(imageHeight),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Save failed");
      if (data.settings) applySettings(data.settings);
      success(
        "Settings saved",
        "TokenRouter primary and OpenRouter fallback configuration updated."
      );
      await load();
    } catch (e) {
      toastError(
        "Could not save settings",
        e instanceof Error ? e.message : "Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title="AI Settings"
        description="Manage encrypted provider keys, TokenRouter primary generation, OpenRouter fallback, model policy, and image aesthetics."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshModels}
            disabled={refreshingModels || loading}
          >
            <RefreshCw className={`size-4 ${refreshingModels ? "animate-spin" : ""}`} />
            {refreshingModels ? "Refreshing..." : "Refresh models"}
          </Button>
        }
      />

      {keyWarnings.length > 0 && (
        <div className="space-y-2">
          {keyWarnings.map((warning) => (
            <div
              key={`${warning.provider}-${warning.level}`}
              className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${warningClasses(warning.level)}`}
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold">{warning.title}</p>
                <p className="leading-relaxed opacity-90">{warning.message}</p>
                <p className="leading-relaxed opacity-80">{warning.notice}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {PROVIDERS.map((provider) => {
        const state = providerKeys?.[provider.id];
        const busy = keyBusy[provider.id];
        const testResult = testResults[provider.id];
        return (
          <Card key={provider.id}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-ink-3" />
                <CardTitle>
                  {provider.label} API Key
                  <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-ink-3 ring-1 ring-line">
                    {provider.role}
                  </span>
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                {loading ? (
                  <Skeleton className="h-5 w-24 rounded-full" />
                ) : (
                  <StatusBadge status={keyStatusLabel(state)} />
                )}
                {state?.configured && (
                  <span className="rounded-md bg-canvas/60 px-2 py-1 font-mono text-[10px] text-ink-3 ring-1 ring-line">
                    {state.maskedKey || "configured"}
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <p className="text-[11px] leading-relaxed text-ink-3">
                {provider.description}
              </p>

              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1 rounded-lg bg-canvas/50 p-3.5 text-xs ring-1 ring-line">
                      <p className="text-ink-3">Provider endpoint</p>
                      <p className="font-medium text-ink">{provider.label}</p>
                      <p className="break-all font-mono text-[10px] text-ink-3">
                        {state?.baseUrl || "-"}
                      </p>
                      <p className="pt-1 text-[10px] text-ink-3">
                        Source: {keySourceLabel(state)}
                      </p>
                    </div>
                    <div className="space-y-1 rounded-lg bg-canvas/50 p-3.5 text-xs ring-1 ring-line">
                      <p className="text-ink-3">Key status</p>
                      <p
                        className={`font-medium ${
                          state?.configured ? "text-success" : "text-danger"
                        }`}
                      >
                        {state?.configured
                          ? "API key configured"
                          : `${provider.label} API key is not configured`}
                      </p>
                      <p className="text-[10px] text-ink-3">
                        {state?.encryptedInDatabase
                          ? "Encrypted in MongoDB with AES-256-GCM."
                          : state?.source === "environment"
                          ? `Using ${state.envKey} from the environment. Save a key in the UI to store it encrypted in MongoDB.`
                          : "No key is stored."}
                      </p>
                      {state?.storageError && (
                        <p className="pt-1 text-[10px] text-danger">
                          {state.storageError}
                        </p>
                      )}
                      {!state?.encryptionConfigured && (
                        <p className="pt-1 text-[10px] text-warning">
                          TOKEN_ENCRYPTION_KEY is not configured. New keys cannot be
                          stored securely until it is set.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 text-[11px] sm:grid-cols-4">
                    <InfoTile
                      label="Created"
                      value={
                        state?.createdAtLabel ||
                        (state?.source === "environment"
                          ? "Environment key"
                          : "Not recorded")
                      }
                    />
                    <InfoTile
                      label="Expiry reminder"
                      value={state?.expiresAtLabel || "Not set"}
                    />
                    <InfoTile
                      label="Remaining days"
                      value={
                        state?.remainingDays === null ||
                        state?.remainingDays === undefined
                          ? "Not set"
                          : state.remainingDays < 0
                          ? `Expired ${Math.abs(state.remainingDays)} day${
                              Math.abs(state.remainingDays) === 1 ? "" : "s"
                            } ago`
                          : `${state.remainingDays} day${
                              state.remainingDays === 1 ? "" : "s"
                            }`
                      }
                    />
                    <InfoTile
                      label="Last test"
                      value={
                        state?.lastTestedAtLabel
                          ? `${state.lastTestedAtLabel}${
                              state.lastTestStatus
                                ? ` (${state.lastTestStatus})`
                                : ""
                            }`
                          : "Never tested"
                      }
                    />
                  </div>

                  {state?.lastTestMessage && (
                    <p
                      className={`rounded-lg px-3 py-2 text-[11px] ring-1 ${
                        state.lastTestStatus === "success"
                          ? "bg-success/10 text-success ring-success/25"
                          : "bg-danger/10 text-danger ring-danger/25"
                      }`}
                    >
                      <span className="font-medium">Last test:</span>{" "}
                      {state.lastTestMessage}
                    </p>
                  )}

                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${provider.id}-new-key`}>
                        New API key
                      </Label>
                      <Input
                        id={`${provider.id}-new-key`}
                        type="password"
                        autoComplete="new-password"
                        value={keyInputs[provider.id]}
                        onChange={(e) =>
                          setKeyInputs((prev) => ({
                            ...prev,
                            [provider.id]: e.target.value,
                          }))
                        }
                        placeholder={`Paste a new ${provider.label} API key`}
                        className="font-mono text-xs"
                      />
                      <p className="text-[10px] text-ink-3">
                        The new key is tested against {provider.label} before it
                        replaces the working key. Existing keys are never overwritten
                        on a failed validation.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleUpdateKey(provider.id)}
                        disabled={busy !== null || !keyInputs[provider.id].trim()}
                      >
                        {busy === "update" ? (
                          <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
                        ) : (
                          <ShieldCheck className="size-4" />
                        )}
                        {busy === "update" ? "Validating..." : "Update API Key"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleTest(provider.id)}
                        disabled={busy !== null || !state?.configured}
                      >
                        {busy === "test" ? (
                          <span className="size-3.5 animate-spin rounded-full border-2 border-ink/30 border-t-ink" />
                        ) : (
                          <Zap className="size-4" />
                        )}
                        {busy === "test" ? "Testing..." : "Test Connection"}
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${provider.id}-expiry`}>
                        Expiry reminder date (Asia/Colombo)
                      </Label>
                      <Input
                        id={`${provider.id}-expiry`}
                        type="date"
                        value={expiryInputs[provider.id]}
                        onChange={(e) =>
                          setExpiryInputs((prev) => ({
                            ...prev,
                            [provider.id]: e.target.value,
                          }))
                        }
                      />
                      <p className="text-[10px] text-ink-3">
                        Used only for 7/3/1-day and expired warnings. It does not
                        change actual {provider.label} key validity.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSaveExpiry(provider.id)}
                        disabled={busy !== null}
                      >
                        <CalendarClock className="size-4" />
                        Save expiry
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleThirtyDayReminder(provider.id)}
                        disabled={busy !== null}
                      >
                        Set 30-day reminder
                      </Button>
                    </div>
                  </div>

                  {testResult && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs ring-1 ${
                        testResult.ok
                          ? "bg-success/10 text-success ring-success/25"
                          : "bg-danger/10 text-danger ring-danger/25"
                      }`}
                    >
                      <span className="font-medium">{provider.label}:</span>{" "}
                      {testResult.message}
                    </p>
                  )}

                  <div className="space-y-2 rounded-lg bg-canvas/50 p-3 text-[11px] leading-relaxed text-ink-3 ring-1 ring-line">
                    <p>
                      <span className="font-medium text-ink-2">IP Allowlist:</span>{" "}
                      {state?.ipAllowlistNotice ||
                        (provider.id === "tokenrouter"
                          ? "TokenRouter IP Allowlist is managed in the TokenRouter Console. Updating or rotating the API key does not renew IP Allowlist validity. If your server IP changes, update the allowlist in the TokenRouter Console."
                          : "OpenRouter is used as a fallback only. Check OpenRouter account/key restrictions in the OpenRouter dashboard if requests are rejected.")}
                    </p>
                    <p>
                      <span className="font-medium text-ink-2">Key validity:</span>{" "}
                      {state?.keyValidityNotice ||
                        "The local expiry date is a reminder only; it does not extend or change actual provider key validity."}
                    </p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-ink-3" />
            <CardTitle>Text generation model policy</CardTitle>
          </div>
          <StatusBadge status={allowPaidModels ? "Warning" : "Free models"} />
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <ModelField
                  provider="tokenrouter"
                  label="Primary model (TokenRouter)"
                  value={primaryModel}
                  onChange={setPrimaryModel}
                  models={models.tokenrouter}
                  modelError={modelErrors.tokenrouter}
                  defaultModel={DEFAULT_TOKENROUTER_MODEL}
                  hint="Always attempted first."
                />
                <ModelField
                  provider="openrouter"
                  label="Fallback model (OpenRouter)"
                  value={fallbackModel}
                  onChange={setFallbackModel}
                  models={models.openrouter}
                  modelError={modelErrors.openrouter}
                  defaultModel={DEFAULT_OPENROUTER_MODEL}
                  hint="Used only when TokenRouter fails."
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-lg bg-canvas/50 p-3 text-xs ring-1 ring-line">
                <input
                  type="checkbox"
                  checked={allowPaidModels}
                  onChange={(e) => setAllowPaidModels(e.target.checked)}
                  className="mt-0.5 size-4 accent-cyan-400"
                />
                <span className="space-y-0.5">
                  <span className="block font-medium text-ink">
                    Allow paid text models
                  </span>
                  <span className="block text-[11px] leading-relaxed text-ink-3">
                    Disabled by default. When disabled, only explicitly free model
                    IDs are allowed. Enabling this permits paid model IDs and may
                    incur provider charges.
                  </span>
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
                <p className="text-[11px] text-ink-3">
                  OpenRouter is never selected as primary. Every generation tries
                  TokenRouter first; fallback is activated only on failure.
                </p>
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  {saving ? "Saving..." : "Save configuration"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-line/70 pb-3">
          <CardTitle>Content & image settings</CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Image model (Cloudflare, separate)" htmlFor="image-model">
                  <Input
                    id="image-model"
                    value={imageModel}
                    onChange={(e) => setImageModel(e.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>
                <Field label="Caption length" htmlFor="caption-length">
                  <Select
                    value={captionLength}
                    onValueChange={(v) =>
                      setCaptionLength((v as CaptionLength) ?? "medium")
                    }
                  >
                    <SelectTrigger id="caption-length" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="short">Short (60-110 words)</SelectItem>
                      <SelectItem value="medium">Medium (110-170 words)</SelectItem>
                      <SelectItem value="long">Long (180-260 words)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Writing tone" htmlFor="writing-tone">
                  <Input
                    id="writing-tone"
                    value={writingTone}
                    onChange={(e) => setWritingTone(e.target.value)}
                    placeholder="e.g. Professional, concise, and technically accurate"
                  />
                </Field>
                <Field label="Hashtag count" htmlFor="hashtag-count">
                  <Input
                    id="hashtag-count"
                    type="number"
                    min={1}
                    max={15}
                    value={hashtagCount}
                    onChange={(e) => setHashtagCount(Number(e.target.value))}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Image width" htmlFor="image-width">
                  <Input
                    id="image-width"
                    type="number"
                    min={256}
                    max={1920}
                    step={8}
                    value={imageWidth}
                    onChange={(e) => setImageWidth(Number(e.target.value))}
                  />
                </Field>
                <Field label="Image height" htmlFor="image-height">
                  <Input
                    id="image-height"
                    type="number"
                    min={256}
                    max={1920}
                    step={8}
                    value={imageHeight}
                    onChange={(e) => setImageHeight(Number(e.target.value))}
                  />
                </Field>
              </div>
              <div>
                <Field label="Image style directive" htmlFor="image-style">
                  <Textarea
                    id="image-style"
                    rows={3}
                    value={imageStyle}
                    onChange={(e) => setImageStyle(e.target.value)}
                  />
                </Field>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  Images are generated with Cloudflare Workers AI (separate from
                  TokenRouter text generation). The title is composited after
                  generation.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-4">
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  {saving ? "Saving..." : "Save configuration"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-line/70 pb-3">
          <CardTitle>Text generation usage & error history</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {loading ? (
            <Skeleton className="h-24 w-full" />
          ) : usage.length === 0 ? (
            <p className="text-sm text-ink-3">
              No text generation requests logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-ink-3">
                  <tr className="border-b border-line/70">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">Primary</th>
                    <th className="py-2 pr-3 font-medium">Actual</th>
                    <th className="py-2 pr-3 font-medium">Model</th>
                    <th className="py-2 pr-3 font-medium">Op</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Duration</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={u.id} className="border-b border-line/40 align-top">
                      <td className="whitespace-nowrap py-2 pr-3 text-ink-3">
                        {new Date(u.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 text-ink-2">{u.primaryProvider || "tokenrouter"}</td>
                      <td className="py-2 pr-3 text-ink-2">
                        {u.provider}
                        {u.usedFallback && (
                          <span className="ml-1 rounded bg-warning/10 px-1 py-0.5 text-[10px] text-warning ring-1 ring-warning/20">
                            fallback
                          </span>
                        )}
                      </td>
                      <td className="max-w-[220px] truncate py-2 pr-3 font-mono text-ink-2" title={u.model}>
                        {u.model || u.requestedModel || "-"}
                      </td>
                      <td className="py-2 pr-3 text-ink-2">{u.operation}</td>
                      <td className="py-2 pr-3">
                        <span className={u.status === "success" ? "text-success" : "text-danger"}>
                          {u.status}
                        </span>
                        {u.statusCode ? (
                          <span className="text-ink-3"> ({u.statusCode})</span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 text-ink-3">{u.durationMs}ms</td>
                      <td
                        className="max-w-[280px] truncate py-2 text-ink-3"
                        title={
                          u.errorMessage ||
                          u.primaryFailureReason ||
                          u.errorType ||
                          ""
                        }
                      >
                        {u.errorMessage ||
                          u.primaryFailureReason ||
                          u.errorType ||
                          "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-canvas/50 p-3 ring-1 ring-line">
      <p className="text-ink-3">{label}</p>
      <p className="mt-1 font-medium text-ink-2">{value}</p>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ModelField({
  provider,
  label,
  value,
  onChange,
  models,
  modelError,
  defaultModel,
  hint,
}: {
  provider: ProviderId;
  label: string;
  value: string;
  onChange: (value: string) => void;
  models: ModelInfo[];
  modelError: string | null;
  defaultModel: string;
  hint: string;
}) {
  const available = models.filter((m) => m.available);
  const isListed = available.some((m) => m.id === value);
  const selected = available.find((m) => m.id === value);
  return (
    <div className="space-y-2">
      <Label htmlFor={`${provider}-model`}>{label}</Label>
      <Select
        value={isListed ? value : "__custom__"}
        onValueChange={(v) => {
          if (v && v !== "__custom__") onChange(v);
        }}
      >
        <SelectTrigger id={`${provider}-model`} className="w-full">
          <SelectValue placeholder={`Select a ${provider} model`} />
        </SelectTrigger>
        <SelectContent>
          {available.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              <span className="font-mono text-xs">{m.id}</span>
              {m.isFree && (
                <span className="ml-2 text-[10px] text-success">[free]</span>
              )}
            </SelectItem>
          ))}
          <SelectItem value="__custom__">Custom model ID (type below)</SelectItem>
        </SelectContent>
      </Select>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono text-xs"
        placeholder={defaultModel}
      />
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
        <span>
          Selected: <span className="font-mono">{value || defaultModel}</span>
        </span>
        {selected?.isFree && <span className="text-success">Free</span>}
        {selected && !selected.isFree && (
          <span className="text-warning">Not marked free</span>
        )}
        <span className="text-ink-3">- {hint}</span>
      </div>
      {modelError && (
        <p className="text-[11px] text-danger">Model list error: {modelError}</p>
      )}
    </div>
  );
}
