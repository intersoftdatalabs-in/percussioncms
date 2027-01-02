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

import static com.percussion.webservices.PSWebserviceUtils.getUserName;
import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;

import com.intsof.percussioncms.auditlog.AuditContext;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.intsof.percussioncms.auditlog.codes.UserManagementErrorCodes;
import com.percussion.rest.auth.AdminRecoveryRequest;
import com.percussion.rest.auth.AdminRecoveryResponse;
import com.percussion.rest.auth.AdminSsoSessionSummary;
import com.percussion.rest.auth.AdminTotpFactorSummary;
import com.percussion.rest.auth.AdminUserFactorsResponse;
import com.percussion.rest.auth.AdminUserPolicyRequest;
import com.percussion.rest.auth.AdminUserPolicyResponse;
import com.percussion.rest.auth.AuthAccountReadinessItem;
import com.percussion.rest.auth.AuthAccountReadinessSummary;
import com.percussion.rest.auth.AuthInfraCheck;
import com.percussion.rest.auth.AuthMailTestRequest;
import com.percussion.rest.auth.AuthMailTestResult;
import com.percussion.rest.auth.AuthReadinessExport;
import com.percussion.rest.auth.AuthReadinessReport;
import com.percussion.rest.auth.IAuthReadinessAdaptor;
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.rest.auth.PasskeySummary;
import com.percussion.rest.auth.TrustedDeviceSummary;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.account.PSAccountPolicy;
import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.data.PSMfaPasskey;
import com.percussion.services.auth.data.PSMfaTotp;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSTrustedDeviceSummary;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig;
import com.percussion.services.auth.mail.PSAuthMailException;
import com.percussion.services.auth.mail.impl.PSAuthMailService;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.services.auth.readiness.PSScimProvisioningReadinessInput;
import com.percussion.services.auth.readiness.PSScimStorageReadinessInput;
import com.percussion.services.auth.readiness.PSSsoAccountLinkReadinessInput;
import com.percussion.services.auth.readiness.PSSsoIdpConfigReadinessInput;
import com.percussion.services.auth.readiness.PSSsoProviderReadinessInput;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.services.auth.recovery.PSAdminRecoveryIssueResult;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import com.percussion.user.service.impl.PSUserService;
import jakarta.servlet.http.HttpSession;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.transaction.annotation.Transactional;

/**
 * sitemanage apibridge adaptor for Admin Authentication, MFA, and Account Recovery Readiness.
 *
 * <p>AuthZ: requires the {@code Admin} role on every method. Unauthorized callers receive {@link
 * SecurityException} (mapped to HTTP 403 by {@code AuthReadinessResource}).
 */
@PSSiteManageBean
@Lazy
public class AuthReadinessAdaptor implements IAuthReadinessAdaptor {

  private static final Logger log = LogManager.getLogger(AuthReadinessAdaptor.class);

  public static final String ISSUE_MISSING_EMAIL = "MISSING_EMAIL";
  public static final String ISSUE_MALFORMED_EMAIL = "MALFORMED_EMAIL";
  public static final String ISSUE_DUPLICATE_EMAIL = "DUPLICATE_EMAIL";
  public static final String ISSUE_UNVERIFIED_EMAIL = "UNVERIFIED_EMAIL";
  public static final String ISSUE_NO_MFA_ENROLLED = "NO_MFA_ENROLLED";
  public static final String ISSUE_ACCOUNT_LOOKUP_FAILED = "ACCOUNT_LOOKUP_FAILED";

  private final IPSAuthReadinessService readinessService;
  private final IPSAuthMailService authMailService;
  private final IPSAuthSecurityDao authSecurityDao;
  private final IPSUserService userService;
  private final IPSAccountRecoveryService accountRecoveryService;
  private final IPSMfaService mfaService;
  private final IPSAccountSecurityService accountSecurityService;
  private final Supplier<List<String>> userRolesSupplier;
  private final Supplier<String> currentUserSupplier;
  private final Supplier<HttpSession> sessionSupplier;
  private final Supplier<String> clientIpSupplier;

  /**
   * Enabled SSO provider snapshots for health checks (#9276). Empty until Spring injects {@link
   * SsoIdpConfigAdaptor} (setter injection, like its JWKS cache) or a test installs a supplier;
   * the login-page seam returns only enabled providers with secrets redacted.
   */
  private Supplier<List<SsoIdpConfig>> ssoProvidersSupplier = List::of;

  /**
   * Secret-free SSO IdP configuration storage snapshot (#9798). Defaults to unavailable until
   * Spring injects {@link #setSsoIdpConfigAdaptor(SsoIdpConfigAdaptor)} or a test installs a
   * snapshot supplier.
   */
  private Supplier<PSSsoIdpConfigReadinessInput> ssoIdpConfigStorageSupplier = () -> null;

  @Autowired(required = false)
  public void setSsoIdpConfigAdaptor(SsoIdpConfigAdaptor ssoIdpConfigAdaptor) {
    if (ssoIdpConfigAdaptor != null) {
      this.ssoProvidersSupplier = ssoIdpConfigAdaptor::listEnabledProvidersForLogin;
      this.ssoIdpConfigStorageSupplier =
          () -> toSsoIdpConfigReadinessInput(ssoIdpConfigAdaptor);
    }
  }

  /** Package-visible seam for isolated unit tests (#9798). */
  void setSsoIdpConfigStorageSupplier(
      Supplier<PSSsoIdpConfigReadinessInput> ssoIdpConfigStorageSupplier) {
    this.ssoIdpConfigStorageSupplier =
        ssoIdpConfigStorageSupplier != null ? ssoIdpConfigStorageSupplier : () -> null;
  }

  /**
   * SSO account-link store for the Admin link inspector and force-unlink (#9401). Injected
   * optionally so isolated unit tests and contexts without the SSO link bean still load; admin
   * link operations degrade to an empty listing or a clear "unavailable" conflict.
   */
  private SsoAccountLinkService ssoAccountLinkService;

  @Autowired(required = false)
  public void setSsoAccountLinkService(SsoAccountLinkService ssoAccountLinkService) {
    this.ssoAccountLinkService = ssoAccountLinkService;
  }

