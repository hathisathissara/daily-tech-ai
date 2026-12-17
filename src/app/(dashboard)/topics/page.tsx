"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, Ban, RotateCcw, Tags } from "lucide-react";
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
import { TableSkeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

const CATEGORIES = [
  "AI & Artificial Intelligence",
  "Technology News",
  "Cybersecurity",
  "Programming & Web Development",
  "Software & Developer Tools",
  "Gadgets & Smartphones",
  "Technology Tips",
  "Tech Facts",
  "Future Technology",
  "Weekly Technology Highlights",
];

interface TopicItem {
  _id: string;
  title: string;
  category: string;
  status: "available" | "used" | "excluded";
  usedAt?: string;
}

export default function TopicsPage() {
  const { success, error: toastError } = useToast();
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TopicItem | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  useEffect(() => {
    void Promise.resolve().then(loadTopics);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Topic Manager"
        description="Manage the topic queue used by AI generation to avoid duplicates."
      />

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
              onValueChange={(value) => setCategory(value ?? CATEGORIES[0])}
            >
              <SelectTrigger className="w-full sm:w-64" aria-label="Category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((item) => (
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
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topics.map((topic) => (
                    <TableRow key={topic._id}>
                      <TableCell className="max-w-sm">
                        <span className="block truncate text-ink" title={topic.title}>
                          {topic.title}
                        </span>
                      </TableCell>
                      <TableCell className="text-ink-3">
                        {topic.category}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={topic.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-0.5">
                          {topic.status !== "excluded" ? (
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
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Restore topic"
                              aria-label="Restore topic"
                              onClick={() =>
                                handleStatusChange(topic._id, "available")
                              }
                              className="text-ink-3 hover:bg-success/10 hover:text-success"
                            >
                              <RotateCcw />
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
