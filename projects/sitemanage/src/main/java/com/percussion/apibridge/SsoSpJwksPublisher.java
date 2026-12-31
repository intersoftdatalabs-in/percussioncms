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
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.util.Base64URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.cert.CertificateEncodingException;
import java.security.cert.X509Certificate;
import java.security.interfaces.ECPublicKey;
import java.security.interfaces.RSAPublicKey;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Public SP key publication for OIDC {@code private_key_jwt} registration (#9512, residual of
 * #9361, parent #8977 Track A).
 *
 * <p>Builds the public artifacts an identity provider needs to register this CMS as a {@code
 * private_key_jwt} client: a JWKS document (RFC 7517) and a downloadable PEM certificate, both
 * derived <strong>only</strong> from the configured SP signing certificate ({@code
 * signingCertificate}). The write-only SP signing private key is never read here and can never
 * appear in the output — the JWK is built from the certificate's public key alone, so no private
 * parameters ({@code d}, {@code p}, {@code q}, {@code dp}, {@code dq}, {@code qi}, {@code k})
 * can be present by construction.
 *
 * <p>Zero-downtime rollover (#9659): when a staged secondary signing certificate is configured,
 * the JWKS document publishes both public keys (primary first, secondary second, distinct
 * thumbprint {@code kid}s; an identical secondary certificate is deduplicated) so the IdP can
 * register the new key before the primary pair is replaced with it. The active assertion signer
 * still signs with the primary pair only — publication of the staged key never changes which
 * key signs.
 *
 * <p>The published {@code kid} is the RFC 7638 thumbprint of the public key — the same value
 * {@link SsoOidcClientAssertionSigner} stamps on client assertions — so an IdP selecting keys by
 * {@code kid} or thumbprint finds the registered key. The X.509 chain ({@code x5c}) and both
 * certificate thumbprints ({@code x5t}, {@code x5t#S256}) mirror the assertion header so
 * certificate-upload registrations (for example Microsoft Entra ID) match the same material.
 * RSA certificates publish as {@code RS256}; EC certificates publish as {@code ES256}/{@code
 * ES384}/{@code ES512} by curve, matching the signer's algorithm selection exactly.
 */
final class SsoSpJwksPublisher {

  private static final ObjectMapper JSON = JsonMapper.builder().build();

  /** PEM line width for the downloadable certificate (RFC 7468). */
  private static final int PEM_LINE_LENGTH = 64;

  private SsoSpJwksPublisher() {}

  /**
   * Build the JWKS document ({@code {"keys":[...]}}) for one configured signing certificate.
   *
   * @param signingCertificateRaw configured SP signing certificate (PEM/base64)
   * @return compact JWKS JSON containing exactly one public signing key
   * @throws IllegalArgumentException blank/malformed certificate or unsupported public-key type
   *     (messages never carry key material)
   */
  static String buildJwksJson(String signingCertificateRaw) {
    return buildJwksJson(signingCertificateRaw, null);
  }

  /**
   * Build the JWKS document for the primary signing certificate plus, when configured, the staged
   * secondary signing certificate for zero-downtime rollover (#9659). A {@code null}/blank
   * secondary publishes only the primary key, exactly as {@link #buildJwksJson(String)}; a
   * secondary certificate whose DER encoding is identical to the primary is deduplicated so the
   * document never carries the same {@code kid} twice. A malformed secondary fails closed rather
   * than silently publishing only the primary key.
   *
   * @param signingCertificateRaw primary SP signing certificate (PEM/base64)
   * @param secondarySigningCertificateRaw staged secondary SP signing certificate, or
   *     {@code null}/blank when none is configured
   * @return compact JWKS JSON with one public key per distinct configured signing certificate
   * @throws IllegalArgumentException blank/malformed certificate or unsupported public-key type
   *     (messages never carry key material)
   */
  static String buildJwksJson(String signingCertificateRaw, String secondarySigningCertificateRaw) {
    X509Certificate primary = SamlSpSigner.parseX509Certificate(signingCertificateRaw);
    List<JWK> keys = new ArrayList<>();
    keys.add(buildPublicJwk(primary));
    if (secondarySigningCertificateRaw != null && !secondarySigningCertificateRaw.isBlank()) {
      X509Certificate secondary = SamlSpSigner.parseX509Certificate(secondarySigningCertificateRaw);
      if (!Arrays.equals(encodedOrThrow(primary), encodedOrThrow(secondary))) {
        keys.add(buildPublicJwk(secondary));
      }
    }
    try {
      return JSON.writeValueAsString(new JWKSet(keys).toJSONObject());
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("SP signing key JWKS publication failed", e);
    }
  }

  /**
   * Build the downloadable PEM form of one configured signing certificate (canonical 64-column
   * wrapping, trailing newline), suitable for IdP certificate-upload registration.
   *
   * @param signingCertificateRaw configured SP signing certificate (PEM/base64)
   * @return PEM text ({@code -----BEGIN CERTIFICATE-----} … {@code -----END CERTIFICATE-----})
   * @throws IllegalArgumentException blank/malformed certificate
   */
  static String buildCertificatePem(String signingCertificateRaw) {
    X509Certificate certificate = SamlSpSigner.parseX509Certificate(signingCertificateRaw);
    byte[] der;
    try {
      der = certificate.getEncoded();
    } catch (CertificateEncodingException e) {
      throw new IllegalArgumentException("SP signing certificate encoding failed", e);
    }
    String body = Base64.getMimeEncoder(PEM_LINE_LENGTH, new byte[] {'\n'}).encodeToString(der);
    return "-----BEGIN CERTIFICATE-----\n" + body + "\n-----END CERTIFICATE-----\n";
  }

  /** Public JWK for the certificate: signing use, signer-matching algorithm/thumbprint kid/x5t. */
  private static JWK buildPublicJwk(X509Certificate certificate) {
    byte[] der = encodedOrThrow(certificate);
    Base64URL x5t = Base64URL.encode(digest("SHA-1", der));
    Base64URL x5tS256 = Base64URL.encode(digest("SHA-256", der));
    if (certificate.getPublicKey() instanceof RSAPublicKey rsaPublic) {
      return new RSAKey.Builder(rsaPublic)
          .keyUse(KeyUse.SIGNATURE)
          .algorithm(JWSAlgorithm.RS256)
          .keyID(thumbprint(new RSAKey.Builder(rsaPublic).build()))
          .x509CertChain(List.of(com.nimbusds.jose.util.Base64.encode(der)))
          .x509CertThumbprint(x5t)
          .x509CertSHA256Thumbprint(x5tS256)
          .build();
    }
    if (certificate.getPublicKey() instanceof ECPublicKey ecPublic) {
      Curve curve = Curve.forECParameterSpec(ecPublic.getParams());
      if (curve == null) {
        throw new IllegalArgumentException(
            "SP signing certificate EC curve is not supported for JWKS publication");
      }
      ECKey bare = new ECKey.Builder(curve, ecPublic).build();
      return new ECKey.Builder(curve, ecPublic)
          .keyUse(KeyUse.SIGNATURE)
          .algorithm(ecAlgorithm(ecPublic))
          .keyID(thumbprint(bare))
          .x509CertChain(List.of(com.nimbusds.jose.util.Base64.encode(der)))
          .x509CertThumbprint(x5t)
          .x509CertSHA256Thumbprint(x5tS256)
          .build();
    }
    throw new IllegalArgumentException(
        "SP signing certificate public key type is not supported for JWKS publication");
  }

  private static byte[] encodedOrThrow(X509Certificate certificate) {
    try {
      return certificate.getEncoded();
    } catch (CertificateEncodingException e) {
      throw new IllegalArgumentException("SP signing certificate encoding failed", e);
    }
  }

  /** Raw digest of the DER-encoded certificate for the RFC 7515 certificate-thumbprint members. */
  private static byte[] digest(String algorithm, byte[] input) {
    try {
      return MessageDigest.getInstance(algorithm).digest(input);
    } catch (NoSuchAlgorithmException e) {
      // SHA-1 and SHA-256 are mandated for every Java runtime; unreachable in practice.
      throw new IllegalArgumentException("SP signing certificate thumbprint failed", e);
    }
  }

  private static String thumbprint(RSAKey key) {
    try {
      return key.computeThumbprint().toString();
    } catch (JOSEException e) {
      throw new IllegalArgumentException("SP signing key thumbprint failed", e);
    }
  }

  private static String thumbprint(ECKey key) {
    try {
      return key.computeThumbprint().toString();
    } catch (JOSEException e) {
      throw new IllegalArgumentException("SP signing key thumbprint failed", e);
    }
  }

  /** Same curve→algorithm mapping the client-assertion signer uses (field size discriminator). */
  private static JWSAlgorithm ecAlgorithm(ECPublicKey ecPublic) {
    int fieldSize = ecPublic.getParams().getCurve().getField().getFieldSize();
    if (fieldSize == 256) {
      return JWSAlgorithm.ES256;
    }
    if (fieldSize == 384) {
      return JWSAlgorithm.ES384;
    }
    if (fieldSize == 521) {
      return JWSAlgorithm.ES512;
    }
    throw new IllegalArgumentException(
        "SP signing certificate EC curve is not supported for JWKS publication");
  }
}
