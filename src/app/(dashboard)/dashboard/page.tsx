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
  Image as ImageIcon,
  PenLine,
} from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PerformanceChart } from "@/components/dashboard/PerformanceChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCardSkeleton } from "@/components/ui/skeleton";
import { getDashboardOverview } from "@/lib/dashboard-data";
import type { ScheduledPostPreview } from "@/types/dashboard";

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <PageHeader
        title="Dashboard Overview"
        description="A live snapshot of your content operation."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <StatCardSkeleton key={index} />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="skeleton-shimmer h-20 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="skeleton-shimmer h-72 rounded-xl lg:col-span-2" />
        <div className="space-y-6">
          <div className="skeleton-shimmer h-32 rounded-xl" />
          <div className="skeleton-shimmer h-44 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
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
    imageUsage,
    geminiQuota,
  } = await getDashboardOverview();

  const quotaExceeded = geminiQuota.status === "exceeded";
  const quotaTime = (value?: string) =>
    value
      ? new Date(value).toLocaleString("en-US", {
          timeZone: "Asia/Colombo",
        })
      : "—";

  const automationTiming = `${stats.automationEnabled ? "Enabled" : "Disabled"} · Daily job`;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <PageHeader
        title="Dashboard Overview"
        description="A live snapshot of your AI content pipeline, publishing health, and upcoming activity."
        actions={
          <span className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink-3">
            <span className="size-1.5 rounded-full bg-success shadow-[0_0_0_3px_rgba(0,214,143,0.14),0_0_10px_rgba(0,214,143,0.8)]" />
            Live data
          </span>
        }
      />

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard
          title="Total Posts"
          value={stats.totalPosts}
          subtitle="All-time generated"
          icon={FileText}
          tone="brand"
        />
        <StatCard
          title="Published (Month)"
          value={stats.publishedThisMonth}
          subtitle="Current billing month"
          icon={CalendarCheck}
          tone="success"
        />
        <StatCard
          title="Today's Posts"
          value={stats.todaysPosts}
          subtitle="Asia/Colombo day"
          icon={CheckCircle2}
          tone="violet"
        />
        <StatCard
          title="Scheduled"
          value={stats.scheduledPosts}
          subtitle="Queued for publishing"
          icon={Clock}
          tone="warning"
        />
        <StatCard
          title="Failed Posts"
          value={stats.failedPosts}
          subtitle="Requires attention"
          icon={AlertTriangle}
          tone="danger"
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {/* Service health */}
      <div className="grid gap-4 md:grid-cols-3">
        <HealthCard
          icon={Sparkles}
          label="AI Generation"
          value="Gemini AI Engine"
          status={stats.aiStatus}
          tone="brand"
        />
        <HealthCard
          icon={Share2}
          label="Facebook Page"
          value="Meta Graph API"
          status={stats.facebookStatus}
          tone="success"
        />
        <HealthCard
          icon={Power}
          label="Daily Automation"
          value={automationTiming}
          status={stats.automationEnabled ? "Enabled" : "Disabled"}
          tone="neutral"
        />
      </div>

      {/* Gemini quota status */}
      <Card className={quotaExceeded ? "ring-1 ring-danger/30" : undefined}>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-ink-3" />
            Gemini API Quota
            <span className="font-normal text-ink-3">
              · {geminiQuota.dateKey} · Asia/Colombo
            </span>
          </CardTitle>
          <StatusBadge
            status={
              quotaExceeded
                ? "Quota Exceeded"
                : geminiQuota.status === "limited"
                ? "Rate Limited"
                : "Operational"
            }
          />
        </CardHeader>
        <CardContent className="space-y-2 pt-1 text-xs">
          <InfoRow
            label="Quota state"
            value={
              geminiQuota.dailyQuotaExhausted
                ? "Daily quota exhausted"
                : quotaExceeded
                ? "Temporarily limited"
                : "Within limit"
            }
          />
          {geminiQuota.lastStatusCode && (
            <InfoRow
              label="Last HTTP status"
              value={String(geminiQuota.lastStatusCode)}
            />
          )}
          {geminiQuota.lastQuotaErrorAt && (
            <InfoRow
              label="Last quota error"
              value={quotaTime(geminiQuota.lastQuotaErrorAt)}
            />
          )}
          {geminiQuota.retryAfterAt && (
            <InfoRow
              label="Retry available"
              value={quotaTime(geminiQuota.retryAfterAt)}
            />
          )}
          {quotaExceeded && (
            <p className="rounded-lg border border-danger/20 bg-danger/10 p-2.5 leading-relaxed text-danger">
              Gemini quota is exhausted. Scheduled generation pauses safely and
              resumes after the quota resets. No incomplete or invalid content is
              published.
            </p>
          )}
          {geminiQuota.message && (
            <p className="line-clamp-2 text-[11px] text-ink-3">
              {geminiQuota.message}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Daily image */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <ImageIcon className="size-4 text-ink-3" />
            Today&apos;s Image
            <span className="font-normal text-ink-3">
              · {dailyImage.dateKey} · Asia/Colombo
            </span>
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
        <CardContent className="grid gap-5 pt-1 sm:grid-cols-[180px_1fr]">
          {dailyImage.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={dailyImage.imageUrl}
              alt="Today's generated tech visual"
              className="aspect-[4/5] w-full max-w-[180px] rounded-lg object-cover ring-1 ring-line"
            />
          ) : (
            <div className="flex aspect-[4/5] w-full max-w-[180px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-canvas/40 text-center">
              <ImageIcon className="size-5 text-ink-3" />
              <span className="px-3 text-[11px] text-ink-3">
                No image generated today
              </span>
            </div>
          )}
          <div className="min-w-0 space-y-2.5 text-xs">
            <InfoRow label="Image model" value={dailyImage.modelName} mono />
            <InfoRow
              label="Automation"
              value="1 scheduled image / day"
            />
            <InfoRow
              label="Generated at"
              value={dailyImage.generatedAt || "Pending 07:00 AM LKT job"}
            />
            {dailyImage.errorMessage && (
              <p className="rounded-lg border border-danger/20 bg-danger/10 p-2.5 leading-relaxed text-danger">
                {dailyImage.errorMessage}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Cloudflare image usage */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-line/70 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-ink-3" />
            Cloudflare Image Usage
            <span className="font-normal text-ink-3">
              · {imageUsage.dateKey} · Asia/Colombo
            </span>
          </CardTitle>
          <span className="rounded-md bg-brand/10 px-2 py-1 font-mono text-[11px] text-brand ring-1 ring-brand/20">
            {imageUsage.total} / {imageUsage.target}
          </span>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand to-bright"
              style={{
                width: `${Math.min(100, (imageUsage.total / imageUsage.target) * 100)}%`,
              }}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <UsageStat
              icon={Sparkles}
              label="Generated"
              value={imageUsage.generate.successCount}
              failed={imageUsage.generate.failedCount}
            />
            <UsageStat
              icon={PenLine}
              label="Edited"
              value={imageUsage.edit.successCount}
              failed={imageUsage.edit.failedCount}
            />
          </div>
          <p className="text-[11px] leading-relaxed text-ink-3">
            Generation and editing calls are tracked separately against the shared
            daily target of {imageUsage.target}. Failed Cloudflare calls are shown
            for troubleshooting and never bypass account quotas.
          </p>
        </CardContent>
      </Card>

      {/* Performance + queue */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle>Publishing Performance (Last 7 Days)</CardTitle>
          </CardHeader>
          <CardContent className="pt-1">
            <PerformanceChart data={performanceData} />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="border-b border-line/70 pb-3">
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-ink-3" />
                Next Scheduled Post
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-1">
              <ScheduledPostContent post={nextScheduledPost} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-line/70 pb-3">
              <CardTitle>Automation Health</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <InfoRow label="Database" value="Connected" />
              <InfoRow label="Cron generation" value="01:30 UTC" />
              <InfoRow label="Cron publishing" value="02:30 UTC" />
              <InfoRow label="Recovery check" value="02:45 UTC" />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle>Recent Published Posts</CardTitle>
          </CardHeader>
          <CardContent className="pt-1">
            {recentPublished.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line bg-canvas/40 px-4 py-8 text-center text-xs text-ink-3">
                No published Facebook posts yet.
              </p>
            ) : (
              <div className="space-y-2">
                {recentPublished.map((post) => (
                  <div
                    key={post.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-surface-2/50 p-3 ring-1 ring-line/70"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {post.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-3">
                        {post.category}
                      </p>
                    </div>
                    <StatusBadge status="Published" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-line/70 pb-3">
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-4 text-ink-3" />
              Recent Activity
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-1">
            {recentActivity.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line bg-canvas/40 px-4 py-8 text-center text-xs text-ink-3">
                No system activity logged yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentActivity.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-4 border-b border-line/60 pb-2.5 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-ink">
                        {log.action}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-ink-3">
                        {log.description}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-ink-3">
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

function HealthCard({
  icon: Icon,
  label,
  value,
  status,
  tone,
}: {
  icon: typeof Sparkles;
  label: string;
  value: string;
  status: string;
  tone: "brand" | "success" | "neutral";
}) {
  const toneStyles = {
    brand: {
      icon: "bg-brand/15 text-bright ring-brand/25 shadow-[0_0_16px_-8px_rgba(0,212,255,0.75)]",
      rail: "after:via-bright/80 after:shadow-[0_0_12px_rgba(0,212,255,0.7)]",
    },
    success: {
      icon: "bg-success/10 text-success ring-success/20",
      rail: "after:via-success/80 after:shadow-[0_0_12px_rgba(0,214,143,0.65)]",
    },
    neutral: {
      icon: "bg-surface-2 text-ink-2 ring-line",
      rail: "after:via-brand/60 after:shadow-[0_0_10px_rgba(22,119,255,0.55)]",
    },
  }[tone];

  return (
    <Card
      className={`after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:to-transparent ${toneStyles.rail}`}
    >
      <CardContent className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ${toneStyles.icon}`}
          >
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] text-ink-3">{label}</p>
            <p className="truncate text-sm font-medium text-ink">{value}</p>
          </div>
        </div>
        <StatusBadge status={status} />
      </CardContent>
    </Card>
  );
}

function UsageStat({
  icon: Icon,
  label,
  value,
  failed,
}: {
  icon: typeof Sparkles;
  label: string;
  value: number;
  failed: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-2/50 p-3 ring-1 ring-line/70">
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-brand" />
        <span className="text-xs text-ink-3">{label}</span>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold text-ink">{value}</p>
        <p className="text-[10px] text-ink-3">
          {failed > 0 ? `${failed} failed` : "No failures"}
        </p>
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
      <span className="shrink-0 text-ink-3">{label}</span>
      <span
        className={`min-w-0 truncate text-right text-ink-2 ${mono ? "font-mono text-[11px]" : ""}`}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}

function ScheduledPostContent({ post }: { post: ScheduledPostPreview | null }) {
  if (!post) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-canvas/40 px-4 py-6 text-center">
        <p className="text-xs font-medium text-ink-2">No post scheduled</p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
          Generate a post or enable automation to queue publishing.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <p className="text-sm font-medium leading-snug text-ink">{post.title}</p>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={post.status} />
        <span className="text-[11px] text-ink-3">{post.scheduledAt}</span>
      </div>
    </div>
  );
}
