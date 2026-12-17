"use client";

import { startTransition, useEffect, useState } from "react";
import { CalendarDays, CalendarOff, Pencil } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PostStatus } from "@/types/dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

interface CalendarPost {
  _id: string;
  title: string;
  category: string;
  status: PostStatus;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt: string;
}

export default function CalendarPage() {
  const { success, error: toastError } = useToast();
  const [posts, setPosts] = useState<CalendarPost[]>([]);
  const [view, setView] = useState<"month" | "week">("month");
  const [editing, setEditing] = useState<CalendarPost | null>(null);
  const [scheduleInput, setScheduleInput] = useState("");
  const [now, setNow] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/content");
      if (res.ok) {
        const data = await res.json();
        startTransition(() => setPosts(data.posts ?? []));
      } else {
        toastError("Could not load calendar");
      }
    } catch {
      toastError("Could not load calendar", "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      startTransition(() => setNow(new Date()));
      return loadPosts();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visiblePosts = now
    ? posts.filter((post) => {
        const ref = new Date(
          post.scheduledAt || post.publishedAt || post.createdAt
        );
        if (view === "week") {
          const diffDays = Math.abs(
            (ref.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
          );
          return diffDays <= 7;
        }
        return (
          ref.getMonth() === now.getMonth() &&
          ref.getFullYear() === now.getFullYear()
        );
      })
    : [];

  const handleSaveSchedule = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/content/${editing._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: scheduleInput
            ? new Date(scheduleInput).toISOString()
            : null,
          status: scheduleInput ? "Scheduled" : "Generated",
        }),
      });
      if (!res.ok) throw new Error("Update failed");
      success("Schedule updated");
      setEditing(null);
      await loadPosts();
    } catch {
      toastError("Could not update schedule", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Content Calendar"
        description="Review scheduled, published, and failed posts in Asia/Colombo time."
        actions={
          <div className="inline-flex rounded-[10px] bg-surface-2 p-0.5 ring-1 ring-line">
            {(["month", "week"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setView(option)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                  view === option
                    ? "bg-surface text-ink shadow-sm ring-1 ring-line"
                    : "text-ink-3 hover:text-ink-2"
                )}
              >
                {option}
              </button>
            ))}
          </div>
        }
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="size-4 text-ink-3" />
            {view === "month" ? "This month" : "7-day window"}
          </CardTitle>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-3 ring-1 ring-line">
            {visiblePosts.length} posts
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          {loading || !now ? (
            <TableSkeleton rows={4} />
          ) : visiblePosts.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarOff}
              title="No posts in this period"
              description="Try switching views, or generate a post to populate the calendar."
            />
          ) : (
            <div className="space-y-2">
              {visiblePosts.map((post) => {
                const displayDate =
                  post.scheduledAt || post.publishedAt || post.createdAt;
                return (
                  <button
                    key={post._id}
                    type="button"
                    onClick={() => {
                      setEditing(post);
                      setScheduleInput(
                        post.scheduledAt
                          ? new Date(post.scheduledAt).toISOString().slice(0, 16)
                          : ""
                      );
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-lg bg-surface-2/50 p-3 text-left ring-1 ring-line/70 transition-colors hover:bg-surface-2 hover:ring-[#35404e]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {post.title}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-ink-3">
                        {post.category} ·{" "}
                        {new Date(displayDate).toLocaleString("en-US", {
                          timeZone: "Asia/Colombo",
                        })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge status={post.status} />
                      <Pencil className="size-3.5 text-ink-3" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(editing)} onOpenChange={() => setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit post schedule</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="truncate text-xs text-ink-3">{editing?.title}</p>
            <div className="space-y-2">
              <Label htmlFor="schedule">Scheduled date &amp; time</Label>
              <Input
                id="schedule"
                type="datetime-local"
                value={scheduleInput}
                onChange={(event) => setScheduleInput(event.target.value)}
              />
              <p className="text-[11px] text-ink-3">
                Times are interpreted in Asia/Colombo.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveSchedule} disabled={saving}>
              {saving && <span className="size-3 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />}
              Update schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
