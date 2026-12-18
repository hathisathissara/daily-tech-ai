"use client";

import { useEffect, useState } from "react";
import { Save, SlidersHorizontal, Zap } from "lucide-react";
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

export default function AISettingsPage() {
  const { success, error: toastError } = useToast();
  const [loading, setLoading] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiQuotaStatus, setGeminiQuotaStatus] = useState<
    "ok" | "limited" | "exceeded"
  >("ok");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [textModel, setTextModel] = useState("gemini-3.5-flash-lite");
  const [imageModel, setImageModel] = useState(
    "@cf/black-forest-labs/flux-2-klein-4b"
  );
  const [writingTone, setWritingTone] = useState("");
  const [captionLength, setCaptionLength] = useState<CaptionLength>("medium");
  const [hashtagCount, setHashtagCount] = useState(5);
  const [imageStyle, setImageStyle] = useState("");
  const [imageWidth, setImageWidth] = useState(1080);
  const [imageHeight, setImageHeight] = useState(1350);
  const [useWebResearch, setUseWebResearch] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/ai-settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) throw new Error("Fetch failed");
        setGeminiConfigured(Boolean(data.geminiConfigured));
        if (data.geminiQuota?.status) {
          setGeminiQuotaStatus(data.geminiQuota.status);
        }
        if (data.settings) {
          setTextModel(data.settings.textModel);
          setImageModel(data.settings.imageModel);
          setWritingTone(data.settings.writingTone);
          setCaptionLength(data.settings.captionLength);
          setHashtagCount(data.settings.hashtagCount);
          setImageStyle(data.settings.imageStyle);
          setImageWidth(data.settings.imageWidth ?? 1080);
          setImageHeight(data.settings.imageHeight ?? 1350);
          setUseWebResearch(data.settings.useWebResearch);
        }
      })
      .catch(() => toastError("Could not load AI settings"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/ai-settings/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const msg = data.error || "Gemini connection test failed.";
        setTestResult({ ok: false, message: msg });
        toastError("Gemini connection failed", msg);
      } else {
        const msg = data.message || "Connected to Gemini.";
        setTestResult({ ok: true, message: msg });
        setGeminiQuotaStatus("ok");
        success("Gemini connected", msg);
      }
    } catch {
      const msg = "Network error while testing Gemini connection.";
      setTestResult({ ok: false, message: msg });
      toastError("Connection test failed", msg);
    } finally {
      setTesting(false);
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
          textModel,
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
      if (!res.ok) throw new Error("Save failed");
      success("Settings saved", "AI configuration updated successfully.");
    } catch {
      toastError("Could not save settings", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="AI Settings"
        description="Configure models, research grounding, tone, and image aesthetics."
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-ink-3" />
            <CardTitle>Gemini configuration</CardTitle>
          </div>
          {loading ? (
            <Skeleton className="h-5 w-24 rounded-full" />
          ) : (
            <StatusBadge
              status={
                !geminiConfigured
                  ? "Not Configured"
                  : geminiQuotaStatus === "exceeded"
                    ? "Quota Exceeded"
                    : "Operational"
              }
            />
          )}
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-5">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Gemini text model" htmlFor="text-model">
                  <Input
                    id="text-model"
                    value={textModel}
                    onChange={(event) => setTextModel(event.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>
                <Field label="Image model" htmlFor="image-model">
                  <Input
                    id="image-model"
                    value={imageModel}
                    onChange={(event) => setImageModel(event.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Caption length" htmlFor="caption-length">
                  <Select
                    value={captionLength}
                    onValueChange={(value) =>
                      setCaptionLength((value as CaptionLength) ?? "medium")
                    }
                  >
                    <SelectTrigger id="caption-length" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="short">Short (60–110 words)</SelectItem>
                      <SelectItem value="medium">Medium (110–170 words)</SelectItem>
                      <SelectItem value="long">Long (180–260 words)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Hashtag count" htmlFor="hashtag-count">
                  <Input
                    id="hashtag-count"
                    type="number"
                    min={1}
                    max={15}
                    value={hashtagCount}
                    onChange={(event) => setHashtagCount(Number(event.target.value))}
                  />
                </Field>
              </div>

              <Field label="Writing tone" htmlFor="writing-tone">
                <Input
                  id="writing-tone"
                  value={writingTone}
                  onChange={(event) => setWritingTone(event.target.value)}
                  placeholder="e.g. Professional, concise, and technically accurate"
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Image width" htmlFor="image-width">
                  <Input
                    id="image-width"
                    type="number"
                    min={256}
                    max={1920}
                    step={8}
                    value={imageWidth}
                    onChange={(event) => setImageWidth(Number(event.target.value))}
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
                    onChange={(event) => setImageHeight(Number(event.target.value))}
                  />
                </Field>
              </div>

              <Field label="Image style directive" htmlFor="image-style">
                <Textarea
                  id="image-style"
                  rows={3}
                  value={imageStyle}
                  onChange={(event) => setImageStyle(event.target.value)}
                />
              </Field>
              <p className="text-[11px] leading-relaxed text-ink-3">
                Images are generated with the existing Cloudflare Workers AI
                credentials. The model renders a text-free background; the exact
                post title is composited afterwards. Dimensions must be between
                256 and 1920 pixels.
              </p>

              <div className="flex items-center justify-between gap-4 rounded-lg bg-canvas/50 p-3.5 ring-1 ring-line">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    Web research grounding
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">
                    Ground posts in live verified sources with automatic
                    evergreen fallback.
                  </p>
                </div>
                <Switch
                  checked={useWebResearch}
                  onCheckedChange={setUseWebResearch}
                  aria-label="Enable web research"
                />
              </div>

              {testResult && (
                <p
                  className={`rounded-lg px-3 py-2 text-xs ring-1 ${
                    testResult.ok
                      ? "bg-success/10 text-success ring-success/25"
                      : "bg-danger/10 text-danger ring-danger/25"
                  }`}
                >
                  {testResult.message}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={testing || !geminiConfigured}
                  onClick={handleTestConnection}
                >
                  {testing ? (
                    <span className="size-3.5 animate-spin rounded-full border-2 border-ink/30 border-t-ink" />
                  ) : (
                    <Zap className="size-4" />
                  )}
                  {testing ? "Testing..." : "Test Gemini connection"}
                </Button>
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
