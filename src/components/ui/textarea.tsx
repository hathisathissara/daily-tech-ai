import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-20 w-full rounded-[10px] border border-line bg-surface-2/70 px-3 py-2.5 text-sm leading-relaxed text-ink transition-[border-color,box-shadow] outline-none placeholder:text-ink-3 hover:border-brand/35 focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20 focus-visible:shadow-[0_0_20px_-12px_rgba(22,119,255,0.9)] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/15 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
