import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-[10px] border border-line bg-canvas/60 px-3 py-2 text-sm text-ink transition-colors outline-none placeholder:text-ink-3/80 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-ink focus-visible:border-brand/60 focus-visible:ring-3 focus-visible:ring-brand/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/15 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
