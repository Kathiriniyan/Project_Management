"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
}

export default function AuditLogPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ data: AuditRow[] } | AuditRow[]>("/audit")
      .then((res) => setRows(Array.isArray(res) ? res : res.data))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load audit log"));
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Audit log</h1>
        <p className="mt-1 font-sans text-sm text-fg-muted">Every mutation in the system, immutable.</p>
      </div>
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <p className="px-6 py-6 font-sans text-sm text-fg-subtle">No entries yet.</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border bg-bg font-mono text-xs uppercase tracking-widest text-fg-muted">
                  <th className="px-6 py-2.5">When</th>
                  <th className="px-6 py-2.5">Action</th>
                  <th className="px-6 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-fg-muted">{new Date(row.createdAt).toLocaleString()}</td>
                    <td className="px-6 py-3">
                      <span className="rounded bg-brand-50 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-brand-700">{row.action}</span>
                    </td>
                    <td className="px-6 py-3 font-sans text-sm text-fg">{row.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
