"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  Percent,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { StatCardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

interface AnalyticsData {
  publishedCount: number;
  failedCount: number;
  successRate: number;
  categories: { category: string; count: number }[];
  monthly: { month: string; count: number }[];
}

export default function AnalyticsPage() {
  const { error: toastError } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/analytics");
      if (!res.ok) throw new Error("Fetch failed");
      setData(await res.json());
    } catch {
      setLoadError("Please check your connection and try again.");
      toastError("Could not load analytics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadData);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const maxCat = Math.max(
    1,
    ...(data?.categories.map((item) => item.count) ?? [1])
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Analytics"
        description="Real publishing performance and category distribution from your database."
        actions={
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      {!loading && loadError ? (
        <ErrorState
          message="Could not load analytics"
          description={loadError}
          onRetry={loadData}
        />
      ) : (
        <>
      <div className="grid gap-4 sm:grid-cols-3">
        {loading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <StatCard
              title="Published Posts"
              value={data?.publishedCount ?? 0}
              subtitle="Total delivered to Facebook"
              icon={CheckCircle2}
              tone="success"
            />
            <StatCard
              title="Success Rate"
              value={`${data?.successRate ?? 0}%`}
              subtitle="Published vs failed attempts"
              icon={Percent}
              tone="brand"
            />
            <StatCard
              title="Failed Publications"
              value={data?.failedCount ?? 0}
              subtitle="Eligible for recovery"
              icon={AlertTriangle}
              tone="danger"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="size-4 text-ink-3" />
              Category distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {loading ? (
              <div className="space-y-4">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-8 w-full" />
                ))}
              </div>
            ) : !data || data.categories.length === 0 ? (
              <EmptyState
                compact
                icon={BarChart3}
                title="No category data yet"
                description="Categories will appear as posts are generated."
              />
            ) : (
              <div className="space-y-4">
                {data.categories.map((item) => (
                  <div key={item.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate text-ink-2" title={item.category}>
                        {item.category}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-3">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-brand transition-[width] duration-500"
                        style={{ width: `${(item.count / maxCat) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle>Posts published per month</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {loading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton key={index} className="h-11 w-full" />
                ))}
              </div>
            ) : !data || data.monthly.length === 0 ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="No monthly records yet"
                description="Published posts will be grouped here by month."
              />
            ) : (
              <div className="space-y-2">
                {data.monthly.map((month) => (
                  <div
                    key={month.month}
                    className="flex items-center justify-between gap-3 rounded-lg bg-surface-2/50 px-3.5 py-2.5 ring-1 ring-line/70"
                  >
                    <span className="font-mono text-xs text-ink-2">
                      {month.month}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-ink">
                      {month.count} posts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
        </>
      )}
    </div>
  );
}
