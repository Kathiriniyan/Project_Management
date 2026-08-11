import type { TransitionMap } from "../../common/state-machine";

export type RequestStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "RFQ_ISSUED"
  | "QUOTED"
  | "ORDERED"
  | "PARTIALLY_DELIVERED"
  | "DELIVERED"
  | "CANCELLED";

/** 03-BACKEND-NESTJS.md §6. `auto` transitions are side effects of another action, never a user request. */
export const MATERIAL_REQUEST_TRANSITIONS: TransitionMap<RequestStatus> = {
  DRAFT: {
    SUBMITTED: { perm: "material_request:submit" },
    CANCELLED: { perm: "material_request:cancel" },
  },
  SUBMITTED: {
    PENDING_APPROVAL: { auto: true },
    CANCELLED: { perm: "material_request:cancel" },
  },
  PENDING_APPROVAL: {
    APPROVED: { perm: "material_request:approve" },
    REJECTED: { perm: "material_request:reject" },
    CANCELLED: { perm: "material_request:cancel" },
  },
  APPROVED: {
    RFQ_ISSUED: { perm: "rfq:create" },
    ORDERED: { perm: "purchase_order:issue" },
    CANCELLED: { perm: "material_request:cancel" },
  },
  RFQ_ISSUED: {
    QUOTED: { auto: true },
    CANCELLED: { perm: "material_request:cancel" },
  },
  QUOTED: {
    ORDERED: { perm: "quotation:award" },
    CANCELLED: { perm: "material_request:cancel" },
  },
  ORDERED: {
    PARTIALLY_DELIVERED: { auto: true },
    DELIVERED: { auto: true },
    CANCELLED: { perm: "purchase_order:issue" },
  },
  PARTIALLY_DELIVERED: {
    DELIVERED: { auto: true },
  },
  DELIVERED: {},
  REJECTED: {},
  CANCELLED: {},
};
