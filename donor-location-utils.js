"use strict";

const crypto = require("node:crypto");

const DEFAULT_SEARCH_RADIUS_KM = 25;

function isValidCoordinates(latitude, longitude) {
  return Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
    Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

function deriveLocationEncryptionKey(secret) {
  if (Buffer.isBuffer(secret)) {
    if (secret.length < 32) throw new TypeError("Location encryption secret must be at least 32 bytes.");
    return crypto.createHmac("sha256", secret).update("lifedrop:donor-location:v1").digest();
  }
  if (typeof secret !== "string" || secret.length < 32) {
    throw new TypeError("Location encryption secret must contain at least 32 characters.");
  }
  return crypto.createHmac("sha256", secret).update("lifedrop:donor-location:v1").digest();
}

function encryptDonorCoordinates(latitude, longitude, secret) {
  if (!isValidCoordinates(latitude, longitude)) {
    throw new TypeError("Latitude and longitude are outside their valid ranges.");
  }
  const key = deriveLocationEncryptionKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify({ latitude, longitude }), "utf8"),
    cipher.final()
  ]);
  return JSON.stringify({
    encryption: "aes-256-gcm-v1",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  });
}

function decryptDonorCoordinates(value, secret) {
  const stored = typeof value === "string" ? JSON.parse(value) : value;
  if (stored?.encryption !== "aes-256-gcm-v1" ||
      typeof stored.iv !== "string" ||
      typeof stored.tag !== "string" ||
      typeof stored.ciphertext !== "string") {
    throw new Error("Stored donor coordinates use an unsupported encrypted format.");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    deriveLocationEncryptionKey(secret),
    Buffer.from(stored.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(stored.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(stored.ciphertext, "base64")),
    decipher.final()
  ]).toString("utf8");
  const coordinates = JSON.parse(plaintext);
  if (!isValidCoordinates(coordinates.latitude, coordinates.longitude)) {
    throw new Error("Stored donor coordinates are invalid.");
  }
  return coordinates;
}

function calculateDistanceKm(origin, destination) {
  if (!isValidCoordinates(origin?.latitude, origin?.longitude) ||
      !isValidCoordinates(destination?.latitude, destination?.longitude)) {
    throw new TypeError("Valid origin and destination coordinates are required.");
  }
  const radians = degrees => degrees * Math.PI / 180;
  const latitudeDifference = radians(destination.latitude - origin.latitude);
  const longitudeDifference = radians(destination.longitude - origin.longitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(origin.latitude)) * Math.cos(radians(destination.latitude)) *
    Math.sin(longitudeDifference / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function getApproximateDistanceBand(distanceKm, radiusKm) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 ||
      !Number.isFinite(radiusKm) || radiusKm < 1 || distanceKm > radiusKm) {
    throw new TypeError("A valid in-radius distance and search radius are required.");
  }
  const bandWidth = Math.max(10, Math.ceil(radiusKm / 15) * 5);
  const lowerBound = Math.floor(distanceKm / bandWidth) * bandWidth;
  const upperBound = Math.min(radiusKm, lowerBound + bandWidth);
  return lowerBound === 0
    ? `Within ${upperBound} km`
    : `Approximately ${lowerBound}-${upperBound} km`;
}

function getSearchRadiusKm(value) {
  if (value === undefined || value === null || value === "") return DEFAULT_SEARCH_RADIUS_KM;
  const radius = Number(value);
  if (!Number.isFinite(radius) || radius < 1 || radius > 200) {
    throw new Error("DONOR_SEARCH_RADIUS_KM must be between 1 and 200.");
  }
  return radius;
}

module.exports = {
  calculateDistanceKm,
  decryptDonorCoordinates,
  deriveLocationEncryptionKey,
  encryptDonorCoordinates,
  getApproximateDistanceBand,
  getSearchRadiusKm,
  isValidCoordinates
};
