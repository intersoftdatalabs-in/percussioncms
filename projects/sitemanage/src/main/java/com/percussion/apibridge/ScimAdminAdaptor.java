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
import com.percussion.rest.scim.ScimTokenRotateRequest;
import com.percussion.rest.scim.ScimTokenSummary;
import com.percussion.rest.scim.ScimTokenUpdateRequest;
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
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Admin SCIM provisioning configuration (#9124, #9366, #9910, parent #8977). Every method
 * requires the Admin role, and the high-risk mutations ({@code setEnabled}, {@code createToken},
 * {@code updateToken}, {@code rotateToken}, {@code revokeToken}, {@code clearDeactivatedUser})
 * additionally require recent MFA step-up when the acting admin has an enrolled factor (#9707,
 * #9800). Bearer tokens are named, scoped, and independently revocable (#9366): each has a
 * display name, a subset of {@link ScimScopes}, an optional expiry, and a non-secret id. Token
 * values are 32 random bytes (base64url); only their SHA-256 hash is persisted via {@link
 * ScimConfigStore}, and create/rotate return the plaintext exactly once (token material is never
 * logged or audited). Revoking one token stops it authenticating immediately without touching
 * any other token.
 *
 * <p>In-place metadata edits ({@link #updateToken}) change only the name, scopes, and expiry so
 * the existing secret keeps working; secret rotation ({@link #rotateToken}) mints a new secret
 * under the same token id and either revokes the old secret immediately or keeps it as a
 * temporary expiring "previous" token entry for the requested overlap grace (#9910).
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

  /** Longest accepted rotation overlap grace: seven days; longer grace windows are rejected. */
  static final int MAX_OVERLAP_MINUTES = 7 * 24 * 60;

  /** Name suffix for the temporary old-secret entry kept during a rotation overlap grace. */
  static final String PREVIOUS_TOKEN_SUFFIX = " (previous)";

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
    if (request == null) {
      throw new WebApplicationException("request body is required", 400);
    }
    String name = validateName(request.getName());
    List<String> scopes = validateScopes(request.getScopes());
    Instant now = clock.get();
    String expiresAt = validateExpiryDays(request.getExpiresInDays(), now);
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
  public ScimTokenSummary updateToken(String tokenId, ScimTokenUpdateRequest request) {
    requireAdmin();
    requireStepUpIfEnrolled();
    if (StringUtils.isBlank(tokenId)) {
      throw new WebApplicationException("token id is required", 400);
    }
    if (request == null) {
      throw new WebApplicationException("request body is required", 400);
    }
    String name = validateName(request.getName());
    List<String> scopes = validateScopes(request.getScopes());
    boolean clearExpiry = Boolean.TRUE.equals(request.getClearExpiry());
    if (clearExpiry && request.getExpiresInDays() != null) {
      throw new WebApplicationException(
          "expiresInDays and clearExpiry are mutually exclusive", 400);
    }
    Instant now = clock.get();
    String requestedExpiresAt = validateExpiryDays(request.getExpiresInDays(), now);
    ScimConfigStore.Token[] updatedHolder = new ScimConfigStore.Token[1];
    // Atomic read-modify-write under the shared registry lock (#9910): the not-found and
    // duplicate-name checks run inside the mutation so no concurrent admin write can interleave
    // between validation and save, and the existing secret hash/createdAt/lastUsedAt are kept.
    store.update(
        current -> {
          List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
          int index = indexOfToken(tokens, tokenId);
          if (index < 0) {
            throw new WebApplicationException("SCIM token not found: " + tokenId, 404);
          }
          for (int i = 0; i < tokens.size(); i++) {
            if (i == index) {
              continue;
            }
            ScimConfigStore.Token other = tokens.get(i);
            if (other.name() != null && other.name().equalsIgnoreCase(name)) {
              throw new WebApplicationException(
                  "A SCIM token named \"" + name + "\" already exists", 400);
            }
          }
          ScimConfigStore.Token existing = tokens.get(index);
          String expiresAt =
              clearExpiry
                  ? null
                  : (requestedExpiresAt != null ? requestedExpiresAt : existing.expiresAt());
          ScimConfigStore.Token updated = existing.withMetadata(name, scopes, expiresAt);
          tokens.set(index, updated);
          updatedHolder[0] = updated;
          return new ScimConfigStore.Config(current.enabled(), tokens);
        });
    ScimConfigStore.Token updated = updatedHolder[0];
    log.info(
        "SCIM bearer token metadata updated by Admin (id={}, name={}, scopes={}, expiresAt={})",
        tokenId,
        updated.name(),
        updated.scopes(),
        updated.expiresAt());
    auditScim(
        ScimAuditErrorCodes.TOKEN_UPDATED,
        "scim/token/" + tokenId,
        "tokenId="
            + tokenId
            + " name="
            + updated.name()
            + " scopes="
            + updated.scopes()
            + " expiresAt="
            + updated.expiresAt());
    return toSummary(updated);
  }

  @Override
  public ScimTokenResult rotateToken(String tokenId, ScimTokenRotateRequest request) {
    requireAdmin();
    requireStepUpIfEnrolled();
    if (StringUtils.isBlank(tokenId)) {
      throw new WebApplicationException("token id is required", 400);
    }
    int overlapMinutes = validateOverlap(request);
    Instant now = clock.get();
    String requestedExpiresAt =
        validateExpiryDays(request == null ? null : request.getExpiresInDays(), now);
    byte[] raw = new byte[TOKEN_BYTES];
    new SecureRandom().nextBytes(raw);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    String tokenHash = ScimConfigStore.sha256Hex(token);
    ScimConfigStore.Token[] rotatedHolder = new ScimConfigStore.Token[1];
    // Minting and storing the new secret hash plus the optional overlap grace entry happen
    // atomically under the shared registry lock (#9910): the token id, name, scopes, and (unless
    // overridden) expiry are preserved, lastUsedAt is cleared, and with overlapMinutes > 0 the old
    // hash becomes a temporary expiring "previous" token so the old secret keeps authenticating
    // only until the grace deadline (and never beyond its own original expiry).
    store.update(
        current -> {
          List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
          int index = indexOfToken(tokens, tokenId);
          if (index < 0) {
            throw new WebApplicationException("SCIM token not found: " + tokenId, 404);
          }
          ScimConfigStore.Token existing = tokens.get(index);
          String expiresAt = requestedExpiresAt != null ? requestedExpiresAt : existing.expiresAt();
          ScimConfigStore.Token rotated =
              existing.withRotatedSecret(tokenHash, now.toString(), expiresAt);
          tokens.set(index, rotated);
          if (overlapMinutes > 0) {
            Instant grace = now.plus(Duration.ofMinutes(overlapMinutes));
            Instant originalExpiry = ScimConfigStore.parseInstantOrNull(existing.expiresAt());
            String previousExpiresAt =
                originalExpiry != null && originalExpiry.isBefore(grace)
                    ? originalExpiry.toString()
                    : grace.toString();
            tokens.add(
                new ScimConfigStore.Token(
                    newTokenId(current.tokens()),
                    previousTokenName(existing.name(), tokens),
                    existing.scopes(),
                    existing.hashHex(),
                    existing.createdAt(),
                    previousExpiresAt,
                    null));
          }
          rotatedHolder[0] = rotated;
          return new ScimConfigStore.Config(current.enabled(), tokens);
        });
    ScimConfigStore.Token rotated = rotatedHolder[0];
    log.info(
        "SCIM bearer token rotated by Admin (id={}, name={}, scopes={}, expiresAt={},"
            + " overlapMinutes={})",
        tokenId,
        rotated.name(),
        rotated.scopes(),
        rotated.expiresAt(),
        overlapMinutes);
    auditScim(
        ScimAuditErrorCodes.TOKEN_ROTATED,
        "scim/token/" + tokenId,
        "tokenId="
            + tokenId
            + " name="
            + rotated.name()
            + " scopes="
            + rotated.scopes()
            + " expiresAt="
            + rotated.expiresAt()
            + " overlapMinutes="
            + overlapMinutes);
    return new ScimTokenResult(
        token,
        tokenId,
        rotated.name(),
        rotated.scopes(),
        rotated.createdAt(),
        rotated.expiresAt());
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

  private static String validateName(String rawName) {
    String name = rawName == null ? "" : rawName.trim();
    if (name.isEmpty()) {
      throw new WebApplicationException("name is required", 400);
    }
    if (name.length() > MAX_NAME_LENGTH) {
      throw new WebApplicationException(
          "name must be at most " + MAX_NAME_LENGTH + " characters", 400);
    }
    return name;
  }

  private static List<String> validateScopes(List<String> rawScopes) {
    if (rawScopes == null || rawScopes.isEmpty()) {
      throw new WebApplicationException(
          "scopes must include at least one of: " + String.join(", ", ScimScopes.ALL), 400);
    }
    Set<String> requested = new LinkedHashSet<>();
    for (String raw : rawScopes) {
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

  private static String validateExpiryDays(Integer expiresInDays, Instant now) {
    if (expiresInDays == null) {
      return null;
    }
    if (expiresInDays < 1 || expiresInDays > MAX_EXPIRES_IN_DAYS) {
      throw new WebApplicationException(
          "expiresInDays must be between 1 and " + MAX_EXPIRES_IN_DAYS, 400);
    }
    return now.plus(Duration.ofDays(expiresInDays)).toString();
  }

  private static int validateOverlap(ScimTokenRotateRequest request) {
    if (request == null || request.getOverlapMinutes() == null) {
      return 0;
    }
    int overlapMinutes = request.getOverlapMinutes();
    if (overlapMinutes < 0 || overlapMinutes > MAX_OVERLAP_MINUTES) {
      throw new WebApplicationException(
          "overlapMinutes must be between 0 and " + MAX_OVERLAP_MINUTES, 400);
    }
    return overlapMinutes;
  }

  /** Index of the token with {@code tokenId} in {@code tokens}, or {@code -1} when absent. */
  private static int indexOfToken(List<ScimConfigStore.Token> tokens, String tokenId) {
    for (int i = 0; i < tokens.size(); i++) {
      if (tokenId.equals(tokens.get(i).id())) {
        return i;
      }
    }
    return -1;
  }

  /**
   * Name for the temporary old-secret entry kept during a rotation overlap grace (#9910),
   * unique (case-insensitive) among {@code existing} token names so repeated overlap rotations
   * or a pre-existing token with the default suffix never create a duplicate name that would
   * block metadata-only edits. The original name is truncated so every suffixed candidate stays
   * within the normal name length bound.
   */
  private static String previousTokenName(
      String originalName, List<ScimConfigStore.Token> existing) {
    Set<String> taken = new HashSet<>();
    for (ScimConfigStore.Token token : existing) {
      if (token.name() != null) {
        taken.add(token.name().toLowerCase(Locale.ROOT));
      }
    }
    String base = originalName == null ? "" : originalName;
    for (int attempt = 1; attempt <= 999; attempt++) {
      String suffix =
          attempt == 1 ? PREVIOUS_TOKEN_SUFFIX : " (previous " + attempt + ")";
      int maxBase = MAX_NAME_LENGTH - suffix.length();
      String candidateBase = base.length() > maxBase ? base.substring(0, maxBase) : base;
      String candidate = candidateBase + suffix;
      if (!taken.contains(candidate.toLowerCase(Locale.ROOT))) {
        return candidate;
      }
    }
    throw new IllegalStateException("Unable to allocate a unique SCIM previous token name");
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
      summaries.add(toSummary(token));
    }
    wire.setTokens(summaries);
    return wire;
  }

  private static ScimTokenSummary toSummary(ScimConfigStore.Token token) {
    return new ScimTokenSummary(
        token.id(),
        token.name(),
        token.scopes(),
        token.createdAt(),
        token.expiresAt(),
        token.lastUsedAt());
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
