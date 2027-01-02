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

import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.rest.auth.IAuthMfaAdaptor;
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.rest.auth.MfaStepUpRequest;
import com.percussion.rest.auth.MfaStepUpResponse;
import com.percussion.rest.auth.MySsoSessionListResponse;
import com.percussion.rest.auth.MySsoSessionSummary;
import com.percussion.rest.auth.PasskeyListResponse;
import com.percussion.rest.auth.PasskeyOptionsRequest;
import com.percussion.rest.auth.PasskeyOptionsResponse;
import com.percussion.rest.auth.PasskeyRegisterFinishRequest;
import com.percussion.rest.auth.PasskeyRegisterFinishResponse;
import com.percussion.rest.auth.PasskeyRenameRequest;
import com.percussion.rest.auth.PasskeyStepUpVerifyRequest;
import com.percussion.rest.auth.PasskeySummary;
import com.percussion.rest.auth.ProfileMfaStatus;
import com.percussion.rest.auth.RecoveryCodesRegenerateResponse;
import com.percussion.rest.auth.TotpEnrollConfirmRequest;
import com.percussion.rest.auth.TotpEnrollConfirmResponse;
import com.percussion.rest.auth.TotpEnrollStartRequest;
import com.percussion.rest.auth.TotpEnrollStartResponse;
import com.percussion.rest.auth.TrustedDeviceListResponse;
import com.percussion.rest.auth.TrustedDeviceSummary;
import com.percussion.server.PSRequest;
import com.percussion.server.PSServer;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSPasskeyOptions;
import com.percussion.services.auth.mfa.PSPasskeyRegisterOutcome;
import com.percussion.services.auth.mfa.PSPasskeySummary;
import com.percussion.services.auth.mfa.PSProfileMfaStatus;
import com.percussion.services.auth.mfa.PSTotpConfirmOutcome;
import com.percussion.services.auth.mfa.PSTotpEnrollmentStart;
import com.percussion.services.auth.mfa.PSTrustedDeviceSummary;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge adaptor for self-service MFA status, step-up verification, TOTP
 * enrollment/removal, and recovery code regeneration.
 *
 * <p>Always operates strictly on the current signed-in session user (no target username accepted).
 */
@PSSiteManageBean
@Lazy
public class AuthMfaAdaptor implements IAuthMfaAdaptor {

  private static final Logger log = LogManager.getLogger(AuthMfaAdaptor.class);

  private final IPSUserService userService;
  private final IPSMfaService mfaService;
  private final Supplier<HttpSession> sessionSupplier;
  private final Supplier<String> clientIpSupplier;
  private final Supplier<String> originSupplier;

  /**
   * Shared SSO state store for self-service active sessions and sign-out everywhere (#9909).
   * Injected optionally; when no setter injection happened (isolated unit tests, contexts
   * without the system bean), {@link #resolveSsoStateStore()} lazily falls back to the {@code
   * sys_ssoStateStore} service-locator bean — the same lazy resolution the Admin inspector
   * (#9657) uses. Listing degrades to an empty list when no store is resolvable; revocation
   * fails with a clear "unavailable" conflict.
   */
  private IPSSsoStateStore ssoStateStore;

