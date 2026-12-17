import { AlertTriangle, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface ErrorStateProps {
  message?: string
  description?: string
  onRetry?: () => void
  className?: string
}

export function ErrorState({
  message = "Something went wrong",
  description,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-danger/20 bg-danger/[0.04] px-5 py-10 text-center",
        className
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-xl bg-danger/10 text-danger ring-1 ring-danger/20">
        <AlertTriangle className="size-[18px]" />
      </div>
      <p className="mt-4 text-sm font-medium text-ink">{message}</p>
      {description && (
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-3">
          {description}
        </p>
      )}
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RotateCw className="size-3.5" />
          Try again
        </Button>
      )}
    </div>
  )
}
