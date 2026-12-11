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

function renderScreening(screening) {
  const card = document.createElement("article");
  card.className = "screening";
  card.append(
    textElement("h2", `Screening ${screening.screening_id} · ${screening.full_name} · ${screening.blood_group}`),
    textElement("p", `Submitted ${new Date(screening.submitted_at).toLocaleString()}`, "muted")
  );
  const answers = document.createElement("div");
  answers.className = "answers";
  for (const [key, label] of Object.entries(answerLabels)) {
    const raw = screening.responses?.[key];
    const answer = raw === true ? "Confirmed"
      : raw === false ? "Not confirmed"
        : raw === "yes" ? "Yes"
          : raw === "no" ? "No"
            : raw === "not_sure" ? "Not sure"
              : raw || "Not provided";
    answers.append(textElement("div", `${label}: ${answer}`, "answer"));
  }
  card.append(answers);

  const notesLabel = textElement("label", "Review note (optional, 500 characters max)");
  const notes = document.createElement("textarea");
  notes.maxLength = 500;
  notesLabel.append(notes);
  const actions = document.createElement("div");
  actions.className = "actions";
  for (const [reviewStatus, label, className] of [
    ["Cleared", "Mark reviewed — cleared", ""],
    ["Not Cleared", "Mark not cleared", "not-cleared"]
  ]) {
    const button = textElement("button", label, className);
    button.type = "button";
    button.addEventListener("click", async () => {
      const buttons = [...actions.querySelectorAll("button")];
      buttons.forEach(action => { action.disabled = true; });
      try {
        const result = await requestJson(
          `/api/blood-bank/health-screenings/${screening.screening_id}/review`,
          {
            method: "POST",
            body: JSON.stringify({
              review_status: reviewStatus,
              review_notes: notes.value.trim()
            })
          }
        );
        await Promise.all([loadScreenings(), loadEligibilityQueue()]);
        document.getElementById("screeningMessage").textContent =
          `${result.message}${reviewStatus === "Cleared"
            ? " Make a separate final eligibility decision when the donor meets review requirements."
            : ""}`;
      } catch (error) {
        document.getElementById("screeningMessage").textContent = error.message;
        buttons.forEach(action => { action.disabled = false; });
      }
    });
    actions.append(button);
  }
  card.append(notesLabel, actions);
  return card;
}

async function loadScreenings() {
  const container = document.getElementById("screenings");
  const message = document.getElementById("screeningMessage");
  try {
    const { screenings } = await requestJson("/api/blood-bank/health-screenings");
    container.replaceChildren(...(screenings.length
      ? screenings.map(renderScreening)
      : [textElement("p", "No pending donor screenings.", "muted")]));
    message.textContent = screenings.length
      ? `${screenings.length} pending screening(s).`
      : "";
  } catch (error) {
    console.error("Could not load donor screenings:", error);
    message.textContent = error.message;
  }
}

async function loadEligibilityQueue() {
  const container = document.getElementById("eligibilityQueue");
  const message = document.getElementById("eligibilityMessage");
  try {
    const { donors } = await requestJson("/api/blood-bank/donors/eligibility");
    if (!donors.length) {
      container.replaceChildren(textElement(
        "p",
        "No donors are ready for a final decision. A screening must be cleared, the recovery period must be complete, and donation history must be verified.",
        "muted"
      ));
      message.textContent = "";
      return;
    }
    container.replaceChildren(...donors.map(donor => {
      const row = document.createElement("article");
      row.className = "request";
      const latestDecision = donor.latest_decision === "eligible"
        ? "Approved"
        : donor.latest_decision === "deferred"
          ? "Not approved"
          : "Waiting";
      row.append(
        textElement("strong", `${donor.full_name} · ${donor.blood_group}`),
        textElement(
          "p",
          `Last donation: ${donor.last_donation_date || "None recorded"} · Review date: ${donor.next_eligible_date || "Not set"} · Staff decision: ${latestDecision}`,
          "status"
        )
      );
      const notes = document.createElement("textarea");
      notes.maxLength = 500;
      notes.placeholder = "Optional decision notes (500 characters max)";
      notes.setAttribute("aria-label", "Eligibility review notes");
      const actions = document.createElement("div");
      actions.className = "actions";

      const waitingButton = textElement("button", "Waiting");
      waitingButton.type = "button";
      waitingButton.addEventListener("click", () => {
        message.textContent =
          `${donor.full_name}: decision remains waiting. No approval was recorded; patient matching stays disabled.`;
      });
      actions.append(waitingButton);

      for (const [decision, label] of [
        ["eligible", "Approved"],
        ["deferred", "Not approved"]
      ]) {
        const button = textElement("button", label);
        button.type = "button";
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
            await loadEligibilityQueue();
            message.textContent = `${result.message}${decision === "eligible"
              ? " The donor must confirm availability again before appearing in patient search."
              : ""}`;
          } catch (error) {
            message.textContent = error.message;
            buttons.forEach(action => { action.disabled = false; });
          }
        });
        actions.append(button);
      }
      row.append(notes, actions);
      return row;
    }));
    message.textContent = `${donors.length} donor(s) ready for a staff eligibility decision.`;
  } catch (error) {
    console.error("Could not load donor eligibility queue:", error);
    message.textContent = error.message;
  }
}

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
