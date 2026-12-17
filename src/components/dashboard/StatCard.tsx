import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  hint?: string
  tone?: "brand" | "success" | "warning" | "danger" | "neutral"
  className?: string
}

const toneStyles = {
  brand: "bg-brand/10 text-brand ring-brand/15",
  success: "bg-success/10 text-success ring-success/15",
  warning: "bg-warning/10 text-warning ring-warning/15",
  danger: "bg-danger/10 text-danger ring-danger/15",
  neutral: "bg-surface-2 text-ink-2 ring-line",
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  hint,
  tone = "brand",
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "group/stat flex min-w-0 flex-col justify-between rounded-xl bg-surface p-4 ring-1 ring-line transition-colors hover:ring-[#35404e]",
        className
      )}
      title={hint}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">
          {title}
        </p>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg ring-1",
            toneStyles[tone]
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-4 space-y-1">
        <p className="font-heading text-2xl font-semibold tracking-tight tabular-nums text-ink">
          {value}
        </p>
        {subtitle && <p className="truncate text-[11px] text-ink-3">{subtitle}</p>}
      </div>
    </div>
  )
}
