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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.services.auth.sso.PSSsoSamlException;
import com.percussion.services.auth.sso.PSSsoSamlException.ErrorCode;
import java.security.GeneralSecurityException;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.cert.X509Certificate;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.MGF1ParameterSpec;
import javax.crypto.spec.PSource;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

/**
 * SAML 2.0 encrypted-assertion decryptor (#9272, parent #8977 Track A).
 *
 * <p>Enterprise IdPs (Okta, Microsoft Entra ID, ADFS, PingFederate) commonly require {@code
 * <EncryptedAssertion>} responses. This decryptor unwraps the EncryptedData session key with the
 * provider's configured SP encryption private key and decrypts the assertion bytes using JDK JCA
 * ciphers only ({@link Cipher}) — the XML Encryption envelope is parsed structurally, but no
 * cryptographic primitive is hand-rolled and no SAML/XML-Enc runtime dependency is added (the
 * same posture as {@link SamlSpSigner} for signing).
 *
 * <p>Algorithm allowlist (everything else is rejected before any decryption attempt):
 *
 * <ul>
 *   <li>Data encryption: AES-GCM (128/192/256, XML Enc 1.1 URIs) and AES-CBC (128/192/256). The
 *       IV is prepended to the cipher text per XML Encryption (12 bytes for GCM, 16 for CBC).
 *   <li>Key transport: RSA-OAEP only ({@code rsa-oaep} / {@code rsa-oaep-mgf1p}), with
 *       explicitly specified SHA-256/384/512 OAEP and MGF1 digests. Parameters are resolved per
 *       XML Encryption §5.5.2 first — an omitted {@code DigestMethod} defaults to SHA-1 and an
 *       omitted {@code MGF} to MGF1-SHA1 (fixed for {@code rsa-oaep-mgf1p}) — and those SHA-1
 *       defaults are then rejected as weak, as are RSA PKCS#1 v1.5 ({@code rsa-1_5}) and
 *       DES/3DES. No parameter substitution: decryption always uses the sender's resolved
 *       parameters (Codex round-2, #9272).
 *   <li>Only inline {@code CipherValue} payloads; {@code CipherReference} (external content) is
 *       rejected, as is any unexpected envelope structure.
 * </ul>
 *
 * <p>Multiple {@code EncryptedKey} entries (key rollover) are accepted; each candidate must pass
 * the allowlist, and the first key that unwraps to a session key of the length the data algorithm
 * requires wins. Decrypted bytes are size-capped and returned for the caller's XXE-hardened parse;
 * signature verification happens in {@link SsoSamlLoginService} after decryption (and, for a
 * Response signature, before it — see that class).
 */
final class SamlAssertionDecryptor {

  private static final String NS_XENC = "http://www.w3.org/2001/04/xmlenc#";
  private static final String NS_XENC11 = "http://www.w3.org/2009/xmlenc11#";
  private static final String NS_XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";

  private static final String ENC_CONTENT = NS_XENC + "Content";
  private static final String ENC_ELEMENT = NS_XENC + "Element";

  /** Largest accepted decrypted assertion (mirrors the outer Response cap). */
  private static final int MAX_PLAINTEXT_BYTES = 512 * 1024;
  private static final int MAX_CIPHER_VALUE_CHARS = 2_000_000;
  private static final int MAX_ENCRYPTED_KEYS = 3;

  /** Allowlisted data-encryption algorithms: URI -> (JCA transformation, key bytes, IV bytes). */
  private record DataAlgorithm(String jcaTransformation, int keyBytes, int ivBytes, boolean gcm) {}

