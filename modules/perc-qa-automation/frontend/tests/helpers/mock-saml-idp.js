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
 * Pure-Node mock SAML 2.0 IdP for the #9376 encrypted-assertion E2E slice.
 *
 * Emits the EncryptedAssertion variants enterprise IdPs send (Okta / Entra / ADFS /
 * PingFederate shapes) so the encrypted ACS round trip can be proven against the live
 * H2 QA cell without a live IdP:
 *
 *   - AES-256-GCM data encryption + XML-Enc 1.1 RSA-OAEP (SHA-256 digest, MGF1-SHA256)
 *   - AES-CBC data encryption (XML-Encryption padding) + legacy rsa-oaep-mgf1p URI with
 *     explicit SHA-256 DigestMethod/MGF parameters, and the literal legacy form with
 *     both parameter elements omitted (SHA-1 defaults)
 *   - Response-signed encrypted responses (assertion unsigned, trust from the
 *     Response signature over the encrypted form)
 *   - Multiple EncryptedKey entries (key-rollover advertisement: an earlier entry
 *     unwraps under a superseded SP key, a later entry under the configured key)
 *
 * Signing uses exclusive canonicalization (the same method the Java SP validator and
 * the SsoSamlTestSupport fixture declare) computed over a small element-tree model,
 * and certificates are minimal self-signed X.509 DER built from Node's exported
 * SubjectPublicKeyInfo — no third-party packages, no openssl shell-out, all key
 * material generated fresh per run and never persisted or committed.
 *
 * The deliberate SHA-1 posture of the production decryptor (#9272) means the
 * omitted-parameter legacy form is expected to be REJECTED fail-closed; the spec
 * asserts that rejection explicitly instead of weakening the server allowlist.
 */

const crypto = require("node:crypto");

const NS_SAML_PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
const NS_SAML_ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";
const NS_XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";
const NS_XENC = "http://www.w3.org/2001/04/xmlenc#";
const NS_XENC11 = "http://www.w3.org/2009/xmlenc11#";
const EXC_C14N = "http://www.w3.org/2001/10/xml-exc-c14n#";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const DIGEST_SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";

// ---------------------------------------------------------------------------
// Minimal DER encoder (self-signed certificate)
// ---------------------------------------------------------------------------

function derLength(length) {
  if (length < 0x80) return Buffer.from([length]);
  const bytes = [];
  let n = length;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag, content) {
  return Buffer.concat([Buffer.from([tag]), derLength(content.length), content]);
}

const derSeq = (...parts) => tlv(0x30, Buffer.concat(parts));
const derSet = (...parts) => tlv(0x31, Buffer.concat(parts));
const derNull = () => tlv(0x05, Buffer.alloc(0));
const derUtf8 = (value) => tlv(0x0c, Buffer.from(value, "utf8"));
const derUtcTime = (date) => {
  const p = (n) => String(n).padStart(2, "0");
  const text =
    p(date.getUTCFullYear() % 100) +
    p(date.getUTCMonth() + 1) +
    p(date.getUTCDate()) +
    p(date.getUTCHours()) +
    p(date.getUTCMinutes()) +
    p(date.getUTCSeconds()) +
    "Z";
  return tlv(0x17, Buffer.from(text, "ascii"));
};

function derInteger(content) {
  let bytes = Buffer.from(content);
  if (bytes.length === 0) bytes = Buffer.from([0]);
  while (bytes.length > 1 && bytes[0] === 0x00 && (bytes[1] & 0x80) === 0) {
    bytes = bytes.subarray(1);
  }
  if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0x00]), bytes]);
  return tlv(0x02, bytes);
}

function derOid(dotted) {
  const parts = dotted.split(".").map((part) => Number.parseInt(part, 10));
  const out = [parts[0] * 40 + parts[1]];
  for (const part of parts.slice(2)) {
    let value = part;
    const encoded = [value & 0x7f];
    value >>= 7;
    while (value > 0) {
      encoded.unshift((value & 0x7f) | 0x80);
      value >>= 7;
    }
    out.push(...encoded);
  }
  return tlv(0x06, Buffer.from(out));
}

