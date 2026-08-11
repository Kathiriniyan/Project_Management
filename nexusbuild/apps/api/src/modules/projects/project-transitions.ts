import type { TransitionMap } from "../../common/state-machine";

export type ProjectStatus = "DRAFT" | "PLANNING" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED" | "CANCELLED" | "CLOSED";

/** See 03-BACKEND-NESTJS.md §6 / master_plan.md §3.1. */
export const PROJECT_TRANSITIONS: TransitionMap<ProjectStatus> = {
  DRAFT: { PLANNING: { perm: "project:change_status" }, CANCELLED: { perm: "project:change_status" } },
  PLANNING: { IN_PROGRESS: { perm: "project:change_status" }, CANCELLED: { perm: "project:change_status" } },
  IN_PROGRESS: {
    ON_HOLD: { perm: "project:change_status" },
    COMPLETED: { perm: "project:change_status" },
    CANCELLED: { perm: "project:change_status" },
  },
  ON_HOLD: { IN_PROGRESS: { perm: "project:change_status" }, CANCELLED: { perm: "project:change_status" } },
  COMPLETED: { CLOSED: { perm: "project:change_status" } },
  CANCELLED: {},
  CLOSED: {},
};
