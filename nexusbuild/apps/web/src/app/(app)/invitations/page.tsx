"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormNotice } from "@/components/ui/form-error";

interface RoleOption {
  id: string;
  key: string;
  name: string;
}

interface Invitation {
  id: string;
  email: string;
  roleId: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

export default function InvitationsPage() {
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    const [roleList, invitationList] = await Promise.all([
      api.get<RoleOption[]>("/roles"),
      api.get<Invitation[]>("/invitations"),
    ]);
    setRoles(roleList);
    setInvitations(invitationList);
    if (!roleId && roleList[0]) setRoleId(roleList[0].id);
  }

  useEffect(() => {
    load().catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await api.post("/invitations", { email, roleId, projectIds: [] });
      setNotice(`Invitation sent to ${email}`);
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send invitation");
    } finally {
      setLoading(false);
    }
  }

  async function onRevoke(id: string) {
    await api.delete(`/invitations/${id}`);
    await load();
  }

  async function onResend(id: string) {
    await api.post(`/invitations/${id}/resend`);
    setNotice("Invitation resent");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Invitations</h1>
        <p className="mt-1 font-sans text-sm text-fg-muted">Invite a teammate — they&apos;ll receive an email with a link to set their password.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invite a user</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onInvite} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="min-w-[200px]">
              <Label htmlFor="role">Role</Label>
              <select
                id="role"
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 font-sans text-sm text-fg focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={loading || !roleId}>
              {loading ? "Sending…" : "Send invite"}
            </Button>
          </form>
          <FormError message={error} />
          <FormNotice message={notice} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pending invitations</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {invitations.length === 0 ? (
            <p className="px-6 py-6 font-sans text-sm text-fg-subtle">No pending invitations.</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border bg-bg font-mono text-xs uppercase tracking-widest text-fg-muted">
                  <th className="px-6 py-2.5">Email</th>
                  <th className="px-6 py-2.5">Expires</th>
                  <th className="px-6 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-6 py-3 font-sans text-sm text-fg">{inv.email}</td>
                    <td className="px-6 py-3 font-mono text-xs text-fg-muted">{new Date(inv.expiresAt).toLocaleDateString()}</td>
                    <td className="px-6 py-3 text-right">
                      <button onClick={() => onResend(inv.id)} className="mr-3 font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
                        Resend
                      </button>
                      <button onClick={() => onRevoke(inv.id)} className="font-mono text-xs font-semibold uppercase text-status-rejected hover:underline">
                        Revoke
                      </button>
                    </td>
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
