"use client";

import clsx from "clsx";
import { Card } from "./card";
import { Table, Tbody, Td, Th, Thead, EmptyRow } from "./table";
import { Skeleton } from "./skeleton";

export interface Column<T> {
  key: string;
  label: string;
  align?: "left" | "right";
  className?: string;
  render: (row: T) => React.ReactNode;
}

/**
 * The one table used across every list screen. It owns the three states every
 * route needs — loading, empty, error — so no page has to reimplement them and
 * none of them can render a blank screen (ticket 13.10).
 */
export function DataTable<T>({
  columns,
  rows,
  loading,
  error,
  emptyTitle = "Nothing here yet",
  emptyHint,
  rowKey,
  onRowClick,
  footer,
}: {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  error?: string | null;
  emptyTitle?: string;
  emptyHint?: React.ReactNode;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  footer?: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <Thead>
            <tr>
              {columns.map((column) => (
                <Th key={column.key} className={clsx(column.align === "right" && "text-right", column.className)}>
                  {column.label}
                </Th>
              ))}
            </tr>
          </Thead>
          <Tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <tr key={`skeleton-${index}`}>
                  {columns.map((column) => (
                    <Td key={column.key}>
                      <Skeleton className="h-4 w-full max-w-[160px]" />
                    </Td>
                  ))}
                </tr>
              ))
            ) : error ? (
              <EmptyRow colSpan={columns.length}>
                <span className="text-status-rejected">{error}</span>
              </EmptyRow>
            ) : rows.length === 0 ? (
              <EmptyRow colSpan={columns.length}>
                <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">{emptyTitle}</p>
                {emptyHint && <div className="mt-2">{emptyHint}</div>}
              </EmptyRow>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={clsx(onRowClick && "cursor-pointer transition-colors hover:bg-brand-50/50")}
                >
                  {columns.map((column) => (
                    <Td key={column.key} className={clsx(column.align === "right" && "text-right", column.className)}>
                      {column.render(row)}
                    </Td>
                  ))}
                </tr>
              ))
            )}
          </Tbody>
        </Table>
      </div>
      {footer}
    </Card>
  );
}
