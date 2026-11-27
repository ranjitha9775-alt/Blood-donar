"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateDistanceKm,
  decryptDonorCoordinates,
  encryptDonorCoordinates,
  getApproximateDistanceBand,
  getSearchRadiusKm,
  isValidCoordinates
} = require("./donor-location-utils");

const key = "test-location-encryption-secret-at-least-32-characters";

test("donor coordinates are validated and encrypted at rest", () => {
  assert.equal(isValidCoordinates(12.9716, 77.5946), true);
  assert.equal(isValidCoordinates(91, 77.5946), false);
  const stored = encryptDonorCoordinates(12.9716, 77.5946, key);
  assert.ok(!stored.includes("12.9716"));
  assert.deepEqual(decryptDonorCoordinates(stored, key), {
    latitude: 12.9716,
    longitude: 77.5946
  });
  assert.throws(() => decryptDonorCoordinates(stored, `${key}-wrong`));
});

test("distance calculation reports approximate kilometers", () => {
  const distance = calculateDistanceKm(
    { latitude: 12.9716, longitude: 77.5946 },
    { latitude: 12.2958, longitude: 76.6394 }
  );
  assert.ok(distance > 125 && distance < 130);
});

test("nearby results use broad distance bands instead of exact distances", () => {
  assert.equal(getApproximateDistanceBand(4.9, 25), "Within 10 km");
  assert.equal(getApproximateDistanceBand(14.2, 25), "Approximately 10-20 km");
  assert.equal(getApproximateDistanceBand(23, 25), "Approximately 20-25 km");
  assert.equal(getApproximateDistanceBand(180, 200), "Approximately 140-200 km");
  assert.throws(() => getApproximateDistanceBand(26, 25), TypeError);
});

test("nearby search radius has a default and a bounded configuration", () => {
  assert.equal(getSearchRadiusKm(undefined), 25);
  assert.equal(getSearchRadiusKm("40"), 40);
  assert.throws(() => getSearchRadiusKm("0"), /between 1 and 200/);
});
