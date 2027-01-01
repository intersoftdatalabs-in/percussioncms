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

import com.percussion.security.PSRoleEntry;
import com.percussion.security.PSUserEntry;
import com.percussion.server.PSUserSession;
import com.percussion.server.PSUserSessionManager;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.policy.PSLoginPolicyDecision;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoBackChannelLogoutUnavailableException;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginResult;
import com.percussion.services.auth.sso.PSSsoLoginStart;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoOidcLogoutToken;
import com.percussion.services.auth.sso.PSSsoProviderSummary;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.services.security.PSJaasUtils;
import com.percussion.services.security.PSServletRequestWrapper;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import javax.security.auth.Subject;
import javax.security.auth.login.LoginException;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Public SSO login servlet ({@code /auth/sso/*}) for OpenID Connect Authorization Code + PKCE
 * (#8979, parent #8977 Track A).
 *
 * <p>Mapped under {@code /auth/*}, which is already anonymous in the system security
 * configuration, so no sign-in route changes are needed. Routes:
 *
 * <ul>
 *   <li>{@code GET /auth/sso/providers} — JSON list of enabled OIDC providers for the login page
 *   <li>{@code GET /auth/sso/{providerId}/jwks} — public SP JWKS document (#9512) built from the
 *       provider's SP signing certificate only, for IdP {@code private_key_jwt} registration by
 *       JWKS URI (mirrors the SAML SP metadata publication)
 *   <li>{@code GET /auth/sso/{providerId}/login} — start authorization-code + PKCE (S256), store
 *       the single-use state/nonce/verifier in the shared SSO state store (#9547, database-backed
 *       in production), bind the handshake to the initiating browser with the short-lived {@value
 *       #STATE_COOKIE} cookie, and redirect to the IdP
 *   <li>{@code GET /auth/sso/{providerId}/callback} — validate state and its browser binding,
 *       exchange the code, validate the ID token (JWKS signature, iss, aud, exp, nbf, nonce), map
 *       claims to CMS user/roles, then finalize the CMS session
 *   <li>{@code POST /auth/sso/{providerId}/backchannel-logout} — OpenID Connect Back-Channel
 *       Logout 1.0 endpoint (#9192): validates the signed {@code logout_token} (issuer, audience,
 *       {@code events}, {@code sid}/{@code sub}, single-use {@code jti}, signature) against the
 *       provider's JWKS and, only when valid, invalidates matching CMS sessions (SESSION_VERSION
 *       bump plus registered-session termination). Invalid tokens return HTTP 400 with no session
 *       side effects.
 *   <li>{@code GET /auth/sso/{providerId}/frontchannel-logout} — OpenID Connect Front-Channel
 *       Logout 1.0 endpoint (#9563): the IdP renders this URL in a browser iframe with {@code iss}
 *       and {@code sid} query parameters. Only a matching configured issuer may terminate the
 *       sessions registered for that provider + {@code sid} (plus their {@code SESSION_VERSION}
 *       bumps); the answer is an iframe-safe, non-cached HTTP 200 with no session created or
 *       leaked. Mismatched issuers return HTTP 400 with no side effects.
 * </ul>
 *
 * <p>Every rejection redirects back to the login page with a fixed, user-safe error message; no
 * session (no {@code SUBJECT}, no {@code pssessionid}) is ever issued for an invalid state,
 * nonce, signature, issuer, or audience.
 */
public class PSSsoAuthServlet extends HttpServlet {

  private static final long serialVersionUID = 1L;
  private static final Logger log = LogManager.getLogger(PSSsoAuthServlet.class);

  /**
   * Prefix of the per-handshake browser-binding cookie (#9547): each pending state gets its own
   * {@code PERC_OIDC_STATE_<hash>} cookie (name derived from the state) so concurrent sign-in
   * starts in the same browser cannot overwrite each other's binding. The pending transaction
   * itself lives in the shared {@link IPSSsoStateStore} keyed by state; the cookie proves the
   * callback came from the browser that started the handshake (login-CSRF) without binding the
   * handshake to one node's HTTP session.
   */
  static final String STATE_COOKIE = "PERC_OIDC_STATE";

  /** Maximum per-handshake state-binding cookies retained by one browser at login start. */
  static final int MAX_PENDING_LOGINS = 8;

  /** Session attribute holding the OIDC back-channel logout session-registry binding. */
  static final String ATTR_OIDC_LOGOUT_REGISTRATION = "perc.sso.oidc.logout.registration";

  private static final String PATH_PROVIDERS = "/providers";
  private static final String SUFFIX_LOGIN = "/login";
  private static final String SUFFIX_CALLBACK = "/callback";
  private static final String SUFFIX_BACKCHANNEL_LOGOUT = "/backchannel-logout";
  private static final String SUFFIX_FRONTCHANNEL_LOGOUT = "/frontchannel-logout";
  private static final String SUFFIX_JWKS = "/jwks";
  private static final int MAX_PATH_LENGTH = 256;
  private static final int MAX_LOGOUT_TOKEN_LENGTH = 16 * 1024;

  /** Bounds for the front-channel {@code iss}/{@code sid} query values (#9563). */
  private static final int MAX_FRONTCHANNEL_ISSUER_LENGTH = 2048;

  private static final int MAX_FRONTCHANNEL_SESSION_ID_LENGTH = 256;

  /** Static iframe body for a front-channel logout; never echoes request data. */
  private static final String FRONTCHANNEL_LOGOUT_BODY =
      "<!DOCTYPE html><html><head><title>Logged out</title></head><body>Logged out</body></html>";

  /** Provider ids match the registry key contract (no separators, no traversal). */
  private static final java.util.regex.Pattern PROVIDER_ID_PATTERN =
      java.util.regex.Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");

  /** Base64url state/nonce values generated by the login service. */
  private static final java.util.regex.Pattern STATE_VALUE_PATTERN =
      java.util.regex.Pattern.compile("[A-Za-z0-9_-]{20,128}");

  /** Per-handshake browser binding cookie name (prefix plus 128-bit state hash). */
  private static final java.util.regex.Pattern STATE_COOKIE_NAME_PATTERN =
      java.util.regex.Pattern.compile(
          java.util.regex.Pattern.quote(STATE_COOKIE) + "_[0-9a-f]{32}");

  private static final String MSG_INVALID_STATE =
      "Sign-in session expired or invalid. Please try again.";
  private static final String MSG_IDP_ERROR =
      "Sign-in with the identity provider did not complete. Please try again.";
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

  private static final ObjectMapper JSON = JsonMapper.builder().build();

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
        String locale)
        throws IOException;
  }

  /** Invalidates a CMS user's live sessions via a SESSION_VERSION bump (back-channel logout). */
  @FunctionalInterface
  interface SessionVersionBumper {
    void bump(String userName);
  }

  /** Cancels one pending MFA login transaction (back-channel logout session termination). */
  @FunctionalInterface
  interface MfaTransactionCanceller {
    void cancel(String txId);
  }

  private final transient IPSSsoOidcLoginService service;
  private transient IPSSsoAccountLinkService linkServiceOverride;
  private transient IPSSsoSingleLogoutService singleLogoutServiceOverride;
  private transient SessionVersionBumper sessionVersionBumperOverride;
  private transient MfaTransactionCanceller mfaTransactionCancellerOverride;
  private final transient SessionFinalizer sessionFinalizer;
  private final transient PolicyEvaluator policyEvaluator;
  private final transient MfaChallengeStarter mfaChallengeStarter;
  // Pending OIDC logins live in the shared SSO state store (#9547) instead of an HTTP-session map
  // so a callback landing on another cluster node still finds its pending transaction.
  // Production construction swaps in the database-backed store; tests keep the per-instance
  // in-memory fallback unless a shared store is injected.
  private transient IPSSsoStateStore stateStore = new PSInMemorySsoStateStore();
  // #9841: per-IP (every route) and per-provider (login/callback handshake) SSO rate limits.
  private transient PSSsoRequestRateLimiter requestRateLimiter =
      PSSsoRequestRateLimiter.production();

  /** Production constructor: resolves the service bean lazily from the Spring context. */
  public PSSsoAuthServlet() {
    this.service = null;
    this.sessionFinalizer = PSSecurityFilter::finalizeAuthenticatedSession;
    this.policyEvaluator =
        (req, res, sub, userName) ->
            PSSecurityFilter.evaluateInteractivePolicy(
                new PSServletRequestWrapper(req, sub), userName, true);
    this.mfaChallengeStarter = PSSecurityFilter::beginMfaLoginChallenge;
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

  /** Package-visible constructor for isolated unit tests. */
  PSSsoAuthServlet(
      IPSSsoOidcLoginService service,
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

  @Override
  protected void doGet(HttpServletRequest request, HttpServletResponse response)
      throws ServletException, IOException {
    applySecurityHeaders(response);
    String pathInfo = normalizePathInfo(request.getPathInfo());
    if (pathInfo.isEmpty() || pathInfo.length() > MAX_PATH_LENGTH) {
      response.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    if (rateLimitExceeded(request, response, pathInfo)) {
      return;
    }
    if (PATH_PROVIDERS.equals(pathInfo)) {
      handleProviders(response);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_JWKS)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_JWKS);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleSpJwks(response, providerId);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_FRONTCHANNEL_LOGOUT)) {
      // The OIDC front-channel logout endpoint (#9563) is an IdP iframe GET (iss/sid query).
      String providerId = providerIdFromPath(pathInfo, SUFFIX_FRONTCHANNEL_LOGOUT);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleFrontChannelLogout(request, response, providerId);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_BACKCHANNEL_LOGOUT)) {
      // The OIDC back-channel logout endpoint only accepts IdP-initiated POSTs.
      String providerId = providerIdFromPath(pathInfo, SUFFIX_BACKCHANNEL_LOGOUT);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      response.setHeader("Allow", "POST");
      response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_CALLBACK)) {
      String providerId = providerIdFromPath(pathInfo, SUFFIX_CALLBACK);
      if (providerId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      handleCallback(request, response, providerId);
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
    response.sendError(HttpServletResponse.SC_NOT_FOUND);
  }

  @Override
  protected void doPost(HttpServletRequest request, HttpServletResponse response)
      throws ServletException, IOException {
    applySecurityHeaders(response);
    String pathInfo = normalizePathInfo(request.getPathInfo());
    if (pathInfo.isEmpty() || pathInfo.length() > MAX_PATH_LENGTH) {
      response.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    if (rateLimitExceeded(request, response, pathInfo)) {
      return;
    }
    if (pathInfo.endsWith(SUFFIX_JWKS)) {
      // The SP JWKS publication endpoint (#9512) is read-only.
      String jwksProviderId = providerIdFromPath(pathInfo, SUFFIX_JWKS);
      if (jwksProviderId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      response.setHeader("Allow", "GET");
      response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
      return;
    }
    if (pathInfo.endsWith(SUFFIX_FRONTCHANNEL_LOGOUT)) {
      // The OIDC front-channel logout endpoint (#9563) is read-only: IdP iframe GETs only.
      String frontChannelProviderId = providerIdFromPath(pathInfo, SUFFIX_FRONTCHANNEL_LOGOUT);
      if (frontChannelProviderId == null) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
        return;
      }
      response.setHeader("Allow", "GET");
      response.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
      return;
    }
    String providerId = providerIdFromPath(pathInfo, SUFFIX_BACKCHANNEL_LOGOUT);
    if (providerId == null) {
      response.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    handleBackChannelLogout(request, response, providerId);
  }

  /**
   * Public SP JWKS document (#9512): serves the JWKS built from the provider's configured SP
   * signing certificate only (public key material; the write-only private key is never read).
   * Unknown/non-OIDC providers answer 404 without distinguishing the two; a provider with no
   * usable certificate or a failed publication answers a generic 500 (mirrors SAML metadata).
   */
  private void handleSpJwks(HttpServletResponse response, String providerId) throws IOException {
    IPSSsoOidcLoginService svc = resolveService();
    if (svc == null) {
      response.sendError(HttpServletResponse.SC_SERVICE_UNAVAILABLE, "SSO is not available");
      return;
    }
    try {
      String jwksJson = svc.buildSpJwksJson(providerId);
      if (StringUtils.isBlank(jwksJson)) {
        response.sendError(
            HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SP JWKS publication unavailable");
        return;
      }
      response.setStatus(HttpServletResponse.SC_OK);
      response.setContentType("application/jwk-set+json;charset=UTF-8");
      // Public key material only; short shared caching lets IdP fetchers reuse it briefly while
      // key rotation still propagates promptly (overrides the servlet-wide no-store default).
      response.setHeader("Cache-Control", "public, max-age=300");
      response.getWriter().write(jwksJson);
    } catch (PSSsoLoginException e) {
      log.debug("SP JWKS publication rejected for provider {}: {}", providerId, e.getErrorCode());
      if (e.getErrorCode() == PSSsoLoginException.ErrorCode.PROVIDER_NOT_FOUND
          || e.getErrorCode() == PSSsoLoginException.ErrorCode.PROVIDER_UNSUPPORTED) {
        response.sendError(HttpServletResponse.SC_NOT_FOUND);
      } else {
        response.sendError(
            HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SP JWKS publication unavailable");
      }
    } catch (RuntimeException e) {
      log.error("SP JWKS publication failed for provider {}", providerId);
      response.sendError(
          HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "SP JWKS publication unavailable");
    }
  }

  /**
   * OpenID Connect Back-Channel Logout 1.0 endpoint (#9192): validate the signed {@code
   * logout_token} (issuer, audience, {@code events}, {@code sid}/{@code sub}, single-use {@code
   * jti}, JWKS signature). Only a valid token may touch sessions; an invalid token answers HTTP
   * 400 with no session side effects. A valid token terminates matching registered sessions and
   * bumps {@code SESSION_VERSION} for every resolved CMS user (SESSION_VERSION invalidation also
   * covers users whose sessions are not in this node's registry, e.g. after a restart).
   */
  private void handleBackChannelLogout(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    String logoutToken = StringUtils.trimToEmpty(request.getParameter("logout_token"));
    if (logoutToken.isEmpty() || logoutToken.length() > MAX_LOGOUT_TOKEN_LENGTH) {
      writeJsonStatus(response, HttpServletResponse.SC_BAD_REQUEST, "invalid_request");
      return;
    }
    IPSSsoSingleLogoutService svc = resolveSingleLogoutService();
    if (svc == null) {
      // Transient service outage: tell the IdP to retry instead of claiming the token is bad.
      writeJsonStatus(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "service_unavailable");
      return;
    }
    TokenVerification verification = verifyBackChannelToken(svc, providerId, logoutToken);
    if (verification.unavailable()) {
      // JWKS/discovery retrieval or replay-cache capacity problem: retryable, token not judged.
      writeJsonStatus(
          response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "verification_unavailable");
      return;
    }
    PSSsoOidcLogoutToken verified = verification.token();
    if (verified == null) {
      log.debug("OIDC back-channel logout rejected for provider {}", providerId);
      writeJsonStatus(response, HttpServletResponse.SC_BAD_REQUEST, "invalid_request");
      return;
    }
    List<PSSsoOidcSessionRegistry.Match> matches =
        PSSsoOidcSessionRegistry.recordRevocationAndFindMatching(
            verified.providerId(), verified.subject(), verified.sessionId());
    Set<String> users = registryUsers(matches);
    // Cross-node (#9534): sessions registered on other nodes are not in this node's local
    // registry, but their shared registration rows resolve the CMS user (including sid-only
    // logouts the account-link lookup cannot resolve) so SESSION_VERSION is bumped for them too.
    users.addAll(
        PSSsoOidcSessionRegistry.findRegisteredUsers(
            verified.providerId(), verified.subject(), verified.sessionId()));
    boolean invalidationFailed = false;
    if (StringUtils.isNotBlank(verified.subject())) {
      IPSSsoAccountLinkService links = resolveLinkService();
      if (links == null) {
        // The subject may link to a CMS user whose session is outside this node's registry:
        // without the link service the invalidation would be incomplete, so fail retryable.
        log.error(
            "OIDC back-channel logout: account-link service unavailable; cannot resolve subject link");
        invalidationFailed = true;
      } else {
        try {
          links
              .resolveLinkedUserName(verified.providerId(), verified.subject().trim())
              .filter(StringUtils::isNotBlank)
              .map(String::trim)
              .ifPresent(users::add);
        } catch (RuntimeException e) {
          // Without the link lookup the matching CMS user may be unknown: fail retryable so the
          // IdP can redeliver the same logout_token instead of sessions surviving a 200.
          log.error("OIDC back-channel logout account-link lookup failed: {}", e.getMessage());
          invalidationFailed = true;
        }
      }
    }
    if (!invalidationFailed) {
      for (String userName : users) {
        if (!bumpUserSessionVersion(userName)) {
          invalidationFailed = true;
          break;
        }
      }
    }
    if (invalidationFailed) {
      respondRetryableInvalidation(response, svc, verified.providerId(), logoutToken);
      return;
    }
    if (!terminateRegisteredSessions(matches)) {
      respondRetryableInvalidation(response, svc, verified.providerId(), logoutToken);
      return;
    }
    log.debug(
        "OIDC back-channel logout accepted for provider {}; {} user(s), {} session(s) terminated",
        verified.providerId(),
        users.size(),
        matches.size());
    writeJsonStatus(response, HttpServletResponse.SC_OK, "logged_out");
  }

  /**
   * OpenID Connect Front-Channel Logout 1.0 endpoint (#9563): the IdP renders this URL in a
   * browser iframe with {@code iss} and {@code sid} query parameters. The notification is
   * unauthenticated by design, so it may only terminate sessions whose registered provider + {@code
   * sid} match after the single-logout service validated {@code iss} against the provider's
   * configured issuer (disabled/unknown/non-OIDC providers and mismatched issuers return HTTP 400
   * with no session side effects). Users are resolved strictly from the session registry (local
   * matches plus shared registrations, mirroring back-channel cross-node handling) — never from an
   * account-link lookup, because the query carries no {@code sub}. A valid notification for an
   * unknown {@code sid} is an idempotent no-op (the session may already be gone, e.g. via
   * back-channel logout) and still answers the iframe-safe HTTP 200. No HTTP session is ever
   * created for this request, and the success body is a fixed string (no request data echoed).
   */
  private void handleFrontChannelLogout(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    String issuer = StringUtils.trimToEmpty(request.getParameter("iss"));
    String sessionId = StringUtils.trimToEmpty(request.getParameter("sid"));
    if (issuer.isEmpty()
        || sessionId.isEmpty()
        || issuer.length() > MAX_FRONTCHANNEL_ISSUER_LENGTH
        || sessionId.length() > MAX_FRONTCHANNEL_SESSION_ID_LENGTH) {
      writeJsonStatus(response, HttpServletResponse.SC_BAD_REQUEST, "invalid_request");
      return;
    }
    IPSSsoSingleLogoutService svc = resolveSingleLogoutService();
    if (svc == null) {
      // Transient service outage: signal retryability instead of claiming the notification is bad.
      writeJsonStatus(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "service_unavailable");
      return;
    }
    PSSsoOidcLogoutToken verified = verifyFrontChannelNotification(svc, providerId, issuer, sessionId);
    if (verified == null) {
      log.debug("OIDC front-channel logout rejected for provider {}", providerId);
      writeJsonStatus(response, HttpServletResponse.SC_BAD_REQUEST, "invalid_request");
      return;
    }
    List<PSSsoOidcSessionRegistry.Match> matches =
        PSSsoOidcSessionRegistry.recordRevocationAndFindMatching(
            verified.providerId(), null, verified.sessionId());
    Set<String> users = registryUsers(matches);
    // Cross-node (#9534): sessions registered on other nodes contribute their recorded user so
    // SESSION_VERSION is bumped for them too; the sid is the only identity criterion available.
    users.addAll(
        PSSsoOidcSessionRegistry.findRegisteredUsers(
            verified.providerId(), null, verified.sessionId()));
    for (String userName : users) {
      if (!bumpUserSessionVersion(userName)) {
        log.error(
            "OIDC front-channel logout could not complete session invalidation for provider {}",
            verified.providerId());
        writeJsonStatus(
            response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "session_invalidation_failed");
        return;
      }
    }
    if (!terminateRegisteredSessions(matches)) {
      log.error(
          "OIDC front-channel logout could not complete session termination for provider {}",
          verified.providerId());
      writeJsonStatus(
          response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "session_invalidation_failed");
      return;
    }
    log.debug(
        "OIDC front-channel logout accepted for provider {}; {} user(s), {} session(s) terminated",
        verified.providerId(),
        users.size(),
        matches.size());
    // Iframe-safe success: exact no-store (overrides the servlet-wide header set in doGet),
    // no X-Frame-Options/CSP frame restriction is added by this servlet, and a fixed body.
    response.setStatus(HttpServletResponse.SC_OK);
    response.setHeader("Cache-Control", "no-store");
    response.setContentType("text/html;charset=UTF-8");
    response.getWriter().write(FRONTCHANNEL_LOGOUT_BODY);
  }

  /**
   * Validate a front-channel {@code iss}/{@code sid} notification through the single-logout
   * service. Returns {@code null} for every rejection (including a service result without a {@code
   * sid}), so the caller answers a uniform HTTP 400 and touches no session state.
   */
  private PSSsoOidcLogoutToken verifyFrontChannelNotification(
      IPSSsoSingleLogoutService svc, String providerId, String issuer, String sessionId) {
    try {
      PSSsoOidcLogoutToken verified =
          svc.verifyOidcFrontChannelLogout(providerId, issuer, sessionId).orElse(null);
      if (verified == null || StringUtils.isBlank(verified.sessionId())) {
        return null;
      }
      return verified;
    } catch (RuntimeException e) {
      log.debug("OIDC front-channel logout verification failed: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Retryable invalidation failure: release the single-use jti so the IdP's redelivery of this
   * valid token is not rejected as a replay, and answer 500 so the IdP retries (#9192 Codex P1).
   */
  private void respondRetryableInvalidation(
      HttpServletResponse response,
      IPSSsoSingleLogoutService svc,
      String providerId,
      String logoutToken)
      throws IOException {
    releaseBackChannelReplay(svc, providerId, logoutToken);
    log.error(
        "OIDC back-channel logout could not complete session invalidation for provider {}; returning retryable 500",
        providerId);
    writeJsonStatus(
        response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "session_invalidation_failed");
  }

  /**
   * Terminate every matching registered session, cancelling its pending MFA login transaction
   * first (#9192 Codex P1). Returns {@code false} when a pending MFA transaction could not be
   * cancelled so the caller can answer a retryable failure.
   */
  private boolean terminateRegisteredSessions(List<PSSsoOidcSessionRegistry.Match> matches) {
    for (PSSsoOidcSessionRegistry.Match match : matches) {
      if (match == null) {
        continue;
      }
      try {
        if (!terminateRegisteredSession(match.session())) {
          return false;
        }
      } catch (RuntimeException e) {
        // Unexpected termination failure: retryable so the replay record is released and the
        // remaining matches are processed on the IdP's redelivery.
        log.error("OIDC logout session termination failed", e);
        return false;
      }
    }
    return true;
  }

  /** Token verification outcome: a verified token, a rejection, or a retryable unavailable state. */
  private record TokenVerification(PSSsoOidcLogoutToken token, boolean unavailable) {}

  /**
   * Verify the signed logout token: a verified token, rejection ({@code token == null}), or a
   * transient provider-unavailable condition ({@code unavailable == true}) the IdP should retry.
   */
  private TokenVerification verifyBackChannelToken(
      IPSSsoSingleLogoutService svc, String providerId, String logoutToken) {
    try {
      PSSsoOidcLogoutToken token =
          svc.verifyOidcBackChannelLogout(providerId, logoutToken).orElse(null);
      return new TokenVerification(token, false);
    } catch (PSSsoBackChannelLogoutUnavailableException e) {
      log.warn("OIDC back-channel logout verification unavailable: {}", e.getMessage());
      return new TokenVerification(null, true);
    } catch (RuntimeException e) {
      log.debug("OIDC back-channel logout verification failed: {}", e.getMessage());
      return new TokenVerification(null, false);
    }
  }

  /** Distinct CMS user names of the sessions registered for a verified logout token. */
  private static Set<String> registryUsers(List<PSSsoOidcSessionRegistry.Match> matches) {
    Set<String> users = new LinkedHashSet<>();
    for (PSSsoOidcSessionRegistry.Match match : matches) {
      if (match != null && StringUtils.isNotBlank(match.userName())) {
        users.add(match.userName().trim());
      }
    }
    return users;
  }

  private void releaseBackChannelReplay(
      IPSSsoSingleLogoutService svc, String providerId, String logoutToken) {
    try {
      svc.releaseOidcBackChannelLogoutReplay(providerId, logoutToken);
    } catch (RuntimeException e) {
      log.warn(
          "OIDC back-channel logout: could not release replay record: {}", e.getMessage());
    }
  }

  private boolean bumpUserSessionVersion(String userName) {
    if (StringUtils.isBlank(userName)) {
      return true;
    }
    try {
      if (sessionVersionBumperOverride != null) {
        sessionVersionBumperOverride.bump(userName);
        return true;
      }
      IPSAuthSecurityDao dao = PSAuthServiceLocator.getAuthSecurityDao();
      if (dao == null) {
        log.error(
            "OIDC back-channel logout: auth security DAO unavailable; cannot bump SESSION_VERSION for {}",
            userName);
        return false;
      }
      dao.incrementSessionVersion(userName);
      return true;
    } catch (RuntimeException e) {
      log.error("OIDC back-channel logout: SESSION_VERSION bump failed for {}", userName, e);
      return false;
    }
  }

  /**
   * Cancel one pending MFA login transaction bound to the session before it is invalidated, so
   * the browser cannot complete MFA from the retained auth-tx cookie and re-establish an
   * authenticated session after the logout (#9192 Codex P1). Returns {@code false} when a
   * pending transaction exists but could not be cancelled (retryable).
   */
  private boolean cancelPendingMfaTransaction(HttpSession target) {
    return PSSsoOidcSessionRegistry.cancelPendingMfa(
        target,
        mfaTransactionCancellerOverride == null
            ? null
            : mfaTransactionCancellerOverride::cancel);
  }

  private boolean terminateRegisteredSession(HttpSession target) {
    if (target == null) {
      return true;
    }
    // Serialize with completeCallbackLogin() on the same session monitor: a logout either lands
    // before an in-flight callback completes (aborting it) or waits and terminates the finalized
    // session (#9192 Codex P1).
    synchronized (target) {
      if (!cancelPendingMfaTransaction(target)) {
        return false;
      }
      PSSsoOidcSessionRegistry.removeSession(target);
      PSSsoOidcSessionRegistry.markLoggedOut(target);
      try {
        Object sessionId = target.getAttribute(IPSHtmlParameters.SYS_SESSIONID);
        if (sessionId instanceof String sid && StringUtils.isNotBlank(sid)) {
          PSUserSession rxSession = PSUserSessionManager.getUserSession(sid);
          if (rxSession != null) {
            PSUserSessionManager.releaseUserSession(rxSession);
          }
        }
      } catch (RuntimeException e) {
        log.debug("OIDC logout session release skipped: {}", e.getMessage());
      }
      try {
        target.invalidate();
      } catch (IllegalStateException ignored) {
        // Already invalidated.
      } catch (RuntimeException e) {
        log.debug("OIDC logout session invalidation skipped: {}", e.getMessage());
      }
    }
    return true;
  }

  private void writeJsonStatus(HttpServletResponse response, int status, String state)
      throws IOException {
    response.setStatus(status);
    response.setContentType("application/json;charset=UTF-8");
    response.getWriter().write("{\"status\":\"" + state + "\"}");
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

  /** Package-visible test seam for OIDC back-channel logout verification (#9192). */
  void setSingleLogoutService(IPSSsoSingleLogoutService singleLogoutService) {
    this.singleLogoutServiceOverride = singleLogoutService;
  }

  /** Package-visible test seam for the SESSION_VERSION bump (#9192). */
  void setSessionVersionBumper(SessionVersionBumper bumper) {
    this.sessionVersionBumperOverride = bumper;
  }

  /** Package-visible test seam for pending-MFA transaction cancellation (#9192). */
  void setMfaTransactionCanceller(MfaTransactionCanceller canceller) {
    this.mfaTransactionCancellerOverride = canceller;
  }

  /**
   * JSON: {@code {"providers":[{"id":"...","displayName":"...","type":"OIDC|SAML"}]}} for the
   * login page (#8981: both protocols, type-tagged so the page builds the right login href).
   * Rows arrive in configured display order (#9567) and carry {@code displayOrder} (integer)
   * only when one is configured, so pre-#9567 payload shapes are unchanged.
   */
  private void handleProviders(HttpServletResponse response) throws IOException {
    List<PSSsoProviderSummary> providers;
    try {
      IPSSsoOidcLoginService svc = resolveService();
      providers = svc == null ? List.of() : svc.listEnabledProviders();
      if (providers == null) {
        // Defensive: implementations/fakes predating the both-protocol listing may yield null.
        providers = svc.listEnabledOidcProviders();
      }
    } catch (RuntimeException e) {
      log.debug("SSO provider listing unavailable: {}", e.getMessage());
      providers = List.of();
    }
    List<Map<String, Object>> safe = new ArrayList<>();
    if (providers != null) {
      for (PSSsoProviderSummary p : providers) {
        if (p == null || StringUtils.isBlank(p.id()) || StringUtils.isBlank(p.displayName())) {
          continue;
        }
        String type = StringUtils.defaultIfBlank(p.type(), "OIDC").trim().toUpperCase();
        if (!"OIDC".equals(type) && !"SAML".equals(type)) {
          continue;
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", p.id());
        row.put("displayName", p.displayName());
        row.put("type", type);
        if (p.displayOrder() != null) {
          row.put("displayOrder", p.displayOrder());
        }
        safe.add(row);
      }
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("providers", safe);
    response.setStatus(HttpServletResponse.SC_OK);
    response.setContentType("application/json;charset=UTF-8");
    response.getWriter().write(JSON.writeValueAsString(body));
  }

  private void handleLoginStart(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    IPSSsoOidcLoginService svc = resolveService();
    if (svc == null) {
      redirectLoginError(request, response, MSG_UNAVAILABLE);
      return;
    }
    String postLoginRaw = request.getParameter(IPSHtmlParameters.SYS_REDIRECT);
    String postLogin = PSLoginServlet.resolveSafePostLoginRedirect(request, postLoginRaw);
    String locale = PSLoginServlet.firstNonBlankLocale(request.getParameter("j_locale"));
    String derivedRedirectUri = buildCallbackUrl(request, providerId);
    // Explicit linking (#8981) requires an authenticated CMS session — verified ownership is
    // the session plus the IdP handshake, never an email claim alone.
    String linkingUserName = null;
    if ("1".equals(request.getParameter(PSSsoSessionAttributes.PARAM_LINKING))) {
      linkingUserName =
          PSSsoSessionAttributes.authenticatedUserName(request).orElse(null);
      if (linkingUserName == null) {
        redirectLoginError(request, response, MSG_LINKING_REQUIRES_SESSION);
        return;
      }
    }
    try {
      // Plain login keeps the original 4-arg contract call; linking uses the overload.
      PSSsoLoginStart start =
          linkingUserName == null
              ? svc.startLogin(providerId, derivedRedirectUri, postLogin, locale)
              : svc.startLogin(
                  providerId, derivedRedirectUri, postLogin, locale, linkingUserName);
      if (start == null
          || start.state() == null
          || StringUtils.isBlank(start.authorizationUrl())) {
        redirectLoginError(request, response, MSG_LOGIN_FAILED);
        return;
      }
      storePendingLogin(request, response, start.state());
      response.sendRedirect(start.authorizationUrl());
    } catch (PSSsoLoginException e) {
      log.debug("SSO OIDC login start rejected for provider {}: {}", providerId, e.getErrorCode());
      redirectLoginError(request, response, messageFor(e.getErrorCode()));
    } catch (RuntimeException e) {
      // Discovery/URL building failures outside the typed contract still reject cleanly:
      // no pending state is stored and no session is issued.
      log.error("SSO OIDC login start failed for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    }
  }

  private void handleCallback(
      HttpServletRequest request, HttpServletResponse response, String providerId)
      throws IOException {
    String stateParam = StringUtils.trimToEmpty(request.getParameter("state"));
    PSSsoLoginState pending = takePendingLogin(request, response, stateParam);
    if (pending == null) {
      log.debug("SSO OIDC callback rejected: missing, replayed, or unknown state");
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    if (!constantTimeEquals(providerId, pending.providerId())) {
      log.debug("SSO OIDC callback rejected: provider mismatch for state");
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    if (StringUtils.isNotBlank(request.getParameter("error"))) {
      log.debug(
          "SSO OIDC callback rejected: identity provider returned error={}",
          StringUtils.trimToEmpty(request.getParameter("error")));
      redirectLoginError(request, response, MSG_IDP_ERROR);
      return;
    }
    String code = StringUtils.trimToEmpty(request.getParameter("code"));
    if (code.isEmpty()) {
      redirectLoginError(request, response, MSG_IDP_ERROR);
      return;
    }
    IPSSsoOidcLoginService svc = resolveService();
    if (svc == null) {
      redirectLoginError(request, response, MSG_UNAVAILABLE);
      return;
    }
    // Account linking must still be owned by the authenticated CMS user who started it: the
    // shared pending transaction and browser cookie survive a sign-out/session expiry, so the
    // link target cannot be trusted from pending state alone.
    if (StringUtils.isNotBlank(pending.linkingUserName())
        && !authenticatedAs(request, pending.linkingUserName())) {
      log.debug(
          "SSO OIDC linking callback rejected: authenticated CMS session missing or mismatched");
      redirectLoginError(request, response, MSG_LINKING_REQUIRES_SESSION);
      return;
    }
    // Capture the browser session holding the callback BEFORE the token exchange: a
    // back-channel logout during completeLogin invalidates this exact session (or records an
    // identity revocation if not yet registered), and this callback must then abort instead of
    // stamping/creating a replacement session (#9192 P1). The sign-in chronology is the pending
    // handshake's creation time, so a logout that arrived after login started also revokes a
    // delayed callback (#9192 Codex P1). The pending transaction lives in the shared state store
    // (#9547), so the callback may land on any cluster node: create the session on this node when
    // the browser does not already carry one here.
    HttpSession callbackSession = request.getSession(true);
    long signInStartedAt = pending.createdAtEpochMs();
    try {
      PSSsoLoginResult result = svc.completeLogin(providerId, code, pending);
      if (StringUtils.isNotBlank(pending.linkingUserName())) {
        handleLinkingCallback(request, response, providerId, result, pending.linkingUserName());
        return;
      }
      completeOidcCallback(
          request, response, providerId, pending, result, callbackSession, signInStartedAt);
    } catch (PSSsoLoginException e) {
      log.debug("SSO OIDC callback rejected for provider {}: {}", providerId, e.getErrorCode());
      try {
        PSSystemAuditLogger.loginFailure(request, null, e.getErrorCode().name());
      } catch (RuntimeException auditEx) {
        log.debug("SSO login failure audit skipped: {}", auditEx.getMessage());
      }
      redirectLoginError(request, response, messageFor(e.getErrorCode()));
    } catch (LoginException e) {
      log.error("Failed to finalize SSO session for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    } catch (RuntimeException e) {
      // Any unexpected failure before session finalization rejects cleanly with the
      // fixed message; IdP/token/claim details are never reflected to the browser.
      log.error("SSO OIDC callback failed for provider {}", providerId);
      redirectLoginError(request, response, MSG_LOGIN_FAILED);
    }
  }

  /**
   * Finish a validated OIDC callback (stamp SLO identity, register for back-channel logout,
   * evaluate policy) under the original callback session's monitor. A back-channel logout that
   * invalidated that session during the token exchange aborts this callback before any
   * replacement session or MFA transaction is created; a logout arriving while completion runs
   * waits and then terminates the finalized session (#9192 Codex P1).
   */
  private void completeOidcCallback(
      HttpServletRequest request,
      HttpServletResponse response,
      String providerId,
      PSSsoLoginState pending,
      PSSsoLoginResult result,
      HttpSession callbackSession,
      long signInStartedAt)
      throws IOException, LoginException {
    if (callbackSession == null) {
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    synchronized (callbackSession) {
      if (PSSsoOidcSessionRegistry.wasLoggedOut(callbackSession)
          || request.getSession(false) != callbackSession) {
        log.debug(
            "OIDC callback aborted: back-channel logout landed during sign-in for provider {}",
            providerId);
        redirectLoginError(request, response, MSG_INVALID_STATE);
        return;
      }
      // #9727: capture the account's session generation before the revocation check below and
      // carry it through finalization (or the MFA challenge) so a logout / admin force sign-out
      // that commits between the tombstone check and session finalization fails closed instead of
      // being stamped into a fresh session.
      Subject subject = buildSubject(result);
      PSServletRequestWrapper wrapped = new PSServletRequestWrapper(request, subject);
      String userName = PSSecurityFilter.extractSubjectUserName(wrapped, subject);
      request.setAttribute(
          PSSecurityFilter.ATTR_EXPECTED_SESSION_VERSION,
          PSSecurityFilter.captureSessionVersion(userName));
      // Atomically check identity revocations (logout arrived during the token exchange before
      // this session was registered) and register for back-channel logout (#9192 Codex P1).
      boolean registered = true;
      try {
        registered =
            PSSsoOidcSessionRegistry.registerUnlessRevoked(
                callbackSession,
                providerId,
                result.subject(),
                result.sessionId(),
                result.userName(),
                signInStartedAt);
      } catch (RuntimeException e) {
        log.debug("OIDC back-channel logout session registration skipped: {}", e.getMessage());
      }
      if (!registered) {
        log.debug(
            "OIDC callback aborted: back-channel logout revocation matches sign-in for provider {}",
            providerId);
        redirectLoginError(request, response, MSG_INVALID_STATE);
        return;
      }
      // Stamp the SLO identity before finalization (session rotation preserves attributes).
      PSSsoSessionAttributes.stamp(
          request,
          new PSSsoSessionIdentity(
              providerId, "OIDC", result.subject(), null, result.idTokenHint()));
      PSLoginPolicyDecision decision = policyEvaluator.evaluate(request, response, subject, userName);
      String safeRedirect = contextPrefixedPath(request, resolvePostLoginTarget(request, pending));
      completeCallbackLogin(
          request,
          response,
          providerId,
          pending,
          subject,
          userName,
          decision,
          safeRedirect,
          callbackSession);
    }
  }

  /**
   * Complete an OIDC callback after policy evaluation under the callback session's monitor, the
   * same monitor back-channel logout session termination holds: a logout that landed during the
   * callback aborts it before any replacement session or MFA transaction is created, and a logout
   * that arrives during completion waits and then terminates the finalized session (#9192 Codex
   * P1).
   */
  private void completeCallbackLogin(
      HttpServletRequest request,
      HttpServletResponse response,
      String providerId,
      PSSsoLoginState pending,
      Subject subject,
      String userName,
      PSLoginPolicyDecision decision,
      String safeRedirect,
      HttpSession callbackSession)
      throws IOException, LoginException {
    if (callbackSession == null) {
      redirectLoginError(request, response, MSG_INVALID_STATE);
      return;
    }
    synchronized (callbackSession) {
      if (PSSsoOidcSessionRegistry.wasLoggedOut(callbackSession)
          || request.getSession(false) != callbackSession) {
        log.debug(
            "OIDC callback aborted: back-channel logout landed during sign-in for provider {}",
            providerId);
        redirectLoginError(request, response, MSG_INVALID_STATE);
        return;
      }
      if (decision != PSLoginPolicyDecision.ALLOW_DIRECT_SESSION) {
        mfaChallengeStarter.start(
            request, response, subject, decision, safeRedirect, pending.locale());
        return;
      }
      HttpServletRequest authReq =
          sessionFinalizer.finalizeSession(request, response, subject, pending.locale());
      try {
        PSSystemAuditLogger.loginSuccess(authReq, userName);
      } catch (RuntimeException auditEx) {
        log.debug("SSO login success audit skipped: {}", auditEx.getMessage());
      }
      response.sendRedirect(safeRedirect);
    }
  }

  /**
   * Linking callback (#8981): the IdP handshake validated the subject; link it to the
   * authenticated CMS user who started the handshake and return to the profile security
   * section. No new CMS session is issued for the claim-mapped user.
   */
  private void handleLinkingCallback(
      HttpServletRequest request,
      HttpServletResponse response,
      String providerId,
      PSSsoLoginResult result,
      String linkingUserName)
      throws IOException {
    if (!authenticatedAs(request, linkingUserName)) {
      log.debug(
          "SSO OIDC linking callback rejected: authenticated CMS session missing or mismatched");
      redirectLoginError(request, response, MSG_LINKING_REQUIRES_SESSION);
      return;
    }
    IPSSsoAccountLinkService links = resolveLinkService();
    String subject = StringUtils.trimToNull(result.subject());
    if (links == null || subject == null) {
      redirectLoginError(request, response, MSG_LINKING_FAILED);
      return;
    }
    try {
      links.link(providerId, "OIDC", subject, linkingUserName.trim());
    } catch (IllegalStateException e) {
      log.debug("SSO linking conflict for provider {}: {}", providerId, e.getMessage());
      redirectLoginError(request, response, MSG_LINKING_CONFLICT);
      return;
    } catch (RuntimeException e) {
      log.error("SSO linking failed for provider {}", providerId);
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

  /** Whether the current request carries an authenticated CMS session for {@code userName}. */
  private static boolean authenticatedAs(HttpServletRequest request, String userName) {
    String expected = StringUtils.trimToNull(userName);
    if (expected == null) {
      return false;
    }
    Optional<String> current = PSSsoSessionAttributes.authenticatedUserName(request);
    return current
        .map(String::trim)
        .filter(name -> constantTimeEquals(name, expected))
        .isPresent();
  }

  /** Package-visible test seam for the linking callback (#8981). */
  void setAccountLinkService(IPSSsoAccountLinkService linkService) {
    this.linkServiceOverride = linkService;
  }

  /** Package-visible for tests that model two nodes sharing one store (#9547). */
  void setStateStore(IPSSsoStateStore stateStore) {
    if (stateStore != null) {
      this.stateStore = stateStore;
    }
  }

  /** Package-visible test seam for the OIDC servlet rate limiter (#9841). */
  void setRequestRateLimiter(PSSsoRequestRateLimiter requestRateLimiter) {
    this.requestRateLimiter =
        requestRateLimiter != null
            ? requestRateLimiter
            : PSSsoRequestRateLimiter.production();
  }

  /**
   * Enforce the SSO request rate limits (#9841) before any route handler runs: every route
   * consumes the per-source-IP budget and the state-allocating handshake routes ({@code /login},
   * {@code /callback}) also consume the per-provider budget. A throttled request receives HTTP 429
   * with a numeric {@code Retry-After} header and creates no HTTP session, state row, or IdP call.
   */
  private boolean rateLimitExceeded(
      HttpServletRequest request, HttpServletResponse response, String pathInfo)
      throws IOException {
    String handshakeProviderId = null;
    if (pathInfo.endsWith(SUFFIX_LOGIN)) {
      handshakeProviderId = providerIdFromPath(pathInfo, SUFFIX_LOGIN);
    } else if (pathInfo.endsWith(SUFFIX_CALLBACK)) {
      handshakeProviderId = providerIdFromPath(pathInfo, SUFFIX_CALLBACK);
    }
    if (requestRateLimiter.allow(request, handshakeProviderId)) {
      return false;
    }
    log.debug("SSO OIDC request throttled by rate limit for path {}", pathInfo);
    PSSsoRequestRateLimiter.writeRateLimitedResponse(response);
    return true;
  }

  int pendingLoginCount() {
    return stateStore.pendingOidcCount();
  }

  private static Subject buildSubject(PSSsoLoginResult result) {
    PSRoleEntry[] roleEntries =
        result.roles().stream().map(role -> new PSRoleEntry(role, 0)).toArray(PSRoleEntry[]::new);
    PSUserEntry entry = new PSUserEntry(result.userName(), 0, null, roleEntries, null, null);
    return PSJaasUtils.userEntryToSubject(entry, null);
  }

  private static String resolvePostLoginTarget(
      HttpServletRequest request, PSSsoLoginState pending) {
    String raw = pending.postLoginRedirect();
    if (StringUtils.isBlank(raw)) {
      return PSLoginServlet.resolveSafePostLoginRedirect(request, null);
    }
    return PSLoginServlet.resolveSafePostLoginRedirect(request, raw);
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
      HttpServletRequest request, HttpServletResponse response, PSSsoLoginState state) {
    if (state == null
        || !STATE_VALUE_PATTERN.matcher(StringUtils.defaultString(state.state())).matches()) {
      throw new IllegalStateException("SSO login state is malformed");
    }
    // Shared store (#9547): prune/bound/evict semantics live in the store implementation. The
    // browser-binding cookie carries this browser's pending states so the callback can prove it
    // is the browser that started the handshake (login-CSRF) without session affinity.
    stateStore.storePendingOidc(state);
    rememberPendingState(request, response, state.state());
  }

  private PSSsoLoginState takePendingLogin(
      HttpServletRequest request, HttpServletResponse response, String stateParam) {
    if (!STATE_VALUE_PATTERN.matcher(StringUtils.defaultString(stateParam)).matches()) {
      return null;
    }
    PSSsoLoginState stored;
    try {
      stored = stateStore.consumePendingOidc(stateParam, System.currentTimeMillis()).orElse(null);
    } catch (RuntimeException e) {
      // Fail closed: a store outage rejects the callback as an invalid state instead of issuing
      // a session.
      log.error("SSO state store unavailable during OIDC pending-login consume", e);
      return null;
    }
    if (stored == null || !constantTimeEquals(stateParam, stored.state())) {
      return null;
    }
    if (System.currentTimeMillis() - stored.createdAtEpochMs()
        > IPSSsoOidcLoginService.STATE_TTL_MILLIS) {
      return null;
    }
    // Single-use consume already burned the record; reject a callback that does not come from a
    // browser presenting this handshake's state binding.
    if (!browserBoundToState(request, stateParam)) {
      log.debug("SSO OIDC callback rejected: browser state binding missing or mismatched");
      return null;
    }
    // The handshake is consumed; drop its binding cookie so repeated starts cannot accumulate
    // cookies over the CMS context.
    clearStateCookie(request, response, stateCookieName(stateParam));
    return stored;
  }

  /** Whether this browser presents the pending state in its per-state {@value #STATE_COOKIE}. */
  private static boolean browserBoundToState(HttpServletRequest request, String stateParam) {
    HttpServletRequest req = request;
    Cookie[] cookies = req == null ? null : req.getCookies();
    if (cookies == null) {
      return false;
    }
    String expectedName = stateCookieName(stateParam);
    for (Cookie cookie : cookies) {
      if (cookie == null || !expectedName.equals(cookie.getName())) {
        continue;
      }
      if (constantTimeEquals(cookie.getValue(), stateParam)) {
        return true;
      }
    }
    return false;
  }

  /** Records {@code stateValue} in its own browser-binding cookie (per-handshake name). */
  private static void rememberPendingState(
      HttpServletRequest request, HttpServletResponse response, String stateValue) {
    String newName = stateCookieName(stateValue);
    List<Cookie> existing = existingStateCookies(request);
    int retained = 0;
    for (Cookie cookie : existing) {
      if (!cookie.getName().equals(newName)) {
        retained++;
      }
    }
    int toClear = Math.max(0, retained - (MAX_PENDING_LOGINS - 1));
    addStateCookie(request, response, stateValue);
    for (Cookie cookie : existing) {
      if (toClear <= 0) {
        break;
      }
      if (!cookie.getName().equals(newName)) {
        clearStateCookie(request, response, cookie.getName());
        toClear--;
      }
    }
  }

  private static void addStateCookie(
      HttpServletRequest request, HttpServletResponse response, String stateValue) {
    StringBuilder cookie =
        new StringBuilder()
            .append(stateCookieName(stateValue))
            .append('=')
            .append(stateValue)
            .append(";Path=")
            .append(stateCookiePath(request))
            .append(";Max-Age=")
            .append(IPSSsoOidcLoginService.STATE_TTL_MILLIS / 1000L)
            .append(";HttpOnly;SameSite=Lax");
    if (PSSecurityFilter.isSecureTransport(request)) {
      cookie.append(";Secure");
    }
    response.addHeader("Set-Cookie", cookie.toString());
  }

  private static void clearStateCookie(
      HttpServletRequest request, HttpServletResponse response, String cookieName) {
    StringBuilder cookie =
        new StringBuilder()
            .append(cookieName)
            .append("=;Path=")
            .append(stateCookiePath(request))
            .append(";Max-Age=0;HttpOnly;SameSite=Lax");
    if (PSSecurityFilter.isSecureTransport(request)) {
      cookie.append(";Secure");
    }
    response.addHeader("Set-Cookie", cookie.toString());
  }

  private static String stateCookiePath(HttpServletRequest request) {
    String path = StringUtils.trimToEmpty(request.getContextPath());
    return path.isEmpty() ? "/" : path;
  }

  /** Valid per-handshake state-binding cookies presented by the browser, in order. */
  private static List<Cookie> existingStateCookies(HttpServletRequest request) {
    List<Cookie> existing = new ArrayList<>();
    Cookie[] cookies = request == null ? null : request.getCookies();
    if (cookies == null) {
      return existing;
    }
    for (Cookie cookie : cookies) {
      if (cookie == null
          || !STATE_COOKIE_NAME_PATTERN.matcher(cookie.getName()).matches()) {
        continue;
      }
      if (STATE_VALUE_PATTERN.matcher(StringUtils.defaultString(cookie.getValue())).matches()) {
        existing.add(cookie);
      }
    }
    return existing;
  }

  /** Cookie name for one pending state: prefix plus a hash of the state value. */
  static String stateCookieName(String stateValue) {
    return STATE_COOKIE + "_" + IPSSsoStateStore.sha256Hex(stateValue).substring(0, 32);
  }

  private static boolean constantTimeEquals(String a, String b) {
    if (a == null || b == null) {
      return false;
    }
    return MessageDigest.isEqual(
        a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
  }

  private void redirectLoginError(
      HttpServletRequest request, HttpServletResponse response, String message) throws IOException {
    String ctxPath = StringUtils.trimToEmpty(request.getContextPath());
    String encoded = URLEncoder.encode(StringUtils.defaultString(message), StandardCharsets.UTF_8);
    String target = ctxPath + "/login?j_error=" + encoded;
    response.sendRedirect(target);
  }

  private String buildCallbackUrl(HttpServletRequest request, String providerId) {
    StringBuilder sb = new StringBuilder();
    String scheme = StringUtils.defaultIfBlank(request.getScheme(), "http");
    sb.append(scheme).append("://").append(request.getServerName());
    int port = request.getServerPort();
    boolean defaultPort =
        ("http".equalsIgnoreCase(scheme) && port == 80)
            || ("https".equalsIgnoreCase(scheme) && port == 443);
    if (port > 0 && !defaultPort) {
      sb.append(':').append(port);
    }
    sb.append(StringUtils.defaultString(request.getContextPath()));
    sb.append("/auth/sso/").append(providerId).append("/callback");
    return sb.toString();
  }

  static String providerIdFromPath(String pathInfo, String suffix) {
    if (pathInfo == null || suffix == null || !pathInfo.endsWith(suffix)) {
      return null;
    }
    int end = pathInfo.length() - suffix.length();
    if (end <= 1 || pathInfo.charAt(0) != '/') {
      return null;
    }
    String id = pathInfo.substring(1, end);
    if (id.contains("/") || !PROVIDER_ID_PATTERN.matcher(id).matches()) {
      return null;
    }
    return id;
  }

  private static String normalizePathInfo(String rawPathInfo) {
    String path = StringUtils.trimToEmpty(rawPathInfo);
    while (path.length() > 1 && path.endsWith("/")) {
      path = path.substring(0, path.length() - 1);
    }
    return path;
  }

  private IPSSsoOidcLoginService resolveService() {
    if (service != null) {
      return service;
    }
    try {
      return PSAuthServiceLocator.getSsoOidcLoginService();
    } catch (RuntimeException e) {
      log.debug("SSO OIDC login service unavailable: {}", e.getMessage());
      return null;
    }
  }

  /** Fixed, safe user-facing message for a rejection code (never echoes IdP data). */
  static String messageFor(PSSsoLoginException.ErrorCode code) {
    if (code == null) {
      return MSG_LOGIN_FAILED;
    }
    return switch (code) {
      case INVALID_STATE -> MSG_INVALID_STATE;
      case INVALID_NONCE,
          INVALID_SIGNATURE,
          INVALID_ISSUER,
          INVALID_AUDIENCE,
          INVALID_TOKEN,
          EXPIRED_TOKEN,
          TOKEN_NOT_YET_VALID,
          JWKS_FAILED ->
          MSG_IDP_UNVERIFIED;
      case PROVISIONING_DENIED -> MSG_PROVISIONING;
      case NO_ROLES -> MSG_NO_ROLES;
      case PROVIDER_NOT_FOUND, PROVIDER_DISABLED, PROVIDER_UNSUPPORTED -> MSG_PROVIDER_UNAVAILABLE;
      case INVALID_CODE, DISCOVERY_FAILED, TOKEN_EXCHANGE_FAILED, CONFIG_ERROR -> MSG_LOGIN_FAILED;
    };
  }

  private static void applySecurityHeaders(HttpServletResponse response) {
    response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    response.setHeader("Pragma", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");
  }
}
