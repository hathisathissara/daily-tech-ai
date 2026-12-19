"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "./StatusBadge";
import type { AIEngineStatusPreview, TextProviderType } from "@/types/dashboard";

const PROVIDER_LABELS: Record<TextProviderType, string> = {
  gemini: "Gemini AI Engine",
  groq: "Groq AI Engine",
  openrouter: "OpenRouter AI Engine",
};

export function formatProviderEngineName(provider?: TextProviderType | string): string {
  if (provider === "gemini" || provider === "groq" || provider === "openrouter") {
    return PROVIDER_LABELS[provider];
  }
  return "AI Engine";
}

export function AIEngineCard({
  initial,
}: {
  initial: AIEngineStatusPreview;
}) {
  const [polled, setPolled] = useState<AIEngineStatusPreview | null>(null);
  const engine = polled ?? initial;

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const res = await fetch("/api/dashboard/stats", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.aiEngine) {
          setPolled(data.aiEngine);
        }
      } catch {
        // Ignore transient polling errors
      }
    };

    const interval = setInterval(refresh, 10_000);
    const onFocus = () => {
      void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const primaryLabel = formatProviderEngineName(engine.primaryProvider);
  const activeLabel = formatProviderEngineName(engine.activeProvider);
  const isFallback = engine.usedFallback || engine.status === "Active (Fallback)";
  const isFailed = engine.status === "Failed";

  const railClass = isFailed
    ? "after:via-danger/35"
    : isFallback
    ? "after:via-warning/40"
    : "after:via-brand/40";

  const iconClass = isFailed
    ? "bg-danger/10 text-danger ring-danger/25"
    : isFallback
    ? "bg-warning/10 text-warning ring-warning/25"
    : "bg-brand/15 text-bright ring-brand/25";

  return (
    <Card
      className={`after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:to-transparent ${railClass}`}
    >
      <CardContent className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ${iconClass}`}
            >
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-ink-3">Currently Active</p>
              <p className="truncate text-sm font-medium text-ink">
                {activeLabel}
                {isFallback ? " (Fallback)" : ""}
              </p>
            </div>
          </div>
          <StatusBadge status={engine.status} />
        </div>

        <div className="space-y-1 border-t border-line/60 pt-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Configured Primary:</span>
            <span className="truncate font-medium text-ink-2">
              {primaryLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-3">Model:</span>
            <span
              className="truncate font-mono text-ink-2"
              title={engine.activeModel}
            >
              {engine.activeModel || "—"}
            </span>
          </div>
          {isFailed && engine.errorMessage && (
            <p className="truncate pt-0.5 text-danger" title={engine.errorMessage}>
              {engine.errorMessage}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
