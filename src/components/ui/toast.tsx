"use client"

import * as React from "react"
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react"
import { cn } from "@/lib/utils"

type ToastVariant = "success" | "error" | "warning" | "info"

interface ToastItem {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastContextValue {
  push: (item: Omit<ToastItem, "id">) => void
  dismiss: (id: number) => void
}

const ToastContext = React.createContext<ToastContextValue | null>(null)

const variantConfig: Record<
  ToastVariant,
  { icon: React.ComponentType<{ className?: string }>; accent: string; ring: string }
> = {
  success: {
    icon: CheckCircle2,
    accent: "text-success",
    ring: "border-success/25",
  },
  error: {
    icon: XCircle,
    accent: "text-danger",
    ring: "border-danger/25",
  },
  warning: {
    icon: AlertTriangle,
    accent: "text-warning",
    ring: "border-warning/25",
  },
  info: {
    icon: Info,
    accent: "text-info",
    ring: "border-info/30",
  },
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([])
  const nextId = React.useRef(0)
  const timers = React.useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  const dismiss = React.useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id))
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
  }, [])

  const push = React.useCallback(
    (item: Omit<ToastItem, "id">) => {
      const id = ++nextId.current
      setItems((current) => [...current.slice(-3), { ...item, id }])
      const timer = setTimeout(() => dismiss(id), 4500)
      timers.current.set(id, timer)
    },
    [dismiss]
  )

  React.useEffect(() => {
    const map = timers.current
    return () => {
      map.forEach((timer) => clearTimeout(timer))
      map.clear()
    }
  }, [])

  const context = React.useMemo(() => ({ push, dismiss }), [push, dismiss])

  return (
    <ToastContext.Provider value={context}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-3 top-3 z-[100] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:top-5 sm:w-[380px]"
      >
        {items.map((item) => {
          const config = variantConfig[item.variant]
          const Icon = config.icon
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                "enter pointer-events-auto flex w-full items-start gap-3 rounded-xl bg-surface/95 p-3.5 shadow-[0_18px_50px_-24px_rgba(3,7,18,0.95),0_0_24px_-16px_rgba(22,119,255,0.45)] ring-1 backdrop-blur-xl",
                config.ring
              )}
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", config.accent)} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-ink">{item.title}</p>
                {item.description && (
                  <p className="mt-1 text-xs leading-relaxed text-ink-3">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-0.5 text-ink-3 transition-colors hover:bg-surface hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = React.useContext(ToastContext)
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider")
  }

  return React.useMemo(
    () => ({
      toast: context.push,
      success: (title: string, description?: string) =>
        context.push({ title, description, variant: "success" }),
      error: (title: string, description?: string) =>
        context.push({ title, description, variant: "error" }),
      warning: (title: string, description?: string) =>
        context.push({ title, description, variant: "warning" }),
      info: (title: string, description?: string) =>
        context.push({ title, description, variant: "info" }),
      dismiss: context.dismiss,
    }),
    [context]
  )
}
