"use client";

import { use, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";

interface Member {
  userId: string;
  projectRole: string;
  allocationPct: number;
  user: { id: string; firstName: string; lastName: string; email: string };
}

interface UserOption {
  id: string;
  firstName: string;
  lastName: string;
}

const PROJECT_ROLES = ["MANAGER", "ENGINEER", "SUPERVISOR", "LABOUR", "VIEWER", "CLIENT"];

export default function ProjectTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [members, setMembers] = useState<Member[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [userId, setUserId] = useState("");
  const [projectRole, setProjectRole] = useState("ENGINEER");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function load() {
    api
      .get<Member[]>(`/projects/${id}/members`)
      .then(setMembers)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load team"));
  }

  useEffect(() => {
    load();
    api
      .get<UserOption[]>("/users?limit=200")
      .then(setUsers)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setError(null);
    setAdding(true);
    try {
      await api.post(`/projects/${id}/members`, { userId, projectRole });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add member");
    } finally {
      setAdding(false);
    }
  }

  async function onRemove(uid: string) {
    await api.delete(`/projects/${id}/members/${uid}`);
    load();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent>
          <form onSubmit={onAdd} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <label className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-widest text-fg-muted">User</label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 font-sans text-sm text-fg focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                <option value="">Select a user</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[160px]">
              <label className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-widest text-fg-muted">Project role</label>
              <select
                value={projectRole}
                onChange={(e) => setProjectRole(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 font-sans text-sm text-fg focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                {PROJECT_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={adding || !userId}>
              {adding ? "Adding…" : "Add to team"}
            </Button>
          </form>
          <FormError message={error} />
        </CardContent>
      </Card>

      {members.length === 0 ? (
        <p className="font-sans text-sm text-fg-subtle">No team members yet.</p>
      ) : (
        <Card>
          <CardContent className="divide-y divide-border p-0">
            {members.map((m) => (
              <div key={m.userId} className="flex items-center justify-between px-6 py-3">
                <div>
                  <p className="font-sans text-sm font-semibold text-fg">
                    {m.user.firstName} {m.user.lastName}
                  </p>
                  <p className="font-mono text-xs text-fg-subtle">
                    {m.projectRole} · {m.allocationPct}%
                  </p>
                </div>
                <button onClick={() => onRemove(m.userId)} className="font-mono text-xs font-semibold uppercase text-status-rejected hover:underline">
                  Remove
                </button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
