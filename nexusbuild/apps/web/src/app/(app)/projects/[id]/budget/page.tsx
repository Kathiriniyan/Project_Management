"use client";

import { use } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Tbody, Td, Th, Thead, EmptyRow } from "@/components/ui/table";
import { FormError } from "@/components/ui/form-error";
import { Money } from "@/components/ui/money";
import { Skeleton } from "@/components/ui/skeleton";
import { BarList } from "@/components/ui/bar-list";
import { useResource } from "@/lib/api/use-resource";
import type { BudgetVsActualReport } from "@nexusbuild/contracts";

interface CostByCategory {
  category: string;
  amount: string;
}

export default function ProjectBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: report, loading, error } = useResource<BudgetVsActualReport>(`/projects/${id}/budget-vs-actual`);
  const { data: byCategory } = useResource<CostByCategory[]>(`/projects/${id}/costs/by-category`);

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error) return <FormError message={error} />;
  if (!report) return null;

  const overrun = Number(report.variance) < 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Tile label="Budget" value={report.budgetTotal} currency={report.currency} />
        <Tile label="Actual" value={report.actualTotal} currency={report.currency} />
        <Tile
          label={overrun ? "Overrun" : "Remaining"}
          value={report.variance}
          currency={report.currency}
          tone={overrun ? "danger" : "positive"}
        />
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Budget vs actual by phase</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table>
            <Thead>
              <tr>
                <Th>Phase</Th>
                <Th className="text-right">Budgeted</Th>
                <Th className="text-right">Actual</Th>
                <Th className="text-right">Variance</Th>
                <Th className="text-right">Variance %</Th>
              </tr>
            </Thead>
            <Tbody>
              {report.lines.length === 0 ? (
                <EmptyRow colSpan={5}>No budget lines or costs recorded for this project yet.</EmptyRow>
              ) : (
                report.lines.map((line) => (
                  <tr key={line.phaseId ?? "unallocated"}>
                    <Td>{line.phaseName}</Td>
                    <Td className="text-right">
                      <Money amount={line.budgeted} currency={report.currency} />
                    </Td>
                    <Td className="text-right">
                      <Money amount={line.actual} currency={report.currency} />
                    </Td>
                    <Td className={`text-right font-semibold ${Number(line.variance) < 0 ? "text-status-rejected" : "text-status-approved"}`}>
                      <Money amount={line.variance} currency={report.currency} />
                    </Td>
                    <Td className={`text-right font-mono ${line.variancePct < 0 ? "text-status-rejected" : "text-fg-muted"}`}>
                      {line.variancePct.toFixed(1)}%
                    </Td>
                  </tr>
                ))
              )}
            </Tbody>
          </Table>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cost by category</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList points={(byCategory ?? []).map((row) => ({ label: row.category, value: Number(row.amount) }))} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>S-curve — planned vs actual</CardTitle>
          </CardHeader>
          <CardContent>
            {report.sCurve.length === 0 ? (
              <p className="font-sans text-sm text-fg-subtle">No costs recorded yet, so there is nothing to curve.</p>
            ) : (
              <SCurve data={report.sCurve} currency={report.currency} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Tile({ label, value, currency, tone }: { label: string; value: string; currency: string; tone?: "danger" | "positive" }) {
  return (
    <Card>
      <CardContent>
        <p className="font-mono text-[11px] uppercase tracking-widest text-fg-muted">{label}</p>
        <p
          className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
            tone === "danger" ? "text-status-rejected" : tone === "positive" ? "text-status-approved" : "text-fg"
          }`}
        >
          <Money amount={Math.abs(Number(value))} currency={currency} />
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Cumulative planned vs actual as two overlaid area lines. Inline SVG keeps a
 * charting library out of the bundle for what is, structurally, two polylines.
 */
function SCurve({ data, currency }: { data: BudgetVsActualReport["sCurve"]; currency: string }) {
  const width = 420;
  const height = 180;
  const padding = { top: 8, right: 8, bottom: 22, left: 8 };
  const max = Math.max(...data.flatMap((d) => [Number(d.plannedCumulative), Number(d.actualCumulative)]), 1);

  const x = (index: number) => padding.left + (index / Math.max(data.length - 1, 1)) * (width - padding.left - padding.right);
  const y = (value: number) => height - padding.bottom - (value / max) * (height - padding.top - padding.bottom);

  const line = (key: "plannedCumulative" | "actualCumulative") =>
    data.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(Number(point[key])).toFixed(1)}`).join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Cumulative planned versus actual spend">
        <path d={line("plannedCumulative")} fill="none" stroke="rgb(var(--fg-subtle))" strokeWidth="2" strokeDasharray="4 3" />
        <path d={line("actualCumulative")} fill="none" stroke="rgb(var(--brand-500))" strokeWidth="2.5" />
        {data.map((point, index) => (
          <text key={point.month} x={x(index)} y={height - 6} textAnchor="middle" className="fill-fg-subtle font-mono" fontSize="9">
            {index % Math.ceil(data.length / 6) === 0 ? point.month.slice(2) : ""}
          </text>
        ))}
      </svg>
      <div className="mt-2 flex gap-4 font-sans text-xs text-fg-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-fg-subtle" /> Planned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-brand-500" /> Actual
        </span>
        <span className="ml-auto font-mono">
          peak <Money amount={max} currency={currency} />
        </span>
      </div>
    </div>
  );
}
