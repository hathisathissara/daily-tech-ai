"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  LogOut,
  ShieldCheck,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";
import { navGroups } from "./Sidebar";

interface HeaderProps {
  title?: string;
  onMenuClick: () => void;
  userEmail?: string | null;
}

export function Header({ title, onMenuClick, userEmail }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { error } = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const sectionLabel =
    navGroups.flatMap((group) => group.items).find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    )?.label ?? title ?? "Overview";

  const initials =
    userEmail
      ?.split("@")[0]
      .split(/[._-]/)
      .map((part) => part.charAt(0).toUpperCase())
      .slice(0, 2)
      .join("") || "AD";

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`Logout failed with status ${response.status}`);
      }
      router.replace("/login");
    } catch {
      error("Sign out failed", "Please try again.");
      setSigningOut(false);
    }
  };

  return (
    <header className="dashboard-header-glow sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line bg-header/90 px-4 shadow-[0_12px_32px_-30px_rgba(22,119,255,0.7)] backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="text-ink-2 lg:hidden"
        >
          <Menu className="size-5" />
        </Button>
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium uppercase tracking-[0.12em] text-ink-3">
            Console / {sectionLabel}
          </p>
          <h1 className="truncate text-sm font-semibold tracking-tight text-ink sm:text-base">
            {sectionLabel}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-2 md:flex">
          <ShieldCheck className="size-3.5 text-success" />
          Admin session
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="h-9 gap-2 px-1.5 text-ink-2 sm:px-2"
                aria-label="Account menu"
              />
            }
          >
            <span className="flex size-7 items-center justify-center rounded-lg bg-brand/15 text-[10px] font-semibold text-bright ring-1 ring-brand/25">
              {initials}
            </span>
            <span className="hidden max-w-40 truncate text-xs font-medium sm:inline">
              {userEmail ?? "Administrator"}
            </span>
            <ChevronDown className="hidden size-3.5 text-ink-3 sm:inline" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-1">
                <span className="text-xs font-medium text-ink">Administrator</span>
                <span className="truncate text-[11px] font-normal text-ink-3">
                  {userEmail ?? "Loading account..."}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleLogout}
              disabled={signingOut}
              variant="destructive"
            >
              {signingOut ? (
                <Loader2 className="animate-spin" />
              ) : (
                <LogOut />
              )}
              {signingOut ? "Signing out..." : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