const OID_SHA256_WITH_RSA = "1.2.840.113549.1.1.11";
const OID_CN = "2.5.4.3";

function derName(commonName) {
  return derSeq(derSet(derSeq(derOid(OID_CN), derUtf8(commonName))));
}

function algId(oid) {
  return derSeq(derOid(oid), derNull());
}

/** Build a minimal self-signed X.509 certificate for a generated RSA keypair. */
function selfSignedCertificatePem(privateKey, publicKey, commonName) {
  const spki = publicKey.export({ type: "spki", format: "der" });
  const name = derName(commonName);
  const now = Date.now();
  const signatureAlg = algId(OID_SHA256_WITH_RSA);
  const serial = crypto.randomBytes(8);
  serial[0] &= 0x7f;
  serial[7] |= 0x01;
  const tbs = derSeq(
    tlv(0xa0, derInteger(Buffer.from([2]))),
    derInteger(serial),
    signatureAlg,
    name,
    derSeq(
      derUtcTime(new Date(now - 3_600_000)),
      derUtcTime(new Date(now + 86_400_000)),
    ),
    name,
    spki,
  );
  const signature = crypto.sign("sha256", tbs, {
    key: privateKey,
    padding: crypto.constants.RSA_PKCS1_PADDING,
  });
  const cert = derSeq(
    tbs,
    signatureAlg,
    tlv(0x03, Buffer.concat([Buffer.from([0x00]), signature])),
  );
  const base64 = cert.toString("base64");
  const lines = base64.match(/.{1,64}/g);
  return {
    der: cert,
    base64,
    pem: `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----`,
  };
}

/**
 * Fresh throwaway RSA key material: IdP signing pair, SP encryption pair, and a
 * superseded ("old") SP encryption public key used only as the first, unwrongable
 * EncryptedKey entry in the rollover variant.
 */
function createMockSamlMaterial() {
  const make = (cn) => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    return {
      publicKey,
      privateKey,
      certificate: selfSignedCertificatePem(privateKey, publicKey, cn),
      privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }),
    };
  };
  return {
    idp: make("Percussion QA Mock SAML IdP"),
    spEncryption: make("Percussion QA Mock SAML SP Encryption"),
    spRolloverOld: make("Percussion QA Mock SAML SP Encryption (superseded)"),
  };
}

// ---------------------------------------------------------------------------
// Element-tree model, wire serialization, exclusive canonicalization
// ---------------------------------------------------------------------------

function el(prefix, local, nsUri, attrs = [], children = [], nsDecls = []) {
  return { prefix, local, nsUri, attrs, children, nsDecls };
}

function escapeAttr(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\t", "&#x9;")
    .replaceAll("\n", "&#xA;")
    .replaceAll("\r", "&#xD;");
}

function escapeText(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#xD;");
}

/** Serialize the tree as wire XML (namespace declarations where the model puts them). */
function serialize(node) {
  if (typeof node === "string") return escapeText(node);
  const qname = node.prefix ? `${node.prefix}:${node.local}` : node.local;
  let out = `<${qname}`;
  for (const [prefix, uri] of node.nsDecls) {
    out += ` xmlns:${prefix}="${escapeAttr(uri)}"`;
  }
  for (const [name, value] of node.attrs) {
    out += ` ${name}="${escapeAttr(value)}"`;
  }
  out += ">";
  for (const child of node.children) out += serialize(child);
  out += `</${qname}>`;
  return out;
}

/**
 * Canonicalization over the tree matching the JDK Santuario implementation the
 * production SP validator uses for the exclusive-c14n method (verified empirically
 * against the JDK signer/validator, #9376): every namespace in scope at an element
 * (declared on the element or inherited from wire ancestors, including ancestors
 * above the signed subtree apex) is rendered at the first element in the node-set
 * where it is in scope, sorted by prefix, and not re-rendered below it. Attributes
 * are sorted by name; empty elements are expanded. `exclude` removes one subtree
 * object (the enveloped Signature) from the node-set. `ancestorNamespaces` seeds
 * the in-scope set from ancestors above the apex (e.g. the Response root's
 * declarations when signing the Assertion).
 *
 * This intentionally differs from a textbook visibly-utilized-only exclusive
 * rendering: the JDK canonicalizer renders the full in-scope set at the apex, and
 * real IdP signatures validate because the JDK validator canonicalizes the same
 * way. Subset used by these fixtures: every element is prefixed, attributes are
 * unprefixed, no default namespace.
 */
