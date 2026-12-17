"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sidebar } from "./Sidebar";

interface HeaderProps {
  title?: string;
}

export function Header({ title = "Overview" }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const router = useRouter();

  const handleLogout = async () => {
    if (isSigningOut) return;

    setIsSigningOut(true);
    setLogoutError(null);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`Logout request failed with status ${response.status}.`);
      }
      router.replace("/login");
    } catch (error) {
      console.error("Logout failed:", error);
      setLogoutError("Sign out failed. Please try again.");
      setIsSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-zinc-800/80 bg-[#070709]/85 px-4 backdrop-blur-md lg:px-8">
      <div className="flex items-center gap-3">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
            }
          />
          <SheetContent
            side="left"
            className="w-64 border-zinc-800 bg-[#09090c] p-0"
          >
            <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            <Sidebar onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>

        <h1 className="text-base font-semibold tracking-tight text-zinc-100 sm:text-lg">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/60 px-3 py-1 text-xs text-zinc-400 sm:flex">
          <ShieldCheck className="h-3.5 w-3.5 text-zinc-300" />
          <span>Admin Session</span>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-zinc-800 bg-zinc-900/80 text-xs text-zinc-200 hover:bg-zinc-800 hover:text-white"
              >
                Admin
              </Button>
            }
          />
          <DropdownMenuContent
            align="end"
            className="w-48 border-zinc-800 bg-[#0d0d10] text-zinc-200"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-zinc-400">
                Administrator
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="bg-zinc-800" />
            <DropdownMenuItem
              onClick={handleLogout}
              disabled={isSigningOut}
              className="cursor-pointer text-xs text-red-400 focus:bg-zinc-900 focus:text-red-300"
            >
              <LogOut className="mr-2 h-3.5 w-3.5" />
              {isSigningOut ? "Signing out..." : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="outline"
          size="sm"
          onClick={handleLogout}
          disabled={isSigningOut}
          aria-busy={isSigningOut}
          className="h-8 border-zinc-800 bg-zinc-900/80 text-xs text-zinc-200 hover:bg-zinc-800 hover:text-white"
        >
          <LogOut className="mr-2 h-3.5 w-3.5" />
          {isSigningOut ? "Signing out..." : "Logout"}
        </Button>
      </div>
      {logoutError && (
        <div
          role="alert"
          className="absolute right-4 top-full mt-2 rounded-md border border-red-500/30 bg-[#0d0d10] px-3 py-2 text-xs text-red-400 shadow-lg"
        >
          {logoutError}
        </div>
      )}
    </header>
  );
}