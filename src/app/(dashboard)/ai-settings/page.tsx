"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Save, SlidersHorizontal, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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

type CaptionLength = "short" | "medium" | "long";
type Provider = "gemini" | "groq" | "openrouter";
type FallbackProvider = Provider | "none";
type ProviderInfo = { id: Provider; label: string; envKey: string; configured: boolean };
type UsageRow = { id: string; provider: string; model: string; operation: string; status: string; durationMs: number; statusCode: number | null; errorType: string; errorMessage: string; usedFallback: boolean; fallbackFrom: string | null; createdAt: string; };
type ModelInfo = { id: string; label: string; provider: Provider; contextLength?: number | null; pricingPrompt?: number | null; pricingCompletion?: number | null; isFree?: boolean; available: boolean; note?: string };

const PROVIDER_DEFAULTS: Record<Provider, string> = {
  gemini: "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-120b",
  openrouter: "openrouter/free",
};

function priceLabel(m: ModelInfo) {
  if (m.provider === "openrouter") {
    if (m.isFree) return "free";
    if (m.pricingPrompt != null || m.pricingCompletion != null) return `paid (prompt $${m.pricingPrompt ?? "?"} / completion $${m.pricingCompletion ?? "?"})`;
    return "paid";
  }
  if (m.provider === "groq") return "account-dependent (not assumed free)";
  return "account-dependent";
}

