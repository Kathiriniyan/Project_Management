import Link from "next/link";
import { cookies } from "next/headers";
import { ACCESS_COOKIE } from "@/lib/auth/cookies";
import { StatusChip, PriorityChip } from "@/components/ui/status-chip";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

interface ProjectHeader {
  id: string;
  code: string;
  name: string;
  status: string;
  priority: string;
}

async function getProject(id: string): Promise<ProjectHeader | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  const res = await fetch(`${API_INTERNAL_URL}/projects/${id}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) return null;
  const body = await res.json();
  return body.data;
}

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);

  const tabs = [
    { href: `/projects/${id}`, label: "Overview" },
    { href: `/projects/${id}/phases`, label: "Phases" },
    { href: `/projects/${id}/tasks`, label: "Tasks" },
    { href: `/projects/${id}/team`, label: "Team" },
    { href: `/projects/${id}/budget`, label: "Budget" },
    { href: `/projects/${id}/special-items`, label: "Special items" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link href="/projects" className="font-mono text-xs uppercase tracking-wide text-fg-subtle hover:text-brand-600">
          ← Projects
        </Link>
        {project ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold uppercase tracking-wide text-fg">{project.name}</h1>
            <StatusChip status={project.status} />
            <PriorityChip priority={project.priority} />
            <span className="font-mono text-xs text-fg-subtle">{project.code}</span>
          </div>
        ) : (
          <p className="mt-2 font-sans text-sm text-fg-subtle">Project not found.</p>
        )}
      </div>

      <div className="flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className="px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wide text-fg-muted hover:text-brand-600">
            {t.label}
          </Link>
        ))}
      </div>

      {children}
    </div>
  );
}
