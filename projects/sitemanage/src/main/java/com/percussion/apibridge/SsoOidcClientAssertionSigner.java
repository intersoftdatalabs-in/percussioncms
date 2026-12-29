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

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.util.Base64URL;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.security.cert.CertificateEncodingException;
import java.security.cert.X509Certificate;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import org.apache.commons.lang3.StringUtils;

/**
 * OIDC {@code private_key_jwt} client-assertion signer (RFC 7523, #9361, parent #8977 Track A).
 *
 * <p>Builds the short-lived signed JWT presented as {@code client_assertion} at the token
 * endpoint instead of a shared {@code client_secret}: {@code iss} and {@code sub} are the OIDC
 * {@code client_id}, {@code aud} is the token-endpoint URL, plus a unique {@code jti} and
 * {@code iat}/{@code exp} (two-minute lifetime). The signing key is the provider's existing SP
 * signing keypair — the same write-only, {@code PSEncryptor}-encrypted material SAML request
 * signing uses ({@link SamlSpSigner}) — parsed and cross-checked against the configured
 * certificate when one is present, so a mismatched pair fails closed before any assertion is
 * sent. RSA keys sign {@code RS256}; EC keys sign {@code ES256}/{@code ES384}/{@code ES512} by
 * curve. When a certificate is configured the header carries its RFC 7638 thumbprint as {@code
 * kid} plus the X.509 certificate thumbprints ({@code x5t} SHA-1 and {@code x5t#S256} SHA-256)
 * so the IdP can select the registered key whether it matches on a JWK thumbprint or an uploaded
 * certificate. Key material is never logged or included in exception messages.
 */
final class SsoOidcClientAssertionSigner {

  /** RFC 7523 §3 client-assertion type value for JWT bearer assertions. */
  static final String CLIENT_ASSERTION_TYPE =
      "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

  /** Assertion lifetime: long enough for clock skew, short enough to bound replay impact. */
  static final long ASSERTION_LIFETIME_SECONDS = 120L;

  private SsoOidcClientAssertionSigner() {}

  /**
   * Sign a client assertion.
   *
   * @param clientId OIDC {@code client_id} (used for both {@code iss} and {@code sub})
   * @param tokenEndpoint token-endpoint URL (the {@code aud} claim)
   * @param signingCertificateRaw configured SP signing certificate (PEM/base64), or blank when
   *     only a bare private key is available
   * @param signingPrivateKeyRaw decrypted SP signing private key (PKCS#8 PEM/base64 or PKCS#1
   *     RSA PEM/base64, exactly as {@link SamlSpSigner} accepts)
   * @param now assertion issue time (injectable for tests)
   * @return compact serialized signed JWT
   * @throws IllegalArgumentException when the key material is missing, malformed, unsupported, or
   *     does not match the certificate
   */
  static String createClientAssertion(
      String clientId,
      String tokenEndpoint,
      String signingCertificateRaw,
      String signingPrivateKeyRaw,
      Instant now) {
    if (StringUtils.isBlank(clientId) || StringUtils.isBlank(tokenEndpoint)) {
      throw new IllegalArgumentException("clientId and token endpoint are required");
    }
    if (now == null) {
      throw new IllegalArgumentException("assertion time is required");
    }
    SigningMaterial material = resolveSigningMaterial(signingCertificateRaw, signingPrivateKeyRaw);
    PrivateKey privateKey = material.privateKey();
    JWSAlgorithm algorithm = algorithmFor(privateKey);
    String kid = thumbprintKid(material);

    JWTClaimsSet claims =
        new JWTClaimsSet.Builder()
            .issuer(clientId.trim())
            .subject(clientId.trim())
            .audience(tokenEndpoint.trim())
            .jwtID(UUID.randomUUID().toString())
            .issueTime(Date.from(now))
            .expirationTime(Date.from(now.plusSeconds(ASSERTION_LIFETIME_SECONDS)))
            .build();
    JWSHeader.Builder header = new JWSHeader.Builder(algorithm);
    if (kid != null) {
      header.keyID(kid);
    }
    X509Certificate certificate = material.certificate();
    if (certificate != null) {
      // Certificate-upload registrations (e.g. Microsoft Entra ID) identify the client key by
      // X.509 thumbprint rather than the RFC 7638 JWK thumbprint: publish both standard
      // certificate thumbprint headers (RFC 7515 §4.1.7/§4.1.8) alongside kid.
      try {
        byte[] der = certificate.getEncoded();
        header.x509CertThumbprint(Base64URL.encode(digest("SHA-1", der)));
        header.x509CertSHA256Thumbprint(Base64URL.encode(digest("SHA-256", der)));
      } catch (CertificateEncodingException e) {
        throw new IllegalArgumentException("signing certificate encoding failed", e);
      }
    }
    SignedJWT jwt = new SignedJWT(header.build(), claims);
    try {
      if (privateKey instanceof RSAPrivateKey) {
        jwt.sign(new RSASSASigner(privateKey));
      } else {
        jwt.sign(new ECDSASigner((ECPrivateKey) privateKey));
      }
    } catch (JOSEException e) {
      throw new IllegalArgumentException("client assertion signing failed", e);
    }
    return jwt.serialize();
  }

