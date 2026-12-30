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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.mfa.impl.PSWebAuthnTrustAnchorResolver.TrustAnchorConfig;
import com.percussion.services.auth.mfa.impl.WebAuthnAttestationTestSupport.CertificateMaterial;
import com.webauthn4j.anchor.TrustAnchorRepository;
import com.webauthn4j.data.attestation.authenticator.AAGUID;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.cert.X509Certificate;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

@Tag("UnitTest")
class PSWebAuthnTrustAnchorResolverTest {

  private static final String AAGUID_ONE = "adce0002-0356-4696-b27c-304a822c693c";
  private static final String AAGUID_TWO = "f1d0ec00-2356-4696-b27c-304a822c693d";
  private static final String MDS_URL = "https://mds.example.test/v3/blob.jwt";

  @TempDir Path tempDir;

  private static final class MutableClock extends Clock {
    private Instant instant = Instant.now();

    void advance(Duration duration) {
      instant = instant.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return instant;
    }
  }

  @Test
  void configDefaultsAndValidatesTrustAnchorKeysFailClosed() {
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> new byte[0]);
    TrustAnchorConfig defaults = resolver.resolveConfig(new Properties());
    assertEquals("", defaults.keystorePath());
    assertEquals("", defaults.keystorePassword());
    assertEquals("JKS", defaults.keystoreType());
    assertEquals("", defaults.mdsMetadataUrl());
    assertEquals("", defaults.mdsRootCertificatePath());
    assertEquals(1440, defaults.mdsCacheMinutes());
    assertFalse(defaults.keystoreConfigured());
    assertFalse(defaults.mdsConfigured());

