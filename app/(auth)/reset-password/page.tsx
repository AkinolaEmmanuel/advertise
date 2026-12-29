"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Button from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import toast from "react-hot-toast";

type LinkState = "checking" | "ready" | "invalid";

/**
 * Accepts every reset-link format we send:
 *   ?token_hash=...&type=recovery         (our Resend email)
 *   #access_token=...&refresh_token=...   (Supabase's own recovery email)
 *   an existing recovery session          (older links via /auth/callback)
 */
async function establishRecoverySession(): Promise<boolean> {
  const supabase = createClient();
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));

  const tokenHash = url.searchParams.get("token_hash");
  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    window.history.replaceState(null, "", url.pathname);
    return !error;
  }

  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    window.history.replaceState(null, "", url.pathname);
    return !error;
  }

  if (hash.get("error") || url.searchParams.get("error")) return false;

  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [linkState, setLinkState] = useState<LinkState>("checking");
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    establishRecoverySession()
      .then((ok) => {
        if (!cancelled) setLinkState(ok ? "ready" : "invalid");
      })
      .catch(() => {
        if (!cancelled) setLinkState("invalid");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      toast.error(error.message);
      setIsLoading(false);
      return;
    }

    toast.success("Password updated! You're signed in.");
    router.push("/dashboard");
    router.refresh();
  }

  if (linkState === "checking") {
    return (
      <div className="flex flex-col items-center py-10 text-muted text-sm gap-3">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-white border-t-transparent" />
        Checking your reset link…
      </div>
    );
  }

  if (linkState === "invalid") {
    return (
      <div className="text-center space-y-4">
        <h2 className="text-2xl font-bold text-foreground font-display uppercase tracking-tight">Link expired</h2>
        <p className="text-muted text-sm">
          This reset link is invalid or has already been used. Reset links work once and expire after an hour.
        </p>
        <Link href="/forgot-password" className="inline-block text-primary font-medium hover:underline">
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold text-foreground font-display uppercase tracking-tight">New Password</h2>
        <p className="text-muted mt-1.5 text-sm">Enter a new secure password for your account</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="password"
          label="New Password"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Input
          id="confirmPassword"
          label="Confirm Password"
          type="password"
          placeholder="••••••••"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />

        <Button type="submit" isLoading={isLoading} className="w-full" size="lg">
          Update Password
        </Button>
      </form>
    </>
  );
}
