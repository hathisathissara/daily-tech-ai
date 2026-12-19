"use client";

import { startTransition, useEffect, useState } from "react";
import { ScrollText, RefreshCw, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";

interface LogEntry {
  _id: string;
  action: string;
  description: string;
  status: "success" | "warning" | "error" | "info";
  metadata?: Record<string, unknown>;
  createdAt: string;
}

const PAGE_SIZE = 12;

export default function ActivityLogsPage() {
  const { error: toastError } = useToast();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadLogs = async () => {
    startTransition(() => setLoading(true));
    startTransition(() => setLoadError(null));
    try {
      const res = await fetch("/api/dashboard/activity");
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      startTransition(() => {
        setLogs(data.logs ?? []);
        setPage(1);
      });
    } catch {
      startTransition(() =>
        setLoadError("Please check your connection and try again.")
      );
      toastError("Could not load activity logs");
    } finally {
      startTransition(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = logs.filter((log) => {
    const matchesStatus = filter === "all" || log.status === filter;
    const needle = query.trim().toLowerCase();
    const matchesQuery =
      !needle ||
      log.action.toLowerCase().includes(needle) ||
      log.description.toLowerCase().includes(needle);
    return matchesStatus && matchesQuery;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Activity Logs"
        description="Audit trail for authentication, generation, storage, and publishing events."
        actions={
          <Button variant="outline" size="sm" onClick={loadLogs} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-line/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            <ScrollText className="size-4 text-ink-3" />
            Recent events
            <span className="font-normal text-ink-3">
              · {filtered.length} total
            </span>
          </CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(1);
              }}
              placeholder="Search events..."
              className="w-full sm:w-56"
              aria-label="Search activity logs"
            />
            <Select
              value={filter}
              onValueChange={(value) => {
                setFilter(value ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full sm:w-40" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="info">Info</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="error">Error</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          {loading ? (
            <TableSkeleton rows={6} />
          ) : loadError ? (
            <ErrorState
              className="py-8"
              message="Could not load activity logs"
              description={loadError}
              onRetry={loadLogs}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              compact
              icon={query || filter !== "all" ? Search : ScrollText}
              title="No matching events"
              description={
                query || filter !== "all"
                  ? "Try a different search term or status filter."
                  : "Events will appear here as actions are logged."
              }
            />
          ) : (
            <>
              <div className="space-y-2">
                {pageItems.map((log) => (
                  <div
                    key={log._id}
                    className="flex flex-col gap-2 rounded-lg bg-surface-2/50 p-3 ring-1 ring-line/70 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={log.status} />
                        <span className="truncate font-mono text-xs font-medium text-ink">
                          {log.action}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-ink-3">
                        {log.description}
                      </p>
                      {(Boolean(log.metadata?.category) ||
                        Boolean(log.metadata?.topic) ||
                        Boolean(log.metadata?.provider)) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {typeof log.metadata?.category === "string" && (
                            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-ink-2 ring-1 ring-line">
                              {log.metadata.category}
                            </span>
                          )}
                          {typeof log.metadata?.topic === "string" && (
                            <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[10px] text-ink-3 ring-1 ring-line">
                              Topic: {log.metadata.topic}
                            </span>
                          )}
                          {typeof log.metadata?.provider === "string" && (
                            <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-ink-2 ring-1 ring-line">
                              {log.metadata.provider}
                              {typeof log.metadata?.model === "string"
                                ? `/${log.metadata.model}`
                                : typeof log.metadata?.modelName === "string"
                                ? `/${log.metadata.modelName}`
                                : ""}
                              {log.metadata?.usedFallback ? " (Fallback)" : ""}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] text-ink-3">
                      {new Date(log.createdAt).toLocaleString("en-US", {
                        timeZone: "Asia/Colombo",
                      })}
                    </span>
                  </div>
                ))}
              </div>
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onPageChange={setPage}
                totalItems={filtered.length}
                pageSize={PAGE_SIZE}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
