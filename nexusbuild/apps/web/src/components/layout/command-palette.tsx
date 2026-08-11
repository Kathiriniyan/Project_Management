"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import clsx from "clsx";
import { api } from "@/lib/api/client";
import type { SearchHit, SearchResponse } from "@nexusbuild/contracts";

const TYPE_LABELS: Record<string, string> = {
  project: "Project",
  task: "Task",
  material: "Material",
  vendor: "Vendor",
  material_request: "Request",
};

/**
 * ⌘K palette (ticket 12.3). Results come from the permission-aware `/search`
 * endpoint, so what a user can find is exactly what they can open.
 */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else {
      setQuery("");
      setHits([]);
      setActive(0);
    }
  }, [open]);

  // Debounced so typing doesn't fire a query per keystroke.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .get<SearchResponse>(`/search?q=${encodeURIComponent(trimmed)}&limit=20`)
        .then((response) => {
          if (cancelled) return;
          setHits(response.hits);
          setActive(0);
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function go(hit: SearchHit) {
    setOpen(false);
    router.push(hit.url);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-1.5 font-sans text-sm text-fg-subtle transition-colors hover:border-brand-500 hover:text-fg"
      >
        <Search size={14} />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden rounded border border-border bg-surface px-1.5 font-mono text-[10px] text-fg-subtle sm:inline">⌘K</kbd>
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[12vh]"
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="w-[calc(100vw-2rem)] max-w-xl overflow-hidden rounded-lg border border-border bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search size={16} className="text-fg-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((current) => Math.min(current + 1, hits.length - 1));
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((current) => Math.max(current - 1, 0));
              }
              if (event.key === "Enter" && hits[active]) {
                event.preventDefault();
                go(hits[active]!);
              }
            }}
            placeholder="Search projects, tasks, materials, vendors, requests…"
            className="w-full bg-transparent py-3.5 font-sans text-sm text-fg placeholder:text-fg-subtle focus:outline-none"
          />
        </div>

        <div className="max-h-[50vh] overflow-y-auto">
          {query.trim().length < 2 ? (
            <p className="px-4 py-6 text-center font-sans text-sm text-fg-subtle">Type at least two characters.</p>
          ) : loading ? (
            <p className="px-4 py-6 text-center font-sans text-sm text-fg-subtle">Searching…</p>
          ) : hits.length === 0 ? (
            <p className="px-4 py-6 text-center font-sans text-sm text-fg-subtle">Nothing found that you have access to.</p>
          ) : (
            <ul>
              {hits.map((hit, index) => (
                <li key={`${hit.type}-${hit.id}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(hit)}
                    className={clsx(
                      "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors",
                      index === active ? "bg-brand-50" : "hover:bg-brand-50/50",
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-sans text-sm font-semibold text-fg">{hit.title}</p>
                      {hit.subtitle && <p className="truncate font-sans text-xs text-fg-subtle">{hit.subtitle}</p>}
                    </div>
                    <span className="shrink-0 rounded bg-bg px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-fg-muted">
                      {TYPE_LABELS[hit.type] ?? hit.type}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