  /** Optional Spring setter injection for the shared SSO state store (#9909). */
  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /** Package-visible seam for isolated unit tests. */
  void setSsoStateStoreForTest(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /** Authentication security DAO for sign-out everywhere (#9909); lazily resolved like above. */
  private IPSAuthSecurityDao authSecurityDao;

  /** Optional Spring setter injection for the auth security DAO (#9909). */
  @Autowired(required = false)
  public void setAuthSecurityDao(IPSAuthSecurityDao authSecurityDao) {
    this.authSecurityDao = authSecurityDao;
  }

  /** Package-visible seam for isolated unit tests. */
  void setAuthSecurityDaoForTest(IPSAuthSecurityDao authSecurityDao) {
    this.authSecurityDao = authSecurityDao;
  }

  @Autowired
  public AuthMfaAdaptor(IPSUserService userService, IPSMfaService mfaService) {
    this(
        userService,
        mfaService,
        AuthMfaAdaptor::resolveCurrentSession,
        AuthMfaAdaptor::resolveCurrentClientIp,
        AuthMfaAdaptor::resolveCurrentOrigin);
  }

  /** Package-visible constructor for isolated M3 unit tests. */
  AuthMfaAdaptor(
      IPSUserService userService,
      IPSMfaService mfaService,
      Supplier<HttpSession> sessionSupplier,
      Supplier<String> clientIpSupplier) {
    this(userService, mfaService, sessionSupplier, clientIpSupplier, AuthMfaAdaptor::resolveCurrentOrigin);
  }

  /** Package-visible constructor for isolated M4 unit tests. */
  AuthMfaAdaptor(
      IPSUserService userService,
      IPSMfaService mfaService,
      Supplier<HttpSession> sessionSupplier,
      Supplier<String> clientIpSupplier,
      Supplier<String> originSupplier) {
    this.userService = Objects.requireNonNull(userService, "userService");
    this.mfaService = Objects.requireNonNull(mfaService, "mfaService");
    this.sessionSupplier = Objects.requireNonNull(sessionSupplier, "sessionSupplier");
    this.clientIpSupplier = Objects.requireNonNull(clientIpSupplier, "clientIpSupplier");
    this.originSupplier = Objects.requireNonNull(originSupplier, "originSupplier");
  }

  @Override
  public ProfileMfaStatus getMyMfaStatus() {
    PSCurrentUser current = loadCurrentUser();
    PSProfileMfaStatus status =
        mfaService.getProfileMfaStatus(
            current.getName(), current.getRoles(), sessionSupplier.get());

    ProfileMfaStatus dto = new ProfileMfaStatus();
    dto.setUserName(status.userName());
    dto.setMfaMode(status.mfaMode());
    dto.setMfaRequired(status.mfaRequired());
    dto.setTotpEnabled(status.totpEnabled());
    dto.setPasskeyCount(status.passkeyCount());
    dto.setRecoveryCodesRemaining(status.recoveryCodesRemaining());
    dto.setCanDisableTotp(status.canDisableTotp());
    dto.setStepUpActive(status.stepUpActive());
    dto.setStepUpExpiresAt(status.stepUpExpiresAt());
    return dto;
  }

  @Override
  public MfaStepUpResponse verifyStepUp(MfaStepUpRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Step-up verification request is required");
    }
    PSCurrentUser current = loadCurrentUser();
    long expiresAt =
        mfaService.verifyStepUp(
            current.getName(),
            request.getCode(),
            request.isRecoveryCode(),
            clientIpSupplier.get(),
            requireSession());
    return new MfaStepUpResponse(true, expiresAt, "Multi-factor verification confirmed.");
  }

  @Override
  public TotpEnrollStartResponse startTotpEnrollment(TotpEnrollStartRequest request) {
    PSCurrentUser current = loadCurrentUser();
    String label = request != null ? request.getLabel() : null;
    PSTotpEnrollmentStart start =
        mfaService.startProfileTotpEnrollment(current.getName(), label, sessionSupplier.get());
    return new TotpEnrollStartResponse(
        start.totpId(),
        start.otpauthUri(),
        start.manualSecret(),
        start.issuer(),
        start.accountName(),
        start.digits(),
        start.periodSeconds());
  }

