import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon: LucideIcon
  hint?: string
  tone?: "brand" | "success" | "violet" | "warning" | "danger" | "neutral"
  className?: string
}

const toneStyles = {
  brand: {
    icon: "bg-brand/15 text-bright ring-brand/25 shadow-[0_0_14px_-8px_rgba(0,212,255,0.7)]",
    panel: "from-brand/12 before:via-brand/70 after:via-bright after:shadow-[0_0_12px_rgba(0,212,255,0.7)]",
  },
  success: {
    icon: "bg-success/10 text-success ring-success/20",
    panel: "from-success/10 before:via-success/70 after:via-success after:shadow-[0_0_12px_rgba(0,214,143,0.65)]",
  },
  violet: {
    icon: "bg-violet-500/15 text-violet-300 ring-violet-400/25 shadow-[0_0_14px_-8px_rgba(139,92,246,0.7)]",
    panel: "from-violet-500/12 before:via-violet-400/70 after:via-violet-400 after:shadow-[0_0_12px_rgba(139,92,246,0.7)]",
  },
  warning: {
    icon: "bg-warning/10 text-warning ring-warning/20",
    panel: "from-warning/10 before:via-warning/70 after:via-warning after:shadow-[0_0_12px_rgba(245,158,11,0.65)]",
  },
  danger: {
    icon: "bg-danger/10 text-danger ring-danger/20",
    panel: "from-danger/10 before:via-danger/70 after:via-danger after:shadow-[0_0_12px_rgba(239,68,68,0.65)]",
  },
  neutral: {
    icon: "bg-surface-2 text-ink-2 ring-line",
    panel: "from-surface-2/30 before:via-line after:via-line",
  },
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
        "group/stat relative flex min-w-0 flex-col justify-between overflow-hidden rounded-xl bg-gradient-to-br to-surface p-4 ring-1 ring-line backdrop-blur-xl transition-[box-shadow,border-color] duration-200 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:to-transparent after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:to-transparent hover:shadow-[0_16px_42px_-30px_rgba(22,119,255,0.8)] hover:ring-brand/35",
        toneStyles[tone].panel,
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
            toneStyles[tone].icon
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
