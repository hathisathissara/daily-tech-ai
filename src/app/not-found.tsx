import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LogIn, SearchX } from "lucide-react";
import { BrandMark } from "@/components/layout/Logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found | Daily Tech AI",
  description: "The page you are looking for does not exist.",
};

export default function NotFound() {
  return (
    <main className="ambient-field relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4 py-12 sm:px-6">
      <div
        className="auth-grid pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/3 -left-40 size-96 rounded-full bg-brand/10 blur-[120px]"
        aria-hidden="true"
      />

      <section className="neon-shadow relative w-full max-w-lg overflow-hidden rounded-2xl bg-surface/90 p-6 ring-1 ring-line backdrop-blur-xl sm:p-10">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/dashboard"
            aria-label="Daily Tech AI dashboard"
            className="rounded-lg"
          >
            <BrandMark className="size-9" />
          </Link>
          <span className="inline-flex items-center rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-medium tracking-wider text-ink-3 uppercase">
            HTTP 404
          </span>
        </div>

        <div className="mt-10 flex flex-col items-center text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-brand/15 text-bright ring-1 ring-brand/25 shadow-[0_0_18px_-8px_rgba(0,212,255,0.8)]">
            <SearchX className="size-5" />
          </span>

          <p className="mt-6 font-heading text-6xl leading-none font-semibold tracking-tight text-ink">
            404
          </p>
          <h1 className="mt-3 font-heading text-lg font-semibold tracking-tight text-ink sm:text-xl">
            Page not found
          </h1>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-3 sm:text-[13px]">
            The page you&apos;re looking for may have been moved, deleted, or
            never existed.
          </p>

          <div className="mt-8 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              href="/dashboard"
              className={buttonVariants({ size: "sm" })}
            >
              <ArrowLeft className="size-4" />
              Back to dashboard
            </Link>
            <Link
              href="/login"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <LogIn className="size-4" />
              Go to sign in
            </Link>
          </div>
        </div>

        <div className="mt-10 border-t border-line pt-5 text-center text-[11px] text-ink-3">
          Daily Tech AI · Automation Console
        </div>
      </section>
    </main>
  );
}