  private static final Map<String, DataAlgorithm> ALLOWED_DATA_ALGORITHMS =
      Map.ofEntries(
          Map.entry(
              NS_XENC11 + "aes128-gcm", new DataAlgorithm("AES/GCM/NoPadding", 16, 12, true)),
          Map.entry(
              NS_XENC11 + "aes192-gcm", new DataAlgorithm("AES/GCM/NoPadding", 24, 12, true)),
          Map.entry(
              NS_XENC11 + "aes256-gcm", new DataAlgorithm("AES/GCM/NoPadding", 32, 12, true)),
          // CBC uses NoPadding + manual XML Encryption padding strip (see decryptData): the
          // XML-Enc padding scheme appends arbitrary bytes terminated by a length byte, which
          // PKCS#5/#7 unpadding would wrongly reject for standards-based IdPs (Codex P1, #9272).
          Map.entry(NS_XENC + "aes128-cbc", new DataAlgorithm("AES/CBC/NoPadding", 16, 16, false)),
          Map.entry(NS_XENC + "aes192-cbc", new DataAlgorithm("AES/CBC/NoPadding", 24, 16, false)),
          Map.entry(NS_XENC + "aes256-cbc", new DataAlgorithm("AES/CBC/NoPadding", 32, 16, false)));

  private static final String KEY_TRANSPORT_RSA_OAEP = NS_XENC11 + "rsa-oaep";
  private static final String KEY_TRANSPORT_RSA_OAEP_MGF1P = NS_XENC + "rsa-oaep-mgf1p";

  /** Allowlisted OAEP/MGF1 digests: XML digest URI -> JCA digest name. SHA-1 is deliberately absent. */
  private static final Map<String, String> ALLOWED_DIGESTS =
      Map.ofEntries(
          Map.entry(NS_XENC + "sha256", "SHA-256"),
          Map.entry("http://www.w3.org/2001/04/xmldsig-more#sha384", "SHA-384"),
          Map.entry(NS_XENC + "sha512", "SHA-512"));

  private static final Map<String, String> ALLOWED_MGF_DIGESTS =
      Map.ofEntries(
          Map.entry(NS_XENC11 + "mgf1sha256", "SHA-256"),
          Map.entry(NS_XENC11 + "mgf1sha384", "SHA-384"),
          Map.entry(NS_XENC11 + "mgf1sha512", "SHA-512"));

  private static final int GCM_TAG_BITS = 128;

  /** Candidate RSA private keys (#9317): the primary key first, then any staged secondary. */
  private final List<RSAPrivateKey> privateKeys;

  private SamlAssertionDecryptor(List<RSAPrivateKey> privateKeys) {
    this.privateKeys = List.copyOf(privateKeys);
  }

  private SamlAssertionDecryptor(RSAPrivateKey privateKey) {
    this(List.of(privateKey));
  }

  /**
   * Resolve a decryptor for one provider configuration, returning {@code null} when no SP
   * encryption keypair is configured. Throws {@link IllegalArgumentException} when a pair is
   * configured but unusable (partial, non-RSA, or mismatched) — fail closed, mirroring {@link
   * SamlSpSigner#resolveForProvider}.
   *
   * <p>Staged rollover (#9317): when a secondary encryption pair is configured alongside (or
   * instead of) the primary, both private keys are candidates — the IdP may encrypt to either
   * published certificate while rollover is in flight, and a half-configured secondary pair is
   * a config error just like a half-configured primary.
   */
  static SamlAssertionDecryptor resolveForProvider(
      SsoIdpConfig cfg, SsoIdpConfigAdaptor configAdaptor) {
    if (cfg == null) {
      return null;
    }
    record Pair(String certificate, boolean keyConfigured, String label, boolean secondary) {}
    List<Pair> pairs =
        List.of(
            new Pair(
                cfg.getEncryptionCertificate(),
                Boolean.TRUE.equals(cfg.getEncryptionPrivateKeyConfigured()),
                "SP encryption",
                false),
            new Pair(
                cfg.getSecondaryEncryptionCertificate(),
                Boolean.TRUE.equals(cfg.getSecondaryEncryptionPrivateKeyConfigured()),
                "staged SP encryption",
                true));
    List<Pair> configured = new ArrayList<>();
    for (Pair pair : pairs) {
      boolean hasCert = StringUtils.isNotBlank(pair.certificate());
      if (!hasCert && !pair.keyConfigured()) {
        continue;
      }
      if (!hasCert || !pair.keyConfigured()) {
        throw new IllegalArgumentException(
            pair.label() + " certificate and private key must both be configured");
      }
      configured.add(pair);
    }
    if (configured.isEmpty()) {
      return null;
    }
    if (configAdaptor == null) {
      throw new IllegalArgumentException("SP encryption key store is unavailable");
    }
    SsoIdpConfigAdaptor.SsoSecrets secrets;
    try {
      secrets = configAdaptor.decryptSecrets(cfg.getId()).orElse(null);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("SP encryption private key is unavailable", e);
    }
    if (secrets == null) {
      throw new IllegalArgumentException("SP encryption private key is unavailable");
    }
    List<RSAPrivateKey> keys = new ArrayList<>();
    for (Pair pair : configured) {
      String privateKey =
          pair.secondary()
              ? secrets.secondaryEncryptionPrivateKey()
              : secrets.encryptionPrivateKey();
      if (StringUtils.isBlank(privateKey)) {
        throw new IllegalArgumentException("SP encryption private key is unavailable");
      }
      keys.add(createKey(pair.certificate(), privateKey));
    }
    return new SamlAssertionDecryptor(keys);
  }

