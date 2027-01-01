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
package com.percussion.services.auth.readiness.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig;
import com.percussion.services.auth.mail.PSAuthMailConfig.ConfigSource;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.services.auth.readiness.PSScimProvisioningReadinessInput;
import com.percussion.services.auth.readiness.PSScimProvisioningReadinessInput.TokenExpiry;
import com.percussion.services.auth.readiness.PSScimStorageReadinessInput;
import com.percussion.services.auth.readiness.PSSsoAccountLinkReadinessInput;
import com.percussion.services.auth.readiness.PSSsoIdpConfigReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput.SpCertificate;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput.SpCertificateKind;
import java.io.OutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicLong;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PSAuthReadinessServiceTest {

  private static Map<String, Boolean> allTablesPresent() {
    return Map.of(
        "PSX_ACCOUNT_SECURITY", true,
        "PSX_MFA_TOTP", true,
        "PSX_MFA_PASSKEY", true,
        "PSX_MFA_RECOVERY_CODE", true,
        "PSX_AUTH_TOKEN", true,
        "PSX_AUTH_LOGIN_TX", true);
  }

  private static PSAuthMailConfig validMailConfig() {
    return new PSAuthMailConfig(
        "smtp.example.com",
        587,
        "mailer",
        "secret",
        "cms@example.com",
        "Percussion CMS",
        true,
        true,
        false,
        true,
        10_000,
        10_000,
        ConfigSource.SERVER_PROPERTIES,
        true,
        List.of());
  }

  private static PSAuthInfraCheck findCheck(PSAuthInfraReport report, String code) {
    return report.getChecks().stream()
        .filter(c -> code.equals(c.getCode()))
        .findFirst()
        .orElseThrow();
  }

  @Test
  void passesAllChecksWhenHttpsWebAuthnMailSchemaAndKeyAreConfigured(@TempDir Path rxDir)
      throws Exception {
    Path secureDir = rxDir.resolve("rxconfig").resolve("secure");
    Files.createDirectories(secureDir);
    Files.writeString(secureDir.resolve(".key"), "test-key-bytes", StandardCharsets.UTF_8);

    Properties props = new Properties();
    props.setProperty("auth.mfa.mode", "required");
    props.setProperty("auth.publicBaseUrl", "https://cms.example.com/Rhythmyx");
    props.setProperty("auth.webauthn.rpId", "example.com");
    props.setProperty("auth.webauthn.allowedOrigins", "https://cms.example.com");
    props.setProperty("auth.password.minLength", "14");

    IPSAuthMailService mailService = mock(IPSAuthMailService.class);
    when(mailService.resolveEffectiveConfig()).thenReturn(validMailConfig());

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    when(dao.checkSchemaTablesPresent()).thenReturn(allTablesPresent());

    PSAuthReadinessService service =
        new PSAuthReadinessService(mailService, dao, () -> props, () -> rxDir);

    PSAuthInfraReport report = service.evaluateInfrastructure();
    assertEquals("required", report.getMfaMode());
    assertEquals(14, report.getPasswordMinLength());
    assertTrue(report.isMailConfigured());
    assertTrue(report.getClusterKeyFingerprint().startsWith("sha256:"));
    assertEquals(19, report.getClusterKeyFingerprint().length());
    assertFalse(report.getClusterKeyFingerprint().contains("test-key-bytes"));

    for (PSAuthInfraCheck check : report.getChecks()) {
      assertEquals(PSAuthCheckStatus.PASS, check.getStatus(), "Check failed: " + check.getCode());
    }
  }

  @Test
  void flagsInvalidWebAuthnOriginsPasswordLengthMissingTablesAndMissingMail(
      @TempDir Path rxDir) {
    Properties props = new Properties();
    props.setProperty("auth.mfa.mode", "bogus");
    props.setProperty("auth.publicBaseUrl", "http://cms.example.com/Rhythmyx");
    props.setProperty("auth.webauthn.rpId", "cms.example.com");
    props.setProperty("auth.webauthn.allowedOrigins", "https://other.org");
    props.setProperty("auth.password.minLength", "4");

    IPSAuthMailService mailService = mock(IPSAuthMailService.class);
    when(mailService.resolveEffectiveConfig())
        .thenReturn(
            new PSAuthMailConfig(
                "",
                587,
                "",
                "",
                "",
                "Percussion CMS",
                true,
                true,
                false,
                true,
                10_000,
                10_000,
                ConfigSource.UNCONFIGURED,
                true,
                List.of("No SMTP host configured")));

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    when(dao.checkSchemaTablesPresent())
        .thenReturn(Map.of("PSX_ACCOUNT_SECURITY", true, "PSX_MFA_TOTP", false));

    PSAuthReadinessService service =
        new PSAuthReadinessService(mailService, dao, () -> props, () -> rxDir);

    PSAuthInfraReport report = service.evaluateInfrastructure();
    assertFalse(report.isMailConfigured());
    assertEquals("", report.getClusterKeyFingerprint());

    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "AUTH_MAIL").getStatus());
    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "PUBLIC_BASE_URL").getStatus());
    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "WEBAUTHN_CONFIG").getStatus());
    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "MFA_MODE").getStatus());
    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "PASSWORD_POLICY").getStatus());
    assertEquals(PSAuthCheckStatus.WARN, findCheck(report, "ENCRYPTION_KEY").getStatus());
    assertEquals(PSAuthCheckStatus.FAIL, findCheck(report, "AUTH_SCHEMA").getStatus());
    assertTrue(findCheck(report, "AUTH_SCHEMA").getSummary().contains("PSX_MFA_TOTP"));
  }

  private static final Instant SSO_NOW = Instant.parse("2026-12-28T12:00:00Z");

  private static PSAuthReadinessService ssoService() {
    IPSAuthMailService mailService = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    return new PSAuthReadinessService(mailService, dao, Properties::new, () -> null);
  }

  private static PSSsoProviderReadinessInput samlProvider(Instant... certExpiries) {
    List<Instant> certs = new ArrayList<>();
    for (Instant expiry : certExpiries) {
      certs.add(expiry);
    }
    return new PSSsoProviderReadinessInput(
        "saml-idp", "SAML IdP", "SAML", true, certs, null, null, null, null);
  }

  private static PSSsoProviderReadinessInput oidcProvider(
      String issuer, String authorizationEndpoint, String tokenEndpoint, String jwksUri) {
    return new PSSsoProviderReadinessInput(
        "oidc-idp",
        "OIDC IdP",
        "OIDC",
        true,
        List.of(),
        issuer,
        authorizationEndpoint,
        tokenEndpoint,
        jwksUri);
  }

  private static PSAuthInfraCheck findSsoCheck(List<PSAuthInfraCheck> checks, String code) {
    return checks.stream().filter(c -> code.equals(c.getCode())).findFirst().orElseThrow();
  }

  @Test
  void ssoHealthPassesForHealthySamlAndCompleteOidc() {
    List<PSAuthInfraCheck> checks =
        ssoService()
            .evaluateSsoHealth(
                List.of(
                    samlProvider(SSO_NOW.plusSeconds(365 * 86_400L)),
                    oidcProvider(
                        "https://idp.example.com",
                        "https://idp.example.com/authorize",
                        "https://idp.example.com/token",
                        "https://idp.example.com/jwks")),
                SSO_NOW);
    assertEquals(5, checks.size());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_OIDC_CONFIGURATION).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE).getStatus());
  }

  @Test
  void ssoHealthPassesWithNoEnabledProvidersAndIgnoresDisabledOnes() {
    PSSsoProviderReadinessInput disabledExpiredSaml =
        new PSSsoProviderReadinessInput(
            "off-idp",
            "Off IdP",
            "SAML",
            false,
            List.of(SSO_NOW.minusSeconds(86_400L)),
            null,
            null,
            null,
            null);
    List<PSAuthInfraCheck> checks =
        ssoService().evaluateSsoHealth(List.of(disabledExpiredSaml), SSO_NOW);
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE).getStatus());
    assertTrue(
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE)
            .getSummary()
            .contains("No enabled SAML"));
    List<PSAuthInfraCheck> empty = ssoService().evaluateSsoHealth(null, SSO_NOW);
    assertEquals(5, empty.size());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(empty, PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(empty, PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH).getStatus());
    assertEquals(
        PSAuthCheckStatus.PASS,
        findSsoCheck(empty, PSAuthReadinessService.CHECK_SSO_OIDC_CONFIGURATION).getStatus());
  }

  @Test
  void ssoHealthWarnsWhenSamlCertificateExpiresWithinThirtyDays() {
    Instant expiring = SSO_NOW.plusSeconds(10 * 86_400L);
    PSAuthInfraCheck check =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(samlProvider(expiring)), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(check.getSummary().contains("SAML IdP (saml-idp)"));
    assertTrue(check.getSummary().contains("within 30 days"));
    assertTrue(check.getSummary().contains(expiring.toString()));
  }

  @Test
  void ssoHealthFailsWhenSamlCertificatesAreExpiredUnparseableOrMissing() {
    PSAuthInfraCheck expired =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(List.of(samlProvider(SSO_NOW.minusSeconds(3_600L))), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.FAIL, expired.getStatus());
    assertTrue(expired.getSummary().contains("no currently valid"));
    assertTrue(expired.getSummary().contains("expired certificate"));

    PSAuthInfraCheck unparseable =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(samlProvider((Instant) null)), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.FAIL, unparseable.getStatus());
    assertTrue(unparseable.getSummary().contains("unparseable"));

    PSAuthInfraCheck missing =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(samlProvider()), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.FAIL, missing.getStatus());
    assertTrue(missing.getSummary().contains("no trusted IdP signing certificate"));
  }

  @Test
  void ssoHealthWarnsWhenRolloverLeavesOnlyOneValidCertificate() {
    PSAuthInfraCheck check =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlProvider(
                            SSO_NOW.plusSeconds(365 * 86_400L), SSO_NOW.minusSeconds(86_400L))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(check.getSummary().contains("only 1 valid certificate remains during rollover"));

    // Two valid certificates, one expiring soon: WARN for the expiry, not for rollover loss.
    PSAuthInfraCheck twoValid =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlProvider(
                            SSO_NOW.plusSeconds(365 * 86_400L), SSO_NOW.plusSeconds(5 * 86_400L))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, twoValid.getStatus());
    assertFalse(twoValid.getSummary().contains("only 1 valid"));
  }

  @Test
  void ssoHealthFailsOidcWithoutIssuerAndWarnsForDiscoverableMissingEndpoints() {
    PSAuthInfraCheck noIssuer =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(oidcProvider("", null, null, null)), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_CONFIGURATION);
    assertEquals(PSAuthCheckStatus.FAIL, noIssuer.getStatus());
    assertTrue(noIssuer.getSummary().contains("missing issuer"));
    assertTrue(noIssuer.getSummary().contains("authorizationEndpoint"));
    assertTrue(noIssuer.getSummary().contains("tokenEndpoint"));
    assertTrue(noIssuer.getSummary().contains("jwksUri"));

    PSAuthInfraCheck discoverable =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcProvider(
                            "https://idp.example.com", null, "https://idp.example.com/token", "")),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_CONFIGURATION);
    assertEquals(PSAuthCheckStatus.WARN, discoverable.getStatus());
    assertTrue(discoverable.getSummary().contains("missing authorizationEndpoint, jwksUri"));
    assertFalse(discoverable.getSummary().contains("tokenEndpoint"));
  }

  private static PSSsoProviderReadinessInput samlSpAndMetadataProvider(
      boolean enabled,
      List<SpCertificate> spCertificates,
      String metadataUrl,
      int metadataRefreshIntervalHours,
      String metadataLastRefreshedAt,
      String metadataLastRefreshError) {
    return new PSSsoProviderReadinessInput(
        "saml-idp",
        "SAML IdP",
        "SAML",
        enabled,
        List.of(SSO_NOW.plusSeconds(365 * 86_400L)),
        null,
        null,
        null,
        null,
        spCertificates,
        metadataUrl,
        metadataRefreshIntervalHours,
        metadataLastRefreshedAt,
        metadataLastRefreshError);
  }

  private static PSSsoProviderReadinessInput samlSpProvider(SpCertificate... spCertificates) {
    return samlSpAndMetadataProvider(true, List.of(spCertificates), null, 0, null, null);
  }

  private static PSSsoProviderReadinessInput oidcSpProvider(SpCertificate... spCertificates) {
    return new PSSsoProviderReadinessInput(
        "oidc-idp",
        "OIDC IdP",
        "OIDC",
        true,
        List.of(),
        "https://idp.example.com",
        "https://idp.example.com/authorize",
        "https://idp.example.com/token",
        "https://idp.example.com/jwks",
        List.of(spCertificates),
        null,
        0,
        null,
        null);
  }

  @Test
  void ssoHealthPassesHealthySpCertificatesAndMetadataRefresh() {
    List<PSAuthInfraCheck> checks =
        ssoService()
            .evaluateSsoHealth(
                List.of(
                    samlSpAndMetadataProvider(
                        true,
                        List.of(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(365 * 86_400L)),
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_SIGNING,
                                SSO_NOW.plusSeconds(300 * 86_400L)),
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_ENCRYPTION,
                                SSO_NOW.plusSeconds(365 * 86_400L)),
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_ENCRYPTION,
                                SSO_NOW.plusSeconds(300 * 86_400L))),
                        "https://idp.example.com/metadata",
                        24,
                        SSO_NOW.minusSeconds(3_600L).toString(),
                        null)),
                SSO_NOW);
    PSAuthInfraCheck sp =
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, sp.getStatus());
    assertTrue(sp.getSummary().contains("valid beyond 30 days"));
    PSAuthInfraCheck metadata =
        findSsoCheck(checks, PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.PASS, metadata.getStatus());
    assertTrue(metadata.getSummary().contains("healthy for 1 enabled SAML provider"));

    // No configured SP keypairs and no metadata URL both pass with descriptive summaries.
    PSAuthInfraCheck bare =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(samlProvider(SSO_NOW.plusSeconds(86_400_000L))), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, bare.getStatus());
    assertTrue(bare.getSummary().contains("No SP signing or encryption certificates"));
    PSAuthInfraCheck noUrl =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(samlProvider(SSO_NOW.plusSeconds(86_400_000L))), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.PASS, noUrl.getStatus());
    assertTrue(noUrl.getSummary().contains("No enabled SAML providers configure a metadata URL"));
  }

  @Test
  void ssoHealthFailsExpiredSpCertificateAndWarnsSoonExpiringOrUnparseable() {
    Instant expiredAt = SSO_NOW.minusSeconds(3_600L);
    PSAuthInfraCheck expired =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(365 * 86_400L)),
                            new SpCertificate(SpCertificateKind.PRIMARY_ENCRYPTION, expiredAt))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.FAIL, expired.getStatus());
    assertTrue(expired.getSummary().contains("SAML IdP (saml-idp)"));
    assertTrue(expired.getSummary().contains("primary encryption certificate expired"));
    assertTrue(expired.getSummary().contains(expiredAt.toString()));

    // Secondary (staged) certificate expiring soon is distinguished from the primary one.
    Instant expiring = SSO_NOW.plusSeconds(10 * 86_400L);
    PSAuthInfraCheck expiringSoon =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(365 * 86_400L)),
                            new SpCertificate(SpCertificateKind.SECONDARY_SIGNING, expiring))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, expiringSoon.getStatus());
    assertTrue(
        expiringSoon.getSummary().contains("secondary signing certificate expiring"));
    assertTrue(expiringSoon.getSummary().contains("within 30 days"));
    assertFalse(expiringSoon.getSummary().contains("primary signing certificate"));
    assertTrue(expiringSoon.getRemediation().contains("secondary keypairs"));

    // 30 days out is inside the inclusive warning window; one second beyond passes.
    PSAuthInfraCheck boundary =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(30 * 86_400L)))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, boundary.getStatus());
    PSAuthInfraCheck justOutside =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(30 * 86_400L + 1)))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, justOutside.getStatus());

    // Unparseable configured SP certificate material is WARN, not silently ignored.
    PSAuthInfraCheck unparseable =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpProvider(
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_ENCRYPTION, null))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, unparseable.getStatus());
    assertTrue(
        unparseable.getSummary().contains("secondary encryption certificate is unparseable"));

    // Disabled providers do not contribute findings.
    PSAuthInfraCheck disabled =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpAndMetadataProvider(
                            false,
                            List.of(
                                new SpCertificate(
                                    SpCertificateKind.PRIMARY_SIGNING, expiredAt)),
                            "https://idp.example.com/metadata",
                            24,
                            null,
                            "HTTP 503")),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, disabled.getStatus());
    assertTrue(disabled.getSummary().contains("No enabled SAML providers"));
  }

  @Test
  void ssoHealthFailsExpiredOidcSpSigningAndWarnsSoonExpiringOrUnparseable() {
    Instant expiredAt = SSO_NOW.minusSeconds(3_600L);
    // Expired staged secondary is FAIL even though the primary remains healthy (#9659).
    PSAuthInfraCheck expired =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING,
                                SSO_NOW.plusSeconds(365 * 86_400L)),
                            new SpCertificate(SpCertificateKind.SECONDARY_SIGNING, expiredAt))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.FAIL, expired.getStatus());
    assertTrue(expired.getSummary().contains("OIDC IdP (oidc-idp)"));
    assertTrue(expired.getSummary().contains("secondary signing certificate expired"));
    assertTrue(expired.getSummary().contains(expiredAt.toString()));
    assertTrue(expired.getRemediation().contains("OIDC SP signing"));

    // Primary expiring within 30 days is WARN and names only the primary role.
    Instant expiring = SSO_NOW.plusSeconds(10 * 86_400L);
    PSAuthInfraCheck expiringSoon =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(
                                SpCertificateKind.PRIMARY_SIGNING, expiring),
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_SIGNING,
                                SSO_NOW.plusSeconds(365 * 86_400L)))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, expiringSoon.getStatus());
    assertTrue(expiringSoon.getSummary().contains("primary signing certificate expiring"));
    assertTrue(expiringSoon.getSummary().contains("within 30 days"));
    assertFalse(expiringSoon.getSummary().contains("secondary signing certificate"));

    // 30 days out is inside the inclusive warning window; one second beyond passes.
    PSAuthInfraCheck boundary =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_SIGNING,
                                SSO_NOW.plusSeconds(30 * 86_400L)))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, boundary.getStatus());
    PSAuthInfraCheck justOutside =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(
                                SpCertificateKind.SECONDARY_SIGNING,
                                SSO_NOW.plusSeconds(30 * 86_400L + 1)))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, justOutside.getStatus());
    assertTrue(justOutside.getSummary().contains("valid beyond 30 days"));

    // Unparseable configured OIDC signing material is WARN, not silently ignored.
    PSAuthInfraCheck unparseable =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(new SpCertificate(SpCertificateKind.PRIMARY_SIGNING, null))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.WARN, unparseable.getStatus());
    assertTrue(unparseable.getSummary().contains("primary signing certificate is unparseable"));

    // Encryption-kind entries never contribute to the OIDC signing check, and an OIDC
    // provider with no signing certificates passes with the descriptive summary.
    PSAuthInfraCheck encryptionOnly =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(SpCertificateKind.PRIMARY_ENCRYPTION, expiredAt),
                            new SpCertificate(SpCertificateKind.SECONDARY_ENCRYPTION, null))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, encryptionOnly.getStatus());
    assertTrue(encryptionOnly.getSummary().contains("No OIDC SP signing certificates"));
    PSAuthInfraCheck bare =
        findSsoCheck(
            ssoService().evaluateSsoHealth(List.of(oidcSpProvider()), SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_OIDC_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, bare.getStatus());
    assertTrue(bare.getSummary().contains("No OIDC SP signing certificates"));

    // The pre-existing SAML SP check id/status are untouched by OIDC-only findings.
    PSAuthInfraCheck samlSp =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        oidcSpProvider(
                            new SpCertificate(SpCertificateKind.PRIMARY_SIGNING, expiredAt))),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_SP_CERTIFICATE);
    assertEquals(PSAuthCheckStatus.PASS, samlSp.getStatus());
    assertTrue(samlSp.getSummary().contains("No enabled SAML providers"));
  }

  @Test
  void ssoHealthWarnsWhenMetadataRefreshFailedOrStale() {
    String url = "https://idp.example.com/metadata";

    // Last refresh recorded an error (manual-only provider) is a WARN finding.
    PSAuthInfraCheck failed =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpAndMetadataProvider(
                            true, List.of(), url, 0, null, "HTTP 503 from idp.example.com")),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.WARN, failed.getStatus());
    assertTrue(failed.getSummary().contains("last metadata refresh failed: HTTP 503"));
    assertTrue(failed.getRemediation().contains("Open SSO Providers"));

    // Scheduled refresh overdue beyond the interval plus the hourly tick grace is stale.
    Instant staleLast = SSO_NOW.minusSeconds(26 * 3_600L);
    PSAuthInfraCheck stale =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpAndMetadataProvider(
                            true, List.of(), url, 24, staleLast.toString(), null)),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.WARN, stale.getStatus());
    assertTrue(stale.getSummary().contains("scheduled metadata refresh is stale"));
    assertTrue(stale.getSummary().contains(staleLast.toString()));

    // Inside interval + grace (25h for a 24h interval) is still healthy.
    PSAuthInfraCheck withinGrace =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpAndMetadataProvider(
                            true, List.of(), url, 24, SSO_NOW.minusSeconds(24 * 3_600L).toString(), null)),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.PASS, withinGrace.getStatus());

    // Scheduled refresh that never succeeded and an unreadable timestamp are both WARN.
    PSAuthInfraCheck never =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(samlSpAndMetadataProvider(true, List.of(), url, 24, null, null)),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.WARN, never.getStatus());
    assertTrue(never.getSummary().contains("has no successful refresh yet"));
    PSAuthInfraCheck unreadable =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(
                        samlSpAndMetadataProvider(
                            true, List.of(), url, 24, "not-a-timestamp", null)),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.WARN, unreadable.getStatus());
    assertTrue(unreadable.getSummary().contains("timestamp is unreadable"));

    // Manual-only provider with no successful refresh yet and no error passes.
    PSAuthInfraCheck manualOnly =
        findSsoCheck(
            ssoService()
                .evaluateSsoHealth(
                    List.of(samlSpAndMetadataProvider(true, List.of(), url, 0, null, null)),
                    SSO_NOW),
            PSAuthReadinessService.CHECK_SSO_SAML_METADATA_REFRESH);
    assertEquals(PSAuthCheckStatus.PASS, manualOnly.getStatus());
  }

  private static TokenExpiry scimToken(Instant expiresAt) {
    return new TokenExpiry(expiresAt, false, false);
  }

  private static TokenExpiry scimOverlapToken(Instant expiresAt) {
    return new TokenExpiry(expiresAt, true, false);
  }

  private static PSScimProvisioningReadinessInput scimInput(
      boolean enabled, TokenExpiry... tokens) {
    return new PSScimProvisioningReadinessInput(
        enabled, tokens.length > 0, List.of(tokens));
  }

  private static PSAuthInfraCheck scimCheck(
      PSScimProvisioningReadinessInput input, Instant now) {
    List<PSAuthInfraCheck> checks = ssoService().evaluateScimHealth(input, now);
    assertEquals(1, checks.size());
    return checks.get(0);
  }

  @Test
  void scimHealthPassesWhenDisabledOrNoTokensConfigured() {
    PSAuthInfraCheck disabled =
        scimCheck(
            scimInput(false, scimToken(SSO_NOW.minusSeconds(86_400L))),
            SSO_NOW);
    assertEquals(PSAuthReadinessService.CHECK_SSO_SCIM_TOKEN, disabled.getCode());
    assertEquals(PSAuthCheckStatus.PASS, disabled.getStatus());
    assertTrue(disabled.getSummary().contains("disabled"));

    PSAuthInfraCheck noTokens =
        scimCheck(scimInput(true), SSO_NOW);
    assertEquals(PSAuthCheckStatus.PASS, noTokens.getStatus());
    assertTrue(noTokens.getSummary().contains("no bearer tokens configured"));

    PSAuthInfraCheck nullInput = scimCheck(null, SSO_NOW);
    assertEquals(PSAuthCheckStatus.PASS, nullInput.getStatus());
  }

  @Test
  void scimHealthPassesForHealthyTokensIncludingNeverExpiring() {
    PSAuthInfraCheck check =
        scimCheck(
            scimInput(
                true,
                scimToken(SSO_NOW.plusSeconds(365 * 86_400L)),
                scimToken(null)),
            SSO_NOW);
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertTrue(check.getSummary().contains("All 2 configured SCIM bearer token(s)"));
    assertTrue(check.getSummary().contains("beyond 30 days"));
    assertEquals("", check.getRemediation());
  }

  @Test
  void scimHealthWarnsWhenTokenExpiresWithinThirtyDays() {
    Instant expiring = SSO_NOW.plusSeconds(10 * 86_400L);
    PSAuthInfraCheck check =
        scimCheck(
            scimInput(true, scimToken(SSO_NOW.plusSeconds(365 * 86_400L)), scimToken(expiring)),
            SSO_NOW);
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(check.getSummary().contains("1 configured SCIM bearer token(s) expiring within 30 days"));
    assertTrue(check.getSummary().contains(expiring.toString()));
    assertTrue(check.getRemediation().contains("SCIM Provisioning"));

    // Exactly 30 days out is still inside the inclusive warning window; one second beyond passes.
    PSAuthInfraCheck boundary =
        scimCheck(scimInput(true, scimToken(SSO_NOW.plusSeconds(30 * 86_400L))), SSO_NOW);
    assertEquals(PSAuthCheckStatus.WARN, boundary.getStatus());
    PSAuthInfraCheck justOutside =
        scimCheck(
            scimInput(true, scimToken(SSO_NOW.plusSeconds(30 * 86_400L + 1))), SSO_NOW);
    assertEquals(PSAuthCheckStatus.PASS, justOutside.getStatus());
  }

  @Test
  void scimHealthWarnsWhenOverlapGraceDeadlineClosesWithinThirtyDays() {
    Instant graceDeadline = SSO_NOW.plusSeconds(5 * 86_400L);
    PSAuthInfraCheck check =
        scimCheck(
            scimInput(
                true,
                scimToken(SSO_NOW.plusSeconds(365 * 86_400L)),
                scimOverlapToken(graceDeadline)),
            SSO_NOW);
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(
        check.getSummary().contains("previous overlap token grace deadline closes"));
    assertTrue(check.getSummary().contains(graceDeadline.toString()));
  }

  @Test
  void scimHealthFailsWhenTokenExpiredUnparseableOrOverlapWindowEnded() {
    Instant expiredAt = SSO_NOW.minusSeconds(3_600L);
    PSAuthInfraCheck expired =
        scimCheck(scimInput(true, scimToken(expiredAt)), SSO_NOW);
    assertEquals(PSAuthCheckStatus.FAIL, expired.getStatus());
    assertTrue(expired.getSummary().contains("1 of 1 configured SCIM bearer token(s) expired"));
    assertTrue(expired.getSummary().contains(expiredAt.toString()));

    PSAuthInfraCheck unparseable =
        scimCheck(scimInput(true, new TokenExpiry(null, false, true)), SSO_NOW);
    assertEquals(PSAuthCheckStatus.FAIL, unparseable.getStatus());
    assertTrue(unparseable.getSummary().contains("unparseable expiry"));

    Instant overlapExpiredAt = SSO_NOW.minusSeconds(60L);
    PSAuthInfraCheck overlapEnded =
        scimCheck(scimInput(true, scimOverlapToken(overlapExpiredAt)), SSO_NOW);
    assertEquals(PSAuthCheckStatus.FAIL, overlapEnded.getStatus());
    assertTrue(overlapEnded.getSummary().contains("previous overlap token grace window has ended"));

    // Mixed expired + expiring-soon tokens report FAIL with both findings.
    Instant expiring = SSO_NOW.plusSeconds(2 * 86_400L);
    PSAuthInfraCheck mixed =
        scimCheck(
            scimInput(true, scimToken(expiredAt), scimToken(expiring)), SSO_NOW);
    assertEquals(PSAuthCheckStatus.FAIL, mixed.getStatus());
    assertTrue(mixed.getSummary().contains("expired"));
    assertTrue(mixed.getSummary().contains("expiring within 30 days"));
  }

  @Test
  void ssoAccountLinkHealthPassesWhenDatabaseBackedAndImportRecorded() {
    List<PSAuthInfraCheck> checks =
        ssoService()
            .evaluateSsoAccountLinkHealth(
                new PSSsoAccountLinkReadinessInput(true, true, 3), SSO_NOW);
    assertEquals(1, checks.size());
    PSAuthInfraCheck check = checks.get(0);
    assertEquals(PSAuthReadinessService.CHECK_SSO_ACCOUNT_LINKS, check.getCode());
    assertEquals("SSO_ACCOUNT_LINKS", check.getCode());
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertTrue(check.getSummary().contains("shared database"));
    assertTrue(check.getSummary().contains("3 link(s)"));
    assertEquals("", check.getRemediation());
  }

  private static final AtomicLong CERT_SERIALS = new AtomicLong(1);

  private static X509Certificate testCertificate(String cn, Instant notBefore, Instant notAfter)
      throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    KeyPair keyPair = generator.generateKeyPair();
    X500Name name = new X500Name("CN=" + cn);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(
            name,
            BigInteger.valueOf(CERT_SERIALS.getAndIncrement()),
            Date.from(notBefore),
            Date.from(notAfter),
            name,
            keyPair.getPublic());
    builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(true));
    ContentSigner signer =
        new JcaContentSignerBuilder("SHA256withECDSA").build(keyPair.getPrivate());
    return new JcaX509CertificateConverter().getCertificate(builder.build(signer));
  }

  private static void writeKeystore(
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

  private static Path writeCertificatePem(Path path, X509Certificate certificate) throws Exception {
    String base64 =
        Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII))
            .encodeToString(certificate.getEncoded());
    Files.writeString(
        path,
        "-----BEGIN CERTIFICATE-----\n" + base64 + "\n-----END CERTIFICATE-----\n",
        StandardCharsets.US_ASCII);
    return path;
  }

  private static PSAuthInfraCheck trustAnchorCheck(Properties props) {
    IPSAuthMailService mailService = mock(IPSAuthMailService.class);
    when(mailService.resolveEffectiveConfig()).thenReturn(validMailConfig());
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    when(dao.checkSchemaTablesPresent()).thenReturn(allTablesPresent());
    PSAuthReadinessService service =
        new PSAuthReadinessService(mailService, dao, () -> props, () -> null);
    return findCheck(
        service.evaluateInfrastructure(), PSAuthReadinessService.CHECK_WEBAUTHN_TRUST_ANCHORS);
  }

  private static final String AAGUID_ALLOWED = "11111111-1111-1111-1111-111111111111";
  private static final String AAGUID_OTHER = "22222222-2222-2222-2222-222222222222";

  @Test
  void webauthnTrustAnchorCheckPassesByDefault() {
    PSAuthInfraCheck check = trustAnchorCheck(new Properties());
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertEquals("WebAuthn Attestation & Trust Anchors", check.getLabel());
    assertTrue(check.getSummary().contains("Attestation policy 'none'"));
    assertTrue(check.getSummary().contains("no trust-anchor keystore"));
    assertEquals("", check.getRemediation());
  }

  @Test
  void webauthnTrustAnchorCheckFailsForInvalidScalarSettingsWithoutConfiguredAnchors() {
    // PSWebAuthnTrustAnchorResolver.resolveConfig() validates keystoreType and
    // mdsCacheMinutes unconditionally, so readiness must FAIL on invalid scalars even
    // when no keystore path / MDS URL is configured (no false PASS).
    Properties badCacheNoMds = new Properties();
    badCacheNoMds.setProperty("auth.webauthn.trustAnchors.mdsCacheMinutes", "99999");
    PSAuthInfraCheck badCacheCheck = trustAnchorCheck(badCacheNoMds);
    assertEquals(PSAuthCheckStatus.FAIL, badCacheCheck.getStatus());
    assertTrue(badCacheCheck.getSummary().contains("must be between 1 and 10080"));

    Properties nonIntegerCacheNoMds = new Properties();
    nonIntegerCacheNoMds.setProperty("auth.webauthn.trustAnchors.mdsCacheMinutes", "not-a-number");
    PSAuthInfraCheck nonIntegerCacheCheck = trustAnchorCheck(nonIntegerCacheNoMds);
    assertEquals(PSAuthCheckStatus.FAIL, nonIntegerCacheCheck.getStatus());
    assertTrue(nonIntegerCacheCheck.getSummary().contains("must be an integer between 1 and 10080"));

    Properties badTypeNoKeystore = new Properties();
    badTypeNoKeystore.setProperty("auth.webauthn.trustAnchors.keystoreType", "JCEKS");
    PSAuthInfraCheck badTypeCheck = trustAnchorCheck(badTypeNoKeystore);
    assertEquals(PSAuthCheckStatus.FAIL, badTypeCheck.getStatus());
    assertTrue(badTypeCheck.getSummary().contains("must be JKS or PKCS12"));

    Properties validScalarsNoAnchors = new Properties();
    validScalarsNoAnchors.setProperty("auth.webauthn.trustAnchors.keystoreType", "PKCS12");
    validScalarsNoAnchors.setProperty("auth.webauthn.trustAnchors.mdsCacheMinutes", "1440");
    PSAuthInfraCheck validScalarsCheck = trustAnchorCheck(validScalarsNoAnchors);
    assertEquals(PSAuthCheckStatus.PASS, validScalarsCheck.getStatus());
  }

  @Test
  void webauthnTrustAnchorCheckFailsForInvalidAttestationAndAaguidLists() {
    Properties invalidAttestation = new Properties();
    invalidAttestation.setProperty("auth.webauthn.attestation", "indirect");
    PSAuthInfraCheck attestationCheck = trustAnchorCheck(invalidAttestation);
    assertEquals(PSAuthCheckStatus.FAIL, attestationCheck.getStatus());
    assertTrue(attestationCheck.getSummary().contains("must be none or direct"));

    Properties malformedAaguid = new Properties();
    malformedAaguid.setProperty("auth.webauthn.allowedAaguids", "not-a-uuid");
    PSAuthInfraCheck malformedCheck = trustAnchorCheck(malformedAaguid);
    assertEquals(PSAuthCheckStatus.FAIL, malformedCheck.getStatus());
    assertTrue(malformedCheck.getSummary().contains("Invalid AAGUID"));

    Properties blankAaguid = new Properties();
    blankAaguid.setProperty("auth.webauthn.blockedAaguids", AAGUID_ALLOWED + ", ");
    PSAuthInfraCheck blankCheck = trustAnchorCheck(blankAaguid);
    assertEquals(PSAuthCheckStatus.FAIL, blankCheck.getStatus());
    assertTrue(blankCheck.getSummary().contains("Invalid AAGUID"));

    Properties partialConflict = new Properties();
    partialConflict.setProperty(
        "auth.webauthn.allowedAaguids", AAGUID_ALLOWED + "," + AAGUID_OTHER);
    partialConflict.setProperty("auth.webauthn.blockedAaguids", AAGUID_ALLOWED);
    PSAuthInfraCheck conflictCheck = trustAnchorCheck(partialConflict);
    assertEquals(PSAuthCheckStatus.WARN, conflictCheck.getStatus());
    assertTrue(conflictCheck.getSummary().contains("appear in both"));
    assertTrue(conflictCheck.getSummary().contains(AAGUID_ALLOWED));
    assertTrue(conflictCheck.getRemediation().contains("allowedAaguids/blockedAaguids"));

    Properties totalConflict = new Properties();
    totalConflict.setProperty("auth.webauthn.allowedAaguids", AAGUID_ALLOWED);
    totalConflict.setProperty("auth.webauthn.blockedAaguids", AAGUID_ALLOWED);
    PSAuthInfraCheck totalConflictCheck = trustAnchorCheck(totalConflict);
    assertEquals(PSAuthCheckStatus.FAIL, totalConflictCheck.getStatus());
    assertTrue(totalConflictCheck.getSummary().contains("no authenticator can register"));
  }

  @Test
  void webauthnTrustAnchorCheckWarnsForDirectAttestationWithoutAnchors() {
    Properties props = new Properties();
    props.setProperty("auth.webauthn.attestation", "direct");
    PSAuthInfraCheck check = trustAnchorCheck(props);
    assertEquals(PSAuthCheckStatus.WARN, check.getStatus());
    assertTrue(check.getSummary().contains("direct is configured without any trust anchors"));
    assertTrue(check.getRemediation().contains("auth.webauthn.trustAnchors.*"));
  }

  @Test
  void webauthnTrustAnchorCheckPassesWithValidKeystoreAndNeverLeaksPassword(@TempDir Path dir)
      throws Exception {
    Instant now = Instant.now();
    Path keystore = dir.resolve("webauthn-trust-anchors.p12");
    // mkd-code-review[secrets.heuristic]: test-only fixture keystore password proving it never
    // appears in readiness output (issue #9840).
    // gitleaks:allow
    String password = "SuperSecret-TrustAnchor-Pw!";
    writeKeystore(
        keystore,
        "PKCS12",
        password,
        Map.of(
            "manufacturer-root",
            testCertificate("Manufacturer Root", now.minusSeconds(3_600), now.plusSeconds(365 * 86_400L))));

    Properties props = new Properties();
    props.setProperty("auth.webauthn.attestation", "direct");
    props.setProperty("auth.webauthn.trustAnchors.keystorePath", keystore.toString());
    props.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    props.setProperty("auth.webauthn.trustAnchors.keystoreType", "PKCS12");

    IPSAuthMailService mailService = mock(IPSAuthMailService.class);
    when(mailService.resolveEffectiveConfig()).thenReturn(validMailConfig());
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    when(dao.checkSchemaTablesPresent()).thenReturn(allTablesPresent());
    PSAuthReadinessService service =
        new PSAuthReadinessService(mailService, dao, () -> props, () -> null);
    PSAuthInfraReport report = service.evaluateInfrastructure();

    PSAuthInfraCheck check = findCheck(report, PSAuthReadinessService.CHECK_WEBAUTHN_TRUST_ANCHORS);
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertTrue(check.getSummary().contains("Attestation policy 'direct'"));
    assertTrue(check.getSummary().contains("trust-anchor keystore"));
    assertTrue(check.getSummary().contains("1 certificate(s), PKCS12"));
    assertEquals("", check.getRemediation());
    for (PSAuthInfraCheck anyCheck : report.getChecks()) {
      assertFalse(anyCheck.getSummary().contains(password), "summary leaked password");
      assertFalse(anyCheck.getRemediation().contains(password), "remediation leaked password");
      assertFalse(anyCheck.getLabel().contains(password), "label leaked password");
    }
  }

  @Test
  void webauthnTrustAnchorCheckFailsForMissingUnreadableEmptyOrExpiredKeystore(@TempDir Path dir)
      throws Exception {
    Instant now = Instant.now();
    String password = "RightPassword-1";

    Properties missing = new Properties();
    missing.setProperty(
        "auth.webauthn.trustAnchors.keystorePath", dir.resolve("missing.p12").toString());
    missing.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    PSAuthInfraCheck missingCheck = trustAnchorCheck(missing);
    assertEquals(PSAuthCheckStatus.FAIL, missingCheck.getStatus());
    assertTrue(missingCheck.getSummary().contains("keystore not found"));

    Path valid = dir.resolve("valid.p12");
    writeKeystore(
        valid,
        "PKCS12",
        password,
        Map.of(
            "root",
            testCertificate("Root", now.minusSeconds(3_600), now.plusSeconds(365 * 86_400L))));

    Properties wrongPassword = new Properties();
    wrongPassword.setProperty("auth.webauthn.trustAnchors.keystorePath", valid.toString());
    wrongPassword.setProperty("auth.webauthn.trustAnchors.keystorePassword", "WrongSecret-9");
    PSAuthInfraCheck wrongPasswordCheck = trustAnchorCheck(wrongPassword);
    assertEquals(PSAuthCheckStatus.FAIL, wrongPasswordCheck.getStatus());
    assertTrue(wrongPasswordCheck.getSummary().contains("could not be loaded"));
    assertFalse(wrongPasswordCheck.getSummary().contains("WrongSecret-9"));
    assertFalse(wrongPasswordCheck.getRemediation().contains("WrongSecret-9"));

    Properties badType = new Properties();
    badType.setProperty("auth.webauthn.trustAnchors.keystorePath", valid.toString());
    badType.setProperty("auth.webauthn.trustAnchors.keystoreType", "JCEKS");
    PSAuthInfraCheck badTypeCheck = trustAnchorCheck(badType);
    assertEquals(PSAuthCheckStatus.FAIL, badTypeCheck.getStatus());
    assertTrue(badTypeCheck.getSummary().contains("must be JKS or PKCS12"));

    Path empty = dir.resolve("empty.p12");
    writeKeystore(empty, "PKCS12", password, Map.of());
    Properties emptyProps = new Properties();
    emptyProps.setProperty("auth.webauthn.trustAnchors.keystorePath", empty.toString());
    emptyProps.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    PSAuthInfraCheck emptyCheck = trustAnchorCheck(emptyProps);
    assertEquals(PSAuthCheckStatus.FAIL, emptyCheck.getStatus());
    assertTrue(emptyCheck.getSummary().contains("contains no X.509 certificates"));

    Path expiredStore = dir.resolve("expired.p12");
    writeKeystore(
        expiredStore,
        "PKCS12",
        password,
        Map.of(
            "root",
            testCertificate("Old Root", now.minusSeconds(2 * 365 * 86_400L), now.minusSeconds(60))));
    Properties expiredProps = new Properties();
    expiredProps.setProperty("auth.webauthn.trustAnchors.keystorePath", expiredStore.toString());
    expiredProps.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    PSAuthInfraCheck expiredCheck = trustAnchorCheck(expiredProps);
    assertEquals(PSAuthCheckStatus.FAIL, expiredCheck.getStatus());
    assertTrue(expiredCheck.getSummary().contains("are expired"));
  }

  @Test
  void webauthnTrustAnchorCheckWarnsForExpiringOrMixedKeystoreCertificates(@TempDir Path dir)
      throws Exception {
    Instant now = Instant.now();
    String password = "StorePw-2";
    Path expiring = dir.resolve("expiring.jks");
    writeKeystore(
        expiring,
        "JKS",
        password,
        Map.of(
            "soon",
            testCertificate("Soon Root", now.minusSeconds(3_600), now.plusSeconds(10 * 86_400L))));
    Properties expiringProps = new Properties();
    expiringProps.setProperty("auth.webauthn.trustAnchors.keystorePath", expiring.toString());
    expiringProps.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    PSAuthInfraCheck expiringCheck = trustAnchorCheck(expiringProps);
    assertEquals(PSAuthCheckStatus.WARN, expiringCheck.getStatus());
    assertTrue(expiringCheck.getSummary().contains("expire within 30 days"));

    Path mixed = dir.resolve("mixed.jks");
    writeKeystore(
        mixed,
        "JKS",
        password,
        Map.of(
            "expired",
            testCertificate("Old Root", now.minusSeconds(2 * 365 * 86_400L), now.minusSeconds(60)),
            "valid",
            testCertificate("New Root", now.minusSeconds(3_600), now.plusSeconds(365 * 86_400L))));
    Properties mixedProps = new Properties();
    mixedProps.setProperty("auth.webauthn.trustAnchors.keystorePath", mixed.toString());
    mixedProps.setProperty("auth.webauthn.trustAnchors.keystorePassword", password);
    PSAuthInfraCheck mixedCheck = trustAnchorCheck(mixedProps);
    assertEquals(PSAuthCheckStatus.WARN, mixedCheck.getStatus());
    assertTrue(mixedCheck.getSummary().contains("are expired"));
  }

  @Test
  void webauthnTrustAnchorCheckValidatesFidoMdsConfiguration(@TempDir Path dir) throws Exception {
    Instant now = Instant.now();
    Path validRoot =
        writeCertificatePem(
            dir.resolve("mds-root.pem"),
            testCertificate("MDS Root", now.minusSeconds(3_600), now.plusSeconds(365 * 86_400L)));

    Properties nonHttps = new Properties();
    nonHttps.setProperty("auth.webauthn.trustAnchors.mdsMetadataUrl", "http://mds.example.com/blob");
    nonHttps.setProperty("auth.webauthn.trustAnchors.mdsRootCertificatePath", validRoot.toString());
    PSAuthInfraCheck nonHttpsCheck = trustAnchorCheck(nonHttps);
    assertEquals(PSAuthCheckStatus.FAIL, nonHttpsCheck.getStatus());
    assertTrue(nonHttpsCheck.getSummary().contains("must be an https:// URL"));

    Properties missingRoot = new Properties();
    missingRoot.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    PSAuthInfraCheck missingRootCheck = trustAnchorCheck(missingRoot);
    assertEquals(PSAuthCheckStatus.FAIL, missingRootCheck.getStatus());
    assertTrue(missingRootCheck.getSummary().contains("is required when"));

    Properties missingRootFile = new Properties();
    missingRootFile.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    missingRootFile.setProperty(
        "auth.webauthn.trustAnchors.mdsRootCertificatePath",
        dir.resolve("nope.pem").toString());
    PSAuthInfraCheck missingRootFileCheck = trustAnchorCheck(missingRootFile);
    assertEquals(PSAuthCheckStatus.FAIL, missingRootFileCheck.getStatus());
    assertTrue(missingRootFileCheck.getSummary().contains("root certificate not found"));

    Path garbage = Files.writeString(dir.resolve("garbage.pem"), "not a certificate");
    Properties garbageProps = new Properties();
    garbageProps.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    garbageProps.setProperty(
        "auth.webauthn.trustAnchors.mdsRootCertificatePath", garbage.toString());
    PSAuthInfraCheck garbageCheck = trustAnchorCheck(garbageProps);
    assertEquals(PSAuthCheckStatus.FAIL, garbageCheck.getStatus());
    assertTrue(garbageCheck.getSummary().contains("not a valid X.509 certificate"));

    Properties expiredRoot = new Properties();
    expiredRoot.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    expiredRoot.setProperty(
        "auth.webauthn.trustAnchors.mdsRootCertificatePath",
        writeCertificatePem(
                dir.resolve("old-root.pem"),
                testCertificate(
                    "Old MDS Root", now.minusSeconds(2 * 365 * 86_400L), now.minusSeconds(60)))
            .toString());
    PSAuthInfraCheck expiredRootCheck = trustAnchorCheck(expiredRoot);
    assertEquals(PSAuthCheckStatus.FAIL, expiredRootCheck.getStatus());
    assertTrue(expiredRootCheck.getSummary().contains("MDS root certificate is expired"));

    Properties expiringRoot = new Properties();
    expiringRoot.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    expiringRoot.setProperty(
        "auth.webauthn.trustAnchors.mdsRootCertificatePath",
        writeCertificatePem(
                dir.resolve("soon-root.pem"),
                testCertificate(
                    "Soon MDS Root", now.minusSeconds(3_600), now.plusSeconds(10 * 86_400L)))
            .toString());
    PSAuthInfraCheck expiringRootCheck = trustAnchorCheck(expiringRoot);
    assertEquals(PSAuthCheckStatus.WARN, expiringRootCheck.getStatus());
    assertTrue(expiringRootCheck.getSummary().contains("expires within 30 days"));

    Properties badCache = new Properties();
    badCache.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    badCache.setProperty("auth.webauthn.trustAnchors.mdsRootCertificatePath", validRoot.toString());
    badCache.setProperty("auth.webauthn.trustAnchors.mdsCacheMinutes", "99999");
    PSAuthInfraCheck badCacheCheck = trustAnchorCheck(badCache);
    assertEquals(PSAuthCheckStatus.FAIL, badCacheCheck.getStatus());
    assertTrue(badCacheCheck.getSummary().contains("must be between 1 and 10080"));

    Properties rootWithoutUrl = new Properties();
    rootWithoutUrl.setProperty(
        "auth.webauthn.trustAnchors.mdsRootCertificatePath", validRoot.toString());
    PSAuthInfraCheck rootWithoutUrlCheck = trustAnchorCheck(rootWithoutUrl);
    assertEquals(PSAuthCheckStatus.WARN, rootWithoutUrlCheck.getStatus());
    assertTrue(rootWithoutUrlCheck.getSummary().contains("is ignored"));

    Properties validMds = new Properties();
    validMds.setProperty(
        "auth.webauthn.trustAnchors.mdsMetadataUrl", "https://mds.example.com/blob");
    validMds.setProperty("auth.webauthn.trustAnchors.mdsRootCertificatePath", validRoot.toString());
    PSAuthInfraCheck validMdsCheck = trustAnchorCheck(validMds);
    assertEquals(PSAuthCheckStatus.PASS, validMdsCheck.getStatus());
    assertTrue(validMdsCheck.getSummary().contains("FIDO MDS metadata https://mds.example.com/blob"));
  }

  @Test
  void ssoAccountLinkHealthWarnsForLegacyFileModePendingImportAndUnavailableSnapshot() {
    PSAuthInfraCheck legacy =
        ssoService()
            .evaluateSsoAccountLinkHealth(
                new PSSsoAccountLinkReadinessInput(false, false, 2), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, legacy.getStatus());
    assertTrue(legacy.getSummary().contains("node-local legacy JSON registry"));
    assertTrue(legacy.getSummary().contains("account-links.json"));
    assertTrue(legacy.getRemediation().contains("PSX_SSO_ACCOUNT_LINK"));

    PSAuthInfraCheck pendingImport =
        ssoService()
            .evaluateSsoAccountLinkHealth(
                new PSSsoAccountLinkReadinessInput(true, false, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, pendingImport.getStatus());
    assertTrue(pendingImport.getSummary().contains("has not been recorded yet"));

    PSAuthInfraCheck unavailable = ssoService().evaluateSsoAccountLinkHealth(null, SSO_NOW).get(0);
    assertEquals(PSAuthCheckStatus.WARN, unavailable.getStatus());
    assertTrue(unavailable.getSummary().contains("unavailable"));
  }

  @Test
  void ssoIdpConfigStorageHealthPassesWhenDatabaseBackedAndImportRecorded() {
    List<PSAuthInfraCheck> checks =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(true, true, false, 4), SSO_NOW);
    assertEquals(1, checks.size());
    PSAuthInfraCheck check = checks.get(0);
    assertEquals(PSAuthReadinessService.CHECK_SSO_IDP_CONFIG_STORAGE, check.getCode());
    assertEquals("SSO_IDP_CONFIG_STORAGE", check.getCode());
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertTrue(check.getSummary().contains("shared database"));
    assertTrue(check.getSummary().contains("4 provider(s)"));
    assertEquals("", check.getRemediation());
  }

  @Test
  void ssoIdpConfigStorageHealthWarnsForLegacyFileModePendingImportAndUnavailableSnapshot() {
    PSAuthInfraCheck legacy =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(false, false, false, 2), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, legacy.getStatus());
    assertTrue(legacy.getSummary().contains("node-local legacy JSON registry"));
    assertTrue(legacy.getSummary().contains("idp-configs.json"));
    assertTrue(legacy.getRemediation().contains("PSX_SSO_IDP_CONFIG"));

    PSAuthInfraCheck pendingImport =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(true, false, true, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, pendingImport.getStatus());
    assertTrue(pendingImport.getSummary().contains("has not been imported yet"));

    PSAuthInfraCheck unavailable =
        ssoService().evaluateSsoIdpConfigStorageHealth(null, SSO_NOW).get(0);
    assertEquals(PSAuthCheckStatus.WARN, unavailable.getStatus());
    assertTrue(unavailable.getSummary().contains("unavailable"));
  }

  @Test
  void ssoIdpConfigStorageHealthPassesOnFreshInstallWithNoLegacyMigrationRequired() {
    PSAuthInfraCheck fresh =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(true, false, false, 0), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.PASS, fresh.getStatus());
    assertTrue(fresh.getSummary().contains("shared database"));
    assertTrue(fresh.getSummary().contains("no legacy registry to migrate"));
    assertEquals("", fresh.getRemediation());
  }

  @Test
  void ssoIdpConfigStorageHealthWarnsWhenProviderCountUnavailableDuringDatabaseOutage() {
    // (true, false, false, -1): fresh install, no legacy file, but the count is unknown
    // because every DB snapshot call failed. Must be WARN/unavailable, never the
    // fresh-install PASS "(no legacy registry to migrate)" (#9825 review).
    PSAuthInfraCheck freshOutage =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(true, false, false, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, freshOutage.getStatus());
    assertTrue(freshOutage.getSummary().contains("unavailable"));
    assertFalse(freshOutage.getSummary().contains("no legacy registry to migrate"));
    assertTrue(freshOutage.getRemediation().contains("PSX_SSO_IDP_CONFIG"));

    // (true, true, false, -1): import recorded, but the count still cannot be read.
    PSAuthInfraCheck importedOutage =
        ssoService()
            .evaluateSsoIdpConfigStorageHealth(
                new PSSsoIdpConfigReadinessInput(true, true, false, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, importedOutage.getStatus());
    assertTrue(importedOutage.getSummary().contains("unavailable"));
    assertTrue(importedOutage.getRemediation().contains("PSX_SSO_IDP_CONFIG"));
  }

  @Test
  void scimStorageHealthPassesWhenDatabaseBackedAndImportRecorded() {
    List<PSAuthInfraCheck> checks =
        ssoService()
            .evaluateScimStorageHealth(new PSScimStorageReadinessInput(true, true, 2), SSO_NOW);
    assertEquals(1, checks.size());
    PSAuthInfraCheck check = checks.get(0);
    assertEquals(PSAuthReadinessService.CHECK_SSO_SCIM_STORAGE, check.getCode());
    assertEquals("SSO_SCIM_STORAGE", check.getCode());
    assertEquals(PSAuthCheckStatus.PASS, check.getStatus());
    assertTrue(check.getSummary().contains("shared database"));
    assertTrue(check.getSummary().contains("2 bearer token(s)"));
    assertEquals("", check.getRemediation());
  }

  @Test
  void scimStorageHealthWarnsWhenTokenCountUnavailableDuringDatabaseOutage() {
    // (true, true, -1): import recorded (marker query succeeded) but the configuration load
    // failed, so the token count is unknown. Must be WARN/unavailable, never PASS (#9825 review).
    PSAuthInfraCheck outage =
        ssoService()
            .evaluateScimStorageHealth(new PSScimStorageReadinessInput(true, true, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, outage.getStatus());
    assertTrue(outage.getSummary().contains("unavailable"));
    assertFalse(outage.getSummary().contains("is stored in the shared database"));
    assertTrue(outage.getRemediation().contains("PSX_SCIM_CONFIG"));
  }

  @Test
  void scimStorageHealthWarnsForLegacyFileModePendingImportAndUnavailableSnapshot() {
    PSAuthInfraCheck legacy =
        ssoService()
            .evaluateScimStorageHealth(new PSScimStorageReadinessInput(false, false, 1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, legacy.getStatus());
    assertTrue(legacy.getSummary().contains("node-local legacy JSON registries"));
    assertTrue(legacy.getSummary().contains("rxconfig/Scim"));
    assertTrue(legacy.getRemediation().contains("PSX_SCIM_CONFIG"));

    PSAuthInfraCheck pendingImport =
        ssoService()
            .evaluateScimStorageHealth(new PSScimStorageReadinessInput(true, false, -1), SSO_NOW)
            .get(0);
    assertEquals(PSAuthCheckStatus.WARN, pendingImport.getStatus());
    assertTrue(pendingImport.getSummary().contains("has not been recorded yet"));

    PSAuthInfraCheck unavailable =
        ssoService().evaluateScimStorageHealth(null, SSO_NOW).get(0);
    assertEquals(PSAuthCheckStatus.WARN, unavailable.getStatus());
    assertTrue(unavailable.getSummary().contains("unavailable"));
  }
}
