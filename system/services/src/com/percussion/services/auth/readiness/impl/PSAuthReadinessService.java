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

import com.percussion.server.PSServer;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig;
import com.percussion.services.auth.mail.PSAuthMailConfig.ConfigSource;
import com.percussion.services.auth.mfa.impl.PSWebAuthnConfigResolver;
import com.percussion.services.auth.mfa.impl.PSWebAuthnTrustAnchorResolver;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.services.auth.readiness.PSScimProvisioningReadinessInput;
import com.percussion.services.auth.readiness.PSScimStorageReadinessInput;
import com.percussion.services.auth.readiness.PSSsoAccountLinkReadinessInput;
import com.percussion.services.auth.readiness.PSSsoIdpConfigReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput;
import com.percussion.system.utils.PSBaseBean;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.cert.Certificate;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;
import java.util.Set;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;

/** Evaluates infrastructure prerequisites for authentication, MFA, WebAuthn, and recovery. */
@PSBaseBean("sys_authReadinessService")
public class PSAuthReadinessService implements IPSAuthReadinessService {

  public static final String PROP_MFA_MODE = "auth.mfa.mode";
  public static final String PROP_PUBLIC_BASE_URL = "auth.publicBaseUrl";
  public static final String PROP_WEBAUTHN_RP_ID = "auth.webauthn.rpId";
  public static final String PROP_WEBAUTHN_ALLOWED_ORIGINS = "auth.webauthn.allowedOrigins";
  public static final String PROP_PASSWORD_MIN_LENGTH = "auth.password.minLength";

  /** SAML IdP certificates expiring within this window are reported as WARN (#9276). */
  public static final int SAML_CERT_EXPIRY_WARN_DAYS = 30;

  /** SCIM bearer tokens expiring within this window are reported as WARN (#9433). */
  public static final int SCIM_TOKEN_EXPIRY_WARN_DAYS = 30;

  /**
   * Grace beyond a scheduled SAML metadata refresh interval before the schedule is reported stale
   * (#9484): the background refresher ticks hourly, so one extra hour covers the tick cadence.
   */
  public static final int SAML_METADATA_REFRESH_STALE_GRACE_HOURS = 1;

  public static final String CHECK_SSO_SAML_CERTIFICATE = "SSO_SAML_CERTIFICATE";
  public static final String CHECK_SSO_SAML_SP_CERTIFICATE = "SSO_SAML_SP_CERTIFICATE";
  public static final String CHECK_SSO_SAML_METADATA_REFRESH = "SSO_SAML_METADATA_REFRESH";
  public static final String CHECK_SSO_OIDC_CONFIGURATION = "SSO_OIDC_CONFIGURATION";
  public static final String CHECK_SSO_OIDC_SP_CERTIFICATE = "SSO_OIDC_SP_CERTIFICATE";
  public static final String CHECK_SSO_SCIM_TOKEN = "SSO_SCIM_TOKEN";
  public static final String CHECK_SSO_ACCOUNT_LINKS = "SSO_ACCOUNT_LINKS";
  public static final String CHECK_SSO_IDP_CONFIG_STORAGE = "SSO_IDP_CONFIG_STORAGE";
  public static final String CHECK_SSO_SCIM_STORAGE = "SSO_SCIM_STORAGE";
  public static final String CHECK_WEBAUTHN_TRUST_ANCHORS = "WEBAUTHN_TRUST_ANCHORS";

  /** Trust-anchor keystore / FIDO MDS root certificates expiring within this window are WARN. */
  public static final int TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS = 30;

  private static final String SCIM_REMEDIATION =
      "Open SSO Providers and use SCIM Provisioning to rotate the expiring or expired SCIM bearer"
          + " token(s), or revoke tokens that are no longer used.";

  private static final String WEBAUTHN_TRUST_ANCHOR_REMEDIATION =
      "Review auth.webauthn.attestation, allowedAaguids/blockedAaguids, and"
          + " auth.webauthn.trustAnchors.* in server.properties (or Admin → System Tools →"
          + " Configuration Catalog) and fix the reported values.";

  public static final int DEFAULT_PASSWORD_MIN_LENGTH = 12;
  public static final int MIN_ALLOWED_PASSWORD_LENGTH = 8;
  public static final int MAX_ALLOWED_PASSWORD_LENGTH = 150;

  private static final Set<String> VALID_MFA_MODES =
      Set.of("off", "disabled", "optional", "cohort", "required");

  private final IPSAuthMailService authMailService;
  private final IPSAuthSecurityDao authSecurityDao;
  private final Supplier<Properties> serverPropsSupplier;
  private final Supplier<Path> rxDirSupplier;

  @Autowired
  public PSAuthReadinessService(
      IPSAuthMailService authMailService, IPSAuthSecurityDao authSecurityDao) {
    this(
        authMailService,
        authSecurityDao,
        PSAuthReadinessService::defaultServerProperties,
        PSAuthReadinessService::defaultRxDir);
  }

  /** Package-visible constructor for isolated unit tests. */
  PSAuthReadinessService(
      IPSAuthMailService authMailService,
      IPSAuthSecurityDao authSecurityDao,
      Supplier<Properties> serverPropsSupplier,
      Supplier<Path> rxDirSupplier) {
    this.authMailService = Objects.requireNonNull(authMailService, "authMailService");
    this.authSecurityDao = Objects.requireNonNull(authSecurityDao, "authSecurityDao");
    this.serverPropsSupplier =
        Objects.requireNonNull(serverPropsSupplier, "serverPropsSupplier");
    this.rxDirSupplier = Objects.requireNonNull(rxDirSupplier, "rxDirSupplier");
  }

  @Override
  public PSAuthInfraReport evaluateInfrastructure() {
    Properties props = safeProps(serverPropsSupplier.get());
    PSAuthMailConfig mailConfig = authMailService.resolveEffectiveConfig();

    String rawMfaMode =
        StringUtils.defaultIfBlank(props.getProperty(PROP_MFA_MODE), "optional")
            .trim()
            .toLowerCase(Locale.ROOT);
    boolean mfaRequired = "required".equals(rawMfaMode);

    List<PSAuthInfraCheck> checks = new ArrayList<>();
    checks.add(checkAuthMail(mailConfig));
    checks.add(checkPublicBaseUrl(props.getProperty(PROP_PUBLIC_BASE_URL), mfaRequired));
    checks.add(
        checkWebAuthn(
            props.getProperty(PROP_WEBAUTHN_RP_ID),
            props.getProperty(PROP_WEBAUTHN_ALLOWED_ORIGINS),
            mfaRequired));
    checks.add(checkWebAuthnTrustAnchors(props, Instant.now()));
    checks.add(checkMfaMode(rawMfaMode));

    PasswordPolicyEval pwEval = checkPasswordPolicy(props.getProperty(PROP_PASSWORD_MIN_LENGTH));
    checks.add(pwEval.check());

    KeyEval keyEval = checkEncryptionKey(rxDirSupplier.get());
    checks.add(keyEval.check());

    Map<String, Boolean> schemaTables = safeCheckSchema();
    checks.add(checkSchema(schemaTables));

    return new PSAuthInfraReport(
        Instant.now(),
        rawMfaMode,
        pwEval.effectiveMinLength(),
        mailConfig.isConfigured(),
        mailConfig.getSource(),
        keyEval.fingerprint(),
        checks,
        schemaTables);
  }

  /**
   * SSO health checks (#9276, #9484). SAML IdP: an enabled provider with no currently valid
   * trusted certificate (none configured, all expired, or all unparseable) is FAIL; a provider
   * that still has a valid certificate but carries an expired/unparseable entry, a certificate
   * expiring within {@link #SAML_CERT_EXPIRY_WARN_DAYS} days, or — during multi-certificate
   * rollover — only one valid certificate left is WARN. SAML SP: configured SP signing/encryption
   * certificates (primary and staged secondary, clearly distinguished) are optional; an expired
   * certificate is FAIL, an unparseable or soon-expiring certificate (same 30-day window) is WARN.
   * SAML metadata refresh: an enabled provider with a metadata URL surfaces a WARN when the last
   * refresh recorded an error or a scheduled refresh (positive interval) has not succeeded yet, is
   * unreadable, or is overdue beyond the interval plus the hourly tick grace. OIDC: a missing
   * {@code issuer} is FAIL (sign-in cannot even discover endpoints); missing
   * authorization/token/JWKS endpoints with an issuer present is WARN because sign-in discovers
   * them from the issuer at runtime, so the finding prompts a discovery refresh rather than
   * claiming sign-in is broken. OIDC SP: configured OIDC SP signing certificates (primary and
   * staged secondary, #9659) are optional; an expired certificate is FAIL, an unparseable or
   * soon-expiring certificate (same 30-day window) is WARN. Disabled providers and unknown types
   * are ignored. Always returns exactly the SAML IdP certificate, SAML SP certificate, SAML
   * metadata refresh, OIDC configuration, and OIDC SP certificate checks.
   */
  @Override
  public List<PSAuthInfraCheck> evaluateSsoHealth(
      List<PSSsoProviderReadinessInput> providers, Instant now) {
    Instant effectiveNow = now != null ? now : Instant.now();
    List<PSSsoProviderReadinessInput> enabled = new ArrayList<>();
    if (providers != null) {
      for (PSSsoProviderReadinessInput provider : providers) {
        if (provider != null && provider.isEnabled()) {
          enabled.add(provider);
        }
      }
    }
    List<PSAuthInfraCheck> checks = new ArrayList<>(5);
    checks.add(checkSamlCertificates(enabled, effectiveNow));
    checks.add(checkSamlSpCertificates(enabled, effectiveNow));
    checks.add(checkSamlMetadataRefresh(enabled, effectiveNow));
    checks.add(checkOidcConfiguration(enabled));
    checks.add(checkOidcSpCertificates(enabled, effectiveNow));
    return List.copyOf(checks);
  }