  /**
   * Shared SSO state store for the Admin session inspector and force sign-out (#9657). Injected
   * optionally like the account-link service; when no setter injection happened (isolated unit
   * tests, contexts without the system bean), {@link #resolveSsoStateStore()} lazily falls back
   * to the {@code sys_ssoStateStore} service-locator bean — the same lazy resolution the SSO
   * session registries use — and admin session operations degrade to an empty listing or a
   * clear "unavailable" conflict only when no store is resolvable at all.
   */
  private IPSSsoStateStore ssoStateStore;

  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /** Package-visible seam for isolated unit tests. */
  void setSsoStateStoreForTest(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  private IPSSsoStateStore resolveSsoStateStore() {
    if (ssoStateStore != null) {
      return ssoStateStore;
    }
    try {
      IPSSsoStateStore bean = PSAuthServiceLocator.getSsoStateStore();
      if (bean != null) {
        ssoStateStore = bean;
      }
      return bean;
    } catch (RuntimeException ex) {
      log.debug("SSO state store bean unavailable: {}", ex.getMessage());
      return null;
    }
  }

  /** Package-visible seam for isolated unit tests. */
  void setSsoProvidersSupplier(Supplier<List<SsoIdpConfig>> supplier) {
    this.ssoProvidersSupplier = supplier != null ? supplier : List::of;
  }

  /**
   * SCIM provisioning registry snapshot for token-expiry health checks (#9433). Defaults to
   * reading the production {@code rxconfig/Scim/scim-config.json} registry; tests install a
   * supplier. Only the enabled/token-configured flags and token expiry instants cross into the
   * system snapshot — token material and hashes are never read.
   */
  private Supplier<ScimConfigStore.Config> scimConfigSupplier =
      () -> ScimConfigStore.production().load();

  /** Package-visible seam for isolated unit tests. */
  void setScimConfigSupplier(Supplier<ScimConfigStore.Config> supplier) {
    this.scimConfigSupplier =
        supplier != null ? supplier : () -> ScimConfigStore.production().load();
  }

  /**
   * SCIM provisioning state storage snapshot for HA storage health checks (#9798). Defaults to
   * the production store (database-backed when its bean is available); tests install a supplier.
   */
  private Supplier<ScimConfigStore> scimStoreSupplier = ScimConfigStore::production;

  /** Package-visible seam for isolated unit tests (#9798). */
  void setScimStoreSupplier(Supplier<ScimConfigStore> supplier) {
    this.scimStoreSupplier = supplier != null ? supplier : ScimConfigStore::production;
  }

  @Autowired
  public AuthReadinessAdaptor(
      IPSAuthReadinessService readinessService,
      IPSAuthMailService authMailService,
      IPSAuthSecurityDao authSecurityDao,
      IPSUserService userService,
      IPSAccountRecoveryService accountRecoveryService,
      IPSMfaService mfaService,
      IPSAccountSecurityService accountSecurityService) {
    this(
        readinessService,
        authMailService,
        authSecurityDao,
        userService,
        accountRecoveryService,
        mfaService,
        accountSecurityService,
        () -> getUserRoles(),
        () -> getUserName(),
        AuthMfaAdaptor::resolveCurrentSession,
        AuthMfaAdaptor::resolveCurrentClientIp);
  }

  /** Package-visible constructor for isolated M1 unit tests. */
  AuthReadinessAdaptor(
      IPSAuthReadinessService readinessService,
      IPSAuthMailService authMailService,
      IPSAuthSecurityDao authSecurityDao,
      IPSUserService userService,
      Supplier<List<String>> userRolesSupplier,
      Supplier<String> currentUserSupplier) {
    this(
        readinessService,
        authMailService,
        authSecurityDao,
        userService,
        null,
        null,
        null,
        userRolesSupplier,
        currentUserSupplier,
        AuthMfaAdaptor::resolveCurrentSession,
        AuthMfaAdaptor::resolveCurrentClientIp);
  }

  /** Package-visible constructor for isolated M5 unit tests (including break-glass recovery). */
  AuthReadinessAdaptor(
      IPSAuthReadinessService readinessService,
      IPSAuthMailService authMailService,
      IPSAuthSecurityDao authSecurityDao,
      IPSUserService userService,
      IPSAccountRecoveryService accountRecoveryService,
      Supplier<List<String>> userRolesSupplier,
      Supplier<String> currentUserSupplier,
      Supplier<HttpSession> sessionSupplier,
      Supplier<String> clientIpSupplier) {
    this(
        readinessService,
        authMailService,
        authSecurityDao,
        userService,
        accountRecoveryService,
        null,
        null,
        userRolesSupplier,
        currentUserSupplier,
        sessionSupplier,
        clientIpSupplier);
  }

  /** Package-visible constructor for isolated #9240 factor-inspector unit tests. */
  AuthReadinessAdaptor(
      IPSAuthReadinessService readinessService,
      IPSAuthMailService authMailService,
      IPSAuthSecurityDao authSecurityDao,
      IPSUserService userService,
      IPSAccountRecoveryService accountRecoveryService,
      IPSMfaService mfaService,
      IPSAccountSecurityService accountSecurityService,
      Supplier<List<String>> userRolesSupplier,
      Supplier<String> currentUserSupplier,
      Supplier<HttpSession> sessionSupplier,
      Supplier<String> clientIpSupplier) {
    this.readinessService = Objects.requireNonNull(readinessService, "readinessService");
    this.authMailService = Objects.requireNonNull(authMailService, "authMailService");
    this.authSecurityDao = Objects.requireNonNull(authSecurityDao, "authSecurityDao");
    this.userService = Objects.requireNonNull(userService, "userService");
    this.accountRecoveryService = accountRecoveryService;
    this.mfaService = mfaService;
    this.accountSecurityService = accountSecurityService;
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
    this.currentUserSupplier = Objects.requireNonNull(currentUserSupplier, "currentUserSupplier");
    this.sessionSupplier = Objects.requireNonNull(sessionSupplier, "sessionSupplier");
    this.clientIpSupplier = Objects.requireNonNull(clientIpSupplier, "clientIpSupplier");
  }

  @Override
  public AuthReadinessReport getReadinessReport() {
    requireAdmin();

    PSAuthInfraReport infra = readinessService.evaluateInfrastructure();
    AuthReadinessReport report = new AuthReadinessReport();
    report.setGeneratedAt(infra.getGeneratedAt());
    report.setMfaMode(infra.getMfaMode());
    report.setPasswordMinLength(infra.getPasswordMinLength());
    report.setMailConfigured(infra.isMailConfigured());
    report.setMailSource(infra.getMailSource().name());
    report.setClusterKeyFingerprint(infra.getClusterKeyFingerprint());

    List<AuthInfraCheck> dtoChecks = new ArrayList<>(infra.getChecks().size());
    boolean anyInfraFail = false;
    boolean anyInfraWarn = false;
    for (PSAuthInfraCheck c : infra.getChecks()) {
      if (c.getStatus() == PSAuthCheckStatus.FAIL) {
        anyInfraFail = true;
      } else if (c.getStatus() == PSAuthCheckStatus.WARN) {
        anyInfraWarn = true;
      }
      dtoChecks.add(
          new AuthInfraCheck(
              c.getCode(),
              c.getLabel(),
              c.getStatus().name(),
              c.getSummary(),
              c.getRemediation()));
    }
    // SSO provider health (#9276) and SCIM token expiry (#9433), evaluated by the system
    // readiness service over secret-free snapshots. Each snapshot failure degrades to no checks
    // for that surface (logged) instead of failing the whole readiness report, matching the
    // safe-load pattern used for account data below.
    List<PSAuthInfraCheck> snapshotChecks = new ArrayList<>();
    snapshotChecks.addAll(evaluateSsoChecksSafely());
    snapshotChecks.addAll(evaluateScimChecksSafely());
    snapshotChecks.addAll(evaluateSsoAccountLinkChecksSafely());
    snapshotChecks.addAll(evaluateSsoIdpConfigStorageChecksSafely());
    snapshotChecks.addAll(evaluateScimStorageChecksSafely());
    for (PSAuthInfraCheck extraCheck : snapshotChecks) {
      if (extraCheck.getStatus() == PSAuthCheckStatus.FAIL) {
        anyInfraFail = true;
      } else if (extraCheck.getStatus() == PSAuthCheckStatus.WARN) {
        anyInfraWarn = true;
      }
      dtoChecks.add(
          new AuthInfraCheck(
              extraCheck.getCode(),
              extraCheck.getLabel(),
              extraCheck.getStatus().name(),
              extraCheck.getSummary(),
              extraCheck.getRemediation()));
    }
    report.setInfraChecks(dtoChecks);

    AccountEvaluation eval = evaluateAccounts();
    report.setAccountSummary(eval.summary());
    report.setAccountIssues(eval.issues());

    if (anyInfraFail) {
      report.setOverallStatus(PSAuthCheckStatus.FAIL.name());
    } else if (anyInfraWarn || !eval.issues().isEmpty()) {
      report.setOverallStatus(PSAuthCheckStatus.WARN.name());
    } else {
      report.setOverallStatus(PSAuthCheckStatus.PASS.name());
    }
    return report;
  }

  @Override
  public AuthReadinessExport exportReadinessReport(String format) {
    // Admin RBAC first so a non-privileged caller always receives 403, never a 400 format
    // validation oracle (mirrors the catalog/audit export endpoints).
    requireAdmin();
    String normalizedFormat = AuthReadinessExportFormatter.normalizeFormat(format);
    AuthReadinessReport report = getReadinessReport();
    if (AuthReadinessExport.FORMAT_CSV.equals(normalizedFormat)) {
      return new AuthReadinessExport(
          AuthReadinessExport.FORMAT_CSV,
          AuthReadinessExport.MEDIA_TYPE_CSV,
          AuthReadinessExportFormatter.toCsv(report));
    }
    return new AuthReadinessExport(
        AuthReadinessExport.FORMAT_JSON,
        AuthReadinessExport.MEDIA_TYPE_JSON,
        AuthReadinessExportFormatter.toJson(report));
  }

  @Override
  public AuthMailTestResult sendTestEmail(AuthMailTestRequest request) {
    requireAdmin();
    if (request == null || !PSAuthMailService.isValidSingleEmail(request.getRecipient())) {
      throw new IllegalArgumentException("A valid single recipient email address is required.");
    }
    String recipient = request.getRecipient().trim();
    PSAuthMailConfig cfg = authMailService.resolveEffectiveConfig();
    String actor = StringUtils.defaultIfBlank(currentUserSupplier.get(), "Admin");
    try {
      authMailService.sendTestEmail(recipient);
      auditMailTest(actor, recipient, AuditOutcome.SUCCESS);
      return new AuthMailTestResult(
          true,
          recipient,
          cfg.getSource().name(),
          "Test authentication email sent successfully via "
              + cfg.getHost()
              + ":"
              + cfg.getPort()
              + ".");
    } catch (PSAuthMailException ex) {
      auditMailTest(actor, recipient, AuditOutcome.FAILURE);
      return new AuthMailTestResult(false, recipient, cfg.getSource().name(), ex.getMessage());
    }
  }

  @Override
  public AdminRecoveryResponse initiateAdminRecovery(AdminRecoveryRequest request) {
    requireAdmin();
    if (request == null || StringUtils.isBlank(request.getTargetUserName())) {
      throw new IllegalArgumentException("targetUserName is required");
    }
    String cleanTarget = request.getTargetUserName().trim();
    PSUser targetUser;
    try {
      targetUser = userService.find(cleanTarget);
    } catch (PSDataServiceException ex) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget, ex);
    }
    if (targetUser == null || StringUtils.isBlank(targetUser.getName())) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget);
    }
    if (accountRecoveryService == null) {
      throw new IllegalStateException("Account recovery service is unavailable");
    }
    String adminActor = StringUtils.defaultIfBlank(currentUserSupplier.get(), "Admin");
    PSAdminRecoveryIssueResult issued =
        accountRecoveryService.issueAdminBreakGlassRecovery(
            adminActor,
            targetUser.getName(),
            request.getVerificationNote(),
            request.isResetImmediately(),
            clientIpSupplier.get(),
            sessionSupplier.get());
    return new AdminRecoveryResponse(
        issued.issued(),
        issued.userName(),
        issued.recoveryMode(),
        issued.delivery(),
        issued.expiresAt(),
        issued.message());
  }

  @Override
  public AdminUserFactorsResponse getAdminUserFactors(String userName) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();

    List<PSMfaPasskey> passkeyRows = authSecurityDao.findActivePasskeysByUser(cleanTarget);
    List<PasskeySummary> passkeys =
        (passkeyRows != null ? passkeyRows : List.<PSMfaPasskey>of()).stream()
            .map(AuthReadinessAdaptor::toPasskeySummaryDto)
            .toList();

    List<PSMfaTotp> totpRows = authSecurityDao.findActiveTotpByUser(cleanTarget);
    List<AdminTotpFactorSummary> totpFactors =
        (totpRows != null ? totpRows : List.<PSMfaTotp>of()).stream()
            .map(AuthReadinessAdaptor::toTotpFactorSummaryDto)
            .toList();

    List<PSTrustedDeviceSummary> trustedRows =
        mfaService != null ? mfaService.listTrustedDevicesForAdmin(cleanTarget) : List.of();
    List<TrustedDeviceSummary> trustedDevices =
        (trustedRows != null ? trustedRows : List.<PSTrustedDeviceSummary>of())
            .stream()
            .map(AuthReadinessAdaptor::toTrustedDeviceSummaryDto)
            .toList();

    long recoveryRemaining = authSecurityDao.countUnusedRecoveryCodes(cleanTarget);
    String enrollmentState =
        authSecurityDao
            .findAccountSecurity(cleanTarget)
            .map(PSAccountSecurity::getMfaEnrollmentState)
            .orElse(PSAccountSecurity.MFA_STATE_NONE);
    String providerType =
        targetUser.getProviderType() != null
            ? targetUser.getProviderType().name()
            : PSUserProviderType.INTERNAL.name();

    return new AdminUserFactorsResponse(
        cleanTarget,
        providerType,
        enrollmentState,
        passkeys,
        totpFactors,
        trustedDevices,
        recoveryRemaining);
  }

  @Override
  @Transactional
  public MfaActionResult revokeAdminUserPasskey(String userName, String passkeyId) {
    requireAdmin();
    if (StringUtils.isBlank(passkeyId)) {
      throw new IllegalArgumentException("passkeyId is required");
    }
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget);
    requireAdminStepUp(actor);

    String cleanPasskeyId = passkeyId.trim();
    Optional<PSMfaPasskey> found = authSecurityDao.findPasskeyById(cleanPasskeyId);
    if (found.isEmpty()
        || !cleanTarget.equals(found.get().getUserName())
        || !PSMfaPasskey.STATUS_ACTIVE.equals(found.get().getStatus())) {
      throw new IllegalArgumentException("Passkey not found for target user: " + cleanTarget);
    }

    int revoked = authSecurityDao.revokePasskey(cleanPasskeyId, cleanTarget);
    if (revoked != 1) {
      throw new IllegalStateException("Passkey was already revoked concurrently: " + cleanPasskeyId);
    }
    authSecurityDao.incrementSessionVersion(cleanTarget);
    refreshEnrollmentState(cleanTarget);
    auditAdminFactorAction(actor, cleanTarget, "admin_passkey_revoke", "PASSKEY", cleanPasskeyId);
    return new MfaActionResult(true, "Passkey revoked for user " + cleanTarget + ".");
  }

  @Override
  @Transactional
  public MfaActionResult resetAdminUserTotp(String userName) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget);
    requireAdminStepUp(actor);

    authSecurityDao.revokeTotpByUser(cleanTarget, PSMfaTotp.STATUS_ACTIVE);
    authSecurityDao.revokeTotpByUser(cleanTarget, PSMfaTotp.STATUS_PENDING);
    authSecurityDao.incrementSessionVersion(cleanTarget);
    refreshEnrollmentState(cleanTarget);
    auditAdminFactorAction(actor, cleanTarget, "admin_totp_reset", "TOTP", null);
    return new MfaActionResult(true, "TOTP factors reset for user " + cleanTarget + ".");
  }

  @Override
  @Transactional
  public MfaActionResult revokeAdminUserTrustedDevice(String userName, String deviceId) {
    requireAdmin();
    if (StringUtils.isBlank(deviceId)) {
      throw new IllegalArgumentException("deviceId is required");
    }
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget);
    requireAdminStepUp(actor);

    String cleanDeviceId = deviceId.trim();
    boolean revoked = mfaService.revokeTrustedDeviceForAdmin(cleanTarget, cleanDeviceId);
    if (!revoked) {
      throw new IllegalArgumentException(
          "Trusted device not found for target user: " + cleanTarget);
    }
    auditAdminTrustedDeviceAction(
        actor, cleanTarget, "admin_trusted_device_revoke", cleanDeviceId);
    return new MfaActionResult(true, "Trusted device revoked for user " + cleanTarget + ".");
  }

  @Override
  @Transactional
  public MfaActionResult revokeAllAdminUserTrustedDevices(String userName) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget);
    requireAdminStepUp(actor);

    mfaService.revokeAllTrustedDevicesForAdmin(cleanTarget);
    auditAdminTrustedDeviceAction(actor, cleanTarget, "admin_trusted_devices_revoke_all", "ALL");
    return new MfaActionResult(
        true, "All trusted devices revoked for user " + cleanTarget + ".");
  }

  @Override
  public AdminUserPolicyResponse getAdminUserPolicy(String userName) {
    requireAdmin();
    PSUser targetUser = requireExactPolicyTargetUser(userName);
    String cleanTarget = targetUser.getName();
    if (accountSecurityService == null) {
      throw new IllegalStateException("Account security service is unavailable");
    }
    return toAdminUserPolicyResponse(
        targetUser, accountSecurityService.getAccountPolicy(cleanTarget));
  }

  @Override
  public List<SsoLinkedIdentity> getAdminUserSsoLinks(String userName) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    if (ssoAccountLinkService == null) {
      return List.of();
    }
    List<SsoLinkedIdentity> links = new ArrayList<>();
    for (PSSsoLinkedIdentity link : ssoAccountLinkService.linksForUser(cleanTarget)) {
      links.add(SsoAccountLinkAdaptor.toWire(link));
    }
    links.sort(
        Comparator.comparing(
                SsoLinkedIdentity::getProviderId, String.CASE_INSENSITIVE_ORDER)
            .thenComparing(
                SsoLinkedIdentity::getSubject,
                Comparator.nullsFirst(String.CASE_INSENSITIVE_ORDER)));
    return links;
  }

  @Override
  @Transactional
  public AdminUserPolicyResponse updateAdminUserPolicy(
      String userName, AdminUserPolicyRequest request) {
    requireAdmin();
    if (request == null) {
      throw new IllegalArgumentException("AdminUserPolicyRequest body is required");
    }
    PSUser targetUser = requireExactPolicyTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget, "change the account policy");
    if (accountSecurityService == null) {
      throw new IllegalStateException("Account security service is unavailable");
    }
    if (accountSecurityService.isSystemServiceUser(cleanTarget)) {
      throw new IllegalStateException(
          "System service accounts keep the forced NON_INTERACTIVE_SERVICE policy and cannot be"
              + " changed here: "
              + cleanTarget);
    }
    requireAdminStepUp(actor);
    PSAccountPolicy before = accountSecurityService.getAccountPolicy(cleanTarget);
    PSAccountPolicy updated =
        accountSecurityService.updateAccountPolicy(
            cleanTarget, request.getAccountPolicy(), request.getMfaEnforcementCohort());
    auditAdminPolicyAction(actor, cleanTarget, before, updated);
    return toAdminUserPolicyResponse(targetUser, updated);
  }

  private static AdminUserPolicyResponse toAdminUserPolicyResponse(
      PSUser targetUser, PSAccountPolicy src) {
    if (src == null) {
      throw new IllegalStateException("Account policy snapshot is unavailable");
    }
    String providerType =
        targetUser != null && targetUser.getProviderType() != null
            ? targetUser.getProviderType().name()
            : PSUserProviderType.INTERNAL.name();
    return new AdminUserPolicyResponse(
        src.userName(),
        providerType,
        src.accountPolicy(),
        src.mfaEnforcementCohort(),
        src.mfaEnrollmentState(),
        src.systemServiceUser(),
        src.updatedAt() != null ? src.updatedAt().toString() : null);
  }

  private static void auditAdminPolicyAction(
      String actor, String target, PSAccountPolicy before, PSAccountPolicy after) {
    try {
      AuditContext.Builder builder =
          AuditContext.builder()
              .actor(actor)
              .target(target)
              .attribute("activity", "admin_account_policy_update")
              .attribute(
                  "accountPolicy", after != null && after.accountPolicy() != null ? after.accountPolicy() : "")
              .attribute(
                  "previousAccountPolicy",
                  before != null && before.accountPolicy() != null ? before.accountPolicy() : "");
      if (after != null && StringUtils.isNotBlank(after.mfaEnforcementCohort())) {
        builder.attribute("mfaEnforcementCohort", after.mfaEnforcementCohort());
      }
      if (before != null && StringUtils.isNotBlank(before.mfaEnforcementCohort())) {
        builder.attribute("previousMfaEnforcementCohort", before.mfaEnforcementCohort());
      }
      PSSystemAuditLogger.log(
          UserManagementErrorCodes.UPDATE,
          builder.build(),
          AuditOutcome.SUCCESS,
          actor,
          target,
          "admin_account_policy_update");
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for admin_account_policy_update: {}", ex.getMessage());
    }
  }

  @Override
  @Transactional
  public MfaActionResult unlinkAdminUserSsoLink(
      String userName, String providerId, String subject) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor =
        requireNotSelfTarget(
            cleanTarget,
            "force-unlink SSO account links");
    String cleanProvider = SsoAccountLinkService.cleanProviderId(providerId);
    if (cleanProvider == null) {
      throw new IllegalArgumentException("Invalid identity provider id");
    }
    String cleanSubject = SsoAccountLinkService.cleanSubject(subject);
    if (cleanSubject == null) {
      throw new IllegalArgumentException("Identity subject is required");
    }
    if (ssoAccountLinkService == null) {
      throw new IllegalStateException("SSO account-link service is unavailable");
    }
    requireAdminVerifiedStepUp(actor);
    boolean removed =
        ssoAccountLinkService.unlinkAsAdmin(actor, cleanTarget, cleanProvider, cleanSubject);
    if (!removed) {
      throw new IllegalArgumentException(
          "SSO account link not found for target user: " + cleanTarget);
    }
    return new MfaActionResult(true, "SSO account link unlinked for user " + cleanTarget + ".");
  }

  /**
   * Resolves the exact canonical account for policy reads/writes (#9400). {@code
   * IPSUserService.find()} echoes the caller-supplied name while validating through a
   * wildcard-capable lookup, so {@code ali%} can "find" {@code alice} yet name no real account —
   * persisting policy for it would create a phantom security row and report success. The
   * canonical name is resolved case-insensitively from the user listing instead.
   */
  private PSUser requireExactPolicyTargetUser(String userName) {
    PSUser partial = requireTargetUser(userName);
    String cleanTarget = partial.getName().trim();
    PSUserList allUsers;
    try {
      allUsers = userService.getUsers();
    } catch (PSDataServiceException ex) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget, ex);
    }
    String canonical = null;
    if (allUsers != null && allUsers.getUsers() != null) {
      for (String candidate : allUsers.getUsers()) {
        if (candidate != null && candidate.equalsIgnoreCase(cleanTarget)) {
          canonical = candidate;
          break;
        }
      }
    }
    if (canonical == null) {
      // getUsers() strips built-in system accounts, but their forced policy view must
      // still resolve (GET reports it; PUT reaches the system-account rejection).
      for (String candidate : PSUserService.SYSTEM_USERS) {
        if (candidate != null && candidate.equalsIgnoreCase(cleanTarget)) {
          canonical = candidate;
          break;
        }
      }
    }
    if (canonical == null) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget);
    }
    partial.setName(canonical);
    return partial;
  }

  @Override
  public List<AdminSsoSessionSummary> getAdminUserSsoSessions(String userName) {
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      return List.of();
    }
    List<AdminSsoSessionSummary> sessions = new ArrayList<>();
    for (IPSSsoStateStore.SessionRegistrationSummary row :
        store.findSessionRegistrationsByUser(cleanTarget, System.currentTimeMillis())) {
      sessions.add(
          new AdminSsoSessionSummary(
              row.protocol() == null ? null : row.protocol().name(),
              row.providerId(),
              row.registrationIdHashPrefix(),
              row.createdAtEpochMs(),
              row.expiresAtEpochMs()));
    }
    sessions.sort(
        Comparator.comparing(
            AdminSsoSessionSummary::getCreatedAtEpochMs,
            Comparator.nullsFirst(Long::compareTo)));
    return sessions;
  }

  @Override
  public MfaActionResult revokeAllAdminUserSsoSessions(String userName) {
    // Deliberately NOT @Transactional (#9657 Codex round-2 P1): each shared-store step commits
    // before this node's local session monitors are acquired. Holding the registration-deletion
    // row locks across terminateLocalSsoSessions would invert lock order against a concurrent
    // OIDC/SAML callback that holds its session monitor while writing a registration row, which
    // could stall both requests until a database timeout.
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor =
        requireNotSelfTarget(cleanTarget, "sign out all SSO sessions");
    if (accountSecurityService != null && accountSecurityService.isSystemServiceUser(cleanTarget)) {
      throw new IllegalArgumentException(
          "System service accounts cannot be signed out here; their service sessions are not"
              + " interactive SSO sessions.");
    }
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      throw new IllegalStateException("SSO session store is unavailable");
    }
    requireAdminVerifiedStepUp(actor);

    // Shared registrations first (this also records subject-only and account-scoped revocation
    // tombstones so an in-flight sign-in started before now cannot complete on any node, even
    // for an account with no registration row yet), then the cluster-wide cancellation of any
    // pending MFA/passkey login transactions (shared PSX_AUTH_LOGIN_TX state, so a challenge
    // already in progress on another node cannot complete afterwards), then the SESSION_VERSION
    // bump that ends every remaining session on its next request everywhere, then this node's
    // local SSO sessions immediately. Each shared-store step is its own committed transaction
    // (see the method note), so no database row lock is held while local session monitors are
    // acquired. The sequence lives in SsoSessionRevocationSequence so #9909 self-service
    // sign-out everywhere (and provider-scoped siblings) reuse the exact same enforcement order.
    SsoSessionRevocationSequence.Outcome outcome =
        SsoSessionRevocationSequence.revokeAll(cleanTarget, store, authSecurityDao, "force sign-out");
    auditAdminSsoSessionsRevoked(
        actor,
        cleanTarget,
        outcome.registrationsRemoved(),
        outcome.localSessionsTerminated(),
        outcome.pendingLoginTxCancelled());
    String what =
        outcome.registrationsRemoved() == 1
            ? "1 active SSO session"
            : outcome.registrationsRemoved() + " active SSO sessions";
    return new MfaActionResult(
        true, "Signed out " + what + " for user " + cleanTarget + " everywhere.");
  }

  private static void auditAdminSsoSessionsRevoked(
      String actor,
      String target,
      int registrationsRemoved,
      int localSessionsTerminated,
      int pendingLoginTransactionsCancelled) {
    try {
      // Counts only: never provider/subject/session-key material (#9657, mirroring #9401).
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.SESSIONS_REVOKED,
          actor,
          target,
          "registrationsRemoved="
              + registrationsRemoved
              + " localSessionsTerminated="
              + localSessionsTerminated
              + " pendingLoginTxCancelled="
              + pendingLoginTransactionsCancelled);
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for SSO sessions revoked: {}", ex.getMessage());
    }
  }

  @Override
  public MfaActionResult revokeAdminUserSsoSession(String userName, String sessionHandle) {
    // Deliberately NOT @Transactional (#9657/#9951): the shared-store removal commits before this
    // node's local session monitors are acquired, preserving the same lock order as the bulk
    // sequences.
    requireAdmin();
    PSUser targetUser = requireTargetUser(userName);
    String cleanTarget = targetUser.getName();
    String actor = requireNotSelfTarget(cleanTarget, "revoke an SSO session");
    if (accountSecurityService != null && accountSecurityService.isSystemServiceUser(cleanTarget)) {
      throw new IllegalArgumentException(
          "System service accounts cannot be signed out here; their service sessions are not"
              + " interactive SSO sessions.");
    }
    String handle = SsoSessionRevocationSequence.requireValidSessionHandle(sessionHandle);
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      throw new IllegalStateException("SSO session store is unavailable");
    }
    // Gated like the provider-scoped kill switch: enrolled administrators must have verified
    // recently (HTTP 428); administrators without an enrolled factor are not blocked.
    requireAdminStepUp(actor);
    // Single-session revocation removes only the selected registration (scoped to the target
    // user) and terminates only the matching local session — sibling sessions stay live, no
    // revocation tombstone is recorded, and SESSION_VERSION is deliberately not bumped.
    SsoSessionRevocationSequence.SessionOutcome outcome =
        SsoSessionRevocationSequence.revokeSingle(cleanTarget, handle, store);
    return switch (outcome.storeOutcome()) {
      case REMOVED -> {
        auditAdminSsoSessionRevoked(actor, cleanTarget, outcome.localSessionsTerminated());
        yield new MfaActionResult(
            true, "Revoked 1 active SSO session for user " + cleanTarget + ".");
      }
      case AMBIGUOUS ->
          throw new IllegalStateException(
              "Session handle matches multiple sessions; refresh the session list and retry.");
      case NOT_FOUND ->
          throw new IllegalArgumentException("SSO session not found for user " + cleanTarget);
    };
  }

  private static void auditAdminSsoSessionRevoked(
      String actor, String target, int localSessionsTerminated) {
    try {
      // Counts only: never the handle, provider, subject, or session-key material (#9951).
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.SESSIONS_REVOKED,
          actor,
          target,
          "singleSession=true registrationsRemoved=1 localSessionsTerminated="
              + localSessionsTerminated);
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for SSO session revoked: {}", ex.getMessage());
    }
  }

  private PSUser requireTargetUser(String userName) {
    if (StringUtils.isBlank(userName)) {
      throw new IllegalArgumentException("userName is required");
    }
    String cleanTarget = userName.trim();
    PSUser targetUser;
    try {
      targetUser = userService.find(cleanTarget);
    } catch (PSDataServiceException ex) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget, ex);
    }
    if (targetUser == null || StringUtils.isBlank(targetUser.getName())) {
      throw new IllegalArgumentException("Target user not found: " + cleanTarget);
    }
    return targetUser;
  }

  private String requireNotSelfTarget(String cleanTarget) {
    return requireNotSelfTarget(cleanTarget, "revoke factors");
  }

  private String requireNotSelfTarget(String cleanTarget, String action) {
    String actor = StringUtils.defaultIfBlank(currentUserSupplier.get(), "Admin");
    if (actor.equalsIgnoreCase(cleanTarget)) {
      throw new IllegalArgumentException(
          "Administrators cannot "
              + action
              + " on their own account here; use My profile or ask another Administrator.");
    }
    return actor;
  }

  private void requireAdminStepUp(String actor) {
    if (mfaService == null) {
      throw new IllegalStateException("MFA service is unavailable");
    }
    mfaService.requireStepUpIfEnrolled(actor, sessionSupplier.get());
  }

  /**
   * Strict step-up for admin SSO force-unlink (#9401): the acting administrator must have an
   * enrolled MFA factor and a recent MFA verification in the same session.
   */
  private void requireAdminVerifiedStepUp(String actor) {
    if (mfaService == null) {
      throw new IllegalStateException("MFA service is unavailable");
    }
    mfaService.requireStepUp(actor, sessionSupplier.get());
  }

  private void refreshEnrollmentState(String cleanTarget) {
    Optional<PSAccountSecurity> secOpt = authSecurityDao.findAccountSecurity(cleanTarget);
    if (secOpt.isEmpty()) {
      return;
    }
    boolean hasActiveFactor =
        !authSecurityDao.findActivePasskeysByUser(cleanTarget).isEmpty()
            || !authSecurityDao.findActiveTotpByUser(cleanTarget).isEmpty();
    PSAccountSecurity sec = secOpt.get();
    sec.setMfaEnrollmentState(
        hasActiveFactor ? PSAccountSecurity.MFA_STATE_ENROLLED : PSAccountSecurity.MFA_STATE_NONE);
    sec.setUpdatedAt(new Date());
    authSecurityDao.saveAccountSecurity(sec);
  }

  private static void auditAdminFactorAction(
      String actor, String target, String activity, String factor, String passkeyId) {
    try {
      AuditContext.Builder builder =
          AuditContext.builder()
              .actor(actor)
              .target(target)
              .attribute("activity", activity)
              .attribute("factor", factor);
      if (passkeyId != null) {
        // passkeyId is the public credential identifier already shown in profiles; never key material.
        builder.attribute("passkeyId", passkeyId);
      }
      PSSystemAuditLogger.log(
          UserManagementErrorCodes.UPDATE, builder.build(), AuditOutcome.SUCCESS, actor, target, activity);
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for {}: {}", activity, ex.getMessage());
    }
  }

  private static void auditAdminTrustedDeviceAction(
      String actor, String target, String activity, String deviceId) {
    try {
      // deviceId is the public identifier shown in the admin inspector; never token material.
      AuditContext ctx =
          AuditContext.builder()
              .actor(actor)
              .target(target)
              .attribute("activity", activity)
              .attribute("factor", "TRUSTED_DEVICE")
              .attribute("deviceId", deviceId)
              .build();
      PSSystemAuditLogger.log(
          UserManagementErrorCodes.UPDATE, ctx, AuditOutcome.SUCCESS, actor, target, activity);
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for {}: {}", activity, ex.getMessage());
    }
  }

  private static TrustedDeviceSummary toTrustedDeviceSummaryDto(PSTrustedDeviceSummary src) {
    if (src == null) {
      return null;
    }
    return new TrustedDeviceSummary(
        src.deviceId(),
        src.label(),
        src.createdAt() == null ? null : src.createdAt().toString(),
        src.expiresAt() == null ? null : src.expiresAt().toString(),
        src.lastUsedAt() == null ? null : src.lastUsedAt().toString());
  }

  private static PasskeySummary toPasskeySummaryDto(PSMfaPasskey src) {
    return new PasskeySummary(
        src.getPasskeyId(),
        src.getLabel(),
        src.getAaguid(),
        splitTransports(src.getTransports()),
        src.isBackupEligible(),
        src.isBackupState(),
        toIsoString(src.getCreatedAt()),
        toIsoString(src.getLastUsedAt()));
  }

  private static AdminTotpFactorSummary toTotpFactorSummaryDto(PSMfaTotp src) {
    // Metadata only: secretEnc is deliberately never read here (#9240).
    return new AdminTotpFactorSummary(
        src.getTotpId(),
        src.getLabel(),
        src.getAlgorithm(),
        src.getDigits(),
        src.getPeriodSeconds(),
        src.getStatus(),
        toIsoString(src.getCreatedAt()),
        toIsoString(src.getVerifiedAt()),
        toIsoString(src.getLastUsedAt()));
  }

  private static List<String> splitTransports(String csv) {
    if (StringUtils.isBlank(csv)) {
      return List.of();
    }
    return Arrays.stream(csv.split(","))
        .map(String::trim)
        .filter(StringUtils::isNotBlank)
        .collect(Collectors.toList());
  }

  private static String toIsoString(Date date) {
    return date != null ? date.toInstant().toString() : null;
  }

  private void requireAdmin() {
    List<String> roles = userRolesSupplier.get();
    if (roles == null || !roles.contains("Admin")) {
      throw new SecurityException("Admin role required to access auth readiness tools");
    }
  }

  private AccountEvaluation evaluateAccounts() {
    AuthAccountReadinessSummary summary = new AuthAccountReadinessSummary();
    List<AuthAccountReadinessItem> issueItems = new ArrayList<>();

    List<String> sortedNames = new ArrayList<>(loadUserNames());
    sortedNames.sort(Comparator.naturalOrder());

    AccountMaps maps =
        new AccountMaps(
            safeLoadSecurityMap(new HashSet<>(sortedNames)),
            safeLoadCountMap(authSecurityDao::countActiveTotpByUsers),
            safeLoadCountMap(authSecurityDao::countActivePasskeysByUsers),
            safeLoadCountMap(authSecurityDao::countUnusedRecoveryCodesByUsers));
    UserCatalog catalog = loadUserCatalog(sortedNames);
    summary.setTotalAccounts(catalog.users().size() + catalog.failedNames().size());

    for (String name : sortedNames) {
      if (StringUtils.isBlank(name)) {
        continue;
      }
      if (catalog.failedNames().contains(name)) {
        issueItems.add(buildLookupFailureItem(name));
        continue;
      }
      PSUser user = catalog.users().get(name);
      if (user != null) {
        evaluateSingleUser(name, user, maps, catalog.emailFrequencies(), summary, issueItems);
      }
    }

    return new AccountEvaluation(summary, issueItems);
  }

  private UserCatalog loadUserCatalog(List<String> sortedNames) {
    Map<String, PSUser> loadedUsers = new LinkedHashMap<>();
    Set<String> failedNames = new HashSet<>();
    Map<String, Integer> emailFrequencies = new HashMap<>();

    for (String name : sortedNames) {
      if (StringUtils.isBlank(name)) {
        continue;
      }
      PSUser user = findUserSafely(name);
      if (user == null) {
        failedNames.add(name);
        continue;
      }
      loadedUsers.put(name, user);
      recordEmailFrequency(user.getEmail(), emailFrequencies);
    }
    return new UserCatalog(loadedUsers, failedNames, emailFrequencies);
  }

  private PSUser findUserSafely(String name) {
    try {
      return userService.find(name);
    } catch (PSDataServiceException | RuntimeException ex) {
      log.warn("Readiness user lookup failed for {}: {}", name, ex.getMessage());
      return null;
    }
  }

  private static void recordEmailFrequency(String rawEmail, Map<String, Integer> emailFrequencies) {
    String email = StringUtils.trimToEmpty(rawEmail);
    if (PSAuthMailService.isValidSingleEmail(email)) {
      emailFrequencies.merge(email.toLowerCase(Locale.ROOT), 1, Integer::sum);
    }
  }

  private void evaluateSingleUser(
      String name,
      PSUser user,
      AccountMaps maps,
      Map<String, Integer> emailFrequencies,
      AuthAccountReadinessSummary summary,
      List<AuthAccountReadinessItem> issueItems) {
    if (user.getProviderType() == PSUserProviderType.DIRECTORY) {
      summary.setDirectoryAccounts(summary.getDirectoryAccounts() + 1);
    } else {
      summary.setInternalAccounts(summary.getInternalAccounts() + 1);
    }

    // #9748: factor/security rows may be stored under IdP-supplied casing while CMS account
    // names are canonical, so every readiness map is keyed and looked up by the folded name.
    String userKey = normalizeUserNameKey(name);
    PSAccountSecurity sec = maps.securityByUser().get(userKey);
    List<String> issues = new ArrayList<>();
    String email = StringUtils.trimToEmpty(user.getEmail());
    boolean emailVerified = evaluateEmailIssues(email, sec, emailFrequencies, summary, issues);

    int totp = maps.totpCounts().getOrDefault(userKey, 0);
    int passkey = maps.passkeyCounts().getOrDefault(userKey, 0);
    int recovery = maps.recoveryCounts().getOrDefault(userKey, 0);
    recordMfaIssues(sec, totp, passkey, summary, issues);

    if (issues.isEmpty()) {
      summary.setReadyCount(summary.getReadyCount() + 1);
    } else {
      issueItems.add(buildIssueItem(name, user, sec, email, emailVerified, totp, passkey, recovery, issues));
    }
  }

  private static boolean evaluateEmailIssues(
      String email,
      PSAccountSecurity sec,
      Map<String, Integer> emailFrequencies,
      AuthAccountReadinessSummary summary,
      List<String> issues) {
    if (email.isEmpty()) {
      summary.setMissingEmailCount(summary.getMissingEmailCount() + 1);
      issues.add(ISSUE_MISSING_EMAIL);
      return false;
    }
    if (!PSAuthMailService.isValidSingleEmail(email)) {
      summary.setMalformedEmailCount(summary.getMalformedEmailCount() + 1);
      issues.add(ISSUE_MALFORMED_EMAIL);
      return false;
    }
    String norm = email.toLowerCase(Locale.ROOT);
    if (emailFrequencies.getOrDefault(norm, 0) > 1) {
      summary.setDuplicateEmailCount(summary.getDuplicateEmailCount() + 1);
      issues.add(ISSUE_DUPLICATE_EMAIL);
    }
    boolean verified =
        sec != null
            && sec.isEmailVerified()
            && norm.equalsIgnoreCase(StringUtils.trimToEmpty(sec.getEmailNormalized()));
    if (!verified) {
      summary.setUnverifiedEmailCount(summary.getUnverifiedEmailCount() + 1);
      issues.add(ISSUE_UNVERIFIED_EMAIL);
    }
    return verified;
  }

  private static void recordMfaIssues(
      PSAccountSecurity sec,
      int totp,
      int passkey,
      AuthAccountReadinessSummary summary,
      List<String> issues) {
    if (totp > 0) {
      summary.setTotpEnrolledCount(summary.getTotpEnrolledCount() + 1);
    }
    if (passkey > 0) {
      summary.setPasskeyEnrolledCount(summary.getPasskeyEnrolledCount() + 1);
    }
    boolean hasMfa = (totp + passkey) > 0;
    if (hasMfa) {
      summary.setMfaEnrolledCount(summary.getMfaEnrolledCount() + 1);
      return;
    }
    boolean serviceAccount =
        sec != null
            && PSAccountSecurity.POLICY_NON_INTERACTIVE_SERVICE.equals(sec.getAccountPolicy());
    if (!serviceAccount) {
      issues.add(ISSUE_NO_MFA_ENROLLED);
    }
  }

  private static AuthAccountReadinessItem buildLookupFailureItem(String name) {
    AuthAccountReadinessItem item = new AuthAccountReadinessItem();
    item.setUserName(name);
    item.setProviderType("UNKNOWN");
    item.setIssues(List.of(ISSUE_ACCOUNT_LOOKUP_FAILED));
    return item;
  }

  private static AuthAccountReadinessItem buildIssueItem(
      String name,
      PSUser user,
      PSAccountSecurity sec,
      String email,
      boolean emailVerified,
      int totp,
      int passkey,
      int recovery,
      List<String> issues) {
    AuthAccountReadinessItem item = new AuthAccountReadinessItem();
    item.setUserName(name);
    item.setProviderType(
        user.getProviderType() != null ? user.getProviderType().name() : "INTERNAL");
    item.setEmail(email);
    item.setEmailVerified(emailVerified);
    item.setMfaEnrollmentState(
        sec != null ? sec.getMfaEnrollmentState() : PSAccountSecurity.MFA_STATE_NONE);
    item.setTotpCount(totp);
    item.setPasskeyCount(passkey);
    item.setRecoveryCodeCount(recovery);
    item.setIssues(issues);
    return item;
  }

  private record AccountMaps(
      Map<String, PSAccountSecurity> securityByUser,
      Map<String, Integer> totpCounts,
      Map<String, Integer> passkeyCounts,
      Map<String, Integer> recoveryCounts) {}

  private record UserCatalog(
      Map<String, PSUser> users,
      Set<String> failedNames,
      Map<String, Integer> emailFrequencies) {}

  private List<String> loadUserNames() {
    try {
      PSUserList list = userService.getUsers();
      return list != null && list.getUsers() != null ? list.getUsers() : List.of();
    } catch (PSDataServiceException ex) {
      log.warn("Failed to enumerate CMS users for readiness report: {}", ex.getMessage());
      return List.of();
    }
  }

  /**
   * Case-normalized readiness map key (#9748): {@link Locale#ROOT} folding keeps matching
   * locale-safe (no Turkish dotted-I surprises) on both the stored-row and lookup sides.
   */
  private static String normalizeUserNameKey(String userName) {
    return userName != null ? userName.trim().toLowerCase(Locale.ROOT) : null;
  }

  private Map<String, PSAccountSecurity> safeLoadSecurityMap(Set<String> canonicalNames) {
    try {
      List<PSAccountSecurity> rows = authSecurityDao.findAllAccountSecurity();
      if (rows == null || rows.isEmpty()) {
        return Map.of();
      }
      Set<String> canonical = canonicalNames != null ? canonicalNames : Set.of();
      Map<String, PSAccountSecurity> map = new LinkedHashMap<>();
      for (PSAccountSecurity row : rows) {
        if (row == null || StringUtils.isBlank(row.getUserName())) {
          continue;
        }
        String key = normalizeUserNameKey(row.getUserName());
        map.merge(
            key, row, (existing, candidate) -> choosePreferredSecurityRow(existing, candidate, canonical));
      }
      return map;
    } catch (RuntimeException ex) {
      log.debug("PSX_ACCOUNT_SECURITY query failed during readiness check: {}", ex.getMessage());
      return Map.of();
    }
  }

  /**
   * Deterministic collision pick when legacy case-variant rows fold to one key (#9748),
   * mirroring the DAO's #9728 account lookup: an exact canonical-casing row wins; otherwise
   * the lexicographically first stored user name (the DAO's {@code ORDER BY a.userName}
   * tie-break) keeps repeated readiness evaluations stable.
   */
  private static PSAccountSecurity choosePreferredSecurityRow(
      PSAccountSecurity existing, PSAccountSecurity candidate, Set<String> canonicalNames) {
    boolean existingExact = canonicalNames.contains(existing.getUserName());
    boolean candidateExact = canonicalNames.contains(candidate.getUserName());
    if (candidateExact && !existingExact) {
      return candidate;
    }
    if (existingExact && !candidateExact) {
      return existing;
    }
    return candidate.getUserName().compareTo(existing.getUserName()) < 0 ? candidate : existing;
  }

  private Map<String, Integer> safeLoadCountMap(Supplier<Map<String, Integer>> supplier) {
    try {
      Map<String, Integer> res = supplier.get();
      if (res == null || res.isEmpty()) {
        return Map.of();
      }
      // #9748: re-fold keys defensively so case-variant entries merge (summed) even when a
      // DAO implementation returns stored-casing keys instead of the normalized contract.
      Map<String, Integer> normalized = new LinkedHashMap<>();
      for (Map.Entry<String, Integer> entry : res.entrySet()) {
        if (entry.getKey() == null || entry.getValue() == null) {
          continue;
        }
        String key = normalizeUserNameKey(entry.getKey());
        if (!key.isEmpty()) {
          normalized.merge(key, entry.getValue(), Integer::sum);
        }
      }
      return normalized;
    } catch (RuntimeException ex) {
      log.debug("MFA count query failed during readiness check: {}", ex.getMessage());
      return Map.of();
    }
  }

  private List<PSAuthInfraCheck> evaluateSsoChecksSafely() {
    try {
      List<PSSsoProviderReadinessInput> inputs = new ArrayList<>();
      List<SsoIdpConfig> configs = ssoProvidersSupplier.get();
      if (configs != null) {
        for (SsoIdpConfig config : configs) {
          if (config != null) {
            inputs.add(toSsoReadinessInput(config));
          }
        }
      }
      List<PSAuthInfraCheck> evaluated =
          readinessService.evaluateSsoHealth(inputs, Instant.now());
      return evaluated != null ? evaluated : List.of();
    } catch (RuntimeException ex) {
      log.warn("SSO health evaluation failed during readiness check: {}", ex.getMessage());
      return List.of();
    }
  }

  /**
   * Projects one wire provider onto the secret-free system snapshot (#9276, #9484). For SAML
   * providers the trusted certificate set is {@link SsoIdpConfig#effectiveIdpCertificates()}
   * (primary plus rollover additions, deduplicated) with each certificate parsed for its {@code
   * notAfter}; unparseable certificates map to a {@code null} expiry. The configured SP
   * signing/encryption certificates (primary plus staged secondary, each distinguished by role)
   * are parsed the same way, and the persisted metadata URL, scheduled refresh interval,
   * last-refresh timestamp, and sanitized last-refresh error are carried verbatim. For OIDC
   * providers (#9659) the SP signing certificates (primary plus staged secondary) are parsed the
   * same way so the OIDC SP certificate expiry check can report them. Only public certificate
   * material is parsed — private keys and secrets are never read here.
   */
  static PSSsoProviderReadinessInput toSsoReadinessInput(SsoIdpConfig config) {
    List<Instant> certificateNotAfter = new ArrayList<>();
    List<PSSsoProviderReadinessInput.SpCertificate> spCertificates = new ArrayList<>();
    String metadataUrl = null;
    int metadataRefreshIntervalHours = 0;
    String metadataLastRefreshedAt = null;
    String metadataLastRefreshError = null;
    if (config.getType() == SsoProviderType.SAML) {
      for (String certificate : config.effectiveIdpCertificates()) {
        certificateNotAfter.add(certNotAfterOrNull(certificate));
      }
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.PRIMARY_SIGNING,
          config.getSigningCertificate());
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.SECONDARY_SIGNING,
          config.getSecondarySigningCertificate());
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.PRIMARY_ENCRYPTION,
          config.getEncryptionCertificate());
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.SECONDARY_ENCRYPTION,
          config.getSecondaryEncryptionCertificate());
      metadataUrl = config.getMetadataUrl();
      Integer interval = config.getMetadataRefreshIntervalHours();
      metadataRefreshIntervalHours = interval != null && interval > 0 ? interval : 0;
      metadataLastRefreshedAt = config.getMetadataLastRefreshedAt();
      metadataLastRefreshError = config.getMetadataLastRefreshError();
    } else if (config.getType() == SsoProviderType.OIDC) {
      // OIDC SP signing certificates (#9659): primary plus staged secondary for private_key_jwt
      // rollover, distinguished by role; no encryption keypairs or metadata state exist for OIDC.
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.PRIMARY_SIGNING,
          config.getSigningCertificate());
      addSpCertificate(
          spCertificates,
          PSSsoProviderReadinessInput.SpCertificateKind.SECONDARY_SIGNING,
          config.getSecondarySigningCertificate());
    }
    return new PSSsoProviderReadinessInput(
        config.getId(),
        config.getDisplayName(),
        config.getType() != null ? config.getType().name() : null,
        Boolean.TRUE.equals(config.getEnabled()),
        certificateNotAfter,
        config.getIssuer(),
        config.getAuthorizationEndpoint(),
        config.getTokenEndpoint(),
        config.getJwksUri(),
        spCertificates,
        metadataUrl,
        metadataRefreshIntervalHours,
        metadataLastRefreshedAt,
        metadataLastRefreshError);
  }

  private static void addSpCertificate(
      List<PSSsoProviderReadinessInput.SpCertificate> target,
      PSSsoProviderReadinessInput.SpCertificateKind kind,
      String certificate) {
    if (StringUtils.isBlank(certificate)) {
      return;
    }
    target.add(
        new PSSsoProviderReadinessInput.SpCertificate(kind, certNotAfterOrNull(certificate)));
  }

  private static Instant certNotAfterOrNull(String certificate) {
    try {
      return SamlSpSigner.parseX509Certificate(certificate).getNotAfter().toInstant();
    } catch (RuntimeException ex) {
      return null;
    }
  }

  private List<PSAuthInfraCheck> evaluateSsoAccountLinkChecksSafely() {
    try {
      PSSsoAccountLinkReadinessInput snapshot = toSsoAccountLinkReadinessInput(ssoAccountLinkService);
      List<PSAuthInfraCheck> evaluated =
          readinessService.evaluateSsoAccountLinkHealth(snapshot, Instant.now());
      return evaluated != null ? evaluated : List.of();
    } catch (RuntimeException ex) {
      log.warn("SSO account-link health evaluation failed during readiness check: {}", ex.getMessage());
      return List.of();
    }
  }

  /**
   * Projects the account-link store onto the secret-free system snapshot (#9706). Only the
   * storage mode (database vs legacy JSON), the legacy-import marker flag, and the link count
   * are read; provider ids, subjects, and user names never cross into the snapshot. A missing
   * service yields {@code null}, which the evaluator reports as unavailable (WARN).
   */
  static PSSsoAccountLinkReadinessInput toSsoAccountLinkReadinessInput(
      SsoAccountLinkService service) {
    if (service == null) {
      return null;
    }
    return new PSSsoAccountLinkReadinessInput(
        service.isDatabaseBacked(), service.isLegacyImportRecorded(), service.linkCount());
  }

  private List<PSAuthInfraCheck> evaluateSsoIdpConfigStorageChecksSafely() {
    try {
      PSSsoIdpConfigReadinessInput snapshot = ssoIdpConfigStorageSupplier.get();
      List<PSAuthInfraCheck> evaluated =
          readinessService.evaluateSsoIdpConfigStorageHealth(snapshot, Instant.now());
      return evaluated != null ? evaluated : List.of();
    } catch (RuntimeException ex) {
      log.warn(
          "SSO IdP configuration storage health evaluation failed during readiness check: {}",
          ex.getMessage());
      return List.of();
    }
  }

  /**
   * Projects the IdP adaptor's storage mode onto the secret-free system snapshot (#9798). Only
   * the storage mode (database vs legacy JSON), the legacy-import marker flag, and the provider
   * count are read; provider ids, endpoints, certificates, and secrets never cross into the
   * snapshot. A missing adaptor yields {@code null}, which the evaluator reports as unavailable
   * (WARN).
   */
  static PSSsoIdpConfigReadinessInput toSsoIdpConfigReadinessInput(
      SsoIdpConfigAdaptor adaptor) {
    if (adaptor == null) {
      return null;
    }
    return new PSSsoIdpConfigReadinessInput(
        adaptor.isDatabaseBacked(),
        adaptor.isLegacyImportRecorded(),
        adaptor.isLegacyMigrationRequired(),
        adaptor.providerCountForReadiness());
  }

  private List<PSAuthInfraCheck> evaluateScimStorageChecksSafely() {
    try {
      ScimConfigStore store = scimStoreSupplier.get();
      PSScimStorageReadinessInput snapshot = toScimStorageReadinessInput(store);
      List<PSAuthInfraCheck> evaluated =
          readinessService.evaluateScimStorageHealth(snapshot, Instant.now());
      return evaluated != null ? evaluated : List.of();
    } catch (RuntimeException ex) {
      log.warn(
          "SCIM storage health evaluation failed during readiness check: {}", ex.getMessage());
      return List.of();
    }
  }

  /**
   * Projects the SCIM store's storage mode onto the secret-free system snapshot (#9798). Only the
   * storage mode (database vs legacy JSON), the legacy-import marker flag, and the configured
   * bearer-token count are read; token values, hashes, names, scopes, deactivated users, and
   * resource metadata never cross into the snapshot. A missing store yields {@code null}, which
   * the evaluator reports as unavailable (WARN).
   */
  static PSScimStorageReadinessInput toScimStorageReadinessInput(ScimConfigStore store) {
    if (store == null) {
      return null;
    }
    return new PSScimStorageReadinessInput(
        store.isDatabaseBacked(), store.isLegacyImportRecorded(), store.tokenCountForReadiness());
  }

  private List<PSAuthInfraCheck> evaluateScimChecksSafely() {
    try {
      PSScimProvisioningReadinessInput snapshot =
          toScimReadinessInput(scimConfigSupplier.get());
      List<PSAuthInfraCheck> evaluated =
          readinessService.evaluateScimHealth(snapshot, Instant.now());
      return evaluated != null ? evaluated : List.of();
    } catch (RuntimeException ex) {
      log.warn("SCIM health evaluation failed during readiness check: {}", ex.getMessage());
      return List.of();
    }
  }

  /**
   * Projects the stored SCIM provisioning configuration onto the secret-free system snapshot
   * (#9433). Only the enabled and token-configured flags plus each token's expiry instant (and
   * whether it is a migrated legacy previous-overlap grace token) are read; token values, hashes,
   * scopes, names, and ids are never read into the snapshot.
   */
  static PSScimProvisioningReadinessInput toScimReadinessInput(ScimConfigStore.Config config) {
    if (config == null) {
      return PSScimProvisioningReadinessInput.disabled();
    }
    List<PSScimProvisioningReadinessInput.TokenExpiry> tokens = new ArrayList<>();
    for (ScimConfigStore.Token token : config.tokens()) {
      if (token == null) {
        continue;
      }
      boolean overlapGrace = ScimConfigStore.LEGACY_PREVIOUS_TOKEN_ID.equals(token.id());
      tokens.add(toTokenExpiry(token.expiresAt(), overlapGrace));
    }
    return new PSScimProvisioningReadinessInput(
        config.enabled(), !config.tokens().isEmpty(), tokens);
  }

  private static PSScimProvisioningReadinessInput.TokenExpiry toTokenExpiry(
      String expiresAt, boolean overlapGrace) {
    if (StringUtils.isBlank(expiresAt)) {
      return new PSScimProvisioningReadinessInput.TokenExpiry(null, overlapGrace, false);
    }
    try {
      return new PSScimProvisioningReadinessInput.TokenExpiry(
          Instant.parse(expiresAt.trim()), overlapGrace, false);
    } catch (DateTimeParseException ex) {
      return new PSScimProvisioningReadinessInput.TokenExpiry(null, overlapGrace, true);
    }
  }

  private static void auditMailTest(String actor, String recipient, AuditOutcome outcome) {
    try {
      String activity = "auth_mail_test_" + outcome.name().toLowerCase(Locale.ROOT);
      AuditContext ctx =
          AuditContext.builder()
              .actor(actor)
              .target(recipient)
              .attribute("activity", activity)
              .build();
      PSSystemAuditLogger.log(
          UserManagementErrorCodes.UPDATE, ctx, outcome, actor, recipient, activity);
    } catch (RuntimeException ex) {
      log.debug("Audit emission skipped for auth mail test: {}", ex.getMessage());
    }
  }

  private record AccountEvaluation(
      AuthAccountReadinessSummary summary, List<AuthAccountReadinessItem> issues) {}
}
