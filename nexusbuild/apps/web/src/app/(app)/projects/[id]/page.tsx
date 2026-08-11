"use client";

import { use, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Money } from "@/components/ui/money";
import { FormError } from "@/components/ui/form-error";

interface Stats {
  progressPct: string;
  budget: string;
  actualCost: string;
  memberCount: number;
  overdueTasks: number;
  tasksByStatus: Record<string, number>;
  phasesByStatus: Record<string, number>;
}

export default function ProjectOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Stats>(`/projects/${id}/stats`)
      .then(setStats)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load stats"));
  }, [id]);

  if (error) return <FormError message={error} />;
  if (!stats) return <p className="font-sans text-sm text-fg-subtle">Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent>
            <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">Progress</p>
            <div className="mt-2">
              <ProgressBar value={Number(stats.progressPct)} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">Budget</p>
            <p className="mt-2 font-mono text-xl font-bold text-fg">
              <Money amount={stats.budget} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">Actual cost</p>
            <p className="mt-2 font-mono text-xl font-bold text-fg">
              <Money amount={stats.actualCost} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">Overdue tasks</p>
            <p className="mt-2 font-mono text-xl font-bold text-status-rejected">{stats.overdueTasks}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardContent>
            <p className="mb-3 font-mono text-xs uppercase tracking-widest text-fg-muted">Tasks by status</p>
            {Object.keys(stats.tasksByStatus).length === 0 ? (
              <p className="font-sans text-sm text-fg-subtle">No tasks yet.</p>
            ) : (
              <ul className="space-y-1.5 font-sans text-sm text-fg">
                {Object.entries(stats.tasksByStatus).map(([status, count]) => (
                  <li key={status} className="flex justify-between">
                    <span>{status.replace(/_/g, " ")}</span>
                    <span className="font-mono">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="mb-3 font-mono text-xs uppercase tracking-widest text-fg-muted">Phases by status</p>
            {Object.keys(stats.phasesByStatus).length === 0 ? (
              <p className="font-sans text-sm text-fg-subtle">No phases yet.</p>
            ) : (
              <ul className="space-y-1.5 font-sans text-sm text-fg">
                {Object.entries(stats.phasesByStatus).map(([status, count]) => (
                  <li key={status} className="flex justify-between">
                    <span>{status.replace(/_/g, " ")}</span>
                    <span className="font-mono">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