  /**
   * SCIM bearer token expiry health check (#9433). Always returns exactly the SSO_SCIM_TOKEN
   * check: disabled provisioning or no configured tokens is PASS; an enabled configuration with an
   * expired token (or one whose persisted expiry is unparseable, which fails closed at
   * authentication) is FAIL; a token expiring within {@link #SCIM_TOKEN_EXPIRY_WARN_DAYS} days —
   * including a migrated legacy previous-overlap grace token whose deadline is closing — is WARN.
   * Summaries carry counts and expiry instants only, never token material, hashes, or names.
   */
  @Override
  public List<PSAuthInfraCheck> evaluateScimHealth(
      PSScimProvisioningReadinessInput input, Instant now) {
    Instant effectiveNow = now != null ? now : Instant.now();
    return List.of(evaluateScimTokenExpiry(input, effectiveNow));
  }

  /**
   * SSO account-link HA storage health (#9706). Always returns exactly the SSO_ACCOUNT_LINKS
   * check: database-backed links with the legacy import recorded is PASS; database-backed links
   * whose legacy import is not yet recorded, the legacy node-local JSON registry, and an
   * unavailable snapshot are WARN (the file registry still works on a single node, but
   * link/unlink on one node would not reach the others). Summaries carry the link count only —
   * never provider ids, subjects, or user names.
   */
  @Override
  public List<PSAuthInfraCheck> evaluateSsoAccountLinkHealth(
      PSSsoAccountLinkReadinessInput input, Instant now) {
    return List.of(evaluateSsoAccountLinkStorage(input));
  }

  private PSAuthInfraCheck evaluateSsoAccountLinkStorage(PSSsoAccountLinkReadinessInput input) {
    if (input == null) {
      return ssoAccountLinkCheck(
          PSAuthCheckStatus.WARN,
          "SSO account-link storage status is unavailable.",
          "Verify the SSO account-link service is available on this node and reports its storage"
              + " mode; in a cluster, ensure the database-backed store (PSX_SSO_ACCOUNT_LINK) is"
              + " reachable from every node.");
    }
    if (!input.databaseBacked()) {
      return ssoAccountLinkCheck(
          PSAuthCheckStatus.WARN,
          "SSO account links are stored in the node-local legacy JSON registry"
              + " (rxconfig/SsoIdp/account-links.json), not the shared database.",
          "Apply the database schema upgrade (PSX_SSO_ACCOUNT_LINK) and ensure the"
              + " database-backed SSO account-link store is available on every cluster node so"
              + " links do not diverge between nodes.");
    }
    String count =
        input.linkCount() >= 0 ? " (" + input.linkCount() + " link(s) stored)" : "";
    if (!input.legacyImportRecorded()) {
      return ssoAccountLinkCheck(
          PSAuthCheckStatus.WARN,
          "SSO account links are database-backed, but the legacy JSON import has not been"
              + " recorded yet" + count + ".",
          "Restart the node (or use the account-link service once) so the one-time legacy"
              + " account-links.json import runs, then re-check this report.");
    }
    return ssoAccountLinkCheck(
        PSAuthCheckStatus.PASS,
        "SSO account links are stored in the shared database" + count + ".",
        "");
  }