  @Override
  public TotpEnrollConfirmResponse confirmTotpEnrollment(TotpEnrollConfirmRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("TOTP confirmation request is required");
    }
    PSCurrentUser current = loadCurrentUser();
    PSTotpConfirmOutcome outcome =
        mfaService.confirmProfileTotpEnrollment(
            current.getName(), request.getTotpId(), request.getCode(), sessionSupplier.get());
    if (!outcome.enrolled()) {
      throw new IllegalArgumentException(outcome.message());
    }
    return new TotpEnrollConfirmResponse(true, outcome.recoveryCodes(), outcome.message());
  }

  @Override
  public MfaActionResult disableTotp() {
    PSCurrentUser current = loadCurrentUser();
    mfaService.disableProfileTotp(current.getName(), current.getRoles(), sessionSupplier.get());
    return new MfaActionResult(true, "Authenticator app removed.");
  }

  @Override
  public RecoveryCodesRegenerateResponse regenerateRecoveryCodes() {
    PSCurrentUser current = loadCurrentUser();
    List<String> codes =
        mfaService.regenerateRecoveryCodes(current.getName(), sessionSupplier.get());
    return new RecoveryCodesRegenerateResponse(
        codes, "Generated " + codes.size() + " new single-use recovery codes.");
  }

  @Override
  public PasskeyListResponse listPasskeys() {
    PSCurrentUser current = loadCurrentUser();
    List<PasskeySummary> items =
        mfaService.listProfilePasskeys(current.getName()).stream()
            .map(AuthMfaAdaptor::toPasskeySummaryDto)
            .toList();
    boolean canDeleteLast =
        mfaService.canDeleteLastPasskey(current.getName(), current.getRoles());
    return new PasskeyListResponse(items, canDeleteLast);
  }

  @Override
  public PasskeyOptionsResponse startPasskeyRegistration(PasskeyOptionsRequest request) {
    PSCurrentUser current = loadCurrentUser();
    String label = request != null ? request.getLabel() : null;
    PSPasskeyOptions opts =
        mfaService.startProfilePasskeyRegistration(
            current.getName(),
            current.getName(),
            label,
            originSupplier.get(),
            sessionSupplier.get());
    return new PasskeyOptionsResponse(opts.challengeTxId(), opts.optionsJson());
  }

  @Override
  public PasskeyRegisterFinishResponse finishPasskeyRegistration(
      PasskeyRegisterFinishRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Passkey registration payload is required");
    }
    PSCurrentUser current = loadCurrentUser();
    PSPasskeyRegisterOutcome outcome =
        mfaService.finishProfilePasskeyRegistration(
            current.getName(),
            request.getChallengeTxId(),
            request.getLabel(),
            request.getCredentialJson(),
            originSupplier.get(),
            sessionSupplier.get());
    return new PasskeyRegisterFinishResponse(
        outcome.registered(),
        toPasskeySummaryDto(outcome.passkey()),
        outcome.recoveryCodes(),
        outcome.message());
  }

  @Override
  public MfaActionResult renamePasskey(String passkeyId, PasskeyRenameRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Passkey label is required");
    }
    PSCurrentUser current = loadCurrentUser();
    mfaService.renameProfilePasskey(current.getName(), passkeyId, request.getLabel());
    return new MfaActionResult(true, "Passkey renamed.");
  }

  @Override
  public MfaActionResult deletePasskey(String passkeyId) {
    PSCurrentUser current = loadCurrentUser();
    mfaService.deleteProfilePasskey(
        current.getName(), passkeyId, current.getRoles(), sessionSupplier.get());
    return new MfaActionResult(true, "Passkey removed.");
  }

  @Override
  public PasskeyOptionsResponse startPasskeyStepUp() {
    PSCurrentUser current = loadCurrentUser();
    PSPasskeyOptions opts =
        mfaService.startProfilePasskeyStepUp(
            current.getName(), originSupplier.get(), requireSession());
    return new PasskeyOptionsResponse(opts.challengeTxId(), opts.optionsJson());
  }

  @Override
  public MfaStepUpResponse verifyPasskeyStepUp(PasskeyStepUpVerifyRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Passkey step-up payload is required");
    }
    PSCurrentUser current = loadCurrentUser();
    long expiresAt =
        mfaService.verifyProfilePasskeyStepUp(
            current.getName(),
            request.getChallengeTxId(),
            request.getCredentialJson(),
            originSupplier.get(),
            clientIpSupplier.get(),
            requireSession());
    return new MfaStepUpResponse(true, expiresAt, "Multi-factor verification confirmed.");
  }

  @Override
  public TrustedDeviceListResponse listTrustedDevices() {
    PSCurrentUser current = loadCurrentUser();
    List<TrustedDeviceSummary> items =
        mfaService.listProfileTrustedDevices(current.getName()).stream()
            .map(AuthMfaAdaptor::toTrustedDeviceSummaryDto)
            .toList();
    return new TrustedDeviceListResponse(items, mfaService.getRememberDeviceDays());
  }

  @Override
  public MfaActionResult revokeTrustedDevice(String deviceId) {
    if (StringUtils.isBlank(deviceId)) {
      throw new IllegalArgumentException("Trusted device id is required");
    }
    PSCurrentUser current = loadCurrentUser();
    boolean revoked =
        mfaService.revokeProfileTrustedDevice(
            current.getName(), deviceId, sessionSupplier.get());
    if (!revoked) {
      throw new IllegalArgumentException("Trusted device not found for the current user.");
    }
    return new MfaActionResult(true, "Trusted device revoked.");
  }

  @Override
  public MfaActionResult revokeAllTrustedDevices() {
    PSCurrentUser current = loadCurrentUser();
    mfaService.revokeAllProfileTrustedDevices(current.getName(), sessionSupplier.get());
    return new MfaActionResult(true, "All trusted devices revoked.");
  }

  @Override
  public MySsoSessionListResponse listMySsoSessions() {
    PSCurrentUser current = loadCurrentUser();
    String userName = current.getName();
    IPSSsoStateStore store = resolveSsoStateStore();
    List<MySsoSessionSummary> sessions = new ArrayList<>();
    if (store != null) {
      for (IPSSsoStateStore.SessionRegistrationSummary row :
          store.findSessionRegistrationsByUser(userName, System.currentTimeMillis())) {
        sessions.add(
            new MySsoSessionSummary(
                row.protocol() == null ? null : row.protocol().name(),
                row.providerId(),
                row.registrationIdHashPrefix(),
                row.createdAtEpochMs(),
                row.expiresAtEpochMs()));
      }
      sessions.sort(
          Comparator.comparing(
              MySsoSessionSummary::getCreatedAtEpochMs,
              Comparator.nullsFirst(Long::compareTo)));
    }
    return new MySsoSessionListResponse(sessions, hasEnrolledPasskey(userName));
  }

  @Override
  public MfaActionResult revokeAllMySsoSessions() {
    PSCurrentUser current = loadCurrentUser();
    String userName = current.getName();
    // Enrolled users must verify recently; unenrolled users are not blocked (matches the
    // self-service step-up contract: HTTP 428 when the step-up window has lapsed).
    mfaService.requireStepUpIfEnrolled(userName, sessionSupplier.get());
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      throw new IllegalStateException("SSO session store is unavailable");
    }
    IPSAuthSecurityDao securityDao = resolveAuthSecurityDao();
    if (securityDao == null) {
      throw new IllegalStateException("Authentication security store is unavailable");
    }
    // Same shared enforcement sequence as the Admin force sign-out (#9657/#9751) so the
    // lock-order separation and pending-login-tx failure propagation stay identical.
    SsoSessionRevocationSequence.Outcome outcome =
        SsoSessionRevocationSequence.revokeAll(userName, store, securityDao, "sign-out");
    auditSelfServiceSsoSessionsRevoked(userName, outcome);
    if (outcome.registrationsRemoved() == 0) {
      return new MfaActionResult(true, "Signed out everywhere.");
    }
    String what =
        outcome.registrationsRemoved() == 1
            ? "1 active SSO session"
            : outcome.registrationsRemoved() + " active SSO sessions";
    return new MfaActionResult(true, "Signed out " + what + " everywhere.");
  }

  @Override
  public MfaActionResult revokeMySsoSession(String sessionHandle) {
    String handle = SsoSessionRevocationSequence.requireValidSessionHandle(sessionHandle);
    PSCurrentUser current = loadCurrentUser();
    String userName = current.getName();
    // Enrolled users must verify recently; unenrolled users are not blocked (matches the
    // self-service step-up contract: HTTP 428 when the step-up window has lapsed).
    mfaService.requireStepUpIfEnrolled(userName, sessionSupplier.get());
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      throw new IllegalStateException("SSO session store is unavailable");
    }
    // Single-session revocation removes only the selected registration (scoped to the caller) and
    // terminates only the matching local session — sibling sessions stay live, no tombstone is
    // recorded, and SESSION_VERSION is deliberately not bumped.
    SsoSessionRevocationSequence.SessionOutcome outcome =
        SsoSessionRevocationSequence.revokeSingle(userName, handle, store);
    return switch (outcome.storeOutcome()) {
      case REMOVED -> {
        auditSelfServiceSsoSessionRevoked(userName, outcome.localSessionsTerminated());
        yield new MfaActionResult(true, "SSO session revoked.");
      }
      case AMBIGUOUS ->
          throw new IllegalStateException(
              "Session handle matches multiple sessions; refresh the session list and retry.");
      case NOT_FOUND ->
          throw new IllegalArgumentException("SSO session not found for the current user.");
    };
  }

  private static void auditSelfServiceSsoSessionRevoked(
      String userName, int localSessionsTerminated) {
    try {
      // Counts only: never the handle, provider, subject, or session-key material (#9951).
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.SESSIONS_REVOKED,
          userName,
          userName,
          "selfService=true singleSession=true registrationsRemoved=1"
              + " localSessionsTerminated="
              + localSessionsTerminated);
    } catch (RuntimeException ex) {
      log.debug(
          "Audit emission skipped for self-service SSO session revoked: {}", ex.getMessage());
    }
  }

  private boolean hasEnrolledPasskey(String userName) {
    try {
      var passkeys = mfaService.listProfilePasskeys(userName);
      return passkeys != null && !passkeys.isEmpty();
    } catch (RuntimeException ex) {
      log.debug("Passkey availability check skipped: {}", ex.getMessage());
      return false;
    }
  }

  private static void auditSelfServiceSsoSessionsRevoked(
      String userName, SsoSessionRevocationSequence.Outcome outcome) {
    try {
      // Counts only: never provider/subject/session-key material (#9909, mirroring #9657).
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.SESSIONS_REVOKED,
          userName,
          userName,
          "selfService=true registrationsRemoved="
              + outcome.registrationsRemoved()
              + " localSessionsTerminated="
              + outcome.localSessionsTerminated()
              + " pendingLoginTxCancelled="
              + outcome.pendingLoginTxCancelled());
    } catch (RuntimeException ex) {
      log.debug(
          "Audit emission skipped for self-service SSO sessions revoked: {}", ex.getMessage());
    }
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

  private IPSAuthSecurityDao resolveAuthSecurityDao() {
    if (authSecurityDao != null) {
      return authSecurityDao;
    }
    try {
      IPSAuthSecurityDao bean = PSAuthServiceLocator.getAuthSecurityDao();
      if (bean != null) {
        authSecurityDao = bean;
      }
      return bean;
    } catch (RuntimeException ex) {
      log.debug("Auth security DAO bean unavailable: {}", ex.getMessage());
      return null;
    }
  }

  private static TrustedDeviceSummary toTrustedDeviceSummaryDto(PSTrustedDeviceSummary src) {
    if (src == null) {
      return null;
    }
    return new TrustedDeviceSummary(
        src.deviceId(),
        src.label(),
        // ISO-8601 strings: the CXF Jackson provider serializes Instant as "".
        src.createdAt() == null ? null : src.createdAt().toString(),
        src.expiresAt() == null ? null : src.expiresAt().toString(),
        src.lastUsedAt() == null ? null : src.lastUsedAt().toString());
  }

  private static PasskeySummary toPasskeySummaryDto(PSPasskeySummary src) {
    if (src == null) {
      return null;
    }
    return new PasskeySummary(
        src.passkeyId(),
        src.label(),
        src.aaguid(),
        src.transports(),
        src.backupEligible(),
        src.backupState(),
        // ISO-8601 strings: the CXF Jackson provider serializes Instant as "".
        src.createdAt() == null ? null : src.createdAt().toString(),
        src.lastUsedAt() == null ? null : src.lastUsedAt().toString());
  }

  private PSCurrentUser loadCurrentUser() {
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        throw new SecurityException("Authenticated user session required");
      }
      return current;
    } catch (PSDataServiceException ex) {
      throw new SecurityException("Authenticated user session required", ex);
    }
  }

  private HttpSession requireSession() {
    HttpSession session = sessionSupplier.get();
    if (session == null) {
      throw new SecurityException("Authenticated HTTP session required");
    }
    return session;
  }

  static HttpSession resolveCurrentSession() {
    PSRequest psReq = PSSecurityFilter.getCurrentRequest();
    HttpServletRequest req = psReq != null ? psReq.getServletRequest() : null;
    return req != null ? req.getSession(false) : null;
  }

  static String resolveCurrentClientIp() {
    try {
      PSRequest psReq = PSSecurityFilter.getCurrentRequest();
      HttpServletRequest req = psReq != null ? psReq.getServletRequest() : null;
      if (req == null) {
        return "unknown";
      }
      if (PSServer.getServerProps() != null && PSServer.isRequestBehindProxy(req)) {
        String forwarded = StringUtils.trimToNull(req.getHeader("X-Forwarded-For"));
        if (forwarded != null) {
          int comma = forwarded.indexOf(',');
          String first = comma > 0 ? forwarded.substring(0, comma).trim() : forwarded;
          if (!first.isEmpty()) {
            return first;
          }
        }
      }
      return StringUtils.defaultIfBlank(req.getRemoteAddr(), "unknown");
    } catch (RuntimeException ex) {
      return "unknown";
    }
  }

  static String resolveCurrentOrigin() {
    try {
      PSRequest psReq = PSSecurityFilter.getCurrentRequest();
      HttpServletRequest req = psReq != null ? psReq.getServletRequest() : null;
      if (req == null) {
        return "";
      }
      String origin = StringUtils.trimToNull(req.getHeader("Origin"));
      if (origin != null) {
        return origin;
      }
      String scheme = StringUtils.defaultIfBlank(req.getScheme(), "http");
      String host = req.getServerName();
      if (StringUtils.isBlank(host)) {
        return "";
      }
      int port = req.getServerPort();
      boolean defaultPort =
          ("http".equalsIgnoreCase(scheme) && port == 80)
              || ("https".equalsIgnoreCase(scheme) && port == 443)
              || port <= 0;
      return defaultPort ? scheme + "://" + host : scheme + "://" + host + ":" + port;
    } catch (RuntimeException ex) {
      return "";
    }
  }
}
