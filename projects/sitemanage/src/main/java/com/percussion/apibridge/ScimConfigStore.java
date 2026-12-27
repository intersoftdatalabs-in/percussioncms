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

package com.percussion.apibridge;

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
import java.util.HexFormat;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import com.percussion.server.PSServer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * JSON-registry store for SCIM provisioning configuration (#9124): the enabled flag plus the
 * SHA-256 hash (hex) of the current bearer token and its creation time, under {@code
 * rxconfig/Scim/scim-config.json} below the Rx dir (same portable-NIO/atomic-write pattern as
 * {@link SsoIdpConfigAdaptor}). The plaintext token is never stored. Corrupt or missing registries
 * read as disabled/unconfigured (fail-closed).
 *
 * <p>Token expiry and dual-token overlap rotation (#9239, parent #8977) add three optional fields
 * — {@code tokenExpiresAt}, {@code previousTokenHash}, {@code previousTokenExpiresAt} — without
 * breaking older files: a legacy registry carrying only {@code enabled}/{@code tokenHash}/
 * {@code tokenCreatedAt} loads with {@code null} expiries (no expiry, no previous token), exactly
 * the pre-#9239 behavior.
 */
final class ScimConfigStore {

  private static final Logger log = LogManager.getLogger(ScimConfigStore.class);

  static final String REGISTRY_DIR_NAME = "Scim";
  static final String REGISTRY_FILE_NAME = "scim-config.json";

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> registryFile;

  /**
   * Immutable snapshot of the registry. {@code tokenExpiresAt} is {@code null} for a token with no
   * expiry (including every legacy pre-#9239 file); {@code previousTokenHashHex} /
   * {@code previousTokenExpiresAt} describe the single grace-slot token accepted only inside its
   * overlap window. All instants are ISO-8601 strings ({@link Instant#toString()}), as persisted.
   */
  record Config(
      boolean enabled,
      String tokenHashHex,
      String tokenCreatedAt,
      String tokenExpiresAt,
      String previousTokenHashHex,
      String previousTokenExpiresAt) {

    /** Legacy three-field shape: no expiry, no previous token (pre-#9239 files and fixtures). */
    Config(boolean enabled, String tokenHashHex, String tokenCreatedAt) {
      this(enabled, tokenHashHex, tokenCreatedAt, null, null, null);
    }
  }

  private static final Config EMPTY = new Config(false, null, null, null, null, null);

  ScimConfigStore(Supplier<Path> registryFile) {
    this.registryFile = registryFile;
  }

  static ScimConfigStore production() {
    return new ScimConfigStore(ScimConfigStore::defaultRegistryFile);
  }

  static Path defaultRegistryFile() {
    Path base = rxDirFromServer();
    if (base == null) {
      return null;
    }
    return base.resolve("rxconfig").resolve(REGISTRY_DIR_NAME).resolve(REGISTRY_FILE_NAME);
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

  synchronized Config load() {
    Path file = registryFile.get();
    if (file == null || !Files.exists(file)) {
      return EMPTY;
    }
    try {
      JsonNode root = MAPPER.readTree(Files.readString(file, StandardCharsets.UTF_8));
      if (root == null || !root.isObject()) {
        return EMPTY;
      }
      boolean enabled = root.path("enabled").asBoolean(false);
      String hash = textOrNull(root.path("tokenHash"));
      String createdAt = textOrNull(root.path("tokenCreatedAt"));
      // Optional #9239 fields: absent in legacy files -> null (no expiry / no previous token).
      String expiresAt = textOrNull(root.path("tokenExpiresAt"));
      String previousHash = textOrNull(root.path("previousTokenHash"));
      String previousExpiresAt = textOrNull(root.path("previousTokenExpiresAt"));
      return new Config(enabled, hash, createdAt, expiresAt, previousHash, previousExpiresAt);
    } catch (IOException | RuntimeException e) {
      log.warn("SCIM registry unreadable; treating provisioning as disabled: {}", e.getMessage());
      return EMPTY;
    }
  }

  synchronized void save(Config config) {
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("Rx dir unavailable for SCIM registry");
    }
    ObjectNode node = MAPPER.createObjectNode();
    node.put("enabled", config.enabled());
    if (config.tokenHashHex() != null) {
      node.put("tokenHash", config.tokenHashHex());
    }
    if (config.tokenCreatedAt() != null) {
      node.put("tokenCreatedAt", config.tokenCreatedAt());
    }
    if (config.tokenExpiresAt() != null) {
      node.put("tokenExpiresAt", config.tokenExpiresAt());
    }
    if (config.previousTokenHashHex() != null) {
      node.put("previousTokenHash", config.previousTokenHashHex());
    }
    if (config.previousTokenExpiresAt() != null) {
      node.put("previousTokenExpiresAt", config.previousTokenExpiresAt());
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

  /** Constant-time comparison of the candidate token against the stored SHA-256 hash (now). */
  boolean tokenMatches(String plaintextToken) {
    return tokenMatches(plaintextToken, Instant.now());
  }

  /**
   * Time-aware authentication check (#9239). The candidate is hashed once and compared in constant
   * time ({@link MessageDigest#isEqual}) against <em>both</em> stored hashes — primary and,
   * during an overlap window, previous — with no short-circuit between the comparisons, so the
   * response does not reveal which slot (if any) matched. The plaintext is never compared
   * directly and never logged. A token authenticates only while unexpired: the primary token
   * while {@code now < tokenExpiresAt} (a {@code null} expiry never expires, preserving legacy
   * files), and the previous token only while {@code now < previousTokenExpiresAt}. An
   * unparseable stored expiry fails closed (rejected).
   */
  boolean tokenMatches(String plaintextToken, Instant now) {
    if (plaintextToken == null || plaintextToken.isBlank() || now == null) {
      return false;
    }
    Config config = load();
    byte[] candidate = sha256(plaintextToken);
    boolean primaryMatches = constantTimeHashEquals(config.tokenHashHex(), candidate);
    boolean previousMatches = constantTimeHashEquals(config.previousTokenHashHex(), candidate);
    boolean primaryValid =
        primaryMatches && !isExpiredAt(config.tokenExpiresAt(), now, true);
    boolean previousValid =
        previousMatches
            && config.previousTokenExpiresAt() != null
            && !isExpiredAt(config.previousTokenExpiresAt(), now, false);
    return primaryValid || previousValid;
  }

  /**
   * @param nullExpiryNeverExpires {@code true} for the primary token (legacy files with no expiry
   *     stay valid); {@code false} for the previous slot, which requires an explicit grace deadline
   */
  private static boolean isExpiredAt(String expiresAtIso, Instant now, boolean nullExpiryNeverExpires) {
    if (expiresAtIso == null || expiresAtIso.isBlank()) {
      return !nullExpiryNeverExpires;
    }
    Instant expiresAt = parseInstantOrNull(expiresAtIso);
    // Fail closed on a corrupt persisted expiry rather than silently extending the token.
    return expiresAt == null || !now.isBefore(expiresAt);
  }

  /**
   * Whether {@code config}'s primary token is already expired at {@code now} (used to avoid
   * carrying a dead token into the previous slot during rotation). A corrupt expiry counts as
   * expired (fail closed).
   */
  static boolean isExpiredForRotation(Config config, Instant now) {
    if (config == null || config.tokenExpiresAt() == null || config.tokenExpiresAt().isBlank()) {
      return false;
    }
    Instant expiresAt = parseInstantOrNull(config.tokenExpiresAt());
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
