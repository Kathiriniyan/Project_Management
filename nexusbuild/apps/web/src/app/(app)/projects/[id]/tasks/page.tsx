"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { FormError } from "@/components/ui/form-error";

interface Task {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  progressPct: string;
  assignees: { user: { firstName: string; lastName: string } }[];
}

const COLUMNS = ["BACKLOG", "PENDING", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "COMPLETED"];
const TRANSITIONS: Record<string, string[]> = {
  BACKLOG: ["PENDING", "CANCELLED"],
  PENDING: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "IN_REVIEW", "COMPLETED", "CANCELLED"],
  BLOCKED: ["IN_PROGRESS", "CANCELLED"],
  IN_REVIEW: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS"],
};

export default function ProjectTasksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [board, setBoard] = useState<Record<string, Task[]>>({});
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function load() {
    api
      .get<Record<string, Task[]>>(`/tasks/board?projectId=${id}`)
      .then(setBoard)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tasks"));
  }

  useEffect(load, [id]);

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAdding(true);
    try {
      await api.post(`/projects/${id}/tasks`, { title, assigneeIds: [] });
      setTitle("");
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add task");
    } finally {
      setAdding(false);
    }
  }

  async function onMove(taskId: string, status: string) {
    await api.patch(`/tasks/${taskId}/status`, { status });
    load();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent>
          <form onSubmit={onAdd} className="flex items-end gap-3">
            <div className="flex-1">
              <Label htmlFor="title">New task</Label>
              <Input id="title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Task title" />
            </div>
            <Button type="submit" disabled={adding}>
              {adding ? "Adding…" : "Add task"}
            </Button>
          </form>
          <FormError message={error} />
        </CardContent>
      </Card>

      <div className="flex gap-4 overflow-x-auto pb-4">
        {COLUMNS.map((col) => (
          <div key={col} className="w-72 flex-shrink-0">
            <div className="mb-2 flex items-center justify-between">
              <StatusChip status={col} />
              <span className="font-mono text-xs text-fg-subtle">{board[col]?.length ?? 0}</span>
            </div>
            <div className="space-y-2">
              {(board[col] ?? []).map((task) => (
                <Card key={task.id}>
                  <CardContent className="space-y-2 p-3">
                    <Link href={`/projects/${id}/tasks/${task.id}`} className="block font-sans text-sm font-semibold text-fg hover:underline">
                      {task.title}
                    </Link>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-fg-subtle">{task.code}</span>
                      <PriorityChip priority={task.priority} />
                    </div>
                    {task.assignees.length > 0 && (
                      <p className="font-sans text-xs text-fg-subtle">{task.assignees.map((a) => a.user.firstName).join(", ")}</p>
                    )}
                    {TRANSITIONS[col] && (
                      <select
                        className="w-full rounded border border-border bg-bg px-2 py-1 font-mono text-[11px] uppercase text-fg-muted"
                        value=""
                        onChange={(e) => e.target.value && onMove(task.id, e.target.value)}
                      >
                        <option value="">Move to…</option>
                        {TRANSITIONS[col].map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
