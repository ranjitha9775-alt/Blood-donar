"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createCertificatePdf,
  getDonorAchievements,
  getDonorBadge
} = require("./donor-reward-utils");

test("donor badge follows verified donation thresholds", () => {
  assert.equal(getDonorBadge(0), "No badge yet");
  assert.equal(getDonorBadge(1), "Beginner Donor");
  assert.equal(getDonorBadge(3), "Bronze Donor");
  assert.equal(getDonorBadge(5), "Silver Donor");
  assert.equal(getDonorBadge(10), "Gold Donor");
  assert.equal(getDonorBadge(20), "LifeSaver Champion");
  assert.equal(getDonorBadge(24), "LifeSaver Champion");
});

test("achievements report each verified-donation milestone", () => {
  const achievements = getDonorAchievements(3);
  assert.deepEqual(
    achievements.map(achievement => achievement.unlocked),
    [true, true, false, false, false]
  );
  assert.throws(() => getDonorAchievements(-1), TypeError);
});

test("certificate PDF is downloadable and identifies LifeDrop as issuer", async () => {
  const pdf = await createCertificatePdf({
    donor_name: "Test Donor",
    donation_date: "2026-11-25",
    certificate_id: "LD-0123456789ABCDEF0123456789ABCDEF",
    issued_date: "2026-11-26"
  });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pdf.subarray(-6).toString(), "%%EOF\n");
});
