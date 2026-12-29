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
import java.io.ByteArrayInputStream;
import java.io.StringWriter;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;
import java.util.List;
import javax.xml.crypto.dsig.CanonicalizationMethod;
import javax.xml.crypto.dsig.DigestMethod;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMSignContext;
import javax.xml.crypto.dsig.spec.C14NMethodParameterSpec;
import javax.xml.crypto.dsig.spec.TransformParameterSpec;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;

/**
 * SAML 2.0 Service Provider request signer (#9078, parent #8977 Track A).
 *
 * <p>Signs SP-initiated messages with the provider's configured SP signing certificate and
 * private key using JDK cryptography only:
 *
 * <ul>
 *   <li>HTTP-Redirect binding: query-string signature per SAML Bindings §3.4.4.1
 *       ({@code SigAlg} + {@code Signature} appended over the exact query string bytes).
 *   <li>HTTP-POST binding: enveloped XML signature over the AuthnRequest/LogoutRequest element
 *       with the SP certificate embedded in {@code ds:KeyInfo}.
 * </ul>
 *
 * <p>Supported private key encodings: PKCS#8 PEM/base64 ({@code BEGIN PRIVATE KEY}) and
 * PKCS#1 RSA PEM/base64 ({@code BEGIN RSA PRIVATE KEY}). The key must match the configured
 * certificate's public key; a mismatch is rejected before any message is signed.
 */
final class SamlSpSigner {

  /** SAML 2.0 SigAlg URI for RSA-SHA256 redirect signatures. */
  static final String SIGALG_RSA_SHA256 =
      "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";

  /** SAML 2.0 SigAlg URI for ECDSA-SHA256 redirect signatures. */
  static final String SIGALG_ECDSA_SHA256 =
      "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";

  private static final String PKCS1_LABEL = "RSA PRIVATE KEY";
  private static final String SEC1_LABEL = "EC PRIVATE KEY";

  private static final byte[] RSA_ALGORITHM_IDENTIFIER = {
    0x30, 0x0d, 0x06, 0x09, 0x2a, (byte) 0x86, 0x48, (byte) 0x86,
    (byte) 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00
  };

  private final PrivateKey privateKey;
  private final X509Certificate certificate;
  private final String redirectSigAlgUri;
  private final String jcaSignatureAlgorithm;
  private final String xmlSignatureMethodUri;

  private SamlSpSigner(
      PrivateKey privateKey,
      X509Certificate certificate,
      String redirectSigAlgUri,
      String jcaSignatureAlgorithm,
      String xmlSignatureMethodUri) {
    this.privateKey = privateKey;
    this.certificate = certificate;
    this.redirectSigAlgUri = redirectSigAlgUri;
    this.jcaSignatureAlgorithm = jcaSignatureAlgorithm;
    this.xmlSignatureMethodUri = xmlSignatureMethodUri;
  }

  /**
   * Resolve a signer for one provider configuration, returning {@code null} when no SP signing
   * pair is configured. Throws when a signing pair is configured but unusable (fail closed).
   */
  static SamlSpSigner resolveForProvider(SsoIdpConfig cfg, SsoIdpConfigAdaptor configAdaptor) {
    if (cfg == null) {
      return null;
    }
    boolean hasCert = StringUtils.isNotBlank(cfg.getSigningCertificate());
    boolean hasKey = Boolean.TRUE.equals(cfg.getSigningPrivateKeyConfigured());
    if (!hasCert && !hasKey) {
      return null;
    }
    if (!hasCert || !hasKey) {
      throw new IllegalArgumentException(
          "SP signing certificate and private key must both be configured");
    }
    if (configAdaptor == null) {
      throw new IllegalArgumentException("SP signing key store is unavailable");
    }
    SsoIdpConfigAdaptor.SsoSecrets secrets;
    try {
      secrets = configAdaptor.decryptSecrets(cfg.getId()).orElse(null);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("SP signing private key is unavailable", e);
    }
    if (secrets == null || StringUtils.isBlank(secrets.signingPrivateKey())) {
      throw new IllegalArgumentException("SP signing private key is unavailable");
    }
    return create(cfg.getSigningCertificate(), secrets.signingPrivateKey());
  }

