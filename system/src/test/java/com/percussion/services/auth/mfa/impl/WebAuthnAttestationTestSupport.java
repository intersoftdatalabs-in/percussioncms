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
package com.percussion.services.auth.mfa.impl;

import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.DEROctetString;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.KeyUsage;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** Test-only X.509, keystore, and MDS BLOB fixtures for WebAuthn trust-anchor tests (#9436). */
final class WebAuthnAttestationTestSupport {

  static final String AAGUID_EXTENSION_OID = "1.3.6.1.4.1.45724.1.1.4";

  private static final ObjectMapper JSON = JsonMapper.builder().build();
  private static final AtomicLong SERIALS = new AtomicLong(1);

  private WebAuthnAttestationTestSupport() {}

  record CertificateMaterial(KeyPair keyPair, X509Certificate certificate) {}

  static KeyPair ecKeyPair() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    return generator.generateKeyPair();
  }

  static CertificateMaterial selfSignedCa(String cn) throws Exception {
    KeyPair keyPair = ecKeyPair();
    X500Name name = new X500Name("CN=" + cn);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(
            name, nextSerial(), notBefore(), notAfter(), name, keyPair.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(true));
    builder.addExtension(
        Extension.keyUsage,
        true,
        new KeyUsage(KeyUsage.keyCertSign | KeyUsage.cRLSign));
    return sign(builder, keyPair);
  }

  static CertificateMaterial signedAttestationCertificate(
      CertificateMaterial issuer, String cn, java.util.UUID aaguid) throws Exception {
    KeyPair keyPair = ecKeyPair();
    X500Name issuerName = new X500Name(issuer.certificate().getSubjectX500Principal().getName());
    X500Name subject =
        new X500Name(
            "C=US,O=Percussion Test,OU=Authenticator Attestation,CN=" + cn);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(
            issuerName, nextSerial(), notBefore(), notAfter(), subject, keyPair.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
    builder.addExtension(
        new ASN1ObjectIdentifier(AAGUID_EXTENSION_OID),
        false,
        new DEROctetString(aaguidBytes(aaguid)));
    return sign(builder, keyPair, issuer.keyPair());
  }

  static CertificateMaterial signedSignerCertificate(
      CertificateMaterial issuer, String cn) throws Exception {
    KeyPair keyPair = ecKeyPair();
    X500Name issuerName = new X500Name(issuer.certificate().getSubjectX500Principal().getName());
    X500Name subject = new X500Name("CN=" + cn);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(
            issuerName, nextSerial(), notBefore(), notAfter(), subject, keyPair.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
    builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature));
    return sign(builder, keyPair, issuer.keyPair());
  }

  static void writeKeystore(
      Path path, String type, String password, Map<String, X509Certificate> certs)
      throws Exception {
    KeyStore keyStore = KeyStore.getInstance(type);
    keyStore.load(null, null);
    for (Map.Entry<String, X509Certificate> entry : certs.entrySet()) {
      keyStore.setCertificateEntry(entry.getKey(), entry.getValue());
    }
    try (OutputStream out = Files.newOutputStream(path)) {
      keyStore.store(out, password.toCharArray());
    }
  }

  static void writeCertificatePem(Path path, X509Certificate certificate) throws Exception {
    String base64 =
        Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII))
            .encodeToString(certificate.getEncoded());
    String pem =
        "-----BEGIN CERTIFICATE-----\n" + base64 + "\n-----END CERTIFICATE-----\n";
    Files.writeString(path, pem, StandardCharsets.US_ASCII);
  }

  static String certificateBase64Der(X509Certificate certificate) throws Exception {
    return Base64.getEncoder().encodeToString(certificate.getEncoded());
  }

  /**
   * Builds a signed MDS metadata BLOB (compact JWS) whose entries map {@code aaguid} to the
   * supplied attestation root certificates.
   */
  static byte[] mdsBlob(
      CertificateMaterial jwsSigner,
      Map<String, List<X509Certificate>> rootsByAaguid,
      boolean corruptSignature)
      throws Exception {
    return mdsBlob(jwsSigner, rootsByAaguid, corruptSignature, defaultNextUpdate(), Map.of());
  }

  static byte[] mdsBlob(
      CertificateMaterial jwsSigner,
      Map<String, List<X509Certificate>> rootsByAaguid,
      boolean corruptSignature,
      String nextUpdate)
      throws Exception {
    return mdsBlob(jwsSigner, rootsByAaguid, corruptSignature, nextUpdate, Map.of());
  }

  static byte[] mdsBlob(
      CertificateMaterial jwsSigner,
      Map<String, List<X509Certificate>> rootsByAaguid,
      boolean corruptSignature,
      String nextUpdate,
      Map<String, List<Map<String, Object>>> statusReportsByAaguid)
      throws Exception {
    return mdsBlob(
        jwsSigner, rootsByAaguid, corruptSignature, nextUpdate, statusReportsByAaguid, 1L);
  }

  static byte[] mdsBlob(
      CertificateMaterial jwsSigner,
      Map<String, List<X509Certificate>> rootsByAaguid,
      boolean corruptSignature,
      String nextUpdate,
      Map<String, List<Map<String, Object>>> statusReportsByAaguid,
      long sequenceNumber)
      throws Exception {
    String x5c = certificateBase64Der(jwsSigner.certificate());
    String headerJson =
        JSON.writeValueAsString(Map.of("alg", "ES256", "x5c", List.of(x5c)));
    Map<String, Object> entries = new java.util.LinkedHashMap<>();
    for (Map.Entry<String, List<X509Certificate>> entry : rootsByAaguid.entrySet()) {
      List<String> roots = new java.util.ArrayList<>();
      for (X509Certificate root : entry.getValue()) {
        roots.add(certificateBase64Der(root));
      }
      Map<String, Object> entryMap = new java.util.LinkedHashMap<>();
      entryMap.put(
          "metadataStatement",
          Map.of("aaguid", entry.getKey(), "attestationRootCertificates", roots));
      List<Map<String, Object>> statusReports = statusReportsByAaguid.get(entry.getKey());
      if (statusReports != null) {
        entryMap.put("statusReports", statusReports);
      }
      entries.put(entry.getKey(), entryMap);
    }
    Map<String, Object> payload = new java.util.LinkedHashMap<>();
    payload.put("no", sequenceNumber);
    payload.put("nextUpdate", nextUpdate);
    payload.put("entries", entries);
    String payloadJson = JSON.writeValueAsString(payload);
    String headerPart = base64Url(headerJson.getBytes(StandardCharsets.UTF_8));
    String payloadPart = base64Url(payloadJson.getBytes(StandardCharsets.UTF_8));
    String signingInput = headerPart + "." + payloadPart;
    Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
    signature.initSign(jwsSigner.keyPair().getPrivate());
    signature.update(signingInput.getBytes(StandardCharsets.US_ASCII));
    byte[] sig = signature.sign();
    if (corruptSignature) {
      sig[sig.length - 1] ^= 0x55;
    }
    return (signingInput + "." + base64Url(sig)).getBytes(StandardCharsets.US_ASCII);
  }

  static String defaultNextUpdate() {
    return Instant.now().plusSeconds(86_400).toString();
  }

  static byte[] aaguidBytes(java.util.UUID aaguid) {
    java.nio.ByteBuffer buffer = java.nio.ByteBuffer.allocate(16);
    buffer.putLong(aaguid.getMostSignificantBits());
    buffer.putLong(aaguid.getLeastSignificantBits());
    return buffer.array();
  }

  private static CertificateMaterial sign(JcaX509v3CertificateBuilder builder, KeyPair keyPair)
      throws Exception {
    return sign(builder, keyPair, keyPair);
  }

  private static CertificateMaterial sign(
      JcaX509v3CertificateBuilder builder, KeyPair subjectKeyPair, KeyPair issuerKeyPair)
      throws Exception {
    ContentSigner signer =
        new JcaContentSignerBuilder("SHA256withECDSA").build(issuerKeyPair.getPrivate());
    X509Certificate cert =
        new JcaX509CertificateConverter().getCertificate(builder.build(signer));
    return new CertificateMaterial(subjectKeyPair, cert);
  }

  private static BigInteger nextSerial() {
    return BigInteger.valueOf(SERIALS.getAndIncrement());
  }

  private static Date notBefore() {
    return Date.from(Instant.now().minusSeconds(3600));
  }

  private static Date notAfter() {
    return Date.from(Instant.now().plusSeconds(86_400));
  }

  private static String base64Url(byte[] value) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
  }
}
