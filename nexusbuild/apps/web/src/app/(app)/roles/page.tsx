"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { RoleBadge } from "@/components/ui/badge";
import { Table, Thead, Th, Tbody, Td, EmptyRow } from "@/components/ui/table";
import { FormError } from "@/components/ui/form-error";

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isGlobal: boolean;
  _count: { users: number };
}

export default function RolesPage() {
  const [rows, setRows] = useState<RoleRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<RoleRow[]>("/roles")
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load roles"));
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Roles</h1>
        <p className="mt-1 font-sans text-sm text-fg-muted">Permission sets. System roles ship with the platform; custom roles are org-specific.</p>
      </div>
      <FormError message={error} />
      <Card>
        <CardContent className="p-0">
          <Table>
            <Thead>
              <tr>
                <Th>Role</Th>
                <Th>Scope</Th>
                <Th>Users</Th>
              </tr>
            </Thead>
            <Tbody>
              {rows.length === 0 ? (
                <EmptyRow colSpan={3}>Loading…</EmptyRow>
              ) : (
                rows.map((r) => (
                  <tr key={r.id}>
                    <Td>
                      <Link href={`/roles/${r.id}`} className="flex items-center gap-2 hover:underline">
                        <RoleBadge roleKey={r.key} roleName={r.name} />
                        {r.isSystem && <span className="font-mono text-[10px] uppercase text-fg-subtle">system</span>}
                      </Link>
                    </Td>
                    <Td>{r.isGlobal ? "Organisation-wide" : "Project-scoped"}</Td>
                    <Td>{r._count.users}</Td>
                  </tr>
                ))
              )}
            </Tbody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