function canonicalize(node, exclude = null, ancestorNamespaces = []) {
  const inScope = new Map(ancestorNamespaces);
  return c14nElement(node, exclude, inScope, new Map());
}

function c14nElement(node, exclude, inheritedInScope, inheritedRendered) {
  if (typeof node === "string") return escapeText(node);
  if (node === exclude) return "";
  const qname = node.prefix ? `${node.prefix}:${node.local}` : node.local;
  const inScope = new Map(inheritedInScope);
  for (const [prefix, uri] of node.nsDecls) inScope.set(prefix, uri);
  const rendered = new Map(inheritedRendered);
  const namespacesToRender = [];
  for (const [prefix, uri] of inScope) {
    if (rendered.get(prefix) !== uri) {
      namespacesToRender.push([prefix, uri]);
      rendered.set(prefix, uri);
    }
  }
  namespacesToRender.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  let out = `<${qname}`;
  for (const [prefix, uri] of namespacesToRender) {
    out += ` xmlns:${prefix}="${escapeAttr(uri)}"`;
  }
  const attrs = [...node.attrs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [name, value] of attrs) {
    out += ` ${name}="${escapeAttr(value)}"`;
  }
  out += ">";
  for (const child of node.children) {
    out += typeof child === "string"
      ? escapeText(child)
      : c14nElement(child, exclude, inScope, rendered);
  }
  out += `</${qname}>`;
  return out;
}

function sha256Base64(data) {
  return crypto.createHash("sha256").update(data, "utf8").digest("base64");
}

/**
 * Append an enveloped ds:Signature for `signedRoot` (reference `referenceUri`,
 * usually "#<assertionId>" or "" for the Response) and return the Signature node.
 * The digest is taken over the canonicalized root with any signature subtree
 * excluded; the SignedInfo is canonicalized as its own apex.
 */
function signElement(signedRoot, referenceUri, privateKey, ancestorNamespaces = []) {
  const signedInfoOf = (digestValue) =>
    el(
      "ds",
      "SignedInfo",
      NS_XMLDSIG,
      [],
      [
        el("ds", "CanonicalizationMethod", NS_XMLDSIG, [["Algorithm", EXC_C14N]]),
        el("ds", "SignatureMethod", NS_XMLDSIG, [["Algorithm", RSA_SHA256]]),
        el(
          "ds",
          "Reference",
          NS_XMLDSIG,
          [["URI", referenceUri]],
          [
            el("ds", "Transforms", NS_XMLDSIG, [], [
              el("ds", "Transform", NS_XMLDSIG, [["Algorithm", ENVELOPED]]),
            ]),
            el("ds", "DigestMethod", NS_XMLDSIG, [["Algorithm", DIGEST_SHA256]]),
            el("ds", "DigestValue", NS_XMLDSIG, [], [digestValue]),
          ],
        ),
      ],
      [["ds", NS_XMLDSIG]],
    );

  // The signature being built is not in the tree yet, so the digest input is the
  // root as-is (enveloped removal on validation deletes exactly this subtree).
  const digestValue = sha256Base64(canonicalize(signedRoot, null, ancestorNamespaces));
  const signedInfo = signedInfoOf(digestValue);
  const signatureValue = crypto
    .sign("sha256", Buffer.from(canonicalize(signedInfo), "utf8"), {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    })
    .toString("base64");

  const signature = el(
    "ds",
    "Signature",
    NS_XMLDSIG,
    [],
    [
      signedInfo,
      el("ds", "SignatureValue", NS_XMLDSIG, [], [signatureValue]),
    ],
    [["ds", NS_XMLDSIG]],
  );
  signedRoot.children.push(signature);
  return signature;
}

