"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Ban,
  RotateCcw,
  Tags,
  CalendarRange,
  Shuffle,
  Save,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  DAYS_OF_WEEK,
  DAY_LABELS,
  DEFAULT_WEEKLY_SCHEDULE,
  TECH_CATEGORIES,
  normalizeWeeklySchedule,
  type DayOfWeek,
  type TopicSelectionMode,
  type WeeklyTopicSchedule,
} from "@/lib/topic-constants";

interface TopicItem {
  _id: string;
  title: string;
  category: string;
  status: "available" | "used" | "excluded";
  usedAt?: string | null;
}

export default function TopicsPage() {
  const { success, error: toastError } = useToast();
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(TECH_CATEGORIES[0]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TopicItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [strategyLoading, setStrategyLoading] = useState(true);
  const [savingStrategy, setSavingStrategy] = useState(false);
  const [topicMode, setTopicMode] = useState<TopicSelectionMode>("weekly");
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyTopicSchedule>({
    ...DEFAULT_WEEKLY_SCHEDULE,
  });
  const [enabledCategories, setEnabledCategories] = useState<string[]>([
    ...TECH_CATEGORIES,
  ]);
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [currentDay, setCurrentDay] = useState<DayOfWeek>("monday");

  const loadTopics = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/topics");
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setTopics(data.topics ?? []);
    } catch {
      setLoadError("Please check your connection and try again.");
      toastError("Could not load topics");
    } finally {
      setLoading(false);
    }
  };

  const loadStrategy = async () => {
    setStrategyLoading(true);
    try {
      const res = await fetch("/api/ai-settings");
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      if (data.settings) {
        setTopicMode(
          data.settings.topicMode === "random" ? "random" : "weekly"
        );
        setWeeklySchedule(
          normalizeWeeklySchedule(data.settings.weeklySchedule)
        );
        if (
          Array.isArray(data.settings.enabledCategories) &&
          data.settings.enabledCategories.length > 0
        ) {
          setEnabledCategories(data.settings.enabledCategories);
        }
      }
      if (data.scheduleContext) {
        setTimezone(data.scheduleContext.timezone || "Asia/Colombo");
        if (data.scheduleContext.currentDay) {
          setCurrentDay(data.scheduleContext.currentDay);
        }
      }
    } catch {
      toastError("Could not load topic selection settings");
    } finally {
      setStrategyLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadTopics();
      loadStrategy();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleCategory = (cat: string) => {
    setEnabledCategories((prev) => {
      if (prev.includes(cat)) {
        if (prev.length <= 1) {
          toastError(
            "At least one category required",
            "Keep at least one active topic category enabled."
          );
          return prev;
        }
        return prev.filter((item) => item !== cat);
      }
      return [...prev, cat];
    });
  };

  const handleSaveStrategy = async () => {
    setSavingStrategy(true);
    try {
      const res = await fetch("/api/ai-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicMode,
          weeklySchedule,
          enabledCategories,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save strategy.");
      }
      if (data.settings) {
        setTopicMode(
          data.settings.topicMode === "random" ? "random" : "weekly"
        );
        setWeeklySchedule(
          normalizeWeeklySchedule(data.settings.weeklySchedule)
        );
      }
      success(
        "Topic strategy saved",
        topicMode === "weekly"
          ? "Weekly Topic Schedule is active."
          : "Random Topic Mode is active."
      );
    } catch (err) {
      toastError(
        "Could not save topic strategy",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setSavingStrategy(false);
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setAdding(true);
    try {
      const res = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, category }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add topic.");
        return;
      }
      setTitle("");
      success("Topic added", "It is now available for generation.");
      await loadTopics();
    } catch {
      setError("Network error while adding topic.");
    } finally {
      setAdding(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: "available" | "excluded"
  ) => {
    try {
      const res = await fetch(`/api/topics/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Update failed");
      success(status === "excluded" ? "Topic excluded" : "Topic restored");
      await loadTopics();
    } catch {
      toastError("Could not update topic");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/topics/${deleteTarget._id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      success("Topic deleted");
      setDeleteTarget(null);
      await loadTopics();
    } catch {
      toastError("Could not delete topic");
    } finally {
      setDeleting(false);
    }
  };

  const todayAssigned = weeklySchedule[currentDay];
  const todayEffective = enabledCategories.includes(todayAssigned)
    ? todayAssigned
    : enabledCategories[0] || TECH_CATEGORIES[0];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Topic Manager"
        description="Configure weekly topic scheduling, random rotation, active categories, and queued topics."
      />

      {/* Topic Selection Strategy & Weekly Schedule */}
      <Card>
        <CardHeader className="flex flex-col gap-2 border-b border-line/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              {topicMode === "weekly" ? (
                <CalendarRange className="size-4 text-ink-3" />
              ) : (
                <Shuffle className="size-4 text-ink-3" />
              )}
              Topic selection strategy
            </CardTitle>
            {!strategyLoading && (
              <p className="mt-1 text-xs text-ink-3">
                {topicMode === "weekly"
                  ? `Today (${DAY_LABELS[currentDay]} · ${timezone}): ${todayEffective}`
                  : `Randomly rotating across ${enabledCategories.length} active categories (${timezone})`}
              </p>
            )}
          </div>
          {!strategyLoading && (
            <StatusBadge
              status={
                topicMode === "weekly" ? "Weekly Schedule" : "Random Mode"
              }
            />
          )}
        </CardHeader>
        <CardContent className="space-y-6 pt-5">
          {strategyLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          ) : (
            <>
              {/* Mode Switch */}
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setTopicMode("weekly")}
                  className={cn(
                    "flex items-start gap-3 rounded-lg p-3.5 text-left ring-1 transition-colors",
                    topicMode === "weekly"
                      ? "bg-brand/10 ring-brand/40"
                      : "bg-canvas/50 ring-line hover:bg-surface-2/60"
                  )}
                >
                  <CalendarRange
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      topicMode === "weekly" ? "text-bright" : "text-ink-3"
                    )}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-ink">
                        Weekly Topic Schedule
                      </span>
                      <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-ink-3 ring-1 ring-line">
                        Default
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                      Assign a dedicated category to each day (Monday–Sunday).
                      The AI generates a fresh post for that day&apos;s category.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTopicMode("random")}
                  className={cn(
                    "flex items-start gap-3 rounded-lg p-3.5 text-left ring-1 transition-colors",
                    topicMode === "random"
                      ? "bg-brand/10 ring-brand/40"
                      : "bg-canvas/50 ring-line hover:bg-surface-2/60"
                  )}
                >
                  <Shuffle
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      topicMode === "random" ? "text-bright" : "text-ink-3"
                    )}
                  />
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-ink">
                      Random Topic Mode
                    </span>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                      Randomly picks from active categories and queued topics
                      while avoiding recently covered topics.
                    </p>
                  </div>
                </button>
              </div>

              {/* Weekly Schedule Editor */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-medium uppercase tracking-wide text-ink-2">
                      Weekly schedule ({timezone})
                    </h3>
                    <p className="text-[11px] text-ink-3">
                      {topicMode === "weekly"
                        ? "Daily automation uses the category assigned to the current day."
                        : "Saved for when you switch back to Weekly Schedule mode."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setWeeklySchedule({ ...DEFAULT_WEEKLY_SCHEDULE })
                    }
                  >
                    <RotateCcw className="size-3.5" />
                    Reset defaults
                  </Button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {DAYS_OF_WEEK.map((day) => {
                    const selectedCat = weeklySchedule[day];
                    const isCatActive = enabledCategories.includes(selectedCat);
                    const isToday = day === currentDay;
                    return (
                      <div
                        key={day}
                        className={cn(
                          "space-y-1.5 rounded-lg p-3 ring-1",
                          isToday
                            ? "bg-brand/5 ring-brand/30"
                            : "bg-canvas/50 ring-line"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-ink">
                            {DAY_LABELS[day]}
                          </span>
                          {isToday && (
                            <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[10px] font-medium text-bright">
                              Today
                            </span>
                          )}
                        </div>
                        <Select
                          value={selectedCat}
                          onValueChange={(value) => {
                            if (!value) return;
                            setWeeklySchedule((prev) => ({
                              ...prev,
                              [day]: value,
                            }));
                          }}
                        >
                          <SelectTrigger
                            className="w-full"
                            aria-label={`${DAY_LABELS[day]} category`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TECH_CATEGORIES.map((cat) => (
                              <SelectItem key={cat} value={cat}>
                                {cat}
                                {!enabledCategories.includes(cat)
                                  ? " (Inactive)"
                                  : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!isCatActive && (
                          <p className="text-[10px] text-warning">
                            Category is inactive; falls back to an active one.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active Categories */}
              <div className="space-y-2.5 border-t border-line/70 pt-4">
                <div>
                  <h3 className="text-xs font-medium uppercase tracking-wide text-ink-2">
                    Active topic categories
                  </h3>
                  <p className="text-[11px] text-ink-3">
                    Only active categories are used for Random Mode and as
                    fallbacks in Weekly Schedule mode.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TECH_CATEGORIES.map((cat) => {
                    const active = enabledCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleToggleCategory(cat)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors",
                          active
                            ? "bg-success/10 text-success ring-success/30 hover:bg-success/15"
                            : "bg-surface-2 text-ink-3 ring-line hover:text-ink-2"
                        )}
                      >
                        {active && <Check className="size-3" />}
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end border-t border-line/70 pt-4">
                <Button
                  type="button"
                  onClick={handleSaveStrategy}
                  disabled={savingStrategy}
                >
                  {savingStrategy ? (
                    <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  {savingStrategy ? "Saving..." : "Save schedule & mode"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Add Topic */}
      <Card>
        <CardHeader className="border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Plus className="size-4 text-ink-3" />
            Add a topic
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <form
            onSubmit={handleAdd}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. How WebAssembly is transforming edge computing"
              required
              minLength={3}
              className="flex-1"
              aria-label="Topic title"
            />
            <Select
              value={category}
              onValueChange={(value) =>
                setCategory(value ?? TECH_CATEGORIES[0])
              }
            >
              <SelectTrigger className="w-full sm:w-64" aria-label="Category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TECH_CATEGORIES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" disabled={adding}>
              {adding ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
              ) : (
                <Plus className="size-4" />
              )}
              Add topic
            </Button>
          </form>
          {error && <p className="mt-2 text-[11px] text-danger">{error}</p>}
        </CardContent>
      </Card>

      {/* Topic Queue & History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle>Topic queue &amp; history</CardTitle>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-3 ring-1 ring-line">
            {topics.length} topics
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          {loading ? (
            <TableSkeleton rows={5} />
          ) : loadError ? (
            <ErrorState
              className="py-8"
              message="Could not load topics"
              description={loadError}
              onRetry={loadTopics}
            />
          ) : topics.length === 0 ? (
            <EmptyState
              compact
              icon={Tags}
              title="No topics saved yet"
              description="Topics generated by AI will appear here automatically to prevent duplicates."
            />
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Topic</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last Used</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topics.map((topic) => (
                    <TableRow key={topic._id}>
                      <TableCell className="max-w-sm">
                        <span
                          className="block truncate text-ink"
                          title={topic.title}
                        >
                          {topic.title}
                        </span>
                      </TableCell>
                      <TableCell className="text-ink-3">
                        {topic.category}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={topic.status} />
                      </TableCell>
                      <TableCell className="text-xs text-ink-3">
                        {topic.usedAt
                          ? new Date(topic.usedAt).toLocaleDateString("en-US", {
                              timeZone: timezone,
                              month: "short",
                              day: "numeric",
                            })
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-0.5">
                          {topic.status !== "available" && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Make available"
                              aria-label="Make available"
                              onClick={() =>
                                handleStatusChange(topic._id, "available")
                              }
                              className="text-ink-3 hover:bg-success/10 hover:text-success"
                            >
                              <RotateCcw />
                            </Button>
                          )}
                          {topic.status !== "excluded" && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Exclude topic"
                              aria-label="Exclude topic"
                              onClick={() =>
                                handleStatusChange(topic._id, "excluded")
                              }
                              className="text-ink-3 hover:bg-warning/10 hover:text-warning"
                            >
                              <Ban />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Delete topic"
                            aria-label="Delete topic"
                            onClick={() => setDeleteTarget(topic)}
                            className="text-ink-3 hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete topic?"
        description={
          <>
            <span className="block text-ink-2">{deleteTarget?.title}</span>
            This removes the topic from the queue permanently.
          </>
        }
        confirmLabel="Delete topic"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}

