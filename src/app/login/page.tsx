"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cpu, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage(data.error || "Authentication endpoint not active yet (Phase 2).");
      } else {
        router.push("/dashboard");
      }
    } catch {
      setMessage("Authentication API will be connected in Phase 2.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#070709] px-4">
      <Card className="w-full max-w-md border-zinc-800/80 bg-[#0d0d10]">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700/80 bg-zinc-900 text-zinc-100">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-xl font-semibold tracking-tight text-zinc-100">
              Daily Tech AI
            </CardTitle>
            <p className="mt-1 text-xs text-zinc-400">
              Sign in to the administrator control panel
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
                placeholder="admin@dailytechai.com"
                className="border-zinc-800 bg-zinc-950 text-zinc-100 placeholder:text-zinc-600"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs text-zinc-300">
                Password
              </Label>
              <Input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="border-zinc-800 bg-zinc-950 text-zinc-100 placeholder:text-zinc-600"
              />
            </div>

            {message && (
              <p className="rounded-md border border-zinc-800 bg-zinc-900/80 px-3 py-2 text-xs text-zinc-300">
                {message}
              </p>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-zinc-100 text-zinc-950 hover:bg-white"
            >
              <Lock className="mr-2 h-3.5 w-3.5" />
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}