// ---------------------------------------------------------------------------
// Assertion / encryption construction
// ---------------------------------------------------------------------------

function instant(offsetSeconds) {
  return new Date(Date.now() + offsetSeconds * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
}

function randomId(prefix) {
  return `_${prefix}${crypto.randomBytes(12).toString("hex")}`;
}

function buildAssertion(spec) {
  const attributeChildren = Object.entries(spec.attributes || {}).map(
    ([name, values]) =>
      el(
        "saml",
        "Attribute",
        NS_SAML_ASSERTION,
        [["Name", name]],
        values.map((value) =>
          el("saml", "AttributeValue", NS_SAML_ASSERTION, [], [value]),
        ),
      ),
  );
  return el(
    "saml",
    "Assertion",
    NS_SAML_ASSERTION,
    [
      ["ID", spec.assertionId],
      ["Version", "2.0"],
      ["IssueInstant", spec.issueInstant],
    ],
    [
      el("saml", "Issuer", NS_SAML_ASSERTION, [], [spec.issuer]),
      el(
        "saml",
        "Subject",
        NS_SAML_ASSERTION,
        [],
        [
          el("saml", "NameID", NS_SAML_ASSERTION, [], [spec.nameId]),
          el(
            "saml",
            "SubjectConfirmation",
            NS_SAML_ASSERTION,
            [["Method", "urn:oasis:names:tc:SAML:2.0:cm:bearer"]],
            [
              el(
                "saml",
                "SubjectConfirmationData",
                NS_SAML_ASSERTION,
                [
                  ["Recipient", spec.recipient],
                  // #9363: a null/absent inResponseTo omits the attribute entirely
                  // (unsolicited IdP-initiated assertions carry no correlation).
                  ...(spec.inResponseTo != null
                    ? [["InResponseTo", spec.inResponseTo]]
                    : []),
                  ["NotOnOrAfter", spec.notOnOrAfter],
                ],
                [],
              ),
            ],
          ),
        ],
      ),
      el(
        "saml",
        "Conditions",
        NS_SAML_ASSERTION,
        [
          ["NotBefore", spec.notBefore],
          ["NotOnOrAfter", spec.notOnOrAfter],
        ],
        [
          el("saml", "AudienceRestriction", NS_SAML_ASSERTION, [], [
            el("saml", "Audience", NS_SAML_ASSERTION, [], [spec.audience]),
          ]),
        ],
      ),
      el(
        "saml",
        "AttributeStatement",
        NS_SAML_ASSERTION,
        [],
        attributeChildren,
      ),
    ],
  );
}

/** Standalone serialization of the assertion (what gets encrypted). */
function serializeAssertionStandalone(assertion) {
  const clone = structuredClone(assertion);
  clone.nsDecls = [["saml", NS_SAML_ASSERTION]];
  return serialize(clone);
}

function wrapSessionKey(sessionKey, publicKey, oaepHash) {
  return crypto.publicEncrypt(
    {
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash,
    },
    sessionKey,
  );
}

function encryptedKeyNode(wrappedKey, options) {
  const methodChildren = [];
  if (options.includeDigestMethod) {
    methodChildren.push(
      el("ds", "DigestMethod", NS_XMLDSIG, [
        ["Algorithm", `${NS_XENC}${options.oaepHash}`],
      ]),
    );
  }
  if (options.includeMgf) {
    methodChildren.push(
      el(
        "xenc11",
        "MGF",
        NS_XENC11,
        [["Algorithm", `${NS_XENC11}mgf1${options.oaepHash}`]],
        [],
      ),
    );
  }
  return el(
    "xenc",
    "EncryptedKey",
    NS_XENC,
    [],
    [
      el(
        "xenc",
        "EncryptionMethod",
        NS_XENC,
        [["Algorithm", options.keyTransportAlgorithm]],
        methodChildren,
      ),
      el("xenc", "CipherData", NS_XENC, [], [
        el("xenc", "CipherValue", NS_XENC, [], [wrappedKey.toString("base64")]),
      ]),
    ],
  );
}

/**
 * Encrypt an assertion tree to the SP encryption public key(s).
 * options: { dataAlgorithm: "aes256-gcm"|"aes256-cbc", keyTransportAlgorithm,
 *            oaepHash: "sha256"|"sha1", includeDigestMethod, includeMgf,
 *            wrapPublicKeys: [primary, ...earlierRolloverKeys] }
 */
function encryptAssertion(assertion, spPublicKey, options) {
  const plaintext = Buffer.from(serializeAssertionStandalone(assertion), "utf8");
  const sessionKey = crypto.randomBytes(32);
  let cipherBytes;
  if (options.dataAlgorithm === "aes256-gcm") {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", sessionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    cipherBytes = Buffer.concat([iv, encrypted, cipher.getAuthTag()]);
  } else if (options.dataAlgorithm === "aes256-cbc") {
    const iv = crypto.randomBytes(16);
    const padLength = 16 - (plaintext.length % 16);
    const padded = Buffer.alloc(plaintext.length + padLength);
    plaintext.copy(padded, 0);
    if (padLength > 1) {
      crypto.randomFillSync(padded, plaintext.length, padLength - 1);
    }
    padded[padded.length - 1] = padLength;
    const cipher = crypto.createCipheriv("aes-256-cbc", sessionKey, iv);
    // Not createCipheriv's { padding: false } option (observed ignored by Node 26,
    // which then PKCS#7-pads a full extra block that survives XML-Enc unpadding as
    // trailing garbage after the assertion); setAutoPadding(false) is honored.
    cipher.setAutoPadding(false);
    const encrypted = Buffer.concat([cipher.update(padded), cipher.final()]);
    cipherBytes = Buffer.concat([iv, encrypted]);
  } else {
    throw new Error(`unsupported mock data algorithm: ${options.dataAlgorithm}`);
  }

  const wrapKeys = options.wrapPublicKeys || [spPublicKey];
  const encryptedKeys = wrapKeys.map((key) =>
    encryptedKeyNode(wrapSessionKey(sessionKey, key, options.oaepHash), options),
  );

  const dataAlgorithmUri =
    options.dataAlgorithm === "aes256-gcm"
      ? `${NS_XENC11}aes256-gcm`
      : `${NS_XENC}aes256-cbc`;
  return el(
    "saml",
    "EncryptedAssertion",
    NS_SAML_ASSERTION,
    [],
    [
      el(
        "xenc",
        "EncryptedData",
        NS_XENC,
        [["Type", `${NS_XENC}Element`]],
        [
          el("xenc", "EncryptionMethod", NS_XENC, [
            ["Algorithm", dataAlgorithmUri],
          ]),
          el("ds", "KeyInfo", NS_XMLDSIG, [], encryptedKeys),
          el("xenc", "CipherData", NS_XENC, [], [
            el("xenc", "CipherValue", NS_XENC, [], [
              cipherBytes.toString("base64"),
            ]),
          ]),
        ],
        [
          ["xenc", NS_XENC],
          ["xenc11", NS_XENC11],
          ["ds", NS_XMLDSIG],
        ],
      ),
    ],
  );
}

// ---------------------------------------------------------------------------
// Response assembly per variant
// ---------------------------------------------------------------------------

const KT_RSA_OAEP_11 = `${NS_XENC11}rsa-oaep`;
const KT_RSA_OAEP_MGF1P = `${NS_XENC}rsa-oaep-mgf1p`;

const VARIANTS = {
  // 1. AES-256-GCM + RSA-OAEP-SHA256 (XML Enc 1.1), assertion-signed then encrypted.
  "gcm-oaep-sha256": {
    dataAlgorithm: "aes256-gcm",
    keyTransportAlgorithm: KT_RSA_OAEP_11,
    oaepHash: "sha256",
    includeDigestMethod: true,
    includeMgf: true,
    signAssertion: true,
    signResponse: false,
  },
  // 2a. AES-CBC + legacy rsa-oaep-mgf1p URI with explicit SHA-256 parameters.
  "cbc-legacy-oaep-explicit": {
    dataAlgorithm: "aes256-cbc",
    keyTransportAlgorithm: KT_RSA_OAEP_MGF1P,
    oaepHash: "sha256",
    includeDigestMethod: true,
    includeMgf: true,
    signAssertion: true,
    signResponse: false,
  },
  // 2b. The literal legacy form: no DigestMethod/MGF elements, SHA-1 OAEP. The
  // production allowlist (#9272) rejects SHA-1 defaults fail-closed.
  "cbc-legacy-oaep-omitted": {
    dataAlgorithm: "aes256-cbc",
    keyTransportAlgorithm: KT_RSA_OAEP_MGF1P,
    oaepHash: "sha1",
    includeDigestMethod: false,
    includeMgf: false,
    signAssertion: true,
    signResponse: false,
  },
  // 3. Response-signed encrypted response: assertion itself unsigned.
  "response-signed-gcm": {
    dataAlgorithm: "aes256-gcm",
    keyTransportAlgorithm: KT_RSA_OAEP_11,
    oaepHash: "sha256",
    includeDigestMethod: true,
    includeMgf: true,
    signAssertion: false,
    signResponse: true,
  },
  // 4. Key rollover: EncryptedKey entries for a superseded SP key first, then the
  // configured SP key; the decryptor must trial-unwrap to the second entry.
  "gcm-multi-key-rollover": {
    dataAlgorithm: "aes256-gcm",
    keyTransportAlgorithm: KT_RSA_OAEP_11,
    oaepHash: "sha256",
    includeDigestMethod: true,
    includeMgf: true,
    signAssertion: true,
    signResponse: false,
    rollover: true,
  },
};

/**
 * Build a base64 SAMLResponse for one variant.
 * spec: { issuer, destination, audience, recipient, inResponseTo, nameId,
 *         attributes }
 * material: createMockSamlMaterial() result.
 */
function buildSamlResponse(spec, material, variantName) {
  const variant = VARIANTS[variantName];
  if (!variant) throw new Error(`unknown mock SAML variant: ${variantName}`);

  const assertionSpec = {
    assertionId: randomId("assert"),
    issuer: spec.issuer,
    audience: spec.audience,
    recipient: spec.recipient,
    inResponseTo: spec.inResponseTo,
    nameId: spec.nameId,
    attributes: spec.attributes || {},
    issueInstant: instant(0),
    notBefore: instant(-60),
    notOnOrAfter: instant(300),
  };
  const assertion = buildAssertion(assertionSpec);
  if (variant.signAssertion) {
    // The validator canonicalizes the decrypted assertion after importing it into
    // the Response document, where the Response root's saml/samlp declarations are
    // in scope at the assertion apex (see canonicalize note).
    signElement(assertion, `#${assertionSpec.assertionId}`, material.idp.privateKey, [
      ["saml", NS_SAML_ASSERTION],
      ["samlp", NS_SAML_PROTOCOL],
    ]);
  }

  const wrapPublicKeys = variant.rollover
    ? [material.spRolloverOld.publicKey, material.spEncryption.publicKey]
    : [material.spEncryption.publicKey];
  const encrypted = encryptAssertion(assertion, material.spEncryption.publicKey, {
    ...variant,
    wrapPublicKeys,
  });

  const response = el(
    "samlp",
    "Response",
    NS_SAML_PROTOCOL,
    [
      ["ID", randomId("resp")],
      ["Version", "2.0"],
      ["IssueInstant", assertionSpec.issueInstant],
      ["Destination", spec.destination],
      ["InResponseTo", spec.inResponseTo],
    ],
    [
      el("saml", "Issuer", NS_SAML_ASSERTION, [], [spec.issuer]),
      el("samlp", "Status", NS_SAML_PROTOCOL, [], [
        el("samlp", "StatusCode", NS_SAML_PROTOCOL, [
          ["Value", "urn:oasis:names:tc:SAML:2.0:status:Success"],
        ]),
      ]),
      encrypted,
    ],
    [
      ["saml", NS_SAML_ASSERTION],
      ["samlp", NS_SAML_PROTOCOL],
    ],
  );

  if (variant.signResponse) {
    signElement(response, "", material.idp.privateKey);
  }

  const xml = serialize(response);
  return {
    xml,
    base64: Buffer.from(xml, "utf8").toString("base64"),
    assertionId: assertionSpec.assertionId,
  };
}

/**
 * Build a plain (unencrypted), assertion-signed SAMLResponse (#9363).
 * spec: { issuer, destination, audience, recipient, inResponseTo, nameId,
 *         attributes } — a null/omitted inResponseTo emits an unsolicited
 * IdP-initiated response with no InResponseTo on either the Response or the
 * SubjectConfirmationData; a non-empty value correlates both layers.
 * material: createMockSamlMaterial() result (only material.idp is used).
 */
function buildPlainSamlResponse(spec, material) {
  const assertionSpec = {
    assertionId: randomId("assert"),
    issuer: spec.issuer,
    audience: spec.audience,
    recipient: spec.recipient,
    inResponseTo: spec.inResponseTo,
    nameId: spec.nameId,
    attributes: spec.attributes || {},
    issueInstant: instant(0),
    notBefore: instant(-60),
    notOnOrAfter: instant(300),
  };
  const assertion = buildAssertion(assertionSpec);
  // Same ancestor-namespace signing context as the encrypted builder: the JDK
  // validator canonicalizes the assertion inside the Response document.
  signElement(assertion, `#${assertionSpec.assertionId}`, material.idp.privateKey, [
    ["saml", NS_SAML_ASSERTION],
    ["samlp", NS_SAML_PROTOCOL],
  ]);
  const responseAttrs = [
    ["ID", randomId("resp")],
    ["Version", "2.0"],
    ["IssueInstant", assertionSpec.issueInstant],
    ["Destination", spec.destination],
    ...(spec.inResponseTo != null
      ? [["InResponseTo", spec.inResponseTo]]
      : []),
  ];
  const response = el(
    "samlp",
    "Response",
    NS_SAML_PROTOCOL,
    responseAttrs,
    [
      el("saml", "Issuer", NS_SAML_ASSERTION, [], [spec.issuer]),
      el("samlp", "Status", NS_SAML_PROTOCOL, [], [
        el("samlp", "StatusCode", NS_SAML_PROTOCOL, [
          ["Value", "urn:oasis:names:tc:SAML:2.0:status:Success"],
        ]),
      ]),
      assertion,
    ],
    [
      ["saml", NS_SAML_ASSERTION],
      ["samlp", NS_SAML_PROTOCOL],
    ],
  );
  const xml = serialize(response);
  return {
    xml,
    base64: Buffer.from(xml, "utf8").toString("base64"),
    assertionId: assertionSpec.assertionId,
  };
}

/**
 * Test-side verification mirroring the SP validator steps that are independent of
 * the Java runtime: recompute the enveloped digest of the signed root and verify
 * the RSA-SHA256 SignedInfo signature with the IdP certificate public key. Used by
 * the unit tests to prove the helper's canonicalization is self-consistent; the
 * live QA cell proves interop with the real Java validator.
 */
function verifyEnvelopedSignature(
  signedRoot,
  signatureNode,
  publicKey,
  ancestorNamespaces = [],
) {
  const signedInfo = signatureNode.children[0];
  const signatureValue = signatureNode.children[1].children[0];
  const reference = signedInfo.children[2];
  const digestValue = reference.children[2].children[0];
  const expectedDigest = sha256Base64(
    canonicalize(signedRoot, signatureNode, ancestorNamespaces),
  );
  if (expectedDigest !== digestValue) return false;
  return crypto.verify(
    "sha256",
    Buffer.from(canonicalize(signedInfo), "utf8"),
    { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(signatureValue, "base64"),
  );
}

module.exports = {
  NS_SAML_ASSERTION,
  NS_SAML_PROTOCOL,
  VARIANTS,
  buildAssertion,
  buildPlainSamlResponse,
  buildSamlResponse,
  canonicalize,
  createMockSamlMaterial,
  encryptAssertion,
  serialize,
  serializeAssertionStandalone,
  signElement,
  verifyEnvelopedSignature,
};
