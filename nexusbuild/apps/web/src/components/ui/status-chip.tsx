import clsx from "clsx";

/**
 * One visual language for status across ~20 enums. Statuses are grouped by
 * what they *mean* — waiting, moving, done, stopped — rather than by which
 * table they came from, so a reader learns the colours once.
 */
const NEUTRAL = "bg-fg-subtle/15 text-fg-muted";
const WAITING = "bg-status-pending/15 text-status-pending";
const MOVING = "bg-status-progress/15 text-status-progress";
const GOOD = "bg-status-approved/15 text-status-approved";
const DONE = "bg-status-completed/15 text-status-completed";
const BAD = "bg-status-rejected/15 text-status-rejected";
const STOPPED = "bg-status-cancelled/15 text-status-cancelled";
const HOLD = "bg-status-hold/15 text-status-hold";
const ORDERED = "bg-status-ordered/15 text-status-ordered";
const DELIVERED = "bg-status-delivered/15 text-status-delivered";

const STATUS_STYLES: Record<string, string> = {
  // users
  ACTIVE: GOOD,
  PENDING_INVITE: WAITING,
  SUSPENDED: HOLD,
  DEACTIVATED: STOPPED,

  // projects / phases / tasks
  DRAFT: NEUTRAL,
  PLANNING: "bg-status-planning/15 text-status-planning",
  NOT_STARTED: NEUTRAL,
  BACKLOG: NEUTRAL,
  PENDING: WAITING,
  IN_PROGRESS: MOVING,
  IN_REVIEW: "bg-status-planning/15 text-status-planning",
  ON_HOLD: HOLD,
  BLOCKED: "bg-status-blocked/15 text-status-blocked",
  COMPLETED: DONE,
  CLOSED: DONE,
  CANCELLED: STOPPED,

  // approvals / requests
  SUBMITTED: MOVING,
  PENDING_APPROVAL: WAITING,
  APPROVED: GOOD,
  REJECTED: BAD,
  SKIPPED: NEUTRAL,
  RFQ_ISSUED: MOVING,
  QUOTED: MOVING,
  ORDERED,
  PARTIALLY_DELIVERED: ORDERED,
  DELIVERED,

  // rfq / quotations / POs / receipts
  SENT: MOVING,
  UNDER_REVIEW: WAITING,
  SHORTLISTED: "bg-status-planning/15 text-status-planning",
  AWARDED: GOOD,
  EXPIRED: STOPPED,
  ISSUED: MOVING,
  ACKNOWLEDGED: MOVING,
  PARTIALLY_RECEIVED: ORDERED,
  RECEIVED: DELIVERED,
  ACCEPTED: GOOD,
  PARTIALLY_ACCEPTED: WAITING,

  // vendors
  INACTIVE: NEUTRAL,
  BLACKLISTED: BAD,

  // invoices
  PARTIALLY_PAID: WAITING,
  PAID: GOOD,
  OVERDUE: BAD,
  VOID: STOPPED,

  // quality
  OPEN: WAITING,
  RESOLVED: MOVING,
  VERIFIED: GOOD,
  REOPENED: BAD,
  PASS: GOOD,
  FAIL: BAD,
  CONDITIONAL_PASS: WAITING,
  NOT_APPLICABLE: NEUTRAL,

  // severity
  MINOR: WAITING,
  MAJOR: "bg-priority-high/15 text-priority-high",
  CRITICAL: BAD,
  NEAR_MISS: NEUTRAL,
  FATAL: BAD,

  // equipment
  AVAILABLE: GOOD,
  ALLOCATED: MOVING,
  MAINTENANCE: HOLD,
  RETIRED: STOPPED,
};

export function StatusChip({ status }: { status: string }) {
  const cls = STATUS_STYLES[status] ?? NEUTRAL;
  return (
    <span
      className={clsx("inline-flex items-center rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider", cls)}
      aria-label={`Status: ${status.replace(/_/g, " ")}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

const PRIORITY_STYLES: Record<string, string> = {
  LOW: "bg-priority-low/15 text-priority-low",
  MEDIUM: "bg-priority-medium/15 text-priority-medium",
  HIGH: "bg-priority-high/15 text-priority-high",
  URGENT: "bg-priority-urgent/15 text-priority-urgent",
  CRITICAL: "bg-priority-urgent/15 text-priority-urgent",
};

export function PriorityChip({ priority }: { priority: string }) {
  const cls = PRIORITY_STYLES[priority] ?? NEUTRAL;
  return (
    <span className={clsx("inline-flex items-center rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider", cls)}>
      {priority}
    </span>
  );
}
