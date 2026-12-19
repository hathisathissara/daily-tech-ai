"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "./StatusBadge";
import type { AIEngineStatusPreview } from "@/types/dashboard";
import {
  GENERATION_CHANNEL_NAME,
  GENERATION_EVENT_KEY,
  GENERATION_EVENT_NAME,
} from "@/lib/generation-events";

export function AIEngineCard({ initial }: { initial: AIEngineStatusPreview }) {
  const [polled, setPolled] = useState<AIEngineStatusPreview | null>(null);
  const engine = polled ?? initial;

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const res = await fetch("/api/dashboard/stats", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.aiEngine) setPolled(data.aiEngine as AIEngineStatusPreview);
      } catch {
        // Dashboard refresh failures should never break the card.
      }
    };
    const interval = setInterval(refresh, 10_000);
    const onFocus = () => { void refresh(); };
    const onVisibility = () => { if (document.visibilityState === "visible") void refresh(); };
    const onGenerationEvent = () => { void refresh(); };
    const onStorage = (event: StorageEvent) => { if (event.key === GENERATION_EVENT_KEY) void refresh(); };
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(GENERATION_CHANNEL_NAME);
      channel.onmessage = () => { void refresh(); };
    }
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    window.addEventListener(GENERATION_EVENT_NAME, onGenerationEvent);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearInterval(interval);
      channel?.close();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(GENERATION_EVENT_NAME, onGenerationEvent);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const isFailed = engine.status === "Failed";
  const isFallback = engine.status === "Active (Fallback)" || engine.usedFallback;
  const railClass = isFailed
    ? "after:via-danger/35"
    : isFallback
    ? "after:via-warning/45"
    : engine.configured
    ? "after:via-brand/40"
    : "after:via-warning/35";
  const iconClass = isFailed
    ? "bg-danger/10 text-danger ring-danger/25"
    : isFallback
    ? "bg-warning/10 text-warning ring-warning/25"
    : engine.configured
    ? "bg-brand/15 text-bright ring-brand/25"
    : "bg-warning/10 text-warning ring-warning/25";
  const displayModel = engine.returnedModel || engine.selectedModel;
  const warning = engine.keyWarnings[0];

  return (
    <Card className={`after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:to-transparent ${railClass}`}>
      <CardContent className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ${iconClass}`}>
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-ink-3">AI Generation</p>
              <p className="truncate text-sm font-medium text-ink" title={engine.providerLabel}>{engine.providerLabel || "TokenRouter AI Engine"}</p>
            </div>
          </div>
          <StatusBadge status={engine.status} />
        </div>

        <div className="space-y-1 border-t border-line/60 pt-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Primary (TokenRouter):</span>
            <span className={`truncate font-medium ${engine.primaryConfigured ? "text-ink-2" : "text-danger"}`} title={engine.primaryModel}>
              {engine.primaryConfigured ? engine.primaryModel : "Not configured"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Fallback (OpenRouter):</span>
            <span className={`truncate font-medium ${engine.fallbackConfigured ? "text-ink-2" : "text-warning"}`} title={engine.fallbackModel}>
              {engine.fallbackConfigured ? engine.fallbackModel : "Not configured"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Active provider:</span>
            <span className={`truncate font-medium ${isFallback ? "text-warning" : isFailed ? "text-danger" : "text-success"}`}>
              {engine.activeProviderLabel || (isFailed ? "Unavailable" : "None")}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Actual model:</span>
            <span className="truncate font-mono text-ink-2" title={displayModel}>{displayModel || "-"}</span>
          </div>
          {engine.requestedModel && engine.returnedModel && engine.requestedModel !== engine.returnedModel && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3">Requested model:</span>
              <span className="truncate font-mono text-ink-3" title={engine.requestedModel}>{engine.requestedModel}</span>
            </div>
          )}
        </div>

        {isFallback && !isFailed && (
          <p className="line-clamp-2 rounded-md bg-warning/10 px-2 py-1.5 text-[10px] leading-relaxed text-warning ring-1 ring-warning/20" title={engine.primaryFailureReason || undefined}>
            TokenRouter primary unavailable; OpenRouter fallback is active. Next generation will try TokenRouter first again.
            {engine.primaryFailureReason ? ` ${engine.primaryFailureReason}` : ""}
          </p>
        )}

        {isFailed && engine.errorMessage && (
          <p className="line-clamp-2 rounded-md bg-danger/10 px-2 py-1.5 text-[10px] leading-relaxed text-danger ring-1 ring-danger/20" title={engine.errorMessage}>{engine.errorMessage}</p>
        )}

        {warning && (
          <div className="flex items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1.5 text-[10px] leading-relaxed text-warning ring-1 ring-warning/20">
            <AlertTriangle className="mt-0.5 size-3 shrink-0" />
            <span className="line-clamp-2" title={`${warning.title} ${warning.message}`}>
              {warning.title}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
