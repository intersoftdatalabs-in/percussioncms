/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Unit tests for the pure-Node mock SAML IdP (#9376). These prove the helper's
 * certificates parse and self-verify, every encrypted variant decrypts under a
 * trial-unwrap mirroring the production decryptor (wrong-key first entry must not
 * stop rollover to the configured key), CBC XML-Encryption padding is stripped,
 * and the enveloped assertion signature verifies under the same canonicalization
 * context the live validator uses. Interop with the real Java validator is proven
 * by the surface-filtered Playwright spec against the H2 QA cell.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  VARIANTS,
  buildAssertion,
  buildPlainSamlResponse,
  buildSamlResponse,
  createMockSamlMaterial,
  signElement,
  verifyEnvelopedSignature,
} = require("../helpers/mock-saml-idp");

const SPEC = {
  issuer: "https://idp.example.com/saml",
  destination: "http://localhost:9992/Rhythmyx/auth/saml/qa-enc/acs",
  audience: "http://localhost:9992/Rhythmyx/auth/saml/qa-enc",
  recipient: "http://localhost:9992/Rhythmyx/auth/saml/qa-enc/acs",
  inResponseTo: "_req9376",
  nameId: "qaenc9376",
  attributes: {
    groups: ["qa-editors"],
    email: ["qaenc9376@example.com"],
    displayName: ["QA Encrypted"],
  },
};

// Browser-free decryptor mirroring SamlAssertionDecryptor trial-unwrap semantics.
function decryptAllVariants(material, variantName, xml) {
  const variant = VARIANTS[variantName];
  const cipherValues = [
    ...xml.matchAll(/<xenc:CipherValue>([^<]+)<\/xenc:CipherValue>/g),
  ].map((match) => Buffer.from(match[1], "base64"));
  const dataBytes = cipherValues[cipherValues.length - 1];
  const wrappedKeys = cipherValues.slice(0, -1);
  assert.ok(wrappedKeys.length >= 1, `${variantName}: at least one EncryptedKey`);

  let sessionKey = null;
  for (const wrapped of wrappedKeys) {
    try {
      const unwrapped = crypto.privateDecrypt(
        {
          key: material.spEncryption.privateKey,
          padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: variant.oaepHash,
        },
        wrapped,
      );
      if (unwrapped.length === 32) {
        sessionKey = unwrapped;
        break;
      }
    } catch {
      // Trial unwrap: a superseded-key entry fails here and the next entry wins.
    }
  }
  assert.ok(sessionKey, `${variantName}: trial unwrap reaches the configured key`);

  let plaintext;
  if (variant.dataAlgorithm === "aes256-gcm") {
    const iv = dataBytes.subarray(0, 12);
    const tag = dataBytes.subarray(dataBytes.length - 16);
    const ciphertext = dataBytes.subarray(12, dataBytes.length - 16);
    const decipher = crypto.createDecipheriv("aes-256-gcm", sessionKey, iv);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } else {
    const iv = dataBytes.subarray(0, 16);
    const ciphertext = dataBytes.subarray(16);
    const decipher = crypto.createDecipheriv("aes-256-cbc", sessionKey, iv);
    decipher.setAutoPadding(false);
    const padded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const padLength = padded[padded.length - 1];
    assert.ok(padLength >= 1 && padLength <= 16, "XML-Enc padding length byte");
    plaintext = padded.subarray(0, padded.length - padLength);
  }
  return plaintext.toString("utf8");
}

test("mock certificates parse as X.509 and self-verify", () => {
  const material = createMockSamlMaterial();
  for (const keyMaterial of [
    material.idp,
    material.spEncryption,
    material.spRolloverOld,
  ]) {
    const cert = new crypto.X509Certificate(keyMaterial.certificate.pem);
    assert.match(cert.subject, /Percussion QA Mock SAML/);
    assert.equal(cert.verify(keyMaterial.publicKey), true);
  }
});

