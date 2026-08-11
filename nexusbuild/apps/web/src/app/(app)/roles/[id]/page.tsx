"use client";

import { use, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RoleBadge } from "@/components/ui/badge";
import { FormError, FormNotice } from "@/components/ui/form-error";

interface PermissionDef {
  key: string;
  description: string;
}
interface PermissionGroup {
  group: string;
  permissions: PermissionDef[];
}
interface RoleDetail {
  id: string;
  key: string;
  name: string;
  isSystem: boolean;
  permissions: { permission: { key: string } }[];
}

export default function RoleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [role, setRole] = useState<RoleDetail | null>(null);
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.get<RoleDetail>(`/roles/${id}`), api.get<PermissionGroup[]>("/permissions")])
      .then(([roleData, permGroups]) => {
        setRole(roleData);
        setGroups(permGroups);
        setSelected(new Set(roleData.permissions.map((p) => p.permission.key)));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load role"));
  }, [id]);

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function onSave() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/roles/${id}/permissions`, { permissionKeys: Array.from(selected) });
      setNotice("Permissions updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  if (!role) return <FormError message={error} />;

  const locked = role.key === "SUPER_ADMIN";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <RoleBadge roleKey={role.key} roleName={role.name} />
        <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Permissions</h1>
      </div>

      <FormError message={error} />
      <FormNotice message={notice} />
      {locked && <FormNotice message="SUPER_ADMIN permissions are fixed in code and always include everything." />}

      {groups.map((g) => (
        <Card key={g.group}>
          <CardHeader>
            <CardTitle>{g.group}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {g.permissions.map((p) => (
                <label key={p.key} className="flex items-start gap-2 font-sans text-sm text-fg">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    disabled={locked}
                    checked={locked || selected.has(p.key)}
                    onChange={() => toggle(p.key)}
                  />
                  <span>
                    <span className="font-mono text-xs text-fg-muted">{p.key}</span>
                    <br />
                    {p.description}
                  </span>
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}

      {!locked && (
        <Button onClick={onSave} disabled={saving}>
          {saving ? "Saving…" : "Save permissions"}
        </Button>
      )}
    </div>
  );
}
