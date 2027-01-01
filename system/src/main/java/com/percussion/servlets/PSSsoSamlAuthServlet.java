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

package com.percussion.servlets;

import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.security.PSRoleEntry;
import com.percussion.security.PSUserEntry;
import com.percussion.security.utils.PSRedirectValidation;
import com.percussion.server.PSServer;
import com.percussion.server.PSUserSession;
import com.percussion.server.PSUserSessionManager;
import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.policy.PSLoginPolicyDecision;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.PSSsoSamlException;
import com.percussion.services.auth.sso.PSSsoSamlLoginResult;
import com.percussion.services.auth.sso.PSSsoSamlLogoutIdentity;
import com.percussion.services.auth.sso.PSSsoSamlLogoutResponse;
import com.percussion.services.auth.sso.PSSsoSamlLoginStart;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoSamlSpEndpoints;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.services.security.PSJaasUtils;
import com.percussion.services.security.PSServletRequestWrapper;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.security.auth.Subject;
import javax.security.auth.login.LoginException;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Public SAML 2.0 Service Provider servlet endpoints (#8980, parent #8977 Track A), routed from
 * {@link PSAuthServlet} under {@code /auth/saml/*} (already anonymous in the system security
 * configuration):
 *
 * <ul>
 *   <li>{@code GET /auth/saml/{providerId}/metadata} — SP metadata XML (entityID, ACS URL, SLO
 *       URL, SP signing certificate) for import into the IdP
 *   <li>{@code GET /auth/saml/{providerId}/login} — start SP-initiated login via HTTP-Redirect
 *       (default) or HTTP-POST ({@code binding=post})
 *   <li>{@code POST /auth/saml/{providerId}/acs} — Assertion Consumer Service callback
 *   <li>{@code GET|POST /auth/saml/{providerId}/slo} — Single Logout Service endpoint (#8981:
 *       LogoutRequest-aware, this-browser session sign-out; SP-initiated logout builds the
 *       LogoutRequest in {@code SsoSingleLogoutService})
 * </ul>
 *
 * <p>Pending login state is held server-side keyed by the single-use RelayState in the shared SSO
 * state store (#9533, database-backed in production) so the ACS POST works even when the browser's
 * session cookie is withheld on a cross-site POST and even when it lands on another cluster node.
 * Every rejection redirects to the login page with a fixed, user-safe error message and issues no CMS session.
 */
public class PSSsoSamlAuthServlet extends HttpServlet {

  private static final long serialVersionUID = 1L;
  private static final Logger log = LogManager.getLogger(PSSsoSamlAuthServlet.class);

  static final int MAX_PENDING_LOGINS = IPSSsoStateStore.MAX_PENDING_LOGINS;
  private static final int MAX_PATH_LENGTH = 256;
  private static final long MAX_ACS_BODY_BYTES = 1024L * 1024L;
  static final String CORRELATION_COOKIE = "PERC_SAML_CORRELATION";
  static final String ATTR_LOGOUT_REGISTRATION = "perc.sso.saml.logout.registration";
  private static final int CORRELATION_TOKEN_BYTES = 32;
  private static final SecureRandom RANDOM = new SecureRandom();

  private static final String PATH_PREFIX = "/saml/";
  private static final String SUFFIX_METADATA = "/metadata";
  private static final String SUFFIX_LOGIN = "/login";
  private static final String SUFFIX_ACS = "/acs";
  private static final String SUFFIX_SLO = "/slo";

  private static final java.util.regex.Pattern PROVIDER_ID_PATTERN =
      java.util.regex.Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");
  private static final java.util.regex.Pattern RELAY_STATE_PATTERN =
      java.util.regex.Pattern.compile("[A-Za-z0-9_-]{32,64}");
  private static final java.util.regex.Pattern CORRELATION_TOKEN_PATTERN =
      java.util.regex.Pattern.compile("[A-Za-z0-9_-]{32,64}");

  private static final String MSG_INVALID_STATE =
      "Sign-in session expired or invalid. Please try again.";
  private static final String MSG_IDP_UNVERIFIED =
      "The identity provider response could not be verified. Please try again.";
  private static final String MSG_PROVISIONING =
      "No CMS account is available for this identity. Contact your administrator.";
  private static final String MSG_NO_ROLES =
      "Your account has no assigned CMS role. Contact your administrator.";
  private static final String MSG_PROVIDER_UNAVAILABLE =
      "This identity provider is not available for sign-in.";
  private static final String MSG_UNAVAILABLE = "Single sign-on is not available.";
  private static final String MSG_LOGIN_FAILED =
      "Unable to complete sign-in. Please try again.";
  private static final String MSG_LINKING_REQUIRES_SESSION =
      "Sign in to your CMS account before linking an identity provider.";
  private static final String MSG_LINKING_FAILED =
      "Unable to link this identity provider to your account. Please try again.";
  private static final String MSG_LINKING_CONFLICT =
      "This identity is already linked to a different CMS account.";

  @FunctionalInterface
  interface SessionFinalizer {
    HttpServletRequest finalizeSession(
        HttpServletRequest req, HttpServletResponse res, Subject sub, String locale)
        throws LoginException;
  }

  @FunctionalInterface
  interface PolicyEvaluator {
    PSLoginPolicyDecision evaluate(
        HttpServletRequest req, HttpServletResponse res, Subject sub, String userName);
  }

  @FunctionalInterface
  interface MfaChallengeStarter {
    void start(
        HttpServletRequest req,
        HttpServletResponse res,
        Subject sub,
        PSLoginPolicyDecision decision,
        String safeRedirectUrl,
        String locale,
        String idpInitiatedProviderId,
        boolean clearStaleIdentityOnCompletion)
        throws IOException;
  }

  /** Invalidates a CMS user's live sessions via a SESSION_VERSION bump (cross-node SLO, #9534). */
  @FunctionalInterface
  interface SessionVersionBumper {
    void bump(String userName);
  }

  private final transient IPSSsoSamlLoginService service;
  private transient IPSSsoAccountLinkService linkServiceOverride;
  private transient IPSSsoSingleLogoutService singleLogoutServiceOverride;
  private transient SessionVersionBumper sessionVersionBumperOverride;
  private final transient SessionFinalizer sessionFinalizer;
  private final transient PolicyEvaluator policyEvaluator;
  private final transient MfaChallengeStarter mfaChallengeStarter;
  // Pending SAML logins live in the shared SSO state store (#9533) instead of a JVM-local map so
  // an ACS callback landing on another cluster node (no sticky session) still finds its pending
  // login. Production construction swaps in the database-backed store; tests keep the
  // per-instance in-memory fallback unless a shared store is injected.
  private transient IPSSsoStateStore stateStore = new PSInMemorySsoStateStore();
  // #9841: per-IP (every route) and per-provider (login/acs handshake) SSO rate limits.
  private transient PSSsoRequestRateLimiter requestRateLimiter =
      PSSsoRequestRateLimiter.production();

  /** Production constructor: resolves the service bean lazily from the Spring context. */
  public PSSsoSamlAuthServlet() {
    this(
        null,
        PSSecurityFilter::finalizeAuthenticatedSession,
        (req, res, sub, userName) ->
            PSSecurityFilter.evaluateInteractivePolicy(
                new PSServletRequestWrapper(req, sub), userName, true),
        PSSecurityFilter::beginMfaLoginChallenge);
    try {
      IPSSsoStateStore resolved = PSAuthServiceLocator.getSsoStateStore();
      if (resolved != null) {
        this.stateStore = resolved;
      }
    } catch (RuntimeException e) {
      log.debug(
          "SSO state store bean unavailable; keeping in-memory pending-login fallback: {}",
          e.getMessage());
    }
  }

  /** Package-visible for tests that model two nodes sharing one store (#9533). */
  void setStateStore(IPSSsoStateStore stateStore) {
    if (stateStore != null) {
      this.stateStore = stateStore;
    }
  }

  /** Package-visible test seam for the SAML servlet rate limiter (#9841). */
  void setRequestRateLimiter(PSSsoRequestRateLimiter requestRateLimiter) {
    this.requestRateLimiter =
        requestRateLimiter != null
            ? requestRateLimiter
            : PSSsoRequestRateLimiter.production();
  }

  /**
   * Enforce the SSO request rate limits (#9841) before any route handler runs: every route
   * consumes the per-source-IP budget and the state-allocating handshake routes ({@code /login},
   * {@code /acs}) also consume the per-provider budget. A throttled request receives HTTP 429 with
   * a numeric {@code Retry-After} header and creates no HTTP session, state row, or IdP call.
   */
  private boolean rateLimitExceeded(
      HttpServletRequest request,
      HttpServletResponse response,
      String pathInfo,
      String handshakeProviderId)
      throws IOException {
    if (requestRateLimiter.allow(request, handshakeProviderId)) {
      return false;
    }
    log.debug("SSO SAML request throttled by rate limit for path {}", pathInfo);
    PSSsoRequestRateLimiter.writeRateLimitedResponse(response);
    return true;
  }

  /** Package-visible constructor for isolated unit tests. */
  PSSsoSamlAuthServlet(
      IPSSsoSamlLoginService service,
      SessionFinalizer sessionFinalizer,
      PolicyEvaluator policyEvaluator,
      MfaChallengeStarter mfaChallengeStarter) {
    this.service = service;
    this.sessionFinalizer =
        sessionFinalizer != null
            ? sessionFinalizer
            : PSSecurityFilter::finalizeAuthenticatedSession;
    this.policyEvaluator =
        policyEvaluator != null
            ? policyEvaluator
            : (req, res, sub, userName) ->
                PSSecurityFilter.evaluateInteractivePolicy(
                    new PSServletRequestWrapper(req, sub), userName, true);
    this.mfaChallengeStarter =
        mfaChallengeStarter != null
            ? mfaChallengeStarter
            : PSSecurityFilter::beginMfaLoginChallenge;
  }

  /** True when the path belongs to the SAML endpoints routed by {@link PSAuthServlet}. */
  static boolean handlesPath(String pathInfo) {
    return pathInfo != null
        && (pathInfo.equals("/saml") || pathInfo.startsWith(PATH_PREFIX));
  }

  @Override
  public void doGet(HttpServletRequest request, HttpServletResponse response) throws IOException {
    applySecurityHeaders(response);
    String pathInfo = normalizePathInfo(request.getPathInfo());
    if (!pathInfo.startsWith(PATH_PREFIX) || pathInfo.length() > MAX_PATH_LENGTH) {
      response.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    String loginProviderId =
        pathInfo.endsWith(SUFFIX_LOGIN) ? providerIdFromPath(pathInfo, SUFFIX_LOGIN) : null;
    if (rateLimitExceeded(request, response, pathInfo, loginProviderId)) {
      return;
    }
    if (pathInfo.endsWith(SUFFIX_METADATA)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_METADATA);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleMetadata(request, response, providerId);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_LOGIN)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_LOGIN);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleLoginStart(request, response, providerId);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_SLO)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_SLO);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleSlo(request, response, providerId);
      return;
    }
    response.sendError(HttpServletResponse.SC_NOT_FOUND);
  }

  @Override
  public void doPost(HttpServletRequest request, HttpServletResponse response) throws IOException {
    applySecurityHeaders(response);
    String pathInfo = normalizePathInfo(request.getPathInfo());
    if (!pathInfo.startsWith(PATH_PREFIX) || pathInfo.length() > MAX_PATH_LENGTH) {
      response.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    String acsProviderId =
        pathInfo.endsWith(SUFFIX_ACS) ? providerIdFromPath(pathInfo, SUFFIX_ACS) : null;
    if (rateLimitExceeded(request, response, pathInfo, acsProviderId)) {
      return;
    }
    if (pathInfo.endsWith(SUFFIX_ACS)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_ACS);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleAcs(request, response, providerId);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_SLO)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_SLO);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleSlo(request, response, providerId);
      return;
    }
    response.sendError(HttpServletResponse.SC_NOT_FOUND);
  }

  private void handleMetadata(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    String baseUrl = resolveBaseUrl(request);
    if (baseUrl == null) {
      response.sendError(HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "Base URL unavailable");
      return;
    }
    IPSSsoSamlLoginService svc = resolveService();
    if (svc == null) {
      response.sendError(
          HttpServletResponse.SC_SERVICE_UNAVAILABLE, "SAML sign-in is not available");
      return;
    }
    try {
      String metadataXml = svc.buildSpMetadata(providerId, baseUrl);
      if (StringUtils.isBlank(metadataXml)) {
        response.sendError(
            HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SAML metadata unavailable");
        return;
      }
      response.setStatus(HttpServletResponse.SC_OK);
      response.setContentType("application/xml;charset=UTF-8");
      response.setHeader(
          "Content-Disposition",
          "attachment; filename=\"sp-metadata-" + providerId + ".xml\"");
      response.getWriter().write(metadataXml);
    } catch (PSSsoSamlException e) {
      log.debug("SAML metadata rejected for provider {}: {}", providerId, e.getErrorCode());
      if (e.getErrorCode() == PSSsoSamlException.ErrorCode.PROVIDER_NOT_FOUND
          || e.getErrorCode() == PSSsoSamlException.ErrorCode.PROVIDER_UNSUPPORTED) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
      } else {
        response.sendError(
            HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SAML metadata unavailable");
      }
    } catch (RuntimeException e) {
      log.error("SAML metadata generation failed for provider {}", providerId);
      response.sendError(
          HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SAML metadata unavailable");
    }
  }

  private void handleLoginStart(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    IPSSsoSamlLoginService svc = resolveService();
    if (svc == null) {
      redirectLoginError(request, response, MSG_UNAVAILABLE);
      return;
    }
    String baseUrl = resolveBaseUrl(request);
    if (baseUrl == null) {
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
      return;
    }
    String postLogin =
        PSLoginServlet.resolveSafePostLoginRedirect(
            request, request.getParameter(IPSHtmlParameters.SYS_REDIRECT));
    String locale = PSLoginServlet.firstNonBlankLocale(request.getParameter("j_locale"));
    String binding = request.getParameter("binding");
    // Explicit linking (#8981) requires an authenticated CMS session (verified ownership).
    String linkingUserName = null;
    if ("1".equals(request.getParameter(PSSsoSessionAttributes.PARAM_LINKING))) {
      linkingUserName = PSSsoSessionAttributes.authenticatedUserName(request).orElse(null);
      if (linkingUserName == null) {
        redirectLoginError(request, response, MSG_LINKING_REQUIRES_SESSION);
        return;
      }
    }
    try {
      // Plain login keeps the original 5-arg contract call; linking uses the overload.
      PSSsoSamlLoginStart start =
          linkingUserName == null
              ? svc.startLogin(providerId, baseUrl, postLogin, locale, binding)
              : svc.startLogin(providerId, baseUrl, postLogin, locale, binding, linkingUserName);
      if (start == null || start.state() == null) {
        redirectLoginError(request, response, MSG_LOGIN_FAILED);
        return;
      }
      storePendingLogin(start.state(), request, response);
      if (start.isPostBinding()) {
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("text/html;charset=UTF-8");
        response.getWriter().write(start.postHtml());
        return;
      }
      if (StringUtils.isBlank(start.redirectUrl())) {
        redirectLoginError(request, response, MSG_LOGIN_FAILED);
        return;
      }
      response.sendRedirect(start.redirectUrl());
    } catch (PSSsoSamlException e) {
      log.debug("SAML login start rejected for provider {}: {}", providerId, e.getErrorCode());
      redirectLoginError(request, response, messageFor(e.getErrorCode()));
    } catch (RuntimeException e) {
      log.error("SAML login start failed for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    }
  }

  private void handleAcs(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    if (request.getContentLengthLong() > MAX_ACS_BODY_BYTES) {
      log.debug("SAML ACS callback rejected: request body too large");
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
      return;
    }
    String relayState = request.getParameter("RelayState");
    // Single-use consume in the shared store (#9533): the correlation cookie is verified inside
    // the consume (login CSRF protection — the ACS POST must originate from the browser that
    // started this pending login, proven by the dedicated SameSite=None correlation cookie; this
    // works even when a cross-site IdP POST omits the normal session cookie, and on any cluster
    // node). A mismatch burns the pending record exactly like the legacy JVM-local map.
    IPSSsoStateStore.SamlConsumeResult consumed =
        takePendingLogin(relayState, readCorrelationCookie(request));
    if (consumed.outcome() == IPSSsoStateStore.SamlConsumeOutcome.REJECTED) {
      // A pending login existed but expired or the correlation cookie did not match: reject
      // outright (legacy behavior) — never fall through to unsolicited completion.
      log.debug(
          "SAML ACS callback rejected: pending login expired or correlation cookie mismatch");
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    // IdP-initiated completion (#9363): when no pending login matches this RelayState, the
    // callback may be an unsolicited IdP POST. The servlet does not decide acceptance — it
    // forwards a null pending state and the login service fails closed unless the provider
    // explicitly opted in via allowIdpInitiated (and then still requires empty InResponseTo
    // correlation plus every signature/Conditions/replay check). A matched pending login
    // keeps the provider check below unchanged, so an SP-initiated
    // handshake can never fall through to the unsolicited path.
    PSSsoSamlLoginState pending = consumed.state();
    if (pending != null) {
      if (!constantTimeEquals(providerId, pending.providerId())) {
        log.debug("SAML ACS callback rejected: provider mismatch for RelayState");
        redirectLoginError(request, response, MSG_INVALID_STATE);
        return;
      }
    } else {
      log.debug(
          "SAML ACS callback without pending login for provider {}; attempting IdP-initiated completion",
          providerId);
    }
    String samlResponse = request.getParameter("SAMLResponse");
    if (StringUtils.isBlank(samlResponse)) {
      log.debug("SAML ACS callback rejected: SAMLResponse is missing");
      redirectLoginError(request, response, MSG_IDP_UNVERIFIED);
      return;
    }
    IPSSsoSamlLoginService svc = resolveService();
    if (svc == null) {
      redirectLoginError(request, response, MSG_UNAVAILABLE);
      return;
    }
    String baseUrl = resolveBaseUrl(request);
    if (baseUrl == null) {
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
      return;
    }
    try {
      PSSsoSamlLoginResult result = svc.completeLogin(providerId, samlResponse, pending, baseUrl);
      String rejectionMessage = acsResultRejectionMessage(pending, result);
      if (rejectionMessage != null) {
        redirectLoginError(request, response, rejectionMessage);
        return;
      }
      completeAcsSession(request, response, providerId, result, pending, relayState);
    } catch (PSSsoSamlException e) {
      log.debug("SAML ACS callback rejected for provider {}: {}", providerId, e.getErrorCode());
      auditAcsLoginFailureQuietly(request, e);
      redirectLoginError(request, response, messageFor(e.getErrorCode()));
    } catch (LoginException e) {
      log.error("Failed to finalize SAML session for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    } catch (RuntimeException e) {
      log.error("SAML ACS callback failed for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    }
  }

  /**
   * Session-issuing tail of a validated ACS callback (#9535 extraction, behavior-preserving):
   * linking callbacks delegate to {@link #handleLinkingCallback}; ordinary completions stamp the
   * SSO identity, evaluate the interactive login policy (MFA branch when not direct-allow),
   * finalize the CMS session, audit success (and the IdP-initiated mode), and redirect to the
   * validated post-login target. A {@link LoginException} from session finalization propagates
   * to {@link #handleAcs}'s catch exactly as before the extraction.
   */
  private void completeAcsSession(
      HttpServletRequest request,
      HttpServletResponse response,
      String providerId,
      PSSsoSamlLoginResult result,
      PSSsoSamlLoginState pending,
      String relayState)
      throws IOException, LoginException {
    if (pending != null && StringUtils.isNotBlank(pending.linkingUserName())) {
      handleLinkingCallback(request, response, providerId, result, pending.linkingUserName());
      return;
    }
    // Cross-node revocation enforcement (#9534): a verified LogoutRequest processed on another
    // node (or before a restart of this node) wrote a tombstone; a sign-in whose handshake
    // started before that tombstone must abort here, before any session is finalized. SP-
    // initiated sign-ins use the pending login's creation time as the start chronology;
    // IdP-initiated completions have no pending login, so their start is the ACS receipt.
    long signInStartedAt =
        pending != null ? pending.createdAtEpochMs() : System.currentTimeMillis();
    // #9727: capture the account's session generation before the revocation check inside stamp()
    // and carry it to finalization, so a logout / force sign-out bump that commits after the
    // tombstone check fails closed rather than being stamped into the new session.
    Subject subject = buildSubject(result);
    PSServletRequestWrapper wrapped = new PSServletRequestWrapper(request, subject);
    String userName = PSSecurityFilter.extractSubjectUserName(wrapped, subject);
    request.setAttribute(
        PSSecurityFilter.ATTR_EXPECTED_SESSION_VERSION,
        PSSecurityFilter.captureSessionVersion(userName));
    boolean registered =
        PSSsoSessionAttributes.stamp(
            request,
            new PSSsoSessionIdentity(
                providerId,
                "SAML",
                StringUtils.defaultIfBlank(result.subject(), result.userName()),
                result.sessionIndex(),
                null,
                result.nameIdFormat(),
                result.idpInitiated()),
            result.userName(),
            signInStartedAt);
    if (!registered) {
      log.debug(
          "SAML ACS callback revoked by a cross-node logout tombstone for provider {}", providerId);
      PSSsoSessionAttributes.clear(request);
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    PSLoginPolicyDecision decision =
        policyEvaluator.evaluate(request, response, subject, userName);
    String safeRedirect =
        contextPrefixedPath(request, resolvePostLoginTarget(request, pending, relayState));
    String loginLocale = pending == null ? null : pending.locale();
    if (decision != PSLoginPolicyDecision.ALLOW_DIRECT_SESSION) {
      // #9363: the IdP-initiated marker is passed explicitly for THIS attempt (never
      // via shared session state, which races across concurrent requests).
      mfaChallengeStarter.start(
          request,
          response,
          subject,
          decision,
          safeRedirect,
          loginLocale,
          result.idpInitiated() ? providerId : null,
          false);
      return;
    }
    HttpServletRequest authReq =
        sessionFinalizer.finalizeSession(request, response, subject, loginLocale);
    auditAcsLoginSuccessQuietly(authReq, userName);
    // SSO-2011 (#9363): emitted only here, after direct session finalization — the MFA
    // branch above returns earlier and its completion audits from the tx-bound marker
    // in PSAuthServlet.finalizeMfaSession, so an abandoned MFA challenge never records
    // a successful IdP-initiated login (nor taints a later local login).
    if (result.idpInitiated()) {
      auditIdpInitiatedLogin(authReq, userName, providerId);
    }
    response.sendRedirect(safeRedirect);
  }

  /**
   * Rejection message for a completed ACS result, or {@code null} when the result may proceed
   * (#9535 extraction): an unsolicited completion not marked IdP-initiated is an invalid state
   * (defense in depth — the service must report the mode, anything else is a contract violation
   * and issues no session), and a missing result with a matched pending login is a generic
   * login failure. Package-visible for isolated tests.
   */
  static String acsResultRejectionMessage(
      PSSsoSamlLoginState pending, PSSsoSamlLoginResult result) {
    if (pending == null && (result == null || !result.idpInitiated())) {
      log.debug("SAML ACS callback rejected: unsolicited completion not marked IdP-initiated");
      return MSG_INVALID_STATE;
    }
    if (result == null) {
      return MSG_LOGIN_FAILED;
    }
    return null;
  }

  /** Success audit that never fails a completed sign-in (#9535 extraction, behavior-preserving). */
  private static void auditAcsLoginSuccessQuietly(HttpServletRequest authReq, String userName) {
    try {
      PSSystemAuditLogger.loginSuccess(authReq, userName);
    } catch (RuntimeException auditEx) {
      log.debug("SAML login success audit skipped: {}", auditEx.getMessage());
    }
  }

  /** Failure audit that never masks the user-facing rejection redirect (#9535 extraction). */
  private static void auditAcsLoginFailureQuietly(
      HttpServletRequest request, PSSsoSamlException e) {
    try {
      PSSystemAuditLogger.loginFailure(request, null, e.getErrorCode().name());
    } catch (RuntimeException auditEx) {
      log.debug("SAML login failure audit skipped: {}", auditEx.getMessage());
    }
  }

  /**
   * SAML Single Logout endpoint (#8981, cross-session SLO #9078). The receiving browser's CMS
   * session is always terminated. An IdP-initiated {@code LogoutRequest} additionally
   * terminates other active CMS sessions for the same provider/NameID/SessionIndex — but only
   * after {@link IPSSsoSingleLogoutService#verifySamlLogoutRequest} validated the IdP
   * signature and Issuer against the configured IdP certificate; unsigned or unverifiable
   * requests never trigger a cross-session registry lookup. When this session carries a
   * stamped SSO identity, a mismatched NameID/SessionIndex is logged at debug level.
   */
  private void handleSlo(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    // SP-initiated SLO return (#9193): an IdP LogoutResponse corroborates (or contradicts) the
    // pending logout via signature, Issuer, and single-use InResponseTo correlation. The local
    // session is terminated below regardless — the IdP outcome only decides what is logged, never
    // whether this browser stays signed in.
    if (StringUtils.isNotBlank(request.getParameter("SAMLResponse"))) {
      PSSsoSamlLogoutResponse verifiedResponse = verifyIdpLogoutResponse(providerId, request);
      if (verifiedResponse != null) {
        log.debug(
            "SAML SLO LogoutResponse verified for provider {} success={} correlated={}",
            providerId,
            verifiedResponse.success(),
            verifiedResponse.correlated());
      } else {
        log.debug("SAML SLO LogoutResponse could not be verified for provider {}", providerId);
      }
    }
    String[] logoutRequest = parseSamlLogoutRequest(request.getParameter("SAMLRequest"));
    HttpSession session = request.getSession(false);
    PSSsoSamlLogoutIdentity verified = verifyIdpLogoutRequest(providerId, request);
    if (verified != null) {
      terminateVerifiedSessions(verified, session);
    }
    if (logoutRequest.length == 2
        && (StringUtils.isNotBlank(logoutRequest[0]) || StringUtils.isNotBlank(logoutRequest[1]))) {
      PSSsoSessionAttributes.read(request)
          .ifPresent(
              identity -> {
                boolean matches =
                    (StringUtils.isBlank(logoutRequest[0])
                            || constantTimeEquals(identity.subject(), logoutRequest[0]))
                        && (StringUtils.isBlank(logoutRequest[1])
                            || constantTimeEquals(identity.sessionIndex(), logoutRequest[1]));
                if (!matches) {
                  log.debug("SAML SLO LogoutRequest identity does not match this session");
                }
              });
    }
    if (session != null) {
      PSSsoSamlSessionRegistry.removeSession(session);
      try {
        String sessionId = (String) session.getAttribute(IPSHtmlParameters.SYS_SESSIONID);
        if (StringUtils.isNotBlank(sessionId)) {
          PSSecurityFilter.logout(request, sessionId);
        }
      } catch (RuntimeException e) {
        log.debug("SAML SLO session manager logout skipped: {}", e.getMessage());
      }
      try {
        session.invalidate();
      } catch (IllegalStateException ignored) {
        // Already invalidated.
      }
    }
    String sloReturnTarget = resolveSloReturnTarget(request);
    response.sendRedirect(sloReturnTarget); // codeql[java/unvalidated-url-redirection]
  }

  /** Verify an IdP-initiated LogoutRequest; {@code null} when unsigned/unverifiable. */
  private PSSsoSamlLogoutIdentity verifyIdpLogoutRequest(
      String providerId, HttpServletRequest request) {
    String samlRequest = request.getParameter("SAMLRequest");
    String rawQuery = request.getQueryString();
    if (StringUtils.isBlank(samlRequest) && StringUtils.isBlank(rawQuery)) {
      return null;
    }
    IPSSsoSingleLogoutService svc = resolveSingleLogoutService();
    if (svc == null) {
      return null;
    }
    try {
      return svc.verifySamlLogoutRequest(
              providerId, samlRequest, rawQuery, resolveBaseUrl(request))
          .orElse(null);
    } catch (RuntimeException e) {
      log.debug("SAML IdP-initiated LogoutRequest verification unavailable: {}", e.getMessage());
      return null;
    }
  }

  /** Verify an IdP LogoutResponse; {@code null} when unsigned/unverifiable/uncorrelated. */
  private PSSsoSamlLogoutResponse verifyIdpLogoutResponse(
      String providerId, HttpServletRequest request) {
    String samlResponse = request.getParameter("SAMLResponse");
    String rawQuery = request.getQueryString();
    if (StringUtils.isBlank(samlResponse) && StringUtils.isBlank(rawQuery)) {
      return null;
    }
    IPSSsoSingleLogoutService svc = resolveSingleLogoutService();
    if (svc == null) {
      return null;
    }
    try {
      return svc.verifySamlLogoutResponse(
              providerId, samlResponse, rawQuery, resolveBaseUrl(request))
          .orElse(null);
    } catch (RuntimeException e) {
      log.debug("SAML LogoutResponse verification unavailable: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Terminate other registered sessions matching a verified IdP logout identity, and enforce
   * the logout on other cluster nodes (#9534): first record the shared revocation tombstone
   * (before any user resolution, the ordering registrations on other nodes rely on), terminate
   * this node's matching sessions, then bump {@code SESSION_VERSION} for every CMS user the
   * identity resolves to — locally, from shared registrations recorded on other nodes, or via
   * the account-link service — so sessions on other nodes end on their next request.
   */
  private void terminateVerifiedSessions(
      PSSsoSamlLogoutIdentity verified, HttpSession currentSession) {
    PSSsoSamlSessionRegistry.recordRevocation(
        verified.providerId(), verified.nameId(), verified.sessionIndex());
    List<HttpSession> targets =
        PSSsoSamlSessionRegistry.findMatching(
            verified.providerId(), verified.nameId(), verified.sessionIndex());
    for (HttpSession target : targets) {
      if (target == null || target == currentSession) {
        continue;
      }
      PSSsoSamlSessionRegistry.removeSession(target);
      try {
        Object sessionId = target.getAttribute(IPSHtmlParameters.SYS_SESSIONID);
        if (sessionId instanceof String sid && StringUtils.isNotBlank(sid)) {
          PSUserSession rxSession = PSUserSessionManager.getUserSession(sid);
          if (rxSession != null) {
            PSUserSessionManager.releaseUserSession(rxSession);
          }
        }
      } catch (RuntimeException e) {
        log.debug("SAML SLO cross-session release skipped: {}", e.getMessage());
      }
      try {
        target.invalidate();
      } catch (IllegalStateException ignored) {
        // Already invalidated.
      } catch (RuntimeException e) {
        log.debug("SAML SLO cross-session invalidation skipped: {}", e.getMessage());
      }
    }
    bumpSessionVersionsForVerifiedIdentity(verified);
  }

  /**
   * Bump {@code SESSION_VERSION} for every CMS user a verified logout identity resolves to
   * (#9534): users of sessions registered locally or on other nodes (shared registrations) plus
   * the account-linked user for the NameID. Best-effort like the rest of this best-effort SLO
   * redirect flow — failures are logged, never surfaced to the browser — but the tombstone
   * recorded above still blocks in-flight sign-ins for the identity on every node.
   */
  private void bumpSessionVersionsForVerifiedIdentity(PSSsoSamlLogoutIdentity verified) {
    Set<String> users =
        new LinkedHashSet<>(
            PSSsoSamlSessionRegistry.findRegisteredUsers(
                verified.providerId(), verified.nameId(), verified.sessionIndex()));
    if (StringUtils.isNotBlank(verified.nameId())) {
      IPSSsoAccountLinkService links = resolveLinkService();
      if (links != null) {
        try {
          links
              .resolveLinkedUserName(verified.providerId(), verified.nameId().trim())
              .filter(StringUtils::isNotBlank)
              .map(String::trim)
              .ifPresent(users::add);
        } catch (RuntimeException e) {
          log.debug("SAML SLO account-link lookup skipped: {}", e.getMessage());
        }
      }
    }
    for (String userName : users) {
      bumpUserSessionVersion(userName);
    }
  }

  private void bumpUserSessionVersion(String userName) {
    if (StringUtils.isBlank(userName)) {
      return;
    }
    try {
      if (sessionVersionBumperOverride != null) {
        sessionVersionBumperOverride.bump(userName);
        return;
      }
      IPSAuthSecurityDao dao = PSAuthServiceLocator.getAuthSecurityDao();
      if (dao == null) {
        log.debug("SAML SLO: auth security DAO unavailable; SESSION_VERSION bump skipped");
        return;
      }
      dao.incrementSessionVersion(userName);
    } catch (RuntimeException e) {
      log.debug("SAML SLO SESSION_VERSION bump skipped: {}", e.getMessage());
    }
  }

  /** Package-visible test seam for the cross-node SLO SESSION_VERSION bump (#9534). */
  void setSessionVersionBumper(SessionVersionBumper bumper) {
    this.sessionVersionBumperOverride = bumper;
  }

  private IPSSsoSingleLogoutService resolveSingleLogoutService() {
    if (singleLogoutServiceOverride != null) {
      return singleLogoutServiceOverride;
    }
    try {
      return PSAuthServiceLocator.getSsoSingleLogoutService();
    } catch (RuntimeException e) {
      log.debug("SSO single-logout service unavailable: {}", e.getMessage());
      return null;
    }
  }

  /** Package-visible test seam for IdP LogoutRequest verification (#9078). */
  void setSingleLogoutService(IPSSsoSingleLogoutService singleLogoutService) {
    this.singleLogoutServiceOverride = singleLogoutService;
  }

  /**
   * Internal RelayState paths are honored; absolute returns land on the login page. The
   * candidate is decoded, backslash-normalized, and validated/rebuilt via {@link
   * PSRedirectValidation} so encoded ({@code %2f%2f}, {@code %5c}), backslash, and
   * control-character spellings of a protocol-relative URL cannot pivot off-origin
   * (CodeQL {@code java/unvalidated-url-redirection} #2128).
   */
  static String resolveSloReturnTarget(HttpServletRequest request) {
    String ctxPath = StringUtils.trimToEmpty(request.getContextPath());
    String relayState = StringUtils.trimToNull(request.getParameter("RelayState"));
    if (relayState != null && relayState.length() <= 2048) {
      String decoded = PSRedirectValidation.decodeOverEncodedRedirect(relayState);
      String normalized = decoded == null ? null : decoded.replace('\\', '/');
      if (normalized != null && !hasControlOrSpace(normalized)) {
        String validated = PSRedirectValidation.validateInternalRedirectUrl(normalized);
        if (validated != null) {
          String rebuilt = PSRedirectValidation.rebuildValidatedRedirect(validated);
          if (rebuilt != null) {
            return ctxPath + rebuilt;
          }
        }
      }
    }
    // Absolute RelayState values (our SP-initiated post-logout URI) land on the login page;
    // the path component is never honored cross-origin.
    return ctxPath + "/login";
  }

  /** ASCII controls/space are stripped or re-interpreted by URL parsers; fail closed on them. */
  private static boolean hasControlOrSpace(String value) {
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c <= 0x20 || c == 0x7f) {
        return true;
      }
    }
    return false;
  }

  /**
   * Extract {@code [NameID, SessionIndex]} from a Base64 SAML LogoutRequest (redirect binding
   * is raw-DEFLATE compressed; POST binding is plain XML). XXE-hardened parse; any failure
   * yields empty strings. Package-visible for isolated tests.
   */
  static String[] parseSamlLogoutRequest(String encodedRequest) {
    String[] empty = new String[] {"", ""};
    if (StringUtils.isBlank(encodedRequest) || encodedRequest.length() > 256 * 1024) {
      return empty;
    }
    byte[] decoded;
    try {
      decoded = Base64.getDecoder().decode(encodedRequest.trim());
    } catch (IllegalArgumentException e) {
      return empty;
    }
    byte[] xmlBytes = inflateBounded(decoded);
    if (xmlBytes == null || xmlBytes.length == 0) {
      xmlBytes = decoded;
    }
    try {
      javax.xml.parsers.DocumentBuilderFactory factory =
          javax.xml.parsers.DocumentBuilderFactory.newInstance();
      factory.setNamespaceAware(true);
      factory.setFeature(javax.xml.XMLConstants.FEATURE_SECURE_PROCESSING, true);
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
      factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
      factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
      factory.setXIncludeAware(false);
      factory.setExpandEntityReferences(false);
      try {
        factory.setAttribute(javax.xml.XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(javax.xml.XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
      } catch (IllegalArgumentException ignored) {
        // Tolerate alternate parser implementations (peer pattern in SsoSamlLoginService).
      }
      org.w3c.dom.Document doc =
          factory.newDocumentBuilder().parse(new java.io.ByteArrayInputStream(xmlBytes));
      String nameId = "";
      String sessionIndex = "";
      org.w3c.dom.NodeList nodes = doc.getElementsByTagName("*");
      for (int i = 0; i < nodes.getLength(); i++) {
        org.w3c.dom.Element element = (org.w3c.dom.Element) nodes.item(i);
        String local = element.getLocalName();
        if ("NameID".equals(local) && nameId.isEmpty()) {
          nameId = StringUtils.trimToEmpty(element.getTextContent());
        } else if ("SessionIndex".equals(local) && sessionIndex.isEmpty()) {
          sessionIndex = StringUtils.trimToEmpty(element.getTextContent());
        }
      }
      if (!"LogoutRequest".equals(doc.getDocumentElement().getLocalName())) {
        return empty;
      }
      return new String[] {nameId, sessionIndex};
    } catch (Exception e) {
      log.debug("SAML SLO LogoutRequest parse failed: {}", e.getMessage());
      return empty;
    }
  }

  private static byte[] inflateBounded(byte[] input) {
    java.util.zip.Inflater inflater = new java.util.zip.Inflater(true);
    try {
      inflater.setInput(input);
      java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
      byte[] buffer = new byte[512];
      while (!inflater.finished()) {
        int count;
        try {
          count = inflater.inflate(buffer);
        } catch (java.util.zip.DataFormatException e) {
          return null;
        }
        if (count == 0) {
          break;
        }
        out.write(buffer, 0, count);
        if (out.size() > 64 * 1024) {
          return null;
        }
      }
      return inflater.finished() ? out.toByteArray() : null;
    } finally {
      inflater.end();
    }
  }

  /**
   * Linking callback (#8981, #9422): link the validated account-link selector to the session
   * user. The selector is {@link PSSsoSamlLoginResult#linkSubject()} — the configured stable
   * attribute value when set, otherwise the NameID — so this callback never re-links by the
   * asserted (possibly ephemeral) NameID that the login service already resolved and, when
   * applicable, auto-linked. The session/SLO identity keeps the asserted NameID subject.
   */
  private void handleLinkingCallback(
      HttpServletRequest request,
      HttpServletResponse response,
      String providerId,
      PSSsoSamlLoginResult result,
      String linkingUserName)
      throws IOException {
    IPSSsoAccountLinkService links = resolveLinkService();
    String subject =
        StringUtils.trimToNull(
            StringUtils.defaultIfBlank(
                result.linkSubject(),
                StringUtils.defaultIfBlank(result.subject(), result.userName())));
    if (links == null || subject == null) {
      redirectLoginError(request, response, MSG_LINKING_FAILED);
      return;
    }
    try {
      links.link(providerId, "SAML", subject, linkingUserName.trim());
    } catch (IllegalStateException e) {
      log.debug("SAML linking conflict for provider {}: {}", providerId, e.getMessage());
      redirectLoginError(request, response, MSG_LINKING_CONFLICT);
      return;
    } catch (RuntimeException e) {
      log.error("SAML linking failed for provider {}", providerId);
      redirectLoginError(request, response, MSG_LINKING_FAILED);
      return;
    }
    response.sendRedirect(contextPrefixedPath(request, "/cm/app/spa.jsp?entry=profile"));
  }

  private IPSSsoAccountLinkService resolveLinkService() {
    if (linkServiceOverride != null) {
      return linkServiceOverride;
    }
    try {
      return PSAuthServiceLocator.getSsoAccountLinkService();
    } catch (RuntimeException e) {
      log.debug("SSO account-link service unavailable: {}", e.getMessage());
      return null;
    }
  }

  /** Package-visible test seam for the linking callback (#8981). */
  void setAccountLinkService(IPSSsoAccountLinkService linkService) {
    this.linkServiceOverride = linkService;
  }

  /**
   * SSO-2011 login-mode audit for a completed IdP-initiated sign-in (#9363): records the
   * unsolicited mode explicitly so it is distinguishable from SP-initiated sign-ins.
   * Package-visible and shared with the MFA-completion path in {@link PSAuthServlet};
   * failures are swallowed so audit problems never fail a completed sign-in.
   */
  static void auditIdpInitiatedLogin(HttpServletRequest request, String userName, String providerId) {
    try {
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.IDP_INITIATED_LOGIN,
          userName,
          userName,
          "provider="
              + StringUtils.defaultString(providerId).trim()
              + " source=saml mode=idp-initiated");
    } catch (RuntimeException e) {
      log.debug(
          "SAML IdP-initiated login audit emission skipped for {}: {}", userName, e.getMessage());
    }
  }

  private static Subject buildSubject(PSSsoSamlLoginResult result) {
    PSRoleEntry[] roleEntries =
        result.roles().stream().map(role -> new PSRoleEntry(role, 0)).toArray(PSRoleEntry[]::new);
    PSUserEntry entry = new PSUserEntry(result.userName(), 0, null, roleEntries, null, null);
    return PSJaasUtils.userEntryToSubject(entry, null);
  }

  private static String resolvePostLoginTarget(
      HttpServletRequest request, PSSsoSamlLoginState pending, String relayState) {
    if (pending == null) {
      return resolveIdpInitiatedRelayTarget(request, relayState);
    }
    String raw = pending.postLoginRedirect();
    if (StringUtils.isBlank(raw)) {
      return PSLoginServlet.resolveSafePostLoginRedirect(request, null);
    }
    return PSLoginServlet.resolveSafePostLoginRedirect(request, raw);
  }

  /**
   * Strict post-login target for an IdP-initiated callback (#9363): the IdP-supplied {@code
   * RelayState} is honored only when it decodes to a same-origin, path-absolute relative path.
   * Absolute URLs, protocol-relative values, backslash spellings, encoded variants, and
   * control/space characters all fall back to the CMS index page — stricter than the
   * SP-initiated resolver, which also accepts allow-listed absolute hosts, because here the
   * value arrived unsolicited from a cross-site POST.
   */
  static String resolveIdpInitiatedRelayTarget(HttpServletRequest request, String relayState) {
    String fallback = PSLoginServlet.resolveSafePostLoginRedirect(request, null);
    String raw = StringUtils.trimToNull(relayState);
    if (raw == null || raw.length() > 2048) {
      return fallback;
    }
    String decoded = PSRedirectValidation.decodeOverEncodedRedirect(raw);
    if (decoded == null
        || hasControlOrSpace(decoded)
        || decoded.indexOf('\\') >= 0
        || !decoded.startsWith("/")
        || decoded.startsWith("//")) {
      return fallback;
    }
    String validated = PSRedirectValidation.validateInternalRedirectUrl(decoded);
    if (validated == null) {
      return fallback;
    }
    String rebuilt = PSRedirectValidation.rebuildValidatedRedirect(validated);
    return rebuilt != null ? rebuilt : fallback;
  }

  /** Prefix a post-login path with the webapp context path (same contract as PSAuthServlet). */
  static String contextPrefixedPath(HttpServletRequest request, String safeRedirect) {
    String ctxPath = StringUtils.trimToEmpty(request.getContextPath());
    if (!ctxPath.isEmpty()
        && safeRedirect.startsWith("/")
        && !safeRedirect.startsWith(ctxPath + "/")
        && !safeRedirect.equals(ctxPath)) {
      return ctxPath + safeRedirect;
    }
    return safeRedirect;
  }

  private void storePendingLogin(
      PSSsoSamlLoginState state, HttpServletRequest request, HttpServletResponse response) {
    if (state == null
        || StringUtils.isBlank(state.relayState())
        || !RELAY_STATE_PATTERN.matcher(state.relayState()).matches()) {
      throw new IllegalStateException("SAML login state is malformed");
    }
    // Reuse the browser's existing correlation token across concurrent sign-in attempts
    // (tabs/providers): overwriting it would invalidate an earlier in-flight handshake.
    String correlationToken = existingValidCorrelationCookie(request);
    if (correlationToken == null) {
      byte[] tokenBytes = new byte[CORRELATION_TOKEN_BYTES];
      RANDOM.nextBytes(tokenBytes);
      correlationToken = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
    }
    // Shared store (#9533): prune/bound/evict semantics live in the store implementation; the
    // correlation token is hashed at rest and verified during the single-use consume.
    stateStore.storePendingSaml(state, correlationToken);
    setCorrelationCookie(request, response, correlationToken);
  }

  private IPSSsoStateStore.SamlConsumeResult takePendingLogin(
      String relayState, String correlationCookie) {
    if (relayState == null || !RELAY_STATE_PATTERN.matcher(relayState).matches()) {
      return new IPSSsoStateStore.SamlConsumeResult(
          IPSSsoStateStore.SamlConsumeOutcome.NOT_FOUND, null);
    }
    try {
      return stateStore.consumePendingSaml(
          relayState, correlationCookie, System.currentTimeMillis());
    } catch (RuntimeException e) {
      // Fail closed: a store outage rejects the callback as an invalid state instead of
      // falling through to unsolicited completion or issuing a session.
      log.error("SSO state store unavailable during SAML pending-login consume", e);
      return new IPSSsoStateStore.SamlConsumeResult(
          IPSSsoStateStore.SamlConsumeOutcome.REJECTED, null);
    }
  }

  private static void setCorrelationCookie(
      HttpServletRequest request, HttpServletResponse response, String token) {
    String path = StringUtils.trimToEmpty(request.getContextPath());
    if (path.isEmpty()) {
      path = "/";
    }
    response.addHeader(
        "Set-Cookie",
        CORRELATION_COOKIE
            + "="
            + token
            + ";Path="
            + path
            + ";Max-Age="
            + (IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS / 1000L)
            + ";HttpOnly;SameSite=None;Secure");
  }

  private static String readCorrelationCookie(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (cookie != null && CORRELATION_COOKIE.equals(cookie.getName())) {
        return cookie.getValue();
      }
    }
    return null;
  }

  private static String existingValidCorrelationCookie(HttpServletRequest request) {
    String existing = readCorrelationCookie(request);
    if (existing != null && CORRELATION_TOKEN_PATTERN.matcher(existing).matches()) {
      return existing;
    }
    return null;
  }

  int pendingLoginCount() {
    return stateStore.pendingSamlCount();
  }

  private static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }

  private void redirectLoginError(
      HttpServletRequest request, HttpServletResponse response, String message) throws IOException {
    String ctxPath = StringUtils.trimToEmpty(request.getContextPath());
    String encoded = URLEncoder.encode(StringUtils.defaultString(message), StandardCharsets.UTF_8);
    response.sendRedirect(ctxPath + "/login?j_error=" + encoded);
  }

  private static String normalizePathInfo(String rawPathInfo) {
    String path = StringUtils.trimToEmpty(rawPathInfo);
    while (path.length() > 1 && path.endsWith("/")) {
      path = path.substring(0, path.length() - 1);
    }
    return path;
  }

  static String providerIdFromPath(String pathInfo, String suffix) {
    if (pathInfo == null
        || suffix == null
        || !pathInfo.startsWith(PATH_PREFIX)
        || !pathInfo.endsWith(suffix)) {
      return null;
    }
    int end = pathInfo.length() - suffix.length();
    int start = PATH_PREFIX.length();
    if (end <= start) {
      return null;
    }
    String id = pathInfo.substring(start, end);
    if (id.contains("/") || !PROVIDER_ID_PATTERN.matcher(id).matches()) {
      return null;
    }
    return id;
  }

  private IPSSsoSamlLoginService resolveService() {
    if (service != null) {
      return service;
    }
    try {
      Object bean = PSBaseServiceLocator.getBean("sys_ssoSamlLoginService");
      return bean instanceof IPSSsoSamlLoginService svc ? svc : null;
    } catch (RuntimeException e) {
      log.debug("SAML login service unavailable: {}", e.getMessage());
      return null;
    }
  }

  /** Fixed, safe user-facing message for a rejection code (never echoes IdP data). */
  static String messageFor(PSSsoSamlException.ErrorCode code) {
    if (code == null) {
      return MSG_LOGIN_FAILED;
    }
    return switch (code) {
      case INVALID_STATE -> MSG_INVALID_STATE;
      case INVALID_SIGNATURE,
          INVALID_RESPONSE,
          INVALID_ISSUER,
          INVALID_CONDITIONS,
          EXPIRED_ASSERTION,
          NOT_YET_VALID,
          INVALID_AUDIENCE,
          INVALID_RECIPIENT,
          INVALID_DESTINATION,
          INVALID_IN_RESPONSE_TO,
          REPLAY_DETECTED,
          INVALID_NAME_ID ->
          MSG_IDP_UNVERIFIED;
      case PROVISIONING_DENIED -> MSG_PROVISIONING;
      case NO_ROLES -> MSG_NO_ROLES;
      case PROVIDER_NOT_FOUND, PROVIDER_DISABLED, PROVIDER_UNSUPPORTED -> MSG_PROVIDER_UNAVAILABLE;
      case CONFIG_ERROR, INVALID_BINDING -> MSG_LOGIN_FAILED;
    };
  }

  private static void applySecurityHeaders(HttpServletResponse response) {
    response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    response.setHeader("Pragma", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");
  }

  static String resolveBaseUrl(HttpServletRequest request) {
    String configured = null;
    try {
      configured = StringUtils.trimToNull(PSServer.getProperty("auth.publicBaseUrl", null));
    } catch (RuntimeException ignored) {
      // Server not initialized (unit tests) or property unavailable: derive from request.
    }
    return resolveBaseUrl(request, configured);
  }

  static String resolveBaseUrl(HttpServletRequest request, String configured) {
    if (StringUtils.isNotBlank(configured)) {
      try {
        return PSSsoSamlSpEndpoints.normalizeBaseUrl(configured);
      } catch (IllegalArgumentException ignored) {
        // Fall through to request-derived base URL.
      }
    }
    if (request == null) {
      return null;
    }
    String scheme = StringUtils.trimToEmpty(request.getHeader("X-Forwarded-Proto"));
    if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
      scheme = StringUtils.defaultIfBlank(request.getScheme(), "http");
    }
    scheme = scheme.toLowerCase(java.util.Locale.ROOT);
    String host = StringUtils.defaultIfBlank(request.getServerName(), "localhost");
    StringBuilder sb = new StringBuilder();
    sb.append(scheme).append("://").append(host);
    int port = request.getServerPort();
    boolean defaultPort =
        ("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443);
    if (port > 0 && !defaultPort) {
      sb.append(':').append(port);
    }
    sb.append(StringUtils.defaultString(request.getContextPath()));
    try {
      return PSSsoSamlSpEndpoints.normalizeBaseUrl(sb.toString());
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
