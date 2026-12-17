import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[background-color,border-color,color,transform,box-shadow] duration-150 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/45 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-danger aria-invalid:ring-3 aria-invalid:ring-danger/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-r from-brand to-[#2563eb] text-white font-semibold shadow-[0_6px_20px_-8px_rgba(22,119,255,0.75),0_1px_0_rgb(255_255_255/0.16)_inset] hover:brightness-110 hover:shadow-[0_8px_26px_-8px_rgba(22,119,255,0.9),0_1px_0_rgb(255_255_255/0.2)_inset] active:from-[#0f68e6] active:to-[#1d4ed8]",
        outline:
          "border-line bg-surface-2/60 text-ink-2 hover:border-brand/45 hover:bg-surface-2 hover:text-ink hover:shadow-[0_0_18px_-10px_rgba(22,119,255,0.6)] aria-expanded:bg-surface-2 aria-expanded:text-ink",
        secondary:
          "border border-line bg-surface-2 text-ink hover:border-brand/35 hover:bg-[#15233a] aria-expanded:bg-surface-2",
        ghost:
          "text-ink-2 hover:bg-brand/10 hover:text-bright aria-expanded:bg-surface-2 aria-expanded:text-ink",
        destructive:
          "border-danger/20 bg-danger/10 text-danger hover:border-danger/30 hover:bg-danger/15 focus-visible:ring-danger/25",
        link: "text-bright underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-3.5",
        xs: "h-7 gap-1 rounded-lg px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-lg px-2.5 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-2 px-4",
        icon: "size-9",
        "icon-xs": "size-7 rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 rounded-lg",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
