"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  addCalendarMonths,
  addCalendarDays,
  getDonationEligibilityDays,
  getNextDonationReviewDate,
  getDonationEligibilityStatus,
  isValidDateOnly,
  isValidDonationDate
} = require("./donation-date");

test("adds calendar months and clamps month-end dates", () => {
  assert.equal(addCalendarMonths("2024-11-30", 3), "2025-02-28");
  assert.equal(addCalendarMonths("2024-01-31", 1), "2024-02-29");
});

test("uses 90/120-day recovery intervals for the requested gender categories", () => {
  assert.equal(getDonationEligibilityDays("Male"), 90);
  assert.equal(getDonationEligibilityDays("Female"), 120);
  assert.equal(getDonationEligibilityDays("Non-binary"), null);
  assert.equal(getNextDonationReviewDate("2026-01-01", "Male"), "2026-04-01");
  assert.equal(getNextDonationReviewDate("2026-01-01", "Female"), "2026-05-01");
  assert.equal(getNextDonationReviewDate("2026-01-31", "Prefer not to say"), "2026-04-30");
  assert.equal(addCalendarDays("2024-02-29", 90), "2024-05-29");
});

test("preserves valid days across leap years", () => {
  assert.equal(addCalendarMonths("2024-02-29", 12), "2025-02-28");
  assert.equal(addCalendarMonths("2024-05-15", 3), "2024-08-15");
});

test("uses three calendar months and starts review on the next eligible date", () => {
  const nextEligibleDate = addCalendarMonths("2026-11-30", 3);
  assert.equal(nextEligibleDate, "2027-02-28");
  assert.equal(getDonationEligibilityStatus(nextEligibleDate, "2027-02-27"), "in_cooldown");
  assert.equal(getDonationEligibilityStatus(nextEligibleDate, "2027-02-28"), "awaiting_review");
});

test("tracks the requested October donation through the exact January review date", () => {
  const nextEligibleDate = addCalendarMonths("2026-10-12", 3);
  assert.equal(nextEligibleDate, "2027-01-12");
  assert.equal(getDonationEligibilityStatus(nextEligibleDate, "2026-11-01"), "in_cooldown");
  assert.equal(getDonationEligibilityStatus(nextEligibleDate, "2027-01-11"), "in_cooldown");
  assert.equal(getDonationEligibilityStatus(nextEligibleDate, "2027-01-12"), "awaiting_review");
});

test("validates date-only calendar values and rejects future donation dates", () => {
  assert.equal(isValidDateOnly("2024-02-29"), true);
  assert.equal(isValidDateOnly("2025-02-29"), false);
  assert.equal(isValidDateOnly("2025-2-09"), false);
  assert.equal(isValidDonationDate("2025-01-01", "2025-01-01"), true);
  assert.equal(isValidDonationDate("2025-01-02", "2025-01-01"), false);
  assert.throws(() => addCalendarMonths("not-a-date", 3), RangeError);
});

test("passing the interval date requires review rather than auto-certifying eligibility", () => {
  assert.equal(getDonationEligibilityStatus("2025-01-02", "2025-01-01"), "in_cooldown");
  assert.equal(getDonationEligibilityStatus("2025-01-01", "2025-01-01"), "awaiting_review");
  assert.equal(getDonationEligibilityStatus("invalid", "2025-01-01"), "unknown");
});

test("a missing donation date does not start a donation cooldown", () => {
  assert.equal(getDonationEligibilityStatus(null, "2026-11-01"), "unknown");
});