"use client";

import { useEffect, useState } from "react";
import {
  Clock,
  Save,
  Play,
  Loader2,
  FlaskConical,
  Send,
  Activity,
  ExternalLink,
  Eye,
  RefreshCw,
} from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { notifyGenerationComplete } from "@/lib/generation-events";

interface JobRow {
  _id: string;
  jobType: string;
  status: string;
  uniqueJobKey: string;
  attempts: number;
  errorMessage?: string;
  createdAt: string;
}

interface ExecutionStep {
  name: string;
  label: string;
  status: "Pending" | "Running" | "Success" | "Failed" | "Skipped";
  startedAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
  error?: string;
  details?: string;
}

interface ExecutionRow {
  _id: string;
  executionId: string;
  jobType: "generate" | "publish" | "recovery" | "test_run" | "publish_test";
  triggerType: "Scheduled" | "Manual";
  isTest: boolean;
  status: "Pending" | "Running" | "Success" | "Failed" | "Skipped";
  timezone: string;
  dateKey: string;
  selectedTopic?: string;
  selectedCategory?: string;
  topicSelectionMode?: "weekly" | "random";
  selectionDay?: string;
  primaryProvider?: "tokenrouter" | "openrouter";
  primaryModel?: string;
  aiProvider?: "tokenrouter" | "openrouter";
  aiModel?: string;
  usedFallback?: boolean;
  fallbackFrom?: "tokenrouter" | null;
  steps: ExecutionStep[];
  startedAt: string;
  completedAt?: string | null;
  durationMs?: number | null;
  errorProvider?: string | null;
  errorMessage?: string;
  errorDetails?: string;
  publishingStatus: "Pending" | "Success" | "Failed" | "Skipped";
  facebookPostId?: string;
  facebookPermalink?: string;
}

interface HealthMetrics {
  status: string;
  lastExecutionAt: string | null;
  nextGenerationAt: string | null;
  nextPublishingAt: string | null;
  totalExecutions: number;
  successCount: number;
  failedCount: number;
  skippedCount: number;
  publishingSuccessRate: number | null;
  averageDurationMs: number | null;
}

