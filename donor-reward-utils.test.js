"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateDonationPoints,
  canAccessDonorResource,
  createCertificatePdf,
  DEFAULT_ACHIEVEMENTS,
  getDonorAchievements,
  getDonorBadge,
  getNextDonorAchievement,
  hasLegacyDonationPointsCheck,
  hasTieredDonationPointsCheck,
  isDuplicateDonationConflict,
  isValidDonationReviewDecision,
  parseDonorAchievements
} = require("./donor-reward-utils");

test("donor badge follows verified donation thresholds", () => {
  assert.equal(getDonorBadge(0), "No badge yet");
  assert.equal(getDonorBadge(1), "Bronze");
  assert.equal(getDonorBadge(3), "Silver");
  assert.equal(getDonorBadge(5), "Gold");
  assert.equal(getDonorBadge(10), "Platinum");
  assert.equal(getDonorBadge(24), "Platinum");
});

test("achievements report each verified-donation milestone", () => {
  const achievements = getDonorAchievements(3);
  assert.deepEqual(
    achievements.map(achievement => achievement.unlocked),
    [true, true, false, false]
  );
  assert.throws(() => getDonorAchievements(-1), TypeError);
  assert.deepEqual(getNextDonorAchievement(1), {
    minimumDonations: 3,
    name: "Silver",
    unlocked: false,
    donationsRemaining: 2,
    progressPercent: 33
  });
  assert.equal(getNextDonorAchievement(10), null);
  assert.deepEqual(DEFAULT_ACHIEVEMENTS.map(({ minimumDonations, name }) =>
    [minimumDonations, name]), [
    [1, "Bronze"],
    [3, "Silver"],
    [5, "Gold"],
    [10, "Platinum"]
  ]);
});

test("reward badge levels can be configured and invalid configurations fail", () => {
  assert.deepEqual(parseDonorAchievements('[{"minimumDonations":2,"name":"Starter"}]'), [
    { minimumDonations: 2, name: "Starter" }
  ]);
  assert.throws(() => parseDonorAchievements("invalid"), /valid JSON/);
  assert.throws(() => parseDonorAchievements(
    '[{"minimumDonations":2,"name":"A"},{"minimumDonations":2,"name":"B"}]'
  ));
});

test("verified donation points increase by donation ordinal", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(calculateDonationPoints),
    [100, 200, 300, 400, 500]
  );
  assert.throws(() => calculateDonationPoints(0), TypeError);
  assert.throws(() => calculateDonationPoints(1.5), TypeError);
});

test("reward check detection tolerates MySQL CHECK_CLAUSE formatting", () => {
  assert.equal(hasLegacyDonationPointsCheck(
    "(`points` = (100))"
  ), true);
  assert.equal(hasLegacyDonationPointsCheck(
    "(points >= 100 AND MOD(points, 100) = 0)"
  ), false);

  for (const clause of [
    "(points >= 100 AND MOD(points, 100) = 0)",
    "((`points` >= (100)) AND (MOD((`points`), (100)) = (0)))",
    "((points >= 100) AND ((points % 100) = 0))"
  ]) {
    assert.equal(hasTieredDonationPointsCheck(clause), true, clause);
  }

  assert.equal(
    hasTieredDonationPointsCheck("(points >= 100 AND MOD(points, 100) = 1)"),
    false
  );
  assert.equal(
    hasTieredDonationPointsCheck("(points > 100 AND MOD(points, 100) = 0)"),
    false
  );
  assert.equal(
    hasTieredDonationPointsCheck("(points >= 100 OR MOD(points, 100) = 0)"),
    false
  );
  assert.equal(
    hasTieredDonationPointsCheck("(points >= 100 AND NOT MOD(points, 100) = 0)"),
    false
  );
});

test("donor resources are restricted to the owning donor session", () => {
  assert.equal(canAccessDonorResource({ role: "donor", user_id: 17 }, 17), true);
  assert.equal(canAccessDonorResource({ role: "donor", user_id: 17 }, 18), false);
  assert.equal(canAccessDonorResource({ role: "patient", user_id: 17 }, 17), false);
  assert.equal(canAccessDonorResource(null, 17), false);
});

test("donation review and duplicate conflict validation are narrow", () => {
  assert.equal(isValidDonationReviewDecision("verified"), true);
  assert.equal(isValidDonationReviewDecision("rejected"), true);
  assert.equal(isValidDonationReviewDecision("pending"), false);
  assert.equal(isDuplicateDonationConflict({
    code: "ER_DUP_ENTRY",
    message: "Duplicate entry for key 'uq_donation_history_donor_date'"
  }), true);
  assert.equal(isDuplicateDonationConflict({
    code: "ER_DUP_ENTRY",
    message: "Duplicate entry for key 'uq_donation_reward_source'"
  }), false);
});

test("certificate PDF is downloadable and identifies LifeDrop as issuer", async () => {
  const pdf = await createCertificatePdf({
    donor_name: "Test Donor",
    blood_group: "O+",
    donation_date: "2026-11-25",
    achievement: "Fourth verified donation",
    certificate_id: "LD-0123456789ABCDEF0123456789ABCDEF",
    issued_date: "2026-11-26"
  });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pdf.subarray(-6).toString(), "%%EOF\n");
  const certificateText = pdf.toString("latin1");
  for (const text of [
    "LifeDrop Blood Donor Portal",
    "Certificate of Appreciation for Test Donor",
    "Test Donor",
    "Blood group: O+",
    "Donation date: 2026-11-25",
    "Donation achievement: Fourth verified donation",
    "Verified by an authorized LifeDrop administrator",
    "Issued by LifeDrop on 2026-11-26",
    "LD-0123456789ABCDEF0123456789ABCDEF"
  ]) {
    assert.ok(certificateText.includes(text), `PDF should contain ${text}`);
  }
});