  /**
   * Create a decryptor from the configured SP encryption certificate and RSA private key. The key
   * must be an RSA key matching the certificate's RSA public key (modulus + exponent); EC keys
   * cannot perform RSA-OAEP key transport and are rejected.
   */
  static SamlAssertionDecryptor create(String certificateRaw, String privateKeyRaw) {
    return new SamlAssertionDecryptor(createKey(certificateRaw, privateKeyRaw));
  }

  /** Validates one SP encryption cert/key pair and returns its RSA private key. */
  private static RSAPrivateKey createKey(String certificateRaw, String privateKeyRaw) {
    if (StringUtils.isBlank(certificateRaw) || StringUtils.isBlank(privateKeyRaw)) {
      throw new IllegalArgumentException(
          "SP encryption certificate and private key are both required");
    }
    X509Certificate cert = SamlSpSigner.parseX509Certificate(certificateRaw);
    PrivateKey key = SamlSpSigner.parsePrivateKey(privateKeyRaw);
    PublicKey publicKey = cert.getPublicKey();
    if (!(publicKey instanceof RSAPublicKey rsaPublic) || !(key instanceof RSAPrivateKey rsaPrivate)) {
      throw new IllegalArgumentException(
          "SP encryption key pair must be an RSA key pair matching the encryption certificate");
    }
    // Modulus identity is the pair match (the private exponent is not the public exponent).
    if (!rsaPublic.getModulus().equals(rsaPrivate.getModulus())) {
      throw new IllegalArgumentException(
          "SP encryption private key does not match SP encryption certificate");
    }
    return rsaPrivate;
  }

  /**
   * Decrypt one {@code EncryptedAssertion} element to the decrypted assertion XML bytes.
   *
   * @throws PSSsoSamlException with {@link ErrorCode#INVALID_RESPONSE} for every structural,
   *     algorithm, or decryption failure — messages never echo attacker-controlled algorithm URIs
   *     or cipher text
   */
  byte[] decrypt(Element encryptedAssertion) throws PSSsoSamlException {
    Element encryptedData = requireSingleChild(encryptedAssertion, NS_XENC, "EncryptedData");
    // XML Encryption defines Type on EncryptedData (not on the SAML EncryptedAssertion
    // wrapper), so the allowlist must read it from encryptedData or it is dead code.
    String type = StringUtils.trimToNull(encryptedData.getAttribute("Type"));
    if (type != null && !ENC_CONTENT.equals(type) && !ENC_ELEMENT.equals(type)) {
      throw invalid("SAML EncryptedAssertion type is not supported");
    }
    Element dataCipherData = requireSingleChild(encryptedData, NS_XENC, "CipherData");
    DataAlgorithm dataAlgorithm = requireDataAlgorithm(encryptedData);
    byte[] cipherBytes = decodeCipherValue(dataCipherData);
    // SAML EncryptedElementType also permits EncryptedKey elements beside EncryptedData
    // (sibling placement, used by some IdPs for rollover advertisement) — accept those keys
    // alongside the EncryptedData/ds:KeyInfo ones (Codex P2, #9272).
    List<Element> siblingKeys = childElements(encryptedAssertion, NS_XENC, "EncryptedKey");
    java.util.Set<Element> allowedAssertionChildren = new java.util.LinkedHashSet<>();
    allowedAssertionChildren.add(encryptedData);
    allowedAssertionChildren.addAll(siblingKeys);
    rejectUnexpectedChildren(encryptedAssertion, allowedAssertionChildren);
    List<EncryptedKeyCandidate> keys = encryptedKeyCandidates(encryptedData, siblingKeys);

    byte[] sessionKey = unwrapSessionKey(keys, dataAlgorithm);
    return decryptData(sessionKey, dataAlgorithm, cipherBytes);
  }

