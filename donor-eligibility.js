(() => {
  "use strict";

  let hasVerifiedDonationDate = false;

  const statusLabels = {
    locked_waiting_period: "🔒 LOCKED — WAITING PERIOD",
    review_required: "REVIEW REQUIRED",
    available_for_review: "REVIEW REQUIRED",
    eligible: "ELIGIBLE",
    eligible_for_review: "REVIEW REQUIRED",
    recovery_period_in_progress: "WAITING PERIOD",
    awaiting_eligibility_review: "REVIEW REQUIRED",
    eligibility_confirmed: "ELIGIBLE",
    temporarily_ineligible: "REVIEW REQUIRED",
    medical_review_required: "REVIEW REQUIRED"
  };

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => {
      throw new Error("The server returned an invalid response.");
    });
    if (!response.ok) throw new Error(data.message || "The request could not be completed.");
    return data;
  }

  function formatDate(value) {
    if (!value) return "Not recorded";
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.getTime())
      ? "Not recorded"
      : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "UTC"
      });
  }

  function formatDonationDateInput(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
  }

  function toDatabaseDate(value) {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
    if (!match) return null;
    const [, day, month, year] = match;
    const isoDate = `${year}-${month}-${day}`;
    const date = new Date(`${isoDate}T00:00:00Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate
      ? null
      : isoDate;
  }

  function updateDonationDateFields() {
    const hasDonatedBefore = document.getElementById("hasDonatedBeforeInput").value;
    const dateFields = document.getElementById("donationDateFields");
    const donationDateInput = document.getElementById("donationDateInput");
    const saveButton = document.getElementById("saveDonationDate");
    const needsDate = hasDonatedBefore === "yes";
    dateFields.hidden = !needsDate;
    donationDateInput.required = needsDate && !hasVerifiedDonationDate;
    saveButton.textContent = hasDonatedBefore === "no"
      ? "Confirm first-time donor status"
      : needsDate ? "Save donation date" : "Save response";
  }

  function addHistoryRow(container, donation) {
    const row = document.createElement("article");
    row.className = "history-row";
    const label = donation.verification_status === "verified" ? "Verified" : donation.verification_status;
    row.textContent = `${formatDate(donation.donation_date)} · Next review date ${formatDate(donation.next_review_date)} · ${label}`;
    container.append(row);
  }

  async function loadPortal() {
    try {
      const data = await requestJson("/api/donor/eligibility-portal");
      const summary = data.summary;
      const statusElement = document.getElementById("eligibilityStatus");
      statusElement.textContent =
        statusLabels[summary.eligibility_status] || statusLabels[summary.status] || "REVIEW REQUIRED";
      statusElement.classList.toggle("positive", summary.eligibility_status === "eligible");
      document.getElementById("donorName").textContent = summary.donor_name || "Not provided";
      document.getElementById("donorBloodGroup").textContent = summary.blood_group || "Not recorded";
      document.getElementById("donorCity").textContent = summary.city || "Not recorded";
      document.getElementById("donorArea").textContent = summary.area || "Not recorded";
      document.getElementById("lastDonationDate").textContent = summary.last_donation_date
        ? formatDate(summary.last_donation_date)
        : summary.has_donated_before === false ? "Never donated" : "Not provided";
      document.getElementById("daysSinceDonation").textContent =
        summary.days_since_last_donation === null ? "—" : String(summary.days_since_last_donation);
      document.getElementById("nextReviewDate").textContent = formatDate(summary.next_review_date);
      document.getElementById("remainingWaitingPeriod").textContent =
        summary.remaining_waiting_days === null
          ? "No waiting period recorded"
          : `${summary.remaining_waiting_days} day(s)`;
      document.getElementById("healthScreeningStatus").textContent =
        summary.latest_screening_status || "Not submitted";
      const hasDonatedBeforeInput = document.getElementById("hasDonatedBeforeInput");
      const hasDonationHistory = summary.has_donated_before === true ||
        Boolean(summary.last_donation_date) || summary.has_pending_donation_report;
      hasVerifiedDonationDate = Boolean(summary.last_donation_date) &&
        !summary.has_pending_donation_report;
      if (document.activeElement !== hasDonatedBeforeInput) {
        hasDonatedBeforeInput.value = hasDonationHistory
          ? "yes"
          : summary.has_donated_before === false ? "no" : "";
      }
      hasDonatedBeforeInput.disabled = hasDonationHistory;
      updateDonationDateFields();
      const donationDateInput = document.getElementById("donationDateInput");
      if (document.activeElement !== donationDateInput) {
        donationDateInput.value = summary.pending_donation_date
          ? formatDonationDateInput(summary.pending_donation_date)
          : "";
      }
      document.getElementById("donationDateMessage").textContent =
        summary.has_pending_donation_report
          ? "Your reported date is awaiting authorized verification. Live availability remains restricted until review."
          : "";
      document.getElementById("eligibilityReason").textContent =
        summary.account_status === "LOCKED"
          ? `LOCKED — the waiting period ends on ${formatDate(summary.eligible_for_review_at)}. ${summary.remaining_waiting_days} day(s) remaining.`
          : summary.account_status === "REVIEW REQUIRED"
            ? summary.has_pending_donation_report
              ? "The waiting period has ended. Your reported donation date is awaiting staff verification; eligibility review can proceed once it is verified."
              : "The waiting period has ended. Request eligibility review; this does not mean you are medically eligible."
            : summary.eligibility_reason || "A qualified staff review is required.";
      document.getElementById("matchingStatus").textContent =
        summary.can_appear_in_live_matching ? "Can appear if availability is current" : "Not currently matchable";
      document.getElementById("recoveryLabel").textContent =
        `Recovery tracker · ${summary.eligibility_interval_days
          ? `${summary.eligibility_interval_days}-day`
          : "applicable"} waiting period`;
      if (summary.recovery_period_days !== null) {
        document.getElementById("recoveryLabel").textContent =
          `${summary.recovery_progress_percent}% of the ${summary.eligibility_interval_days
            ? `${summary.eligibility_interval_days}-day`
            : "applicable"} waiting period elapsed`;
      }
      const progress = Math.max(0, Math.min(100, summary.recovery_progress_percent || 0));
      document.getElementById("recoveryProgress").style.width = `${progress}%`;
      const progressbar = document.querySelector('[role="progressbar"]');
      progressbar.setAttribute("aria-valuenow", String(progress));

      const history = document.getElementById("donationHistory");
      history.replaceChildren();
      if (!data.donations.length) {
        history.textContent = "No verified donation dates are recorded.";
      } else {
        data.donations.forEach(donation => addHistoryRow(history, donation));
      }
      if (summary.has_pending_donation_report) {
        addHistoryRow(history, {
          donation_date: summary.pending_donation_date,
          next_review_date: summary.next_review_date,
          verification_status: "Awaiting authorized verification"
        });
      }

      const review = data.review;
      const requestLabel = review.request_status === "not_requested"
        ? "No review request submitted."
        : `Request ${review.request_status.replaceAll("_", " ")} · submitted ${review.request_date ? new Date(review.request_date).toLocaleString() : "date unavailable"}${review.request_reviewed_at ? ` · reviewed by ${review.request_reviewed_by || "admin"} on ${new Date(review.request_reviewed_at).toLocaleString()}` : ""}.`;
      document.getElementById("requestSummary").textContent = requestLabel;
      const instructions = document.getElementById("requestInstructions");
      const requestInstructionText = review.request_instructions;
      const staffInstructionText = review.staff_instructions;
      instructions.hidden = !requestInstructionText && !staffInstructionText;
      instructions.textContent = [requestInstructionText, staffInstructionText].filter(Boolean).join(" · ");
      document.getElementById("staffDecision").textContent = review.staff_decision
        ? `Staff decision: ${review.staff_decision === "eligible" ? "APPROVED — ELIGIBLE" : "NOT APPROVED — DEFERRED"} · ${review.staff_reviewed_by || "Authorized staff"} · ${review.staff_reviewed_at ? new Date(review.staff_reviewed_at).toLocaleString() : "date unavailable"}`
        : "Staff decision: WAITING — no eligibility approval recorded.";
      const requestButton = document.getElementById("requestReview");
      requestButton.hidden = !summary.can_request_review;
      requestButton.onclick = submitReviewRequest;
      if (review.request_status === "approved") {
        document.getElementById("requestSummary").textContent +=
          " Your request was accepted for professional review; this is not medical eligibility approval.";
      }
    } catch (error) {
      document.getElementById("eligibilityStatus").textContent = "Could not load eligibility status";
      document.getElementById("reviewMessage").textContent = error.message;
      if (error.message.includes("login") || error.message.includes("session")) {
        window.location.replace("/login?next=%2Fdonor-eligibility.html");
      }
    }
  }

  async function submitReviewRequest() {
    const button = document.getElementById("requestReview");
    const message = document.getElementById("reviewMessage");
    button.disabled = true;
    message.textContent = "Submitting your request…";
    try {
      const result = await requestJson("/api/donor/eligibility-review-requests", { method: "POST", body: "{}" });
      message.textContent = result.message;
      await loadPortal();
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
    }
  }

  document.getElementById("donationDateForm").addEventListener("submit", async event => {
    event.preventDefault();
    const hasDonatedBefore = document.getElementById("hasDonatedBeforeInput").value;
    const input = document.getElementById("donationDateInput");
    const button = document.getElementById("saveDonationDate");
    const message = document.getElementById("donationDateMessage");
    if (!["yes", "no"].includes(hasDonatedBefore)) {
      message.textContent = "Choose Yes or No before saving.";
      document.getElementById("hasDonatedBeforeInput").focus();
      return;
    }
    const donationDate = hasDonatedBefore === "yes" ? toDatabaseDate(input.value) : null;
    if (hasDonatedBefore === "yes" && !input.value.trim() && hasVerifiedDonationDate) {
      message.textContent =
        "Your verified donation history is already recorded. Enter a newer donation date only if you have donated since then.";
      input.focus();
      return;
    }
    if (hasDonatedBefore === "yes" && !donationDate) {
      message.textContent = "Enter a valid date in DD-MM-YYYY format.";
      input.focus();
      return;
    }
    button.disabled = true;
    message.textContent = hasDonatedBefore === "yes"
      ? "Saving donation date…"
      : "Saving first-time donor status…";
    try {
      const result = hasDonatedBefore === "yes"
        ? await requestJson("/api/donor/donation-reports", {
          method: "POST",
          body: JSON.stringify({ donation_date: donationDate })
        })
        : await requestJson("/api/donor/first-time-status", {
          method: "POST",
          body: "{}"
        });
      await loadPortal();
      message.textContent = hasDonatedBefore === "yes"
        ? `${result.message} Next eligibility review date: ${formatDate(result.next_eligible_date)}.`
        : result.message;
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("hasDonatedBeforeInput").addEventListener("change", updateDonationDateFields);
  if (window.LifeDropNotifications) window.LifeDropNotifications.start();
  loadPortal();
  window.setInterval(() => {
    if (!document.hidden) loadPortal();
  }, 60000);
})();
