"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Sparkles,
  CalendarDays,
  Send,
  Tags,
  Share2,
  Sliders,
  Clock,
  BarChart3,
  ScrollText,
  Cpu,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const navItems = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "AI Content", href: "/content", icon: Sparkles },
  { label: "Content Calendar", href: "/calendar", icon: CalendarDays },
  { label: "Published Posts", href: "/published", icon: Send },
  { label: "Topic Manager", href: "/topics", icon: Tags },
  { label: "Facebook Integration", href: "/facebook", icon: Share2 },
  { label: "AI Settings", href: "/ai-settings", icon: Sliders },
  { label: "Automation", href: "/automation", icon: Clock },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Activity Logs", href: "/logs", icon: ScrollText },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-64 flex-col border-r border-zinc-800/80 bg-[#09090c]">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-zinc-800/80 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700/80 bg-gradient-to-b from-zinc-800 to-zinc-950 text-zinc-100 shadow-sm">
          <Cpu className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            Daily Tech AI
          </span>
          <span className="text-[11px] text-zinc-500">
            Automation Platform
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-zinc-900 text-white shadow-xs ring-1 ring-zinc-800"
                  : "text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200"
              )}
            >
              <item.icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-zinc-100" : "text-zinc-500"
                )}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer info */}
      <div className="border-t border-zinc-800/80 p-4">
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3">
          <p className="text-xs font-medium text-zinc-300">Schedule Window</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            08:00 AM Asia/Colombo (Daily)
          </p>
        </div>
      </div>
    </aside>
  );
}