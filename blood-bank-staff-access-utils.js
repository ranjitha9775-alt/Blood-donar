"use strict";

function normalizeStaffAccessApplication(input) {
  const bankName = typeof input?.bank_name === "string" ? input.bank_name.trim() : "";
  const positionTitle = typeof input?.position_title === "string" ? input.position_title.trim() : "";
  const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
  if (!bankName || bankName.length > 150 ||
      !positionTitle || positionTitle.length > 100 ||
      reason.length < 10 || reason.length > 500) {
    return null;
  }
  return { bankName, positionTitle, reason };
}

function normalizeStaffAccessReview(requestId, input) {
  const decision = input?.decision;
  const rawBankId = input?.bank_id;
  const bankId = typeof rawBankId === "number"
    ? rawBankId
    : typeof rawBankId === "string" && /^[1-9]\d*$/.test(rawBankId)
      ? Number(rawBankId)
      : null;
  const reviewNotes = typeof input?.review_notes === "string" ? input.review_notes.trim() : "";
  if (typeof requestId !== "string" || !/^[1-9]\d{0,19}$/.test(requestId) ||
      !["approved", "rejected"].includes(decision) ||
      (decision === "approved" && (!Number.isSafeInteger(bankId) || bankId < 1)) ||
      reviewNotes.length > 500) {
    return null;
  }
  return {
    requestId,
    decision,
    bankId: decision === "approved" ? bankId : null,
    reviewNotes
  };
}

module.exports = { normalizeStaffAccessApplication, normalizeStaffAccessReview };
