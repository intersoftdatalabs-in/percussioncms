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

import com.percussion.rest.scim.ScimScopes;
import com.percussion.server.PSServer;
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.scim.PSScimConfigState;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.function.UnaryOperator;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * JSON-registry store for SCIM provisioning configuration (#9124, #9366, #9910): the enabled flag
 * plus named, scoped bearer tokens, including in-place metadata edits and secret rotation via the
 * atomic {@link #update} seam and the {@link Token#withMetadata} / {@link Token#withRotatedSecret}
 * mutators. Only SHA-256 hashes (hex) of token values are persisted under
 * {@code rxconfig/Scim/scim-config.json} below the Rx dir (same portable-NIO/atomic-write pattern
 * as {@link SsoIdpConfigAdaptor}); plaintext tokens are never stored or logged. Corrupt or missing
 * registries read as disabled/unconfigured (fail-closed).
 *
 * <p>Backward compatibility (#9366): a legacy pre-#9366 registry carrying a single {@code
 * tokenHash}/{@code tokenCreatedAt}/{@code tokenExpiresAt} (and optional {@code
 * previousTokenHash}/{@code previousTokenExpiresAt} overlap slot) loads as one or two named
 * tokens using the full scope set, so existing single-token deployments keep authenticating
 * until an administrator creates named tokens or revokes the migrated entry. The next save
 * writes the new {@code tokens} array format. The previous overlap slot migrates only when it
 * carries an explicit {@code previousTokenExpiresAt}: pre-#9366 authentication rejected an
 * expiry-less previous token outright, so migrating one would silently upgrade a dead grace
 * credential into a permanent full-scope token (fail-open).
 */
class ScimConfigStore {

  private static final Logger log = LogManager.getLogger(ScimConfigStore.class);

  static final String REGISTRY_DIR_NAME = "Scim";
  static final String REGISTRY_FILE_NAME = "scim-config.json";

  /** Stable id/name for a token migrated from a legacy single-token config file. */
  static final String LEGACY_TOKEN_ID = "legacy";

  static final String LEGACY_TOKEN_NAME = "Legacy token";
  static final String LEGACY_PREVIOUS_TOKEN_ID = "legacy-previous";
  static final String LEGACY_PREVIOUS_TOKEN_NAME = "Legacy previous token";

  /** Minimum interval between persisted {@code lastUsedAt} updates for one token. */
  static final long LAST_USED_THROTTLE_SECONDS = 60;

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  /**
   * Shared per-registry-file monitors so every {@link ScimConfigStore} instance pointing at the
   * same file (the Admin adaptor, the provisioning adaptor, and tests) serializes
   * read-modify-write mutations and last-used updates on the same lock. Without this, a
   * {@code markUsed()} save could overwrite a concurrent admin create/revoke with a stale
   * snapshot (resurrecting a revoked token or dropping a new one).
   */
  private static final ConcurrentHashMap<String, Object> REGISTRY_LOCKS = new ConcurrentHashMap<>();

  private static final Object NULL_PATH_LOCK = new Object();

  /** Maximum optimistic-locking retries for a database configuration mutation. */
  static final int MAX_DB_UPDATE_ATTEMPTS = 10;

  private final Supplier<Path> registryFile;

  /** Database store shared across cluster nodes (#9705); {@code null} keeps the JSON registry. */
  private final IPSScimStateStore dbStore;

  /**
   * One named bearer token. {@code hashHex} is the SHA-256 hex digest of the token plaintext;
   * {@code expiresAt} and {@code lastUsedAt} are ISO-8601 instants ({@link Instant#toString()}) as
   * persisted. A {@code null} expiry means the token never expires.
   */
  record Token(
      String id,
      String name,
      List<String> scopes,
      String hashHex,
      String createdAt,
      String expiresAt,
      String lastUsedAt) {

    Token {
      scopes = scopes == null ? List.of() : List.copyOf(scopes);
    }

    Token withLastUsedAt(String newLastUsedAt) {
      return new Token(id, name, scopes, hashHex, createdAt, expiresAt, newLastUsedAt);
    }

    /**
     * Copy with updated non-secret metadata (#9910): display name, scopes, and expiry. The token
     * id, secret hash, creation time, and last-used timestamp are preserved so an in-place
     * metadata edit never rotates the secret.
     */
    Token withMetadata(String newName, List<String> newScopes, String newExpiresAt) {
      return new Token(id, newName, newScopes, hashHex, createdAt, newExpiresAt, lastUsedAt);
    }

    /**
     * Copy carrying a freshly minted secret hash (#9910): the creation timestamp moves to the
     * rotation instant and {@code lastUsedAt} is cleared because the new secret has never
     * authenticated a request. Callers supply the preserved or overridden expiry; the id, name,
     * and scopes are kept for the rotated entry unless the caller builds a separate previous-secret
     * entry.
     */
    Token withRotatedSecret(String newHashHex, String newCreatedAt, String newExpiresAt) {
      return new Token(id, name, scopes, newHashHex, newCreatedAt, newExpiresAt, null);
    }
  }

  /**
   * Immutable snapshot of the registry: enabled flag plus the ordered list of named tokens.
   * Legacy constructors translate pre-#9366 three/six-field shapes into a migrated token list
   * (full scopes; previous overlap slot kept as its own expiring token) for tests and fixtures.
   */
  record Config(boolean enabled, List<Token> tokens) {

    Config {
      tokens = tokens == null ? List.of() : List.copyOf(tokens);
    }

    /** Legacy single-token shape (pre-#9239 file/fixtures): no expiry, no previous token. */
    Config(boolean enabled, String tokenHashHex, String tokenCreatedAt) {
      this(
          enabled,
          legacyTokens(tokenHashHex, tokenCreatedAt, null, null, null));
    }

    /**
     * Legacy expiry/overlap shape (#9239 file/fixtures): maps the primary and previous overlap
     * slot into two expiring full-scope tokens for backward-compatible authentication tests. A
     * previous token without an explicit expiry is not migrated (see {@link #legacyTokens}).
     */
    Config(
        boolean enabled,
        String tokenHashHex,
        String tokenCreatedAt,
        String tokenExpiresAt,
        String previousTokenHashHex,
        String previousTokenExpiresAt) {
      this(
          enabled,
          legacyTokens(
              tokenHashHex,
              tokenCreatedAt,
              tokenExpiresAt,
              previousTokenHashHex,
              previousTokenExpiresAt));
    }

    private static List<Token> legacyTokens(
        String tokenHashHex,
        String tokenCreatedAt,
        String tokenExpiresAt,
        String previousTokenHashHex,
        String previousTokenExpiresAt) {
      List<Token> migrated = new ArrayList<>();
      if (tokenHashHex != null && !tokenHashHex.isBlank()) {
        migrated.add(
            new Token(
                LEGACY_TOKEN_ID,
                LEGACY_TOKEN_NAME,
                ScimScopes.ALL,
                tokenHashHex,
                tokenCreatedAt,
                tokenExpiresAt,
                null));
      }
      // The previous overlap slot required an explicit grace deadline before #9366
      // (previousTokenExpiresAt != null); an expiry-less or blank-expiry previous token never
      // authenticated. Skip it instead of migrating it into a permanent full-scope token.
      // The primary slot keeps the legacy semantics above: a null expiry never expires.
      if (previousTokenHashHex != null
          && !previousTokenHashHex.isBlank()
          && previousTokenExpiresAt != null
          && !previousTokenExpiresAt.isBlank()) {
        migrated.add(
            new Token(
                LEGACY_PREVIOUS_TOKEN_ID,
                LEGACY_PREVIOUS_TOKEN_NAME,
                ScimScopes.ALL,
                previousTokenHashHex,
                null,
                previousTokenExpiresAt,
                null));
      }
      return migrated;
    }
  }

  private static final Config EMPTY = new Config(false, List.of());

  ScimConfigStore(Supplier<Path> registryFile) {
    this.registryFile = registryFile;
    this.dbStore = null;
  }

  /** Database-backed store shared across cluster nodes (#9705). */
  ScimConfigStore(IPSScimStateStore dbStore) {
    this.registryFile = ScimConfigStore::defaultRegistryFile;
    this.dbStore = dbStore;
  }

  static ScimConfigStore production() {
    IPSScimStateStore db = ScimStateStoreResolver.dbStore();
    return db != null
        ? new ScimConfigStore(db)
        : new ScimConfigStore(ScimConfigStore::defaultRegistryFile);
  }

  /** True when SCIM provisioning state persists in the shared cluster database (#9705/#9798). */
  boolean isDatabaseBacked() {
    return dbStore != null;
  }

  /**
   * True when the one-time legacy JSON import marker is recorded in the database (#9705).
   * Fail-soft {@code false} on a store outage (mirroring {@code SsoIdpConfigAdaptor}): readiness
   * pairs this with the unknown token count (-1) to report WARN instead of dropping the check.
   */
  boolean isLegacyImportRecorded() {
    if (dbStore == null) {
      return false;
    }
    try {
      return dbStore.isLegacyImportRecorded();
    } catch (RuntimeException e) {
      log.debug("SCIM legacy import marker unavailable: {}", e.getMessage());
      return false;
    }
  }

  /**
   * Secret-free configured bearer-token count for readiness reporting (#9798): {@code -1} when
   * the count is unknown. This deliberately bypasses {@link #load()}, which fails closed to
   * {@link #EMPTY} (zero tokens) on any storage error — through that seam a database/file read
   * failure would report a healthy zero instead of unknown, and readiness would PASS while
   * provisioning is unavailable (#9825 review). A genuinely absent registry still counts as 0.
   */
  int tokenCountForReadiness() {
    try {
      if (dbStore != null) {
        return toConfig(dbStore.loadConfig()).tokens().size();
      }
      Path file = registryFile.get();
      if (file == null || !Files.exists(file)) {
        return 0;
      }
      synchronized (lockFor(file)) {
        return parseConfigJson(Files.readString(file, StandardCharsets.UTF_8)).tokens().size();
      }
    } catch (IOException | RuntimeException e) {
      log.debug("SCIM token count unavailable for readiness: {}", e.getMessage());
      return -1;
    }
  }

  /** Directory of the legacy JSON registries below the Rx dir, or {@code null} if unavailable. */
  static Path defaultRegistryDir() {
    Path base = rxDirFromServer();
    if (base == null) {
      return null;
    }
    return base.resolve("rxconfig").resolve(REGISTRY_DIR_NAME);
  }

  static Path defaultRegistryFile() {
    Path dir = defaultRegistryDir();
    return dir == null ? null : dir.resolve(REGISTRY_FILE_NAME);
  }

  private static Path rxDirFromServer() {
    try {
      File rx = PSServer.getRxDir();
      return rx == null ? null : rx.toPath();
    } catch (RuntimeException e) {
      log.debug("Unable to resolve Rx dir for SCIM registry: {}", e.getMessage());
      return null;
    }
  }

  /** Monitor shared by all store instances whose supplier resolves the same registry file. */
  private static Object lockFor(Path file) {
    if (file == null) {
      return NULL_PATH_LOCK;
    }
    String key = file.toAbsolutePath().normalize().toString();
    return REGISTRY_LOCKS.computeIfAbsent(key, ignored -> new Object());
  }

  Config load() {
    if (dbStore != null) {
      // database-backed registry shared across cluster nodes (#9705)
      try {
        return toConfig(dbStore.loadConfig());
      } catch (RuntimeException e) {
        log.warn("SCIM registry unreadable; treating provisioning as disabled: {}", e.getMessage());
        return EMPTY;
      }
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      if (file == null || !Files.exists(file)) {
        return EMPTY;
      }
      return loadLocked(file);
    }
  }

  private static Config loadLocked(Path file) {
    try {
      return parseConfigJson(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.warn("SCIM registry unreadable; treating provisioning as disabled: {}", e.getMessage());
      return EMPTY;
    }
  }

  /**
   * Parse a persisted SCIM configuration JSON document (current {@code tokens} array format or the
   * legacy single-token / previous-overlap shape). Malformed JSON propagates as a runtime
   * exception so callers can decide between fail-closed empty and skipping a legacy import.
   */
  static Config parseConfigJson(String text) {
    JsonNode root = MAPPER.readTree(text);
    if (root == null || !root.isObject()) {
      return EMPTY;
    }
    boolean enabled = root.path("enabled").asBoolean(false);
    JsonNode tokensNode = root.get("tokens");
    if (tokensNode != null && tokensNode.isArray()) {
      List<Token> tokens = new ArrayList<>();
      for (JsonNode entry : tokensNode) {
        Token token = parseToken(entry);
        if (token != null) {
          tokens.add(token);
        }
      }
      return new Config(enabled, tokens);
    }
    // Legacy pre-#9366 format: single token hash plus optional previous overlap slot.
    return new Config(
        enabled,
        textOrNull(root.get("tokenHash")),
        textOrNull(root.get("tokenCreatedAt")),
        textOrNull(root.get("tokenExpiresAt")),
        textOrNull(root.get("previousTokenHash")),
        textOrNull(root.get("previousTokenExpiresAt")));
  }

  /**
   * Atomically read, transform, and persist the registry under the shared per-file lock. Use this
   * for admin mutations (enable/disable, create token, revoke token) so no concurrent
   * {@code markUsed()} or admin write can interleave between load and save.
   */
  Config update(UnaryOperator<Config> mutator) {
    if (dbStore != null) {
      return updateDb(mutator);
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      Config current = load();
      Config next = mutator.apply(current);
      save(next);
      return next;
    }
  }

  /**
   * Database read-modify-write with optimistic-locking retries (#9705): when another node saves
   * first, re-read its document and re-apply the mutation so no token is lost or resurrected.
   */
  private Config updateDb(UnaryOperator<Config> mutator) {
    for (int attempt = 0; attempt < MAX_DB_UPDATE_ATTEMPTS; attempt++) {
      PSScimConfigState state = dbStore.loadConfig();
      Config next = mutator.apply(toConfig(state));
      if (dbStore.saveConfigIfVersion(state.version(), next.enabled(), toRecords(next.tokens()))) {
        return next;
      }
    }
    throw new IllegalStateException("Unable to persist SCIM configuration: concurrent updates");
  }

  private static Config toConfig(PSScimConfigState state) {
    List<Token> tokens = new ArrayList<>();
    for (PSScimTokenRecord record : state.tokens()) {
      String id = record.id();
      if (id == null || id.isBlank()) {
        continue;
      }
      String name = record.name() != null ? record.name() : id;
      tokens.add(
          new Token(
              id,
              name,
              normalizeScopes(record.scopes()),
              record.hashHex(),
              record.createdAt(),
              record.expiresAt(),
              record.lastUsedAt()));
    }
    return new Config(state.enabled(), tokens);
  }

  private static List<String> normalizeScopes(List<String> raw) {
    List<String> scopes = new ArrayList<>();
    if (raw != null) {
      for (String scope : raw) {
        String normalized = ScimScopes.normalize(scope);
        if (normalized != null && !scopes.contains(normalized)) {
          scopes.add(normalized);
        }
      }
    }
    return scopes;
  }

  private static List<PSScimTokenRecord> toRecords(List<Token> tokens) {
    List<PSScimTokenRecord> records = new ArrayList<>();
    for (Token token : tokens) {
      records.add(
          new PSScimTokenRecord(
              token.id(),
              token.name(),
              token.scopes(),
              token.hashHex(),
              token.createdAt(),
              token.expiresAt(),
              token.lastUsedAt()));
    }
    return records;
  }

  private static Token parseToken(JsonNode entry) {
    if (entry == null || !entry.isObject()) {
      return null;
    }
    String id = textOrNull(entry.get("id"));
    String hash = textOrNull(entry.get("tokenHash"));
    if (id == null || hash == null) {
      return null;
    }
    String name = textOrNull(entry.get("name"));
    List<String> scopes = new ArrayList<>();
    JsonNode scopesNode = entry.get("scopes");
    if (scopesNode != null && scopesNode.isArray()) {
      for (JsonNode scope : scopesNode) {
        if (scope != null && scope.isString()) {
          String normalized = ScimScopes.normalize(scope.stringValue());
          if (normalized != null && !scopes.contains(normalized)) {
            scopes.add(normalized);
          }
        }
      }
    }
    return new Token(
        id,
        name != null ? name : id,
        scopes,
        hash,
        textOrNull(entry.get("createdAt")),
        textOrNull(entry.get("expiresAt")),
        textOrNull(entry.get("lastUsedAt")));
  }

  void save(Config config) {
    if (dbStore != null) {
      dbStore.saveConfig(config.enabled(), toRecords(config.tokens()));
      return;
    }
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("Rx dir unavailable for SCIM registry");
    }
    synchronized (lockFor(file)) {
      saveLocked(file, config);
    }
  }

  private static void saveLocked(Path file, Config config) {
    ObjectNode node = MAPPER.createObjectNode();
    node.put("enabled", config.enabled());
    ArrayNode tokens = node.putArray("tokens");
    for (Token token : config.tokens()) {
      ObjectNode entry = tokens.addObject();
      entry.put("id", token.id());
      entry.put("name", token.name());
      ArrayNode scopes = entry.putArray("scopes");
      for (String scope : token.scopes()) {
        scopes.add(scope);
      }
      entry.put("tokenHash", token.hashHex());
      if (token.createdAt() != null) {
        entry.put("createdAt", token.createdAt());
      }
      if (token.expiresAt() != null) {
        entry.put("expiresAt", token.expiresAt());
      }
      if (token.lastUsedAt() != null) {
        entry.put("lastUsedAt", token.lastUsedAt());
      }
    }
    try {
      Path parent = file.toAbsolutePath().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      Path temp = file.resolveSibling(file.getFileName() + ".tmp");
      Files.writeString(temp, MAPPER.writeValueAsString(node), StandardCharsets.UTF_8);
      try {
        Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
      } catch (AtomicMoveNotSupportedException e) {
        Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
      }
    } catch (IOException e) {
      throw new IllegalStateException("Unable to persist SCIM registry", e);
    }
  }

  /** Constant-time comparison of the candidate token against every stored hash (now). */
  boolean tokenMatches(String plaintextToken) {
    return tokenMatches(plaintextToken, Instant.now());
  }

  /** True when {@code plaintextToken} matches a stored, unexpired token at {@code now}. */
  boolean tokenMatches(String plaintextToken, Instant now) {
    return authenticate(plaintextToken, now) != null;
  }

  /**
   * Resolve the named token matching {@code plaintextToken} at {@code now}, or {@code null}.
   *
   * <p>The candidate is hashed once and compared in constant time ({@link MessageDigest#isEqual})
   * against <em>every</em> stored token hash with no short-circuit, so the response does not reveal
   * which token (if any) matched. The plaintext is never compared directly and never logged. A
   * token matches only while unexpired: {@code null} expiry never expires; a corrupt persisted
   * expiry fails closed (rejected).
   */
  Token authenticate(String plaintextToken, Instant now) {
    if (plaintextToken == null || plaintextToken.isBlank() || now == null) {
      return null;
    }
    return authenticate(load(), plaintextToken, now);
  }

  /**
   * Resolve the named token matching {@code plaintextToken} against an already-loaded {@code
   * config} snapshot (no second registry read), or {@code null} when the candidate does not match
   * any stored unexpired token.
   */
  Token authenticate(Config config, String plaintextToken, Instant now) {
    if (config == null || plaintextToken == null || plaintextToken.isBlank() || now == null) {
      return null;
    }
    byte[] candidate = sha256(plaintextToken);
    Token matched = null;
    for (Token token : config.tokens()) {
      boolean hashEqual = constantTimeHashEquals(token.hashHex(), candidate);
      if (hashEqual && !isExpiredAt(token.expiresAt(), now) && matched == null) {
        matched = token;
      }
    }
    return matched;
  }

  /**
   * Single-snapshot request authentication (#9708): resolves the matching token against one
   * loaded registry snapshot, requires provisioning to be enabled with at least one configured
   * token, and persists the throttled {@code lastUsedAt} bookkeeping. File-backed registries
   * persist under the shared per-file lock; DB-backed registries (#9772) persist through {@link
   * #markUsedDb} optimistic-locking semantics so the update reaches the shared database and is
   * visible on every cluster node (never a node-local JSON file). A last-used write failure is
   * logged at debug and never fails the authenticated request.
   *
   * @return the matched token, or {@code null} when provisioning is disabled/unconfigured or no
   *     token matches
   */
  Token authenticateForRequest(String plaintextToken, Instant now) {
    if (plaintextToken == null || plaintextToken.isBlank() || now == null) {
      return null;
    }
    if (dbStore != null) {
      return authenticateForRequestDb(plaintextToken, now);
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      Config config = load();
      if (!config.enabled() || config.tokens().isEmpty()) {
        return null;
      }
      Token matched = authenticate(config, plaintextToken, now);
      if (matched == null) {
        return null;
      }
      Config updated = withLastUsed(config, matched.id(), now);
      if (updated != null) {
        try {
          saveLocked(file, updated);
        } catch (RuntimeException e) {
          log.debug("Unable to record SCIM token last-used timestamp: {}", e.getMessage());
        }
      }
      return matched;
    }
  }

  /**
   * DB-backed {@code authenticateForRequest}: the loaded snapshot alone decides authentication,
   * and {@code withLastUsed} on that snapshot is the throttle pre-check, so the common
   * (throttled) request performs no write. When a write is due, {@link #markUsedDb} re-reads the
   * token by id under optimistic locking (a concurrent revocation on another node is never
   * resurrected) and persists {@code lastUsedAt} to the shared database.
   */
  private Token authenticateForRequestDb(String plaintextToken, Instant now) {
    Config config = load();
    if (!config.enabled() || config.tokens().isEmpty()) {
      return null;
    }
    Token matched = authenticate(config, plaintextToken, now);
    if (matched == null) {
      return null;
    }
    if (withLastUsed(config, matched.id(), now) != null) {
      try {
        markUsedDb(matched.id(), now);
      } catch (RuntimeException e) {
        log.debug("Unable to record SCIM token last-used timestamp: {}", e.getMessage());
      }
    }
    return matched;
  }

  /**
   * Copy of {@code config} with the token's {@code lastUsedAt} set to {@code now}, or {@code null}
   * when the token is absent or its last-used timestamp is already inside the write throttle
   * window.
   */
  private static Config withLastUsed(Config config, String tokenId, Instant now) {
    List<Token> tokens = new ArrayList<>(config.tokens());
    for (int i = 0; i < tokens.size(); i++) {
      Token token = tokens.get(i);
      if (!tokenId.equals(token.id())) {
        continue;
      }
      Instant previous = parseInstantOrNull(token.lastUsedAt());
      if (previous != null
          && !now.isAfter(previous.plusSeconds(LAST_USED_THROTTLE_SECONDS))) {
        return null;
      }
      tokens.set(i, token.withLastUsedAt(now.toString()));
      return new Config(config.enabled(), tokens);
    }
    return null;
  }

  /**
   * Persist {@code lastUsedAt} for the token with {@code tokenId} after a successful
   * authentication. Throttled to one write per {@link #LAST_USED_THROTTLE_SECONDS} per token so
   * normal provisioning traffic does not rewrite the registry on every request. The token is
   * re-read by id so a concurrent revocation is never resurrected; unknown/revoked ids are a
   * no-op.
   */
  void markUsed(String tokenId, Instant now) {
    if (tokenId == null || now == null) {
      return;
    }
    if (dbStore != null) {
      markUsedDb(tokenId, now);
      return;
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      Config updated = withLastUsed(load(), tokenId, now);
      if (updated != null) {
        saveLocked(file, updated);
      }
    }
  }

  /**
   * Database-backed {@code lastUsedAt} update with optimistic retries (#9705): a concurrent
   * revocation on another node makes the version check fail, the token is re-read (missing = no
   * resurrection), and the throttled timestamp update is re-applied.
   */
  private void markUsedDb(String tokenId, Instant now) {
    for (int attempt = 0; attempt < MAX_DB_UPDATE_ATTEMPTS; attempt++) {
      PSScimConfigState state = dbStore.loadConfig();
      List<PSScimTokenRecord> tokens = new ArrayList<>(state.tokens());
      boolean changed = false;
      for (int i = 0; i < tokens.size(); i++) {
        PSScimTokenRecord token = tokens.get(i);
        if (!tokenId.equals(token.id())) {
          continue;
        }
        Instant previous = parseInstantOrNull(token.lastUsedAt());
        if (previous != null
            && !now.isAfter(previous.plusSeconds(LAST_USED_THROTTLE_SECONDS))) {
          return;
        }
        tokens.set(
            i,
            new PSScimTokenRecord(
                token.id(),
                token.name(),
                token.scopes(),
                token.hashHex(),
                token.createdAt(),
                token.expiresAt(),
                now.toString()));
        changed = true;
        break;
      }
      if (!changed) {
        return;
      }
      if (dbStore.saveConfigIfVersion(state.version(), state.enabled(), tokens)) {
        return;
      }
    }
    throw new IllegalStateException("Unable to persist SCIM token last-used timestamp");
  }

  /** True when {@code expiresAtIso} is present, corrupt, or not after {@code now}. */
  static boolean isExpiredAt(String expiresAtIso, Instant now) {
    if (expiresAtIso == null || expiresAtIso.isBlank()) {
      return false;
    }
    Instant expiresAt = parseInstantOrNull(expiresAtIso);
    // Fail closed on a corrupt persisted expiry rather than silently extending the token.
    return expiresAt == null || !now.isBefore(expiresAt);
  }

  static Instant parseInstantOrNull(String text) {
    if (text == null) {
      return null;
    }
    try {
      return Instant.parse(text.trim());
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  private static boolean constantTimeHashEquals(String storedHex, byte[] candidateHash) {
    if (storedHex == null || storedHex.isBlank()) {
      return false;
    }
    byte[] stored;
    try {
      stored = HexFormat.of().parseHex(storedHex.trim());
    } catch (IllegalArgumentException e) {
      return false;
    }
    return MessageDigest.isEqual(stored, candidateHash);
  }

  static String sha256Hex(String value) {
    return HexFormat.of().formatHex(sha256(value));
  }

  private static byte[] sha256(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 unavailable", e);
    }
  }

  private static String textOrNull(JsonNode node) {
    if (node == null || node.isMissingNode() || node.isNull()) {
      return null;
    }
    String text = node.asString();
    return text == null || text.isBlank() ? null : text;
  }
}
