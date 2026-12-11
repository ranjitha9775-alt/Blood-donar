"use strict";

let dashboardUser = null;
let verifiedDonationDate = null;
let pendingDonationReport = null;
let isPatientDonorSearchRunning = false;
let patientLiveAvailabilitySearchId = 0;
let patientRequestSubmissionInProgress = false;
let hasPatientDonorSearchRun = false;
let hasPatientLiveAvailabilitySearchRun = false;
let patientBloodRequests = [];
let patientSearchCoordinates = null;

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: { ...(options.headers || {}), ...(options.body ? { "Content-Type": "application/json" } : {}) }
  });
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

function formatDashboardDate(value) {
  if (!value) return "Not confirmed yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not confirmed yet" : date.toLocaleString();
}

function formatEligibilityDate(value) {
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

function makeTextElement(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function getBrowserCoordinates() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser does not support location access. Use city and area matching instead."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      }),
      error => reject(new Error(
        error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. You can continue with city and area matching."
          : "Could not read your current location. You can continue with city and area matching."
      )),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  });
}

async function loadDonorLocationSharing() {
  const consent = document.getElementById("nearbyLocationConsent");
  const message = document.getElementById("nearbyLocationMessage");
  try {
    const data = await requestJson("/api/donor/location-consent", { cache: "no-store" });
    consent.checked = data.enabled;
    message.textContent = data.enabled
      ? `Encrypted nearby location sharing is enabled. Last refreshed ${formatDashboardDate(data.updated_at)}.`
      : "Nearby location sharing is disabled.";
  } catch (error) {
    console.error("Donor location-sharing status could not be loaded:", error);
    message.textContent = error.message;
  }
}

