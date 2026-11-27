"use strict";

const PDFDocument = require("pdfkit");

const DEFAULT_ACHIEVEMENTS = Object.freeze([
  Object.freeze({ minimumDonations: 1, name: "Bronze" }),
  Object.freeze({ minimumDonations: 3, name: "Silver" }),
  Object.freeze({ minimumDonations: 5, name: "Gold" }),
  Object.freeze({ minimumDonations: 10, name: "Platinum" })
]);

function parseDonorAchievements(value) {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_ACHIEVEMENTS;
  }
  let achievements;
  try {
    achievements = JSON.parse(value);
  } catch {
    throw new Error("DONOR_REWARD_BADGES must be valid JSON.");
  }
  if (!Array.isArray(achievements) || achievements.length === 0 ||
      achievements.some(achievement =>
        !achievement ||
        !Number.isSafeInteger(achievement.minimumDonations) ||
        achievement.minimumDonations < 1 ||
        typeof achievement.name !== "string" ||
        !achievement.name.trim() ||
        achievement.name.trim().length > 60) ||
      achievements.some((achievement, index) =>
        index > 0 &&
        achievement.minimumDonations <= achievements[index - 1].minimumDonations)) {
    throw new Error(
      "DONOR_REWARD_BADGES must be a non-empty JSON array of ascending {minimumDonations, name} entries."
    );
  }
  return achievements.map(achievement => ({
    minimumDonations: achievement.minimumDonations,
    name: achievement.name.trim()
  }));
}

const ACHIEVEMENTS = parseDonorAchievements(process.env.DONOR_REWARD_BADGES);

function calculateDonationPoints(verifiedDonationOrdinal) {
  if (!Number.isSafeInteger(verifiedDonationOrdinal) || verifiedDonationOrdinal < 1) {
    throw new TypeError("Verified donation ordinal must be a positive safe integer.");
  }
  const points = verifiedDonationOrdinal * 100;
  if (!Number.isSafeInteger(points)) {
    throw new RangeError("Donation points exceed the safe integer range.");
  }
  return points;
}

function getDonorAchievements(verifiedDonationCount, achievements = ACHIEVEMENTS) {
  if (!Number.isSafeInteger(verifiedDonationCount) || verifiedDonationCount < 0) {
    throw new TypeError("Verified donation count must be a non-negative safe integer.");
  }
  return achievements.map(achievement => ({
    ...achievement,
    unlocked: verifiedDonationCount >= achievement.minimumDonations
  }));
}

function getNextDonorAchievement(verifiedDonationCount) {
  const next = getDonorAchievements(verifiedDonationCount)
    .find(achievement => !achievement.unlocked);
  if (!next) return null;
  return {
    ...next,
    donationsRemaining: next.minimumDonations - verifiedDonationCount,
    progressPercent: Math.floor((verifiedDonationCount / next.minimumDonations) * 100)
  };
}

function getDonorBadge(verifiedDonationCount) {
  const unlocked = getDonorAchievements(verifiedDonationCount)
    .filter(achievement => achievement.unlocked);
  return unlocked.length ? unlocked[unlocked.length - 1].name : "No badge yet";
}

function canAccessDonorResource(user, ownerUserId) {
  const userId = String(user?.user_id ?? "");
  const ownerId = String(ownerUserId ?? "");
  return user?.role === "donor" &&
    /^[1-9]\d*$/.test(userId) &&
    userId === ownerId;
}

function isValidDonationReviewDecision(decision) {
  return decision === "verified" || decision === "rejected";
}

