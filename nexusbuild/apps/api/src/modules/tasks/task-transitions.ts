import type { TransitionMap } from "../../common/state-machine";

export type TaskStatus = "BACKLOG" | "PENDING" | "IN_PROGRESS" | "BLOCKED" | "IN_REVIEW" | "COMPLETED" | "CANCELLED";

export const TASK_TRANSITIONS: TransitionMap<TaskStatus> = {
  BACKLOG: { PENDING: { perm: "task:update" }, CANCELLED: { perm: "task:update" } },
  PENDING: { IN_PROGRESS: { perm: "task:update" }, BLOCKED: { perm: "task:update" }, CANCELLED: { perm: "task:update" } },
  IN_PROGRESS: {
    BLOCKED: { perm: "task:update" },
    IN_REVIEW: { perm: "task:update" },
    COMPLETED: { perm: "task:update" },
    CANCELLED: { perm: "task:update" },
  },
  BLOCKED: { IN_PROGRESS: { perm: "task:update" }, CANCELLED: { perm: "task:update" } },
  IN_REVIEW: { IN_PROGRESS: { perm: "task:update" }, COMPLETED: { perm: "task:update" }, CANCELLED: { perm: "task:update" } },
  COMPLETED: { IN_PROGRESS: { perm: "task:update" } },
  CANCELLED: {},
};
