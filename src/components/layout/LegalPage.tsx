import Link from "next/link";
import { BrandMark } from "./Logo";
import { Card, CardContent } from "@/components/ui/card";

interface LegalPageProps {
  eyebrow?: string;
  title: string;
  description?: string;
  updatedAt?: string;
  lastUpdated?: string;
  children: React.ReactNode;
}

export function LegalPage({
  eyebrow,
  title,
  description,
  updatedAt,
  lastUpdated,
  children,
}: LegalPageProps) {
  const updatedLabel = updatedAt || lastUpdated;
  return (
    <main className="ambient-field relative min-h-screen overflow-hidden bg-canvas px-4 py-10 sm:px-6 sm:py-16">
      <div className="auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-3xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link href="/login" className="flex items-center gap-2.5 rounded-lg">
            <BrandMark className="size-8" />
            <span className="flex flex-col leading-tight">
              <span className="text-[13px] font-semibold tracking-tight text-ink">
                Daily Tech AI
              </span>
              <span className="text-[10px] text-ink-3">Automation Platform</span>
            </span>
          </Link>
          <Link
            href="/login"
            className="rounded-lg px-2.5 py-1.5 text-xs text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            Back to sign in
          </Link>
        </div>

        <Card>
          <CardContent className="space-y-6 p-6 sm:p-8">
            <div className="space-y-1.5 border-b border-line/70 pb-5">
              {eyebrow && (
                <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-brand">
                  {eyebrow}
                </p>
              )}
              <h1 className="font-heading text-xl font-semibold tracking-tight text-ink">
                {title}
              </h1>
              {description && (
                <p className="max-w-2xl text-[13px] leading-relaxed text-ink-3">
                  {description}
                </p>
              )}
              {updatedLabel && (
                <p className="text-[11px] text-ink-3">
                  Last updated: {updatedLabel}
                </p>
              )}
            </div>
            <div className="space-y-6 text-sm leading-relaxed text-ink-2">
              {children}
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pb-4 text-[11px] text-ink-3">
          <Link href="/privacy-policy" className="hover:text-bright hover:underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-bright hover:underline">
            Terms of Service
          </Link>
          <Link href="/data-deletion" className="hover:text-bright hover:underline">
            Data Deletion
          </Link>
        </div>
      </div>
    </main>
  );
}

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <div className="text-[13px] leading-relaxed text-ink-3">{children}</div>
    </section>
  );
}
