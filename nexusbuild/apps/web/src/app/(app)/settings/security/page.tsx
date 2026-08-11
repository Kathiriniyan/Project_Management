"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormNotice } from "@/components/ui/form-error";

interface SessionRow {
  id: string;
  deviceLabel: string | null;
  ipAddress: string | null;
  lastSeenAt: string;
}

export default function SecuritySettingsPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwNotice, setPwNotice] = useState<string | null>(null);

  const [mfaSetup, setMfaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBackupCodes, setMfaBackupCodes] = useState<string[] | null>(null);
  const [mfaError, setMfaError] = useState<string | null>(null);

  function loadSessions() {
    api
      .get<SessionRow[]>("/auth/sessions")
      .then(setSessions)
      .catch(() => undefined);
  }

  useEffect(loadSessions, []);

  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwNotice(null);
    try {
      await api.post("/auth/change-password", { currentPassword, newPassword });
      setPwNotice("Password changed. Other sessions were signed out.");
      setCurrentPassword("");
      setNewPassword("");
      loadSessions();
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : "Failed to change password");
    }
  }

  async function onRevoke(id: string) {
    await api.delete(`/auth/sessions/${id}`);
    loadSessions();
  }

  async function onStartMfaSetup() {
    setMfaError(null);
    try {
      const result = await api.post<{ secret: string; qrDataUrl: string }>("/auth/mfa/setup");
      setMfaSetup(result);
    } catch (err) {
      setMfaError(err instanceof ApiError ? err.message : "Failed to start MFA setup");
    }
  }

  async function onEnableMfa(e: React.FormEvent) {
    e.preventDefault();
    setMfaError(null);
    try {
      const result = await api.post<{ backupCodes: string[] }>("/auth/mfa/enable", { code: mfaCode });
      setMfaBackupCodes(result.backupCodes);
      setMfaSetup(null);
    } catch (err) {
      setMfaError(err instanceof ApiError ? err.message : "Invalid code");
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Security</h1>
        <p className="mt-1 font-sans text-sm text-fg-muted">Password, two-factor authentication, and active sessions.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onChangePassword} className="space-y-4">
            <div>
              <Label htmlFor="currentPassword">Current password</Label>
              <Input id="currentPassword" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="newPassword">New password</Label>
              <Input id="newPassword" type="password" minLength={10} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <FormError message={pwError} />
            <FormNotice message={pwNotice} />
            <Button type="submit">Update password</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormError message={mfaError} />
          {mfaBackupCodes ? (
            <div>
              <FormNotice message="MFA enabled. Save these backup codes somewhere safe:" />
              <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
                {mfaBackupCodes.map((code) => (
                  <li key={code} className="rounded bg-bg px-2 py-1">
                    {code}
                  </li>
                ))}
              </ul>
            </div>
          ) : mfaSetup ? (
            <form onSubmit={onEnableMfa} className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mfaSetup.qrDataUrl} alt="MFA QR code" className="h-40 w-40" />
              <p className="font-mono text-xs text-fg-muted">Or enter manually: {mfaSetup.secret}</p>
              <div>
                <Label htmlFor="mfaCode">6-digit code</Label>
                <Input id="mfaCode" inputMode="numeric" required value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
              </div>
              <Button type="submit">Enable MFA</Button>
            </form>
          ) : (
            <Button variant="secondary" onClick={onStartMfaSetup}>
              Set up authenticator app
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active sessions</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {sessions.length === 0 ? (
            <p className="px-6 py-6 font-sans text-sm text-fg-subtle">No other active sessions.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between px-6 py-3">
                  <div>
                    <p className="font-sans text-sm text-fg">{s.deviceLabel ?? "Unknown device"}</p>
                    <p className="font-mono text-xs text-fg-subtle">
                      {s.ipAddress} · last seen {new Date(s.lastSeenAt).toLocaleString()}
                    </p>
                  </div>
                  <button onClick={() => onRevoke(s.id)} className="font-mono text-xs font-semibold uppercase text-status-rejected hover:underline">
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
