"use strict";

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.headers || {}),
      ...(options.body ? { "Content-Type": "application/json" } : {})
    }
  });
  const result = await response.json().catch(() => {
    throw new Error("The server returned an invalid response.");
  });
  if (!response.ok) throw new Error(result.message || "The request could not be completed.");
  return result;
}

function textElement(tag, text, className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

const answerLabels = {
  feeling_well: "Feeling well today",
  recent_illness: "Recent illness or fever",
  taking_medication: "Currently taking medication",
  medication_name: "Medication name",
  receiving_treatment: "Receiving medical treatment",
  weight_kg: "Weight (kg)",
  blood_pressure_systolic_mmhg: "Systolic blood pressure (mmHg)",
  blood_pressure_diastolic_mmhg: "Diastolic blood pressure (mmHg)",
  haemoglobin_g_dl: "Haemoglobin (g/dL)",
  diabetes_declaration: "Diabetes declaration",
  allergies_declaration: "Allergies declaration",
  allergies_details: "Allergies / details",
  health_declaration: "Donor health declaration",
  health_conditions: "Health conditions / medical history",
  temporary_illness: "Temporary illness / other screening information",
  previously_deferred: "Previously deferred",
  last_donation_date: "Last donation date"
};

function renderScreeningAnswers(responses) {
  const answers = document.createElement("div");
  answers.className = "answers";
  for (const [key, label] of Object.entries(answerLabels)) {
    const raw = responses?.[key];
    const answer = raw === true ? "Confirmed"
      : raw === false ? "Not confirmed"
        : raw === "yes" ? "Yes"
          : raw === "no" ? "No"
            : raw === "not_sure" ? "Not sure"
              : raw || "Not provided";
    answers.append(textElement("div", `${label}: ${answer}`, "answer"));
  }
  return answers;
}

function renderScreeningReviewActions(screeningId, notes, messageId) {
  const actions = document.createElement("div");
  actions.className = "actions";
  for (const [reviewStatus, label, className] of [
    ["Cleared", "Approve screening", ""],
    ["Not Cleared", "Do not approve screening", "not-cleared"]
  ]) {
    const button = textElement("button", label, className);
    button.type = "button";
    button.addEventListener("click", async () => {
      const buttons = [...actions.querySelectorAll("button")];
      buttons.forEach(action => { action.disabled = true; });
      try {
        const result = await requestJson(
          `/api/blood-bank/health-screenings/${screeningId}/review`,
          {
            method: "POST",
            body: JSON.stringify({
              review_status: reviewStatus,
              review_notes: notes?.value.trim() || ""
            })
          }
        );
        await Promise.all([loadScreenings(), loadEligibilityQueue(overviewPage)]);
        document.getElementById(messageId).textContent =
          `${result.message}${reviewStatus === "Cleared"
            ? " Make a separate final eligibility decision when the donor meets review requirements."
            : ""}`;
      } catch (error) {
        document.getElementById(messageId).textContent = error.message;
        buttons.forEach(action => { action.disabled = false; });
      }
    });
    actions.append(button);
  }
  return actions;
}

function renderScreening(screening) {
  const card = document.createElement("article");
  card.className = "screening";
  card.append(
    textElement("h2", `Screening ${screening.screening_id} · ${screening.full_name} · ${screening.blood_group}`),
    textElement("p", `Submitted ${new Date(screening.submitted_at).toLocaleString()}`, "muted")
  );
  card.append(renderScreeningAnswers(screening.responses));

  const notesLabel = textElement("label", "Review note (optional, 500 characters max)");
  const notes = document.createElement("textarea");
  notes.maxLength = 500;
  notesLabel.append(notes);
  card.append(
    notesLabel,
    renderScreeningReviewActions(
      screening.screening_id,
      notes,
      "screeningMessage"
    )
  );
  return card;
}

async function loadScreenings() {
  const container = document.getElementById("screenings");
  const message = document.getElementById("screeningMessage");
  try {
    const { screenings } = await requestJson("/api/blood-bank/health-screenings");
    container.replaceChildren(...(screenings.length
      ? screenings.map(renderScreening)
      : [textElement("p", "No screenings are awaiting review. All registered donors are listed in the eligibility overview below.", "muted")]));
    message.textContent = screenings.length
      ? `${screenings.length} pending screening(s).`
      : "Donors appear here after submitting a health screening.";
  } catch (error) {
    console.error("Could not load donor screenings:", error);
    message.textContent = error.message;
  }
}

let overviewPage = 1;
let overviewTotalPages = 1;

function renderDonorOverviewRow(donor) {
  const row = document.createElement("article");
  row.className = "request";
  const eligibilityLabels = {
    locked_waiting_period: "Recovery period",
    review_required: "Review required",
    eligible: "Eligible"
  };
  const staffDecisionLabels = {
    eligible: "Approved",
    deferred: "Not approved"
  };
  const location = [donor.city, donor.state].filter(Boolean).join(", ") || "Location not provided";
  row.append(
    textElement("strong", `${donor.full_name} · ${donor.blood_group}`),
    textElement(
      "p",
      `${donor.age} years · ${donor.gender} · ${location}`,
      "status"
    ),
    textElement(
      "p",
      `Availability: ${donor.availability_status} · Screening: ${donor.latest_screening_status || "Not submitted"} · Last donation: ${donor.last_donation_date || "None recorded"} · Review date: ${donor.next_eligible_date || "Not set"}`,
      "status"
    ),
    textElement(
      "p",
      `Eligibility: ${eligibilityLabels[donor.eligibility_status] || "Review required"} · Staff decision: ${staffDecisionLabels[donor.latest_decision] || "Waiting"}`,
      "status"
    )
  );

  if (donor.screening_responses) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "View consented health screening details";
    details.append(summary, renderScreeningAnswers(donor.screening_responses));
    row.append(details);
    if (donor.latest_screening_status === "Pending Review") {
      const notes = document.createElement("textarea");
      notes.maxLength = 500;
      notes.placeholder = "Optional screening review note";
      notes.setAttribute("aria-label", `Screening review note for ${donor.full_name}`);
      row.append(
        notes,
        renderScreeningReviewActions(
          donor.latest_screening_id,
          notes,
          "eligibilityMessage"
        )
      );
    }
  } else if (donor.screening_responses_unavailable) {
    row.append(textElement(
      "p",
      "Saved screening details could not be read. An administrator must resolve this before staff can make a final decision.",
      "status"
    ));
  } else {
    row.append(textElement("p", "No consented screening details are available.", "status"));
  }

  row.append(textElement("p", donor.decision_readiness_reason, "status"));
  const notes = document.createElement("textarea");
  notes.maxLength = 500;
  notes.placeholder = "Optional decision notes (500 characters max)";
  notes.setAttribute("aria-label", `Eligibility review notes for ${donor.full_name}`);
  notes.hidden = !donor.can_review_eligibility;
  const actions = document.createElement("div");
  actions.className = "actions";

  const waitingButton = textElement("button", "Waiting");
  waitingButton.type = "button";
  waitingButton.addEventListener("click", () => {
    document.getElementById("eligibilityMessage").textContent =
      `${donor.full_name}: decision remains waiting. No approval was recorded; patient matching stays disabled.`;
  });
  actions.append(waitingButton);

  for (const [decision, label] of [
    ["eligible", "Approved"],
    ["deferred", "Not approved"]
  ]) {
    const button = textElement("button", label);
    button.type = "button";
    button.disabled = !donor.can_review_eligibility;
    if (!donor.can_review_eligibility) {
      button.title = donor.decision_readiness_reason;
    }
    button.addEventListener("click", async () => {
      const buttons = [...actions.querySelectorAll("button")];
      buttons.forEach(action => { action.disabled = true; });
      try {
        const result = await requestJson(
          `/api/blood-bank/donors/${donor.donor_user_id}/eligibility`,
          {
            method: "POST",
            body: JSON.stringify({ decision, notes: notes.value.trim() })
          }
        );
        await Promise.all([loadScreenings(), loadEligibilityQueue(overviewPage)]);
        document.getElementById("eligibilityMessage").textContent =
          `${result.message}${decision === "eligible"
            ? " The donor must confirm availability again before appearing in patient search."
            : ""}`;
      } catch (error) {
        document.getElementById("eligibilityMessage").textContent = error.message;
        buttons.forEach(action => {
          action.disabled = action !== waitingButton && !donor.can_review_eligibility;
        });
      }
    });
    actions.append(button);
  }
  row.append(notes, actions);
  return row;
}

