"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { FormError } from "@/components/ui/form-error";
import type { LoginResponseDto } from "@nexusbuild/contracts";

function MfaForm() {
  const router = useRouter();
  const params = useSearchParams();
  const mfaToken = params.get("token") ?? "";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await api.post<LoginResponseDto>("/auth/mfa/verify", { mfaToken, code });
      router.push(result.requiresPasswordChange ? "/force-password-change" : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invalid code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <h1 className="mb-2 font-mono text-xl font-bold uppercase tracking-wide text-fg">Two-factor code</h1>
      <p className="mb-6 font-sans text-sm text-fg-muted">Enter the 6-digit code from your authenticator app, or a backup code.</p>
      <FormError message={error} />
      <div className="mb-6">
        <Label htmlFor="code">Code</Label>
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={loading || !mfaToken}>
        {loading ? "Verifying…" : "Verify"}
      </Button>
    </form>
  );
}

export default function MfaPage() {
  return (
    <Suspense>
      <MfaForm />
    </Suspense>
  );
}
