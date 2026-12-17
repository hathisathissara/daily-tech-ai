import Link from "next/link"
import { cn } from "@/lib/utils"

interface BrandMarkProps {
  className?: string
  iconClassName?: string
}

export function BrandMark({ className, iconClassName }: BrandMarkProps) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-brand/25 to-bright/10 text-bright ring-1 ring-brand/30 shadow-[0_0_18px_-8px_rgba(0,212,255,0.7)]",
        className
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("size-1/2", iconClassName)}
        aria-hidden="true"
      >
        <rect x="5.5" y="5.5" width="13" height="13" rx="3" />
        <path d="M9 9.5h6M9 12.5h6M9 15.5h3.5" />
        <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
      </svg>
    </span>
  )
}

interface LogoProps {
  href?: string
  subtitle?: string
  className?: string
  compact?: boolean
}

export function Logo({
  href,
  subtitle = "Automation Platform",
  className,
  compact = false,
}: LogoProps) {
  const content = (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark className="size-8" />
      {!compact && (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[13px] font-semibold tracking-tight text-ink">
            Daily Tech AI
          </span>
          <span className="truncate text-[10px] text-ink-3">{subtitle}</span>
        </span>
      )}
    </span>
  )

  return href ? (
    <Link href={href} className="rounded-lg" aria-label="Daily Tech AI home">
      {content}
    </Link>
  ) : (
    content
  )
}
