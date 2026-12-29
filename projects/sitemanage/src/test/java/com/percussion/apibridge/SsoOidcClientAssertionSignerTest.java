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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.SignedJWT;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Tag;

/**
 * RFC 7523 {@code private_key_jwt} client-assertion signing (#9361): claim shape, algorithm/key
 * selection for RSA and EC pairs, thumbprint {@code kid}, and fail-closed key defects.
 */
@Tag("UnitTest")
class SsoOidcClientAssertionSignerTest {

  private static final String CLIENT_ID = "percussion-qa";
  private static final String TOKEN_ENDPOINT = "https://idp.example.com/oauth2/token";
  private static final Instant NOW = Instant.parse("2026-12-28T12:00:00Z");

  private static String pem(String label, byte[] der) {
    String body = Base64.getMimeEncoder(64, new byte[] {'\n'}).encodeToString(der);
    return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----";
  }

  private static void assertStandardClaims(SignedJWT jwt) throws Exception {
    assertEquals(CLIENT_ID, jwt.getJWTClaimsSet().getIssuer());
    assertEquals(CLIENT_ID, jwt.getJWTClaimsSet().getSubject());
    assertEquals(TOKEN_ENDPOINT, jwt.getJWTClaimsSet().getAudience().iterator().next());
    assertNotNull(jwt.getJWTClaimsSet().getJWTID());
    assertEquals(Date.from(NOW), jwt.getJWTClaimsSet().getIssueTime());
    assertEquals(
        Date.from(NOW.plusSeconds(SsoOidcClientAssertionSigner.ASSERTION_LIFETIME_SECONDS)),
        jwt.getJWTClaimsSet().getExpirationTime());
  }

  @Test
  void rsaPairProducesVerifiableRs256AssertionWithThumbprintKid() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();

    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID,
            TOKEN_ENDPOINT,
            material.certificatePem(),
            material.privateKeyPkcs8Pem(),
            NOW);

    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(JWSAlgorithm.RS256, jwt.getHeader().getAlgorithm());
    assertStandardClaims(jwt);
    X509Certificate cert = SamlSpSigner.parseX509Certificate(material.certificatePem());
    String expectedKid =
        new RSAKey.Builder((RSAPublicKey) cert.getPublicKey()).build().computeThumbprint().toString();
    assertEquals(expectedKid, jwt.getHeader().getKeyID());
    // Certificate-upload registrations (Entra ID): the RFC 7515 X.509 thumbprint headers
    // identify the same certificate by SHA-1 (x5t) and SHA-256 (x5t#S256).
    assertEquals(
        com.nimbusds.jose.util.Base64URL.encode(
            java.security.MessageDigest.getInstance("SHA-1").digest(cert.getEncoded())),
        jwt.getHeader().getX509CertThumbprint());
    assertEquals(
        com.nimbusds.jose.util.Base64URL.encode(
            java.security.MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())),
        jwt.getHeader().getX509CertSHA256Thumbprint());
    assertTrue(jwt.verify(new RSASSAVerifier((RSAPublicKey) cert.getPublicKey())));
  }

  @Test
  void ecPairProducesVerifiableEs256AssertionWithThumbprintKid() throws Exception {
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
    X509Certificate cert =
        new JcaX509CertificateConverter().getCertificate(builder.build(signer));
    String certPem = pem("CERTIFICATE", cert.getEncoded());
    String keyPem = pem("PRIVATE KEY", pair.getPrivate().getEncoded());

    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, certPem, keyPem, NOW);

    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(JWSAlgorithm.ES256, jwt.getHeader().getAlgorithm());
    assertStandardClaims(jwt);
    ECPublicKey publicKey = (ECPublicKey) cert.getPublicKey();
    String expectedKid =
        new ECKey.Builder(Curve.forECParameterSpec(publicKey.getParams()), publicKey)
            .build()
            .computeThumbprint()
            .toString();
    assertEquals(expectedKid, jwt.getHeader().getKeyID());
    assertTrue(jwt.verify(new ECDSAVerifier(publicKey)));
  }

  @Test
  void barePrivateKeyWithoutCertificateSignsWithoutKid() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();

    String assertion =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, null, material.privateKeyPkcs8Pem(), NOW);

    SignedJWT jwt = SignedJWT.parse(assertion);
    assertEquals(JWSAlgorithm.RS256, jwt.getHeader().getAlgorithm());
    assertStandardClaims(jwt);
    assertEquals(null, jwt.getHeader().getKeyID());
    X509Certificate cert = SamlSpSigner.parseX509Certificate(material.certificatePem());
    assertTrue(jwt.verify(new RSASSAVerifier((RSAPublicKey) cert.getPublicKey())));
  }

  @Test
  void assertionsHaveUniqueJti() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    String first =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, material.certificatePem(), material.privateKeyPkcs8Pem(), NOW);
    String second =
        SsoOidcClientAssertionSigner.createClientAssertion(
            CLIENT_ID, TOKEN_ENDPOINT, material.certificatePem(), material.privateKeyPkcs8Pem(), NOW);
    assertTrue(
        !SignedJWT.parse(first).getJWTClaimsSet().getJWTID()
            .equals(SignedJWT.parse(second).getJWTClaimsSet().getJWTID()));
  }

  @Test
  void mismatchedPairAndMissingKeyFailClosed() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial other = SsoSamlTestSupport.newKeyMaterial();
    assertThrows(
        IllegalArgumentException.class,
        () ->
            SsoOidcClientAssertionSigner.createClientAssertion(
                CLIENT_ID,
                TOKEN_ENDPOINT,
                material.certificatePem(),
                other.privateKeyPkcs8Pem(),
                NOW));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            SsoOidcClientAssertionSigner.createClientAssertion(
                CLIENT_ID, TOKEN_ENDPOINT, material.certificatePem(), "", NOW));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            SsoOidcClientAssertionSigner.createClientAssertion(
                CLIENT_ID, TOKEN_ENDPOINT, null, "not-a-key", NOW));
    // Header constant sanity: the signer never embeds selectable JWS types beyond expectation.
    assertEquals(
        "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        SsoOidcClientAssertionSigner.CLIENT_ASSERTION_TYPE);
    JWSHeader header = SignedJWT.parse(
            SsoOidcClientAssertionSigner.createClientAssertion(
                CLIENT_ID, TOKEN_ENDPOINT, material.certificatePem(), material.privateKeyPkcs8Pem(), NOW))
        .getHeader();
    assertNotNull(header.getAlgorithm());
  }
}