  private static PSAuthInfraCheck ssoAccountLinkCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        CHECK_SSO_ACCOUNT_LINKS, "SSO Account Links (HA Storage)", status, summary, remediation);
  }

  /**
   * SSO IdP configuration HA storage health (#9798). Always returns exactly the
   * SSO_IDP_CONFIG_STORAGE check: database-backed providers with the legacy import recorded is
   * PASS; database-backed providers whose legacy import is not yet recorded, the legacy
   * node-local JSON registry, an unavailable snapshot, and an unknown provider count ({@code -1},
   * e.g. during a database outage — even on a fresh install with no legacy registry) are WARN.
   * Summaries carry the provider count only — never provider ids, endpoints, certificates, or
   * secrets.
   */
  @Override
  public List<PSAuthInfraCheck> evaluateSsoIdpConfigStorageHealth(
      PSSsoIdpConfigReadinessInput input, Instant now) {
    return List.of(evaluateSsoIdpConfigStorage(input));
  }

  private PSAuthInfraCheck evaluateSsoIdpConfigStorage(PSSsoIdpConfigReadinessInput input) {
    if (input == null) {
      return ssoIdpConfigStorageCheck(
          PSAuthCheckStatus.WARN,
          "SSO identity-provider configuration storage status is unavailable.",
          "Verify the SSO identity-provider storage is available on this node and reports its"
              + " storage mode; in a cluster, ensure the database-backed store"
              + " (PSX_SSO_IDP_CONFIG) is reachable from every node.");
    }
    if (!input.databaseBacked()) {
      return ssoIdpConfigStorageCheck(
          PSAuthCheckStatus.WARN,
          "SSO identity-provider configurations are stored in the node-local legacy JSON"
              + " registry (rxconfig/SsoIdp/idp-configs.json), not the shared database.",
          "Apply the database schema upgrade (PSX_SSO_IDP_CONFIG) and ensure the"
              + " database-backed SSO IdP configuration store is available on every cluster node"
              + " so provider edits do not diverge between nodes.");
    }
    String count =
        input.providerCount() >= 0
            ? " (" + input.providerCount() + " provider(s) stored)"
            : "";
    if (!input.legacyImportRecorded() && input.legacyMigrationRequired()) {
      return ssoIdpConfigStorageCheck(
          PSAuthCheckStatus.WARN,
          "SSO identity-provider configurations are database-backed, but an existing legacy"
              + " idp-configs.json has not been imported yet" + count + ".",
          "Repair/read the legacy rxconfig/SsoIdp/idp-configs.json on this node and restart so"
              + " the one-time import records its marker, then re-check this report; provider"
              + " mutations stay blocked until the import succeeds.");
    }
    if (input.providerCount() < 0) {
      // Unknown count means the shared-database snapshot could not be read (e.g.
      // providerCountForReadiness() returns -1 during a DB outage). Never report PASS
      // for a fresh or imported install in that state: reads/mutations are failing
      // closed, so the storage health is unavailable, not healthy (#9825 review).
      return ssoIdpConfigStorageCheck(
          PSAuthCheckStatus.WARN,
          "SSO identity-provider configuration storage status is unavailable: the stored"
              + " provider count could not be read from the shared database.",
          "Verify the database-backed SSO IdP configuration store (PSX_SSO_IDP_CONFIG) is"
              + " reachable from every node and restart/re-check once the outage clears.");
    }
    String freshNote =
        input.legacyImportRecorded() ? "" : " (no legacy registry to migrate)";
    return ssoIdpConfigStorageCheck(
        PSAuthCheckStatus.PASS,
        "SSO identity-provider configurations are stored in the shared database"
            + count
            + freshNote
            + ".",
        "");
  }

  private static PSAuthInfraCheck ssoIdpConfigStorageCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        CHECK_SSO_IDP_CONFIG_STORAGE,
        "SSO IdP Configurations (HA Storage)",
        status,
        summary,
        remediation);
  }

  /**
   * SCIM provisioning state HA storage health (#9798). Always returns exactly the
   * SSO_SCIM_STORAGE check: database-backed SCIM state with the legacy import recorded is PASS;
   * database-backed state whose legacy import is not yet recorded, the legacy node-local JSON
   * registries, an unavailable snapshot, and an unknown token count ({@code -1}, e.g. during a
   * database outage) are WARN. Summaries carry the token count only — never token values, hashes,
   * names, scopes, or deactivated user names.
   */
  @Override
  public List<PSAuthInfraCheck> evaluateScimStorageHealth(
      PSScimStorageReadinessInput input, Instant now) {
    return List.of(evaluateScimStorage(input));
  }

  private PSAuthInfraCheck evaluateScimStorage(PSScimStorageReadinessInput input) {
    if (input == null) {
      return scimStorageCheck(
          PSAuthCheckStatus.WARN,
          "SCIM provisioning state storage status is unavailable.",
          "Verify the SCIM provisioning store is available on this node and reports its storage"
              + " mode; in a cluster, ensure the database-backed store (PSX_SCIM_CONFIG and"
              + " sibling tables) is reachable from every node.");
    }
    if (!input.databaseBacked()) {
      return scimStorageCheck(
          PSAuthCheckStatus.WARN,
          "SCIM provisioning state is stored in the node-local legacy JSON registries"
              + " (rxconfig/Scim/*.json), not the shared database.",
          "Apply the database schema upgrade (PSX_SCIM_CONFIG and sibling tables) and ensure the"
              + " database-backed SCIM state store is available on every cluster node so"
              + " provisioning state does not diverge between nodes.");
    }
    String count =
        input.tokenCount() >= 0 ? " (" + input.tokenCount() + " bearer token(s) configured)" : "";
    if (!input.legacyImportRecorded()) {
      return scimStorageCheck(
          PSAuthCheckStatus.WARN,
          "SCIM provisioning state is database-backed, but the legacy JSON import has not been"
              + " recorded yet" + count + ".",
          "Restart the node (or use the SCIM provisioning store once) so the one-time legacy"
              + " registry import runs, then re-check this report.");
    }
    if (input.tokenCount() < 0) {
      // Unknown count means the SCIM configuration could not be read (e.g. tokenCountForReadiness()
      // returns -1 during a DB outage). Never report PASS in that state: provisioning reads are
      // failing closed, so the storage health is unavailable, not healthy (#9825 review).
      return scimStorageCheck(
          PSAuthCheckStatus.WARN,
          "SCIM provisioning state storage status is unavailable: the configured bearer-token"
              + " count could not be read from the shared database.",
          "Verify the database-backed SCIM state store (PSX_SCIM_CONFIG and sibling tables) is"
              + " reachable from every node and restart/re-check once the outage clears.");
    }
    return scimStorageCheck(
        PSAuthCheckStatus.PASS,
        "SCIM provisioning state is stored in the shared database" + count + ".",
        "");
  }

  private static PSAuthInfraCheck scimStorageCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        CHECK_SSO_SCIM_STORAGE,
        "SCIM Provisioning State (HA Storage)",
        status,
        summary,
        remediation);
  }

  private PSAuthInfraCheck evaluateScimTokenExpiry(
      PSScimProvisioningReadinessInput scim, Instant now) {
    if (scim == null || !scim.isEnabled()) {
      return scimCheck(PSAuthCheckStatus.PASS, "SCIM provisioning is disabled.", "");
    }
    int total = scim.getTokens().size();
    if (!scim.isTokenConfigured() || total == 0) {
      return scimCheck(
          PSAuthCheckStatus.PASS,
          "SCIM provisioning is enabled with no bearer tokens configured.",
          "Create a scoped SCIM bearer token in Admin → SSO Providers → SCIM Provisioning when"
              + " ready to connect an identity provider.");
    }
    ScimTokenTally tally = tallyScimTokens(scim.getTokens(), now);
    if (!tally.hasFindings()) {
      return scimCheck(
          PSAuthCheckStatus.PASS,
          "All "
              + total
              + " configured SCIM bearer token(s) are valid beyond "
              + SCIM_TOKEN_EXPIRY_WARN_DAYS
              + " days.",
          "");
    }
    PSAuthCheckStatus status = tally.failed() ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN;
    return scimCheck(status, String.join("; ", scimProblems(tally, total)), SCIM_REMEDIATION);
  }

  private static PSAuthInfraCheck scimCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        CHECK_SSO_SCIM_TOKEN, "SCIM Bearer Token Expiry", status, summary, remediation);
  }

  /**
   * Classification of configured SCIM token expiries: expired (or unparseable, which fails closed
   * at authentication), expiring soon, and the overlap-grace subset of each.
   */
  private record ScimTokenTally(
      int expiredCount,
      int unparseableCount,
      int expiringSoonCount,
      Instant latestExpired,
      Instant earliestExpiring,
      boolean overlapExpired,
      boolean overlapExpiringSoon,
      Instant overlapExpiringAt) {

    boolean failed() {
      return expiredCount > 0 || unparseableCount > 0;
    }

    boolean hasFindings() {
      return failed() || expiringSoonCount > 0;
    }
  }

  private static ScimTokenTally tallyScimTokens(
      List<PSScimProvisioningReadinessInput.TokenExpiry> tokens, Instant now) {
    Instant warnThreshold = now.plusSeconds(SCIM_TOKEN_EXPIRY_WARN_DAYS * 86_400L);
    int expiredCount = 0;
    int unparseableCount = 0;
    int expiringSoonCount = 0;
    Instant latestExpired = null;
    Instant earliestExpiring = null;
    boolean overlapExpired = false;
    boolean overlapExpiringSoon = false;
    Instant overlapExpiringAt = null;
    for (PSScimProvisioningReadinessInput.TokenExpiry token : tokens) {
      if (token == null) {
        continue;
      }
      if (token.unparseableExpiry()) {
        unparseableCount++;
        overlapExpired |= token.overlapGrace();
        continue;
      }
      Instant expiry = token.expiresAt();
      if (expiry == null) {
        continue;
      }
      if (!expiry.isAfter(now)) {
        expiredCount++;
        latestExpired = laterOf(latestExpired, expiry);
        overlapExpired |= token.overlapGrace();
      } else if (!expiry.isAfter(warnThreshold)) {
        expiringSoonCount++;
        earliestExpiring = earlierOf(earliestExpiring, expiry);
        if (token.overlapGrace()) {
          overlapExpiringSoon = true;
          overlapExpiringAt = earlierOf(overlapExpiringAt, expiry);
        }
      }
    }
    return new ScimTokenTally(
        expiredCount,
        unparseableCount,
        expiringSoonCount,
        latestExpired,
        earliestExpiring,
        overlapExpired,
        overlapExpiringSoon,
        overlapExpiringAt);
  }

  private static List<String> scimProblems(ScimTokenTally tally, int total) {
    List<String> problems = new ArrayList<>();
    if (tally.expiredCount() > 0) {
      problems.add(
          tally.expiredCount()
              + " of "
              + total
              + " configured SCIM bearer token(s) expired (latest expiry "
              + tally.latestExpired()
              + ")");
    }
    if (tally.unparseableCount() > 0) {
      problems.add(
          tally.unparseableCount()
              + " configured SCIM bearer token(s) have an unparseable expiry");
    }
    if (tally.overlapExpired()) {
      problems.add("previous overlap token grace window has ended");
    }
    if (tally.expiringSoonCount() > 0) {
      problems.add(
          tally.expiringSoonCount()
              + " configured SCIM bearer token(s) expiring within "
              + SCIM_TOKEN_EXPIRY_WARN_DAYS
              + " days (earliest expiry "
              + tally.earliestExpiring()
              + ")");
    }
    if (tally.overlapExpiringSoon()) {
      problems.add(
          "previous overlap token grace deadline closes "
              + tally.overlapExpiringAt()
              + " (within "
              + SCIM_TOKEN_EXPIRY_WARN_DAYS
              + " days)");
    }
    return problems;
  }

  private static Instant laterOf(Instant current, Instant candidate) {
    return current == null || candidate.isAfter(current) ? candidate : current;
  }

  private static Instant earlierOf(Instant current, Instant candidate) {
    return current == null || candidate.isBefore(current) ? candidate : current;
  }

  private PSAuthInfraCheck checkSamlCertificates(
      List<PSSsoProviderReadinessInput> enabledProviders, Instant now) {
    List<PSSsoProviderReadinessInput> samlProviders = new ArrayList<>();
    List<String> problems = new ArrayList<>();
    PSAuthCheckStatus worst = PSAuthCheckStatus.PASS;
    for (PSSsoProviderReadinessInput provider : enabledProviders) {
      if (!"SAML".equalsIgnoreCase(StringUtils.trimToEmpty(provider.getProviderType()))) {
        continue;
      }
      samlProviders.add(provider);
      SamlCertOutcome outcome = evaluateSamlProvider(provider, now);
      if (outcome.status() != PSAuthCheckStatus.PASS) {
        worst = worstOf(worst, outcome.status());
        problems.add(providerLabel(provider) + ": " + String.join("; ", outcome.problems()));
      }
    }
    if (samlProviders.isEmpty()) {
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_CERTIFICATE,
          "SAML IdP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          "No enabled SAML providers are configured.",
          "");
    }
    if (problems.isEmpty()) {
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_CERTIFICATE,
          "SAML IdP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          "Trusted certificates for "
              + samlProviders.size()
              + " enabled SAML provider(s) are valid beyond "
              + SAML_CERT_EXPIRY_WARN_DAYS
              + " days.",
          "");
    }
    return new PSAuthInfraCheck(
        CHECK_SSO_SAML_CERTIFICATE,
        "SAML IdP Certificate Expiry",
        worst,
        String.join("; ", problems),
        "Open SSO Providers, refresh the IdP metadata or replace the expiring/expired SAML"
            + " certificates, and keep at least two valid certificates during rollover.");
  }

  /** Classification of one provider's certificate expiries (null = unparseable certificate). */
  private record SamlCertTally(
      int validCount, int unparseableCount, List<Instant> expired, List<Instant> expiringSoon) {}

  private static SamlCertTally tallySamlCertificates(List<Instant> certs, Instant now) {
    Instant warnThreshold = now.plusSeconds(SAML_CERT_EXPIRY_WARN_DAYS * 86_400L);
    List<Instant> expired = new ArrayList<>();
    List<Instant> expiringSoon = new ArrayList<>();
    int validCount = 0;
    int unparseableCount = 0;
    for (Instant expiry : certs) {
      if (expiry == null) {
        unparseableCount++;
      } else if (!expiry.isAfter(now)) {
        expired.add(expiry);
      } else {
        validCount++;
        if (!expiry.isAfter(warnThreshold)) {
          expiringSoon.add(expiry);
        }
      }
    }
    return new SamlCertTally(validCount, unparseableCount, expired, expiringSoon);
  }

  private SamlCertOutcome evaluateSamlProvider(PSSsoProviderReadinessInput provider, Instant now) {
    List<Instant> certs = provider.getCertificateNotAfter();
    if (certs.isEmpty()) {
      return new SamlCertOutcome(
          PSAuthCheckStatus.FAIL, List.of("no trusted IdP signing certificate is configured"));
    }
    SamlCertTally tally = tallySamlCertificates(certs, now);
    List<Instant> expired = tally.expired();
    List<Instant> expiringSoon = tally.expiringSoon();
    int validCount = tally.validCount();
    int unparseableCount = tally.unparseableCount();
    if (validCount == 0) {
      List<String> problems = new ArrayList<>();
      problems.add("no currently valid trusted IdP signing certificate");
      if (!expired.isEmpty()) {
        problems.add(
            expired.size()
                + " expired certificate(s), latest expiry "
                + expired.stream().max(Instant::compareTo).orElseThrow());
      }
      if (unparseableCount > 0) {
        problems.add(unparseableCount + " unparseable certificate(s)");
      }
      return new SamlCertOutcome(PSAuthCheckStatus.FAIL, problems);
    }
    List<String> problems = new ArrayList<>();
    if (!expired.isEmpty()) {
      problems.add(
          expired.size()
              + " expired certificate(s), latest expiry "
              + expired.stream().max(Instant::compareTo).orElseThrow());
    }
    if (unparseableCount > 0) {
      problems.add(unparseableCount + " unparseable certificate(s)");
    }
    if (!expiringSoon.isEmpty()) {
      problems.add(
          "certificate expiring "
              + expiringSoon.stream().min(Instant::compareTo).orElseThrow()
              + " (within "
              + SAML_CERT_EXPIRY_WARN_DAYS
              + " days)");
    }
    if (certs.size() > 1 && validCount == 1) {
      problems.add("only 1 valid certificate remains during rollover");
    }
    if (problems.isEmpty()) {
      return new SamlCertOutcome(PSAuthCheckStatus.PASS, List.of());
    }
    return new SamlCertOutcome(PSAuthCheckStatus.WARN, problems);
  }

  /**
   * SAML SP certificate expiry health (#9484). SP signing/encryption keypairs are optional, so an
   * enabled SAML provider with no configured SP certificate contributes nothing. Each configured
   * certificate is checked against {@link #SAML_CERT_EXPIRY_WARN_DAYS}: an expired certificate is
   * FAIL (regardless of any other certificate), while an unparseable or soon-expiring certificate
   * is WARN. Summaries name the role ({@code primary signing}, {@code secondary signing},
   * {@code primary encryption}, {@code secondary encryption}) so staged rollover certificates are
   * clearly distinguished from primary ones; expiry instants and counts only, never material.
   */
  private PSAuthInfraCheck checkSamlSpCertificates(
      List<PSSsoProviderReadinessInput> enabledProviders, Instant now) {
    int samlProviderCount = 0;
    int providersWithSpCertificates = 0;
    List<String> problems = new ArrayList<>();
    PSAuthCheckStatus worst = PSAuthCheckStatus.PASS;
    Instant warnThreshold = now.plusSeconds(SAML_CERT_EXPIRY_WARN_DAYS * 86_400L);
    for (PSSsoProviderReadinessInput provider : enabledProviders) {
      if (!"SAML".equalsIgnoreCase(StringUtils.trimToEmpty(provider.getProviderType()))) {
        continue;
      }
      samlProviderCount++;
      List<PSSsoProviderReadinessInput.SpCertificate> spCertificates =
          provider.getSpCertificates();
      if (spCertificates == null || spCertificates.isEmpty()) {
        continue;
      }
      providersWithSpCertificates++;
      boolean expired = false;
      List<String> providerProblems = new ArrayList<>();
      for (PSSsoProviderReadinessInput.SpCertificate certificate : spCertificates) {
        if (certificate == null) {
          continue;
        }
        String role = certificate.kind().label() + " certificate";
        Instant expiry = certificate.notAfter();
        if (expiry == null) {
          providerProblems.add(role + " is unparseable");
        } else if (!expiry.isAfter(now)) {
          expired = true;
          providerProblems.add(role + " expired " + expiry);
        } else if (!expiry.isAfter(warnThreshold)) {
          providerProblems.add(
              role
                  + " expiring "
                  + expiry
                  + " (within "
                  + SAML_CERT_EXPIRY_WARN_DAYS
                  + " days)");
        }
      }
      if (providerProblems.isEmpty()) {
        continue;
      }
      worst = worstOf(worst, expired ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN);
      problems.add(providerLabel(provider) + ": " + String.join("; ", providerProblems));
    }
    if (samlProviderCount == 0) {
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_SP_CERTIFICATE,
          "SAML SP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          "No enabled SAML providers are configured.",
          "");
    }
    if (problems.isEmpty()) {
      String summary =
          providersWithSpCertificates == 0
              ? "No SP signing or encryption certificates are configured."
              : "SP signing/encryption certificates for "
                  + providersWithSpCertificates
                  + " enabled SAML provider(s) are valid beyond "
                  + SAML_CERT_EXPIRY_WARN_DAYS
                  + " days.";
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_SP_CERTIFICATE,
          "SAML SP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          summary,
          "");
    }
    return new PSAuthInfraCheck(
        CHECK_SSO_SAML_SP_CERTIFICATE,
        "SAML SP Certificate Expiry",
        worst,
        String.join("; ", problems),
        "Open SSO Providers and replace or promote the expiring/expired SP signing/encryption"
            + " keypair(s); keep staged secondary keypairs valid during rollover.");
  }

  /**
   * SAML scheduled metadata-refresh health (#9484). Only enabled SAML providers with a configured
   * {@code metadataUrl} are evaluated: a non-blank last-refresh error is WARN, and — when a
   * positive refresh interval is scheduled — a missing successful refresh, an unreadable
   * last-refresh timestamp, or an overdue schedule (older than the interval plus
   * {@link #SAML_METADATA_REFRESH_STALE_GRACE_HOURS}) is WARN. Manual-only providers with a clean
   * last refresh (or no refresh yet) pass. Summaries carry the sanitized stored error and
   * timestamps only; no metadata documents, URLs, or credentials.
   */
  private PSAuthInfraCheck checkSamlMetadataRefresh(
      List<PSSsoProviderReadinessInput> enabledProviders, Instant now) {
    int providersWithMetadataUrl = 0;
    List<String> problems = new ArrayList<>();
    for (PSSsoProviderReadinessInput provider : enabledProviders) {
      if (!"SAML".equalsIgnoreCase(StringUtils.trimToEmpty(provider.getProviderType()))) {
        continue;
      }
      if (StringUtils.isBlank(provider.getMetadataUrl())) {
        continue;
      }
      providersWithMetadataUrl++;
      List<String> providerProblems = new ArrayList<>();
      String error = StringUtils.trimToNull(provider.getMetadataLastRefreshError());
      if (error != null) {
        providerProblems.add("last metadata refresh failed: " + error);
      }
      int intervalHours = provider.getMetadataRefreshIntervalHours();
      if (intervalHours > 0) {
        String lastRaw = StringUtils.trimToNull(provider.getMetadataLastRefreshedAt());
        if (lastRaw == null) {
          providerProblems.add(
              "scheduled metadata refresh (every "
                  + intervalHours
                  + " h) has no successful refresh yet");
        } else {
          Instant last = parseInstant(lastRaw);
          if (last == null) {
            providerProblems.add("last metadata refresh timestamp is unreadable");
          } else if (!now.isBefore(
              last.plus(
                  Duration.ofHours(
                      (long) intervalHours + SAML_METADATA_REFRESH_STALE_GRACE_HOURS)))) {
            providerProblems.add(
                "scheduled metadata refresh is stale (last successful refresh "
                    + last
                    + ", interval "
                    + intervalHours
                    + " h)");
          }
        }
      }
      if (!providerProblems.isEmpty()) {
        problems.add(providerLabel(provider) + ": " + String.join("; ", providerProblems));
      }
    }
    if (providersWithMetadataUrl == 0) {
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_METADATA_REFRESH,
          "SAML Metadata Refresh",
          PSAuthCheckStatus.PASS,
          "No enabled SAML providers configure a metadata URL.",
          "");
    }
    if (problems.isEmpty()) {
      return new PSAuthInfraCheck(
          CHECK_SSO_SAML_METADATA_REFRESH,
          "SAML Metadata Refresh",
          PSAuthCheckStatus.PASS,
          "Metadata refresh is healthy for "
              + providersWithMetadataUrl
              + " enabled SAML provider(s) with a metadata URL.",
          "");
    }
    return new PSAuthInfraCheck(
        CHECK_SSO_SAML_METADATA_REFRESH,
        "SAML Metadata Refresh",
        PSAuthCheckStatus.WARN,
        String.join("; ", problems),
        "Open SSO Providers, refresh the SAML metadata, verify the persisted metadata URL and"
            + " that the server can reach it, then re-check readiness.");
  }

  private static Instant parseInstant(String raw) {
    try {
      return Instant.parse(raw);
    } catch (DateTimeParseException ex) {
      return null;
    }
  }

  private PSAuthInfraCheck checkOidcConfiguration(List<PSSsoProviderReadinessInput> enabled) {
    List<PSSsoProviderReadinessInput> oidcProviders = new ArrayList<>();
    List<String> problems = new ArrayList<>();
    PSAuthCheckStatus worst = PSAuthCheckStatus.PASS;
    for (PSSsoProviderReadinessInput provider : enabled) {
      if (!"OIDC".equalsIgnoreCase(StringUtils.trimToEmpty(provider.getProviderType()))) {
        continue;
      }
      oidcProviders.add(provider);
      List<String> missing = missingOidcFields(provider);
      if (missing.isEmpty()) {
        continue;
      }
      PSAuthCheckStatus status =
          StringUtils.isBlank(provider.getIssuer()) ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN;
      worst = worstOf(worst, status);
      problems.add(providerLabel(provider) + ": missing " + String.join(", ", missing));
    }
    if (oidcProviders.isEmpty()) {
      return new PSAuthInfraCheck(
          CHECK_SSO_OIDC_CONFIGURATION,
          "OIDC Provider Configuration",
          PSAuthCheckStatus.PASS,
          "No enabled OIDC providers are configured.",
          "");
    }
    if (problems.isEmpty()) {
      return new PSAuthInfraCheck(
          CHECK_SSO_OIDC_CONFIGURATION,
          "OIDC Provider Configuration",
          PSAuthCheckStatus.PASS,
          "All "
              + oidcProviders.size()
              + " enabled OIDC provider(s) carry issuer, authorization, token, and JWKS"
              + " configuration.",
          "");
    }
    return new PSAuthInfraCheck(
        CHECK_SSO_OIDC_CONFIGURATION,
        "OIDC Provider Configuration",
        worst,
        String.join("; ", problems),
        "Open SSO Providers, set the missing OIDC values or run discovery refresh from the"
            + " issuer, then retest the provider.");
  }

  /**
   * OIDC SP signing certificate expiry health (#9659). OIDC SP signing keypairs are optional
   * (secret-based client authentication needs none), so an enabled OIDC provider with no
   * configured SP signing certificate contributes nothing. Each configured signing certificate
   * (primary and staged secondary, distinguished by role; encryption kinds are SAML-only and
   * ignored here) is checked against {@link #SAML_CERT_EXPIRY_WARN_DAYS}: an expired certificate
   * is FAIL (regardless of any other certificate), while an unparseable or soon-expiring
   * certificate is WARN. Summaries name the role ({@code primary signing} / {@code secondary
   * signing}) with expiry instants and counts only, never material — mirroring {@link
   * #checkSamlSpCertificates} without disturbing the existing SAML check id.
   */
  private PSAuthInfraCheck checkOidcSpCertificates(
      List<PSSsoProviderReadinessInput> enabledProviders, Instant now) {
    int oidcProviderCount = 0;
    List<String> problems = new ArrayList<>();
    PSAuthCheckStatus worst = PSAuthCheckStatus.PASS;
    Instant warnThreshold = now.plusSeconds(SAML_CERT_EXPIRY_WARN_DAYS * 86_400L);
    for (PSSsoProviderReadinessInput provider : enabledProviders) {
      if (!isOidcProvider(provider)) {
        continue;
      }
      oidcProviderCount++;
      OidcSpOutcome outcome = evaluateOidcSpProvider(provider, now, warnThreshold);
      if (outcome.problems().isEmpty()) {
        continue;
      }
      worst = worstOf(worst, outcome.expired() ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN);
      problems.add(providerLabel(provider) + ": " + String.join("; ", outcome.problems()));
    }
    if (oidcProviderCount == 0) {
      return new PSAuthInfraCheck(
          CHECK_SSO_OIDC_SP_CERTIFICATE,
          "OIDC SP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          "No enabled OIDC providers are configured.",
          "");
    }
    if (problems.isEmpty()) {
      int providersWithCertificates = providersWithSigningCertificates(enabledProviders);
      String summary =
          providersWithCertificates == 0
              ? "No OIDC SP signing certificates are configured."
              : "OIDC SP signing certificates for "
                  + providersWithCertificates
                  + " enabled OIDC provider(s) are valid beyond "
                  + SAML_CERT_EXPIRY_WARN_DAYS
                  + " days.";
      return new PSAuthInfraCheck(
          CHECK_SSO_OIDC_SP_CERTIFICATE,
          "OIDC SP Certificate Expiry",
          PSAuthCheckStatus.PASS,
          summary,
          "");
    }
    return new PSAuthInfraCheck(
        CHECK_SSO_OIDC_SP_CERTIFICATE,
        "OIDC SP Certificate Expiry",
        worst,
        String.join("; ", problems),
        "Open SSO Providers and replace or promote the expiring/expired OIDC SP signing"
            + " keypair(s); keep staged secondary keypairs valid during rollover.");
  }

  /** Classification of one OIDC provider's SP signing certificate problems. */
  private record OidcSpOutcome(boolean expired, List<String> problems) {}

  private static boolean isOidcProvider(PSSsoProviderReadinessInput provider) {
    return "OIDC".equalsIgnoreCase(StringUtils.trimToEmpty(provider.getProviderType()));
  }

  /** {@code true} only for the OIDC-relevant signing kinds (encryption kinds are SAML-only). */
  private static boolean isOidcSigningCertificate(PSSsoProviderReadinessInput.SpCertificate cert) {
    return cert != null
        && (cert.kind() == PSSsoProviderReadinessInput.SpCertificateKind.PRIMARY_SIGNING
            || cert.kind() == PSSsoProviderReadinessInput.SpCertificateKind.SECONDARY_SIGNING);
  }

  /** Problems for one OIDC provider's configured SP signing certificates (may be empty). */
  private static OidcSpOutcome evaluateOidcSpProvider(
      PSSsoProviderReadinessInput provider, Instant now, Instant warnThreshold) {
    List<String> problems = new ArrayList<>();
    boolean expired = false;
    List<PSSsoProviderReadinessInput.SpCertificate> spCertificates = provider.getSpCertificates();
    if (spCertificates == null) {
      return new OidcSpOutcome(false, problems);
    }
    for (PSSsoProviderReadinessInput.SpCertificate certificate : spCertificates) {
      if (!isOidcSigningCertificate(certificate)) {
        continue;
      }
      String role = certificate.kind().label() + " certificate";
      Instant expiry = certificate.notAfter();
      if (expiry == null) {
        problems.add(role + " is unparseable");
      } else if (!expiry.isAfter(now)) {
        expired = true;
        problems.add(role + " expired " + expiry);
      } else if (!expiry.isAfter(warnThreshold)) {
        problems.add(
            role + " expiring " + expiry + " (within " + SAML_CERT_EXPIRY_WARN_DAYS + " days)");
      }
    }
    return new OidcSpOutcome(expired, problems);
  }

  /** Enabled OIDC providers carrying at least one signing certificate (for the PASS summary). */
  private static int providersWithSigningCertificates(
      List<PSSsoProviderReadinessInput> enabledProviders) {
    int count = 0;
    for (PSSsoProviderReadinessInput provider : enabledProviders) {
      if (!isOidcProvider(provider)) {
        continue;
      }
      List<PSSsoProviderReadinessInput.SpCertificate> spCertificates =
          provider.getSpCertificates();
      if (spCertificates == null) {
        continue;
      }
      for (PSSsoProviderReadinessInput.SpCertificate certificate : spCertificates) {
        if (isOidcSigningCertificate(certificate)) {
          count++;
          break;
        }
      }
    }
    return count;
  }

  private static List<String> missingOidcFields(PSSsoProviderReadinessInput provider) {
    List<String> missing = new ArrayList<>(4);
    if (StringUtils.isBlank(provider.getIssuer())) {
      missing.add("issuer");
    }
    if (StringUtils.isBlank(provider.getAuthorizationEndpoint())) {
      missing.add("authorizationEndpoint");
    }
    if (StringUtils.isBlank(provider.getTokenEndpoint())) {
      missing.add("tokenEndpoint");
    }
    if (StringUtils.isBlank(provider.getJwksUri())) {
      missing.add("jwksUri");
    }
    return missing;
  }

  private static String providerLabel(PSSsoProviderReadinessInput provider) {
    String displayName = StringUtils.trimToEmpty(provider.getDisplayName());
    String providerId = StringUtils.trimToEmpty(provider.getProviderId());
    if (!displayName.isEmpty() && !providerId.isEmpty() && !displayName.equals(providerId)) {
      return displayName + " (" + providerId + ")";
    }
    if (!displayName.isEmpty()) {
      return displayName;
    }
    return providerId.isEmpty() ? "unknown provider" : providerId;
  }

  private static PSAuthCheckStatus worstOf(PSAuthCheckStatus current, PSAuthCheckStatus candidate) {
    if (candidate == PSAuthCheckStatus.FAIL || current == PSAuthCheckStatus.FAIL) {
      return PSAuthCheckStatus.FAIL;
    }
    return candidate == PSAuthCheckStatus.WARN || current == PSAuthCheckStatus.WARN
        ? PSAuthCheckStatus.WARN
        : PSAuthCheckStatus.PASS;
  }

  private record SamlCertOutcome(PSAuthCheckStatus status, List<String> problems) {}

  private PSAuthInfraCheck checkAuthMail(PSAuthMailConfig cfg) {
    if (cfg.isConfigured()) {
      String summary =
          cfg.getSource() == ConfigSource.WORKFLOW_FALLBACK
              ? "Configured via workflow SMTP fallback ("
                  + cfg.getHost()
                  + ":"
                  + cfg.getPort()
                  + "; workflow test mode ignored)."
              : "Configured via server.properties auth.mail.* ("
                  + cfg.getHost()
                  + ":"
                  + cfg.getPort()
                  + ").";
      return new PSAuthInfraCheck(
          "AUTH_MAIL",
          "Transactional Auth Mail",
          PSAuthCheckStatus.PASS,
          summary,
          cfg.getSource() == ConfigSource.WORKFLOW_FALLBACK
              ? "Configure dedicated auth.mail.* keys in server.properties when isolating auth SMTP."
              : "");
    }
    String reason =
        cfg.getValidationErrors().isEmpty()
            ? "Authentication mail is not configured."
            : String.join(" ", cfg.getValidationErrors());
    return new PSAuthInfraCheck(
        "AUTH_MAIL",
        "Transactional Auth Mail",
        PSAuthCheckStatus.FAIL,
        reason,
        "Set auth.mail.host, auth.mail.port, and auth.mail.from in server.properties (or enable workflow SMTP fallback).");
  }

  private PSAuthInfraCheck checkPublicBaseUrl(String rawUrl, boolean mfaRequired) {
    String trimmed = StringUtils.trimToEmpty(rawUrl);
    if (trimmed.isEmpty()) {
      return new PSAuthInfraCheck(
          "PUBLIC_BASE_URL",
          "Public Base URL",
          mfaRequired ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN,
          "auth.publicBaseUrl is not set.",
          "Configure auth.publicBaseUrl with the canonical https:// URL (for example https://cms.example.com/Rhythmyx).");
    }
    URI uri;
    try {
      uri = new URI(trimmed);
    } catch (URISyntaxException ex) {
      return new PSAuthInfraCheck(
          "PUBLIC_BASE_URL",
          "Public Base URL",
          PSAuthCheckStatus.FAIL,
          "auth.publicBaseUrl is not a valid URI.",
          "Fix auth.publicBaseUrl to a valid https:// base URL.");
    }
    String scheme = StringUtils.lowerCase(uri.getScheme(), Locale.ROOT);
    String host = StringUtils.lowerCase(uri.getHost(), Locale.ROOT);
    if (!uri.isAbsolute() || StringUtils.isBlank(host)) {
      return new PSAuthInfraCheck(
          "PUBLIC_BASE_URL",
          "Public Base URL",
          PSAuthCheckStatus.FAIL,
          "auth.publicBaseUrl must include scheme and host.",
          "Set auth.publicBaseUrl to a full URL such as https://cms.example.com.");
    }
    if ("https".equals(scheme)) {
      return new PSAuthInfraCheck(
          "PUBLIC_BASE_URL",
          "Public Base URL",
          PSAuthCheckStatus.PASS,
          "Configured for HTTPS (" + uri + ").",
          "");
    }
    if ("http".equals(scheme) && isLoopbackHost(host)) {
      return new PSAuthInfraCheck(
          "PUBLIC_BASE_URL",
          "Public Base URL",
          mfaRequired ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN,
          "Configured for local HTTP (" + uri + "); suitable for development only.",
          "Use an https:// URL in production deployments.");
    }
    return new PSAuthInfraCheck(
        "PUBLIC_BASE_URL",
        "Public Base URL",
        PSAuthCheckStatus.FAIL,
        "auth.publicBaseUrl must use https:// for non-localhost hosts.",
        "Update auth.publicBaseUrl to https:// behind TLS or proxy termination.");
  }

  private PSAuthInfraCheck checkWebAuthn(
      String rawRpId, String rawOrigins, boolean mfaRequired) {
    String rpId = StringUtils.trimToEmpty(rawRpId).toLowerCase(Locale.ROOT);
    String originsRaw = StringUtils.trimToEmpty(rawOrigins);
    PSAuthInfraCheck inputError = validateWebAuthnInputs(rpId, originsRaw, mfaRequired);
    if (inputError != null) {
      return inputError;
    }

    int originCount = 0;
    boolean hasHttpLocalhost = false;
    for (String part : originsRaw.split(",")) {
      String candidate = part.trim();
      if (candidate.isEmpty()) {
        continue;
      }
      originCount++;
      OriginValidation result = validateSingleOrigin(candidate, rpId);
      if (result.failure() != null) {
        return result.failure();
      }
      hasHttpLocalhost |= result.httpLoopback();
    }

    if (originCount == 0) {
      return webAuthnCheck(
          PSAuthCheckStatus.FAIL,
          "auth.webauthn.allowedOrigins contains no valid entries.",
          "Add at least one HTTPS origin matching auth.webauthn.rpId.");
    }
    if (hasHttpLocalhost) {
      return webAuthnCheck(
          mfaRequired ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN,
          "WebAuthn configured with localhost HTTP origin (development only).",
          "Replace HTTP localhost origins with HTTPS before production enforcement.");
    }
    return webAuthnCheck(
        PSAuthCheckStatus.PASS,
        "RP ID '" + rpId + "' valid with " + originCount + " HTTPS origin(s).",
        "");
  }

  private static PSAuthInfraCheck validateWebAuthnInputs(
      String rpId, String originsRaw, boolean mfaRequired) {
    if (rpId.isEmpty() && originsRaw.isEmpty()) {
      return webAuthnCheck(
          mfaRequired ? PSAuthCheckStatus.FAIL : PSAuthCheckStatus.WARN,
          "auth.webauthn.rpId and auth.webauthn.allowedOrigins are blank.",
          "Set auth.webauthn.rpId (domain host) and comma-separated HTTPS origins in auth.webauthn.allowedOrigins.");
    }
    if (rpId.isEmpty() || originsRaw.isEmpty()) {
      return webAuthnCheck(
          PSAuthCheckStatus.FAIL,
          "Both auth.webauthn.rpId and auth.webauthn.allowedOrigins must be specified together.",
          "Set both auth.webauthn.rpId and auth.webauthn.allowedOrigins in server.properties.");
    }
    if (rpId.contains("://") || rpId.contains("/") || rpId.contains(":")) {
      return webAuthnCheck(
          PSAuthCheckStatus.FAIL,
          "auth.webauthn.rpId must be a hostname without scheme, port, or path.",
          "Use only the domain name for auth.webauthn.rpId (for example cms.example.com).");
    }
    return null;
  }

  private static OriginValidation validateSingleOrigin(String candidate, String rpId) {
    URI origin = parseOriginUri(candidate);
    if (origin == null) {
      return OriginValidation.fail(
          webAuthnCheck(
              PSAuthCheckStatus.FAIL,
              "Invalid origin URI in auth.webauthn.allowedOrigins: " + candidate,
              "Provide valid origin URLs such as https://cms.example.com."));
    }
    String host = StringUtils.lowerCase(origin.getHost(), Locale.ROOT);
    if (hasMalformedOriginParts(origin, host)) {
      return OriginValidation.fail(
          webAuthnCheck(
              PSAuthCheckStatus.FAIL,
              "Origin must be scheme://host[:port] without path or query: " + candidate,
              "Strip trailing slashes or paths from auth.webauthn.allowedOrigins."));
    }
    String scheme = StringUtils.lowerCase(origin.getScheme(), Locale.ROOT);
    boolean isHttpLoopback = "http".equals(scheme) && isLoopbackHost(host);
    if (!"https".equals(scheme) && !isHttpLoopback) {
      return OriginValidation.fail(
          webAuthnCheck(
              PSAuthCheckStatus.FAIL,
              "WebAuthn requires HTTPS origins for non-localhost hosts: " + candidate,
              "Use https:// origins in auth.webauthn.allowedOrigins."));
    }
    if (!hostMatchesRpId(host, rpId)) {
      return OriginValidation.fail(
          webAuthnCheck(
              PSAuthCheckStatus.FAIL,
              "Origin host '" + host + "' does not match auth.webauthn.rpId '" + rpId + "'.",
              "Align auth.webauthn.rpId with the registrable domain of auth.webauthn.allowedOrigins."));
    }
    return new OriginValidation(null, isHttpLoopback);
  }

  private static URI parseOriginUri(String candidate) {
    try {
      return new URI(candidate);
    } catch (URISyntaxException ex) {
      return null;
    }
  }

  private static boolean hasMalformedOriginParts(URI origin, String host) {
    return StringUtils.isBlank(host)
        || StringUtils.isNotEmpty(origin.getPath())
        || origin.getRawQuery() != null
        || origin.getRawFragment() != null;
  }

  private static PSAuthInfraCheck webAuthnCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        "WEBAUTHN_CONFIG", "WebAuthn RP ID & Origins", status, summary, remediation);
  }

  private record OriginValidation(PSAuthInfraCheck failure, boolean httpLoopback) {
    static OriginValidation fail(PSAuthInfraCheck failure) {
      return new OriginValidation(failure, false);
    }
  }

  /**
   * WebAuthn attestation policy, trust-anchor keystore, and FIDO MDS health (#9840). Reports one
   * aggregated {@code WEBAUTHN_TRUST_ANCHORS} check:
   *
   * <ul>
   *   <li>an {@code auth.webauthn.attestation} value other than {@code none} or {@code direct},
   *       a malformed AAGUID entry in {@code allowedAaguids}/{@code blockedAaguids}, or an
   *       allowlist where every entry is also blocked (no authenticator can register) is FAIL;
   *   <li>{@code direct} attestation with no trust anchors configured at all is WARN because
   *       certificate-based attestation registrations are rejected until an anchor is configured;
   *   <li>a configured trust-anchor keystore that is missing, unreadable (wrong password or
   *       format), contains no certificates, or contains only expired certificates is FAIL; an
   *       expired certificate alongside a still-valid one, or any certificate expiring within
   *       {@link #TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS} days, is WARN;
   *   <li>a configured FIDO MDS metadata URL that is not {@code https://}, a missing/unreadable
   *       or expired MDS root certificate, or an out-of-range {@code mdsCacheMinutes} is FAIL; an
   *       MDS root expiring within the same 30-day window is WARN; a MDS root path without a
   *       metadata URL is reported as an ignored-setting WARN.
   *   <li>an unsupported {@code keystoreType} or an out-of-range/non-integer {@code
   *       mdsCacheMinutes} is FAIL even when the corresponding anchor source is not configured,
   *       matching {@code PSWebAuthnTrustAnchorResolver.resolveConfig}, which validates both
   *       scalar settings unconditionally on every registration.
   * </ul>
   *
   * <p>The check is secret-free: the keystore password is only fed to {@link KeyStore#load} and
   * is never echoed into summaries, remediation, logs, or exported reports. Certificate material
   * is never included either; summaries carry counts, paths, and expiry instants only.
   */
  private PSAuthInfraCheck checkWebAuthnTrustAnchors(Properties props, Instant now) {
    List<String> failures = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    List<String> okParts = new ArrayList<>();

    String attestation = evaluateAttestationPolicy(props, failures);
    Set<String> allowedAaguids =
        parseAaguidsSafely(
            props.getProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS),
            PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS,
            failures);
    Set<String> blockedAaguids =
        parseAaguidsSafely(
            props.getProperty(PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS),
            PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS,
            failures);
    evaluateAaguidConflicts(allowedAaguids, blockedAaguids, failures, warnings);

    // The resolver validates keystoreType and mdsCacheMinutes unconditionally in
    // resolveConfig(), so readiness must too: an invalid scalar must FAIL here even when no
    // keystore/MDS URL is configured, instead of reporting PASS while registrations throw.
    String keystoreType = evaluateKeystoreType(props, failures);
    evaluateMdsCacheMinutes(
        props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES), failures);

    String keystorePath =
        StringUtils.trimToEmpty(
            props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH));
    String mdsUrl =
        StringUtils.trimToEmpty(
            props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL));
    String mdsRootPath =
        StringUtils.trimToEmpty(
            props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH));
    boolean keystoreConfigured = !keystorePath.isEmpty();
    boolean mdsConfigured = !mdsUrl.isEmpty();
    if (keystoreConfigured && keystoreType != null) {
      evaluateTrustAnchorKeystore(
          props, keystorePath, keystoreType, now, failures, warnings, okParts);
    }
    evaluateMdsTrustAnchor(mdsUrl, mdsRootPath, now, failures, warnings, okParts);

    if (!keystoreConfigured && !mdsConfigured) {
      if (PSWebAuthnConfigResolver.ATTESTATION_DIRECT.equals(attestation)) {
        warnings.add(
            "auth.webauthn.attestation=direct is configured without any trust anchors"
                + " (trust-anchor keystore or FIDO MDS metadata); certificate-based attestation"
                + " registrations are rejected until an anchor is configured");
      } else {
        okParts.add("no trust-anchor keystore or FIDO MDS metadata configured");
      }
    }

    if (!failures.isEmpty()) {
      List<String> problems = new ArrayList<>(failures);
      problems.addAll(warnings);
      return webAuthnTrustAnchorCheck(
          PSAuthCheckStatus.FAIL, String.join("; ", problems), WEBAUTHN_TRUST_ANCHOR_REMEDIATION);
    }
    if (!warnings.isEmpty()) {
      return webAuthnTrustAnchorCheck(
          PSAuthCheckStatus.WARN,
          String.join("; ", warnings),
          WEBAUTHN_TRUST_ANCHOR_REMEDIATION);
    }
    StringBuilder summary =
        new StringBuilder("Attestation policy '").append(attestation).append("'");
    if (!okParts.isEmpty()) {
      summary.append("; ").append(String.join("; ", okParts));
    }
    summary.append('.');
    return webAuthnTrustAnchorCheck(PSAuthCheckStatus.PASS, summary.toString(), "");
  }

  private static PSAuthInfraCheck webAuthnTrustAnchorCheck(
      PSAuthCheckStatus status, String summary, String remediation) {
    return new PSAuthInfraCheck(
        CHECK_WEBAUTHN_TRUST_ANCHORS,
        "WebAuthn Attestation & Trust Anchors",
        status,
        summary,
        remediation);
  }

  private static String evaluateAttestationPolicy(Properties props, List<String> failures) {
    String raw =
        StringUtils.trimToEmpty(props.getProperty(PSWebAuthnConfigResolver.PROP_ATTESTATION))
            .toLowerCase(Locale.ROOT);
    if (raw.isEmpty()) {
      return PSWebAuthnConfigResolver.ATTESTATION_NONE;
    }
    if (!PSWebAuthnConfigResolver.ATTESTATION_NONE.equals(raw)
        && !PSWebAuthnConfigResolver.ATTESTATION_DIRECT.equals(raw)) {
      failures.add(
          PSWebAuthnConfigResolver.PROP_ATTESTATION + " must be none or direct: " + raw);
    }
    return raw;
  }

  private static Set<String> parseAaguidsSafely(
      String raw, String propName, List<String> failures) {
    try {
      return PSWebAuthnConfigResolver.parseAaguidsCsv(raw, propName);
    } catch (IllegalStateException ex) {
      failures.add(ex.getMessage());
      return Set.of();
    }
  }

  private static void evaluateAaguidConflicts(
      Set<String> allowedAaguids,
      Set<String> blockedAaguids,
      List<String> failures,
      List<String> warnings) {
    if (allowedAaguids.isEmpty() || blockedAaguids.isEmpty()) {
      return;
    }
    List<String> conflicts = new ArrayList<>();
    for (String aaguid : allowedAaguids) {
      if (blockedAaguids.contains(aaguid)) {
        conflicts.add(aaguid);
      }
    }
    if (conflicts.isEmpty()) {
      return;
    }
    if (blockedAaguids.containsAll(allowedAaguids)) {
      failures.add(
          "Every AAGUID in "
              + PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS
              + " is also in "
              + PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS
              + " (blocked AAGUIDs always win), so no authenticator can register: "
              + String.join(", ", conflicts));
    } else {
      warnings.add(
          conflicts.size()
              + " AAGUID(s) appear in both "
              + PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS
              + " and "
              + PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS
              + " (blocked AAGUIDs always win): "
              + String.join(", ", conflicts));
    }
  }

  /**
   * Validates {@code keystoreType} exactly as {@code resolveConfig} does (blank defaults to JKS,
   * otherwise only JKS/PKCS12). Returns the normalized type, or {@code null} after recording a
   * failure when unsupported.
   */
  private static String evaluateKeystoreType(Properties props, List<String> failures) {
    String keystoreType =
        StringUtils.trimToEmpty(
                props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE))
            .toUpperCase(Locale.ROOT);
    if (keystoreType.isEmpty()) {
      return PSWebAuthnTrustAnchorResolver.KEYSTORE_TYPE_JKS;
    }
    if (!PSWebAuthnTrustAnchorResolver.KEYSTORE_TYPE_JKS.equals(keystoreType)
        && !PSWebAuthnTrustAnchorResolver.KEYSTORE_TYPE_PKCS12.equals(keystoreType)) {
      failures.add(
          PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_TYPE
              + " must be JKS or PKCS12: "
              + keystoreType);
      return null;
    }
    return keystoreType;
  }

  private static void evaluateTrustAnchorKeystore(
      Properties props,
      String keystorePath,
      String keystoreType,
      Instant now,
      List<String> failures,
      List<String> warnings,
      List<String> okParts) {
    int failuresBefore = failures.size();
    int warningsBefore = warnings.size();
    Path keystoreFile = toPathOrNull(keystorePath);
    if (keystoreFile == null) {
      failures.add(
          PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PATH
              + " is not a valid filesystem path: "
              + keystorePath);
      return;
    }
    if (!Files.isRegularFile(keystoreFile)) {
      failures.add("WebAuthn trust-anchor keystore not found: " + keystorePath);
      return;
    }
    String rawPassword = props.getProperty(PSWebAuthnTrustAnchorResolver.PROP_KEYSTORE_PASSWORD);
    char[] password = rawPassword == null ? new char[0] : rawPassword.toCharArray();
    List<X509Certificate> certificates = new ArrayList<>();
    try (InputStream in = Files.newInputStream(keystoreFile)) {
      KeyStore keyStore = KeyStore.getInstance(keystoreType);
      keyStore.load(in, password);
      for (String alias : Collections.list(keyStore.aliases())) {
        Certificate cert = keyStore.getCertificate(alias);
        if (cert instanceof X509Certificate x509) {
          certificates.add(x509);
        }
      }
    } catch (Exception ex) {
      // Never echo the password or key material into the readiness report or logs.
      failures.add(
          "WebAuthn trust-anchor keystore could not be loaded (check"
              + " auth.webauthn.trustAnchors.keystoreType and the keystore password): "
              + keystorePath);
      return;
    } finally {
      Arrays.fill(password, '\0');
    }
    if (certificates.isEmpty()) {
      failures.add("WebAuthn trust-anchor keystore contains no X.509 certificates: " + keystorePath);
      return;
    }
    CertificateExpiry expiry = summarizeCertificateExpiries(certificates, now);
    if (expiry.valid() == 0) {
      failures.add(
          "All "
              + certificates.size()
              + " trust-anchor certificate(s) in the keystore are expired (earliest "
              + expiry.earliestExpiredAt()
              + ")");
    } else if (expiry.expired() > 0) {
      warnings.add(
          expiry.expired()
              + " of "
              + certificates.size()
              + " trust-anchor certificate(s) in the keystore are expired (earliest "
              + expiry.earliestExpiredAt()
              + ")");
    }
    if (expiry.expiringSoon() > 0) {
      warnings.add(
          expiry.expiringSoon()
              + " of "
              + certificates.size()
              + " trust-anchor certificate(s) in the keystore expire within "
              + TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS
              + " days (earliest "
              + expiry.earliestExpiringSoonAt()
              + ")");
    }
    if (failures.size() == failuresBefore && warnings.size() == warningsBefore) {
      okParts.add(
          "trust-anchor keystore "
              + keystorePath
              + " ("
              + certificates.size()
              + " certificate(s), "
              + keystoreType
              + ", earliest expiry "
              + expiry.earliestAnyExpiry()
              + ")");
    }
  }

  private static void evaluateMdsTrustAnchor(
      String mdsUrl,
      String mdsRootPath,
      Instant now,
      List<String> failures,
      List<String> warnings,
      List<String> okParts) {
    if (mdsUrl.isEmpty()) {
      if (!mdsRootPath.isEmpty()) {
        warnings.add(
            PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH
                + " is configured without "
                + PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL
                + " and is ignored");
      }
      return;
    }
    int failuresBefore = failures.size();
    int warningsBefore = warnings.size();
    boolean urlValid = false;
    try {
      URI uri = URI.create(mdsUrl);
      if (!"https".equalsIgnoreCase(uri.getScheme()) || StringUtils.isBlank(uri.getHost())) {
        failures.add(
            PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL
                + " must be an https:// URL with a host: "
                + mdsUrl);
      } else {
        urlValid = true;
      }
    } catch (IllegalArgumentException ex) {
      failures.add(
          PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL + " is not a valid URI: " + mdsUrl);
    }
    // mdsCacheMinutes is validated unconditionally by the caller (see checkWebAuthnTrustAnchors).
    if (mdsRootPath.isEmpty()) {
      failures.add(
          PSWebAuthnTrustAnchorResolver.PROP_MDS_ROOT_CERTIFICATE_PATH
              + " is required when "
              + PSWebAuthnTrustAnchorResolver.PROP_MDS_METADATA_URL
              + " is set");
      return;
    }
    Path rootFile = toPathOrNull(mdsRootPath);
    if (rootFile == null || !Files.isRegularFile(rootFile)) {
      failures.add("WebAuthn MDS root certificate not found: " + mdsRootPath);
      return;
    }
    X509Certificate rootCertificate;
    try {
      rootCertificate = parseTrustAnchorCertificate(Files.readAllBytes(rootFile));
    } catch (Exception ex) {
      failures.add(
          "WebAuthn MDS root certificate could not be read or is not a valid X.509 certificate: "
              + mdsRootPath);
      return;
    }
    Instant notAfter = rootCertificate.getNotAfter().toInstant();
    if (!notAfter.isAfter(now)) {
      failures.add(
          "WebAuthn MDS root certificate is expired (notAfter "
              + notAfter
              + "): "
              + mdsRootPath);
    } else if (!notAfter.isAfter(now.plus(Duration.ofDays(TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS)))) {
      warnings.add(
          "WebAuthn MDS root certificate expires within "
              + TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS
              + " days (notAfter "
              + notAfter
              + "): "
              + mdsRootPath);
    }
    if (urlValid && failures.size() == failuresBefore && warnings.size() == warningsBefore) {
      okParts.add(
          "FIDO MDS metadata "
              + mdsUrl
              + " configured with MDS root certificate (notAfter "
              + notAfter
              + ")");
    }
  }

  private static void evaluateMdsCacheMinutes(String raw, List<String> failures) {
    String trimmed = StringUtils.trimToEmpty(raw);
    if (trimmed.isEmpty()) {
      return;
    }
    String range =
        PSWebAuthnTrustAnchorResolver.MIN_MDS_CACHE_MINUTES
            + " and "
            + PSWebAuthnTrustAnchorResolver.MAX_MDS_CACHE_MINUTES;
    try {
      int minutes = Integer.parseInt(trimmed);
      if (minutes < PSWebAuthnTrustAnchorResolver.MIN_MDS_CACHE_MINUTES
          || minutes > PSWebAuthnTrustAnchorResolver.MAX_MDS_CACHE_MINUTES) {
        failures.add(
            PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES
                + " must be between "
                + range
                + ": "
                + trimmed);
      }
    } catch (NumberFormatException ex) {
      failures.add(
          PSWebAuthnTrustAnchorResolver.PROP_MDS_CACHE_MINUTES
              + " must be an integer between "
              + range
              + ": "
              + trimmed);
    }
  }

  private static Path toPathOrNull(String rawPath) {
    try {
      return Path.of(rawPath);
    } catch (RuntimeException ex) {
      return null;
    }
  }

  private static CertificateExpiry summarizeCertificateExpiries(
      List<X509Certificate> certificates, Instant now) {
    Instant warnBoundary = now.plus(Duration.ofDays(TRUST_ANCHOR_CERT_EXPIRY_WARN_DAYS));
    int expired = 0;
    int expiringSoon = 0;
    Instant earliestExpired = null;
    Instant earliestExpiringSoon = null;
    Instant earliestAny = null;
    for (X509Certificate certificate : certificates) {
      Instant expiry = certificate.getNotAfter().toInstant();
      earliestAny = earlierOf(earliestAny, expiry);
      if (!expiry.isAfter(now)) {
        expired++;
        earliestExpired = earlierOf(earliestExpired, expiry);
      } else if (!expiry.isAfter(warnBoundary)) {
        expiringSoon++;
        earliestExpiringSoon = earlierOf(earliestExpiringSoon, expiry);
      }
    }
    return new CertificateExpiry(
        certificates.size() - expired,
        expired,
        expiringSoon,
        earliestExpired,
        earliestExpiringSoon,
        earliestAny);
  }

  private static X509Certificate parseTrustAnchorCertificate(byte[] raw)
      throws CertificateException {
    if (raw == null || raw.length == 0) {
      throw new CertificateException("Empty certificate");
    }
    byte[] der = raw;
    String text = new String(raw, StandardCharsets.US_ASCII);
    if (text.contains("BEGIN CERTIFICATE")) {
      String encoded =
          text.replace("-----BEGIN CERTIFICATE-----", "")
              .replace("-----END CERTIFICATE-----", "")
              .replaceAll("\\s", "");
      der = Base64.getDecoder().decode(encoded);
    }
    CertificateFactory factory = CertificateFactory.getInstance("X.509");
    return (X509Certificate) factory.generateCertificate(new ByteArrayInputStream(der));
  }

  private PSAuthInfraCheck checkMfaMode(String mfaMode) {
    if (!VALID_MFA_MODES.contains(mfaMode)) {
      return new PSAuthInfraCheck(
          "MFA_MODE",
          "MFA Rollout Mode",
          PSAuthCheckStatus.FAIL,
          "Invalid auth.mfa.mode value '" + mfaMode + "'.",
          "Set auth.mfa.mode to off, optional, cohort, or required.");
    }
    return new PSAuthInfraCheck(
        "MFA_MODE",
        "MFA Rollout Mode",
        PSAuthCheckStatus.PASS,
        "auth.mfa.mode is set to '" + mfaMode + "'.",
        "");
  }

  private PasswordPolicyEval checkPasswordPolicy(String rawMinLength) {
    int effective = DEFAULT_PASSWORD_MIN_LENGTH;
    String trimmed = StringUtils.trimToEmpty(rawMinLength);
    if (!trimmed.isEmpty()) {
      try {
        int parsed = Integer.parseInt(trimmed);
        if (parsed < MIN_ALLOWED_PASSWORD_LENGTH || parsed > MAX_ALLOWED_PASSWORD_LENGTH) {
          return new PasswordPolicyEval(
              DEFAULT_PASSWORD_MIN_LENGTH,
              new PSAuthInfraCheck(
                  "PASSWORD_POLICY",
                  "Server Password Policy",
                  PSAuthCheckStatus.FAIL,
                  "auth.password.minLength ("
                      + parsed
                      + ") must be between "
                      + MIN_ALLOWED_PASSWORD_LENGTH
                      + " and "
                      + MAX_ALLOWED_PASSWORD_LENGTH
                      + ".",
                  "Set auth.password.minLength between 8 and 150 (recommended: 12)."));
        }
        effective = parsed;
      } catch (NumberFormatException ex) {
        return new PasswordPolicyEval(
            DEFAULT_PASSWORD_MIN_LENGTH,
            new PSAuthInfraCheck(
                "PASSWORD_POLICY",
                "Server Password Policy",
                PSAuthCheckStatus.FAIL,
                "auth.password.minLength is not a valid integer.",
                "Set auth.password.minLength to an integer between 8 and 150 (recommended: 12)."));
      }
    }
    return new PasswordPolicyEval(
        effective,
        new PSAuthInfraCheck(
            "PASSWORD_POLICY",
            "Server Password Policy",
            PSAuthCheckStatus.PASS,
            "Minimum password length is " + effective + " characters (max 150).",
            ""));
  }

  private KeyEval checkEncryptionKey(Path rxDir) {
    if (rxDir == null) {
      return new KeyEval(
          "",
          new PSAuthInfraCheck(
              "ENCRYPTION_KEY",
              "Cluster Encryption Key (.key)",
              PSAuthCheckStatus.WARN,
              "Server root directory is unavailable to inspect rxconfig/secure/.key.",
              "Verify server root configuration and rxconfig/secure/.key consistency across cluster nodes."));
    }
    Path keyFile = rxDir.resolve("rxconfig").resolve("secure").resolve(".key");
    if (!Files.isRegularFile(keyFile)) {
      return new KeyEval(
          "",
          new PSAuthInfraCheck(
              "ENCRYPTION_KEY",
              "Cluster Encryption Key (.key)",
              PSAuthCheckStatus.WARN,
              "Instance key file rxconfig/secure/.key does not exist yet.",
              "Initialize or synchronize rxconfig/secure/.key before enabling TOTP across cluster nodes."));
    }
    try {
      byte[] keyBytes = Files.readAllBytes(keyFile);
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      byte[] digest = md.digest(keyBytes);
      String fingerprint = "sha256:" + HexFormat.of().formatHex(digest, 0, 6);
      return new KeyEval(
          fingerprint,
          new PSAuthInfraCheck(
              "ENCRYPTION_KEY",
              "Cluster Encryption Key (.key)",
              PSAuthCheckStatus.PASS,
              "Instance key present (fingerprint " + fingerprint + ").",
              "Ensure all cluster nodes report the same SHA-256 key fingerprint prefix."));
    } catch (IOException | NoSuchAlgorithmException ex) {
      return new KeyEval(
          "",
          new PSAuthInfraCheck(
              "ENCRYPTION_KEY",
              "Cluster Encryption Key (.key)",
              PSAuthCheckStatus.FAIL,
              "Unable to read rxconfig/secure/.key: " + ex.getMessage(),
              "Verify file permissions on rxconfig/secure/.key."));
    }
  }

  private Map<String, Boolean> safeCheckSchema() {
    try {
      Map<String, Boolean> tables = authSecurityDao.checkSchemaTablesPresent();
      return tables != null ? tables : Map.of();
    } catch (RuntimeException ex) {
      return Map.of();
    }
  }

  private PSAuthInfraCheck checkSchema(Map<String, Boolean> schemaTables) {
    if (schemaTables.isEmpty()) {
      return new PSAuthInfraCheck(
          "AUTH_SCHEMA",
          "Auth & MFA Database Schema",
          PSAuthCheckStatus.FAIL,
          "Unable to query authentication/MFA schema tables.",
          "Run database schema upgrade (cmsTableDef.xml) before enabling MFA.");
    }
    List<String> missing = new ArrayList<>();
    for (Map.Entry<String, Boolean> e : schemaTables.entrySet()) {
      if (!Boolean.TRUE.equals(e.getValue())) {
        missing.add(e.getKey());
      }
    }
    if (!missing.isEmpty()) {
      return new PSAuthInfraCheck(
          "AUTH_SCHEMA",
          "Auth & MFA Database Schema",
          PSAuthCheckStatus.FAIL,
          "Missing or inaccessible auth tables: " + String.join(", ", missing),
          "Apply database schema upgrade from cmsTableDef.xml.");
    }
    return new PSAuthInfraCheck(
        "AUTH_SCHEMA",
        "Auth & MFA Database Schema",
        PSAuthCheckStatus.PASS,
        "All " + schemaTables.size() + " authentication & MFA tables verified.",
        "");
  }

  private static boolean isLoopbackHost(String host) {
    return "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host);
  }

  private static boolean hostMatchesRpId(String host, String rpId) {
    return host.equals(rpId) || host.endsWith("." + rpId);
  }

  private static Properties defaultServerProperties() {
    Properties props = PSServer.getServerProps();
    return props != null ? props : new Properties();
  }

  private static Path defaultRxDir() {
    return PSServer.getRxDir() != null ? PSServer.getRxDir().toPath() : null;
  }

  private static Properties safeProps(Properties props) {
    return props != null ? props : new Properties();
  }

  private record PasswordPolicyEval(int effectiveMinLength, PSAuthInfraCheck check) {}

  private record KeyEval(String fingerprint, PSAuthInfraCheck check) {}

  private record CertificateExpiry(
      int valid,
      int expired,
      int expiringSoon,
      Instant earliestExpiredAt,
      Instant earliestExpiringSoonAt,
      Instant earliestAnyExpiry) {}
}