async function loadEligibilityQueue(page = overviewPage) {
  const container = document.getElementById("eligibilityQueue");
  const message = document.getElementById("eligibilityMessage");
  try {
    const result = await requestJson(`/api/blood-bank/donors/overview?page=${page}`);
    const { donors, total, total_pages: totalPages } = result;
    overviewPage = result.page;
    overviewTotalPages = Math.max(1, totalPages);
    if (!donors.length) {
      container.replaceChildren(textElement(
        "p",
        total
          ? "No donors appear on this page. Use the page controls to return to the donor list."
          : "No donors currently have confirmed availability.",
        "muted"
      ));
    } else {
      container.replaceChildren(...donors.map(renderDonorOverviewRow));
    }
    const pagination = document.getElementById("donorOverviewPagination");
    pagination.hidden = totalPages <= 1;
    document.getElementById("donorOverviewPageLabel").textContent =
      `Page ${overviewPage} of ${overviewTotalPages} · ${total} donor(s)`;
    document.getElementById("donorOverviewPrevious").disabled = overviewPage <= 1;
    document.getElementById("donorOverviewNext").disabled = overviewPage >= overviewTotalPages;
    const readyCount = donors.filter(donor => donor.can_review_eligibility).length;
    const unreadableCount = donors.filter(donor => donor.screening_responses_unavailable).length;
    message.textContent = unreadableCount
      ? `${donors.length} donor(s) on this page · ${readyCount} ready for a final staff decision · ${unreadableCount} screening(s) unreadable.`
      : `${donors.length} donor(s) on this page · ${readyCount} ready for a final staff decision.`;
  } catch (error) {
    console.error("Could not load donor eligibility queue:", error);
    message.textContent = error.message;
  }
}