function hasLegacyDonationPointsCheck(checkClause) {
  const clause = String(checkClause ?? "").toLowerCase().replace(/[\s`"]/g, "");
  const points = String.raw`\(*points\)*`;
  const hundred = String.raw`\(*100\)*`;
  return new RegExp(`${points}=${hundred}`).test(clause);
}

function hasTieredDonationPointsCheck(checkClause) {
  const clause = String(checkClause ?? "").toLowerCase().replace(/[\s`"]/g, "");
  const points = String.raw`\(*points\)*`;
  const hundred = String.raw`\(*100\)*`;
  const minimumMatch = new RegExp(`${points}>=${hundred}`).exec(clause);
  const modFunctionMatch = new RegExp(
    `\\(*mod\\(${points},${hundred}\\)\\)*=\\(*0\\)*`
  ).exec(clause);
  const remainderOperatorMatch = new RegExp(
    `${points}%${hundred}=\\(*0\\)*`
  ).exec(clause);
  const moduloMatch = modFunctionMatch || remainderOperatorMatch;
  if (!minimumMatch || !moduloMatch) return false;
  const between = minimumMatch.index < moduloMatch.index
    ? clause.slice(minimumMatch.index + minimumMatch[0].length, moduloMatch.index)
    : clause.slice(moduloMatch.index + moduloMatch[0].length, minimumMatch.index);
  return between.replace(/[()]/g, "") === "and";
}

function isDuplicateDonationConflict(error) {
  return error?.code === "ER_DUP_ENTRY" &&
    String(error.message || "").includes("uq_donation_history_donor_date");
}

function createCertificatePdf(certificate) {
  return new Promise((resolve, reject) => {
    const achievement = certificate.achievement || "Verified LifeDrop Donation";
    const document = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 0,
      compress: false,
      info: {
        Title: "LifeDrop Certificate of Appreciation",
        Author: "LifeDrop",
        Subject: `LifeDrop Blood Donor Portal; Certificate of Appreciation for ${certificate.donor_name}; Blood group: ${certificate.blood_group || "Not recorded"}; Donation date: ${certificate.donation_date}; Donation achievement: ${achievement}; Certificate ID: ${certificate.certificate_id}; Verified by an authorized LifeDrop administrator; Issued by LifeDrop on ${certificate.issued_date}`
      }
    });
    const chunks = [];
    document.on("data", chunk => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    const { width, height } = document.page;
    document.rect(28, 28, width - 56, height - 56)
      .lineWidth(3)
      .strokeColor("#c6283d")
      .stroke();
    document.rect(38, 38, width - 76, height - 76)
      .lineWidth(1)
      .strokeColor("#e6a1aa")
      .stroke();

    document.circle(width / 2, 91, 14).fill("#c6283d");
    document.fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(15)
      .text("L", width / 2 - 5, 83, { width: 10, align: "center" });
    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text("LifeDrop Blood Donor Portal", 0, 108, { align: "center" });
    document.fillColor("#c6283d")
      .fontSize(27)
      .text("CERTIFICATE OF APPRECIATION", 60, 145, {
        align: "center",
        width: width - 120
      });
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(15)
      .text("Presented with appreciation to", 0, 198, { align: "center" });
    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(30)
      .text(certificate.donor_name, 60, 228, {
        align: "center",
        width: width - 120
      });
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(14)
      .text(
        "Presented in appreciation of your voluntary contribution through blood donation and your commitment to supporting people in need. Thank you for being a lifesaver.",
        105,
        278,
        { align: "center", width: width - 210, lineGap: 5 }
      );
    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(13)
      .text(`Blood group: ${certificate.blood_group || "Not recorded"}`, 0, 344, { align: "center" });
    document.text(`Donation date: ${certificate.donation_date}`, 0, 365, { align: "center" });
    document.text(
      `Donation achievement: ${achievement}`,
      0,
      386,
      { align: "center" }
    );
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(11)
      .text(`Certificate ID: ${certificate.certificate_id}`, 0, 415, { align: "center" });
    document.text("Verified by an authorized LifeDrop administrator", 0, 434, { align: "center" });
    document.text(`Issued by LifeDrop on ${certificate.issued_date}`, 0, 451, { align: "center" });
    document.fillColor("#737985")
      .fontSize(10)
      .text("LifeDrop is the issuer of this project appreciation certificate. This is not a government-issued certificate.", 70, height - 66, {
        align: "center",
        width: width - 140
      });

    document.end();
  });
}

module.exports = {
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
};
