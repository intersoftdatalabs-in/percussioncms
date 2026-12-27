/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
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
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Admin SCIM provisioning configuration (#9124, parent #8977). Every method requires the Admin
 * role. Bearer tokens are 32 random bytes (base64url); only their SHA-256 hash is persisted via
 * {@link ScimConfigStore}, and generate/rotate returns the plaintext exactly once (token material
 * is never logged).
 *
 * <p>Expiry and zero-downtime rotation (#9239): {@link #generateToken(Integer, Integer)} may set
 * an expiry on the new token and keep the superseded token valid for a bounded overlap grace
 * window, so an identity provider can switch credentials without downtime. The no-argument
 * generate keeps the pre-#9239 semantics (no expiry, previous token invalidated immediately).
 * {@link #revokePreviousToken()} ends the grace window early without touching the current token.
 */
@PSSiteManageBean
@Lazy
public class ScimAdminAdaptor implements IScimAdminAdaptor {

  private static final Logger log = LogManager.getLogger(ScimAdminAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to manage SCIM provisioning";

  private static final int TOKEN_BYTES = 32;

  /** Longest accepted token lifetime: ten years (generous, still bounded validation). */
  static final int MAX_EXPIRES_IN_DAYS = 3650;

  /** Longest accepted overlap grace window: seven days. */
  static final int MAX_OVERLAP_MINUTES = 7 * 24 * 60;

  private final ScimConfigStore store;
  private final BooleanSupplier adminChecker;
  private final Supplier<Instant> clock;

  @Autowired private IPSUserService userService;

  public ScimAdminAdaptor() {
    this(ScimConfigStore.production(), null);
  }

  ScimAdminAdaptor(ScimConfigStore store, BooleanSupplier adminChecker) {
    this(store, adminChecker, Instant::now);
  }

  ScimAdminAdaptor(ScimConfigStore store, BooleanSupplier adminChecker, Supplier<Instant> clock) {
    this.store = store != null ? store : ScimConfigStore.production();
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.clock = clock != null ? clock : Instant::now;
  }

  ScimAdminAdaptor(Supplier<Path> registryFile, BooleanSupplier adminChecker) {
    this(new ScimConfigStore(registryFile), adminChecker);
  }

  ScimAdminAdaptor(
      Supplier<Path> registryFile, BooleanSupplier adminChecker, Supplier<Instant> clock) {
    this(new ScimConfigStore(registryFile), adminChecker, clock);
  }

  @Override
  public ScimAdminConfig getConfig() {
    requireAdmin();
    return toWire(store.load());
  }

  @Override
  public synchronized ScimAdminConfig setEnabled(boolean enabled) {
    requireAdmin();
    ScimConfigStore.Config current = store.load();
    ScimConfigStore.Config next =
        new ScimConfigStore.Config(
            enabled,
            current.tokenHashHex(),
            current.tokenCreatedAt(),
            current.tokenExpiresAt(),
            current.previousTokenHashHex(),
            current.previousTokenExpiresAt());
    store.save(next);
    log.info("SCIM provisioning {} by Admin", enabled ? "enabled" : "disabled");
    auditScim(
        enabled ? ScimAuditErrorCodes.ENABLED : ScimAuditErrorCodes.DISABLED,
        "scim",
        "enabled=" + enabled);
    return toWire(next);
  }

  @Override
  public ScimTokenResult generateToken() {
    return generateToken(null, null);
  }

  @Override
  public synchronized ScimTokenResult generateToken(Integer expiresInDays, Integer overlapMinutes) {
    requireAdmin();
    int overlap = validateGenerationParams(expiresInDays, overlapMinutes);
    byte[] raw = new byte[TOKEN_BYTES];
    new SecureRandom().nextBytes(raw);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    Instant now = clock.get();
    String createdAt = now.toString();
    String expiresAt =
        expiresInDays == null ? null : now.plus(Duration.ofDays(expiresInDays)).toString();
    ScimConfigStore.Config current = store.load();
    String previousHash = null;
    String previousExpiresAt = null;
    if (overlap > 0
        && current.tokenHashHex() != null
        && !current.tokenHashHex().isBlank()
        && !ScimConfigStore.isExpiredForRotation(current, now)) {
      previousHash = current.tokenHashHex();
      Instant graceEnd = now.plus(Duration.ofMinutes(overlap));
      Instant previousOwnExpiry = ScimConfigStore.parseInstantOrNull(current.tokenExpiresAt());
      if (previousOwnExpiry != null && previousOwnExpiry.isBefore(graceEnd)) {
        graceEnd = previousOwnExpiry;
      }
      previousExpiresAt = graceEnd.toString();
    }
    store.save(
        new ScimConfigStore.Config(
            current.enabled(),
            ScimConfigStore.sha256Hex(token),
            createdAt,
            expiresAt,
            previousHash,
            previousExpiresAt));
    log.info(
        "SCIM bearer token generated/rotated by Admin (expiry={}, overlapUntil={})",
        expiresAt,
        previousExpiresAt);
    // Structured audit (#9238): never the token or its hash — only the issuance timestamp.
    auditScim(ScimAuditErrorCodes.TOKEN_GENERATED, "scim", "tokenCreatedAt=" + createdAt);
    return new ScimTokenResult(token, createdAt, expiresAt, previousExpiresAt);
  }

  /** Returns the effective overlap minutes (0 when {@code null}); rejects out-of-range input. */
  private static int validateGenerationParams(Integer expiresInDays, Integer overlapMinutes) {
    if (expiresInDays != null && (expiresInDays < 1 || expiresInDays > MAX_EXPIRES_IN_DAYS)) {
      throw new WebApplicationException(
          "expiresInDays must be between 1 and " + MAX_EXPIRES_IN_DAYS, 400);
    }
    int overlap = overlapMinutes == null ? 0 : overlapMinutes;
    if (overlap < 0 || overlap > MAX_OVERLAP_MINUTES) {
      throw new WebApplicationException(
          "overlapMinutes must be between 0 and " + MAX_OVERLAP_MINUTES, 400);
    }
    return overlap;
  }

  @Override
  public synchronized void revokeToken() {
    requireAdmin();
    ScimConfigStore.Config current = store.load();
    store.save(new ScimConfigStore.Config(current.enabled(), null, null, null, null, null));
    log.info("SCIM bearer token revoked by Admin");
    auditScim(
        ScimAuditErrorCodes.TOKEN_REVOKED,
        "scim",
        "tokenPresent=" + (current.tokenHashHex() != null && !current.tokenHashHex().isBlank()));
  }

  @Override
  public synchronized void revokePreviousToken() {
    requireAdmin();
    ScimConfigStore.Config current = store.load();
    boolean previousTokenPresent =
        current.previousTokenHashHex() != null && !current.previousTokenHashHex().isBlank();
    store.save(
        new ScimConfigStore.Config(
            current.enabled(),
            current.tokenHashHex(),
            current.tokenCreatedAt(),
            current.tokenExpiresAt(),
            null,
            null));
    // Never log token material; the previous token simply stops authenticating from now on.
    log.info("Previous SCIM bearer token revoked by Admin");
    // Structured audit (#9285): distinct from full TOKEN_REVOKED (SCIM-3004) — the current
    // token stays valid. Detail carries only whether a previous token was present, mirroring
    // revokeToken()'s tokenPresent; never the token or its hash.
    auditScim(
        ScimAuditErrorCodes.PREVIOUS_TOKEN_REVOKED,
        "scim",
        "previousTokenPresent=" + previousTokenPresent);
  }

  private ScimAdminConfig toWire(ScimConfigStore.Config config) {
    ScimAdminConfig wire = new ScimAdminConfig();
    wire.setEnabled(config.enabled());
    wire.setTokenConfigured(config.tokenHashHex() != null && !config.tokenHashHex().isBlank());
    wire.setTokenCreatedAt(config.tokenCreatedAt());
    wire.setTokenExpiresAt(config.tokenExpiresAt());
    // Only report the previous token as configured while its grace deadline is still in the
    // future: after the deadline the persisted hash remains on disk but authentication already
    // rejects it, so flagging it active would mislead the panel (Codex review, #9239).
    Instant previousExpiry = ScimConfigStore.parseInstantOrNull(config.previousTokenExpiresAt());
    boolean previousActive =
        config.previousTokenHashHex() != null
            && !config.previousTokenHashHex().isBlank()
            && previousExpiry != null
            && clock.get().isBefore(previousExpiry);
    wire.setPreviousTokenConfigured(previousActive);
    wire.setPreviousTokenExpiresAt(previousActive ? config.previousTokenExpiresAt() : null);
    return wire;
  }

  private void requireAdmin() {
    if (!adminChecker.getAsBoolean()) {
      throw new WebApplicationException(ADMIN_REQUIRED, 403);
    }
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
