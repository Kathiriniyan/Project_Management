"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { FormError } from "@/components/ui/form-error";

interface Task {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  progressPct: string;
  dueDate: string | null;
  project: { name: string; code: string };
}

export default function MyTasksPage() {
  const [rows, setRows] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Task[]>("/tasks/my")
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load your tasks"));
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">My tasks</h1>
      <FormError message={error} />
      {rows.length === 0 ? (
        <p className="font-sans text-sm text-fg-subtle">Nothing assigned to you right now.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((t) => (
            <Card key={t.id}>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-sans text-sm font-bold text-fg">{t.title}</h3>
                  <PriorityChip priority={t.priority} />
                </div>
                <div className="flex items-center gap-2">
                  <StatusChip status={t.status} />
                  <span className="font-mono text-xs text-fg-subtle">{t.project.name}</span>
                  {t.dueDate && <span className="font-mono text-xs text-fg-subtle">due {new Date(t.dueDate).toLocaleDateString()}</span>}
                </div>
                <ProgressBar value={Number(t.progressPct)} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
