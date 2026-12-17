import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-[10px] border border-line bg-surface-2/70 px-3 py-2 text-sm text-ink transition-[border-color,box-shadow] outline-none placeholder:text-ink-3 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-ink hover:border-brand/35 focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20 focus-visible:shadow-[0_0_20px_-12px_rgba(22,119,255,0.9)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/15 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