document.getElementById("donorOverviewPrevious").addEventListener("click", () => {
  if (overviewPage > 1) loadEligibilityQueue(overviewPage - 1);
});
document.getElementById("donorOverviewNext").addEventListener("click", () => {
  if (overviewPage < overviewTotalPages) loadEligibilityQueue(overviewPage + 1);
});

async function initialize() {
  try {
    const { user } = await requestJson("/api/me");
    if (!user) {
      window.location.replace("/login");
      return;
    }
    if (user.role !== "blood_bank") {
      window.location.replace("/login?required_role=blood_bank");
      return;
    }
    document.getElementById("logout-button").hidden = false;
    await Promise.all([loadScreenings(), loadEligibilityQueue()]);
    window.setInterval(loadScreenings, 30000);
    window.setInterval(loadEligibilityQueue, 30000);
  } catch (error) {
    document.getElementById("screeningMessage").textContent = error.message;
  }
}

document.getElementById("logout-button").addEventListener("click", async () => {
  try {
    const response = await fetch("/api/logout", {
      method: "POST",
      credentials: "same-origin"
    });
    if (response.ok) window.location.replace("/login");
    else document.getElementById("screeningMessage").textContent =
      "Logout failed. Please try again.";
  } catch (error) {
    document.getElementById("screeningMessage").textContent = error.message;
  }
});

initialize();
