"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./client";
import type { PageMeta } from "@/components/ui/pagination";

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: PageMeta & Record<string, unknown>;
}

/**
 * One fetch hook for every list and detail screen: loading / error / data plus
 * a `reload` for after a mutation. Paginated endpoints put their envelope
 * `meta` alongside the rows, which the client normally discards.
 */
export function useResource<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<(PageMeta & Record<string, unknown>) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (path === null) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    // The raw envelope is needed here (not api.get) so pagination `meta`
    // survives — api.get unwraps straight to `data`.
    fetch(`/api/bff${path}`, { credentials: "include", headers: { "content-type": "application/json" } })
      .then(async (res) => {
        const body = (await res.json()) as Envelope<T> & { error?: { message: string } };
        if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
        return body;
      })
      .then((body) => {
        if (cancelled) return;
        setData(body.data);
        setMeta(body.meta ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, nonce, ...deps]);

  return { data, meta, error, loading, reload, setError };
}

/** Wraps a mutation so pages don't repeat the pending/error dance. */
export function useMutation() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <R,>(fn: () => Promise<R>): Promise<R | null> => {
    setPending(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      return null;
    } finally {
      setPending(false);
    }
  }, []);

  return { run, pending, error, setError, api };
}