  private DataAlgorithm requireDataAlgorithm(Element encryptedData) throws PSSsoSamlException {
    Element method = requireSingleChild(encryptedData, NS_XENC, "EncryptionMethod");
    String algorithm = StringUtils.trimToEmpty(method.getAttribute("Algorithm"));
    DataAlgorithm dataAlgorithm = ALLOWED_DATA_ALGORITHMS.get(algorithm);
    if (dataAlgorithm == null) {
      throw invalid("SAML encrypted assertion data algorithm is not allowed");
    }
    return dataAlgorithm;
  }

  /** One validated EncryptedKey: OAEP parameters resolved and cipher text decoded. */
  private record EncryptedKeyCandidate(OAEPParameterSpec oaepSpec, byte[] wrappedKey) {}

  private List<EncryptedKeyCandidate> encryptedKeyCandidates(
      Element encryptedData, List<Element> siblingKeys) throws PSSsoSamlException {
    List<Element> keyInfos = childElements(encryptedData, NS_XMLDSIG, "KeyInfo");
    if (keyInfos.size() > 1) {
      throw invalid("SAML EncryptedData must contain exactly one KeyInfo");
    }
    List<Element> encryptedKeys = new ArrayList<>(siblingKeys);
    if (!keyInfos.isEmpty()) {
      encryptedKeys.addAll(childElements(keyInfos.get(0), NS_XENC, "EncryptedKey"));
    }
    if (encryptedKeys.isEmpty() || encryptedKeys.size() > MAX_ENCRYPTED_KEYS) {
      throw invalid("SAML EncryptedData carries no usable encrypted session key");
    }
    rejectUnexpectedChildren(
        encryptedData,
        Set.copyOf(
            concat(
                keyInfos,
                childElements(encryptedData, NS_XENC, "EncryptionMethod"),
                childElements(encryptedData, NS_XENC, "CipherData"))));
    List<EncryptedKeyCandidate> candidates = new ArrayList<>();
    for (Element encryptedKey : encryptedKeys) {
      candidates.add(parseEncryptedKey(encryptedKey, encryptedData));
    }
    return candidates;
  }

  @SafeVarargs
  private static <T> List<T> concat(List<T>... lists) {
    List<T> out = new ArrayList<>();
    for (List<T> list : lists) {
      out.addAll(list);
    }
    return out;
  }

  private EncryptedKeyCandidate parseEncryptedKey(Element encryptedKey, Element encryptedData)
      throws PSSsoSamlException {
    Element method = requireSingleChild(encryptedKey, NS_XENC, "EncryptionMethod");
    String algorithm = StringUtils.trimToEmpty(method.getAttribute("Algorithm"));
    boolean enc11 = KEY_TRANSPORT_RSA_OAEP.equals(algorithm);
    if (!enc11 && !KEY_TRANSPORT_RSA_OAEP_MGF1P.equals(algorithm)) {
      throw invalid("SAML encrypted assertion key transport algorithm is not allowed");
    }
    String digest = resolveOaepDigest(method);
    String mgfDigest = resolveMgfDigest(method);
    PSource pSource = resolvePsource(method);
    Element cipherData = requireSingleChild(encryptedKey, NS_XENC, "CipherData");
    byte[] wrappedKey = decodeCipherValue(cipherData);
    // An optional ds:KeyInfo (KeyName/X509 hint) inside EncryptedKey is tolerated and ignored —
    // key selection always proves itself by successfully unwrapping the session key.
    java.util.Set<Element> allowed = new java.util.LinkedHashSet<>();
    allowed.add(method);
    allowed.add(cipherData);
    allowed.addAll(childElements(encryptedKey, NS_XMLDSIG, "KeyInfo"));
    allowed.addAll(childElements(encryptedKey, NS_XENC, "ReferenceList"));
    rejectUnexpectedChildren(encryptedKey, allowed);
    validateReferenceLists(encryptedKey, encryptedData);
    OAEPParameterSpec spec =
        new OAEPParameterSpec(digest, "MGF1", new MGF1ParameterSpec(mgfDigest), pSource);
    return new EncryptedKeyCandidate(spec, wrappedKey);
  }

