"use client";

import { useEffect, useState } from "react";
import { Clock, Save, Play, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

interface JobRow {
  _id: string;
  jobType: string;
  status: string;
  uniqueJobKey: string;
  attempts: number;
  errorMessage?: string;
  createdAt: string;
}

export default function AutomationPage() {
  const { success, error: toastError } = useToast();
  const [enabled, setEnabled] = useState(false);
  const [automaticPublishing, setAutomaticPublishing] = useState(false);
  const [generationTime, setGenerationTime] = useState("07:00");
  const [publishingTime, setPublishingTime] = useState("08:00");
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [retryLimit, setRetryLimit] = useState(3);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/automation/status");
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      if (data.settings) {
        setEnabled(Boolean(data.settings.enabled));
        setAutomaticPublishing(Boolean(data.settings.automaticPublishing));
        setGenerationTime(data.settings.generationTime || "07:00");
        setPublishingTime(data.settings.publishingTime || "08:00");
        setTimezone(data.settings.timezone || "Asia/Colombo");
        setRetryLimit(data.settings.retryLimit ?? 3);
      }
      setJobs(data.recentJobs ?? []);
    } catch {
      setLoadError("Please check your connection and try again.");
      toastError("Could not load automation status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/automation/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          automaticPublishing,
          generationTime,
          publishingTime,
          timezone,
          retryLimit: Number(retryLimit),
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      success("Settings saved", "Automation configuration updated.");
      await loadData();
    } catch {
      toastError("Could not save settings", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleRunPublishNow = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/automation/publish", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toastError("Publish job failed", data.error || "Please try again.");
      } else {
        const text = data.reason || "Publishing job executed.";
        success("Job complete", text);
      }
      setConfirmRun(false);
      await loadData();
    } catch {
      toastError("Publish job failed", "Network error. Please try again.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Automation"
        description="Configure the daily generation, publishing, and recovery schedule."
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div>
            <CardTitle>Daily automation control</CardTitle>
            <p className="mt-1 text-xs text-ink-3">
              07:00 generation · 08:00 publishing · 08:15 recovery
              (Asia/Colombo)
            </p>
          </div>
          {loading ? (
            <Skeleton className="h-5 w-20 rounded-full" />
          ) : (
            <StatusBadge status={enabled ? "Enabled" : "Disabled"} />
          )}
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : loadError ? (
            <ErrorState
              className="py-8"
              message="Could not load automation settings"
              description={loadError}
              onRetry={loadData}
            />
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <ToggleRow
                title="Enable daily automation"
                description="Master switch for scheduled generation and cron jobs."
                checked={enabled}
                onChange={setEnabled}
              />
              <ToggleRow
                title="Automatic Facebook publishing"
                description="Publish scheduled posts at 08:00 without manual approval."
                checked={automaticPublishing}
                onChange={setAutomaticPublishing}
              />

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Generation time" htmlFor="generation-time">
                  <Input
                    id="generation-time"
                    value={generationTime}
                    onChange={(event) => setGenerationTime(event.target.value)}
                  />
                </Field>
                <Field label="Publishing time" htmlFor="publishing-time">
                  <Input
                    id="publishing-time"
                    value={publishingTime}
                    onChange={(event) => setPublishingTime(event.target.value)}
                  />
                </Field>
                <Field label="Timezone" htmlFor="timezone">
                  <Input
                    id="timezone"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                  />
                </Field>
                <Field label="Retry limit" htmlFor="retry-limit">
                  <Input
                    id="retry-limit"
                    type="number"
                    min={1}
                    max={10}
                    value={retryLimit}
                    onChange={(event) => setRetryLimit(Number(event.target.value))}
                  />
                </Field>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-line/70 pt-4">
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  {saving ? "Saving..." : "Save settings"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmRun(true)}
                >
                  <Play className="size-4" />
                  Run due publish job
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Clock className="size-4 text-ink-3" />
            Recent job executions
          </CardTitle>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-3 ring-1 ring-line">
            {jobs.length} runs
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-14 w-full" />
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <EmptyState
              compact
              icon={Clock}
              title="No job runs recorded"
              description="Scheduled generation and publishing jobs will appear here."
            />
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div
                  key={job._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-2/50 p-3 ring-1 ring-line/70"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs text-ink">
                      {job.uniqueJobKey}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-ink-3">
                      Type: {job.jobType} · Attempts: {job.attempts}
                      {job.errorMessage ? ` · ${job.errorMessage}` : ""}
                    </p>
                  </div>
                  <StatusBadge
                    status={
                      job.status === "completed"
                        ? "Completed"
                        : job.status === "failed"
                          ? "Failed"
                          : "Pending"
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmRun}
        onOpenChange={setConfirmRun}
        title="Run publishing job now?"
        description="This immediately executes the due publishing job outside of the normal schedule."
        confirmLabel="Run job"
        loading={running}
        onConfirm={handleRunPublishNow}
      />
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg bg-canvas/50 p-4 ring-1 ring-line">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">
          {description}
        </p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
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
