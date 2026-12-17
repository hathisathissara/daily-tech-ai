"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Loader2,
  ShieldPlus,
  ArrowRight,
  Sparkles,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandMark } from "@/components/layout/Logo";

export default function SetupPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{
    email?: string;
    password?: string;
    confirm?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/setup")
      .then((res) => res.json())
      .then((data) => {
        if (!data.needsSetup) {
          router.replace("/login");
        } else {
          setChecking(false);
        }
      })
      .catch(() => setChecking(false));
  }, [router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const errors: { email?: string; password?: string; confirm?: string } = {};
    if (!email.trim()) errors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      errors.email = "Enter a valid email address.";
    if (password.length < 10)
      errors.password = "Use at least 10 characters.";
    if (password !== confirm) errors.confirm = "Passwords do not match.";
    setFieldError(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Setup failed. Please try again.");
      } else {
        router.replace("/login");
      }
    } catch {
      setError("Network error while creating admin account.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <main className="ambient-field flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-4">
        <BrandMark className="size-10" />
        <div className="flex items-center gap-2 text-sm text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          Checking system initialization...
        </div>
      </main>
    );
  }

  return (
    <main className="ambient-field relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4 py-10 sm:px-6 lg:px-12">
      <div className="auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div
        className="pointer-events-none absolute top-1/3 -left-40 size-96 rounded-full bg-brand/10 blur-[120px]"
        aria-hidden="true"
      />

      <div className="neon-shadow relative grid w-full max-w-5xl overflow-hidden rounded-2xl bg-surface/90 ring-1 ring-line backdrop-blur-xl lg:grid-cols-2">
        <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar/95 p-10 lg:flex">
          <div
            className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-bright/10 blur-[90px]"
            aria-hidden="true"
          />
          <div className="relative">
            <BrandMark className="size-10" />
            <p className="mt-6 font-heading text-2xl font-semibold tracking-tight text-ink">
              Daily Tech AI
            </p>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-3">
              One-time setup to create the administrator account for your
              automation workspace.
            </p>
          </div>

          <div className="relative space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-bright ring-1 ring-brand/25 shadow-[0_0_16px_-8px_rgba(0,212,255,0.8)]">
                <Sparkles className="size-4" />
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Private by default</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  Credentials are hashed and stored securely server-side.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-bright ring-1 ring-brand/25 shadow-[0_0_16px_-8px_rgba(0,212,255,0.8)]">
                <LockKeyhole className="size-4" />
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Full control</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  Configure AI, Facebook, and automation from one console.
                </p>
              </div>
            </div>
          </div>

          <div className="relative border-t border-line pt-5 text-[11px] text-ink-3">
            This page is available only until setup is complete.
          </div>
        </section>

        <section className="bg-surface/70 p-6 sm:p-10">
          <div className="mx-auto w-full max-w-sm">
            <div className="lg:hidden">
              <BrandMark className="size-9" />
            </div>
            <div className="mt-5 lg:mt-0">
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
                Create admin account
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-3">
                Set up the credentials you&apos;ll use to access the console.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email">Admin email</Label>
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
                  disabled={submitting}
                />
                {fieldError.email && (
                  <p className="text-[11px] text-danger">{fieldError.email}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    enterKeyHint="next"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldError((prev) => ({ ...prev, password: undefined }));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        document.getElementById("confirm")?.focus();
                      }
                    }}
                    placeholder="At least 10 characters"
                    className="pr-10"
                    aria-invalid={Boolean(fieldError.password)}
                    disabled={submitting}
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
                  <p className="text-[11px] text-danger">{fieldError.password}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm">Confirm password</Label>
                <Input
                  id="confirm"
                  name="confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(event.target.value);
                    setFieldError((prev) => ({ ...prev, confirm: undefined }));
                  }}
                  placeholder="Re-enter your password"
                  aria-invalid={Boolean(fieldError.confirm)}
                  disabled={submitting}
                />
                {fieldError.confirm && (
                  <p className="text-[11px] text-danger">{fieldError.confirm}</p>
                )}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-[10px] border border-danger/20 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-danger"
                >
                  {error}
                </p>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <ShieldPlus className="size-4" />
                )}
                {submitting ? "Creating admin..." : "Complete setup"}
                {!submitting && <ArrowRight className="ml-auto size-4" />}
              </Button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