  /**
   * Validate optional {@code ReferenceList} links (Codex round-2, #9272): sibling
   * {@code EncryptedKey}s from some IdPs carry {@code DataReference}/{@code KeyReference}
   * children naming the {@code EncryptedData} they unwrap. Only local references are accepted —
   * the URI must be empty, an {@code #xpointer(...)} fragment, or {@code #<id>} matching the
   * EncryptedData {@code Id} when one is present; external or mismatched references are
   * rejected. (Trial unwrap remains the real key-selection proof.)
   */
  private void validateReferenceLists(Element encryptedKey, Element encryptedData)
      throws PSSsoSamlException {
    List<Element> referenceLists = childElements(encryptedKey, NS_XENC, "ReferenceList");
    if (referenceLists.size() > 1) {
      throw invalid("SAML EncryptedKey structure is malformed");
    }
    if (referenceLists.isEmpty()) {
      return;
    }
    String dataId = StringUtils.trimToNull(encryptedData.getAttribute("Id"));
    Element referenceList = referenceLists.get(0);
    for (Node child = referenceList.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() != Node.ELEMENT_NODE) {
        continue;
      }
      Element reference = (Element) child;
      String local = reference.getLocalName();
      if (!NS_XENC.equals(reference.getNamespaceURI())
          || (!"DataReference".equals(local) && !"KeyReference".equals(local))) {
        throw invalid("SAML EncryptedKey ReferenceList is malformed");
      }
      String uri = StringUtils.trimToEmpty(reference.getAttribute("URI"));
      if (uri.isEmpty() || uri.startsWith("#xpointer(")) {
        continue;
      }
      if (!uri.startsWith("#")) {
        throw invalid("SAML EncryptedKey ReferenceList contains an external reference");
      }
      if (dataId != null && !uri.equals("#" + dataId)) {
        throw invalid("SAML EncryptedKey ReferenceList does not reference this EncryptedData");
      }
    }
  }

  /**
   * OAEP digest per XML Encryption §5.5.2: an explicit {@code DigestMethod} must be allowlisted;
   * when omitted the standardized default is SHA-1, which this allowlist rejects as weak rather
   * than substituting a different digest the sender never used (Codex round-2, #9272).
   */
  private String resolveOaepDigest(Element method) throws PSSsoSamlException {
    List<Element> digests = childElements(method, NS_XMLDSIG, "DigestMethod");
    if (digests.size() > 1) {
      throw invalid("SAML RSA-OAEP parameters are malformed");
    }
    if (!digests.isEmpty()) {
      String digest = ALLOWED_DIGESTS.get(StringUtils.trimToEmpty(digests.get(0).getAttribute("Algorithm")));
      if (digest == null) {
        throw invalid("SAML encrypted assertion OAEP digest algorithm is not allowed");
      }
      return digest;
    }
    throw invalid("SAML encrypted assertion OAEP digest algorithm is not allowed");
  }

  /**
   * MGF1 digest per XML Encryption §5.5.2: an explicit {@code MGF} element must be allowlisted;
   * when omitted the standardized default is MGF1-SHA1 (and {@code rsa-oaep-mgf1p} fixes
   * MGF1-SHA1), rejected as weak instead of silently substituting the OAEP digest.
   */
  private String resolveMgfDigest(Element method) throws PSSsoSamlException {
    List<Element> mgfs = childElements(method, NS_XENC11, "MGF");
    if (mgfs.size() > 1) {
      throw invalid("SAML RSA-OAEP parameters are malformed");
    }
    if (!mgfs.isEmpty()) {
      String mgfDigest =
          ALLOWED_MGF_DIGESTS.get(StringUtils.trimToEmpty(mgfs.get(0).getAttribute("Algorithm")));
      if (mgfDigest == null) {
        throw invalid("SAML encrypted assertion OAEP MGF algorithm is not allowed");
      }
      return mgfDigest;
    }
    throw invalid("SAML encrypted assertion OAEP MGF algorithm is not allowed");
  }

  private PSource resolvePsource(Element method) throws PSSsoSamlException {
    List<Element> params = childElements(method, NS_XENC, "OAEPParams");
    if (params.size() > 1) {
      throw invalid("SAML RSA-OAEP parameters are malformed");
    }
    if (params.isEmpty()) {
      return PSource.PSpecified.DEFAULT;
    }
    byte[] label = decodeBase64Bounded(params.get(0).getTextContent(), MAX_CIPHER_VALUE_CHARS);
    return new PSource.PSpecified(label);
  }

  private byte[] unwrapSessionKey(List<EncryptedKeyCandidate> keys, DataAlgorithm dataAlgorithm)
      throws PSSsoSamlException {
    PSSsoSamlException lastFailure = null;
    for (EncryptedKeyCandidate candidate : keys) {
      // #9317 rollover: an EncryptedKey wrapped to the staged secondary key unwraps only under
      // that private key, so every candidate key is tried against every wrapped key.
      for (RSAPrivateKey candidateKey : privateKeys) {
        try {
          String transformation = oaepTransformation(candidate.oaepSpec().getDigestAlgorithm());
          Cipher cipher = Cipher.getInstance(transformation);
          cipher.init(Cipher.UNWRAP_MODE, candidateKey, candidate.oaepSpec());
          byte[] sessionKey =
              cipher.unwrap(candidate.wrappedKey(), "AES", Cipher.SECRET_KEY).getEncoded();
          if (sessionKey != null && sessionKey.length == dataAlgorithm.keyBytes()) {
            return sessionKey;
          }
          lastFailure = invalid("SAML encrypted assertion session key length does not match");
        } catch (GeneralSecurityException e) {
          lastFailure = invalid("SAML encrypted assertion could not be decrypted", e);
        }
      }
    }
    throw lastFailure != null
        ? lastFailure
        : invalid("SAML encrypted assertion could not be decrypted");
  }

  private static String oaepTransformation(String digestAlgorithm) throws PSSsoSamlException {
    return switch (digestAlgorithm) {
      case "SHA-256" -> "RSA/ECB/OAEPWithSHA-256AndMGF1Padding";
      case "SHA-384" -> "RSA/ECB/OAEPWithSHA-384AndMGF1Padding";
      case "SHA-512" -> "RSA/ECB/OAEPWithSHA-512AndMGF1Padding";
      default -> throw invalid("SAML encrypted assertion OAEP digest algorithm is not allowed");
    };
  }

  private byte[] decryptData(byte[] sessionKey, DataAlgorithm dataAlgorithm, byte[] cipherBytes)
      throws PSSsoSamlException {
    if (cipherBytes.length <= dataAlgorithm.ivBytes()) {
      throw invalid("SAML encrypted assertion cipher text is too short");
    }
    byte[] iv = Arrays.copyOfRange(cipherBytes, 0, dataAlgorithm.ivBytes());
    byte[] cipherText = Arrays.copyOfRange(cipherBytes, dataAlgorithm.ivBytes(), cipherBytes.length);
    try {
      Cipher cipher = Cipher.getInstance(dataAlgorithm.jcaTransformation());
      SecretKeySpec key = new SecretKeySpec(sessionKey, "AES");
      byte[] plaintext;
      if (dataAlgorithm.gcm()) {
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        plaintext = cipher.doFinal(cipherText);
      } else {
        cipher.init(Cipher.DECRYPT_MODE, key, new IvParameterSpec(iv));
        plaintext = stripXmlEncPadding(cipher.doFinal(cipherText));
      }
      if (plaintext.length == 0 || plaintext.length > MAX_PLAINTEXT_BYTES) {
        throw invalid("SAML encrypted assertion is empty or too large");
      }
      return plaintext;
    } catch (GeneralSecurityException e) {
      throw invalid("SAML encrypted assertion could not be decrypted", e);
    }
  }

  /**
   * Strip XML Encryption CBC padding: the final byte is the padding length (1..16) and the
   * preceding padding bytes are arbitrary — deliberately NOT PKCS#5/#7 validation, which real
   * IdPs (Santuario/OpenSAML) do not produce. Failures use the same generic message as any other
   * decryption failure so padding validity is not oracle-distinguishable.
   */
  private byte[] stripXmlEncPadding(byte[] padded) throws PSSsoSamlException {
    if (padded.length == 0) {
      throw invalid("SAML encrypted assertion could not be decrypted");
    }
    int padLength = padded[padded.length - 1] & 0xff;
    if (padLength < 1 || padLength > 16 || padLength > padded.length) {
      throw invalid("SAML encrypted assertion could not be decrypted");
    }
    return Arrays.copyOf(padded, padded.length - padLength);
  }

  private byte[] decodeCipherValue(Element cipherData) throws PSSsoSamlException {
    if (!childElements(cipherData, NS_XENC, "CipherReference").isEmpty()) {
      throw invalid("SAML encrypted assertion external cipher references are not allowed");
    }
    List<Element> values = childElements(cipherData, NS_XENC, "CipherValue");
    if (values.size() != 1) {
      throw invalid("SAML encrypted assertion cipher data is malformed");
    }
    return decodeBase64Bounded(values.get(0).getTextContent(), MAX_CIPHER_VALUE_CHARS);
  }

  static byte[] decodeBase64Bounded(String value, int maxChars) throws PSSsoSamlException {
    if (value == null) {
      throw invalid("SAML encrypted assertion cipher text is missing");
    }
    StringBuilder compact = new StringBuilder(value.length());
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!Character.isWhitespace(c)) {
        compact.append(c);
      }
    }
    if (compact.length() == 0 || compact.length() > maxChars) {
      throw invalid("SAML encrypted assertion cipher text is empty or too large");
    }
    try {
      byte[] decoded = Base64.getDecoder().decode(compact.toString());
      if (decoded.length == 0) {
        throw invalid("SAML encrypted assertion cipher text is empty or too large");
      }
      return decoded;
    } catch (IllegalArgumentException e) {
      throw invalid("SAML encrypted assertion cipher text is not valid Base64", e);
    }
  }

  private Element requireSingleChild(Element parent, String ns, String localName)
      throws PSSsoSamlException {
    List<Element> found = childElements(parent, ns, localName);
    if (found.size() != 1) {
      throw invalid("SAML EncryptedAssertion structure is malformed");
    }
    return found.get(0);
  }

  /** Reject element children outside the expected set (no smuggled sibling elements). */
  private void rejectUnexpectedChildren(Element parent, Set<Element> allowed)
      throws PSSsoSamlException {
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE && !allowed.contains(child)) {
        throw invalid("SAML EncryptedAssertion structure is malformed");
      }
    }
  }

  private static List<Element> childElements(Element parent, String ns, String localName) {
    List<Element> out = new ArrayList<>();
    if (parent == null) {
      return out;
    }
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        Element element = (Element) child;
        if (ns.equals(element.getNamespaceURI()) && localName.equals(element.getLocalName())) {
          out.add(element);
        }
      }
    }
    return out;
  }

  private static PSSsoSamlException invalid(String message) {
    return new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, message);
  }

  private static PSSsoSamlException invalid(String message, Throwable cause) {
    return new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, message, cause);
  }
}
