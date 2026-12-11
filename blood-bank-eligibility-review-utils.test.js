"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getEligibilityDecisionReadiness } = require("./blood-bank-eligibility-review-utils");

const readyDonor = {
  latest_screening_status: "Cleared",
  screening_has_consent: 1,
  has_pending_donation_report: 0,
  has_donated_before: 0,
  last_donation_date: null,
  next_eligible_date: null,
  screening_submitted_at: "2026-12-01T12:00:00Z",
  screening_since: "1000-01-01T00:00:00Z",
  latest_decision: null,
  latest_reviewed_at: null,
  latest_verified_at: null
};

test("final eligibility decisions are enabled for a cleared, consented, reviewable donor", () => {
  assert.deepEqual(
    getEligibilityDecisionReadiness(readyDonor, "2026-12-11"),
    { canReview: true, reason: "Ready for a final staff eligibility decision." }
  );
});

test("unreadable consented screening details block final eligibility decisions", () => {
  const readiness = getEligibilityDecisionReadiness({
    ...readyDonor,
    screening_responses_unavailable: true
  }, "2026-12-11");
  assert.equal(readiness.canReview, false);
  assert.match(readiness.reason, /details are unreadable/);
});

test("final decisions stay locked for incomplete screening and recovery requirements", () => {
  assert.equal(getEligibilityDecisionReadiness({
    ...readyDonor,
    latest_screening_status: "Pending Review"
  }, "2026-12-11").canReview, false);
  assert.match(getEligibilityDecisionReadiness({
    ...readyDonor,
    next_eligible_date: "2027-01-01"
  }, "2026-12-11").reason, /Recovery period/);
  assert.match(getEligibilityDecisionReadiness({
    ...readyDonor,
    has_pending_donation_report: 1
  }, "2026-12-11").reason, /waiting for verification/);
});

test("a screening must follow the latest donation and a current approval is not repeated", () => {
  assert.match(getEligibilityDecisionReadiness({
    ...readyDonor,
    screening_since: "2026-12-10T00:00:00Z"
  }, "2026-12-11").reason, /after the latest donation/);
  assert.match(getEligibilityDecisionReadiness({
    ...readyDonor,
    latest_decision: "eligible",
    latest_reviewed_at: "2026-12-02T12:00:00Z"
  }, "2026-12-11").reason, /already has an approved/);
});
