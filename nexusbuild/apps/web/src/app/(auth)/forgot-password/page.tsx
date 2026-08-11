"use client";

import { useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { FormError, FormNotice } from "@/components/ui/form-error";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <h1 className="mb-6 font-mono text-xl font-bold uppercase tracking-wide text-fg">Forgot password</h1>
      <FormError message={error} />
      <FormNotice message={sent ? "If that email exists, a reset link is on its way." : null} />
      {!sent && (
        <>
          <div className="mb-6">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Sending…" : "Send reset link"}
          </Button>
        </>
      )}
      <p className="mt-6 text-center font-sans text-xs text-fg-muted">
        <Link href="/login" className="hover:text-brand-600">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
