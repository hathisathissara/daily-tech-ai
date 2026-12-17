import { cn } from "@/lib/utils"

interface HintProps {
  label: string
  children: React.ReactNode
  side?: "top" | "bottom"
  className?: string
}

/** Lightweight, CSS-only tooltip for icon buttons and compact controls. */
export function Hint({ label, children, side = "top", className }: HintProps) {
  return (
    <span className={cn("group/hint relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 rounded-md bg-surface-2 px-2 py-1 text-[10px] font-medium whitespace-nowrap text-ink opacity-0 shadow-lg ring-1 ring-line transition-opacity duration-150 group-hover/hint:opacity-100 group-focus-within/hint:opacity-100",
          side === "top" ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"
        )}
      >
        {label}
      </span>
    </span>
  )
}