  /**
   * Create a signer from the configured SP certificate and private key.
   *
   * @throws IllegalArgumentException when either value is missing/malformed, the key type is
   *     unsupported, or the key does not match the certificate
   */
  static SamlSpSigner create(String certificateRaw, String privateKeyRaw) {
    if (StringUtils.isBlank(certificateRaw) || StringUtils.isBlank(privateKeyRaw)) {
      throw new IllegalArgumentException(
          "SP signing certificate and private key are both required");
    }
    X509Certificate cert = parseX509Certificate(certificateRaw);
    PrivateKey key = parsePrivateKey(privateKeyRaw);
    PublicKey publicKey = cert.getPublicKey();
    if (publicKey == null) {
      throw new IllegalArgumentException("SP signing certificate has no public key");
    }
    String sigAlg;
    String jcaAlg;
    String xmlMethod;
    if (publicKey instanceof RSAPublicKey && key instanceof RSAPrivateKey) {
      sigAlg = SIGALG_RSA_SHA256;
      jcaAlg = "SHA256withRSA";
      xmlMethod = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
    } else if (publicKey instanceof ECPublicKey && key instanceof ECPrivateKey) {
      sigAlg = SIGALG_ECDSA_SHA256;
      jcaAlg = "SHA256withECDSA";
      xmlMethod = "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256";
    } else {
      throw new IllegalArgumentException(
          "SP signing private key does not match SP signing certificate");
    }
    verifyKeyMatchesCertificate(key, publicKey, jcaAlg);
    return new SamlSpSigner(key, cert, sigAlg, jcaAlg, xmlMethod);
  }

  /** Redirect-binding SigAlg URI for this key pair. */
  String redirectSigAlgUri() {
    return redirectSigAlgUri;
  }

  /** Validated SP signing private key (already proven to match {@link #certificate()}). */
  PrivateKey privateKey() {
    return privateKey;
  }

  /** SP signing certificate whose public key matches {@link #privateKey()}. */
  X509Certificate certificate() {
    return certificate;
  }

  /**
   * Sign a redirect-binding query string per SAML Bindings §3.4.4.1 and return the full query
   * with {@code SigAlg} and {@code Signature} appended.
   *
   * @param queryWithoutSignature already URL-encoded {@code SAMLRequest=..&RelayState=..}
   */
  String appendRedirectSignature(String queryWithoutSignature) {
    String signedInput =
        queryWithoutSignature + "&SigAlg=" + urlEncode(redirectSigAlgUri);
    byte[] signatureBytes;
    try {
      Signature signer = Signature.getInstance(jcaSignatureAlgorithm);
      signer.initSign(privateKey);
      signer.update(signedInput.getBytes(StandardCharsets.US_ASCII));
      signatureBytes = signer.sign();
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException("SP redirect signature failed", e);
    }
    return signedInput + "&Signature=" + urlEncode(Base64.getEncoder().encodeToString(signatureBytes));
  }

