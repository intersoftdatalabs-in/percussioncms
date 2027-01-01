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

import com.intsof.percussioncms.auditlog.codes.ScimAuditErrorCodes;
import com.percussion.rest.scim.IScimAdminAdaptor;
import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.rest.scim.ScimDeactivatedUser;
import com.percussion.rest.scim.ScimDeactivatedUsers;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimTokenCreateRequest;
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.rest.scim.ScimTokenSummary;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Admin SCIM provisioning configuration (#9124, #9366, parent #8977). Every method requires the
 * Admin role, and the high-risk mutations ({@code setEnabled}, {@code createToken}, {@code
 * revokeToken}, {@code clearDeactivatedUser}) additionally require recent MFA step-up when the
 * acting admin has an enrolled factor (#9707, #9800). Bearer tokens are named, scoped, and independently revocable (#9366): each has a
 * display name, a subset of {@link ScimScopes}, an optional expiry, and a non-secret id. Token
 * values are 32 random bytes (base64url); only their SHA-256 hash is persisted via {@link
 * ScimConfigStore}, and create returns the plaintext exactly once (token material is never
 * logged or audited). Revoking one token stops it authenticating immediately without touching
 * any other token.
 *
 * <p>Legacy single-token registries (including the #9239 expiry/overlap shape) still load: {@link
 * ScimConfigStore} migrates them into named full-scope entries (previous overlap slot kept as its
 * own expiring token) so existing deployments keep working until migrated or revoked.
 */
@PSSiteManageBean
@Lazy
public class ScimAdminAdaptor implements IScimAdminAdaptor {

  private static final Logger log = LogManager.getLogger(ScimAdminAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to manage SCIM provisioning";

  private static final int TOKEN_BYTES = 32;

  /** Longest accepted token name: 100 characters. */
  static final int MAX_NAME_LENGTH = 100;

  /** Longest accepted token lifetime: ten years (generous, still bounded validation). */
  static final int MAX_EXPIRES_IN_DAYS = 3650;

  private static final int TOKEN_ID_BYTES = 12;

  private final ScimConfigStore store;
  private final ScimDeactivationStore deactivations;
  private final BooleanSupplier adminChecker;
  private final Supplier<Instant> clock;

  @Autowired private IPSUserService userService;

  /**
   * MFA service for recent-step-up enforcement on high-risk SCIM mutations (#9707). Optional so
   * isolated unit contexts without the MFA bean still load, matching {@code AuthProfileAdaptor};
   * production Spring wiring supplies the bean.
   */
  @Autowired(required = false)
  private IPSMfaService mfaService;

  /** Current-session seam for step-up checks; defaults to the request-bound session. */
  Supplier<HttpSession> sessionSupplier = AuthMfaAdaptor::resolveCurrentSession;

  @Autowired(required = false)
  public void setMfaService(IPSMfaService mfaService) {
    this.mfaService = mfaService;
  }

  /** Package-visible seam for isolated unit tests. */
  void setSessionSupplier(Supplier<HttpSession> sessionSupplier) {
    this.sessionSupplier =
        sessionSupplier != null ? sessionSupplier : AuthMfaAdaptor::resolveCurrentSession;
  }

  public ScimAdminAdaptor() {
    this(ScimConfigStore.production(), null);
  }

  ScimAdminAdaptor(ScimConfigStore store, BooleanSupplier adminChecker) {
    this(store, ScimDeactivationStore.production(), adminChecker, Instant::now);
  }

  ScimAdminAdaptor(ScimConfigStore store, BooleanSupplier adminChecker, Supplier<Instant> clock) {
    this(store, ScimDeactivationStore.production(), adminChecker, clock);
  }

  ScimAdminAdaptor(
      ScimConfigStore store,
      ScimDeactivationStore deactivations,
      BooleanSupplier adminChecker,
      Supplier<Instant> clock) {
    this.store = store != null ? store : ScimConfigStore.production();
    this.deactivations =
        deactivations != null ? deactivations : ScimDeactivationStore.production();
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.clock = clock != null ? clock : Instant::now;
  }

  ScimAdminAdaptor(Supplier<Path> registryFile, BooleanSupplier adminChecker) {
    this(
        new ScimConfigStore(registryFile),
        deactivationStoreFor(registryFile),
        adminChecker,
        Instant::now);
  }

  ScimAdminAdaptor(
      Supplier<Path> registryFile, BooleanSupplier adminChecker, Supplier<Instant> clock) {
    this(new ScimConfigStore(registryFile), deactivationStoreFor(registryFile), adminChecker, clock);
  }

  /**
   * Derive the deactivated-user registry beside the SCIM config file (same layout as {@link
   * ScimProvisioningAdaptor}).
   */
  private static ScimDeactivationStore deactivationStoreFor(Supplier<Path> registryFile) {
    return new ScimDeactivationStore(
        () -> {
          Path configFile = registryFile == null ? null : registryFile.get();
          return configFile == null
              ? null
              : configFile.resolveSibling(ScimDeactivationStore.REGISTRY_FILE_NAME);
        });
  }

  @Override
  public ScimAdminConfig getConfig() {
    requireAdmin();
    return toWire(store.load());
  }

  @Override
  public ScimAdminConfig setEnabled(boolean enabled) {
    requireAdmin();
    requireStepUpIfEnrolled();
    ScimConfigStore.Config next =
        store.update(current -> new ScimConfigStore.Config(enabled, current.tokens()));
    log.info("SCIM provisioning {} by Admin", enabled ? "enabled" : "disabled");
    auditScim(
        enabled ? ScimAuditErrorCodes.ENABLED : ScimAuditErrorCodes.DISABLED,
        "scim",
        "enabled=" + enabled);
    return toWire(next);
  }

  @Override
  public ScimTokenResult createToken(ScimTokenCreateRequest request) {
    requireAdmin();
    requireStepUpIfEnrolled();
    String name = validateName(request);
    List<String> scopes = validateScopes(request);
    Instant now = clock.get();
    String expiresAt = validateExpiry(request, now);
    String createdAt = now.toString();
    byte[] raw = new byte[TOKEN_BYTES];
    new SecureRandom().nextBytes(raw);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    String tokenHash = ScimConfigStore.sha256Hex(token);
    String[] tokenIdHolder = new String[1];
    // Duplicate-name check + id allocation + append happen atomically under the registry lock so a
    // concurrent last-used update or second admin call cannot lose or duplicate a token.
    store.update(
        current -> {
          for (ScimConfigStore.Token existing : current.tokens()) {
            if (existing.name() != null && existing.name().equalsIgnoreCase(name)) {
              throw new WebApplicationException(
                  "A SCIM token named \"" + name + "\" already exists", 400);
            }
          }
          String tokenId = newTokenId(current.tokens());
          tokenIdHolder[0] = tokenId;
          List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
          tokens.add(
              new ScimConfigStore.Token(
                  tokenId,
                  name,
                  scopes,
                  tokenHash,
                  createdAt,
                  expiresAt,
                  null));
          return new ScimConfigStore.Config(current.enabled(), tokens);
        });
    String tokenId = tokenIdHolder[0];
    log.info(
        "SCIM bearer token created by Admin (id={}, name={}, scopes={}, expiresAt={})",
        tokenId,
        name,
        scopes,
        expiresAt);
    // Structured audit (#9238): never the token or its hash — only non-secret metadata.
    auditScim(
        ScimAuditErrorCodes.TOKEN_GENERATED,
        "scim/token/" + tokenId,
        "tokenId=" + tokenId + " name=" + name + " scopes=" + scopes + " expiresAt=" + expiresAt);
    return new ScimTokenResult(token, tokenId, name, scopes, createdAt, expiresAt);
  }

  @Override
  public void revokeToken(String tokenId) {
    requireAdmin();
    requireStepUpIfEnrolled();
    if (StringUtils.isBlank(tokenId)) {
      throw new WebApplicationException("token id is required", 400);
    }
    ScimConfigStore.Token[] revokedHolder = new ScimConfigStore.Token[1];
    store.update(
        current -> {
          List<ScimConfigStore.Token> remaining = new ArrayList<>();
          ScimConfigStore.Token revoked = null;
          for (ScimConfigStore.Token token : current.tokens()) {
            if (tokenId.equals(token.id())) {
              revoked = token;
            } else {
              remaining.add(token);
            }
          }
          if (revoked == null) {
            throw new WebApplicationException("SCIM token not found: " + tokenId, 404);
          }
          revokedHolder[0] = revoked;
          return new ScimConfigStore.Config(current.enabled(), remaining);
        });
    ScimConfigStore.Token revoked = revokedHolder[0];
    log.info("SCIM bearer token revoked by Admin (id={}, name={})", tokenId, revoked.name());
    auditScim(
        ScimAuditErrorCodes.TOKEN_REVOKED,
        "scim/token/" + tokenId,
        "tokenId=" + tokenId + " name=" + revoked.name());
  }

  @Override
  public ScimDeactivatedUsers listDeactivatedUsers() {
    requireAdmin();
    List<String> names = new ArrayList<>(deactivations.deactivatedUserNames());
    names.sort(String.CASE_INSENSITIVE_ORDER);
    List<ScimDeactivatedUser> users = new ArrayList<>(names.size());
    for (String name : names) {
      users.add(new ScimDeactivatedUser(name));
    }
    return new ScimDeactivatedUsers(users);
  }

  @Override
  public void clearDeactivatedUser(String userName) {
    requireAdmin();
    requireStepUpIfEnrolled();
    String normalized = ScimDeactivationStore.normalizeName(userName);
    if (normalized == null) {
      throw new WebApplicationException("userName is required", 400);
    }
    boolean removed;
    try {
      removed = deactivations.clearDeactivated(normalized);
    } catch (IllegalStateException e) {
      throw new WebApplicationException("SCIM deactivation registry is unreadable", 500);
    }
    if (!removed) {
      throw new WebApplicationException(
          "SCIM deactivated user not found: " + userName.trim(), 404);
    }
    log.info("SCIM deactivated user reactivated by Admin (userName={})", normalized);
    auditScim(
        ScimAuditErrorCodes.USER_REACTIVATED,
        "scim/deactivated-users/" + normalized,
        "userName=" + normalized);
  }

  private static String validateName(ScimTokenCreateRequest request) {
    if (request == null) {
      throw new WebApplicationException("request body is required", 400);
    }
    String name = request.getName() == null ? "" : request.getName().trim();
    if (name.isEmpty()) {
      throw new WebApplicationException("name is required", 400);
    }
    if (name.length() > MAX_NAME_LENGTH) {
      throw new WebApplicationException(
          "name must be at most " + MAX_NAME_LENGTH + " characters", 400);
    }
    return name;
  }

  private static List<String> validateScopes(ScimTokenCreateRequest request) {
    if (request.getScopes() == null || request.getScopes().isEmpty()) {
      throw new WebApplicationException(
          "scopes must include at least one of: " + String.join(", ", ScimScopes.ALL), 400);
    }
    Set<String> requested = new LinkedHashSet<>();
    for (String raw : request.getScopes()) {
      String normalized = ScimScopes.normalize(raw);
      if (normalized == null) {
        continue;
      }
      if (!ScimScopes.isSupported(normalized)) {
        throw new WebApplicationException(
            "Unsupported SCIM scope: "
                + raw
                + " (supported: "
                + String.join(", ", ScimScopes.ALL)
                + ")",
            400);
      }
      requested.add(normalized);
    }
    if (requested.isEmpty()) {
      throw new WebApplicationException(
          "scopes must include at least one of: " + String.join(", ", ScimScopes.ALL), 400);
    }
    // Canonical allowlist order for deterministic storage/display.
    List<String> canonical = new ArrayList<>();
    for (String scope : ScimScopes.ALL) {
      if (requested.contains(scope)) {
        canonical.add(scope);
      }
    }
    return canonical;
  }

  private static String validateExpiry(ScimTokenCreateRequest request, Instant now) {
    Integer expiresInDays = request.getExpiresInDays();
    if (expiresInDays == null) {
      return null;
    }
    if (expiresInDays < 1 || expiresInDays > MAX_EXPIRES_IN_DAYS) {
      throw new WebApplicationException(
          "expiresInDays must be between 1 and " + MAX_EXPIRES_IN_DAYS, 400);
    }
    return now.plus(Duration.ofDays(expiresInDays)).toString();
  }

  private static String newTokenId(List<ScimConfigStore.Token> existing) {
    Set<String> ids = new LinkedHashSet<>();
    for (ScimConfigStore.Token token : existing) {
      if (token.id() != null) {
        ids.add(token.id());
      }
    }
    for (int attempt = 0; attempt < 5; attempt++) {
      byte[] raw = new byte[TOKEN_ID_BYTES];
      new SecureRandom().nextBytes(raw);
      String id = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
      if (!ids.contains(id)) {
        return id;
      }
    }
    throw new IllegalStateException("Unable to allocate a unique SCIM token id");
  }

  private ScimAdminConfig toWire(ScimConfigStore.Config config) {
    ScimAdminConfig wire = new ScimAdminConfig();
    wire.setEnabled(config.enabled());
    wire.setTokenConfigured(!config.tokens().isEmpty());
    List<ScimTokenSummary> summaries = new ArrayList<>();
    for (ScimConfigStore.Token token : config.tokens()) {
      summaries.add(
          new ScimTokenSummary(
              token.id(),
              token.name(),
              token.scopes(),
              token.createdAt(),
              token.expiresAt(),
              token.lastUsedAt()));
    }
    wire.setTokens(summaries);
    return wire;
  }

  private void requireAdmin() {
    if (!adminChecker.getAsBoolean()) {
      throw new WebApplicationException(ADMIN_REQUIRED, 403);
    }
  }

  /**
   * Recent-MFA step-up for high-risk SCIM mutations (#9707): when the acting admin has an enrolled
   * MFA factor, {@link IPSMfaService#requireStepUpIfEnrolled} throws {@code
   * PSStepUpRequiredException} (mapped to HTTP 428 by the REST resource) until the admin
   * re-verifies in this session; unenrolled admins pass through. A missing MFA service (isolated
   * unit contexts) skips the check, matching {@code AuthProfileAdaptor}.
   */
  private void requireStepUpIfEnrolled() {
    if (mfaService == null) {
      return;
    }
    mfaService.requireStepUpIfEnrolled(resolveActor(), sessionSupplier.get());
  }

  /** Current CMS user name for audit attribution; {@code "unknown"} when unavailable (#9238). */
  private String resolveActor() {
    if (userService == null) {
      return "unknown";
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current != null && StringUtils.isNotBlank(current.getName())) {
        return current.getName().trim();
      }
    } catch (Exception e) {
      log.debug("Unable to resolve current user for SCIM audit: {}", e.getMessage());
    }
    return "unknown";
  }

  /**
   * Emits a structured SCIM audit event (#9238). Failures are swallowed (debug-logged) so an
   * audit sink problem never fails the configuration mutation itself.
   */
  private void auditScim(ScimAuditErrorCodes code, String target, String detail) {
    try {
      PSSystemAuditLogger.scimEvent(code, resolveActor(), target, detail);
    } catch (RuntimeException e) {
      log.debug("SCIM audit emission skipped for {}: {}", code, e.getMessage());
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }
}
