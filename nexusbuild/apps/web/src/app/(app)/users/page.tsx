"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RoleBadge } from "@/components/ui/badge";
import { StatusChip } from "@/components/ui/status-chip";
import { Table, Thead, Th, Tbody, Td, EmptyRow } from "@/components/ui/table";
import { FormError } from "@/components/ui/form-error";

interface UserRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  designation: string | null;
  role: { key: string; name: string };
  department: { name: string } | null;
}

export default function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<UserRow[]>("/users?limit=100")
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load users"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">Users</h1>
          <p className="mt-1 font-sans text-sm text-fg-muted">Everyone in your organisation.</p>
        </div>
        <Link href="/invitations">
          <Button>Invite user</Button>
        </Link>
      </div>

      <FormError message={error} />

      <Card>
        <CardContent className="p-0">
          <Table>
            <Thead>
              <tr>
                <Th>Name</Th>
                <Th>Role</Th>
                <Th>Department</Th>
                <Th>Status</Th>
              </tr>
            </Thead>
            <Tbody>
              {loading ? (
                <EmptyRow colSpan={4}>Loading…</EmptyRow>
              ) : rows.length === 0 ? (
                <EmptyRow colSpan={4}>No users yet.</EmptyRow>
              ) : (
                rows.map((u) => (
                  <tr key={u.id}>
                    <Td>
                      <div className="font-semibold">
                        {u.firstName} {u.lastName}
                      </div>
                      <div className="text-xs text-fg-subtle">{u.email}</div>
                    </Td>
                    <Td>
                      <RoleBadge roleKey={u.role.key} roleName={u.role.name} />
                    </Td>
                    <Td>{u.department?.name ?? "—"}</Td>
                    <Td>
                      <StatusChip status={u.status} />
                    </Td>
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