export default function AISettingsPage() {
  const { success, error: toastError } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [models, setModels] = useState<Record<Provider, ModelInfo[]>>({ gemini: [], groq: [], openrouter: [] });
  const [modelErrors, setModelErrors] = useState<Record<Provider, string | null>>({ gemini: null, groq: null, openrouter: null });

  const [primaryProvider, setPrimaryProvider] = useState<Provider>("openrouter");
  const [primaryModel, setPrimaryModel] = useState(PROVIDER_DEFAULTS.openrouter);
  const [fallbackProvider, setFallbackProvider] = useState<FallbackProvider>("none");
  const [fallbackModel, setFallbackModel] = useState("");
  const [enableFallback, setEnableFallback] = useState(false);

  const [imageModel, setImageModel] = useState("@cf/black-forest-labs/flux-2-klein-4b");
  const [writingTone, setWritingTone] = useState("");
  const [captionLength, setCaptionLength] = useState<CaptionLength>("medium");
  const [hashtagCount, setHashtagCount] = useState(5);
  const [imageStyle, setImageStyle] = useState("");
  const [imageWidth, setImageWidth] = useState(1080);
  const [imageHeight, setImageHeight] = useState(1350);
  const [useWebResearch, setUseWebResearch] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testResult, setTestResult] = useState<{ provider: string; ok: boolean; message: string } | null>(null);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch("/api/ai-settings");
      const data = res.ok ? await res.json() : null;
      if (!data) throw new Error("Fetch failed");
      setProviders(data.providers || []);
      setUsage(data.providerUsage || []);
      if (data.models) setModels(data.models);
      if (data.modelErrors) setModelErrors(data.modelErrors);
      if (data.settings) {
        const s = data.settings;
        setPrimaryProvider(s.primaryTextProvider || "openrouter");
        setPrimaryModel(s.primaryTextModel || PROVIDER_DEFAULTS.openrouter);
        setFallbackProvider(s.fallbackTextProvider || "none");
        setFallbackModel(s.fallbackTextModel || "");
        setEnableFallback(Boolean(s.enableFallback));
        setImageModel(s.imageModel || "@cf/black-forest-labs/flux-2-klein-4b");
        setWritingTone(s.writingTone ?? "");
        setCaptionLength(s.captionLength || "medium");
        setHashtagCount(s.hashtagCount ?? 5);
        setImageStyle(s.imageStyle ?? "");
        setImageWidth(s.imageWidth ?? 1080);
        setImageHeight(s.imageHeight ?? 1350);
        setUseWebResearch(s.useWebResearch ?? true);
      }
    } catch {
      toastError("Could not load AI settings");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void (async () => { await load(); })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshModels = async () => {
    setRefreshingModels(true);
    try {
      const res = await fetch("/api/ai-settings/models");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to refresh models");
      setModels(data.models || { gemini: [], groq: [], openrouter: [] });
      setModelErrors(data.errors || { gemini: null, groq: null, openrouter: null });
      success("Models refreshed", "Available provider models were updated.");
    } catch (e) {
      toastError("Could not refresh models", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setRefreshingModels(false);
    }
  };

  const providerInfo = (id: Provider | "none") => providers.find((p) => p.id === id);
  const openRouterFreeModels = useMemo(() => (models.openrouter || []).filter((m) => m.isFree), [models.openrouter]);
  const noFreeOpenRouter = (models.openrouter || []).length > 0 && openRouterFreeModels.length === 0;

  const modelOptionsFor = (provider: Provider) => (models[provider] || []).filter((m) => m.available);

  const handleTestConnection = async (provider: Provider) => {
    const model = provider === primaryProvider ? primaryModel : provider === fallbackProvider ? (fallbackModel || PROVIDER_DEFAULTS[provider]) : PROVIDER_DEFAULTS[provider];
    setTestingProvider(provider);
    setTestResult(null);
    try {
      const res = await fetch("/api/ai-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model }),
      });
      const data = await res.json();
      const msg = data.message || data.error || (data.ok ? "Connected." : "Connection failed.");
      setTestResult({ provider, ok: Boolean(data.ok), message: msg });
      if (data.ok) success(`${provider} connected`, msg); else toastError(`${provider} test failed`, msg);
      fetch("/api/ai-settings").then(r=>r.ok?r.json():null).then(d=>{ if(d?.providerUsage) setUsage(d.providerUsage); if(d?.providers) setProviders(d.providers); }).catch(()=>{});
    } catch {
      const msg = "Network error while testing provider connection.";
      setTestResult({ provider, ok: false, message: msg });
      toastError("Connection test failed", msg);
    } finally {
      setTestingProvider(null);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (enableFallback && fallbackProvider !== "none" && fallbackProvider === primaryProvider) {
      toastError("Invalid fallback", "Fallback provider must be different from the primary provider.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ai-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryTextProvider: primaryProvider,
          primaryTextModel: primaryModel,
          fallbackTextProvider: fallbackProvider,
          fallbackTextModel: fallbackProvider === "none" ? "" : fallbackModel,
          enableFallback,
          textModel: primaryProvider === "gemini" ? primaryModel : primaryModel,
          imageModel,
          writingTone,
          captionLength,
          hashtagCount: Number(hashtagCount),
          imageStyle,
          imageWidth: Number(imageWidth),
          imageHeight: Number(imageHeight),
          useWebResearch,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Save failed");
      if (data.settings) {
        const s = data.settings;
        setPrimaryProvider(s.primaryTextProvider || "openrouter");
        setPrimaryModel(s.primaryTextModel || PROVIDER_DEFAULTS.openrouter);
        setFallbackProvider(s.fallbackTextProvider || "none");
        setFallbackModel(s.fallbackTextModel || "");
        setEnableFallback(Boolean(s.enableFallback));
        setImageModel(s.imageModel || "@cf/black-forest-labs/flux-2-klein-4b");
        setWritingTone(s.writingTone ?? "");
        setCaptionLength(s.captionLength || "medium");
        setHashtagCount(s.hashtagCount ?? 5);
        setImageStyle(s.imageStyle ?? "");
        setImageWidth(s.imageWidth ?? 1080);
        setImageHeight(s.imageHeight ?? 1350);
        setUseWebResearch(s.useWebResearch ?? true);
      }
      success("Settings saved", "AI provider configuration updated.");
    } catch (e) {
      toastError("Could not save settings", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const renderModelSelect = (provider: Provider, value: string, onChange: (v: string) => void, id: string) => {
    const options = modelOptionsFor(provider);
    return (
      <div className="space-y-2">
        <Select value={options.some((m) => m.id === value) ? value : (value ? "__custom__" : "")} onValueChange={(v) => { if (v === "__custom__") return; onChange(v || ""); }}>
          <SelectTrigger id={id} className="w-full"><SelectValue placeholder={options.length ? "Select an available model" : "No models loaded (use refresh)"} /></SelectTrigger>
          <SelectContent>
            {options.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                <span className="font-mono text-xs">{m.id}</span>
                <span className="ml-2 text-[10px] text-ink-3">{m.isFree ? "[free]" : "[paid/plan]"}</span>
              </SelectItem>
            ))}
            <SelectItem value="__custom__">Custom model ID (type below)</SelectItem>
          </SelectContent>
        </Select>
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" placeholder={PROVIDER_DEFAULTS[provider]} />
        <p className="text-[11px] text-ink-3">Selected: <span className="font-mono">{value || "(none)"}</span></p>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title="AI Settings"
        description="Configure text providers (OpenRouter/Groq/Gemini), validate model availability, and manage fallback safely."
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-ink-3" />
            <CardTitle>Text generation providers</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            {loading ? <Skeleton className="h-5 w-24 rounded-full" /> : <StatusBadge status={providerInfo(primaryProvider)?.configured ? "Connected" : "Not Configured"} />}
            <Button type="button" variant="outline" size="sm" onClick={refreshModels} disabled={refreshingModels || loading}>
              <RefreshCw className={`size-4 ${refreshingModels ? "animate-spin" : ""}`} />{refreshingModels ? "Refreshing..." : "Refresh available models"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-5">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Primary text provider" htmlFor="primary-provider">
                  <Select value={primaryProvider} onValueChange={(v) => { const p = (v as Provider) || "openrouter"; setPrimaryProvider(p); setPrimaryModel(PROVIDER_DEFAULTS[p]); }}>
                    <SelectTrigger id="primary-provider" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="openrouter">OpenRouter (default, free routing supported)</SelectItem>
                      <SelectItem value="groq">Groq (optional, requires accessible model/account)</SelectItem>
                      <SelectItem value="gemini">Gemini (supports web research grounding)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Primary model ID" htmlFor="primary-model">
                  {renderModelSelect(primaryProvider, primaryModel, setPrimaryModel, "primary-model")}
                </Field>
              </div>

              {primaryProvider === "groq" && (
                <p className="rounded-lg bg-warning/10 px-3 py-2 text-[11px] text-warning ring-1 ring-warning/25">
                  Groq model availability depends on your Groq account/API key. <span className="font-medium">openai/gpt-oss-120b</span> is only used when accessible and acceptable for your billing/usage limits. Do not assume it is free.
                </p>
              )}
              {primaryProvider === "openrouter" && noFreeOpenRouter && primaryModel.endsWith(":free") && (
                <p className="rounded-lg bg-danger/10 px-3 py-2 text-[11px] text-danger ring-1 ring-danger/25">
                  No free OpenRouter models are currently available. Choose a paid model explicitly or switch provider. The app will not silently switch to paid models.
                </p>
              )}

              <div className="rounded-lg bg-canvas/50 p-3.5 ring-1 ring-line space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-ink">Automatic fallback (optional)</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">Fallback is used only for retryable failures (429/quota/rate limit, 503/unavailable/capacity, network/timeout). Auth/config/invalid-request errors are reported and not silently swapped. No paid-model auto-switch.</p>
                  </div>
                  <Switch checked={enableFallback} onCheckedChange={setEnableFallback} aria-label="Enable automatic fallback" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fallback provider" htmlFor="fallback-provider">
                    <Select value={fallbackProvider} onValueChange={(v) => { const p = (v as FallbackProvider) || "none"; setFallbackProvider(p); if (p !== "none") setFallbackModel(PROVIDER_DEFAULTS[p]); else setFallbackModel(""); }}>
                      <SelectTrigger id="fallback-provider" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="openrouter">OpenRouter</SelectItem>
                        <SelectItem value="groq">Groq (optional)</SelectItem>
                        <SelectItem value="gemini">Gemini</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Fallback model ID" htmlFor="fallback-model">
                    {fallbackProvider === "none" ? <Input id="fallback-model" value="" disabled placeholder="Select a fallback provider" /> : renderModelSelect(fallbackProvider, fallbackModel, setFallbackModel, "fallback-model")}
                  </Field>
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                {(["openrouter", "groq", "gemini"] as Provider[]).map((p) => {
                  const info = providerInfo(p);
                  const err = modelErrors[p];
                  const list = models[p] || [];
                  return (
                    <div key={p} className="rounded-lg ring-1 ring-line p-3 space-y-2 bg-canvas/30">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium capitalize text-ink">{p}</p>
                        <StatusBadge status={info?.configured ? "Configured" : "Not Configured"} />
                      </div>
                      <p className="text-[11px] text-ink-3 font-mono">{info?.envKey}</p>
                      <p className="text-[11px] text-ink-3">Available models: {list.length}{err ? <span className="text-danger"> (error: {err})</span> : ""}</p>
                      <div className="max-h-28 overflow-auto rounded bg-surface-2/50 p-2 ring-1 ring-line/60">
                        {list.slice(0, 8).map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-2 py-0.5 text-[10px]">
                            <span className="font-mono text-ink-2 truncate" title={m.id}>{m.id}</span>
                            <span className={m.isFree ? "text-success" : "text-warning"}>{priceLabel(m)}</span>
                          </div>
                        ))}
                        {list.length === 0 && <p className="text-[10px] text-ink-3">No models loaded.</p>}
                      </div>
                      <Button type="button" variant="outline" size="sm" disabled={testingProvider !== null || !info?.configured} onClick={() => handleTestConnection(p)}>
                        {testingProvider === p ? <span className="size-3.5 animate-spin rounded-full border-2 border-ink/30 border-t-ink" /> : <Zap className="size-4" />}
                        {testingProvider === p ? "Testing..." : "Test connection"}
                      </Button>
                    </div>
                  );
                })}
              </div>

              {testResult && (
                <p className={`rounded-lg px-3 py-2 text-xs ring-1 ${testResult.ok ? "bg-success/10 text-success ring-success/25" : "bg-danger/10 text-danger ring-danger/25"}`}>
                  <span className="font-medium capitalize">{testResult.provider}:</span> {testResult.message}
                </p>
              )}

              <div className="border-t border-line/70 pt-4">
                <p className="text-sm font-medium text-ink mb-3">Content & image settings</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Image model (Cloudflare, separate)" htmlFor="image-model">
                    <Input id="image-model" value={imageModel} onChange={(e) => setImageModel(e.target.value)} className="font-mono text-xs" />
                  </Field>
                  <Field label="Caption length" htmlFor="caption-length">
                    <Select value={captionLength} onValueChange={(v) => setCaptionLength((v as CaptionLength) ?? "medium")}>
                      <SelectTrigger id="caption-length" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="short">Short (60-110 words)</SelectItem>
                        <SelectItem value="medium">Medium (110-170 words)</SelectItem>
                        <SelectItem value="long">Long (180-260 words)</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 mt-4">
                  <Field label="Writing tone" htmlFor="writing-tone">
                    <Input id="writing-tone" value={writingTone} onChange={(e) => setWritingTone(e.target.value)} placeholder="e.g. Professional, concise, and technically accurate" />
                  </Field>
                  <Field label="Hashtag count" htmlFor="hashtag-count">
                    <Input id="hashtag-count" type="number" min={1} max={15} value={hashtagCount} onChange={(e) => setHashtagCount(Number(e.target.value))} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 mt-4">
                  <Field label="Image width" htmlFor="image-width">
                    <Input id="image-width" type="number" min={256} max={1920} step={8} value={imageWidth} onChange={(e) => setImageWidth(Number(e.target.value))} />
                  </Field>
                  <Field label="Image height" htmlFor="image-height">
                    <Input id="image-height" type="number" min={256} max={1920} step={8} value={imageHeight} onChange={(e) => setImageHeight(Number(e.target.value))} />
                  </Field>
                </div>
                <div className="mt-4">
                  <Field label="Image style directive" htmlFor="image-style">
                    <Textarea id="image-style" rows={3} value={imageStyle} onChange={(e) => setImageStyle(e.target.value)} />
                  </Field>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">Images are generated with Cloudflare Workers AI (separate from text providers). The title is composited after generation.</p>
                <div className="mt-4 flex items-center justify-between gap-4 rounded-lg bg-canvas/50 p-3.5 ring-1 ring-line">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">Web research grounding (Gemini)</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">When Gemini is the primary provider, uses Google Search grounding. For Groq/OpenRouter primary, this is skipped (no fake grounding) and generation uses evergreen/context prompts.</p>
                  </div>
                  <Switch checked={useWebResearch} onCheckedChange={setUseWebResearch} aria-label="Enable web research" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 pt-4">
                <Button type="submit" disabled={saving}>
                  {saving ? <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" /> : <Save className="size-4" />}
                  {saving ? "Saving..." : "Save configuration"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-line/70 pb-3">
          <CardTitle>Provider usage & error history</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {loading ? <Skeleton className="h-24 w-full" /> : usage.length === 0 ? (
            <p className="text-sm text-ink-3">No text-generation requests logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-ink-3">
                  <tr className="border-b border-line/70">
                    <th className="py-2 pr-3 font-medium">Time</th>
                    <th className="py-2 pr-3 font-medium">Provider/Model</th>
                    <th className="py-2 pr-3 font-medium">Op</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Duration</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={u.id} className="border-b border-line/40 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-ink-3">{new Date(u.createdAt).toLocaleString()}</td>
                      <td className="py-2 pr-3 font-mono text-ink-2">{u.provider}/{u.model || "-"}</td>
                      <td className="py-2 pr-3 text-ink-2">{u.operation}{u.usedFallback ? <span className="ml-1 text-warning">(fallback)</span> : ""}</td>
                      <td className="py-2 pr-3"><span className={u.status === "success" ? "text-success" : "text-danger"}>{u.status}</span>{u.statusCode ? <span className="text-ink-3"> ({u.statusCode})</span> : null}</td>
                      <td className="py-2 pr-3 text-ink-3">{u.durationMs}ms</td>
                      <td className="py-2 text-ink-3 max-w-[280px] truncate" title={u.errorMessage || u.errorType || ""}>{u.errorMessage || u.errorType || (u.fallbackFrom ? `fallback from ${u.fallbackFrom}` : "-")}</td>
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
