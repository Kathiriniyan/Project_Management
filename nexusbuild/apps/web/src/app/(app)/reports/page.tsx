"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeader, FilterBar } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead, EmptyRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/components/ui/select";
import { FormError } from "@/components/ui/form-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useResource } from "@/lib/api/use-resource";
import { REPORT_KEYS, type ReportKey, type ReportTable } from "@nexusbuild/contracts";

const REPORT_LABELS: Record<ReportKey, string> = {
  "project-cost": "Project cost",
  "procurement-spend": "Procurement spend by vendor",
  "labour-utilisation": "Labour utilisation",
  "vendor-performance": "Vendor performance",
};

export default function ReportsPage() {
  const [key, setKey] = useState<ReportKey>("project-cost");
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const { data: projects } = useResource<Array<{ id: string; name: string; code: string }>>("/projects?limit=100");

  const params = new URLSearchParams({ ...(projectId ? { projectId } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const suffix = params.toString() ? `?${params}` : "";
  const { data: report, loading, error } = useResource<ReportTable>(`/reports/${key}${suffix}`, [key, projectId, from, to]);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Every report is scoped to the projects you can see"
        actions={
          <a href={`/api/bff/reports/${key}/export${suffix}`} download>
            <Button variant="secondary">
              <Download size={14} /> Export CSV
            </Button>
          </a>
        }
      />

      <FilterBar>
        <Field label="Report" className="min-w-[220px]">
          <Select value={key} onChange={(e) => setKey(e.target.value as ReportKey)}>
            {REPORT_KEYS.map((reportKey) => (
              <option key={reportKey} value={reportKey}>
                {REPORT_LABELS[reportKey]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={key === "vendor-performance"}>
            <option value="">All projects</option>
            {(projects ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} — {project.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={key === "vendor-performance"} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} disabled={key === "vendor-performance"} />
        </Field>
      </FilterBar>

      <FormError message={error} />

      {loading ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <Thead>
                <tr>
                  {(report?.columns ?? []).map((column) => (
                    <Th key={column.key} className={column.align === "right" ? "text-right" : ""}>
                      {column.label}
                    </Th>
                  ))}
                </tr>
              </Thead>
              <Tbody>
                {(report?.rows ?? []).length === 0 ? (
                  <EmptyRow colSpan={report?.columns.length ?? 1}>No data for this period.</EmptyRow>
                ) : (
                  <>
                    {report!.rows.map((row, index) => (
                      <tr key={index}>
                        {report!.columns.map((column) => (
                          <Td key={column.key} className={column.align === "right" ? "text-right font-mono tabular-nums" : ""}>
                            {formatCell(row[column.key])}
                          </Td>
                        ))}
                      </tr>
                    ))}
                    {report!.totals && (
                      <tr className="bg-bg font-bold">
                        {report!.columns.map((column) => (
                          <Td key={column.key} className={column.align === "right" ? "text-right font-mono tabular-nums" : ""}>
                            {formatCell(report!.totals![column.key])}
                          </Td>
                        ))}
                      </tr>
                    )}
                  </>
                )}
              </Tbody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}

function formatCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return value.toLocaleString();
  // Numeric-looking strings are money or quantities from the API — group them.
  const asNumber = Number(value);
  return Number.isNaN(asNumber) ? value : asNumber.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
