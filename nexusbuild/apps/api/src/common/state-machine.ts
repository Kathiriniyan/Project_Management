import { ForbiddenException, UnprocessableEntityException } from "@nestjs/common";

export interface TransitionRule {
  /** Permission required to make this transition, checked by the caller before invoking apply(). */
  perm?: string;
  /** True if this transition happens automatically as a side effect, not a direct user action. */
  auto?: boolean;
}

export type TransitionMap<S extends string> = Partial<Record<S, Partial<Record<S, TransitionRule>>>>;

/**
 * One code path for every status change in the system — see
 * 03-BACKEND-NESTJS.md §6. Callers still do their own permission check
 * (the rule here is descriptive, used by the frontend to know which
 * transitions to offer) and their own side effects; this just enforces
 * "is this transition even legal from here".
 */
export function assertTransition<S extends string>(map: TransitionMap<S>, from: S, to: S): TransitionRule {
  if (from === to) return {};
  const allowed = map[from]?.[to];
  if (!allowed) {
    throw new UnprocessableEntityException({
      code: "INVALID_TRANSITION",
      message: `Cannot move from ${from} to ${to}`,
      details: { from, to },
    });
  }
  return allowed;
}

export function assertPermissionForTransition(hasPermission: (perm: string) => boolean, rule: TransitionRule) {
  if (rule.perm && !hasPermission(rule.perm)) {
    throw new ForbiddenException({ code: "INSUFFICIENT_PERMISSIONS", required: [rule.perm] });
  }
}