  /** Resolved signing key plus its certificate when one was configured (both halves validated). */
  private record SigningMaterial(PrivateKey privateKey, X509Certificate certificate) {}

  private static SigningMaterial resolveSigningMaterial(
      String signingCertificateRaw, String signingPrivateKeyRaw) {
    if (StringUtils.isNotBlank(signingCertificateRaw)) {
      // Reuse the SAML SP pair validation: parses both halves and proves the key matches the
      // certificate before anything is signed.
      SamlSpSigner pair = SamlSpSigner.create(signingCertificateRaw, signingPrivateKeyRaw);
      return new SigningMaterial(pair.privateKey(), pair.certificate());
    }
    if (StringUtils.isBlank(signingPrivateKeyRaw)) {
      throw new IllegalArgumentException("SP signing private key is required");
    }
    return new SigningMaterial(SamlSpSigner.parsePrivateKey(signingPrivateKeyRaw), null);
  }

  private static JWSAlgorithm algorithmFor(PrivateKey privateKey) {
    if (privateKey instanceof RSAPrivateKey) {
      return JWSAlgorithm.RS256;
    }
    if (privateKey instanceof ECPrivateKey ecPrivate) {
      return ecAlgorithm(ecPrivate);
    }
    throw new IllegalArgumentException("SP signing private key type is not supported");
  }

  /** RFC 7638 thumbprint {@code kid} of the configured certificate's public key, or null. */
  private static String thumbprintKid(SigningMaterial material) {
    X509Certificate certificate = material.certificate();
    if (certificate == null) {
      return null;
    }
    if (certificate.getPublicKey() instanceof RSAPublicKey rsaPublic) {
      return thumbprint(new RSAKey.Builder(rsaPublic).build());
    }
    if (certificate.getPublicKey() instanceof ECPublicKey ecPublic) {
      return thumbprint(
          new ECKey.Builder(Curve.forECParameterSpec(ecPublic.getParams()), ecPublic).build());
    }
    return null;
  }

  private static JWSAlgorithm ecAlgorithm(ECPrivateKey ecPrivate) {
    // Field size is the portable discriminator: 256 -> ES256, 384 -> ES384, 521 -> ES512.
    int fieldSize = ecPrivate.getParams().getCurve().getField().getFieldSize();
    if (fieldSize == 256) {
      return JWSAlgorithm.ES256;
    }
    if (fieldSize == 384) {
      return JWSAlgorithm.ES384;
    }
    if (fieldSize == 521) {
      return JWSAlgorithm.ES512;
    }
    throw new IllegalArgumentException("SP signing EC key curve is not supported");
  }

  /** Raw digest of the DER-encoded certificate for the RFC 7515 certificate-thumbprint headers. */
  private static byte[] digest(String algorithm, byte[] input) {
    try {
      return MessageDigest.getInstance(algorithm).digest(input);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalArgumentException("signing certificate thumbprint failed", e);
    }
  }

  private static String thumbprint(RSAKey key) {
    try {
      return key.computeThumbprint().toString();
    } catch (JOSEException e) {
      throw new IllegalArgumentException("signing key thumbprint failed", e);
    }
  }

  private static String thumbprint(ECKey key) {
    try {
      return key.computeThumbprint().toString();
    } catch (JOSEException e) {
      throw new IllegalArgumentException("signing key thumbprint failed", e);
    }
  }
}