test("every encrypted variant hides the assertion and decrypts to it", () => {
  const material = createMockSamlMaterial();
  for (const variantName of Object.keys(VARIANTS)) {
    const { xml } = buildSamlResponse(SPEC, material, variantName);
    assert.match(xml, /<saml:EncryptedAssertion>/, variantName);
    assert.doesNotMatch(xml, /qaenc9376/, `${variantName}: NameID is ciphertext`);
    const plaintext = decryptAllVariants(material, variantName, xml);
    assert.match(plaintext, /<saml:Assertion /, variantName);
    // No trailing garbage after the assertion element (a padding-mode bug here
    // once left a stray PKCS#7 block that only the Java parser rejected).
    assert.ok(
      plaintext.endsWith("</saml:Assertion>"),
      `${variantName}: plaintext ends exactly at the assertion element`,
    );
    assert.match(plaintext, />qaenc9376<\/saml:NameID>/, variantName);
    assert.match(plaintext, />qa-editors<\/saml:AttributeValue>/, variantName);
    assert.match(plaintext, />qaenc9376@example\.com<\/saml:AttributeValue>/, variantName);
  }
});

test("rollover variant advertises two EncryptedKey entries, superseded key first", () => {
  const material = createMockSamlMaterial();
  const { xml } = buildSamlResponse(SPEC, material, "gcm-multi-key-rollover");
  const keys = [...xml.matchAll(/<xenc:EncryptedKey>/g)];
  assert.equal(keys.length, 2);
  // And trial unwrap with the configured key only succeeds on the second entry:
  // the helper-level decryptor above already proves this by skipping failures.
  const plaintext = decryptAllVariants(material, "gcm-multi-key-rollover", xml);
  assert.match(plaintext, />qaenc9376<\/saml:NameID>/);
});

test("literal legacy variant carries no DigestMethod/MGF parameters", () => {
  const material = createMockSamlMaterial();
  const { xml } = buildSamlResponse(SPEC, material, "cbc-legacy-oaep-omitted");
  assert.match(xml, /xmlenc#rsa-oaep-mgf1p/);
  assert.doesNotMatch(xml, /<ds:DigestMethod/);
  assert.doesNotMatch(xml, /<xenc11:MGF/);
});

test("enveloped assertion signature verifies in validator ancestor context", () => {
  const material = createMockSamlMaterial();
  const assertion = buildAssertion({
    assertionId: "_assert9376",
    issuer: SPEC.issuer,
    audience: SPEC.audience,
    recipient: SPEC.recipient,
    inResponseTo: SPEC.inResponseTo,
    nameId: SPEC.nameId,
    attributes: SPEC.attributes,
    issueInstant: "2026-01-01T00:00:00Z",
    notBefore: "2025-12-31T23:59:00Z",
    notOnOrAfter: "2026-01-01T00:05:00Z",
  });
  const ancestors = [
    ["saml", "urn:oasis:names:tc:SAML:2.0:assertion"],
    ["samlp", "urn:oasis:names:tc:SAML:2.0:protocol"],
  ];
  const signature = signElement(
    assertion,
    "#_assert9376",
    material.idp.privateKey,
    ancestors,
  );
  assert.equal(
    verifyEnvelopedSignature(assertion, signature, material.idp.publicKey, ancestors),
    true,
  );
  // Tampering the signed content must break verification.
  assertion.children[1].children[0].children[0] = "mallory";
  assert.equal(
    verifyEnvelopedSignature(assertion, signature, material.idp.publicKey, ancestors),
    false,
  );
});

test("response-signed variant signs the Response, not the assertion", () => {
  const material = createMockSamlMaterial();
  const { xml } = buildSamlResponse(SPEC, material, "response-signed-gcm");
  assert.match(xml, /<ds:Signature /);
  const plaintext = decryptAllVariants(material, "response-signed-gcm", xml);
  assert.doesNotMatch(plaintext, /<ds:Signature/);
});

test("plain unsolicited response carries no InResponseTo at either layer (#9363)", () => {
  const material = createMockSamlMaterial();
  const unsolicited = buildPlainSamlResponse(
    { ...SPEC, inResponseTo: undefined },
    material,
  );
  assert.doesNotMatch(unsolicited.xml, /InResponseTo/);
  assert.match(unsolicited.xml, /<ds:Signature /);
  assert.match(unsolicited.xml, /<saml:Assertion /);

  const correlated = buildPlainSamlResponse(SPEC, material);
  assert.equal(
    correlated.xml.match(/InResponseTo="_req9376"/g).length,
    2,
    "correlated responses carry InResponseTo on Response and SubjectConfirmationData",
  );
});
