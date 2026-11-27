"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createDonorContactToken,
  getDonorContactTokenUserId
} = require("./donor-contact-token-utils");

const secret = "a".repeat(64);

test("contact tokens conceal donor IDs and are bound to their patient", () => {
  const token = createDonorContactToken("12345", "67890", secret);
  assert.equal(token.includes("12345"), false);
  assert.equal(getDonorContactTokenUserId(token, "67890", secret), "12345");
  assert.equal(getDonorContactTokenUserId(token, "67891", secret), null);
});

test("nearby contact tokens are bound to the searched coordinates", () => {
  const coordinates = { latitude: 12.9716, longitude: 77.5946 };
  const token = createDonorContactToken("12345", "67890", secret, coordinates);
  assert.equal(getDonorContactTokenUserId(token, "67890", secret, coordinates), "12345");
  assert.equal(
    getDonorContactTokenUserId(
      token,
      "67890",
      secret,
      { latitude: 12.9717, longitude: 77.5946 }
    ),
    null
  );
  assert.equal(getDonorContactTokenUserId(token, "67890", secret), null);
});

test("contact tokens reject tampering and invalid search coordinates", () => {
  const token = createDonorContactToken("12345", "67890", secret);
  const parts = token.split(".");
  parts[3] = `${parts[3][0] === "A" ? "B" : "A"}${parts[3].slice(1)}`;
  const tampered = parts.join(".");
  assert.equal(getDonorContactTokenUserId(tampered, "67890", secret), null);
  assert.throws(
    () => createDonorContactToken("12345", "67890", secret, { latitude: 100, longitude: 0 }),
    TypeError
  );
});
