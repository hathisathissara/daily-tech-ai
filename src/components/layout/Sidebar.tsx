"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import {
  LayoutDashboard,
  Sparkles,
  CalendarDays,
  Send,
  Tags,
  SlidersHorizontal,
  Share2,
  Workflow,
  ChartNoAxesCombined,
  ScrollText,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Loader2,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { BrandMark } from "./Logo"
import { Hint } from "@/components/ui/hint"
import { useToast } from "@/components/ui/toast"

interface NavItem {
  label: string
  href: string
  icon: LucideIcon
}

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Content",
    items: [
      { label: "AI Content", href: "/content", icon: Sparkles },
      { label: "Content Calendar", href: "/calendar", icon: CalendarDays },
      { label: "Special Dates", href: "/special-dates", icon: CalendarDays },
      { label: "Published Posts", href: "/published", icon: Send },
      { label: "Topic Manager", href: "/topics", icon: Tags },
    ],
  },
  {
    label: "Configuration",
    items: [
      { label: "AI Settings", href: "/ai-settings", icon: SlidersHorizontal },
      { label: "Facebook Integration", href: "/facebook", icon: Share2 },
      { label: "Automation", href: "/automation", icon: Workflow },
    ],
  },
  {
    label: "Insights",
    items: [
      { label: "Analytics", href: "/analytics", icon: ChartNoAxesCombined },
      { label: "Activity Logs", href: "/logs", icon: ScrollText },
    ],
  },
]

interface SidebarProps {
  onNavigate?: () => void
  collapsed?: boolean
  onToggleCollapse?: () => void
  userEmail?: string
}

export function Sidebar({
  onNavigate,
  collapsed = false,
  onToggleCollapse,
  userEmail = "Administrator",
}: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { error } = useToast()
  const [signingOut, setSigningOut] = useState(false)

  const initials = userEmail
    .split("@")[0]
    .split(/[._-]/)
    .map((part) => part.charAt(0).toUpperCase())
    .slice(0, 2)
    .join("") || "AD"

  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" })
      if (!response.ok) throw new Error(`Logout failed: ${response.status}`)
      router.replace("/login")
    } catch {
      error("Sign out failed", "Please try again.")
      setSigningOut(false)
    }
  }

  return (
    <aside
      className={cn(
        "sidebar-ambient flex h-full flex-col shadow-[1px_0_0_0_rgba(38,54,79,0.8),8px_0_32px_-28px_rgba(22,119,255,0.4)] backdrop-blur-xl transition-[width] duration-200 ease-out",
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Brand */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-line",
          collapsed ? "justify-center px-2" : "justify-between px-4"
        )}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          aria-label="Daily Tech AI dashboard"
          className={cn(
            "flex min-w-0 items-center rounded-lg",
            collapsed ? "justify-center" : "gap-2.5"
          )}
        >
          <BrandMark className="size-8" />
          {!collapsed && (
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[13px] font-semibold tracking-tight text-ink">
                Daily Tech AI
              </span>
              <span className="truncate text-[10px] text-ink-3">
                Automation Console
              </span>
            </span>
          )}
        </Link>
        {onToggleCollapse && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="rounded-lg p-1.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav
        className={cn(
          "flex-1 overflow-y-auto py-4",
          collapsed ? "px-2" : "px-3"
        )}
        aria-label="Primary navigation"
      >
        <div className="space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-3/70">
                  {group.label}
                </p>
              )}
              {collapsed && <div className="mx-2 mb-2 h-px bg-line/70" />}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href)
                  const link = (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group/nav relative flex items-center rounded-lg text-[13px] font-medium transition-colors",
                        collapsed ? "h-9 justify-center" : "h-9 gap-3 px-3",
                        isActive
                          ? "bg-gradient-to-r from-brand/25 via-brand/12 to-transparent text-ink shadow-[0_0_18px_-10px_rgba(22,119,255,0.65)]"
                          : "text-[#7b93b8] hover:bg-brand/10 hover:text-bright"
                      )}
                    >
                      {isActive && (
                        <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-gradient-to-b from-bright to-brand shadow-[0_0_10px_rgba(0,212,255,0.8)]" />
                      )}
                      <item.icon
                        className={cn(
                          "size-[17px] shrink-0",
                          isActive ? "text-bright drop-shadow-[0_0_6px_rgba(0,212,255,0.6)]" : "text-[#7b93b8] group-hover/nav:text-bright"
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  )
                  return collapsed ? (
                    <Hint key={item.href} label={item.label} side="bottom">
                      {link}
                    </Hint>
                  ) : (
                    link
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Footer / profile */}
      <div className="shrink-0 border-t border-line p-3">
        {onToggleCollapse && collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            className="mb-2 flex h-9 w-full items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <PanelLeftOpen className="size-4" />
          </button>
        )}
        <div
          className={cn(
            "flex items-center rounded-xl bg-surface-2/50 ring-1 ring-line",
            collapsed ? "justify-center p-1.5" : "gap-2.5 p-2"
          )}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-[11px] font-semibold text-bright ring-1 ring-brand/25">
            {initials}
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink">Administrator</p>
              <p className="truncate text-[10px] text-ink-3" title={userEmail}>
                {userEmail}
              </p>
            </div>
          )}
          <Hint label="Sign out" side="top">
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              aria-label="Sign out"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
            >
              {signingOut ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <LogOut className="size-4" />
              )}
            </button>
          </Hint>
        </div>
      </div>
    </aside>
  )
}
