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
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.message || "The request could not be completed.");
  return result;
}

function showRequestState(request) {
  const message = document.getElementById("requestMessage");
  const status = document.getElementById("requestStatus");
  const form = document.getElementById("requestForm");
  status.replaceChildren();

  if (!request) {
    status.hidden = true;
    message.textContent = "No staff access request has been submitted for this account.";
    form.hidden = false;
    return;
  }

  status.hidden = false;
  const stateLabel = request.request_status === "approved"
    ? "Approved"
    : request.request_status === "rejected"
      ? "Not approved"
      : "Waiting for administrator review";
  const summary = document.createElement("p");
  summary.textContent =
    `${stateLabel} · ${request.requested_bank_name} · ${request.position_title} · Submitted ${new Date(request.requested_at).toLocaleString()}`;
  status.append(summary);

  if (request.review_notes) {
    const notes = document.createElement("p");
    notes.textContent = `Administrator note: ${request.review_notes}`;
    status.append(notes);
  }

  if (request.request_status === "approved") {
    const bank = document.createElement("p");
    bank.textContent = `Assigned bank: ${request.assigned_bank_name || "See your staff portal"}`;
    const link = document.createElement("a");
    link.href = "/blood-bank-donor-approval.html";
    link.textContent = "Open Donor Approval Portal";
    status.append(bank, link);
    message.textContent = "Your account has been approved for Blood Bank staff access.";
    form.hidden = true;
  } else if (request.request_status === "pending") {
    message.textContent = "Your request is pending. Staff tools remain locked until an administrator verifies and approves it.";
    form.hidden = true;
  } else {
    message.textContent = "Your request was not approved. You can update the details and submit a new request.";
    form.hidden = false;
  }
}

async function loadRequestState() {
  const { request } = await requestJson("/api/blood-bank-staff-access-request");
  showRequestState(request);
}

async function initialize() {
  const message = document.getElementById("requestMessage");
  try {
    const { user } = await requestJson("/api/me");
    if (!user) {
      window.location.replace(
        `/login?next=${encodeURIComponent("/blood-bank-staff-access.html")}`
      );
      return;
    }
    if (user.role === "blood_bank") {
      window.location.replace("/blood-bank-donor-approval.html");
      return;
    }
    await loadRequestState();
  } catch (error) {
    console.error("Could not load blood-bank staff access status:", error);
    message.textContent = error.message;
  }
}

document.getElementById("requestForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById("submitRequest");
  const message = document.getElementById("requestMessage");
  button.disabled = true;
  try {
    const result = await requestJson("/api/blood-bank-staff-access-request", {
      method: "POST",
      body: JSON.stringify({
        bank_name: form.elements.bank_name.value.trim(),
        position_title: form.elements.position_title.value.trim(),
        reason: form.elements.reason.value.trim()
      })
    });
    message.textContent = result.message;
    form.reset();
    await loadRequestState();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

initialize();
