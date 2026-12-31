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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import com.percussion.services.auth.scim.IPSScimStateStore;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * JSON-registry store for SCIM user deactivation state (#9147): the set of CMS user names that a
 * SCIM IdP deprovisioned via {@code active=false}, stored under {@code
 * rxconfig/Scim/scim-deactivated-users.json} below the Rx dir (portable NIO, atomic temp-file
 * write, same pattern as {@link ScimConfigStore} / {@link SsoAccountLinkService}).
 *
 * <p>The CMS {@code PSUser} has no disabled flag — deactivation is expressed there only by a
 * {@code SESSION_VERSION} bump. This registry is the read-back side of that contract so SCIM
 * {@code GET}/list/filter can report {@code active: false} until the IdP reactivates the user
 * ({@code active=true}) or deletes it. Names are stored lowercased (CMS user names are matched
 * case-insensitively). Lookups fail soft to empty (logged); mutations refuse to overwrite an
 * unreadable registry.
 */
final class ScimDeactivationStore {

  private static final Logger log = LogManager.getLogger(ScimDeactivationStore.class);

  static final String REGISTRY_FILE_NAME = "scim-deactivated-users.json";
  private static final String FIELD = "deactivatedUserNames";

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  /**
   * Shared per-registry-file monitors so every {@link ScimDeactivationStore} instance pointing
   * at the same file (the provisioning adaptor marking deactivations, the admin adaptor
   * clearing them, and tests) serializes its whole read-modify-write cycle on the same lock —
   * the same pattern as {@link ScimConfigStore}. An instance-local lock cannot do that: {@link
   * #production()} returns a new instance per call, so concurrent mark/clear on different
   * instances could read the same snapshot and lose an update (a lost deactivation, or a
   * cleared entry resurrected after a 204).
   */
  private static final ConcurrentHashMap<String, Object> REGISTRY_LOCKS = new ConcurrentHashMap<>();

  private static final Object NULL_PATH_LOCK = new Object();

  private final Supplier<Path> registryFile;

  /** Database store shared across cluster nodes (#9705); {@code null} keeps the JSON registry. */
  private final IPSScimStateStore dbStore;

  ScimDeactivationStore(Supplier<Path> registryFile) {
    this.registryFile =
        registryFile != null ? registryFile : ScimDeactivationStore::defaultRegistryFile;
    this.dbStore = null;
  }

  /** Database-backed store shared across cluster nodes (#9705). */
  ScimDeactivationStore(IPSScimStateStore dbStore) {
    this.registryFile = ScimDeactivationStore::defaultRegistryFile;
    this.dbStore = dbStore;
  }

  static ScimDeactivationStore production() {
    IPSScimStateStore db = ScimStateStoreResolver.dbStore();
    return db != null
        ? new ScimDeactivationStore(db)
        : new ScimDeactivationStore(ScimDeactivationStore::defaultRegistryFile);
  }

  static Path defaultRegistryFile() {
    Path configFile = ScimConfigStore.defaultRegistryFile();
    return configFile == null ? null : configFile.resolveSibling(REGISTRY_FILE_NAME);
  }

  /** Monitor shared by all store instances whose supplier resolves the same registry file. */
  private static Object lockFor(Path file) {
    if (file == null) {
      return NULL_PATH_LOCK;
    }
    String key = file.toAbsolutePath().normalize().toString();
    return REGISTRY_LOCKS.computeIfAbsent(key, ignored -> new Object());
  }

  /** Lowercased, trimmed deactivated user names; missing or unreadable registry reads as empty. */
  Set<String> deactivatedUserNames() {
    if (dbStore != null) {
      try {
        return new LinkedHashSet<>(dbStore.deactivatedUserNames());
      } catch (RuntimeException e) {
        log.error("SCIM deactivation registry unreadable, treating as no deactivations", e);
        return new LinkedHashSet<>();
      }
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      return readNames(file);
    }
  }

  boolean isDeactivated(String userName) {
    String key = normalizeName(userName);
    return key != null && deactivatedUserNames().contains(key);
  }

  void markDeactivated(String userName) {
    String key = normalizeName(userName);
    if (key == null) {
      return;
    }
    if (dbStore != null) {
      dbStore.markDeactivated(key);
      return;
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      Set<String> names = readNamesStrict(file);
      if (names.add(key)) {
        writeNames(names, file);
      }
    }
  }

  /**
   * Remove a deactivated user name. Returns {@code true} when an existing entry was removed,
   * {@code false} when the name was blank or had no entry.
   */
  boolean clearDeactivated(String userName) {
    String key = normalizeName(userName);
    if (key == null) {
      return false;
    }
    if (dbStore != null) {
      return dbStore.clearDeactivated(key);
    }
    Path file = registryFile.get();
    synchronized (lockFor(file)) {
      Set<String> names = readNamesStrict(file);
      if (!names.remove(key)) {
        return false;
      }
      writeNames(names, file);
      return true;
    }
  }

  /** Trim and lowercase a user name for case-insensitive lookup; blank/null becomes null. */
  static String normalizeName(String userName) {
    if (userName == null) {
      return null;
    }
    String trimmed = userName.trim();
    return trimmed.isEmpty() ? null : trimmed.toLowerCase(Locale.ROOT);
  }

  // ---------------------------------------------------------------- storage

  /** Fail-soft read for lookups: missing/unreadable registry reads as no deactivations. */
  private Set<String> readNames(Path file) {
    if (file == null || !Files.isRegularFile(file)) {
      return new LinkedHashSet<>();
    }
    try {
      return parseNames(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SCIM deactivation registry unreadable, treating as no deactivations", e);
      return new LinkedHashSet<>();
    }
  }

  /** Strict read for mutations: never overwrite an unreadable registry from an empty snapshot. */
  private Set<String> readNamesStrict(Path file) {
    if (file == null) {
      throw new IllegalStateException("SCIM deactivation registry location unavailable");
    }
    if (!Files.isRegularFile(file)) {
      return new LinkedHashSet<>();
    }
    try {
      return parseNames(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SCIM deactivation registry unreadable; refusing mutation", e);
      throw new IllegalStateException("SCIM deactivation registry is unreadable", e);
    }
  }

  static Set<String> parseNames(String text) {
    Set<String> out = new LinkedHashSet<>();
    if (text == null || text.isBlank()) {
      return out;
    }
    JsonNode root = MAPPER.readTree(text);
    JsonNode names = root == null ? null : root.get(FIELD);
    if (names == null || !names.isArray()) {
      return out;
    }
    for (JsonNode node : names) {
      if (node != null && node.isString()) {
        String key = normalizeName(node.stringValue());
        if (key != null) {
          out.add(key);
        }
      }
    }
    return out;
  }

  private void writeNames(Set<String> names, Path file) {
    if (file == null) {
      throw new IllegalStateException("SCIM deactivation registry location unavailable");
    }
    try {
      Path parent = file.toAbsolutePath().normalize().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      ObjectNode root = MAPPER.createObjectNode();
      ArrayNode array = root.putArray(FIELD);
      for (String name : names) {
        array.add(name);
      }
      Path tmp =
          Files.createTempFile(
              parent != null ? parent : Path.of(System.getProperty("java.io.tmpdir")),
              "scim-deactivated-users",
              ".tmp");
      try {
        Files.writeString(
            tmp,
            MAPPER.writeValueAsString(root),
            StandardCharsets.UTF_8,
            StandardOpenOption.TRUNCATE_EXISTING);
        try {
          Files.move(
              tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException e) {
          Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        }
      } finally {
        Files.deleteIfExists(tmp);
      }
    } catch (IOException e) {
      throw new IllegalStateException("Unable to persist SCIM deactivation registry", e);
    }
  }
}
