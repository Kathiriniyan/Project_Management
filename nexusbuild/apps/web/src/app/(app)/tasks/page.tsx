"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";
import { Table, Thead, Th, Tbody, Td, EmptyRow } from "@/components/ui/table";
import { FormError } from "@/components/ui/form-error";

interface Task {
  id: string;
  code: string;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
}

export default function TasksPage() {
  const [rows, setRows] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<Task[]>("/tasks?limit=100")
      .then(setRows)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tasks"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">All tasks</h1>
      <FormError message={error} />
      <Card>
        <CardContent className="p-0">
          <Table>
            <Thead>
              <tr>
                <Th>Task</Th>
                <Th>Status</Th>
                <Th>Priority</Th>
                <Th>Due</Th>
              </tr>
            </Thead>
            <Tbody>
              {loading ? (
                <EmptyRow colSpan={4}>Loading…</EmptyRow>
              ) : rows.length === 0 ? (
                <EmptyRow colSpan={4}>No tasks visible to you yet.</EmptyRow>
              ) : (
                rows.map((t) => (
                  <tr key={t.id}>
                    <Td>
                      <span className="font-mono text-xs text-fg-subtle">{t.code}</span> {t.title}
                    </Td>
                    <Td>
                      <StatusChip status={t.status} />
                    </Td>
                    <Td>
                      <PriorityChip priority={t.priority} />
                    </Td>
                    <Td>{t.dueDate ? new Date(t.dueDate).toLocaleDateString() : "—"}</Td>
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
