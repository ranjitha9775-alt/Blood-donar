"use strict";

const PDFDocument = require("pdfkit");

const ACHIEVEMENTS = [
  { minimumDonations: 1, name: "Beginner Donor" },
  { minimumDonations: 3, name: "Bronze Donor" },
  { minimumDonations: 5, name: "Silver Donor" },
  { minimumDonations: 10, name: "Gold Donor" },
  { minimumDonations: 20, name: "LifeSaver Champion" }
];

function getDonorAchievements(verifiedDonationCount) {
  if (!Number.isSafeInteger(verifiedDonationCount) || verifiedDonationCount < 0) {
    throw new TypeError("Verified donation count must be a non-negative safe integer.");
  }
  return ACHIEVEMENTS.map(achievement => ({
    ...achievement,
    unlocked: verifiedDonationCount >= achievement.minimumDonations
  }));
}

function getDonorBadge(verifiedDonationCount) {
  const unlocked = getDonorAchievements(verifiedDonationCount)
    .filter(achievement => achievement.unlocked);
  return unlocked.length ? unlocked[unlocked.length - 1].name : "No badge yet";
}

function createCertificatePdf(certificate) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 0,
      info: {
        Title: "LifeDrop Certificate of Appreciation",
        Author: "LifeDrop"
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

    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(18)
      .text("LifeDrop", 0, 76, { align: "center" });
    document.fillColor("#c6283d")
      .fontSize(29)
      .text("CERTIFICATE OF APPRECIATION", 60, 125, {
        align: "center",
        width: width - 120
      });
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(15)
      .text("Presented with appreciation to", 0, 190, { align: "center" });
    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(30)
      .text(certificate.donor_name, 60, 225, {
        align: "center",
        width: width - 120
      });
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(14)
      .text(
        "Presented in appreciation of your voluntary contribution through blood donation and your commitment to supporting people in need. Thank you for being a lifesaver.",
        105,
        285,
        { align: "center", width: width - 210, lineGap: 5 }
      );
    document.fillColor("#20232b")
      .font("Helvetica-Bold")
      .fontSize(13)
      .text(`Donation date: ${certificate.donation_date}`, 0, 365, { align: "center" });
    document.fillColor("#555b66")
      .font("Helvetica")
      .fontSize(11)
      .text(`Certificate ID: ${certificate.certificate_id}`, 0, 400, { align: "center" });
    document.text(`Donation verification status: Verified · Issued by LifeDrop on ${certificate.issued_date}`, 0, 419, {
      align: "center"
    });
    document.fillColor("#737985")
      .fontSize(10)
      .text("LifeDrop is the issuer of this project appreciation certificate. This is not a government-issued certificate.", 70, height - 86, {
        align: "center",
        width: width - 140
      });

    document.end();
  });
}

module.exports = {
  createCertificatePdf,
  getDonorAchievements,
  getDonorBadge
};