  /**
   * Sign an AuthnRequest (or LogoutRequest, POST-binding SLO #9219 follow-up) XML document with
   * an enveloped XML signature over the request element and return the serialized signed XML.
   * The signature is inserted after {@code Issuer} to satisfy the request schema order (both
   * elements carry {@code Issuer} first).
   */
  String signAuthnRequestXml(String authnRequestXml) {
    if (StringUtils.isBlank(authnRequestXml)) {
      throw new IllegalArgumentException("SAML request XML is required");
    }
    try {
      DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
      factory.setNamespaceAware(true);
      factory.setFeature(javax.xml.XMLConstants.FEATURE_SECURE_PROCESSING, true);
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
      factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
      factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
      factory.setXIncludeAware(false);
      factory.setExpandEntityReferences(false);
      try {
        factory.setAttribute(javax.xml.XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(javax.xml.XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
      } catch (IllegalArgumentException ignored) {
        // Alternate parser implementations may not support these attributes.
      }
      Document doc =
          factory
              .newDocumentBuilder()
              .parse(
                  new org.xml.sax.InputSource(
                      new java.io.StringReader(authnRequestXml)));
      Element root = doc.getDocumentElement();
      String requestId = StringUtils.trimToEmpty(root.getAttribute("ID"));
      if (!"AuthnRequest".equals(root.getLocalName())
          && !"LogoutRequest".equals(root.getLocalName())) {
        throw new IllegalArgumentException("SAML request element is not AuthnRequest/LogoutRequest");
      }
      if (requestId.isEmpty()) {
        throw new IllegalArgumentException("SAML request has no ID");
      }
      Node nextSibling = signatureInsertionPoint(root);

      XMLSignatureFactory sigFactory = XMLSignatureFactory.getInstance("DOM");
      Reference reference =
          sigFactory.newReference(
              "#" + requestId,
              sigFactory.newDigestMethod(DigestMethod.SHA256, null),
              List.of(
                  sigFactory.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null),
                  sigFactory.newTransform(
                      CanonicalizationMethod.EXCLUSIVE, (TransformParameterSpec) null)),
              null,
              null);
      SignedInfo signedInfo =
          sigFactory.newSignedInfo(
              sigFactory.newCanonicalizationMethod(
                  CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
              sigFactory.newSignatureMethod(xmlSignatureMethodUri, null),
              List.of(reference));
      javax.xml.crypto.dsig.keyinfo.KeyInfoFactory keyInfoFactory =
          sigFactory.getKeyInfoFactory();
      javax.xml.crypto.dsig.keyinfo.KeyInfo keyInfo =
          keyInfoFactory.newKeyInfo(
              List.of(keyInfoFactory.newX509Data(List.of(certificate))));
      XMLSignature signature = sigFactory.newXMLSignature(signedInfo, keyInfo);
      DOMSignContext signContext =
          nextSibling == null
              ? new DOMSignContext(privateKey, root)
              : new DOMSignContext(privateKey, root, nextSibling);
      signContext.setDefaultNamespacePrefix("ds");
      signContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
      signContext.setIdAttributeNS(root, null, "ID");
      signature.sign(signContext);
      return serialize(doc);
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException("SP SAML request XML signing failed", e);
    }
  }

  /** Signature goes right after saml:Issuer (AuthnRequest schema order). */
  private static Node signatureInsertionPoint(Element root) {
    for (Node child = root.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE
          && "Issuer".equals(child.getLocalName())) {
        return child.getNextSibling();
      }
    }
    return root.getFirstChild();
  }

  private static String serialize(Document doc) throws Exception {
    TransformerFactory transformerFactory = TransformerFactory.newInstance();
    Transformer transformer = transformerFactory.newTransformer();
    transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "no");
    transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
    transformer.setOutputProperty(OutputKeys.INDENT, "no");
    StringWriter writer = new StringWriter();
    transformer.transform(new DOMSource(doc), new StreamResult(writer));
    return writer.toString();
  }

  private static void verifyKeyMatchesCertificate(
      PrivateKey key, PublicKey publicKey, String jcaAlg) {
    try {
      byte[] probe = "percussion-saml-sp-signing-check".getBytes(StandardCharsets.US_ASCII);
      Signature signer = Signature.getInstance(jcaAlg);
      signer.initSign(key);
      signer.update(probe);
      byte[] signature = signer.sign();
      Signature verifier = Signature.getInstance(jcaAlg);
      verifier.initVerify(publicKey);
      verifier.update(probe);
      if (!verifier.verify(signature)) {
        throw new IllegalArgumentException(
            "SP signing private key does not match SP signing certificate");
      }
    } catch (GeneralSecurityException e) {
      throw new IllegalArgumentException(
          "SP signing private key does not match SP signing certificate", e);
    }
  }

  /**
   * Parse a PKCS#8 (PEM/base64) or PKCS#1 RSA (PEM/base64) private key. Package-visible so the
   * SP encryption-key resolver ({@code SamlAssertionDecryptor}, #9272) reuses the exact encodings
   * the signer accepts instead of growing a second parser.
   */
  static PrivateKey parsePrivateKey(String raw) {
    String trimmed = raw.trim();
    boolean pkcs1Header = trimmed.contains(PKCS1_LABEL);
    boolean sec1Header = trimmed.contains(SEC1_LABEL);
    if (sec1Header) {
      throw new IllegalArgumentException(
          "EC SEC1 private keys are not supported; convert the key to PKCS#8");
    }
    byte[] der = decodePemOrBase64(trimmed);
    if (pkcs1Header) {
      return privateKeyFromPkcs1Rsa(der);
    }
    try {
      return KeyFactory.getInstance("RSA")
          .generatePrivate(new PKCS8EncodedKeySpec(der));
    } catch (GeneralSecurityException ignored) {
      // try EC PKCS#8 next
    }
    try {
      return KeyFactory.getInstance("EC")
          .generatePrivate(new PKCS8EncodedKeySpec(der));
    } catch (GeneralSecurityException ignored) {
      // try bare-base64 PKCS#1 RSA last
    }
    try {
      return privateKeyFromPkcs1Rsa(der);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(
          "SP signing private key is not a supported PKCS#8 or PKCS#1 RSA key");
    }
  }

