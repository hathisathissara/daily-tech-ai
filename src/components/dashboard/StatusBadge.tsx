import { cn } from "@/lib/utils"

const toneStyles: Record<string, string> = {
  success:
    "border-success/20 bg-success/10 text-success",
  operational:
    "border-success/20 bg-success/10 text-success",
  published:
    "border-success/20 bg-success/10 text-success",
  enabled:
    "border-success/20 bg-success/10 text-success",
  connected:
    "border-success/20 bg-success/10 text-success",
  active:
    "border-success/20 bg-success/10 text-success",
  "active (fallback)":
    "border-warning/25 bg-warning/10 text-warning",
  available:
    "border-success/20 bg-success/10 text-success",
  completed:
    "border-success/20 bg-success/10 text-success",
  warning:
    "border-warning/20 bg-warning/10 text-warning",
  scheduled:
    "border-brand/25 bg-brand/15 text-bright",
  publishing:
    "border-warning/20 bg-warning/10 text-warning",
  pending:
    "border-warning/20 bg-warning/10 text-warning",
  running:
    "border-brand/25 bg-brand/15 text-bright",
  info: "border-info/30 bg-info/10 text-info",
  generated:
    "border-line bg-surface-2 text-ink-2",
  draft: "border-line bg-surface-2 text-ink-3",
  disconnected:
    "border-line bg-surface-2 text-ink-3",
  disabled:
    "border-line bg-surface-2 text-ink-3",
  inactive:
    "border-line bg-surface-2 text-ink-3",
  excluded:
    "border-line bg-surface-2 text-ink-3",
  skipped:
    "border-line bg-surface-2 text-ink-3",
  used: "border-line bg-surface-2 text-ink-2",
  error: "border-danger/20 bg-danger/10 text-danger",
  failed: "border-danger/20 bg-danger/10 text-danger",
  expired: "border-danger/20 bg-danger/10 text-danger",
  "quota exceeded": "border-danger/20 bg-danger/10 text-danger",
  "rate limited": "border-warning/20 bg-warning/10 text-warning",
  "not configured":
    "border-warning/20 bg-warning/10 text-warning",
}

interface StatusBadgeProps {
  status: string
  className?: string
  dot?: boolean
}

export function StatusBadge({
  status,
  className,
  dot = true,
}: StatusBadgeProps) {
  const key = status.toLowerCase().replace(/[\s_]+/g, " ").trim()
  const style = toneStyles[key] ?? "border-line bg-surface-2 text-ink-2"

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        style,
        className
      )}
    >
      {dot && <span className="size-1.5 shrink-0 rounded-full bg-current opacity-90" />}
      {status}
    </span>
  )
}
