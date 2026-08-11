"use client";

import { use, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { FormError } from "@/components/ui/form-error";

interface TaskDetail {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  progressPct: string;
  dueDate: string | null;
  assignees: { user: { id: string; firstName: string; lastName: string } }[];
  creator: { firstName: string; lastName: string };
}

interface CommentRow {
  id: string;
  body: string;
  createdAt: string;
  author: { firstName: string; lastName: string };
}

export default function TaskDetailPage({ params }: { params: Promise<{ id: string; taskId: string }> }) {
  const { taskId } = use(params);
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [body, setBody] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  function load() {
    api
      .get<TaskDetail>(`/tasks/${taskId}`)
      .then((t) => {
        setTask(t);
        setProgress(Number(t.progressPct));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load task"));
    api
      .get<CommentRow[]>(`/tasks/${taskId}/comments`)
      .then(setComments)
      .catch(() => undefined);
  }

  useEffect(load, [taskId]);

  async function onAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    await api.post(`/tasks/${taskId}/comments`, { body, mentionedUserIds: [] });
    setBody("");
    load();
  }

  async function onSaveProgress() {
    await api.patch(`/tasks/${taskId}/progress`, { progressPct: progress });
    load();
  }

  if (error) return <FormError message={error} />;
  if (!task) return <p className="font-sans text-sm text-fg-subtle">Loading…</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-fg-subtle">{task.code}</p>
        <h1 className="mt-1 font-sans text-2xl font-bold text-fg">{task.title}</h1>
        <div className="mt-2 flex items-center gap-2">
          <StatusChip status={task.status} />
          <PriorityChip priority={task.priority} />
        </div>
      </div>

      {task.description && <p className="font-sans text-sm text-fg-muted">{task.description}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Progress</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ProgressBar value={progress} />
          <div className="flex items-center gap-3">
            <input type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} className="flex-1" />
            <Button onClick={onSaveProgress}>Save</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assignees</CardTitle>
        </CardHeader>
        <CardContent>
          {task.assignees.length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">Unassigned.</p>
          ) : (
            <ul className="font-sans text-sm text-fg">
              {task.assignees.map((a) => (
                <li key={a.user.id}>
                  {a.user.firstName} {a.user.lastName}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Comments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {comments.length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">No comments yet.</p>
          ) : (
            <ul className="space-y-3">
              {comments.map((c) => (
                <li key={c.id} className="border-b border-border pb-3 last:border-0">
                  <p className="font-sans text-sm text-fg">{c.body}</p>
                  <p className="mt-1 font-mono text-[11px] text-fg-subtle">
                    {c.author.firstName} {c.author.lastName} · {new Date(c.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={onAddComment} className="flex gap-2">
            <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a comment…" />
            <Button type="submit">Post</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
