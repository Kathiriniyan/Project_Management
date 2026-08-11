"use client";

import Link from "next/link";
import clsx from "clsx";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-error";
import { Skeleton } from "@/components/ui/skeleton";
import { BarList } from "@/components/ui/bar-list";
import { useResource } from "@/lib/api/use-resource";
import { formatDateTime } from "@/lib/forms";
import type { DashboardSummary, DashboardTile } from "@nexusbuild/contracts";

/**
 * One endpoint, seven shapes. The API decides which tiles a role gets and
 * scopes every count to what that user may see, so this renders whatever comes
 * back rather than branching on role itself.
 */
export default function DashboardPage() {
  const { data, loading, error } = useResource<DashboardSummary>("/dashboard/summary");

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl py-20">
        <FormError message={error ?? "Could not load the dashboard"} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader title="Dashboard" subtitle={`Scoped to your role — ${data.roleKey.replace(/_/g, " ").toLowerCase()}`} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {data.tiles.map((tile) => (
          <Tile key={tile.key} tile={tile} />
        ))}
      </div>

      {data.charts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {data.charts.map((chart) => (
            <Card key={chart.key}>
              <CardHeader>
                <CardTitle>{chart.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <BarList points={chart.points} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
        </CardHeader>
        <CardContent>
          {data.activity.length === 0 ? (
            <p className="font-sans text-sm text-fg-subtle">Nothing has happened yet that you can see.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.activity.map((entry) => (
                <li key={entry.id} className="flex items-baseline justify-between gap-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-sans text-sm text-fg">{entry.summary}</p>
                    <p className="font-sans text-xs text-fg-subtle">
                      {entry.actor ?? "System"} · {entry.entityType}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{formatDateTime(entry.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Tile({ tile }: { tile: DashboardTile }) {
  const body = (
    <Card
      className={clsx(
        "h-full transition-shadow",
        tile.href && "hover:shadow-md",
        tile.tone === "danger" && "border-status-rejected/40",
        tile.tone === "warning" && "border-status-pending/40",
        tile.tone === "positive" && "border-status-approved/40",
      )}
    >
      <CardContent>
        <p className="font-mono text-[11px] uppercase tracking-widest text-fg-muted">{tile.label}</p>
        <p
          className={clsx(
            "mt-1 font-mono text-2xl font-bold tabular-nums",
            tile.tone === "danger" && "text-status-rejected",
            tile.tone === "warning" && "text-status-pending",
            tile.tone === "positive" && "text-status-approved",
            (!tile.tone || tile.tone === "default") && "text-fg",
          )}
        >
          {formatTileValue(tile.value)}
        </p>
        {tile.hint && <p className="mt-0.5 font-sans text-xs text-fg-subtle">{formatTileValue(tile.hint)}</p>}
      </CardContent>
    </Card>
  );

  return tile.href ? <Link href={tile.href}>{body}</Link> : body;
}

/** Money tiles arrive as decimal strings; counts arrive as plain integers. */
function formatTileValue(value: string): string {
  const asNumber = Number(value);
  if (Number.isNaN(asNumber)) return value;
  return asNumber.toLocaleString(undefined, { maximumFractionDigits: 0 });
}
