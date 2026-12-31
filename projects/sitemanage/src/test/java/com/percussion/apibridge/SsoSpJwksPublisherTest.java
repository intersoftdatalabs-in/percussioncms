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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyType;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.util.Base64URL;
import com.nimbusds.jwt.SignedJWT;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Set;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Public SP key publication (#9512): JWKS/PEM derived from the signing certificate only, RSA and
 * EC, with the published {@code kid} matching the client-assertion signer and assertions
 * verifying against the published key (the IdP registration acceptance proof).
 */
@Tag("UnitTest")
class SsoSpJwksPublisherTest {

  private static final String CLIENT_ID = "percussion-qa";
  private static final String TOKEN_ENDPOINT = "https://idp.example.com/oauth2/token";
  private static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

  private static final Set<String> PRIVATE_PARAMETERS =
      Set.of("d", "p", "q", "dp", "dq", "qi", "k", "oth");

  private static String pem(String label, byte[] der) {
    String body = Base64.getMimeEncoder(64, new byte[] {'\n'}).encodeToString(der);
    return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----";
  }

  private static JWK singlePublishedKey(String jwksJson) throws Exception {
    JWKSet set = JWKSet.parse(jwksJson);
    assertEquals(1, set.getKeys().size(), "JWKS must publish exactly the SP signing key");
    return set.getKeys().get(0);
  }

  private static void assertNoPrivateParameters(String jwksJson) {
    for (String param : PRIVATE_PARAMETERS) {
      assertFalse(
          jwksJson.contains("\"" + param + "\""),
          "JWKS must never carry private parameter " + param + ": " + jwksJson);
    }
  }

  @Test
  void rsaCertificatePublishesVerifiableRs256JwksWithSignerKid() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();

    String jwksJson = SsoSpJwksPublisher.buildJwksJson(material.certificatePem());

    assertNoPrivateParameters(jwksJson);
    JWK published = singlePublishedKey(jwksJson);
    assertEquals(KeyType.RSA, published.getKeyType());
    assertEquals(KeyUse.SIGNATURE, published.getKeyUse());
    assertEquals(JWSAlgorithm.RS256.getName(), published.getAlgorithm().getName());
    X509Certificate cert = SamlSpSigner.parseX509Certificate(material.certificatePem());
    String expectedKid =
        new RSAKey.Builder((RSAPublicKey) cert.getPublicKey()).build().computeThumbprint().toString();
    assertEquals(expectedKid, published.getKeyID());
    // Public parameters match the certificate key exactly.
    RSAKey rsa = (RSAKey) published;
    assertEquals(((RSAPublicKey) cert.getPublicKey()).getModulus(), rsa.getModulus().decodeToBigInteger());
    assertEquals(
        ((RSAPublicKey) cert.getPublicKey()).getPublicExponent(),
        rsa.getPublicExponent().decodeToBigInteger());
    // X.509 chain + thumbprints mirror the assertion header material.
    assertEquals(1, rsa.getX509CertChain().size());
    assertTrue(
        java.util.Arrays.equals(cert.getEncoded(), rsa.getX509CertChain().get(0).decode()));
    assertEquals(
        Base64URL.encode(MessageDigest.getInstance("SHA-1").digest(cert.getEncoded())),
        rsa.getX509CertThumbprint());
    assertEquals(
        Base64URL.encode(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())),
        rsa.getX509CertSHA256Thumbprint());
    // Acceptance: an assertion signed by the SP key verifies against the published JWK alone.
    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, material.certificatePem(), material.privateKeyPkcs8Pem(), NOW);
    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(published.getKeyID(), jwt.getHeader().getKeyID());
    assertTrue(jwt.verify(new RSASSAVerifier(rsa)));
  }

  @Test
  void ecCertificatePublishesVerifiableEs256JwksWithSignerKid() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    KeyPair pair = generator.generateKeyPair();
    X500Name name = new X500Name("CN=Percussion OIDC Test Client");
    BigInteger serial = new BigInteger(64, new SecureRandom()).abs().add(BigInteger.ONE);
    Date notBefore = new Date(System.currentTimeMillis() - 3_600_000L);
    Date notAfter = new Date(System.currentTimeMillis() + 86_400_000L);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(name, serial, notBefore, notAfter, name, pair.getPublic());
    ContentSigner signer = new JcaContentSignerBuilder("SHA256withECDSA").build(pair.getPrivate());
    X509Certificate cert = new JcaX509CertificateConverter().getCertificate(builder.build(signer));
    String certPem = pem("CERTIFICATE", cert.getEncoded());
    String keyPem = pem("PRIVATE KEY", pair.getPrivate().getEncoded());

    String jwksJson = SsoSpJwksPublisher.buildJwksJson(certPem);

    assertNoPrivateParameters(jwksJson);
    JWK published = singlePublishedKey(jwksJson);
    assertEquals(KeyType.EC, published.getKeyType());
    assertEquals(KeyUse.SIGNATURE, published.getKeyUse());
    assertEquals(JWSAlgorithm.ES256.getName(), published.getAlgorithm().getName());
    ECPublicKey publicKey = (ECPublicKey) cert.getPublicKey();
    String expectedKid =
        new ECKey.Builder(Curve.forECParameterSpec(publicKey.getParams()), publicKey)
            .build()
            .computeThumbprint()
            .toString();
    assertEquals(expectedKid, published.getKeyID());
    ECKey ec = (ECKey) published;
    assertEquals(Curve.P_256, ec.getCurve());
    assertEquals(publicKey.getW().getAffineX(), ec.getX().decodeToBigInteger());
    assertEquals(publicKey.getW().getAffineY(), ec.getY().decodeToBigInteger());
    assertEquals(1, ec.getX509CertChain().size());
    assertNotNull(ec.getX509CertSHA256Thumbprint());
    // Acceptance: the ES256 assertion verifies against the published JWK alone.
    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, certPem, keyPem, NOW);
    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(JWSAlgorithm.ES256, jwt.getHeader().getAlgorithm());
    assertEquals(published.getKeyID(), jwt.getHeader().getKeyID());
    assertTrue(jwt.verify(new ECDSAVerifier(ec)));
  }

  @Test
  void certificatePemIsCanonicallyWrappedAndRoundTrips() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();

    String pem = SsoSpJwksPublisher.buildCertificatePem(material.certificatePem());

    assertTrue(pem.startsWith("-----BEGIN CERTIFICATE-----\n"), pem);
    assertTrue(pem.endsWith("-----END CERTIFICATE-----\n"), pem);
    for (String line : pem.split("\n")) {
      assertTrue(line.length() <= 64, "PEM line exceeds 64 columns: " + line);
    }
    X509Certificate original = SamlSpSigner.parseX509Certificate(material.certificatePem());
    X509Certificate roundTripped = SamlSpSigner.parseX509Certificate(pem);
    assertEquals(original.getEncoded()[0], roundTripped.getEncoded()[0]);
    assertEquals(
        Base64.getEncoder().encodeToString(original.getEncoded()),
        Base64.getEncoder().encodeToString(roundTripped.getEncoded()));
    // Bare base64 input (no PEM armor) publishes identically.
    String bareBase64 = Base64.getEncoder().encodeToString(original.getEncoded());
    assertEquals(pem, SsoSpJwksPublisher.buildCertificatePem(bareBase64));
  }

  // ---------------------------------------------------------- staged secondary rollover (#9659)

  @Test
  void secondaryCertificatePublishesBothKeysWithDistinctKids() throws Exception {
    KeyMaterial primary = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial secondary = SsoSamlTestSupport.newKeyMaterial();

    String jwksJson =
        SsoSpJwksPublisher.buildJwksJson(primary.certificatePem(), secondary.certificatePem());

    assertNoPrivateParameters(jwksJson);
    JWKSet set = JWKSet.parse(jwksJson);
    assertEquals(2, set.getKeys().size(), "JWKS must publish primary and staged secondary keys");
    // Primary first, secondary second (rollover publication order), distinct thumbprint kids.
    for (int i = 0; i < 2; i++) {
      String certPem = i == 0 ? primary.certificatePem() : secondary.certificatePem();
      X509Certificate cert = SamlSpSigner.parseX509Certificate(certPem);
      String expectedKid =
          new RSAKey.Builder((RSAPublicKey) cert.getPublicKey())
              .build()
              .computeThumbprint()
              .toString();
      JWK published = set.getKeys().get(i);
      assertEquals(expectedKid, published.getKeyID(), "key " + i + " kid must be its thumbprint");
      assertEquals(KeyUse.SIGNATURE, published.getKeyUse());
      assertEquals(JWSAlgorithm.RS256.getName(), published.getAlgorithm().getName());
      assertTrue(
          java.util.Arrays.equals(
              cert.getEncoded(), ((RSAKey) published).getX509CertChain().get(0).decode()));
    }
    assertFalse(
        set.getKeys().get(0).getKeyID().equals(set.getKeys().get(1).getKeyID()),
        "primary and secondary kids must be distinct");
    // The staged secondary assertion verifies against the published secondary key alone: the
    // IdP can trust the new key before promotion, while the signer still uses the primary.
    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID,
            TOKEN_ENDPOINT,
            secondary.certificatePem(),
            secondary.privateKeyPkcs8Pem(),
            NOW);
    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(set.getKeys().get(1).getKeyID(), jwt.getHeader().getKeyID());
    assertTrue(jwt.verify(new RSASSAVerifier((RSAKey) set.getKeys().get(1))));
  }

  @Test
  void identicalSecondaryCertificateIsDeduplicated() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();

    String jwksJson =
        SsoSpJwksPublisher.buildJwksJson(material.certificatePem(), material.certificatePem());

    assertEquals(1, JWKSet.parse(jwksJson).getKeys().size());
    // Blank secondary (either spelling) is the historical single-key document.
    assertEquals(
        SsoSpJwksPublisher.buildJwksJson(material.certificatePem()),
        SsoSpJwksPublisher.buildJwksJson(material.certificatePem(), "   "));
    assertEquals(
        SsoSpJwksPublisher.buildJwksJson(material.certificatePem()),
        SsoSpJwksPublisher.buildJwksJson(material.certificatePem(), null));
  }

  @Test
  void malformedSecondaryCertificateFailsClosedWithoutMaterialEcho() throws Exception {
    KeyMaterial primary = SsoSamlTestSupport.newKeyMaterial();
    IllegalArgumentException malformed =
        assertThrows(
            IllegalArgumentException.class,
            () -> SsoSpJwksPublisher.buildJwksJson(primary.certificatePem(), "not-a-certificate"));
    assertFalse(malformed.getMessage().contains("not-a-certificate"));
  }

  @Test
  void blankOrMalformedCertificateFailsClosedWithoutMaterialEcho() {
    assertThrows(IllegalArgumentException.class, () -> SsoSpJwksPublisher.buildJwksJson(""));
    assertThrows(IllegalArgumentException.class, () -> SsoSpJwksPublisher.buildJwksJson("   "));
    assertThrows(IllegalArgumentException.class, () -> SsoSpJwksPublisher.buildJwksJson(null));
    IllegalArgumentException malformed =
        assertThrows(
            IllegalArgumentException.class,
            () -> SsoSpJwksPublisher.buildJwksJson("not-a-certificate"));
    assertFalse(malformed.getMessage().contains("not-a-certificate"));
    assertThrows(
        IllegalArgumentException.class, () -> SsoSpJwksPublisher.buildCertificatePem(""));
    assertThrows(
        IllegalArgumentException.class, () -> SsoSpJwksPublisher.buildCertificatePem("not-a-certificate"));
  }
}
