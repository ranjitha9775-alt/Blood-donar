"use strict";

function getEligibilityDecisionReadiness(donor, today) {
  if (!donor.latest_screening_status || donor.latest_screening_status === "Not submitted") {
    return { canReview: false, reason: "Waiting for the donor to submit a health screening." };
  }
  if (donor.latest_screening_status === "Pending Review") {
    return { canReview: false, reason: "The latest health screening is waiting for staff review." };
  }
  if (donor.latest_screening_status !== "Cleared") {
    return { canReview: false, reason: "The latest screening was not cleared." };
  }
  if (!Number(donor.screening_has_consent)) {
    return { canReview: false, reason: "A current screening with donor consent is required." };
  }
  if (donor.screening_responses_unavailable) {
    return {
      canReview: false,
      reason: "Saved screening details are unreadable; an administrator must resolve this before final review."
    };
  }
  if (Number(donor.has_pending_donation_report)) {
    return { canReview: false, reason: "A donor-reported donation is waiting for verification." };
  }

  const hasNeverDonated = donor.has_donated_before !== null &&
    donor.has_donated_before !== undefined &&
    Number(donor.has_donated_before) === 0;
  if (!donor.last_donation_date && !hasNeverDonated) {
    return { canReview: false, reason: "Donation history must be verified before review." };
  }
  if (donor.next_eligible_date && donor.next_eligible_date > today) {
    return {
      canReview: false,
      reason: `Recovery period continues until ${donor.next_eligible_date}.`
    };
  }

  const screeningAt = Date.parse(donor.screening_submitted_at || "");
  const screeningSince = Date.parse(donor.screening_since || "");
  if (!Number.isFinite(screeningAt) || !Number.isFinite(screeningSince) ||
      screeningAt < screeningSince) {
    return {
      canReview: false,
      reason: "A new screening submitted after the latest donation is required."
    };
  }

  const latestReviewAt = Date.parse(donor.latest_reviewed_at || "");
  const latestDonationVerifiedAt = Date.parse(donor.latest_verified_at || "");
  const currentApproval = donor.latest_decision === "eligible" &&
    Number.isFinite(latestReviewAt) &&
    latestReviewAt >= screeningAt &&
    (!Number.isFinite(latestDonationVerifiedAt) || latestReviewAt >= latestDonationVerifiedAt);
  if (currentApproval) {
    return { canReview: false, reason: "This screening already has an approved eligibility decision." };
  }

  return { canReview: true, reason: "Ready for a final staff eligibility decision." };
}

module.exports = { getEligibilityDecisionReadiness };
