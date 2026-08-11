import { UnprocessableEntityException } from "@nestjs/common";
import { assertTransition } from "./state-machine";
import { MATERIAL_REQUEST_TRANSITIONS, type RequestStatus } from "../modules/material-requests/request-transitions";
import { PURCHASE_ORDER_TRANSITIONS, type PurchaseOrderStatus } from "../modules/purchase-orders/po-transitions";

describe("assertTransition", () => {
  it("allows a legal move", () => {
    expect(() => assertTransition(MATERIAL_REQUEST_TRANSITIONS, "DRAFT", "SUBMITTED")).not.toThrow();
  });

  it("treats a no-op as legal", () => {
    expect(() => assertTransition(MATERIAL_REQUEST_TRANSITIONS, "APPROVED", "APPROVED")).not.toThrow();
  });

  it("rejects an illegal move with INVALID_TRANSITION", () => {
    try {
      assertTransition(MATERIAL_REQUEST_TRANSITIONS, "DRAFT", "APPROVED");
      fail("expected the transition to be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect((error as UnprocessableEntityException).getResponse()).toMatchObject({ code: "INVALID_TRANSITION", details: { from: "DRAFT", to: "APPROVED" } });
    }
  });

  it("carries the permission a transition requires, for the UI to read", () => {
    expect(assertTransition(MATERIAL_REQUEST_TRANSITIONS, "PENDING_APPROVAL", "APPROVED")).toEqual({ perm: "material_request:approve" });
  });
});

describe("material request lifecycle", () => {
  const terminal: RequestStatus[] = ["DELIVERED", "REJECTED", "CANCELLED"];

  it.each(terminal)("%s is terminal", (status) => {
    expect(MATERIAL_REQUEST_TRANSITIONS[status]).toEqual({});
  });

  it("cannot skip approval on the way to an order", () => {
    expect(() => assertTransition(MATERIAL_REQUEST_TRANSITIONS, "SUBMITTED", "ORDERED")).toThrow(UnprocessableEntityException);
  });

  it("cannot resurrect a rejected request", () => {
    expect(() => assertTransition(MATERIAL_REQUEST_TRANSITIONS, "REJECTED", "APPROVED")).toThrow(UnprocessableEntityException);
  });

  it("walks the full happy path", () => {
    const path: RequestStatus[] = ["DRAFT", "SUBMITTED", "PENDING_APPROVAL", "APPROVED", "RFQ_ISSUED", "QUOTED", "ORDERED", "PARTIALLY_DELIVERED", "DELIVERED"];
    for (let i = 0; i < path.length - 1; i += 1) {
      expect(() => assertTransition(MATERIAL_REQUEST_TRANSITIONS, path[i]!, path[i + 1]!)).not.toThrow();
    }
  });
});

describe("purchase order lifecycle", () => {
  it("cannot receive against a draft", () => {
    expect(() => assertTransition(PURCHASE_ORDER_TRANSITIONS, "DRAFT", "PARTIALLY_RECEIVED")).toThrow(UnprocessableEntityException);
  });

  it("allows partial then full receipt", () => {
    expect(() => assertTransition(PURCHASE_ORDER_TRANSITIONS, "ISSUED", "PARTIALLY_RECEIVED")).not.toThrow();
    expect(() => assertTransition(PURCHASE_ORDER_TRANSITIONS, "PARTIALLY_RECEIVED", "RECEIVED")).not.toThrow();
  });

  it("cannot cancel an order that has already been fully received", () => {
    expect(() => assertTransition(PURCHASE_ORDER_TRANSITIONS, "RECEIVED", "CANCELLED")).toThrow(UnprocessableEntityException);
  });

  const terminal: PurchaseOrderStatus[] = ["CANCELLED", "CLOSED"];
  it.each(terminal)("%s is terminal", (status) => {
    expect(PURCHASE_ORDER_TRANSITIONS[status]).toEqual({});
  });
});