  private static PrivateKey privateKeyFromPkcs1Rsa(byte[] pkcs1Der) {
    byte[] pkcs8 = wrapRsaPkcs1InPkcs8(pkcs1Der);
    try {
      return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
    } catch (GeneralSecurityException e) {
      throw new IllegalArgumentException("SP signing RSA private key is malformed", e);
    }
  }

  /** DER wrap PKCS#1 RSAPrivateKey into PKCS#8 PrivateKeyInfo. */
  private static byte[] wrapRsaPkcs1InPkcs8(byte[] pkcs1Der) {
    byte[] version = new byte[] {0x02, 0x01, 0x00};
    byte[] octetString = derTag(0x04, pkcs1Der);
    byte[] inner = concat(version, RSA_ALGORITHM_IDENTIFIER, octetString);
    return derTag(0x30, inner);
  }

  private static byte[] derTag(int tag, byte[] content) {
    byte[] length = derLength(content.length);
    byte[] out = new byte[1 + length.length + content.length];
    out[0] = (byte) tag;
    System.arraycopy(length, 0, out, 1, length.length);
    System.arraycopy(content, 0, out, 1 + length.length, content.length);
    return out;
  }

  private static byte[] derLength(int length) {
    if (length < 0x80) {
      return new byte[] {(byte) length};
    }
    int count = 0;
    int value = length;
    byte[] stack = new byte[4];
    while (value > 0) {
      stack[count++] = (byte) (value & 0xff);
      value >>>= 8;
    }
    byte[] out = new byte[1 + count];
    out[0] = (byte) (0x80 | count);
    for (int i = 0; i < count; i++) {
      out[1 + i] = stack[count - 1 - i];
    }
    return out;
  }

  private static byte[] concat(byte[]... arrays) {
    int total = 0;
    for (byte[] array : arrays) {
      total += array.length;
    }
    byte[] out = new byte[total];
    int offset = 0;
    for (byte[] array : arrays) {
      System.arraycopy(array, 0, out, offset, array.length);
      offset += array.length;
    }
    return out;
  }

  private static byte[] decodePemOrBase64(String raw) {
    StringBuilder body = new StringBuilder(raw.length());
    for (String line : raw.split("\\r?\\n")) {
      String trimmed = line.trim();
      if (trimmed.isEmpty() || trimmed.startsWith("-----")) {
        continue;
      }
      body.append(trimmed);
    }
    if (body.length() == 0) {
      throw new IllegalArgumentException("SP signing key material is empty");
    }
    try {
      return Base64.getDecoder().decode(body.toString());
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("SP signing key material is not valid Base64", e);
    }
  }

  /** Parse an X.509 certificate from PEM or Base64 text. */
  static X509Certificate parseX509Certificate(String raw) {
    if (raw == null || raw.isBlank()) {
      throw new IllegalArgumentException("X.509 certificate is empty");
    }
    String normalized =
        raw.replace("-----BEGIN CERTIFICATE-----", "")
            .replace("-----END CERTIFICATE-----", "")
            .replaceAll("\\s+", "");
    if (normalized.isEmpty()) {
      throw new IllegalArgumentException("X.509 certificate is empty");
    }
    byte[] der;
    try {
      der = Base64.getDecoder().decode(normalized);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("X.509 certificate is not valid Base64", e);
    }
    try {
      CertificateFactory factory = CertificateFactory.getInstance("X.509");
      X509Certificate cert =
          (X509Certificate)
              factory.generateCertificate(new ByteArrayInputStream(der));
      if (cert == null) {
        throw new IllegalArgumentException("X.509 certificate could not be parsed");
      }
      return cert;
    } catch (CertificateException e) {
      throw new IllegalArgumentException("X.509 certificate could not be parsed", e);
    }
  }

  private static String urlEncode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }
}
