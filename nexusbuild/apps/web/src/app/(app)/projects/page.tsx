"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Money } from "@/components/ui/money";
import { FormError } from "@/components/ui/form-error";

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  status: string;
  priority: string;
  location: string | null;
  progressPct: string;
  budget: string;
  currency: string;
  manager: { firstName: string; lastName: string } | null;
  _count: { members: number; tasks: number; phases: number };
}

export default function ProjectsPage() {
  const [rows, setRows] = useState<ProjectRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<ProjectRow[]>("/projects?limit=50")
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load projects"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Projects</h1>
          <p className="mt-1 font-sans text-sm text-fg-muted">{rows.length} project{rows.length === 1 ? "" : "s"}</p>
        </div>
        <Link href="/projects/new">
          <Button>New project</Button>
        </Link>
      </div>

      <FormError message={error} />

      {loading ? (
        <p className="font-sans text-sm text-fg-subtle">Loading…</p>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <p className="font-mono text-sm uppercase tracking-wide text-fg-muted">No projects yet</p>
            <Link href="/projects/new" className="mt-3 inline-block font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
              Create your first project →
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`}>
              <Card className="h-full transition-shadow hover:shadow-md">
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">{p.code}</p>
                      <h2 className="font-sans text-base font-bold text-fg">{p.name}</h2>
                    </div>
                    <PriorityChip priority={p.priority} />
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusChip status={p.status} />
                    {p.location && <span className="font-sans text-xs text-fg-subtle">{p.location}</span>}
                  </div>
                  <ProgressBar value={Number(p.progressPct)} />
                  <div className="flex items-center justify-between font-sans text-xs text-fg-muted">
                    <span>
                      <Money amount={p.budget} currency={p.currency} /> budget
                    </span>
                    <span>{p._count.members} members</span>
                  </div>
                  {p.manager && (
                    <p className="font-sans text-xs text-fg-subtle">
                      Managed by {p.manager.firstName} {p.manager.lastName}
                    </p>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
