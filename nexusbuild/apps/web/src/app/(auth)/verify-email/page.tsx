"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api/client";
import { FormError, FormNotice } from "@/components/ui/form-error";

function VerifyEmailBody() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<"pending" | "ok" | "error">("pending");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setError("This verification link is missing its token.");
      return;
    }
    api
      .post("/auth/verify-email", { token })
      .then(() => setStatus("ok"))
      .catch((err) => {
        setStatus("error");
        setError(err instanceof ApiError ? err.message : "Something went wrong.");
      });
  }, [token]);

  return (
    <div>
      <h1 className="mb-6 font-mono text-xl font-bold uppercase tracking-wide text-fg">Verify email</h1>
      {status === "pending" && <p className="text-sm text-fg-muted">Verifying…</p>}
      <FormError message={status === "error" ? error : null} />
      <FormNotice message={status === "ok" ? "Your email has been verified." : null} />
      <p className="mt-6 text-center font-sans text-xs text-fg-muted">
        <Link href="/login" className="hover:text-brand-600">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailBody />
    </Suspense>
  );
}