function formatDuration(ms?: number | null): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatDateTime(iso?: string | null, timeZone = "Asia/Colombo"): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export default function AutomationPage() {
  const { success, error: toastError } = useToast();
  const [enabled, setEnabled] = useState(false);
  const [automaticPublishing, setAutomaticPublishing] = useState(false);
  const [generationTime, setGenerationTime] = useState("07:00");
  const [publishingTime, setPublishingTime] = useState("08:00");
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [retryLimit, setRetryLimit] = useState(3);
  const [cronConfigured, setCronConfigured] = useState(false);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [executions, setExecutions] = useState<ExecutionRow[]>([]);
  const [metrics, setMetrics] = useState<HealthMetrics | null>(null);
  const [selectedExecution, setSelectedExecution] =
    useState<ExecutionRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);
  const [testingMode, setTestingMode] = useState<
    "test_run" | "publish_test" | null
  >(null);
  const [confirmPublishTest, setConfirmPublishTest] = useState(false);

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
      setCronConfigured(Boolean(data.cronConfigured));
      setJobs(data.recentJobs ?? []);
      setExecutions(data.executions ?? []);
      setMetrics(data.metrics ?? null);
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

  const handleRunTest = async (mode: "test_run" | "publish_test") => {
    setTestingMode(mode);
    try {
      const res = await fetch("/api/automation/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      // A test run generates text (and optionally publishes), so refresh the
      // dashboard AI engine card even when generation failed.
      notifyGenerationComplete();
      if (!res.ok || !data.success) {
        toastError(
          mode === "publish_test" ? "Publish Test failed" : "Test Run failed",
          data.error || "Check execution logs for details."
        );
      } else {
        success(
          mode === "publish_test"
            ? "Publish Test succeeded"
            : "Test Run succeeded",
          mode === "publish_test"
            ? `Published test post (FB ID: ${data.facebookPostId || "ok"})`
            : `Generated test post "${data.title || "OK"}" without publishing.`
        );
      }
      setConfirmPublishTest(false);
      await loadData();
    } catch {
      toastError("Test execution failed", "Network error. Please try again.");
    } finally {
      setTestingMode(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title="Automation & Health"
        description="Monitor execution health, run end-to-end tests, and manage the daily generation and publishing schedule."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
          >
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      {/* Health Monitoring Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricBox
          label="Automation Status"
          value={
            loading ? (
              <Skeleton className="h-6 w-20" />
            ) : (
              <div className="flex items-center gap-2">
                <StatusBadge status={enabled ? "Enabled" : "Disabled"} />
                <span className="text-[11px] text-ink-3">
                  {cronConfigured ? "Cron Ready" : "No CRON_SECRET"}
                </span>
              </div>
            )
          }
          sub={`Last run: ${formatDateTime(metrics?.lastExecutionAt, timezone)}`}
        />
        <MetricBox
          label="Next Scheduled Run"
          value={
            loading ? (
              <Skeleton className="h-6 w-28" />
            ) : enabled ? (
              formatDateTime(metrics?.nextGenerationAt, timezone)
            ) : (
              "Paused"
            )
          }
          sub={
            enabled && metrics?.nextPublishingAt
              ? `Publish: ${formatDateTime(metrics.nextPublishingAt, timezone)}`
              : `Timezone: ${timezone}`
          }
        />
        <MetricBox
          label="Executions (OK / Fail)"
          value={
            loading ? (
              <Skeleton className="h-6 w-20" />
            ) : (
              `${metrics?.successCount ?? 0} / ${metrics?.failedCount ?? 0}`
            )
          }
          sub={`${metrics?.totalExecutions ?? 0} total · ${metrics?.skippedCount ?? 0} skipped`}
        />
        <MetricBox
          label="Publish Rate & Duration"
          value={
            loading ? (
              <Skeleton className="h-6 w-24" />
            ) : metrics?.publishingSuccessRate !== null &&
              metrics?.publishingSuccessRate !== undefined ? (
              `${metrics.publishingSuccessRate}%`
            ) : (
              "—"
            )
          }
          sub={`Avg duration: ${formatDuration(metrics?.averageDurationMs)}`}
        />
      </div>

      {/* Automation Control & Manual Testing */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <div>
            <CardTitle>Daily automation control</CardTitle>
            <p className="mt-1 text-xs text-ink-3">
              {generationTime} generation · {publishingTime} publishing · 08:15
              recovery ({timezone})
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
                description="Publish scheduled posts at the configured publishing time without manual approval."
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
                    onChange={(event) =>
                      setRetryLimit(Number(event.target.value))
                    }
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-4">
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
                <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={testingMode !== null}
                    onClick={() => handleRunTest("test_run")}
                  >
                    {testingMode === "test_run" ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <FlaskConical className="size-4" />
                    )}
                    {testingMode === "test_run"
                      ? "Running Test..."
                      : "Test Run (No Publish)"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={testingMode !== null}
                    onClick={() => setConfirmPublishTest(true)}
                  >
                    {testingMode === "publish_test" ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Send className="size-4" />
                    )}
                    {testingMode === "publish_test"
                      ? "Publishing Test..."
                      : "Publish Test"}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Detailed Execution Logs */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-4 text-ink-3" />
            Execution logs
          </CardTitle>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-3 ring-1 ring-line">
            {executions.length} recent
          </span>
        </CardHeader>
        <CardContent className="pt-3">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-16 w-full" />
              ))}
            </div>
          ) : executions.length === 0 ? (
            <EmptyState
              compact
              icon={Activity}
              title="No execution logs yet"
              description="Run a Test Run or wait for a scheduled job to see step-by-step execution health."
            />
          ) : (
            <div className="space-y-2">
              {executions.map((exec) => (
                <div
                  key={exec._id}
                  className="flex flex-col gap-3 rounded-lg bg-surface-2/50 p-3.5 ring-1 ring-line/70 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={exec.status} />
                      <span className="font-mono text-xs font-medium text-ink">
                        {exec.executionId}
                      </span>
                      <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-2 ring-1 ring-line">
                        {exec.triggerType} · {exec.jobType}
                      </span>
                      {exec.isTest && (
                        <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-medium text-bright">
                          Test
                        </span>
                      )}
                      {exec.aiProvider && (
                        <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-2 ring-1 ring-line">
                          {exec.aiProvider}
                          {exec.aiModel ? `/${exec.aiModel}` : ""}
                          {exec.usedFallback ? " (Fallback)" : ""}
                        </span>
                      )}
                      {exec.errorProvider && (
                        <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-danger">
                          {exec.errorProvider}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-ink-3">
                      {exec.selectedCategory
                        ? `${exec.selectedCategory}${
                            exec.selectedTopic ? ` · ${exec.selectedTopic}` : ""
                          }`
                        : "No topic selected"}
                      {exec.errorMessage ? ` — ${exec.errorMessage}` : ""}
                    </p>
                    <p className="text-[11px] text-ink-3">
                      {formatDateTime(exec.startedAt, exec.timezone)} · Duration:{" "}
                      {formatDuration(exec.durationMs)} · Publish:{" "}
                      {exec.publishingStatus}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {exec.facebookPermalink && (
                      <a
                        href={exec.facebookPermalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-canvas px-2 py-1 text-[11px] text-bright ring-1 ring-line hover:bg-surface-2"
                      >
                        <ExternalLink className="size-3" />
                        FB Post
                      </a>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedExecution(exec)}
                    >
                      <Eye className="size-3.5" />
                      Details
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Legacy Job Locks */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Clock className="size-4 text-ink-3" />
            Scheduled job locks
          </CardTitle>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-3 ring-1 ring-line">
            {jobs.length} runs
          </span>
        </CardHeader>
        <CardContent className="pt-3">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-14 w-full" />
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <EmptyState
              compact
              icon={Clock}
              title="No job runs recorded"
              description="Scheduled generation and publishing job locks will appear here."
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

      {/* Execution Details Dialog */}
      <Dialog
        open={Boolean(selectedExecution)}
        onOpenChange={(open) => !open && setSelectedExecution(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
              <span className="font-mono">{selectedExecution?.executionId}</span>
              {selectedExecution && (
                <StatusBadge status={selectedExecution.status} />
              )}
            </DialogTitle>
          </DialogHeader>
          {selectedExecution && (
            <div className="max-h-[68vh] space-y-4 overflow-y-auto pr-1 text-xs">
              <div className="grid gap-2 rounded-lg bg-canvas/60 p-3 ring-1 ring-line sm:grid-cols-2">
                <div>
                  <span className="text-ink-3">Trigger:</span>{" "}
                  <span className="text-ink">
                    {selectedExecution.triggerType} ({selectedExecution.jobType})
                    {selectedExecution.isTest ? " · Test" : ""}
                  </span>
                </div>
                <div>
                  <span className="text-ink-3">Duration:</span>{" "}
                  <span className="text-ink">
                    {formatDuration(selectedExecution.durationMs)}
                  </span>
                </div>
                <div>
                  <span className="text-ink-3">Category:</span>{" "}
                  <span className="text-ink">
                    {selectedExecution.selectedCategory || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-3">Topic:</span>{" "}
                  <span className="text-ink">
                    {selectedExecution.selectedTopic || "—"}
                  </span>
                </div>
                {selectedExecution.aiProvider && (
                  <div className="sm:col-span-2">
                    <span className="text-ink-3">AI Engine Used:</span>{" "}
                    <span className="font-mono text-ink">
                      {selectedExecution.aiProvider}
                      {selectedExecution.aiModel
                        ? ` / ${selectedExecution.aiModel}`
                        : ""}
                      {selectedExecution.usedFallback
                        ? ` (Fallback from ${selectedExecution.fallbackFrom || selectedExecution.primaryProvider || "primary"})`
                        : ""}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-ink-3">Started:</span>{" "}
                  <span className="text-ink">
                    {formatDateTime(
                      selectedExecution.startedAt,
                      selectedExecution.timezone
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-ink-3">Completed:</span>{" "}
                  <span className="text-ink">
                    {formatDateTime(
                      selectedExecution.completedAt,
                      selectedExecution.timezone
                    )}
                  </span>
                </div>
                {selectedExecution.facebookPostId && (
                  <div className="sm:col-span-2">
                    <span className="text-ink-3">Facebook Post ID:</span>{" "}
                    <span className="font-mono text-ink">
                      {selectedExecution.facebookPostId}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
                  Workflow Steps
                </p>
                {selectedExecution.steps.map((step) => (
                  <div
                    key={step.name}
                    className="flex flex-col gap-1 rounded-lg bg-surface-2/60 p-2.5 ring-1 ring-line"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{step.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-ink-3">
                          {formatDuration(step.durationMs)}
                        </span>
                        <StatusBadge status={step.status} />
                      </div>
                    </div>
                    {step.details && (
                      <p className="text-[11px] text-ink-3">{step.details}</p>
                    )}
                    {step.error && (
                      <p className="text-[11px] text-danger">{step.error}</p>
                    )}
                  </div>
                ))}
              </div>

              {selectedExecution.errorMessage && (
                <div className="space-y-1 rounded-lg bg-danger/10 p-3 ring-1 ring-danger/30">
                  <p className="font-medium text-danger">
                    Error ({selectedExecution.errorProvider || "system"}):{" "}
                    {selectedExecution.errorMessage}
                  </p>
                  {selectedExecution.errorDetails && (
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-ink-3">
                      {selectedExecution.errorDetails}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmRun}
        onOpenChange={setConfirmRun}
        title="Run publishing job now?"
        description="This immediately executes the due publishing job outside of the normal schedule."
        confirmLabel="Run job"
        loading={running}
        onConfirm={handleRunPublishNow}
      />

      <ConfirmDialog
        open={confirmPublishTest}
        onOpenChange={setConfirmPublishTest}
        title="Run Publish Test?"
        description="This will generate a fresh AI post and image, then publish it live to your connected Facebook Page as a test execution."
        confirmLabel="Run Publish Test"
        loading={testingMode === "publish_test"}
        onConfirm={() => handleRunTest("publish_test")}
      />
    </div>
  );
}

function MetricBox({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
}) {
  return (
    <Card>
      <CardContent className="space-y-1 pt-4">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
          {label}
        </p>
        <div className="text-base font-semibold text-ink">{value}</div>
        <p className="truncate text-[11px] text-ink-3">{sub}</p>
      </CardContent>
    </Card>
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
