import {
  FileText,
  CalendarCheck,
  Clock,
  AlertTriangle,
  Sparkles,
  Share2,
  Power,
  CalendarClock,
  Activity,
  CheckCircle2,
} from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PerformanceChart } from "@/components/dashboard/PerformanceChart";
import { getDashboardOverview } from "@/lib/dashboard-data";
import type { ScheduledPostPreview } from "@/types/dashboard";

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto max-w-7xl text-sm text-zinc-400"
          role="status"
        >
          Loading dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  await connection();
  const {
    stats,
    nextScheduledPost,
    recentPublished,
    recentActivity,
    performanceData,
    dailyImage,
  } = await getDashboardOverview();

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Posts"
          value={stats.totalPosts}
          subtitle="All-time generated"
          icon={FileText}
        />
        <StatCard
          title="Published (Month)"
          value={stats.publishedThisMonth}
          subtitle="Current billing month"
          icon={CalendarCheck}
        />
        <StatCard
          title="Today's Posts"
          value={stats.todaysPosts}
          subtitle="Asia/Colombo day"
          icon={CheckCircle2}
        />
        <StatCard
          title="Scheduled"
          value={stats.scheduledPosts}
          subtitle="Queued for publishing"
          icon={Clock}
        />
        <StatCard
          title="Failed Posts"
          value={stats.failedPosts}
          subtitle="Requires attention"
          icon={AlertTriangle}
        />
      </div>

      {/* System Health Status Bar */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">AI Generation</p>
                 <p className="text-sm font-medium text-zinc-100">Gemini AI Engine</p>
              </div>
            </div>
            <StatusBadge status={stats.aiStatus} />
          </CardContent>
        </Card>

        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300">
                <Share2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Facebook Page</p>
                <p className="text-sm font-medium text-zinc-100">Meta Graph API</p>
              </div>
            </div>
            <StatusBadge status={stats.facebookStatus} />
          </CardContent>
        </Card>

        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardContent className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300">
                <Power className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-zinc-400">Daily Automation</p>
                <p className="text-sm font-medium text-zinc-100">08:00 AM LKT</p>
              </div>
            </div>
            <StatusBadge
              status={stats.automationEnabled ? "Enabled" : "Disabled"}
            />
          </CardContent>
        </Card>
      </div>

      {/* Today's Daily Image Generation Status */}
      <Card className="border-zinc-800/80 bg-[#0d0d10]">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-sm font-medium text-zinc-200">
            Today&apos;s Daily Image ({dailyImage.dateKey} · Asia/Colombo)
          </CardTitle>
          <StatusBadge
            status={
              dailyImage.status === "completed"
                ? "Published"
                : dailyImage.status === "failed"
                  ? "Failed"
                  : dailyImage.status === "locked"
                    ? "Publishing"
                    : "Draft"
            }
          />
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            {dailyImage.imageUrl ? (
              <img
                src={dailyImage.imageUrl}
                alt="Today's generated tech visual"
                className="aspect-[4/5] w-full max-w-[200px] rounded-lg border border-zinc-800 object-cover"
              />
            ) : (
              <div className="flex aspect-[4/5] w-full max-w-[200px] items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/50 text-xs text-zinc-500">
                No image generated today
              </div>
            )}
          </div>
          <div className="space-y-2.5 text-xs sm:col-span-2">
            <div className="flex justify-between border-b border-zinc-800/60 pb-2">
              <span className="text-zinc-400">Image Model</span>
              <span className="font-mono text-zinc-200">
                {dailyImage.modelName}
              </span>
            </div>
            <div className="flex justify-between border-b border-zinc-800/60 pb-2">
              <span className="text-zinc-400">Daily Limit</span>
              <span className="text-zinc-200">1 image / day (enforced)</span>
            </div>
            <div className="flex justify-between border-b border-zinc-800/60 pb-2">
              <span className="text-zinc-400">Generated At</span>
              <span className="text-zinc-200">
                {dailyImage.generatedAt || "Pending 07:00 AM LKT job"}
              </span>
            </div>
            {dailyImage.errorMessage && (
              <p className="rounded-md border border-red-500/20 bg-red-500/10 p-2 text-red-400">
                {dailyImage.errorMessage}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Publishing Performance Chart */}
        <Card className="border-zinc-800/80 bg-[#0d0d10] lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-zinc-200">
              Publishing Performance (Last 7 Days)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <PerformanceChart data={performanceData} />
          </CardContent>
        </Card>

        {/* Next Scheduled Post & Automation Health */}
        <div className="space-y-6">
          <Card className="border-zinc-800/80 bg-[#0d0d10]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-zinc-200">
                <CalendarClock className="h-4 w-4 text-zinc-400" />
                Next Scheduled Post
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ScheduledPostContent post={nextScheduledPost} />
            </CardContent>
          </Card>

          <Card className="border-zinc-800/80 bg-[#0d0d10]">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-zinc-200">
                Automation Health
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span>Database</span>
                <span className="text-zinc-300">Pending Phase 2</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>Cron Generation (01:30 UTC)</span>
                <span className="text-zinc-500">Standby</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>Cron Publishing (02:30 UTC)</span>
                <span className="text-zinc-500">Standby</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>Recovery Check (02:45 UTC)</span>
                <span className="text-zinc-500">Standby</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Bottom Row: Recent Published & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-zinc-200">
              Recent Published Posts
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentPublished.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center">
                <p className="text-xs text-zinc-400">
                  No published Facebook posts yet.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentPublished.map((post) => (
                  <div
                    key={post.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/50 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-200">
                        {post.title}
                      </p>
                      <p className="text-xs text-zinc-500">{post.category}</p>
                    </div>
                    <StatusBadge status="Published" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-zinc-200">
              <Activity className="h-4 w-4 text-zinc-400" />
              Recent Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center">
                <p className="text-xs text-zinc-400">
                  No system activity logged yet.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {recentActivity.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-4 border-b border-zinc-800/60 pb-2.5 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="text-xs font-medium text-zinc-200">
                        {log.action}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {log.description}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-zinc-500">
                      {log.createdAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ScheduledPostContent({
  post,
}: {
  post: ScheduledPostPreview | null;
}) {
  return post ? (
    <div className="space-y-2">
      <p className="text-sm font-medium text-zinc-100">{post.title}</p>
      <p className="text-xs text-zinc-400">{post.scheduledAt}</p>
    </div>
  ) : (
    <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-4 text-center">
      <p className="text-xs font-medium text-zinc-400">No post scheduled</p>
      <p className="mt-1 text-[11px] text-zinc-500">
        Connect MongoDB and enable automation or generate a post manually.
      </p>
    </div>
  );
}