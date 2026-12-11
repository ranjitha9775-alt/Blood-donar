"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeStaffAccessApplication,
  normalizeStaffAccessReview
} = require("./blood-bank-staff-access-utils");

test("staff access applications trim fields and require a complete justification", () => {
  assert.deepEqual(normalizeStaffAccessApplication({
    bank_name: " Example Blood Bank ",
    position_title: " Technician ",
    reason: " I need access to perform assigned staff duties. "
  }), {
    bankName: "Example Blood Bank",
    positionTitle: "Technician",
    reason: "I need access to perform assigned staff duties."
  });
  assert.equal(normalizeStaffAccessApplication({
    bank_name: "Example",
    position_title: "Technician",
    reason: "Too short"
  }), null);
  assert.equal(normalizeStaffAccessApplication({
    bank_name: "x".repeat(151),
    position_title: "Technician",
    reason: "A sufficiently long reason."
  }), null);
});

test("staff access approvals require a valid request ID and active-bank selection", () => {
  assert.deepEqual(normalizeStaffAccessReview("12", {
    decision: "approved",
    bank_id: "3",
    review_notes: " Verified "
  }), {
    requestId: "12",
    decision: "approved",
    bankId: 3,
    reviewNotes: "Verified"
  });
  assert.equal(normalizeStaffAccessReview("12", {
    decision: "approved",
    bank_id: true
  }), null);
  assert.equal(normalizeStaffAccessReview("12", {
    decision: "approved"
  }), null);
  assert.equal(normalizeStaffAccessReview("0", {
    decision: "rejected"
  }), null);
  assert.deepEqual(normalizeStaffAccessReview("12", {
    decision: "rejected",
    bank_id: "3"
  }), {
    requestId: "12",
    decision: "rejected",
    bankId: null,
    reviewNotes: ""
  });
});
