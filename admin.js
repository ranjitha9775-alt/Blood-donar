(() => {
  "use strict";

  const loginPanel = document.getElementById("loginPanel");
  const dashboard = document.getElementById("dashboard");
  const loginForm = document.getElementById("loginForm");
  const loginMessage = document.getElementById("loginMessage");
  const refreshStatus = document.getElementById("refreshStatus");
  const eligibilityLabels = {
    locked_waiting_period: "LOCKED — WAITING PERIOD",
    review_required: "REVIEW REQUIRED",
    eligible: "ELIGIBLE"
  };
  let isRefreshing = false;
  let dashboardData = null;

  async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The server returned an invalid response.");
    }
    if (!response.ok) {
      const error = new Error(result.message || "The request could not be completed.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function setSignedIn(signedIn) {
    loginPanel.hidden = signedIn;
    dashboard.hidden = !signedIn;
    if (signedIn) {
      if (window.LifeDropNotifications) window.LifeDropNotifications.start();
    } else if (window.LifeDropNotifications) {
      window.LifeDropNotifications.stop();
    }
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  function formatDateOnly(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    return match ? `${match[3]}-${match[2]}-${match[1]}` : "—";
  }

  function donationDateLabel(donor) {
    if (donor.last_donation_date) return formatDateOnly(donor.last_donation_date);
    if (donor.has_donated_before === false || donor.has_donated_before === 0 ||
        donor.has_donated_before === "0") return "Never donated";
    return "Not provided";
  }

  function normalizeAvailabilityValue(value) {
    const normalized = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (normalized === "confirmed") return "confirmed";
    if (normalized === "ineligible") return "ineligible";
    if (normalized === "available") return "available";
    if (normalized === "scheduled") return "scheduled";
    if (normalized === "expired") return "expired";
    if (normalized === "temporarily_unavailable") return "temporarily_unavailable";
    if (["unavailable", "not_available"].includes(normalized)) return "unavailable";
    return "unconfirmed";
  }

  function getDonorAvailabilityStatus(donor) {
    const status = normalizeAvailabilityValue(
      donor.availability_status_code ?? donor.availability_status
    );
    const confirmedAt = Date.parse(donor.last_confirmed_at);
    if (status === "expired") {
      return Number.isFinite(confirmedAt) ? "expired" : "unconfirmed";
    }
    if (status === "scheduled") {
      const startAt = Date.parse(donor.availability_starts_at);
      const endAt = Date.parse(donor.available_until);
      return Number.isFinite(startAt) && startAt > Date.now() &&
        Number.isFinite(endAt) && endAt > Date.now()
        ? "scheduled"
        : "unconfirmed";
    }
    if (status === "available") {
      const expiresAt = Date.parse(donor.available_until);
      const availableFlag = donor.is_available === undefined ||
        donor.is_available === true ||
        donor.is_available === 1 ||
        donor.is_available === "1";
      if (donor.availability_mode === "selected_dates") {
        return Number.isFinite(confirmedAt) && availableFlag
          ? "available"
          : "unconfirmed";
      }
      return Number.isFinite(confirmedAt) &&
        Number.isFinite(expiresAt) &&
        expiresAt > Date.now() &&
        availableFlag
        ? "available"
        : "unconfirmed";
    }
    if (status === "unavailable" && Number.isFinite(confirmedAt)) {
      return "unavailable";
    }
    if (status === "temporarily_unavailable" && Number.isFinite(confirmedAt)) {
      return "temporarily_unavailable";
    }
    return "unconfirmed";
  }

  function availabilityLabel(status) {
    return status === "available" ? "AVAILABLE" : "NOT AVAILABLE";
  }

  function getAdminAvailabilityStatus(donor) {
    return donor.availability_display_status === "available" ? "available" : "not_available";
  }

  function addRow(tbody, values, emptyMessage, cellClasses = []) {
    if (values.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = tbody.closest("table").querySelectorAll("thead th").length;
      cell.textContent = emptyMessage;
      row.append(cell);
      tbody.replaceChildren(row);
      return;
    }
    const rows = values.map(valuesForRow => {
      const row = document.createElement("tr");
      valuesForRow.forEach((value, index) => {
        const cell = document.createElement("td");
        cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
        const className = typeof cellClasses[index] === "function"
          ? cellClasses[index](valuesForRow)
          : cellClasses[index];
        if (className) cell.className = className;
        row.append(cell);
      });
      return row;
    });
    tbody.replaceChildren(...rows);
  }

  function renderDonors() {
    const donors = dashboardData.donors.filter(donor => donor.account_status !== "LOCKED");
    const search = document.getElementById("donorSearch").value.trim().toLowerCase();
    const bloodGroup = document.getElementById("donorBloodFilter").value;
    const city = document.getElementById("donorCityFilter").value.trim().toLowerCase();
    const eligibility = document.getElementById("donorEligibilityFilter").value;
    const availability = document.getElementById("donorAvailabilityFilter").value;
    const filterByAvailability = availability !== "";
    const filtered = donors.filter(donor => {
      const donorStatus = getAdminAvailabilityStatus(donor);
      const searchable = [
        donor.full_name, donor.username, donor.phone, donor.blood_group,
        donor.city, donor.place, donor.state, donor.email
      ].join(" ").toLowerCase();
      return (!search || searchable.includes(search)) &&
        (!city || String(donor.city || "").toLowerCase().includes(city)) &&
        (!eligibility || donor.eligibility_status === eligibility) &&
        (!bloodGroup || donor.blood_group === bloodGroup) &&
        (!filterByAvailability || donorStatus === availability);
    });
    document.getElementById("donorResultCount").textContent =
      `Showing ${filtered.length} of ${donors.length} donors · locked donors are listed below`;
    const emptyMessage = dashboardData.donors.length === 0
      ? "No donor accounts are registered."
      : donors.length === 0
        ? "All donors are currently in the recovery period; see Locked Donors below."
      : "No donors match the selected filters.";
    addRow(document.getElementById("donorRows"), filtered.map(donor => {
      const status = getAdminAvailabilityStatus(donor);
      const formattedDates = donor.availability_dates
        ? donor.availability_dates
          .replace(/, /g, "\n")
          .replace(/: available\b/g, ": Available")
          .replace(/: unavailable\b/g, ": Not available")
        : "—";
      const availabilityWindow = donor.availability_mode === "selected_dates"
        ? "Selected-date schedule"
        : donor.availability_starts_at || donor.available_until
          ? `Starts ${formatDate(donor.availability_starts_at)} · ends ${formatDate(donor.available_until)}`
          : "—";
      const adminReview = donor.admin_availability_action
        ? `${donor.admin_availability_action}${donor.admin_availability_reason ? `: ${donor.admin_availability_reason}` : ""} · ${formatDate(donor.admin_availability_reviewed_at)}`
        : "No admin availability review";
      const eligibilityStatus = eligibilityLabels[donor.eligibility_status] || "REVIEW REQUIRED";
      return [
        donor.full_name,
        donor.username || "Legacy account",
        donor.phone,
        donor.blood_group,
        donor.city,
        donor.place,
        availabilityLabel(status),
        availabilityWindow,
        formatDate(donor.last_confirmed_at),
        donor.email,
        donationDateLabel(donor),
        donor.next_eligible_date ? formatDateOnly(donor.next_eligible_date) : "Not provided",
        donor.account_status === "LOCKED"
          ? "🔒 LOCKED — recovery waiting period is active"
          : "NOT LOCKED",
        eligibilityStatus,
        donor.eligibility_review_decision
          ? `${donor.eligibility_review_decision} by ${donor.eligibility_reviewed_by || "authorized staff"} · ${formatDate(donor.eligibility_reviewed_at)}`
          : "No authorized review",
        formatDate(donor.registered_at),
        formattedDates,
        adminReview,
        ""
      ];
    }), emptyMessage, [
      "", "", "", "", "", "",
      values => {
        return `availability-badge ${values[6] === "NOT AVAILABLE" ? "not-available" : "available"}`;
      },
      "", "", "", "", "",
      values => values[12].startsWith("🔒 LOCKED") ? "locked-status" : "",
      values => values[13] === "ELIGIBLE" ? "eligible-status" : values[13] === "REVIEW REQUIRED" ? "review-required" : "locked-status",
      "", "", "availability-dates", "", "availability-actions"
    ]);

    const tbody = document.getElementById("donorRows");
    Array.from(tbody.rows).forEach((row, index) => {
      const donor = filtered[index];
      if (!donor) return;
      const cell = row.lastElementChild;
      const currentStatus = getDonorAvailabilityStatus(donor);
      if (donor.can_admin_review_eligibility &&
          donor.eligibility_status !== "eligible") {
        for (const [decision, label] of [
          ["eligible", "Mark Eligible"],
          ["deferred", "Defer Eligibility"]
        ]) {
          const reviewButton = document.createElement("button");
          reviewButton.type = "button";
          reviewButton.className = decision === "eligible" ? "button" : "button-secondary";
          reviewButton.textContent = label;
          reviewButton.addEventListener("click", () =>
            reviewDonorEligibility(donor.user_id, decision)
          );
          cell.append(reviewButton, " ");
        }
      }
      if (donor.can_admin_confirm_availability && currentStatus === "unconfirmed") {
        const confirmButton = document.createElement("button");
        confirmButton.type = "button";
        confirmButton.textContent = "Confirm Availability";
        confirmButton.addEventListener("click", () =>
          updateDonorAvailability(donor.user_id, "confirm")
        );
        cell.append(confirmButton);
        const rejectButton = document.createElement("button");
        rejectButton.type = "button";
        rejectButton.className = "button-secondary";
        rejectButton.textContent = "Reject";
        rejectButton.addEventListener("click", () =>
          updateDonorAvailability(donor.user_id, "reject")
        );
        cell.append(rejectButton);
      } else if (donor.availability_flag && donor.last_confirmed_at &&
          donor.availability_mode !== "unavailable") {
        const revokeButton = document.createElement("button");
        revokeButton.type = "button";
        revokeButton.className = "button-secondary";
        revokeButton.textContent = "Revoke Confirmation";
        revokeButton.addEventListener("click", () =>
          updateDonorAvailability(donor.user_id, "revoke")
        );
        cell.append(revokeButton);
      } else if (!cell.hasChildNodes()) {
        cell.textContent = donor.eligibility_status !== "eligible"
          ? "Eligibility approval required"
          : Number(donor.availability_search_consent) !== 1
            ? "Patient-search consent required"
            : "Valid availability window/date required";
      }
    });
  }

  async function updateDonorAvailability(donorId, action) {
    const message = document.getElementById("donorAvailabilityAdminMessage");
    const reason = action === "confirm"
      ? ""
      : window.prompt(action === "reject"
        ? "Enter the reason for rejecting this availability confirmation:"
        : "Enter the reason for revoking this availability confirmation:");
    if (action !== "confirm" && reason === null) return;
    if (action !== "confirm" && !reason.trim()) {
      message.textContent = "A reason is required for rejection or revocation.";
      return;
    }
    message.textContent = action === "confirm"
      ? "Checking donor consent, availability dates, cooldown, and eligibility…"
      : "Recording the availability decision…";
    try {
      const result = await requestJson(`/api/admin/donors/${encodeURIComponent(donorId)}/availability`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason })
      });
      message.textContent = result.message;
      await refreshDashboard();
    } catch (error) {
      message.textContent = error.message;
    }
  }

  async function reviewDonorEligibility(donorId, decision) {
    const message = document.getElementById("donorAvailabilityAdminMessage");
    const notes = window.prompt(
      decision === "eligible"
        ? "Record the review note supporting eligibility (optional):"
        : "Record why eligibility is deferred (required):",
      ""
    );
    if (notes === null) return;
    if (decision === "deferred" && !notes.trim()) {
      message.textContent = "A reason is required to defer eligibility.";
      return;
    }
    message.textContent = "Validating the waiting period and current cleared screening…";
    try {
      const result = await requestJson(
        `/api/admin/donors/${encodeURIComponent(donorId)}/eligibility-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision, notes: notes.trim() })
        }
      );
      message.textContent = result.message;
      await refreshDashboard();
    } catch (error) {
      message.textContent = error.message;
    }
  }

  function renderPatients() {
    const patients = dashboardData.patients;
    const search = document.getElementById("patientSearch").value.trim().toLowerCase();
    const bloodGroup = document.getElementById("patientBloodFilter").value;
    const urgency = document.getElementById("patientUrgencyFilter").value;
    const status = document.getElementById("patientStatusFilter").value;
    const filtered = patients.filter(patient => {
      const searchable = [
        patient.full_name, patient.username, patient.phone, patient.blood_group,
        patient.city, patient.area, patient.state, patient.email, patient.hospital_name
      ].join(" ").toLowerCase();
      return (!search || searchable.includes(search)) &&
        (!bloodGroup || patient.blood_group === bloodGroup) &&
        (!urgency || patient.urgency === urgency) &&
        (!status || patient.request_status === status);
    });
    document.getElementById("patientResultCount").textContent = `Showing ${filtered.length} of ${patients.length}`;
    addRow(document.getElementById("patientRows"), filtered.map(patient => [
      patient.full_name,
      patient.username || "Legacy account",
      patient.phone,
      patient.blood_group,
      patient.city,
      patient.area,
      patient.urgency,
      patient.request_status,
      patient.email,
      patient.hospital_name
        ? `${patient.hospital_name} / ${patient.units_required ?? "?"} unit(s)`
        : "No linked request",
      formatDate(patient.registered_at)
    ]), "No patient accounts are registered.");
  }

  function renderRequests(data) {
    const allRequests = [
      ...data.patient_requests.map(request => ({
        ...request,
        request_type: "Registration request",
        contact_name: request.patient_name
      })),
      ...data.blood_requests.map(request => ({
        ...request,
        request_type: "Blood request"
      }))
    ].sort((left, right) => Date.parse(right.request_date) - Date.parse(left.request_date));

    function donorResponseStatus(request) {
      if (request.request_type !== "Blood request") return "No in-app donor notifications";
      const accepted = Number(request.donors_accepted || 0);
      const pending = Number(request.responses_pending || 0);
      const declined = Number(request.donors_declined_or_busy || 0);
      const noResponse = Number(request.responses_no_response || 0);
      const statuses = [];
      if (accepted) statuses.push(`Donor Confirmed: ${accepted}`);
      if (pending) statuses.push(`Waiting for Donor Response: ${pending}`);
      if (declined) statuses.push(`Donor Declined: ${declined}`);
      if (noResponse) statuses.push(`No response: ${noResponse}`);
      return statuses.length ? statuses.join(" · ") : "No eligible donors notified";
    }

    const requestRows = document.getElementById("requestRows");
    addRow(requestRows, allRequests.map(request => [
      request.request_type,
      request.contact_name && request.contact_name !== request.patient_name
        ? `${request.contact_name} / ${request.patient_name}`
        : request.patient_name,
      `${request.age ?? "—"} / ${request.gender ?? "—"}`,
      request.blood_group,
      request.hospital_name,
      [request.city, request.area].filter(Boolean).join(", "),
      request.contact_number,
      request.units_required,
      `${request.urgency ?? "—"} / ${
        String(request.request_status || "").toLowerCase() === "confirmed"
          ? "Request Confirmed"
          : String(request.request_status || "").toLowerCase() === "not confirmed"
            ? "Request Not Confirmed"
            : request.request_status
      }`,
      request.request_type === "Blood request" && request.selected_donor_user_id
        ? `${request.selected_donor_name || "Donor (name not shared)"} · ID ${request.selected_donor_user_id}`
        : "No donor selected",
      donorResponseStatus(request),
      request.request_type === "Blood request"
        ? `${request.patient_confirmation_status || "Not confirmed"}${request.patient_confirmed_at ? ` · ${formatDate(request.patient_confirmed_at)}` : ""}`
        : "Not applicable",
      formatDate(request.request_date),
      formatDate(request.needed_at),
      ""
    ]), "No patient requests are registered.");
    [...requestRows.rows].forEach((row, index) => {
      const request = allRequests[index];
      const actionsCell = row.lastElementChild;
      if (!request || request.request_type !== "Blood request" || !actionsCell) return;
      const currentStatus = String(request.request_status || "").toLowerCase();
      if (["pending", "pending verification", "under review", "open", "confirmed", "not confirmed"].includes(currentStatus)) {
        const confirmButton = document.createElement("button");
        confirmButton.className = "button button-secondary";
        confirmButton.type = "button";
        confirmButton.textContent = "Confirm Request";
        confirmButton.disabled = currentStatus === "confirmed";
        confirmButton.addEventListener("click", () =>
          updateBloodRequestConfirmation(request.request_id, "Confirmed", confirmButton)
        );
        const notConfirmedButton = document.createElement("button");
        notConfirmedButton.className = "button button-secondary";
        notConfirmedButton.type = "button";
        notConfirmedButton.textContent = "Mark Not Confirmed";
        notConfirmedButton.disabled = currentStatus === "not confirmed";
        notConfirmedButton.addEventListener("click", () =>
          updateBloodRequestConfirmation(request.request_id, "Not Confirmed", notConfirmedButton)
        );
        actionsCell.append(confirmButton, document.createTextNode(" "), notConfirmedButton);
      } else {
        actionsCell.textContent = request.request_status || "—";
      }
    });
  }

  async function updateBloodRequestConfirmation(requestId, status, button) {
    const message = document.getElementById("requestStatusAdminMessage");
    button.disabled = true;
    message.textContent = `${status === "Confirmed" ? "Confirming" : "Marking not confirmed"} request ${requestId}…`;
    try {
      const result = await requestJson(
        `/api/admin/blood-requests/${encodeURIComponent(requestId)}/confirm`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        }
      );
      if (dashboardData) {
        dashboardData.blood_requests = dashboardData.blood_requests.map(request =>
          String(request.request_id) === String(requestId)
            ? { ...request, request_status: status }
            : request
        );
        renderRequests(dashboardData);
      }
      message.textContent = result.message;
      await refreshDashboard();
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
    }
  }

  async function refreshDonations() {
    const {
      donors,
      donations,
      corrections,
      reported_donations: reportedDonations
    } = await requestJson("/api/admin/donations");
    const donorSelect = document.getElementById("donationDonor");
    const selectedDonor = donorSelect.value;
    donorSelect.replaceChildren(...donors.map(donor => {
      const option = document.createElement("option");
      option.value = donor.donor_user_id;
      option.textContent = `${donor.full_name} · ${donor.blood_group}`;
      return option;
    }));
    if (donors.some(donor => String(donor.donor_user_id) === selectedDonor)) {
      donorSelect.value = selectedDonor;
    }
    const updateDonorRewardSummary = () => {
      const donor = donors.find(item => String(item.donor_user_id) === donorSelect.value);
      const summary = document.getElementById("donationDonorRewardsSummary");
      if (!donor) {
        summary.textContent = "Select a donor to view their reward level, points, and earned badges.";
        return;
      }
      const earnedBadges = donor.achievements
        .filter(achievement => achievement.unlocked)
        .map(achievement => achievement.name);
      summary.textContent =
        `Reward level: ${donor.current_reward_level} · Total points: ${donor.total_reward_points} · ` +
        `Verified donations: ${donor.verified_donation_count} · Earned badges: ${earnedBadges.join(", ") || "None yet"}`;
    };
    donorSelect.onchange = updateDonorRewardSummary;
    updateDonorRewardSummary();

    addRow(
      document.getElementById("reportedDonationRows"),
      reportedDonations.map(report => [
        report.full_name,
        report.blood_group,
        formatDateOnly(report.donation_date),
        formatDate(report.reported_at),
        ""
      ]),
      "No donor-reported donations are awaiting review."
    );
    [...document.getElementById("reportedDonationRows").rows].forEach((row, index) => {
      const report = reportedDonations[index];
      const cell = row.lastElementChild;
      if (!report || !cell) return;
      for (const decision of ["verified", "rejected"]) {
        const button = document.createElement("button");
        button.className = decision === "verified" ? "button" : "button button-secondary";
        button.type = "button";
        button.textContent = decision === "verified" ? "Verify donation" : "Reject report";
        button.addEventListener("click", async () => {
          const message = document.getElementById("reportedDonationMessage");
          button.disabled = true;
          message.textContent = decision === "verified"
            ? "Verifying the report and recording its reward and certificate…"
            : "Rejecting the reported donation…";
          try {
            const result = await requestJson(`/api/admin/donation-reports/${report.report_id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ decision })
            });
            message.textContent = result.message;
            await Promise.all([refreshDonations(), refreshDashboard()]);
          } catch (error) {
            message.textContent = error.message;
            button.disabled = false;
          }
        });
        cell.append(button);
      }
    });

    addRow(document.getElementById("donationRows"), donations.map(donation => [
      donation.full_name,
      donation.blood_group,
      formatDateOnly(donation.donation_date),
      donation.eligibility_interval_days
        ? `${donation.eligibility_interval_days} days`
        : `${donation.eligibility_interval_months} months`,
      formatDateOnly(donation.next_eligible_date),
      donation.verification_status,
      donation.points_awarded,
      donation.certificate_id || "Not issued",
      `${donation.recorded_by_admin_username} / ${donation.verified_by_admin_username}`,
      formatDate(donation.verified_at),
      donation.notes,
      ""
    ]), "No completed donations have been recorded.");
    [...document.getElementById("donationRows").rows].forEach((row, index) => {
      const donation = donations[index];
      const certificateCell = row.cells[7];
      if (donation?.certificate_id && certificateCell) {
        const download = document.createElement("a");
        download.href = `/api/admin/certificates/${encodeURIComponent(donation.certificate_id)}/download`;
        download.textContent = donation.certificate_id;
        certificateCell.replaceChildren(download);
      }
      const cell = row.lastElementChild;
      if (!donation || !cell || donation.verification_status !== "verified") return;
      const button = document.createElement("button");
      button.className = "button button-secondary";
      button.type = "button";
      button.textContent = "Correct date";
      button.addEventListener("click", async () => {
        const donationDate = window.prompt("Corrected donation date (YYYY-MM-DD):", donation.donation_date);
        if (!donationDate) return;
        const correctionNote = window.prompt("Reason for correction (required):", "");
        if (!correctionNote) return;
        try {
          const result = await requestJson(`/api/admin/donations/${donation.donation_id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ donation_date: donationDate.trim(), correction_note: correctionNote.trim() })
          });
          document.getElementById("donationMessage").textContent = result.message;
          await refreshDonations();
          await refreshDashboard();
        } catch (error) {
          document.getElementById("donationMessage").textContent = error.message;
        }
      });
      cell.append(button);
    });
    addRow(document.getElementById("donationCorrectionRows"), corrections.map(correction => [
      correction.full_name,
      String(correction.donation_id),
      formatDateOnly(correction.previous_donation_date),
      formatDateOnly(correction.corrected_donation_date),
      correction.corrected_by,
      formatDate(correction.corrected_at),
      correction.correction_note
    ]), "No donation date corrections have been recorded.");
  }

  async function refreshEligibilityRequests() {
    const { requests, reviews } = await requestJson("/api/admin/eligibility-requests");
    const rows = requests.map(request => [
      request.full_name,
      request.blood_group,
      formatDateOnly(request.last_donation_date),
      formatDateOnly(request.next_review_date),
      formatDate(request.requested_at),
      request.request_status,
      request.latest_staff_decision || "No clinical decision",
      request.reviewed_by ? `${request.reviewed_by} · ${formatDate(request.reviewed_at)}` : "",
      request.instructions || "",
      ""
    ]);
    addRow(document.getElementById("eligibilityRequestRows"), rows, "No eligibility review requests have been submitted.");
    [...document.getElementById("eligibilityRequestRows").rows].forEach((row, index) => {
      const request = requests[index];
      const cell = row.lastElementChild;
      if (!request || request.request_status !== "pending" || !cell) return;
      for (const [decision, label] of [
        ["approved", "Accept for staff review"],
        ["rejected", "Reject request"]
      ]) {
        const button = document.createElement("button");
        button.className = decision === "approved" ? "button" : "button button-secondary";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", async () => {
          const instructions = decision === "rejected"
            ? window.prompt("Instructions for the donor (required):", "")
            : window.prompt("Optional note for the donor:", "");
          if (instructions === null) return;
          if (decision === "rejected" && !instructions.trim()) {
            document.getElementById("eligibilityRequestMessage").textContent = "A rejection requires instructions for the donor.";
            return;
          }
          try {
            const result = await requestJson(`/api/admin/eligibility-requests/${request.request_id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ decision, instructions: instructions.trim() })
            });
            document.getElementById("eligibilityRequestMessage").textContent = result.message;
            await refreshEligibilityRequests();
            await refreshDashboard();
          } catch (error) {
            document.getElementById("eligibilityRequestMessage").textContent = error.message;
          }
        });
        cell.append(button, " ");
      }
    });
    document.getElementById("pendingEligibilityRequestsCount").textContent =
      requests.filter(request => request.request_status === "pending").length;
    addRow(document.getElementById("eligibilityDecisionRows"), reviews.map(review => [
      review.full_name,
      review.blood_group,
      review.decision === "eligible" ? "Eligibility Confirmed" : "Temporarily Ineligible",
      review.reviewed_by,
      formatDate(review.reviewed_at),
      review.notes
    ]), "No authorized eligibility decisions have been recorded.");
  }

  async function refreshBloodStock() {
    const data = await requestJson("/api/admin/blood-stock");
    const bankSelect = document.getElementById("stockBankSelect");
    const currentBank = bankSelect.value;
    bankSelect.replaceChildren(...data.banks.map(bank => {
      const option = document.createElement("option");
      option.value = bank.blood_bank_id;
      option.textContent = `${bank.bank_name} · ${[bank.city, bank.state].filter(Boolean).join(", ")} · ${bank.verification_status}`;
      return option;
    }));
    if (data.banks.some(bank => String(bank.blood_bank_id) === currentBank)) bankSelect.value = currentBank;
    const thresholds = new Map(data.thresholds.map(item => [
      `${item.blood_bank_id}:${item.blood_group}:${item.component}`,
      item.low_stock_threshold
    ]));
    const updateThresholdInput = () => {
      const key = `${bankSelect.value}:${document.getElementById("stockGroupSelect").value}:${document.getElementById("stockComponentSelect").value}`;
      document.getElementById("stockThresholdInput").value = thresholds.get(key) ?? 0;
    };
    updateThresholdInput();
    addRow(document.getElementById("bloodBankRows"), data.banks.map(bank => [
      bank.bank_name,
      [bank.city, bank.district, bank.state].filter(Boolean).join(", "),
      bank.verification_status,
      bank.is_active ? "Active" : "Inactive",
      `${bank.update_submitted_today ? "Updated today (UTC)" : "No update today (UTC)"} · Last: ${formatDate(bank.last_update_at)} · Pending: ${bank.pending_stock_count} · Rejected: ${bank.rejected_stock_count}`,
      bank.verification_status === "verified" ? "Verified" : bank.verification_status === "pending" ? "Pending review" : "Rejected"
    ]), "No blood banks are registered.");
    addRow(document.getElementById("adminStockRows"), data.stocks.map(stock => [
      stock.bank_name,
      [stock.city, stock.district, stock.state].filter(Boolean).join(", "),
      stock.blood_group,
      stock.component.replaceAll("_", " "),
      stock.physical_units,
      stock.reserved_units,
      stock.issued_units,
      stock.discarded_units,
      stock.available_units,
      stock.status,
      `${stock.stock_date || "No stock date"} · ${formatDate(stock.last_updated)}`,
      stock.verification_status,
      ""
    ]), "No stock updates have been recorded.");
    [...document.getElementById("adminStockRows").rows].forEach((row, index) => {
      const stock = data.stocks[index];
      const cell = row.lastElementChild;
      if (!stock || !cell) return;
      cell.replaceChildren();
      if (stock.verification_status === "verified") {
        cell.textContent = "Verified";
        return;
      }
      for (const [status, label] of [["verified", "Verify"], ["rejected", "Reject"]]) {
        const action = document.createElement("button");
        action.className = status === "verified" ? "button" : "button button-secondary";
        action.type = "button";
        action.textContent = label;
        action.addEventListener("click", async () => {
          try {
            await requestJson(`/api/admin/blood-stock/${stock.stock_id}/verification`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ verification_status: status })
            });
            await refreshBloodStock();
          } catch (error) {
            document.getElementById("stockAdminMessage").textContent = error.message;
          }
        });
        cell.append(action, " ");
      }
    });
    const tbody = document.getElementById("bloodBankRows");
    [...tbody.rows].forEach((row, index) => {
      const bank = data.banks[index];
      const cell = row.lastElementChild;
      if (!bank) return;
      cell.replaceChildren();
      if (bank.verification_status === "verified") {
        cell.append(document.createTextNode("Verified"));
        const revoke = document.createElement("button");
        revoke.className = "button button-secondary";
        revoke.type = "button";
        revoke.textContent = "Suspend";
        revoke.addEventListener("click", () => updateBankVerification(bank.blood_bank_id, "rejected"));
        cell.append(" ", revoke);
      } else {
        for (const [status, label] of [["verified", "Verify"], ["rejected", "Reject"]]) {
          const action = document.createElement("button");
          action.className = status === "verified" ? "button" : "button button-secondary";
          action.type = "button";
          action.textContent = label;
          action.addEventListener("click", () => updateBankVerification(bank.blood_bank_id, status));
          cell.append(action, " ");
        }
      }
    });
    const currentKey = `${bankSelect.value}:${document.getElementById("stockGroupSelect").value}:${document.getElementById("stockComponentSelect").value}`;
    if (thresholds.has(currentKey)) document.getElementById("stockThresholdInput").value = thresholds.get(currentKey);
    document.getElementById("stockAlertRows").replaceChildren(...(data.alerts.length
      ? data.alerts.map(alert => {
        const row = document.createElement("p");
        row.className = "status-line";
        row.textContent = `${alert.bank_name} · ${alert.blood_group || "All groups"} ${alert.component || ""} · ${alert.alert_type}: ${alert.message}`;
        return row;
      }) : [Object.assign(document.createElement("p"), { textContent: "No active stock alerts." })]));
    document.getElementById("stockThresholdHistory").replaceChildren(...(data.threshold_history.length
      ? data.threshold_history.map(item => {
        const row = document.createElement("p");
        row.className = "status-line";
        row.textContent = `${item.bank_name} · ${item.blood_group} ${item.component.replaceAll("_", " ")} · ${item.previous_threshold ?? "unset"} → ${item.new_threshold} · ${item.admin_username} · ${formatDate(item.created_at)}`;
        return row;
      }) : [Object.assign(document.createElement("p"), { textContent: "No threshold changes recorded." })]));
    document.getElementById("stockAdminMessage").textContent =
      "Every stock record is fresh only on its UTC stock date. Yesterday’s figures are not shown as current.";
    await refreshBloodBankStaff();
  }

  async function refreshBloodBankStaff() {
    const { staff } = await requestJson("/api/admin/blood-bank-staff");
    const select = document.getElementById("bankStaffAccount");
    select.replaceChildren(...staff.map(account => {
      const option = document.createElement("option");
      option.value = account.user_id;
      option.textContent = `${account.full_name} · ${account.username || account.email}${account.bank_name ? ` · ${account.bank_name}` : " · Unassigned"}`;
      return option;
    }));
    if (!staff.length) {
      select.add(new Option("No blood-bank accounts provisioned", ""));
    }
    document.getElementById("bankStaffRows").replaceChildren(...(staff.length
      ? staff.map(account => {
        const row = document.createElement("p");
        row.className = "status-line";
        row.textContent = `${account.full_name} · ${account.username || account.email} · ${account.bank_name || "Not assigned"}`;
        return row;
      })
      : [Object.assign(document.createElement("p"), {
        className: "status-line",
        textContent: "No approved Blood Bank staff accounts yet. Approve a verified access request above or map an existing staff account."
      })]));
  }

  async function refreshStaffAccessRequests() {
    const { requests, banks } = await requestJson("/api/admin/blood-bank-staff-access-requests");
    const container = document.getElementById("staffAccessRequestRows");
    if (!requests.length) {
      container.replaceChildren(Object.assign(document.createElement("p"), {
        className: "status-line",
        textContent: "No pending Blood Bank staff access requests."
      }));
      return;
    }

    container.replaceChildren(...requests.map(request => {
      const card = document.createElement("article");
      card.className = "staff-access-request";
      const details = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = `${request.full_name} · ${request.email}`;
      const account = document.createElement("p");
      account.className = "status-line";
      account.textContent =
        `Account: ${request.username || "No username"} · User ID ${request.user_id} · Phone ${request.phone || "not provided"}`;
      const application = document.createElement("p");
      application.className = "status-line";
      application.textContent =
        `Requested ${request.requested_bank_name} · ${request.position_title} · Submitted ${formatDate(request.requested_at)}`;
      const reason = document.createElement("p");
      reason.className = "status-line";
      reason.textContent = `Reason: ${request.request_reason}`;
      details.append(name, account, application, reason);

      const bankLabel = document.createElement("label");
      bankLabel.htmlFor = `staffAccessBank-${request.request_id}`;
      bankLabel.textContent = "Assign active bank";
      const bankSelect = document.createElement("select");
      bankSelect.id = bankLabel.htmlFor;
      bankSelect.disabled = banks.length === 0;
      bankSelect.append(new Option(
        banks.length ? "Select an active blood bank" : "No active blood banks",
        ""
      ));
      banks.forEach(bank => {
        const option = document.createElement("option");
        option.value = bank.blood_bank_id;
        option.textContent =
          `${bank.bank_name} · ${[bank.city, bank.state].filter(Boolean).join(", ")}`;
        bankSelect.append(option);
      });

      const actions = document.createElement("div");
      actions.className = "staff-access-request-actions";
      const approve = document.createElement("button");
      approve.className = "button";
      approve.type = "button";
      approve.textContent = "Verify and approve";
      approve.disabled = banks.length === 0;
      approve.addEventListener("click", async () => {
        const bankId = Number(bankSelect.value);
        if (!Number.isSafeInteger(bankId) || bankId < 1) {
          document.getElementById("staffAccessRequestMessage").textContent =
            "Select an active bank before approving.";
          return;
        }
        if (!window.confirm(
          `Confirm you have independently verified ${request.full_name} as authorized staff for this bank?`
        )) return;
        await reviewStaffAccessRequest(request.request_id, "approved", bankId, "");
      });

      const reject = document.createElement("button");
      reject.className = "button button-secondary";
      reject.type = "button";
      reject.textContent = "Reject";
      reject.addEventListener("click", async () => {
        const notes = window.prompt("Optional note for the applicant:", "");
        if (notes === null) return;
        await reviewStaffAccessRequest(request.request_id, "rejected", null, notes.trim());
      });
      actions.append(approve, reject);
      card.append(details, bankLabel, bankSelect, actions);
      return card;
    }));
  }

  async function reviewStaffAccessRequest(requestId, decision, bankId, reviewNotes) {
    const message = document.getElementById("staffAccessRequestMessage");
    try {
      const result = await requestJson(
        `/api/admin/blood-bank-staff-access-requests/${requestId}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            bank_id: bankId,
            review_notes: reviewNotes
          })
        }
      );
      message.textContent = result.message;
      await Promise.all([refreshStaffAccessRequests(), refreshBloodStock()]);
    } catch (error) {
      message.textContent = error.message;
    }
  }

  async function updateBankVerification(bankId, verificationStatus) {
    const message = document.getElementById("stockAdminMessage");
    try {
      const result = await requestJson(`/api/admin/blood-banks/${bankId}/verification`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verification_status: verificationStatus })
      });
      message.textContent = result.message;
      await refreshBloodStock();
    } catch (error) {
      message.textContent = error.message;
    }
  }

  function renderDashboard(data) {
    dashboardData = data;
    document.getElementById("totalRegistrations").textContent = data.counts.total_registrations;
    document.getElementById("donorCount").textContent = data.counts.donor_count;
    document.getElementById("availableDonorCount").textContent =
      data.counts.available_donor_count;
    document.getElementById("unavailableDonorCount").textContent =
      data.counts.unavailable_donor_count;
    document.getElementById("temporarilyUnavailableDonorCount").textContent =
      data.counts.temporarily_unavailable_donor_count;
    document.getElementById("cooldownDonorCount").textContent =
      data.counts.donors_in_cooldown;
    document.getElementById("awaitingEligibilityCount").textContent =
      data.counts.donors_awaiting_eligibility_review;
    document.getElementById("staleAvailabilityCount").textContent =
      data.counts.stale_availability_count;
    document.getElementById("pendingEmergencyRequestCount").textContent =
      data.counts.pending_emergency_requests;
    document.getElementById("unconfirmedDonorCount").textContent =
      data.counts.unconfirmed_donor_count;
    document.getElementById("expiredDonorCount").textContent =
      data.counts.expired_donor_count;
    document.getElementById("patientCount").textContent = data.counts.patient_count;
    document.getElementById("requestCount").textContent = data.counts.patient_request_count;
    document.getElementById("recentVerifiedDonations").replaceChildren(...(data.recent_verified_donations.length
      ? data.recent_verified_donations.map(donation =>
        Object.assign(document.createElement("p"), {
          className: "status-line",
          textContent: `${donation.full_name} · ${donation.blood_group} · ${formatDateOnly(donation.donation_date)} · next review ${formatDateOnly(donation.next_eligible_date)} · verified ${formatDate(donation.verified_at)}`
        })
      )
      : [Object.assign(document.createElement("p"), {
        className: "status-line",
        textContent: "No verified donation records yet."
      })]));
    const cooldownDonors = data.donors.filter(donor => donor.account_status === "LOCKED");
    addRow(document.getElementById("donorCooldownRows"), cooldownDonors.map(donor => [
      donor.full_name,
      donor.blood_group,
      donor.city,
      donor.place,
      donationDateLabel(donor),
      donor.next_eligible_date ? formatDateOnly(donor.next_eligible_date) : "Not provided",
      "🔒 LOCKED — recovery waiting period is active",
      `${donor.remaining_waiting_days} day(s)`
    ]), "No donors are currently in the recovery waiting period.", [
      "", "", "", "", "", "",
      "locked-status",
      ""
    ]);
    renderDonors();
    renderPatients();
    renderRequests(data);
    refreshStatus.textContent = `Last updated ${formatDate(data.refreshed_at)}. Live donor availability and dashboard data refresh every 15 seconds.`;
  }

  async function refreshDashboard() {
    if (isRefreshing || dashboard.hidden || document.hidden) return;
    isRefreshing = true;
    try {
      const data = await requestJson("/api/admin/dashboard");
      renderDashboard(data);
      await Promise.all([
        refreshDonations(),
        refreshEligibilityRequests(),
        refreshBloodStock(),
        refreshStaffAccessRequests()
      ]);
    } catch (error) {
      if (error.status === 401) {
        setSignedIn(false);
        loginMessage.textContent = "Your admin session expired. Please log in again.";
      } else {
        refreshStatus.textContent = error.message;
        if (!dashboardData) {
          addRow(document.getElementById("donorRows"), [], "Could not load donor records.");
          addRow(document.getElementById("patientRows"), [], "Could not load patient records.");
          addRow(document.getElementById("requestRows"), [], "Could not load patient requests.");
        }
      }
    } finally {
      isRefreshing = false;
    }
  }

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const button = loginForm.querySelector("button[type=submit]");
    button.disabled = true;
    loginMessage.textContent = "";
    try {
      await requestJson("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: loginForm.elements.username.value.trim(),
          password: loginForm.elements.password.value
        })
      });
      loginForm.reset();
      setSignedIn(true);
      await refreshDashboard();
    } catch (error) {
      loginMessage.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("refreshButton").addEventListener("click", refreshDashboard);
  ["stockBankSelect", "stockGroupSelect", "stockComponentSelect"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
      const bankId = document.getElementById("stockBankSelect").value;
      requestJson("/api/admin/blood-stock").then(data => {
        const item = data.thresholds.find(threshold =>
          String(threshold.blood_bank_id) === bankId &&
          threshold.blood_group === document.getElementById("stockGroupSelect").value &&
          threshold.component === document.getElementById("stockComponentSelect").value
        );
        document.getElementById("stockThresholdInput").value = item?.low_stock_threshold ?? 0;
      }).catch(error => {
        document.getElementById("stockAdminMessage").textContent = error.message;
      });
    });
  });
  document.getElementById("saveStockThreshold").addEventListener("click", async () => {
    const message = document.getElementById("stockAdminMessage");
    const threshold = Number(document.getElementById("stockThresholdInput").value);
    if (!document.getElementById("stockBankSelect").value || !Number.isSafeInteger(threshold) || threshold < 0) {
      message.textContent = "Choose a bank and a non-negative integer threshold.";
      return;
    }
    try {
      const result = await requestJson("/api/admin/blood-stock/thresholds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blood_bank_id: Number(document.getElementById("stockBankSelect").value),
          blood_group: document.getElementById("stockGroupSelect").value,
          component: document.getElementById("stockComponentSelect").value,
          low_stock_threshold: threshold
        })
      });
      message.textContent = result.message;
      await refreshBloodStock();
    } catch (error) {
      message.textContent = error.message;
    }
  });
  document.getElementById("mapBankStaff").addEventListener("click", async () => {
    const message = document.getElementById("stockAdminMessage");
    const userId = Number(document.getElementById("bankStaffAccount").value);
    const bankId = Number(document.getElementById("stockBankSelect").value);
    if (!Number.isSafeInteger(userId) || userId < 1 || !Number.isSafeInteger(bankId) || bankId < 1) {
      message.textContent = "Select an existing blood-bank account and a bank.";
      return;
    }
    try {
      const result = await requestJson("/api/admin/blood-bank-staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, bank_id: bankId })
      });
      message.textContent = result.message;
      await refreshBloodBankStaff();
    } catch (error) {
      message.textContent = error.message;
    }
  });
  document.getElementById("donationForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = document.getElementById("recordDonation");
    const message = document.getElementById("donationMessage");
    if (!form.reportValidity()) return;
    button.disabled = true;
    message.textContent = "Recording the verified donation and eligibility date…";
    try {
      const result = await requestJson(`/api/admin/donors/${form.elements.donor_id.value}/donations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          donation_date: form.elements.donation_date.value,
          notes: form.elements.notes.value.trim()
        })
      });
      message.textContent = `${result.message} Next interval date: ${formatDateOnly(result.next_eligible_date)}.`;
      await Promise.all([refreshDashboard(), refreshDonations()]);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("togglePassword").addEventListener("click", event => {
    const button = event.currentTarget;
    const password = document.getElementById("password");
    const isVisible = password.type === "text";
    password.type = isVisible ? "password" : "text";
    button.textContent = isVisible ? "Show" : "Hide";
    button.setAttribute("aria-pressed", String(!isVisible));
  });
  ["donorSearch", "donorCityFilter", "donorBloodFilter", "donorAvailabilityFilter", "donorEligibilityFilter"].forEach(id => {
    const filter = document.getElementById(id);
    ["input", "change"].forEach(eventName => {
      filter.addEventListener(eventName, () => {
        if (dashboardData) renderDonors();
      });
    });
  });
  ["patientSearch", "patientBloodFilter", "patientUrgencyFilter", "patientStatusFilter"].forEach(id => {
    const filter = document.getElementById(id);
    ["input", "change"].forEach(eventName => {
      filter.addEventListener(eventName, () => {
        if (dashboardData) renderPatients();
      });
    });
  });
  document.getElementById("logoutButton").addEventListener("click", async () => {
    try {
      await requestJson("/api/admin/logout", { method: "POST" });
      setSignedIn(false);
      loginMessage.textContent = "You have been logged out.";
    } catch (error) {
      refreshStatus.textContent = error.message;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshDashboard();
  });

  window.addEventListener("storage", event => {
    if (event.key === "lifedrop-availability-updated") refreshDashboard();
  });

  requestJson("/api/admin/session")
    .then(() => {
      setSignedIn(true);
      return refreshDashboard();
    })
    .catch(error => {
      setSignedIn(false);
      if (error.status !== 401 && error.status !== 503) loginMessage.textContent = error.message;
      if (error.status === 503) loginMessage.textContent = error.message;
    });

  window.setInterval(refreshDashboard, 15000);
})();
