import type { TransitionMap } from "../../common/state-machine";

export type PurchaseOrderStatus = "DRAFT" | "ISSUED" | "ACKNOWLEDGED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" | "CLOSED";

export const PURCHASE_ORDER_TRANSITIONS: TransitionMap<PurchaseOrderStatus> = {
  DRAFT: {
    ISSUED: { perm: "purchase_order:issue" },
    CANCELLED: { perm: "purchase_order:create" },
  },
  ISSUED: {
    ACKNOWLEDGED: { perm: "purchase_order:issue" },
    PARTIALLY_RECEIVED: { auto: true },
    RECEIVED: { auto: true },
    CANCELLED: { perm: "purchase_order:issue" },
  },
  ACKNOWLEDGED: {
    PARTIALLY_RECEIVED: { auto: true },
    RECEIVED: { auto: true },
    CANCELLED: { perm: "purchase_order:issue" },
  },
  PARTIALLY_RECEIVED: {
    RECEIVED: { auto: true },
    CLOSED: { perm: "purchase_order:issue" },
    CANCELLED: { perm: "purchase_order:issue" },
  },
  RECEIVED: {
    CLOSED: { perm: "purchase_order:issue" },
  },
  CANCELLED: {},
  CLOSED: {},
};
