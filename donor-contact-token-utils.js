"use strict";

const crypto = require("node:crypto");
const { isValidCoordinates } = require("./donor-location-utils");

function getEncryptionKey(secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new TypeError("Contact-token secret must contain at least 32 characters.");
  }
  return crypto.createHmac("sha256", secret)
    .update("lifedrop:donor-contact-token:v2")
    .digest();
}

function createDonorContactToken(donorUserId, patientUserId, secret, coordinates = null) {
  const donorId = String(donorUserId);
  const patientId = String(patientUserId);
  if (!/^[1-9]\d{0,19}$/.test(donorId) ||
      !/^[1-9]\d{0,19}$/.test(patientId) ||
      (coordinates !== null &&
        !isValidCoordinates(coordinates?.latitude, coordinates?.longitude))) {
    throw new TypeError("Valid donor, patient, and optional search-location values are required.");
  }
  const payload = Buffer.from(JSON.stringify({
    donorUserId: donorId,
    patientUserId: patientId,
    expiresAt: Date.now() + 10 * 60 * 1000,
    coordinates
  }));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return [
    "v2",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url")
  ].join(".");
}

function getDonorContactTokenUserId(token, patientUserId, secret, coordinates = null) {
  if (typeof token !== "string" || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v2") return null;
  const [, ivText, tagText, ciphertextText] = parts;
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  const ciphertext = Buffer.from(ciphertextText, "base64url");
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(secret), iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString("utf8");
    const data = JSON.parse(plaintext);
    const hasCoordinates = data.coordinates !== null;
    if (hasCoordinates !== (coordinates !== null) ||
        (hasCoordinates && (
          !isValidCoordinates(coordinates?.latitude, coordinates?.longitude) ||
          data.coordinates.latitude !== coordinates.latitude ||
          data.coordinates.longitude !== coordinates.longitude
        ))) {
      return null;
    }
    return typeof data.donorUserId === "string" &&
      /^[1-9]\d{0,19}$/.test(data.donorUserId) &&
      data.patientUserId === String(patientUserId) &&
      Number.isSafeInteger(data.expiresAt) &&
      data.expiresAt > Date.now()
      ? data.donorUserId
      : null;
  } catch {
    return null;
  }
}

module.exports = {
  createDonorContactToken,
  getDonorContactTokenUserId
};
