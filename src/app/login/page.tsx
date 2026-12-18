"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ArrowRight,
  Sparkles,
  CalendarCheck,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/layout/Logo";

const highlights = [
  {
    icon: Sparkles,
    title: "AI-generated content",
    description: "Researched, written, and illustrated automatically.",
  },
  {
    icon: CalendarCheck,
    title: "Daily scheduling",
    description: "One polished post, ready for its publishing window.",
  },
  {
    icon: Share2,
    title: "Facebook publishing",
    description: "Publish manually or let the automation handle it.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; invalid: boolean } | null>(
    null
  );
  const [fieldError, setFieldError] = useState<{
    email?: string;
    password?: string;
  }>({});

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);

    const errors: { email?: string; password?: string } = {};
    if (!email.trim()) errors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Password is required.";
    setFieldError(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({
          text: data.error || "Unable to sign in. Please try again.",
          invalid: true,
        });
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      setMessage({
        text: "Network error. Check your connection and try again.",
        invalid: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="ambient-field relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4 py-10 sm:px-6 lg:px-12">
      <div className="auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div
        className="pointer-events-none absolute top-1/3 -left-40 size-96 rounded-full bg-brand/10 blur-[120px]"
        aria-hidden="true"
      />

      <div className="neon-shadow relative grid w-full max-w-5xl overflow-hidden rounded-2xl bg-surface/90 ring-1 ring-line backdrop-blur-xl lg:grid-cols-2">
        {/* Brand / marketing panel */}
        <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar/95 p-10 lg:flex">
          <div
            className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-bright/10 blur-[90px]"
            aria-hidden="true"
          />
          <div className="relative">
            <BrandMark className="size-16 rounded-xl" />
            <p className="mt-5 font-heading text-2xl font-semibold tracking-tight text-ink">
              Daily Tech AI
            </p>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-3">
              Your automated technology content engine — from research to
              published Facebook post.
            </p>
          </div>

          <div className="relative space-y-5">
            {highlights.map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-bright ring-1 ring-brand/25 shadow-[0_0_16px_-8px_rgba(0,212,255,0.8)]">
                  <item.icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-xs text-ink-3">{item.description}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="relative flex items-center gap-2 border-t border-line pt-5 text-[11px] text-ink-3">
            <ShieldCheck className="size-3.5 text-success" />
            Secure administrator access
          </div>
        </section>

        {/* Sign-in form */}
        <section className="bg-surface/70 p-6 sm:p-10">
          <div className="mx-auto w-full max-w-sm">
            <div className="lg:hidden">
              <div className="flex items-center gap-3">
                <BrandMark className="size-12 rounded-xl" />
                <div className="min-w-0">
                  <p className="font-heading text-lg font-semibold tracking-tight text-ink">
                    Daily Tech AI
                  </p>
                  <p className="text-[11px] text-ink-3">Automation Platform</p>
                </div>
              </div>
            </div>
            <div className="mt-5 lg:mt-0">
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
                Welcome back
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-3">
                Sign in to manage your AI-powered content automation.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  enterKeyHint="next"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setFieldError((prev) => ({ ...prev, email: undefined }));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      document.getElementById("password")?.focus();
                    }
                  }}
                  placeholder="admin@yourdomain.com"
                  aria-invalid={Boolean(fieldError.email)}
                  aria-describedby={fieldError.email ? "email-error" : undefined}
                  disabled={loading}
                />
                {fieldError.email && (
                  <p id="email-error" className="text-[11px] text-danger">
                    {fieldError.email}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="go"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldError((prev) => ({ ...prev, password: undefined }));
                    }}
                    placeholder="Enter your password"
                    className="pr-10"
                    aria-invalid={Boolean(fieldError.password)}
                    aria-describedby={
                      fieldError.password ? "password-error" : undefined
                    }
                    disabled={loading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-1 -translate-y-1/2 rounded-lg p-2 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
                {fieldError.password && (
                  <p id="password-error" className="text-[11px] text-danger">
                    {fieldError.password}
                  </p>
                )}
              </div>

              {message && (
                <p
                  role="alert"
                  className="rounded-[10px] border border-danger/20 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-danger"
                >
                  {message.text}
                </p>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Lock className="size-4" />
                )}
                {loading ? "Signing in..." : "Sign in"}
                {!loading && <ArrowRight className="ml-auto size-4" />}
              </Button>
            </form>

            <div className="mt-8 space-y-3 text-center">
              <p className="text-[11px] leading-relaxed text-ink-3">
                Access is limited to the workspace administrator.
              </p>
              <nav
                aria-label="Legal"
                className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-ink-3"
              >
                <Link
                  href="/privacy-policy"
                  className="rounded-sm transition-colors hover:text-bright hover:underline"
                >
                  Privacy Policy
                </Link>
                <span aria-hidden="true" className="text-ink-3/50">
                  ·
                </span>
                <Link
                  href="/terms"
                  className="rounded-sm transition-colors hover:text-bright hover:underline"
                >
                  Terms of Service
                </Link>
                <span aria-hidden="true" className="text-ink-3/50">
                  ·
                </span>
                <Link
                  href="/data-deletion"
                  className="rounded-sm transition-colors hover:text-bright hover:underline"
                >
                  User Data Deletion
                </Link>
              </nav>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
