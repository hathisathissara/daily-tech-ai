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
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-canvas ring-1 ring-brand/30 shadow-[0_0_18px_-8px_rgba(0,212,255,0.7)]",
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.jpg"
        alt="Daily Tech AI logo"
        className={cn("size-full object-cover", iconClassName)}
      />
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