    Properties valid = new Properties();
    valid.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH, " rxconfig/trust.p12 ");
    valid.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD, "secret");
    valid.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, "pkcs12");
    valid.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "60");
    TrustAnchorConfig cfg = resolver.resolveConfig(valid);
    assertEquals("rxconfig/trust.p12", cfg.keystorePath());
    assertEquals("PKCS12", cfg.keystoreType());
    assertEquals(60, cfg.mdsCacheMinutes());

    Properties badType = new Properties();
    badType.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, "BKS");
    IllegalStateException typeEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveConfig(badType));
    assertTrue(typeEx.getMessage().contains(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE));

    Properties nonHttps = new Properties();
    nonHttps.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, "http://mds.example.test/blob");
    nonHttps.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, "mds-root.pem");
    IllegalStateException schemeEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveConfig(nonHttps));
    assertTrue(schemeEx.getMessage().contains("https://"));

    Properties missingRoot = new Properties();
    missingRoot.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    IllegalStateException rootEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveConfig(missingRoot));
    assertTrue(
        rootEx.getMessage().contains(PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH));

    for (String badMinutes : List.of("0", "-1", "10081", "not-a-number")) {
      Properties badCache = new Properties();
      badCache.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, badMinutes);
      IllegalStateException cacheEx =
          assertThrows(IllegalStateException.class, () -> resolver.resolveConfig(badCache));
      assertTrue(cacheEx.getMessage().contains(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES));
    }
  }

  @Test
  void keystoreAnchorsLoadForJksAndPkcs12AndFailClosedWhenUnreadable() throws Exception {
    CertificateMaterial root = WebAuthnAttestationTestSupport.selfSignedCa("Root CA");
    Path pkcs12 = tempDir.resolve("trust.p12");
    WebAuthnAttestationTestSupport.writeKeystore(
        pkcs12, "PKCS12", "changeit", Map.of("root", root.certificate()));
    Path jks = tempDir.resolve("trust.jks");
    WebAuthnAttestationTestSupport.writeKeystore(
        jks, "JKS", "changeit", Map.of("root", root.certificate()));

    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> new byte[0]);
    for (String type : List.of("PKCS12", "JKS")) {
      Path store = "PKCS12".equals(type) ? pkcs12 : jks;
      Properties props = new Properties();
      props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH, store.toString());
      props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD, "changeit");
      props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, type);
      TrustAnchorRepository repo = resolver.resolveRepository(props);
      assertFalse(repo.find(new AAGUID(AAGUID_ONE)).isEmpty(), type + " AAGUID lookup");
      assertFalse(repo.find(new byte[] {1, 2, 3}).isEmpty(), type + " SKI lookup");
    }

    Properties missing = new Properties();
    missing.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH,
        tempDir.resolve("missing.jks").toString());
    IllegalStateException missingEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(missing));
    assertTrue(missingEx.getMessage().contains("keystore"));

    Properties wrongPassword = new Properties();
    wrongPassword.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH, pkcs12.toString());
    wrongPassword.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD, "wrong");
    wrongPassword.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, "PKCS12");
    IllegalStateException passwordEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(wrongPassword));
    assertTrue(passwordEx.getMessage().contains("keystore"));

    // Passwords with leading/trailing whitespace must be preserved verbatim.
    Path spacedKeystore = tempDir.resolve("spaced.p12");
    WebAuthnAttestationTestSupport.writeKeystore(
        spacedKeystore, "PKCS12", " spaced pw ", Map.of("root", root.certificate()));
    Properties spaced = new Properties();
    spaced.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH, spacedKeystore.toString());
    spaced.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD, " spaced pw ");
    spaced.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, "PKCS12");
    assertFalse(resolver.resolveRepository(spaced).find(new AAGUID(AAGUID_ONE)).isEmpty());
  }

  @Test
  void emptyConfigurationYieldsNoAnchorsSoCertificateAttestationFailsClosed() {
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> new byte[0]);
    TrustAnchorRepository repo = resolver.resolveRepository(new Properties());
    assertTrue(repo.find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertTrue(repo.find(new byte[] {4, 5, 6}).isEmpty());
  }

  @Test
  void mdsBlobAnchorsAreVerifiedScopedToAaguidAndCached() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRootOne =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root One");
    CertificateMaterial attestationRootTwo =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root Two");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());

    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_ONE, List.of(attestationRootOne.certificate())), false);
    AtomicInteger fetches = new AtomicInteger();
    MutableClock clock = new MutableClock();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              assertEquals(URI.create(MDS_URL), uri);
              fetches.incrementAndGet();
              return blob;
            });

    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "5");

    TrustAnchorRepository first = resolver.resolveRepository(props);
    assertTrue(
        containsCertificate(first.find(new AAGUID(AAGUID_ONE)), attestationRootOne.certificate()));
    assertTrue(first.find(new AAGUID(AAGUID_TWO)).isEmpty(), "MDS anchors are AAGUID-scoped");
    assertTrue(first.find(new byte[] {9, 9}).isEmpty(), "MDS anchors do not widen U2F SKI lookup");
    assertEquals(1, fetches.get());

    // Within the cache TTL the blob is not fetched again.
    clock.advance(Duration.ofMinutes(4));
    resolver.resolveRepository(props);
    assertEquals(1, fetches.get());

    // After the cache TTL expires the blob is re-fetched.
    clock.advance(Duration.ofMinutes(2));
    resolver.resolveRepository(props);
    assertEquals(2, fetches.get());
  }

  @Test
  void mdsMetadataExpiryCapsCacheLifetimeAndExpiredBlobIsRejected() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    MutableClock clock = new MutableClock();
    String nextUpdate = clock.instant().plus(Duration.ofMinutes(2)).toString();
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            nextUpdate);
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              fetches.incrementAndGet();
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "60");

    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());

    // The cache lifetime is capped at nextUpdate, not the 60-minute cache TTL.
    clock.advance(Duration.ofMinutes(3));
    IllegalStateException expiredEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(expiredEx.getMessage().contains("expired"));
    assertEquals(2, fetches.get());
  }

  @Test
  void mdsDistrustedStatusReportSuppressesEntryAnchors() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    Map<String, List<Map<String, Object>>> statuses =
        Map.of(
            AAGUID_ONE,
            List.of(
                Map.of(
                    "status",
                    "REVOKED",
                    "effectiveDate",
                    Instant.now().minus(Duration.ofHours(1)).toString())));
    byte[] revokedBlob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            WebAuthnAttestationTestSupport.defaultNextUpdate(),
            statuses);
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());

    TrustAnchorRepository repo =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> revokedBlob)
            .resolveRepository(props);
    assertTrue(repo.find(new AAGUID(AAGUID_ONE)).isEmpty());

    // A future-dated revocation report does not apply to today's registration yet.
    Map<String, List<Map<String, Object>>> futureStatuses =
        Map.of(
            AAGUID_ONE,
            List.of(
                Map.of(
                    "status",
                    "REVOKED",
                    "effectiveDate",
                    Instant.now().plus(Duration.ofDays(30)).toString())));
    byte[] futureBlob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            WebAuthnAttestationTestSupport.defaultNextUpdate(),
            futureStatuses);
    TrustAnchorRepository futureRepo =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> futureBlob)
            .resolveRepository(props);
    assertFalse(futureRepo.find(new AAGUID(AAGUID_ONE)).isEmpty());
  }

  @Test
  void mdsFutureDistrustEffectiveDateInvalidatesCachedAnchors() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    MutableClock clock = new MutableClock();
    Instant effective = clock.instant().plus(Duration.ofMinutes(2));
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            clock.instant().plus(Duration.ofHours(1)).toString(),
            Map.of(
                AAGUID_ONE,
                List.of(Map.of("status", "REVOKED", "effectiveDate", effective.toString()))));
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              fetches.incrementAndGet();
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "60");

    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());

    // The cache lifetime is capped at the pending distrust effective date.
    clock.advance(Duration.ofMinutes(3));
    assertTrue(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(2, fetches.get());
  }

  @Test
  void mdsRollbackToOlderSequenceDoesNotRestoreRevokedAnchors() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    MutableClock clock = new MutableClock();
    String nextUpdate = clock.instant().plus(Duration.ofHours(1)).toString();
    // Newer BLOB (no=2) revokes the authenticator; older BLOB (no=1) still trusts it.
    byte[] newerRevokingBlob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            nextUpdate,
            Map.of(
                AAGUID_ONE,
                List.of(
                    Map.of(
                        "status",
                        "REVOKED",
                        "effectiveDate",
                        clock.instant().minus(Duration.ofMinutes(1)).toString()))),
            2L);
    byte[] olderTrustingBlob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            nextUpdate,
            Map.of(),
            1L);
    AtomicReference<byte[]> servedBlob = new AtomicReference<>(newerRevokingBlob);
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              fetches.incrementAndGet();
              return servedBlob.get();
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "5");

    // The newer revoking BLOB is accepted first and suppresses the anchors.
    assertTrue(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());

    // After cache expiry a stale, correctly signed older BLOB must not restore the anchors:
    // resolution fails closed on the rolled-back `no` sequence instead of trusting it.
    servedBlob.set(olderTrustingBlob);
    clock.advance(Duration.ofMinutes(6));
    IllegalStateException rollbackEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(rollbackEx.getMessage().contains("sequence"), rollbackEx.getMessage());
    assertTrue(rollbackEx.getMessage().contains("rollback"), rollbackEx.getMessage());
    assertEquals(2, fetches.get());

    // The rollback attempt did not poison the cache: re-serving the newer BLOB (equal
    // sequence re-fetch) is accepted again and the authenticator stays revoked.
    servedBlob.set(newerRevokingBlob);
    assertTrue(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(3, fetches.get());
  }

  @Test
  void mdsCacheInvalidatedWhenRootCertificateReplacedOrRemoved() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial otherRoot = WebAuthnAttestationTestSupport.selfSignedCa("Other Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())), false);
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            new MutableClock(),
            uri -> {
              fetches.incrementAndGet();
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "60");

    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());

    // Removing the root file fails closed immediately, inside the cache TTL and without a fetch:
    // the cached anchors authenticated by the (now missing) root are not served.
    Files.delete(mdsRootPath);
    IllegalStateException removedEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(
        removedEx.getMessage().contains("root certificate not found"), removedEx.getMessage());
    assertEquals(1, fetches.get());

    // Restoring the same root serves the still-valid cache again without re-fetching.
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());

    // Replacing the root file at the same path invalidates the cache: metadata is re-fetched and
    // verified under the new root, so the BLOB signed by the old root's chain is rejected.
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, otherRoot.certificate());
    IllegalStateException replacedEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(replacedEx.getMessage().contains("not trusted"), replacedEx.getMessage());
    assertEquals(2, fetches.get());

    // Restoring the original root re-fetches (the stale-root entry was invalidated) and succeeds.
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(3, fetches.get());
  }

  @Test
  void mdsFetchFailureBacksOffWithoutServingExpiredAnchorsAndRetriesAfterWindow() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())), false);
    MutableClock clock = new MutableClock();
    AtomicBoolean failing = new AtomicBoolean(false);
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              fetches.incrementAndGet();
              if (failing.get()) {
                throw new java.io.IOException("offline");
              }
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES, "5");

    // Seed the cache, then let it expire while the fetcher is down.
    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(1, fetches.get());
    clock.advance(Duration.ofMinutes(6));
    failing.set(true);

    // The expired cache is not served on fetch failure.
    IllegalStateException firstEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(firstEx.getMessage().contains("MDS metadata fetch failed"), firstEx.getMessage());
    assertEquals(2, fetches.get());

    // Inside the first backoff window (30s) the fetcher is not re-invoked.
    IllegalStateException backedOffEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(backedOffEx.getMessage().contains("backing off"), backedOffEx.getMessage());
    clock.advance(Duration.ofSeconds(29));
    assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertEquals(2, fetches.get());

    // After the window the fetch is retried; a second consecutive failure backs off 60s.
    clock.advance(Duration.ofSeconds(2));
    assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertEquals(3, fetches.get());
    clock.advance(Duration.ofSeconds(30));
    assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertEquals(3, fetches.get());

    // After the doubled window a healthy fetch succeeds and serves anchors again.
    failing.set(false);
    clock.advance(Duration.ofSeconds(31));
    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(4, fetches.get());
  }

  @Test
  void mdsFetchRetryAfterIsHonoredBeyondExponentialBase() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())), false);
    MutableClock clock = new MutableClock();
    AtomicInteger fetches = new AtomicInteger();
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              if (fetches.incrementAndGet() == 1) {
                throw new PSWebAuthnTrustAnchorResolver.MdsFetchException(
                    429, Duration.ofMinutes(2), "Unexpected HTTP status 429");
              }
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());

    IllegalStateException firstEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(firstEx.getMessage().contains("MDS metadata fetch failed"), firstEx.getMessage());
    assertEquals(1, fetches.get());

    // Past the 30s exponential base but still inside the 2-minute Retry-After: no re-fetch.
    clock.advance(Duration.ofSeconds(31));
    IllegalStateException backedOffEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(backedOffEx.getMessage().contains("backing off"), backedOffEx.getMessage());
    assertEquals(1, fetches.get());

    // After Retry-After elapses the fetch is retried and succeeds.
    clock.advance(Duration.ofSeconds(91));
    assertFalse(resolver.resolveRepository(props).find(new AAGUID(AAGUID_ONE)).isEmpty());
    assertEquals(2, fetches.get());
  }

  @Test
  void retryAfterParsingAndFetchBackoffDelaysAreBounded() {
    Instant now = Instant.parse("2026-01-01T00:00:00Z");
    assertEquals(
        Duration.ofSeconds(120), PSWebAuthnTrustAnchorResolver.parseRetryAfter("120", now));
    assertEquals(
        Duration.ofMinutes(2),
        PSWebAuthnTrustAnchorResolver.parseRetryAfter(
            now.plusSeconds(120)
                .atZone(ZoneOffset.UTC)
                .format(DateTimeFormatter.RFC_1123_DATE_TIME),
            now));
    assertEquals(
        Duration.ZERO,
        PSWebAuthnTrustAnchorResolver.parseRetryAfter(
            now.minusSeconds(120)
                .atZone(ZoneOffset.UTC)
                .format(DateTimeFormatter.RFC_1123_DATE_TIME),
            now));
    assertNull(PSWebAuthnTrustAnchorResolver.parseRetryAfter("garbage", now));
    assertNull(PSWebAuthnTrustAnchorResolver.parseRetryAfter("-5", now));
    assertNull(PSWebAuthnTrustAnchorResolver.parseRetryAfter(null, now));

    assertEquals(
        Duration.ofSeconds(30), PSWebAuthnTrustAnchorResolver.mdsFetchBackoffDelay(1, null));
    assertEquals(
        Duration.ofSeconds(60), PSWebAuthnTrustAnchorResolver.mdsFetchBackoffDelay(2, null));
    assertEquals(
        Duration.ofMinutes(15), PSWebAuthnTrustAnchorResolver.mdsFetchBackoffDelay(100, null));
    assertEquals(
        Duration.ofMinutes(2),
        PSWebAuthnTrustAnchorResolver.mdsFetchBackoffDelay(5, Duration.ofMinutes(2)));
    assertEquals(
        Duration.ofHours(1),
        PSWebAuthnTrustAnchorResolver.mdsFetchBackoffDelay(1, Duration.ofDays(30)));
  }

  @Test
  void mdsValidationTimeIsRefreshedAfterFetch() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    MutableClock clock = new MutableClock();
    String nextUpdate = clock.instant().plusSeconds(30).toString();
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner,
            Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())),
            false,
            nextUpdate);
    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(
            clock,
            uri -> {
              // The download crosses the metadata nextUpdate deadline.
              clock.advance(Duration.ofMinutes(1));
              return blob;
            });
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    IllegalStateException expiredEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolveRepository(props));
    assertTrue(expiredEx.getMessage().contains("expired"));
  }

  @Test
  void mdsBlobFailsClosedOnBadSignatureUntrustedRootOrFetchFailure() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial otherRoot = WebAuthnAttestationTestSupport.selfSignedCa("Other Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial untrustedSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(otherRoot, "Untrusted Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("Authenticator Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());

    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());

    byte[] tampered =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())), true);
    IllegalStateException tamperedEx =
        assertThrows(
            IllegalStateException.class,
            () ->
                new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> tampered)
                    .resolveRepository(props));
    assertTrue(tamperedEx.getMessage().contains("signature"));

    byte[] untrusted =
        WebAuthnAttestationTestSupport.mdsBlob(
            untrustedSigner, Map.of(AAGUID_ONE, List.of(attestationRoot.certificate())), false);
    IllegalStateException untrustedEx =
        assertThrows(
            IllegalStateException.class,
            () ->
                new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> untrusted)
                    .resolveRepository(props));
    assertTrue(untrustedEx.getMessage().contains("not trusted"));

    IllegalStateException fetchEx =
        assertThrows(
            IllegalStateException.class,
            () ->
                new PSWebAuthnTrustAnchorResolver(
                        Clock.systemUTC(),
                        uri -> {
                          throw new java.io.IOException("offline");
                        })
                    .resolveRepository(props));
    assertTrue(fetchEx.getMessage().contains("MDS metadata fetch failed"));

    IllegalStateException malformedEx =
        assertThrows(
            IllegalStateException.class,
            () ->
                new PSWebAuthnTrustAnchorResolver(
                        Clock.systemUTC(),
                        uri -> "not-a-jwt".getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                    .resolveRepository(props));
    assertTrue(malformedEx.getMessage().contains("MDS metadata"));
  }

  @Test
  void keystoreAndMdsAnchorsCombineWithKeystoreGlobalAndMdsScoped() throws Exception {
    CertificateMaterial root = WebAuthnAttestationTestSupport.selfSignedCa("Keystore Root");
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial mdsAttestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("MDS Attestation Root");
    Path keystore = tempDir.resolve("trust.p12");
    WebAuthnAttestationTestSupport.writeKeystore(
        keystore, "PKCS12", "pw", Map.of("root", root.certificate()));
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());
    byte[] blob =
        WebAuthnAttestationTestSupport.mdsBlob(
            mdsSigner, Map.of(AAGUID_TWO, List.of(mdsAttestationRoot.certificate())), false);

    PSWebAuthnTrustAnchorResolver resolver =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> blob);
    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH, keystore.toString());
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD, "pw");
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE, "PKCS12");
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());

    TrustAnchorRepository repo = resolver.resolveRepository(props);
    assertTrue(containsCertificate(repo.find(new AAGUID(AAGUID_ONE)), root.certificate()));
    assertFalse(
        containsCertificate(repo.find(new AAGUID(AAGUID_ONE)), mdsAttestationRoot.certificate()));
    assertTrue(containsCertificate(repo.find(new AAGUID(AAGUID_TWO)), root.certificate()));
    assertTrue(
        containsCertificate(
            repo.find(new AAGUID(AAGUID_TWO)), mdsAttestationRoot.certificate()));
    assertTrue(containsCertificate(repo.find(new byte[] {7}), root.certificate()));
  }

  @Test
  void mdsDatasetHandlesListEntriesAndPemRootCertificates() throws Exception {
    CertificateMaterial mdsRoot = WebAuthnAttestationTestSupport.selfSignedCa("MDS Root");
    CertificateMaterial mdsSigner =
        WebAuthnAttestationTestSupport.signedSignerCertificate(mdsRoot, "MDS Signer");
    CertificateMaterial attestationRoot =
        WebAuthnAttestationTestSupport.selfSignedCa("PEM Attestation Root");
    Path mdsRootPath = tempDir.resolve("mds-root.pem");
    WebAuthnAttestationTestSupport.writeCertificatePem(mdsRootPath, mdsRoot.certificate());

    String headerJson =
        tools.jackson.databind.json.JsonMapper.builder()
            .build()
            .writeValueAsString(
                Map.of(
                    "alg",
                    "ES256",
                    "x5c",
                    List.of(
                        WebAuthnAttestationTestSupport.certificateBase64Der(mdsSigner.certificate()))));
    byte[] certDer = attestationRoot.certificate().getEncoded();
    String pem =
        "-----BEGIN CERTIFICATE-----\n"
            + java.util.Base64.getMimeEncoder(64, "\n".getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                .encodeToString(certDer)
            + "\n-----END CERTIFICATE-----\n";
    String payloadJson =
        tools.jackson.databind.json.JsonMapper.builder()
            .build()
            .writeValueAsString(
                Map.of(
                    "no",
                    1,
                    "nextUpdate",
                    Instant.now().plus(Duration.ofDays(1)).toString(),
                    "entries",
                    List.of(
                        Map.of(
                            "aaguid",
                            AAGUID_ONE,
                            "metadataStatement",
                            Map.of(
                                "attestationRootCertificates",
                                List.of(pem))))));
    java.util.Base64.Encoder urlEncoder = java.util.Base64.getUrlEncoder().withoutPadding();
    String headerPart =
        urlEncoder.encodeToString(headerJson.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String payloadPart =
        urlEncoder.encodeToString(payloadJson.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    java.security.Signature signature =
        java.security.Signature.getInstance("SHA256withECDSAinP1363Format");
    signature.initSign(mdsSigner.keyPair().getPrivate());
    signature.update((headerPart + "." + payloadPart).getBytes(java.nio.charset.StandardCharsets.US_ASCII));
    byte[] blob =
        (headerPart + "." + payloadPart + "." + urlEncoder.encodeToString(signature.sign()))
            .getBytes(java.nio.charset.StandardCharsets.US_ASCII);

    Properties props = new Properties();
    props.setProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL, MDS_URL);
    props.setProperty(
        PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH, mdsRootPath.toString());
    TrustAnchorRepository repo =
        new PSWebAuthnTrustAnchorResolver(Clock.systemUTC(), uri -> blob)
            .resolveRepository(props);
    assertTrue(
        containsCertificate(repo.find(new AAGUID(AAGUID_ONE)), attestationRoot.certificate()));
  }

  private static boolean containsCertificate(
      java.util.Set<java.security.cert.TrustAnchor> anchors, X509Certificate expected) {
    assertNotNull(anchors);
    return anchors.stream().anyMatch(anchor -> expected.equals(anchor.getTrustedCert()));
  }
}
