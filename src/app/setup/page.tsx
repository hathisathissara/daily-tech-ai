"use client";

import { useEffect, useState } from "react";
import { Cpu, ShieldPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SetupPage() {
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/setup")
      .then((res) => res.json())
      .then((data) => {
        if (!data.needsSetup) {
          window.location.href = "/login";
        } else {
          setChecking(false);
        }
      })
      .catch(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Setup failed.");
      } else {
        window.location.href = "/login";
      }
    } catch {
      setError("Network error while creating admin account.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070709] text-sm text-zinc-400">
        Checking system initialization...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#070709] px-4">
      <Card className="w-full max-w-md border-zinc-800/80 bg-[#0d0d10]">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700/80 bg-zinc-900 text-zinc-100">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-xl font-semibold tracking-tight text-zinc-100">
              Initial Admin Setup
            </CardTitle>
            <p className="mt-1 text-xs text-zinc-400">
              Create your primary administrator account for Daily Tech AI
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs text-zinc-300">
                Admin Email
              </Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourdomain.com"
                className="border-zinc-800 bg-zinc-950 text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs text-zinc-300">
                Password (min. 10 characters)
              </Label>
              <Input
                id="password"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="border-zinc-800 bg-zinc-950 text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm" className="text-xs text-zinc-300">
                Confirm Password
              </Label>
              <Input
                id="confirm"
                type="password"
                required
                minLength={10}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••••••"
                className="border-zinc-800 bg-zinc-950 text-zinc-100"
              />
            </div>

            {error && (
              <p className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="w-full bg-zinc-100 text-zinc-950 hover:bg-white"
            >
              <ShieldPlus className="mr-2 h-4 w-4" />
              {submitting ? "Creating Admin..." : "Complete Setup"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}