"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function Pagination({ meta, onPageChange }: { meta: PageMeta | null; onPageChange: (page: number) => void }) {
  if (!meta || meta.total === 0) return null;

  const first = (meta.page - 1) * meta.limit + 1;
  const last = Math.min(meta.page * meta.limit, meta.total);

  return (
    <div className="flex items-center justify-between border-t border-border px-6 py-3">
      <p className="font-sans text-xs text-fg-muted">
        {first}–{last} of {meta.total}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(meta.page - 1)}
          disabled={meta.page <= 1}
          aria-label="Previous page"
          className="rounded-md p-1.5 text-fg-muted transition-colors hover:bg-brand-50 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="px-2 font-mono text-xs font-semibold text-fg">
          {meta.page} / {meta.totalPages || 1}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(meta.page + 1)}
          disabled={meta.page >= meta.totalPages}
          aria-label="Next page"
          className="rounded-md p-1.5 text-fg-muted transition-colors hover:bg-brand-50 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