async function saveDonorNearbyLocation() {
  const consent = document.getElementById("nearbyLocationConsent");
  const button = document.getElementById("saveNearbyLocation");
  const message = document.getElementById("nearbyLocationMessage");
  if (!consent.checked) {
    message.textContent = "Select the explicit location consent checkbox before sharing.";
    return;
  }
  button.disabled = true;
  message.textContent = "Requesting your current location…";
  try {
    const coordinates = await getBrowserCoordinates();
    const result = await requestJson("/api/donor/location-consent", {
      method: "PATCH",
      body: JSON.stringify({ enabled: true, ...coordinates })
    });
    message.textContent = result.message;
  } catch (error) {
    console.error("Donor nearby location could not be saved:", error);
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function removeDonorNearbyLocation() {
  const button = document.getElementById("removeNearbyLocation");
  const consent = document.getElementById("nearbyLocationConsent");
  const message = document.getElementById("nearbyLocationMessage");
  button.disabled = true;
  try {
    const result = await requestJson("/api/donor/location-consent", {
      method: "PATCH",
      body: JSON.stringify({ enabled: false })
    });
    consent.checked = false;
    message.textContent = result.message;
  } catch (error) {
    console.error("Donor nearby location could not be removed:", error);
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function getPatientRequestStatusLabel(status) {
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (normalizedStatus === "confirmed") return "Request Confirmed by Administrator";
  if (normalizedStatus === "not confirmed") return "Request Not Confirmed by Administrator";
  if (normalizedStatus === "donor selected") return "Donor Selected";
  if (["pending", "pending verification", "under review", "open"].includes(normalizedStatus)) {
    return "Pending Administrator Confirmation";
  }
  if (normalizedStatus === "fulfilled") return "Fulfilled — Patient Confirmed Blood Received";
  if (normalizedStatus === "cancelled" || normalizedStatus === "canceled") return "Cancelled";
  return status || "Status unavailable";
}

async function loadDonorAvailability() {
  const message = document.getElementById("availabilityMessage");
  try {
    const data = await requestJson("/api/availability/status");
    verifiedDonationDate = data.verified_last_donation_date || null;
    pendingDonationReport = data.pending_donation_report || null;
    const status = document.getElementById("availabilityStatus");
    const isAvailable = data.status === "Available";
    const displayedStatus = isAvailable ? "Available" : "Not Available";
    status.textContent = displayedStatus;
    status.className = `status-label ${isAvailable ? "available" : "not-available"}`;
    const eligibilityStatus = document.getElementById("donorEligibilityStatus");
    const eligibilityLabels = {
      locked_waiting_period: "LOCKED — WAITING PERIOD",
      review_required: "REVIEW REQUIRED",
      eligible: "ELIGIBLE"
    };
    eligibilityStatus.textContent =
      eligibilityLabels[data.eligibility_status] || "REVIEW REQUIRED";
    eligibilityStatus.className = `status-label ${
      data.eligibility_status === "eligible"
        ? "available"
        : data.eligibility_status === "locked_waiting_period"
          ? "not-available"
          : "needs-confirmation"
    }`;
    status.dataset.reason = data.unavailability_reason || "";
    document.getElementById("lastConfirmedAt").textContent =
      formatDashboardDate(data.last_confirmed_at);
    const toggle = document.getElementById("availabilityToggle");
    toggle.setAttribute("aria-pressed", String(isAvailable));
    document.getElementById("availabilityCurrentMessage").textContent =
      isAvailable ? "Currently Available" : "Currently Not Available";
    const savedReason = document.querySelector(
      `input[name="unavailabilityReason"][value="${data.unavailability_reason || ""}"]`
    );
    if (savedReason) savedReason.checked = true;
    document.getElementById("verifiedDonationDateMessage").hidden =
      !verifiedDonationDate || Boolean(pendingDonationReport);
    document.getElementById("verifiedDonationDateMessage").textContent =
      verifiedDonationDate ? `Last verified donation: ${formatEligibilityDate(verifiedDonationDate)}.` : "";
    document.getElementById("reportedDonationDateField").hidden =
      Boolean(verifiedDonationDate) || Boolean(pendingDonationReport);
    if (pendingDonationReport) {
      document.getElementById("unavailabilityMessage").textContent =
        `Your reported donation date (${formatEligibilityDate(pendingDonationReport.donation_date)}) is awaiting authorized verification.`;
    }
    document.getElementById("publicContactConsent").checked = data.public_contact_consent;
    document.getElementById("publicIdentityConsent").checked = data.public_identity_consent;
    document.getElementById("publicPhoneConsent").checked = data.public_phone_consent;
    document.getElementById("emergencyResponseConsent").checked = data.emergency_response_consent;
    message.textContent = !data.eligible_for_matching
      ? `Your saved status is ${displayedStatus}. Patient matching also requires a current professional medical review. Next interval date: ${data.next_eligible_date || "not calculated"}.`
      : data.availability_status === "available" && !isAvailable
        ? "Your Available confirmation has expired. Select Available to confirm again."
        : isAvailable
          ? `Your saved status is Available until ${formatDashboardDate(data.available_until)}.`
          : data.last_confirmed_at
            ? "Your saved status is Not Available."
            : "You have not confirmed availability yet.";
    const matchingBlockers = [];
    if (!isAvailable) {
      matchingBlockers.push("confirm Available with a current confirmation");
    }
    if (!data.eligible_for_matching) matchingBlockers.push("complete screening and receive current qualified-staff eligibility approval");
    if (!data.public_contact_consent) matchingBlockers.push("enable sharing of blood group and city/state in Live Donor Search");
    document.getElementById("donorMatchingReadiness").textContent = matchingBlockers.length
      ? `Patient search: not currently matchable. To appear, ${matchingBlockers.join("; ")}.`
      : "Patient search: your current confirmation, eligibility, and search-sharing settings pass the donor-side checks. Patients must still search for a compatible blood group and your registered city/state.";
  } catch (error) {
    console.error("Donor availability could not be loaded:", error);
    message.textContent = error.message;
  }
}

async function loadDonorDonationHistory() {
  const summary = document.getElementById("donationHistorySummary");
  const rows = document.getElementById("donationHistoryRows");
  try {
    const data = await requestJson("/api/donor/eligibility-portal");
    const eligibility = data.summary;
    document.getElementById("donorProfileBloodGroup").textContent =
      eligibility.blood_group || "Not recorded";
    document.getElementById("donorProfileLocation").textContent =
      [dashboardUser?.city, dashboardUser?.place, dashboardUser?.state]
        .filter(Boolean)
        .join(", ") || "Not recorded";
    const lastDonation = eligibility.last_donation_date
      ? formatEligibilityDate(eligibility.last_donation_date)
      : "No verified donation recorded";
    const nextEligible = formatEligibilityDate(eligibility.next_review_date);
    const remaining = eligibility.remaining_waiting_days;
    summary.textContent = `Last ${eligibility.has_pending_donation_report ? "reported" : "recorded"} donation: ${lastDonation} · Next eligible date: ${nextEligible} · Remaining 3-calendar-month waiting period: ${remaining === null ? "not applicable" : `${remaining} day(s)`}.${eligibility.has_pending_donation_report ? " Report awaiting authorized verification; live matching is blocked." : ""}`;
    const statusLabels = {
      eligible_for_review: "REVIEW REQUIRED",
      recovery_period_in_progress: "WAITING PERIOD",
      awaiting_eligibility_review: "REVIEW REQUIRED",
      eligibility_confirmed: "ELIGIBLE",
      temporarily_ineligible: "REVIEW REQUIRED",
      medical_review_required: "REVIEW REQUIRED"
    };
    document.getElementById("donationEligibilitySummary").textContent =
      `Status: ${statusLabels[eligibility.status] || "Medical Review Required"} · Recovery progress ${eligibility.recovery_progress_percent}% · Live matching: ${eligibility.can_appear_in_live_matching ? "available if you confirm availability" : "not currently available"} · Review request: ${data.review.request_status.replaceAll("_", " ")}.`;
    if (!data.donations.length) {
      rows.replaceChildren(makeTextElement("p", "No verified donation records yet.", "muted"));
      return;
    }
    rows.replaceChildren(...data.donations.map(donation => makeTextElement(
      "p",
      `${formatEligibilityDate(donation.donation_date)} · Next review date ${formatEligibilityDate(donation.next_review_date)} · ${donation.verification_status}`,
      "request"
    )));
  } catch (error) {
    summary.textContent = error.message;
  }
}

async function loadDonorRewards() {
  const summary = document.getElementById("rewardPointsSummary");
  const badge = document.getElementById("donorBadgeSummary");
  try {
    const data = await requestJson("/api/donor/rewards");
    document.getElementById("rewardTotalPoints").textContent = String(data.total_points);
    document.getElementById("rewardDonationCount").textContent = String(data.verified_donation_count);
    document.getElementById("rewardCurrentLevel").textContent = data.badge;
    summary.textContent = "Reward points and certificates are issued only after an authorized administrator verifies a donation.";
    badge.textContent = `Earned badge level: ${data.badge}`;
    const progressText = document.getElementById("donorAchievementProgress");
    const progressBar = document.getElementById("donorAchievementProgressBar");
    if (data.next_achievement) {
      progressText.textContent =
        `${data.verified_donation_count} of ${data.next_achievement.minimumDonations} verified donations — ` +
        `${data.next_achievement.donationsRemaining} more to unlock ${data.next_achievement.name}.`;
      progressBar.max = data.next_achievement.minimumDonations;
      progressBar.value = data.verified_donation_count;
    } else {
      progressText.textContent = "All donor achievement badges have been unlocked.";
      progressBar.max = 1;
      progressBar.value = 1;
    }
    document.getElementById("donorAchievementRows").replaceChildren(
      ...data.achievements.map(achievement => {
        const card = document.createElement("article");
        card.className = `achievement ${achievement.unlocked ? "unlocked" : "locked"}`;
        const mark = makeTextElement("span", achievement.unlocked ? "✓" : "—", "achievement-mark");
        mark.setAttribute("aria-hidden", "true");
        card.append(
          mark,
          makeTextElement(
            "div",
            `${achievement.name} · ${achievement.unlocked ? "Earned" : "Locked"}`,
            "achievement-title"
          )
        );
        card.lastElementChild.append(
          makeTextElement("p", `${achievement.minimumDonations} verified donation(s) required.`)
        );
        return card;
      })
    );
    const donationHistory = document.getElementById("donorDonationHistory");
    donationHistory.replaceChildren(...(data.donation_history.length
      ? data.donation_history.map(donation => {
        const row = document.createElement("article");
        row.className = "reward-history-row";
        row.append(
          makeTextElement("strong", `Verified donation · ${formatEligibilityDate(donation.donation_date)}`),
          makeTextElement("p", `+${donation.points_awarded} points awarded`)
        );
        if (donation.certificate_id) {
          const download = document.createElement("a");
          download.className = "button-secondary";
          download.href = `/api/donor/certificates/${encodeURIComponent(donation.certificate_id)}/download`;
          download.textContent = "Download certificate";
          row.append(download);
        }
        return row;
      })
      : [makeTextElement("p", "Verified donations will appear here after administrator review.", "muted")]));
    const rewardHistory = document.getElementById("donorRewardHistory");
    rewardHistory.replaceChildren(...(data.reward_history.length
      ? data.reward_history.map(reward => makeTextElement(
        "p",
        `+${reward.points} points · ${reward.description}${reward.donation_date ? ` · Donation date ${formatEligibilityDate(reward.donation_date)}` : ""}`,
        "request"
      ))
      : [makeTextElement("p", "Points are added only after an authorized donation verification.", "muted")]));
    const certificates = document.getElementById("donorCertificates");
    certificates.replaceChildren(...(data.certificates.length
      ? data.certificates.map(certificate => {
        const row = document.createElement("article");
        row.className = "request";
        row.append(
          makeTextElement("strong", `Certificate ${certificate.certificate_id}`),
          makeTextElement(
            "p",
            `${certificate.donor_name} · Donation date ${formatEligibilityDate(certificate.donation_date)} · Blood group ${certificate.blood_group || "Not recorded"} · Verification status: Verified · Issued by ${certificate.issuer}`
          )
        );
        const download = document.createElement("a");
        download.className = "button-secondary";
        download.href = `/api/donor/certificates/${encodeURIComponent(certificate.certificate_id)}/download`;
        download.textContent = "Download PDF";
        row.append(download);
        return row;
      })
      : [makeTextElement("p", "No certificates have been issued yet.", "muted")]));
  } catch (error) {
    summary.textContent = error.message;
    badge.textContent = "";
    document.getElementById("rewardTotalPoints").textContent = "—";
    document.getElementById("rewardDonationCount").textContent = "—";
    document.getElementById("rewardCurrentLevel").textContent = "—";
    document.getElementById("donorAchievementProgress").textContent = "";
    document.getElementById("donorAchievementProgressBar").value = 0;
    document.getElementById("donorAchievementRows").replaceChildren();
    document.getElementById("donorDonationHistory").replaceChildren();
    document.getElementById("donorRewardHistory").replaceChildren();
    document.getElementById("donorCertificates").replaceChildren();
  }
}

async function saveDonorAvailability(status, options = {}) {
  const buttons = [
    document.getElementById("availabilityToggle"),
    document.getElementById("notAvailableButton"),
    document.getElementById("confirmNotAvailable")
  ];
  const message = document.getElementById("availabilityMessage");
  buttons.forEach(button => { if (button) button.disabled = true; });
  message.textContent = "Saving your availability…";
  const mode = options.mode || (status === "not_available" ? "unavailable" : "general");
  try {
    const result = await requestJson("/api/availability/status", {
      method: "POST",
      body: JSON.stringify({
        status,
        public_contact_consent: document.getElementById("publicContactConsent").checked,
        public_identity_consent: document.getElementById("publicIdentityConsent").checked,
        public_phone_consent: document.getElementById("publicPhoneConsent").checked,
        emergency_response_consent: document.getElementById("emergencyResponseConsent").checked,
        mode,
        ...(options.unavailabilityReason ? {
          unavailability_reason: options.unavailabilityReason,
          reported_donation_date: options.reportedDonationDate || null
        } : {})
      })
    });
    try {
      await loadDonorAvailability();
      await loadDonorEmergencyRequests();
      if (window.LifeDropNotifications) {
        await window.LifeDropNotifications.refresh();
      }
      document.dispatchEvent(new Event("lifedrop:notifications-updated"));
      try {
        localStorage.setItem("lifedrop-availability-updated", String(Date.now()));
        localStorage.setItem("lifedrop-notifications-updated", String(Date.now()));
      } catch (error) {
        console.warn("Could not signal the open admin dashboard to refresh:", error);
      }
    } catch (error) {
      console.error("Availability was saved, but the dashboard could not refresh:", error);
      message.textContent =
        "Your donor availability has been updated, but the dashboard could not refresh. Reload the page to see the saved status.";
      return true;
    }
    message.textContent = options.unavailabilityReason
      ? "Your donor availability has been updated." +
        (result.donation_report_status === "pending"
          ? ` Your reported donation date (${result.reported_donation_date}) is awaiting authorized verification; availability cannot be restored until it is reviewed.`
          : "")
      : result.status === "Available"
        ? `Saved: your status is Available${result.available_until ? ` until ${formatDashboardDate(result.available_until)}` : ""}. Matching still requires eligibility and consent.`
        : "Saved: your status is Not Available. You will not appear in available donor search.";
    return true;
  } catch (error) {
    console.error("Donor availability could not be saved:", error);
    const errorTarget = options.unavailabilityReason
      ? document.getElementById("unavailabilityMessage")
      : message;
    errorTarget.textContent = error.message;
    return false;
  } finally {
    buttons.forEach(button => { if (button) button.disabled = false; });
  }
}

async function loadDonorHealthScreening() {
  const status = document.getElementById("healthScreeningStatus");
  const message = document.getElementById("healthScreeningMessage");
  try {
    const { screening } = await requestJson("/api/donor/health-screening");
    if (!screening) {
      status.textContent = "Pending Review · No screening submitted";
      return;
    }
    const reviewLabel = screening.review_status === "Cleared"
      ? "Cleared by authorized blood-bank staff (not final donation eligibility)"
      : screening.review_status;
    status.textContent = `${reviewLabel} · Submitted ${formatDashboardDate(screening.submitted_at)}${
      screening.reviewed_at ? ` · Reviewed ${formatDashboardDate(screening.reviewed_at)}` : ""
    }`;
    const form = document.getElementById("healthScreeningForm");
    for (const [key, id] of [
      ["feeling_well", "feelingWell"],
      ["recent_illness", "recentIllness"],
      ["taking_medication", "takingMedication"],
      ["receiving_treatment", "receivingTreatment"],
      ["diabetes_declaration", "diabetesDeclaration"],
      ["allergies_declaration", "allergiesDeclaration"],
      ["previously_deferred", "previouslyDeferred"]
    ]) {
      form.querySelector(`#${id}`).value = screening.responses?.[key] || "";
    }
    form.elements.screeningLastDonationDate.value = screening.responses?.last_donation_date || "";
    form.elements.medicationName.value = screening.responses?.medication_name || "";
    form.elements.weightKg.value = screening.responses?.weight_kg ?? "";
    form.elements.systolic.value = screening.responses?.blood_pressure_systolic_mmhg ?? "";
    form.elements.diastolic.value = screening.responses?.blood_pressure_diastolic_mmhg ?? "";
    form.elements.haemoglobin.value = screening.responses?.haemoglobin_g_dl ?? "";
    form.elements.allergiesDetails.value = screening.responses?.allergies_details || "";
    form.elements.healthConditions.value = screening.responses?.health_conditions || "";
    form.elements.temporaryIllness.value = screening.responses?.temporary_illness || "";
    form.elements.healthDataConsent.checked = Boolean(screening.health_data_consent_at);
    form.elements.healthDeclaration.checked = Boolean(screening.responses?.health_declaration);
    if (screening.review_notes) message.textContent = `Reviewer note: ${screening.review_notes}`;
  } catch (error) {
    console.error("Donor health screening could not be loaded:", error);
    status.textContent = "Health screening unavailable";
    message.textContent = error.message;
  }
}

async function submitDonorHealthScreening(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("submitHealthScreening");
  const message = document.getElementById("healthScreeningMessage");
  if (!form.reportValidity()) return;
  button.disabled = true;
  message.textContent = "Submitting your screening for authorized review…";
  try {
    const result = await requestJson("/api/donor/health-screening", {
      method: "POST",
      body: JSON.stringify({
        responses: {
          feeling_well: form.elements.feelingWell.value,
          recent_illness: form.elements.recentIllness.value,
          taking_medication: form.elements.takingMedication.value,
          medication_name: form.elements.medicationName.value.trim(),
          receiving_treatment: form.elements.receivingTreatment.value,
          haemoglobin_g_dl: form.elements.haemoglobin.value,
          diabetes_declaration: form.elements.diabetesDeclaration.value,
          allergies_declaration: form.elements.allergiesDeclaration.value,
          allergies_details: form.elements.allergiesDetails.value.trim(),
          weight_kg: form.elements.weightKg.value,
          blood_pressure_systolic: form.elements.systolic.value,
          blood_pressure_diastolic: form.elements.diastolic.value,
          health_conditions: form.elements.healthConditions.value.trim(),
          temporary_illness: form.elements.temporaryIllness.value.trim(),
          additional_info: "",
          previously_deferred: form.elements.previouslyDeferred.value,
          last_donation_date: form.elements.screeningLastDonationDate.value,
          health_declaration: form.elements.healthDeclaration.checked,
          health_data_consent: form.elements.healthDataConsent.checked
        }
      })
    });
    document.getElementById("healthScreeningStatus").textContent =
      `${result.screening.review_status} · Submitted ${formatDashboardDate(result.screening.submitted_at)}`;
    message.textContent = result.message;
  } catch (error) {
    console.error("Donor health screening could not be submitted:", error);
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function loadDonorEmergencyRequests() {
  const container = document.getElementById("emergencyRequests");
  const message = document.getElementById("emergencyRequestsMessage");
  try {
    const { requests, unread_count: unreadCount } = await requestJson("/api/donor/notifications");
    document.getElementById("unreadNotificationCount").textContent = `${unreadCount} unread`;
    document.getElementById("unreadNotificationCount").hidden = unreadCount === 0;
    if (!requests.length) {
      container.replaceChildren(makeTextElement("p", "No matching emergency requests.", "muted"));
      message.textContent = "";
      return;
    }
    const cards = requests.map(request => {
      const card = document.createElement("article");
      card.className = "request";
      const summary = makeTextElement(
        "p",
        `Request ${request.request_id} · ${request.blood_group} · ${request.units} unit(s) · ${request.city}${request.district ? `, ${request.district}` : ""}.`
      );
      const notificationStatus = makeTextElement(
        "p",
        `Notification: ${request.response_status}.${request.read_at ? "" : " New notification."}`,
        request.read_at ? "muted" : "notification-unread"
      );
      card.append(makeTextElement("strong", "LifeDrop: Emergency Blood Request"), summary, notificationStatus);
      const viewButton = makeTextElement("button", "View Request");
      viewButton.type = "button";
      viewButton.className = "button-secondary";
      const details = document.createElement("div");
      details.className = "request-details";
      details.hidden = true;
      details.append(
        makeTextElement("p", `Request ID: ${request.request_id}`),
        makeTextElement("p", `Blood group needed: ${request.blood_group} · ${request.units} unit(s)`),
        makeTextElement("p", `Hospital: ${request.hospital_name || "Not provided"}`),
        makeTextElement("p", `Approximate location: ${request.city}${request.district ? `, ${request.district}` : ""}`),
        makeTextElement("p", `Urgency: ${request.urgency} · Requested: ${formatDashboardDate(request.requested_at)}`),
        makeTextElement("p", `Needed by: ${formatDashboardDate(request.needed_at)} · Response deadline: ${formatDashboardDate(request.response_deadline)}`),
        makeTextElement("p", `Your current availability: ${request.donor_availability_status}.`),
        makeTextElement("p", `Your response: ${request.response_status}. A response does not guarantee attendance or donation.`)
      );
      if (request.patient_selected) {
        details.append(makeTextElement(
          "p",
          "The patient selected you for coordination. Please coordinate directly with the patient and their hospital or blood bank; this is not medical approval."
        ));
      }
      if (request.response_status === "Pending") {
        const contactConsent = document.createElement("label");
        contactConsent.className = "consent";
        const contactCheckbox = document.createElement("input");
        contactCheckbox.type = "checkbox";
        contactCheckbox.className = "share-contact";
        const contactText = document.createElement("span");
        contactText.textContent = "If I accept this request, I consent to sharing my name and phone number with this patient so we can coordinate.";
        contactConsent.append(contactCheckbox, contactText);
        details.append(contactConsent);
        const actions = document.createElement("div");
        actions.className = "request-actions";
        const canHelp = makeTextElement("button", "Confirm I Can Help");
        const busy = makeTextElement("button", "Busy / Cannot Donate Now");
        const decline = makeTextElement("button", "Decline Request");
        canHelp.type = "button";
        busy.type = "button";
        decline.type = "button";
        canHelp.disabled = request.can_offer_help !== 1;
        if (canHelp.disabled) {
          details.append(makeTextElement("p", "You can confirm only when emergency-request consent, current medical eligibility, cooldown, and availability rules allow it."));
        } else {
          details.append(makeTextElement("p", "Confirming applies only to this request. It does not change your normal availability or medical clearance.", "muted"));
        }
        canHelp.addEventListener("click", () => respondToEmergencyRequest(
          request.request_id, "can_help", contactCheckbox.checked, actions
        ));
        busy.addEventListener("click", () => respondToEmergencyRequest(
          request.request_id, "busy", false, actions
        ));
        decline.addEventListener("click", () => respondToEmergencyRequest(
          request.request_id, "declined", false, actions
        ));
        actions.append(canHelp, busy, decline);
        details.append(actions);
      }
      viewButton.addEventListener("click", async () => {
        details.hidden = !details.hidden;
        viewButton.textContent = details.hidden ? "View Request" : "Hide Request";
        if (!details.hidden && !request.read_at) {
          try {
            await requestJson(`/api/donor/notifications/${encodeURIComponent(request.request_id)}/read`, {
              method: "POST"
            });
            request.read_at = new Date().toISOString();
            notificationStatus.textContent = `Notification: ${request.response_status}.`;
            notificationStatus.className = "muted";
            const unreadBadge = document.getElementById("unreadNotificationCount");
            const currentUnread = Number.parseInt(unreadBadge.textContent, 10) || 0;
            unreadBadge.textContent = `${Math.max(0, currentUnread - 1)} unread`;
            unreadBadge.hidden = currentUnread <= 1;
          } catch (error) {
            console.error("Notification could not be marked as read:", error);
            message.textContent = error.message;
          }
        }
      });
      card.append(viewButton, details);
      return card;
    });
    container.replaceChildren(...cards);
    message.textContent = "";
  } catch (error) {
    console.error("Matched emergency requests could not be loaded:", error);
    message.textContent = error.message;
  }
}

async function loadDonorCoordinationConfirmations() {
  const container = document.getElementById("directDonorConfirmations");
  const message = document.getElementById("directDonorConfirmationsMessage");
  if (!container || !message) return;
  try {
    const { confirmations } = await requestJson(
      "/api/donor/coordination-confirmations",
      { cache: "no-store" }
    );
    if (!confirmations.length) {
      container.replaceChildren(makeTextElement(
        "p",
        "No pending patient confirmation requests.",
        "muted"
      ));
      message.textContent = "";
      return;
    }
    container.replaceChildren(...confirmations.map(confirmation => {
      const card = document.createElement("article");
      card.className = "request";
      card.append(
        makeTextElement("strong", `${confirmation.blood_group} request · ${confirmation.city}${confirmation.state ? `, ${confirmation.state}` : ""}`),
        makeTextElement("p", `Patient's area: ${confirmation.area || "Not provided"}. Requested ${formatDashboardDate(confirmation.requested_at)}.`, "muted")
      );
      if (!confirmation.can_accept) {
        card.append(makeTextElement(
          "p",
          "You are not currently eligible or available for this match. Do not accept unless your status is current and the portal enables confirmation.",
          "safety"
        ));
      }
      const actions = document.createElement("div");
      actions.className = "request-actions";
      const acceptButton = makeTextElement("button", "Confirm Patient Request");
      const declineButton = makeTextElement("button", "Decline");
      acceptButton.type = "button";
      declineButton.type = "button";
      acceptButton.disabled = !confirmation.can_accept;
      acceptButton.addEventListener("click", () =>
        respondToDonorCoordinationConfirmation(confirmation.confirmation_id, "accepted", actions)
      );
      declineButton.addEventListener("click", () =>
        respondToDonorCoordinationConfirmation(confirmation.confirmation_id, "declined", actions)
      );
      actions.append(acceptButton, declineButton);
      card.append(actions);
      return card;
    }));
    message.textContent = "";
  } catch (error) {
    console.error("Patient confirmation requests could not be loaded:", error);
    message.textContent = error.message;
  }
}

async function respondToDonorCoordinationConfirmation(confirmationId, response, actions) {
  const message = document.getElementById("directDonorConfirmationsMessage");
  const actionLabel = response === "accepted" ? "accept this patient request" : "decline this patient request";
  if (!window.confirm(
    `Do you want to ${actionLabel}? Your name and phone will be shared only according to your sharing consent. This does not guarantee a donation.`
  )) return;
  actions.querySelectorAll("button").forEach(button => { button.disabled = true; });
  message.textContent = "Saving your response…";
  try {
    const result = await requestJson(
      `/api/donor/coordination-confirmations/${encodeURIComponent(confirmationId)}/respond`,
      {
        method: "POST",
        body: JSON.stringify({ response })
      }
    );
    message.textContent = result.message;
    await loadDonorCoordinationConfirmations();
  } catch (error) {
    console.error("Patient confirmation response could not be saved:", error);
    message.textContent = error.message;
    await loadDonorCoordinationConfirmations();
  }
}

async function respondToEmergencyRequest(requestId, response, shareContact, actions) {
  const message = document.getElementById("emergencyRequestsMessage");
  const actionLabel = response === "can_help" ? "accept this request"
    : response === "busy" ? "busy for this request"
      : "decline this request";
  const contactNotice = response === "can_help" && shareContact
    ? " Your name and phone number will be shared with the patient."
    : " Your contact details will remain private.";
  if (!window.confirm(`Confirm you are ${actionLabel} for this request?${contactNotice} This does not guarantee attendance or donation.`)) {
    return;
  }
  actions.querySelectorAll("button").forEach(button => { button.disabled = true; });
  message.textContent = "Saving your response…";
  try {
    const result = await requestJson(
      `/api/donor/emergency-requests/${encodeURIComponent(requestId)}/response`,
      { method: "POST", body: JSON.stringify({ response, share_contact: shareContact }) }
    );
    message.textContent = result.message;
    await loadDonorEmergencyRequests();
  } catch (error) {
    console.error("Emergency request response could not be saved:", error);
    message.textContent = error.message;
    await loadDonorEmergencyRequests();
  }
}

async function loadPatientResponses() {
  const container = document.getElementById("patientResponses");
  const message = document.getElementById("patientResponsesMessage");
  try {
    const { requests } = await requestJson("/api/my-emergency-responses");
    if (!requests.length) {
      container.replaceChildren(makeTextElement("p", "No matching donor responses yet.", "muted"));
      message.textContent = "";
      return;
    }
    const cards = requests.map(request => {
      const card = document.createElement("article");
      card.className = "response";
      card.append(
        makeTextElement("strong", `Request ${request.request_id} · ${request.blood_group} · ${request.units} unit(s) · ${request.city}${request.district ? `, ${request.district}` : ""}`),
        makeTextElement(
          "p",
          `Request status: ${getPatientRequestStatusLabel(request.request_status)} · Donor status: ${request.status}. Needed by ${formatDashboardDate(request.needed_at)}.`
        ),
        makeTextElement("p", `Responses: ${request.counts.can_help} accepted, ${request.counts.busy} busy, ${request.counts.cannot_help} declined, ${request.counts.pending} pending, ${request.counts.no_response} no response.`)
      );
      if (request.selected_donor_confirmed_at) {
        card.append(makeTextElement(
          "p",
          `Selected for coordination: ${formatDashboardDate(request.selected_donor_confirmed_at)}. This is not medical approval.`
        ));
      }
      request.donor_responses.forEach(donorResponse => {
        const responseLine = document.createElement("div");
        responseLine.append(makeTextElement("p", donorResponse.status));
        if (donorResponse.availability_status) {
          responseLine.append(makeTextElement(
            "p",
            `Donor availability: ${donorResponse.availability_status}. Last confirmed: ${
              formatDashboardDate(donorResponse.last_confirmed_at)
            }.`
          ));
        }
        if (donorResponse.donor_name && donorResponse.donor_phone) {
          responseLine.append(makeTextElement(
            "p",
            `This donor consented to contact sharing: ${donorResponse.donor_name} · ${donorResponse.donor_phone}`
          ));
        }
        if (donorResponse.patient_selected) {
          responseLine.append(makeTextElement("p", "Donor Selected — Coordination Pending."));
        } else if (donorResponse.can_select && !request.has_selected_donor) {
          const selectButton = makeTextElement(
            "button",
            "Select Donor for Coordination"
          );
          selectButton.type = "button";
          selectButton.addEventListener("click", () =>
            confirmPatientDonor(
              request.request_id,
              { donor_user_id: donorResponse.donor_response_id },
              selectButton
            )
          );
          responseLine.append(selectButton);
        } else if (donorResponse.can_select && request.has_selected_donor) {
          responseLine.append(makeTextElement("p", "Another donor is already selected for coordination.", "muted"));
        } else if (donorResponse.status.startsWith("Accepted")) {
          responseLine.append(makeTextElement(
            "p",
            "This donor has not consented to share contact details, so they cannot be selected for coordination here.",
            "muted"
          ));
        }
        card.append(responseLine);
      });
      return card;
    });
    container.replaceChildren(...cards);
    message.textContent = "";
  } catch (error) {
    console.error("Emergency donor responses could not be loaded:", error);
    message.textContent = error.message;
  }
}

function getCurrentPatientRequestForDonor() {
  const bloodGroup = document.getElementById("searchBloodGroup").value;
  const city = document.getElementById("searchCity").value.trim().replace(/\s+/g, " ").toLowerCase();
  const state = document.getElementById("searchState").value.trim().replace(/\s+/g, " ").toLowerCase();
  const matchingRequests = patientBloodRequests.filter(request =>
    String(request.blood_group || "").toUpperCase() === bloodGroup &&
    (patientSearchCoordinates ||
      (String(request.city || "").trim().replace(/\s+/g, " ").toLowerCase() === city &&
       (!state || String(request.state || "").trim().replace(/\s+/g, " ").toLowerCase() === state))) &&
    !["fulfilled", "cancelled"].includes(
      String(request.request_status || "").toLowerCase()
    )
  );
  return matchingRequests.find(request => !request.selected_donor_user_id) ||
    matchingRequests[0] ||
    null;
}

function openPatientRequestForDonorAction(message) {
  if (!window.confirm("Submit an emergency request before proceeding with this donor?")) return false;
  document.getElementById("allowAvailableDonorSelection").value = "true";
  document.getElementById("requestBlood").value = document.getElementById("searchBloodGroup").value;
  document.getElementById("requestCity").value =
    document.getElementById("searchCity").value.trim();
  document.getElementById("requestDistrict").value =
    document.getElementById("searchArea").value.trim() ||
    document.getElementById("searchCity").value.trim();
  const requestCard = document.getElementById("patientRequestCard");
  requestCard.hidden = false;
  document.getElementById("patientRequestTitle").scrollIntoView({
    block: "start",
    behavior: "smooth"
  });
  document.getElementById("patientRequestMessage").textContent = message;
  return true;
}

async function confirmPatientDonor(requestId, donorSelection, button) {
  if (!donorSelection) return;
  if (!window.confirm(
    `Select this donor for emergency request ${requestId}? This does not confirm medical compatibility or eligibility. Coordinate with the hospital or blood bank.`
  )) return;
  button.disabled = true;
  const messages = [
    document.getElementById("patientResponsesMessage"),
    document.getElementById("patientRequestStatusMessage")
  ].filter(Boolean);
  messages.forEach(message => {
    message.textContent = "Saving your selection…";
  });
  try {
    const result = await requestJson(
      `/api/my-emergency-requests/${encodeURIComponent(requestId)}/confirm-donor`,
      {
        method: "POST",
        body: JSON.stringify({
          ...donorSelection,
          ...(donorSelection.donor_contact_token ? patientSearchCoordinates || {} : {})
        })
      }
    );
    button.textContent = "Donor Selected";
    button.disabled = true;
    messages.forEach(message => {
      message.textContent = result.message;
    });
    Promise.all([
      loadPatientResponses(),
      loadPatientRequestStatuses(),
      searchPatientLiveDonors()
    ]).catch(error => {
      console.error("Patient donor selection views could not be refreshed:", error);
    });
  } catch (error) {
    console.error("Patient donor selection could not be saved:", error);
    button.disabled = false;
    messages.forEach(message => {
      message.textContent = error.message;
    });
  }
}

async function confirmBloodReceived(requestId, button) {
  if (!window.confirm(
    "Confirm only if the requested blood has actually been received. This will mark the request Fulfilled."
  )) return;
  button.disabled = true;
  const message = document.getElementById("patientRequestStatusMessage");
  message.textContent = "Saving your blood-received confirmation…";
  try {
    const result = await requestJson(
      `/api/blood-requests/${encodeURIComponent(requestId)}/confirm-received`,
      {
        method: "POST",
        body: JSON.stringify({ received: true })
      }
    );
    await loadPatientRequestStatuses();
    await loadPatientResponses();
    message.textContent = result.message;
  } catch (error) {
    console.error("Blood receipt confirmation could not be saved:", error);
    message.textContent = error.message;
    button.disabled = false;
  }
}

async function searchPatientDonors(event, isRefresh = false) {
  if (event) event.preventDefault();
  if (isPatientDonorSearchRunning) return;
  const form = document.getElementById("patientDonorSearchForm");
  const button = document.getElementById("searchDonorsButton");
  const message = document.getElementById("donorSearchMessage");
  const results = document.getElementById("donorSearchResults");
  if (!isRefresh && !form.reportValidity()) return;
  isPatientDonorSearchRunning = true;
  button.disabled = true;
  if (!isRefresh) {
    results.replaceChildren();
    message.textContent = "Searching current donor confirmations…";
  }
  const params = new URLSearchParams({
    city: document.getElementById("searchCity").value.trim().replace(/\s+/g, " "),
    blood_group: document.getElementById("searchBloodGroup").value
  });
  const currentRequestForDonor = getCurrentPatientRequestForDonor();
  if (currentRequestForDonor && !currentRequestForDonor.selected_donor_user_id) {
    params.set("request_id", String(currentRequestForDonor.request_id));
  }
  const searchArea = document.getElementById("searchArea").value.trim().replace(/\s+/g, " ");
  if (searchArea) params.set("area", searchArea);
  const searchState = document.getElementById("searchState").value.trim().replace(/\s+/g, " ");
  const urgency = document.getElementById("searchUrgency").value;
  if (searchState) params.set("state", searchState);
  if (urgency) params.set("urgency", urgency);
  const requiredDate = document.getElementById("searchRequiredDate").value;
  if (requiredDate) params.set("required_date", requiredDate);
  try {
    const data = await requestJson(`/api/donors/search?${params}`);
    hasPatientDonorSearchRun = true;
    if (!data.donors.length) {
      message.textContent = `No donors passed the current matching checks · Checked ${formatDashboardDate(data.checked_at)}.`;
      document.getElementById("requestBlood").value = document.getElementById("searchBloodGroup").value;
      document.getElementById("requestCity").value = document.getElementById("searchCity").value.trim();
      const diagnostics = data.search_diagnostics;
      let reason = requiredDate
        ? "No donor matched the blood-group compatibility, registered city/state, current confirmation for that date, donor-sharing consent, and eligibility checks."
        : "No donor matched the blood-group compatibility, registered city/state, current general confirmation, donor-sharing consent, and eligibility checks.";
      if (diagnostics) {
        const reasons = [];
        if (diagnostics.location_and_blood_group_matches === 0) {
          reasons.push("No registered donors in this city/state have a compatible blood group.");
        } else {
          if (diagnostics.marked_available === 0) {
            reasons.push("Matching donors have not confirmed that they are currently available.");
          } else if (diagnostics.confirmed === 0) {
            reasons.push("Matching donors have no availability confirmation recorded.");
          }
          if (diagnostics.search_consent === 0) {
            reasons.push("No matching donor has opted into patient search.");
          }
          if (diagnostics.cooldown_clear === 0) {
            reasons.push("Matching donors remain within the donation waiting period.");
          }
          if (diagnostics.requested_schedule_matches === 0) {
            reasons.push(requiredDate
              ? "No matching donor has confirmed availability on the selected date."
              : "No matching donor has a current general availability window.");
          }
          if (diagnostics.medically_eligible === 0 &&
              diagnostics.confirmed_searchable_cooldown_matches > 0) {
            const count = diagnostics.confirmed_searchable_cooldown_matches;
            reasons.push(
              `${count} compatible donor${count === 1 ? " has" : "s have"} confirmed availability, opted into search, and passed the donation waiting period, but cannot appear until a qualified staff member clears the current health screening and eligibility review.`
            );
          } else if (diagnostics.medically_eligible === 0) {
            reasons.push("Matching donors still need current screening clearance and qualified-staff eligibility approval.");
          }
        }
        if (reasons.length) reason = reasons.join(" ");
      }
      const empty = makeTextElement(
        "p",
        `${reason} ${!requiredDate ? "Donors who selected specific dates are included when you search for one of those dates. " : ""}Confirm the entered details or check reported blood-bank stock and official e-RaktKosh.`
      );
      results.replaceChildren(empty);
      if (!isRefresh) await searchLocalBloodInventory();
      return;
    }
    message.textContent =
      `${data.donors.length} currently confirmed match(es) · Checked ${formatDashboardDate(data.checked_at)}. ${searchArea ? `Same-locality donors are prioritized; other matches in ${data.search_area} follow. ` : ""}${data.location_precision}`;
    const cards = data.donors.map(donor => {
      const card = document.createElement("article");
      card.className = "search-result";
      card.append(
        makeTextElement("strong", `Available donor · ${donor.blood_group}`),
        makeTextElement("p", `Registered city: ${donor.city}`),
        makeTextElement("p", `${donor.availability_status} · This is registered profile location, not live GPS.`),
        makeTextElement("p", "Request confirmation in Live Donor Availability below. Name and phone are shown only after the donor accepts and consents."),
        makeTextElement("p", `Last confirmed: ${formatDashboardDate(donor.last_confirmed_at)} · Available until ${formatDashboardDate(donor.available_until)}.`)
      );
      return card;
    });
    results.replaceChildren(...cards);
  } catch (error) {
    console.error("Patient donor search failed:", error);
    results.replaceChildren();
    message.textContent = error.message;
  } finally {
    isPatientDonorSearchRunning = false;
    button.disabled = false;
  }
}

async function loadPatientDonorConfirmations() {
  const container = document.getElementById("patientDonorConfirmations");
  const message = document.getElementById("patientDonorConfirmationsMessage");
  if (!container || !message) return;
  try {
    const { confirmations } = await requestJson(
      "/api/patient/donor-confirmations",
      { cache: "no-store" }
    );
    if (!confirmations.length) {
      container.replaceChildren(makeTextElement(
        "p",
        "You have not requested confirmation from any donors yet.",
        "muted"
      ));
      message.textContent = "";
      return;
    }
    container.replaceChildren(...confirmations.map(confirmation => {
      const card = document.createElement("article");
      card.className = "response";
      card.append(
        makeTextElement(
          "strong",
          `${confirmation.blood_group} · ${confirmation.city}${confirmation.state ? `, ${confirmation.state}` : ""}`
        ),
        makeTextElement("p", `Status: ${confirmation.status.replaceAll("_", " ")}.`),
        makeTextElement("p", `Requested: ${formatDashboardDate(confirmation.requested_at)}.`, "muted")
      );
      if (confirmation.status === "pending") {
        card.append(makeTextElement(
          "p",
          "Waiting for the donor to accept or decline. Contact details are not shown while the request is pending.",
          "muted"
        ));
      } else if (confirmation.status === "accepted" && !confirmation.eligibility_current) {
        card.append(makeTextElement(
          "p",
          "The donor accepted, but current eligibility approval is no longer confirmed. Do not proceed; contact authorized staff.",
          "safety"
        ));
      } else if (confirmation.status === "accepted") {
        card.append(
          makeTextElement(
            "p",
            `Donor: ${confirmation.donor_name || "Name not shared"}.`
          ),
          makeTextElement(
            "p",
            confirmation.donor_area
              ? `Area: ${confirmation.donor_area}.`
              : "Area not shared."
          ),
          makeTextElement(
            "p",
            confirmation.donor_phone
              ? `Phone: ${confirmation.donor_phone}.`
              : "Phone not shared; the donor has not enabled phone-sharing consent."
          ),
          makeTextElement(
            "p",
            "Coordinate with the donor and treating blood bank. Acceptance is not a guarantee of donation.",
            "muted"
          )
        );
      } else if (confirmation.status === "declined") {
        card.append(makeTextElement("p", "The donor declined this request. Refresh availability to check other donors.", "muted"));
      } else {
        card.append(makeTextElement("p", "The donor is no longer available for this request. Refresh availability.", "muted"));
      }
      return card;
    }));
    message.textContent = "";
  } catch (error) {
    console.error("Patient donor confirmations could not be loaded:", error);
    message.textContent = error.message;
  }
}

async function requestPatientDonorConfirmation(donor, button) {
  if (!donor.contact_token) {
    document.getElementById("liveDonorAvailabilityMessage").textContent =
      "Could not verify this donor search. Refresh availability and try again.";
    return;
  }
  if (!window.confirm(
    "Send this available donor a confirmation request? The donor must accept before their consented contact details are shown. This is not an emergency request."
  )) return;
  button.disabled = true;
  const message = document.getElementById("liveDonorAvailabilityMessage");
  message.textContent = "Sending donor confirmation request…";
  try {
    const result = await requestJson("/api/patient/donor-confirmations", {
      method: "POST",
      body: JSON.stringify({
        donor_contact_token: donor.contact_token,
        blood_group: document.getElementById("searchBloodGroup").value,
        city: document.getElementById("searchCity").value.trim(),
        state: document.getElementById("searchState").value.trim(),
        area: document.getElementById("searchArea").value.trim(),
        ...(patientSearchCoordinates || {})
      })
    });
    message.textContent = result.message;
    await Promise.all([
      loadPatientDonorConfirmations(),
      searchPatientLiveDonors()
    ]);
  } catch (error) {
    console.error("Patient donor confirmation request could not be sent:", error);
    message.textContent = error.message;
    button.disabled = false;
  }
}

async function searchPatientLiveDonors(event) {
  if (event) event.preventDefault();
  const form = document.getElementById("patientDonorSearchForm");
  const button = document.getElementById("refreshLiveDonorsButton");
  const message = document.getElementById("liveDonorAvailabilityMessage");
  const results = document.getElementById("liveDonorAvailabilityResults");
  const requestCard = document.getElementById("patientRequestCard");
  if (!form.reportValidity()) {
    patientLiveAvailabilitySearchId += 1;
    button.disabled = false;
    return;
  }

  const searchId = ++patientLiveAvailabilitySearchId;
  hasPatientLiveAvailabilitySearchRun = true;
  button.disabled = true;
  message.textContent = results.childElementCount
    ? "Refreshing live donor availability…"
    : "Loading live donor availability…";

  const params = new URLSearchParams({
    city: document.getElementById("searchCity").value.trim().replace(/\s+/g, " "),
    blood_group: document.getElementById("searchBloodGroup").value
  });
  const area = document.getElementById("searchArea").value.trim().replace(/\s+/g, " ");
  const state = document.getElementById("searchState").value.trim().replace(/\s+/g, " ");
  if (area) params.set("area", area);
  if (state) params.set("state", state);
  if (patientSearchCoordinates) {
    params.set("latitude", String(patientSearchCoordinates.latitude));
    params.set("longitude", String(patientSearchCoordinates.longitude));
  }

  try {
    const data = await requestJson(`/api/availability?${params}`, { cache: "no-store" });
    if (searchId !== patientLiveAvailabilitySearchId) return;
    if (!data.donors.length) {
      results.replaceChildren();
      const diagnostics = data.search_diagnostics;
      if (data.distance_available) {
        message.textContent =
          `No opted-in donors were found within ${data.radius_km} km. Use city/area matching or refresh later.`;
      } else if (diagnostics && diagnostics.location_and_blood_group_matches === 0) {
        message.textContent =
          "No registered donors with a compatible blood group were found in this city/state. Check the selected group and location.";
      } else if (diagnostics) {
        const blockers = [];
        if (diagnostics.marked_available === 0) {
          blockers.push("Matching donors have not confirmed Available.");
        }
        if (diagnostics.confirmed === 0) {
          blockers.push("Matching donors have no availability confirmation.");
        }
        if (diagnostics.search_consent === 0) {
          blockers.push("Matching donors have not opted in to patient search.");
        }
        if (diagnostics.cooldown_clear === 0) {
          blockers.push("Matching donors are still in their recovery waiting period.");
        }
        if (diagnostics.confirmed_after_cooldown === 0) {
          blockers.push("Donors who completed recovery need to confirm availability again.");
        }
        if (diagnostics.current_confirmation === 0) {
          blockers.push("Matching donors have no current confirmation for today.");
        }
        if (diagnostics.no_medical_restriction === 0) {
          blockers.push("Matching donors have a current medical restriction or a donation report awaiting review.");
        }
        if (diagnostics.medically_eligible === 0) {
          blockers.push("Matching donors have not received current medical eligibility approval from authorized staff.");
        }
        message.textContent = blockers.length
          ? blockers.join(" ")
          : "No donors passed all current availability and safety checks. Verify the city/state, blood group, donor consent, and current availability.";
      } else {
        message.textContent =
          "No available donors found for your selected blood group in this city/state. Same-area donors are prioritized; matches from the rest of the city remain eligible.";
      }
      document.getElementById("requestBlood").value = document.getElementById("searchBloodGroup").value;
      document.getElementById("requestCity").value = document.getElementById("searchCity").value.trim();
      document.getElementById("requestDistrict").value = document.getElementById("searchArea").value.trim() ||
        document.getElementById("searchCity").value.trim();
      document.getElementById("targetDonorUserId").value = "";
      document.getElementById("allowAvailableDonorSelection").value = "false";
      document.getElementById("contactTargetState").value = "";
      document.getElementById("contactTargetSummary").hidden = true;
      document.getElementById("confirmEmergencyRequest").checked = false;
      requestCard.hidden = false;
      return;
    }

    const cards = data.donors.map(donor => {
      const card = document.createElement("article");
      card.className = "live-donor-result";
      card.append(
        makeTextElement("h3", "Available donor"),
        makeTextElement("p", `Blood group: ${donor.blood_group}`),
        ...(typeof donor.distance_band === "string"
          ? [makeTextElement("p", `Approximate distance: ${donor.distance_band}`)]
          : Number.isFinite(donor.distance_km)
            ? [makeTextElement("p", `Approximate distance: ${donor.distance_km} km`)]
            : []),
        makeTextElement("p", `City: ${donor.city}`),
        makeTextElement(
          "p",
          "Name and phone are shown only after the donor accepts and has consented to share them.",
          "muted"
        ),
        makeTextElement(
          "p",
          `Availability status: ${donor.patient_availability_status || donor.availability_status}`
        ),
        ...(donor.medical_clearance_status === "Medical Clearance Pending"
          ? [makeTextElement(
            "p",
            "Final medical clearance is pending. Do not proceed with donation until authorized personnel complete screening and approve eligibility.",
            "safety"
          )]
          : [])
      );
      if (donor.medical_clearance_status === "Medical Clearance Pending") {
        if (donor.coordination_requested_after_clearance) {
          card.append(
            makeTextElement("p", "Coordination request saved · Awaiting Eligibility Review.", "status"),
            makeTextElement(
              "p",
              "The donor is not selected or contacted. Refresh availability after authorized staff approve eligibility.",
              "muted"
            )
          );
        } else {
          const followupButton = makeTextElement("button", "Request Coordination After Clearance");
          followupButton.type = "button";
          followupButton.addEventListener("click", async () => {
            const currentRequest = getCurrentPatientRequestForDonor();
            if (!currentRequest || currentRequest.selected_donor_user_id) {
              openPatientRequestForDonorAction(
                "Submit an emergency request first. Then request coordination after this donor's eligibility review."
              );
              return;
            }
            if (!window.confirm(
              "Save a request to coordinate with this donor after eligibility approval? They will not be selected or contacted now."
            )) return;
            followupButton.disabled = true;
            document.getElementById("patientRequestStatusMessage").textContent =
              "Saving your coordination request…";
            try {
              const donorSelection = donor.contact_token
                ? { donor_contact_token: donor.contact_token }
                : { donor_user_id: donor.donor_user_id };
              const result = await requestJson(
                `/api/my-emergency-requests/${encodeURIComponent(currentRequest.request_id)}/request-after-clearance`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    ...donorSelection,
                    ...(donorSelection.donor_contact_token ? patientSearchCoordinates || {} : {})
                  })
                }
              );
              donor.coordination_requested_after_clearance = true;
              followupButton.remove();
              card.append(
                makeTextElement("p", "Coordination request saved · Awaiting Eligibility Review.", "status"),
                makeTextElement(
                  "p",
                  result.message,
                  "muted"
                )
              );
              document.getElementById("patientRequestStatusMessage").textContent = result.message;
            } catch (error) {
              console.error("Coordination follow-up could not be saved:", error);
              followupButton.disabled = false;
              document.getElementById("patientRequestStatusMessage").textContent = error.message;
            }
          });
          card.append(
            makeTextElement(
              "p",
              "Only authorized staff can complete this review. Donor selection is unavailable until eligibility is approved.",
              "muted"
            ),
            followupButton
          );
        }
      } else if (donor.patient_confirmation_status === "pending") {
        card.append(makeTextElement(
          "p",
          "Confirmation request sent · Waiting for the donor to accept or decline.",
          "status"
        ));
      } else if (donor.patient_confirmation_status === "accepted") {
        card.append(makeTextElement(
          "p",
          "The donor accepted. Check Donor confirmation requests below for any details they have consented to share.",
          "status"
        ));
      } else {
        const confirmButton = makeTextElement("button", "Request Donor Confirmation");
        confirmButton.type = "button";
        confirmButton.addEventListener("click", () =>
          requestPatientDonorConfirmation(donor, confirmButton)
        );
        card.append(confirmButton);
      }
      return card;
    });
    requestCard.hidden = !data.donors.some(
      donor => donor.medical_clearance_status === "Medical Clearance Approved"
    );
    results.replaceChildren(...cards);
    message.textContent = data.distance_available
      ? `Showing ${cards.length} anonymous nearby match(es) within ${data.radius_km} km. Distances are broad bands; nearby results refresh every 10 minutes. Last refreshed ${formatDashboardDate(data.checked_at)}.`
      : `Showing ${cards.length} available city/area match(es). Last refreshed ${formatDashboardDate(data.checked_at)}.`;
  } catch (error) {
    if (searchId !== patientLiveAvailabilitySearchId) return;
    console.error("Live donor availability could not be loaded:", error);
    results.replaceChildren();
    message.textContent = `Live donor availability could not be loaded: ${error.message}`;
    requestCard.hidden = true;
  } finally {
    if (searchId === patientLiveAvailabilitySearchId) {
      button.disabled = false;
    }
  }
}

async function loadPatientRequestStatuses() {
  const container = document.getElementById("patientRequestStatuses");
  const message = document.getElementById("patientRequestStatusMessage");
  if (!container || !message) return;
  try {
    const { requests } = await requestJson("/api/my-blood-requests", { cache: "no-store" });
    patientBloodRequests = requests;
    if (!requests.length) {
      container.replaceChildren(makeTextElement("p", "No emergency requests submitted yet.", "muted"));
      message.textContent = "";
      return;
    }
    container.replaceChildren(...requests.map(request => {
      const article = document.createElement("article");
      article.className = "response";
      article.append(
        makeTextElement("strong", `Request ${request.request_id} · ${request.blood_group} · ${String(request.component || "whole_blood").replaceAll("_", " ")} · ${request.units} unit(s)`),
        makeTextElement(
          "p",
          `Overall request status: ${getPatientRequestStatusLabel(request.request_status)} · Coordinator status: ${request.coordination_status}.`
        ),
        makeTextElement("p", `Location: ${request.city}${request.district ? `, ${request.district}` : ""} · Needed by ${formatDashboardDate(request.needed_at)}.`, "muted")
      );
      if (request.selected_donor_user_id) {
        article.append(makeTextElement(
          "p",
          `Selected donor: ${request.selected_donor_name || "Donor (name not shared)"} · Donor Selected.`
        ));
        if (request.selected_donor_area) {
          article.append(makeTextElement("p", `Area: ${request.selected_donor_area}`));
        }
        if (request.selected_donor_phone) {
          article.append(makeTextElement("p", `Phone: ${request.selected_donor_phone}`));
        }
      }
      const donorResponses = request.donor_responses || [];
      const selectedDonorResponse = donorResponses.find(response => response.patient_selected);
      const hasSelectedDonor = Boolean(request.selected_donor_user_id || selectedDonorResponse);
      const hasDonorConfirmation = donorResponses.some(response => response.status === "Donor Confirmed");
      article.append(makeTextElement(
        "p",
        `Donor selection: ${
          hasSelectedDonor
            ? request.request_status === "Fulfilled"
              ? "Donor Selected — Blood Receipt Confirmed"
              : "Donor Selected — Coordination Pending"
            : hasDonorConfirmation
              ? "Donor confirmed — patient selection pending"
              : "No donor selected"
        }`
      ));
      article.append(makeTextElement("p", "Donor response status:"));
      if (donorResponses.length) {
        donorResponses.forEach(response => {
          const responseLine = document.createElement("div");
          responseLine.append(makeTextElement(
            "p",
            `${response.status}${response.donor_name ? ` · ${response.donor_name}` : ""}`,
            "muted"
          ));
          if (response.can_select && response.donor_response_id) {
            const confirmButton = makeTextElement("button", "Select Donor for Coordination");
            confirmButton.type = "button";
            confirmButton.addEventListener("click", () =>
              confirmPatientDonor(request.request_id, response.donor_response_id, confirmButton)
            );
            responseLine.append(confirmButton);
          } else if (response.patient_selected) {
            responseLine.append(makeTextElement(
              "p",
              "Donor Selected — Coordination Pending. This does not change the request status or confirm blood receipt.",
              "muted"
            ));
          } else if (response.status === "Donor Confirmed" && !response.donor_response_id) {
            responseLine.append(makeTextElement(
              "p",
              "This donor has not consented to share contact details, so they cannot be selected for coordination.",
              "muted"
            ));
          }
          article.append(responseLine);
        });
      } else {
        const requestClosed = ["fulfilled", "cancelled"].includes(
          String(request.request_status || "").toLowerCase()
        );
        article.append(makeTextElement(
          "p",
          request.selected_donor_user_id
            ? "Selected from Live Donor Availability; no donor response notification was required."
            : requestClosed ? "No Donor Response" : "Waiting for Donor Response",
          "muted"
        ));
      }
      if (!["Fulfilled", "Cancelled"].includes(request.request_status)) {
        const receivedButton = makeTextElement("button", "Confirm Blood Received");
        receivedButton.type = "button";
        receivedButton.addEventListener("click", () =>
          confirmBloodReceived(request.request_id, receivedButton)
        );
        article.append(
          makeTextElement(
            "p",
            "Only confirm after the requested blood has actually been received.",
            "muted"
          ),
          receivedButton
        );
      }
      request.events.slice(0, 3).forEach(event => {
        const label = event.event_type === "request_submitted"
          ? "Submitted to LifeDrop"
          : event.event_type === "request_escalated"
            ? "Escalated to LifeDrop coordinator queue"
            : event.event_type === "request_status_self_reported"
              ? `Patient self-reported status: ${event.new_status}`
              : event.event_type === "admin_request_confirmed"
                ? "Request Confirmed by administrator"
                : event.event_type === "admin_request_not_confirmed"
                  ? "Request marked Not Confirmed by administrator"
              : event.event_type === "patient_confirmed_blood_received"
                ? "Patient confirmed blood received"
          : event.event_type === "patient_selected_donor"
            ? "Donor selected for coordination"
            : `Authorized coordinator update: ${event.new_status}`;
        article.append(makeTextElement("p", `${label} · ${formatDashboardDate(event.created_at)}`, "muted"));
      });
      const escalated = request.events.some(event => event.event_type === "request_escalated");
      if (request.urgency === "Urgent" && request.coordination_status === "Pending" && !escalated) {
        const escalate = makeTextElement("button", "Escalate to coordinator queue");
        escalate.type = "button";
        escalate.addEventListener("click", async () => {
          escalate.disabled = true;
          try {
            const result = await requestJson(`/api/blood-requests/${request.request_id}/escalate`, { method: "POST" });
            message.textContent = result.message;
            await loadPatientRequestStatuses();
          } catch (error) {
            message.textContent = error.message;
            escalate.disabled = false;
          }
        });
        article.append(escalate);
      }
      return article;
    }));
    message.textContent = "Updates are read from the LifeDrop database; no SMS or email delivery is configured.";
  } catch (error) {
    message.textContent = error.message;
  }
}

async function searchLocalBloodInventory() {
  const button = document.getElementById("searchLocalInventory");
  const message = document.getElementById("localInventoryMessage");
  const results = document.getElementById("localInventoryResults");
  const bloodGroup = document.getElementById("searchBloodGroup").value || document.getElementById("requestBlood").value;
  const component = document.getElementById("requestComponent").value;
  const city = document.getElementById("requestCity").value.trim();
  const state = document.getElementById("searchState").value.trim();
  const district = document.getElementById("requestDistrict").value.trim();
  const requiredUnits = Number(document.getElementById("requestUnits").value || 1);
  if (!bloodGroup) {
    message.textContent = "Choose a blood group before checking stock.";
    return;
  }
  button.disabled = true;
  message.textContent = "Checking staff-reported inventory…";
  try {
    const params = new URLSearchParams({ blood_group: bloodGroup, component, city, state, district, required_units: String(requiredUnits) });
    const data = await requestJson(`/api/blood-stock?${params}`);
    if (!data.inventory.length) {
      results.replaceChildren();
      message.textContent = "No matching verified LifeDrop inventory records are available. Check the official e-RaktKosh link or contact a local blood bank directly.";
      return;
    }
    results.replaceChildren(...data.inventory.map(item => {
      const row = document.createElement("article");
      row.className = "search-result";
      row.append(
        makeTextElement("strong", `${item.bank_name} · ${item.blood_group} · ${item.component.replaceAll("_", " ")}`),
        makeTextElement("p", `${item.available_units === null ? "Units unconfirmed" : `${item.available_units} unit(s)`} · ${item.status}${item.meets_requested_units ? " · Meets requested quantity" : " · Does not meet requested quantity"}`),
        makeTextElement("p", `${item.address || ""}${item.city ? `, ${item.city}` : ""}${item.district ? `, ${item.district}` : ""}${item.state ? `, ${item.state}` : ""} · Stock date ${item.stock_date || "not available"} · Last updated ${formatDashboardDate(item.last_updated)}`, "muted"),
        makeTextElement("p", item.phone ? `Contact: ${item.phone}. Verify current availability before travelling.` : "Contact number not listed; verify current availability directly with the bank.", "muted")
      );
      if (item.phone) {
        const contact = makeTextElement("a", "Enquire about availability");
        contact.href = `tel:${item.phone.replace(/[^\d+]/g, "")}`;
        row.append(contact);
      }
      return row;
    }));
    message.textContent = `LifeDrop inventory checked ${formatDashboardDate(data.checked_at)}.`;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function submitPatientEmergencyRequest(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("sendEmergencyRequestButton");
  const message = document.getElementById("patientRequestMessage");
  if (patientRequestSubmissionInProgress) return;
  if (!form.elements.consent.checked) {
    message.textContent = "Consent to securely store this request is required before it can be submitted.";
    return;
  }
  if (form.elements.match_donors.checked && form.elements.urgency.value !== "Urgent") {
    message.textContent = "Donor notification consent is available only for requests marked Urgent.";
    return;
  }
  if (!form.reportValidity()) return;
  if (!document.getElementById("confirmEmergencyRequest").checked) {
    message.textContent = "Review the request details and confirm before submitting.";
    return;
  }
  const neededAt = new Date(form.elements.needed_at.value);
  if (!Number.isFinite(neededAt.getTime()) || neededAt.getTime() <= Date.now()) {
    message.textContent = "Choose a future date and time, or contact the hospital immediately for urgent needs.";
    return;
  }
  patientRequestSubmissionInProgress = true;
  button.disabled = true;
  message.textContent = "Saving the request and matching opted-in donors…";
  document.getElementById("requestMatchingBanks").replaceChildren();
  try {
    const result = await requestJson("/api/blood-requests", {
      method: "POST",
      body: JSON.stringify({
        patient: dashboardUser.full_name,
        blood: document.getElementById("requestBlood").value,
        target_donor_token: document.getElementById("targetDonorUserId").value || null,
        availability_search_area: document.getElementById("searchArea").value.trim(),
        component: form.elements.component.value,
        units: Number(form.elements.units.value),
        urgency: form.elements.urgency.value,
        hospital_name: form.elements.hospital_name.value.trim(),
        hospital_address: form.elements.hospital_address.value.trim(),
        city: form.elements.city.value.trim(),
        state: document.getElementById("contactTargetState").value ||
          document.getElementById("searchState").value.trim() || dashboardUser.state || "Karnataka",
        district: form.elements.district.value.trim(),
        contact_phone: form.elements.contact_phone.value.trim(),
        needed_at: neededAt.toISOString(),
        consent: form.elements.consent.checked,
        confirm_request: document.getElementById("confirmEmergencyRequest").checked,
        allow_available_donor_selection:
          document.getElementById("allowAvailableDonorSelection").value === "true",
        match_donors: form.elements.match_donors.checked
      })
    });
    const requestId = `LD-${result.request_id}`;
    message.textContent = result.matched_donor_count
      ? `Request ${requestId} saved successfully. Status: Pending Verification. ${result.matched_donor_count} matching donor notification(s) were saved in-app. No email, SMS, or push notification was sent.`
      : result.donor_notifications_requested
        ? `Request ${requestId} saved successfully. Status: Pending Verification. No eligible, available, opted-in donors matched this request.`
        : `Request ${requestId} saved successfully. Status: Pending Verification. Donor notifications were not requested.`;
    document.getElementById("targetDonorUserId").value = "";
    document.getElementById("allowAvailableDonorSelection").value = "false";
    document.getElementById("contactTargetState").value = "";
    document.getElementById("contactTargetSummary").hidden = true;
    document.getElementById("confirmEmergencyRequest").checked = false;
    const bankMatches = result.matching_blood_banks || [];
    if (bankMatches.length) {
      const container = document.getElementById("requestMatchingBanks");
      container.append(makeTextElement("h3", "Matching verified blood banks"));
      container.append(makeTextElement("p", "Reported stock met your requested quantity when the request was submitted. This does not reserve stock; confirm directly with the bank."));
      container.append(...bankMatches.map(bank => {
        const row = document.createElement("article");
        row.className = "search-result";
        row.append(
          makeTextElement("strong", bank.bank_name),
          makeTextElement("p", `${bank.available_units} ${form.elements.component.value.replaceAll("_", " ")} unit(s) · ${bank.city || ""}${bank.district ? `, ${bank.district}` : ""}${bank.state ? `, ${bank.state}` : ""}`),
          makeTextElement("p", `Stock date ${bank.stock_date || "not available"} · Last updated ${formatDashboardDate(bank.last_updated)}. Stock is reported, not reserved.`)
        );
        if (bank.phone) {
          const contact = makeTextElement("a", "Enquire about availability");
          contact.href = `tel:${bank.phone.replace(/[^\d+]/g, "")}`;
          row.append(contact);
        }
        return row;
      }));
    }
    if (result.bank_staff_notifications_created) {
      message.textContent += ` ${result.bank_staff_notifications_created} authorized bank staff notification(s) were saved in-app.`;
    }
    await loadPatientResponses();
    await loadPatientRequestStatuses();
  } catch (error) {
    console.error("Patient emergency request could not be saved:", error);
    message.textContent = error.message;
  } finally {
    patientRequestSubmissionInProgress = false;
    button.disabled = false;
  }
}

async function loadDashboard() {
  const welcome = document.getElementById("welcome");
  const logoutButton = document.getElementById("logout-button");
  try {
    const result = await requestJson("/api/me");
    const user = result.user;
    if (!user) {
      window.location.replace("/login");
      return;
    }
    const isPatientDashboard = window.location.pathname.includes("patient-dashboard");
    dashboardUser = user;
    if (window.LifeDropNotifications) window.LifeDropNotifications.start();
    const expectedRole = isPatientDashboard ? "patient" : "donor";
    if (user.role !== expectedRole) {
      const dashboardByRole = {
        donor: "/donar-dashboard.html",
        patient: "/patient-dashboard.html",
        blood_bank: "/blood-bank-portal.html"
      };
      window.location.replace(dashboardByRole[user.role] || "/login");
      return;
    }
    welcome.textContent = `Welcome, ${user.full_name}.`;
    logoutButton.hidden = false;

    if (user.role === "donor") {
      const bloodGroupSummary = document.getElementById("donorBloodGroupSummary");
      document.getElementById("donorBloodGroupValue").textContent = user.blood_group || "Not recorded";
      bloodGroupSummary.hidden = false;
      document.getElementById("profileLocationCard").hidden = false;
      const locationForm = document.getElementById("profileLocationForm");
      locationForm.elements.city.value = user.city || "";
      locationForm.elements.state.value = user.state || "";
      locationForm.elements.place.value = user.place || "";
      locationForm.addEventListener("submit", saveDonorProfileLocation);
      document.getElementById("saveNearbyLocation").addEventListener("click", saveDonorNearbyLocation);
      document.getElementById("removeNearbyLocation").addEventListener("click", removeDonorNearbyLocation);
      await loadDonorLocationSharing();
      await loadDonorAvailability();
      document.getElementById("donationHistoryCard").hidden = false;
      await loadDonorDonationHistory();
      document.getElementById("donorRewardsCard").hidden = false;
      await loadDonorRewards();
      document.getElementById("availabilityCard").hidden = false;
      if (window.location.hash === "#availabilityCard") {
        window.requestAnimationFrame(() => {
          document.getElementById("availabilityCard").scrollIntoView({ block: "start" });
        });
      }
      document.getElementById("healthScreeningCard").hidden = false;
      document.getElementById("healthScreeningForm").addEventListener("submit", submitDonorHealthScreening);
      await loadDonorHealthScreening();
      document.getElementById("directDonorConfirmationsCard").hidden = false;
      await loadDonorCoordinationConfirmations();
      document.getElementById("emergencyRequestsCard").hidden = false;
      await loadDonorEmergencyRequests();
      window.setInterval(loadDonorAvailability, 15000);
      window.setInterval(loadDonorCoordinationConfirmations, 30000);
      window.setInterval(loadDonorEmergencyRequests, 30000);
    } else {
      document.getElementById("searchCity").value = user.city || "Mysuru";
      document.getElementById("searchState").value = user.state || "Karnataka";
      const patientBloodGroup = String(user.blood_group || "").trim().toUpperCase();
      const bloodGroupSelect = document.getElementById("searchBloodGroup");
      if ([...bloodGroupSelect.options].some(option => option.value === patientBloodGroup)) {
        bloodGroupSelect.value = patientBloodGroup;
      }
      const requiredDateInput = document.getElementById("searchRequiredDate");
      requiredDateInput.min = new Date().toISOString().slice(0, 10);
      document.getElementById("requestCity").value = user.city || "Mysuru";
      document.getElementById("requestDistrict").value = user.city || "Mysuru";
      document.getElementById("requestContactPhone").value = user.phone || "";
      const defaultNeededAt = new Date(Date.now() + 60 * 60 * 1000);
      defaultNeededAt.setMinutes(defaultNeededAt.getMinutes() - defaultNeededAt.getTimezoneOffset());
      document.getElementById("requestNeededAt").value = defaultNeededAt.toISOString().slice(0, 16);
      document.getElementById("requestBlood").value = document.getElementById("searchBloodGroup").value;
      document.getElementById("searchBloodGroup").addEventListener("change", event => {
        document.getElementById("requestBlood").value = event.currentTarget.value;
      });
      document.getElementById("patientDonorSearchForm").addEventListener("submit", searchPatientDonors);
      document.getElementById("patientDonorSearchForm").addEventListener("submit", searchPatientLiveDonors);
      document.getElementById("refreshLiveDonorsButton").addEventListener("click", searchPatientLiveDonors);
      document.getElementById("useNearbyLocationButton").addEventListener("click", async event => {
        const button = event.currentTarget;
        const message = document.getElementById("liveDonorAvailabilityMessage");
        button.disabled = true;
        message.textContent = "Requesting permission to use your current location for this search…";
        try {
          patientSearchCoordinates = await getBrowserCoordinates();
          await searchPatientLiveDonors();
        } catch (error) {
          patientSearchCoordinates = null;
          message.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      });
      document.getElementById("useCityAreaButton").addEventListener("click", async () => {
        patientSearchCoordinates = null;
        document.getElementById("liveDonorAvailabilityMessage").textContent =
          "Using registered city and area matching.";
        await searchPatientLiveDonors();
      });
      ["searchCity", "searchArea", "searchState", "searchBloodGroup"].forEach(id => {
        document.getElementById(id).addEventListener("change", searchPatientLiveDonors);
      });
      if (bloodGroupSelect.value) {
        await searchPatientLiveDonors();
      }
      document.getElementById("patientEmergencyRequestForm").addEventListener("submit", submitPatientEmergencyRequest);
      document.getElementById("searchLocalInventory").addEventListener("click", searchLocalBloodInventory);
      document.getElementById("refreshDonorConfirmationsButton").addEventListener(
        "click",
        loadPatientDonorConfirmations
      );
      document.getElementById("patientRequestStatusCard").hidden = false;
      document.getElementById("patientResponsesCard").hidden = false;
      document.getElementById("refreshPatientRequestsButton").addEventListener("click", async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await loadPatientRequestStatuses();
          await loadPatientResponses();
        } finally {
          button.disabled = false;
        }
      });
      await Promise.all([
        loadPatientDonorConfirmations(),
        loadPatientResponses(),
        loadPatientRequestStatuses()
      ]);
      if (new URLSearchParams(window.location.search).get("open") === "request") {
        document.getElementById("welcome").textContent =
          `Welcome, ${user.full_name}. Check matching donor availability first; the emergency request form appears only when no matching available donor is found.`;
        window.requestAnimationFrame(() => {
          document.getElementById("donorSearchTitle").scrollIntoView({ block: "start", behavior: "smooth" });
          document.getElementById("searchBloodGroup").focus({ preventScroll: true });
        });
      }
      window.setInterval(loadPatientResponses, 30000);
      window.setInterval(loadPatientRequestStatuses, 30000);
      window.setInterval(loadPatientDonorConfirmations, 30000);
      window.setInterval(() => {
        if (hasPatientDonorSearchRun && !document.hidden) {
          searchPatientDonors(null, true);
        }
      }, 15000);
      window.setInterval(() => {
        if (hasPatientLiveAvailabilitySearchRun && !patientSearchCoordinates && !document.hidden) {
          searchPatientLiveDonors();
        }
      }, 15000);
      window.setInterval(() => {
        if (hasPatientLiveAvailabilitySearchRun && patientSearchCoordinates && !document.hidden) {
          searchPatientLiveDonors();
        }
      }, 10 * 60 * 1000);
    }
  } catch (error) {
    console.error("Dashboard login verification failed:", error);
    welcome.textContent = error.status === 401
      ? "Please log in to view your dashboard."
      : `Could not verify your login: ${error.message}`;
  }
}

async function saveDonorProfileLocation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("saveProfileLocation");
  const message = document.getElementById("profileLocationMessage");
  if (!form.reportValidity()) return;
  button.disabled = true;
  message.textContent = "Saving your registered location…";
  try {
    const result = await requestJson("/api/donor/profile-location", {
      method: "PATCH",
      body: JSON.stringify({
        city: form.elements.city.value.trim(),
        state: form.elements.state.value.trim(),
        place: form.elements.place.value.trim()
      })
    });
    dashboardUser = { ...dashboardUser, ...result.location };
    message.textContent = "Your registered location was saved. Patient search will use this city and area when you opt in.";
    try {
      localStorage.setItem("lifedrop-availability-updated", String(Date.now()));
    } catch (error) {
      console.warn("Could not signal the open admin dashboard to refresh:", error);
    }
  } catch (error) {
    console.error("Donor profile location could not be saved:", error);
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

document.getElementById("logout-button").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
    if (response.ok) {
      window.location.replace("/login");
    } else {
      alert("Logout failed. Please try again.");
    }
  } catch (error) {
    console.error("Logout failed:", error);
    alert("Could not connect to the server.");
  }
});

document.getElementById("availabilityToggle")?.addEventListener("click", () => {
  saveDonorAvailability("available");
});

function openUnavailabilityDialog() {
  document.getElementById("unavailabilityMessage").textContent = "";
  document.getElementById("unavailabilityForm").reset();
  const dialog = document.getElementById("unavailabilityDialog");
  const reason = document.querySelector(
    `input[name="unavailabilityReason"][value="${document.getElementById("availabilityStatus").dataset.reason || ""}"]`
  );
  if (reason) reason.checked = true;
  document.getElementById("reportedDonationDateField").hidden =
    Boolean(verifiedDonationDate) || Boolean(pendingDonationReport);
  document.getElementById("verifiedDonationDateMessage").hidden =
    !verifiedDonationDate || Boolean(pendingDonationReport);
  if (pendingDonationReport) {
    document.getElementById("unavailabilityMessage").textContent =
      `Your reported donation date (${pendingDonationReport.donation_date}) is awaiting authorized verification.`;
  }
  dialog.showModal();
}

document.getElementById("notAvailableButton")?.addEventListener("click", openUnavailabilityDialog);

document.querySelectorAll('input[name="unavailabilityReason"]').forEach(input => {
  input.addEventListener("change", event => {
    const isDonationReason = event.currentTarget.value === "recently_donated";
    document.getElementById("reportedDonationDateField").hidden =
      !isDonationReason || Boolean(verifiedDonationDate) || Boolean(pendingDonationReport);
  });
});

document.getElementById("cancelUnavailability")?.addEventListener("click", () => {
  document.getElementById("unavailabilityDialog").close();
});

document.getElementById("unavailabilityForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const reason = form.elements.unavailabilityReason.value;
  const donationDateInput = document.getElementById("reportedDonationDate");
  const reportedDonationDate = reason === "recently_donated" && !verifiedDonationDate && !pendingDonationReport
    ? donationDateInput.value
    : "";
  if (reason === "recently_donated" && !verifiedDonationDate && !pendingDonationReport &&
      !reportedDonationDate) {
    donationDateInput.setCustomValidity("Enter the last donation date so authorized staff can verify it.");
    form.reportValidity();
    donationDateInput.setCustomValidity("");
    return;
  }
  const saved = await saveDonorAvailability("not_available", {
    mode: "unavailable",
    unavailabilityReason: reason,
    reportedDonationDate
  });
  if (saved) document.getElementById("unavailabilityDialog").close();
});

window.addEventListener("storage", event => {
  if (event.key === "lifedrop-availability-updated" &&
      window.location.pathname.includes("patient-dashboard") &&
      (hasPatientDonorSearchRun || hasPatientLiveAvailabilitySearchRun) &&
      !document.hidden) {
    if (hasPatientDonorSearchRun) searchPatientDonors(null, true);
    if (hasPatientLiveAvailabilitySearchRun) searchPatientLiveDonors();
  }
});

loadDashboard();
