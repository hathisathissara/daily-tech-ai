import type { DailyMetric } from "@/types/dashboard"
import { ChartNoAxesCombined } from "lucide-react"
import { EmptyState } from "@/components/ui/empty-state"

interface PerformanceChartProps {
  data: DailyMetric[]
}

export function PerformanceChart({ data }: PerformanceChartProps) {
  if (!data || data.length === 0) {
    return (
      <EmptyState
        compact
        icon={ChartNoAxesCombined}
        title="No publishing metrics yet"
        description="Daily publishing and failure activity will appear here once posts are processed."
      />
    )
  }

  const maxVal = Math.max(1, ...data.map((d) => d.published + d.failed))

  return (
    <div className="space-y-5">
      <div className="flex h-48 items-end gap-1.5 sm:gap-2.5">
        {data.map((item) => {
          const total = item.published + item.failed
          const publishedHeight = total === 0 ? 0 : Math.max(2, Math.round((item.published / maxVal) * 100))
          const failedHeight = total === 0 ? 0 : Math.max(2, Math.round((item.failed / maxVal) * 100))
          return (
            <div key={item.date} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
              <div className="relative flex h-[150px] w-full max-w-9 flex-col justify-end overflow-hidden rounded-md bg-canvas/60 ring-1 ring-line/60">
                <div className="absolute inset-x-0 bottom-0 h-px bg-line/60" />
                <div className="absolute inset-x-0 bottom-1/2 h-px bg-line/40" />
                <div
                  className="w-full rounded-t-[3px] bg-brand/80 transition-all duration-300 group-hover:bg-brand"
                  style={{ height: `${publishedHeight}%` }}
                  title={`Published: ${item.published}`}
                />
                <div
                  className="w-full rounded-b-[2px] bg-danger/60 transition-all duration-300 group-hover:bg-danger/80"
                  style={{ height: `${failedHeight}%` }}
                  title={`Failed: ${item.failed}`}
                />
              </div>
              <span className="text-[10px] whitespace-nowrap text-ink-3">{item.date}</span>
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-4 border-t border-line/70 pt-3 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-brand" />
          Published
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-danger/70" />
          Failed
        </span>
      </div>
    </div>
  )
}
