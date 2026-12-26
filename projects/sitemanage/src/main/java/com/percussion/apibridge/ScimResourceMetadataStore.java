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
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * JSON-registry store for SCIM resource metadata that has no CMS home (#9195): the client-supplied
 * {@code externalId} and the resource's {@code meta.lastModified} timestamp, stored under {@code
 * rxconfig/Scim/scim-resource-metadata.json} below the Rx dir (portable NIO, atomic temp-file
 * write, same pattern as {@link ScimDeactivationStore}).
 *
 * <p>CMS users and roles carry neither an external correlation id nor a modification timestamp, so
 * the adaptor records them beside the SCIM configuration whenever SCIM creates, replaces, patches,
 * or deletes a resource. That makes {@code externalId} and {@code meta.lastModified} both
 * serializable on resources and filterable by {@code listUsers}/{@code listGroups}. Resource keys
 * are lower-cased (CMS user and role names match case-insensitively). Lookups fail soft to empty
 * (logged); mutations refuse to overwrite an unreadable registry.
 */
final class ScimResourceMetadataStore {

  private static final Logger log = LogManager.getLogger(ScimResourceMetadataStore.class);

  static final String REGISTRY_FILE_NAME = "scim-resource-metadata.json";
  private static final String USERS = "users";
  private static final String GROUPS = "groups";
  private static final String EXTERNAL_ID = "externalId";
  private static final String LAST_MODIFIED = "lastModified";

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> registryFile;
  private final Object registryLock = new Object();

  /** One resource's SCIM-owned metadata; either field may be null when unknown. */
  record Entry(String externalId, Instant lastModified) {}

  /** Immutable snapshot of the registry for read paths. */
  static final class Snapshot {
    private static final Snapshot EMPTY = new Snapshot(Map.of(), Map.of());

    private final Map<String, Entry> users;
    private final Map<String, Entry> groups;

    private Snapshot(Map<String, Entry> users, Map<String, Entry> groups) {
      this.users = users;
      this.groups = groups;
    }

    Entry user(String userName) {
      String key = normalizeName(userName);
      return key == null ? null : users.get(key);
    }

    Entry group(String roleName) {
      String key = normalizeName(roleName);
      return key == null ? null : groups.get(key);
    }
  }

  ScimResourceMetadataStore(Supplier<Path> registryFile) {
    this.registryFile = registryFile != null ? registryFile : ScimResourceMetadataStore::defaultRegistryFile;
  }

  static ScimResourceMetadataStore production() {
    return new ScimResourceMetadataStore(ScimResourceMetadataStore::defaultRegistryFile);
  }

  static Path defaultRegistryFile() {
    Path configFile = ScimConfigStore.defaultRegistryFile();
    return configFile == null ? null : configFile.resolveSibling(REGISTRY_FILE_NAME);
  }

  /** Fail-soft snapshot for reads: a missing or unreadable registry reads as empty. */
  Snapshot snapshot() {
    synchronized (registryLock) {
      return readSnapshot();
    }
  }

  void recordUser(String userName, String externalId, Instant lastModified) {
    mutate(userName, externalId, lastModified, true);
  }

  void recordGroup(String roleName, String externalId, Instant lastModified) {
    mutate(roleName, externalId, lastModified, false);
  }

  void removeUser(String userName) {
    remove(userName, true);
  }

  void removeGroup(String roleName) {
    remove(roleName, false);
  }

  /**
   * Refresh {@code lastModified} for several resources in one registry write while preserving
   * each resource's existing {@code externalId} (#9195). Used when a membership change on the
   * opposite resource endpoint changes the serialized representation of these resources.
   */
  void touchUsers(Iterable<String> userNames, Instant lastModified) {
    touch(userNames, lastModified, true);
  }

  void touchGroups(Iterable<String> roleNames, Instant lastModified) {
    touch(roleNames, lastModified, false);
  }

  private void touch(Iterable<String> names, Instant lastModified, boolean user) {
    Set<String> keys = new LinkedHashSet<>();
    if (names != null) {
      for (String name : names) {
        String key = normalizeName(name);
        if (key != null) {
          keys.add(key);
        }
      }
    }
    if (keys.isEmpty()) {
      return;
    }
    synchronized (registryLock) {
      Snapshot current = readSnapshotStrict();
      Map<String, Entry> users = new LinkedHashMap<>(current.users);
      Map<String, Entry> groups = new LinkedHashMap<>(current.groups);
      Map<String, Entry> target = user ? users : groups;
      for (String key : keys) {
        Entry previous = target.get(key);
        target.put(
            key,
            new Entry(previous == null ? null : previous.externalId(), lastModified));
      }
      writeSnapshot(users, groups);
    }
  }

  /** Trim and lowercase a resource name for case-insensitive lookup; blank/null becomes null. */
  static String normalizeName(String name) {
    if (name == null) {
      return null;
    }
    String trimmed = name.trim();
    return trimmed.isEmpty() ? null : trimmed.toLowerCase(Locale.ROOT);
  }

  private static String normalizeExternalId(String externalId) {
    if (externalId == null) {
      return null;
    }
    String trimmed = externalId.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private void mutate(String name, String externalId, Instant lastModified, boolean user) {
    String key = normalizeName(name);
    if (key == null) {
      return;
    }
    synchronized (registryLock) {
      Snapshot current = readSnapshotStrict();
      Map<String, Entry> users = new LinkedHashMap<>(current.users);
      Map<String, Entry> groups = new LinkedHashMap<>(current.groups);
      Entry entry = new Entry(normalizeExternalId(externalId), lastModified);
      if (user) {
        users.put(key, entry);
      } else {
        groups.put(key, entry);
      }
      writeSnapshot(users, groups);
    }
  }

  private void remove(String name, boolean user) {
    String key = normalizeName(name);
    if (key == null) {
      return;
    }
    synchronized (registryLock) {
      Snapshot current = readSnapshotStrict();
      Map<String, Entry> users = new LinkedHashMap<>(current.users);
      Map<String, Entry> groups = new LinkedHashMap<>(current.groups);
      boolean changed = user ? users.remove(key) != null : groups.remove(key) != null;
      if (changed) {
        writeSnapshot(users, groups);
      }
    }
  }

  // ---------------------------------------------------------------- storage

  private Snapshot readSnapshot() {
    Path file = registryFile.get();
    if (file == null || !Files.isRegularFile(file)) {
      return Snapshot.EMPTY;
    }
    try {
      return parse(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SCIM resource metadata registry unreadable, treating as empty", e);
      return Snapshot.EMPTY;
    }
  }

  private Snapshot readSnapshotStrict() {
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("SCIM resource metadata registry location unavailable");
    }
    if (!Files.isRegularFile(file)) {
      return Snapshot.EMPTY;
    }
    try {
      return parse(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SCIM resource metadata registry unreadable; refusing mutation", e);
      throw new IllegalStateException("SCIM resource metadata registry is unreadable", e);
    }
  }

  static Snapshot parse(String text) {
    Map<String, Entry> users = new LinkedHashMap<>();
    Map<String, Entry> groups = new LinkedHashMap<>();
    if (text == null || text.isBlank()) {
      return new Snapshot(users, groups);
    }
    JsonNode root = MAPPER.readTree(text);
    if (root == null || !root.isObject()) {
      return new Snapshot(users, groups);
    }
    readSection(root.get(USERS), users);
    readSection(root.get(GROUPS), groups);
    return new Snapshot(users, groups);
  }

  private static void readSection(JsonNode section, Map<String, Entry> out) {
    if (section == null || !section.isObject()) {
      return;
    }
    for (Map.Entry<String, JsonNode> field : section.properties()) {
      String key = normalizeName(field.getKey());
      JsonNode value = field.getValue();
      if (key == null || value == null || !value.isObject()) {
        continue;
      }
      JsonNode extNode = value.get(EXTERNAL_ID);
      String externalId =
          extNode != null && extNode.isString() ? normalizeExternalId(extNode.stringValue()) : null;
      JsonNode modifiedNode = value.get(LAST_MODIFIED);
      Instant lastModified = null;
      if (modifiedNode != null && modifiedNode.isString()) {
        try {
          lastModified = Instant.parse(modifiedNode.stringValue());
        } catch (DateTimeParseException e) {
          lastModified = null;
        }
      }
      out.put(key, new Entry(externalId, lastModified));
    }
  }

  private void writeSnapshot(Map<String, Entry> users, Map<String, Entry> groups) {
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("SCIM resource metadata registry location unavailable");
    }
    try {
      Path parent = file.toAbsolutePath().normalize().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      ObjectNode root = MAPPER.createObjectNode();
      writeSection(root.putObject(USERS), users);
      writeSection(root.putObject(GROUPS), groups);
      Path tmp =
          Files.createTempFile(
              parent != null ? parent : Path.of(System.getProperty("java.io.tmpdir")),
              "scim-resource-metadata",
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
      throw new IllegalStateException("Unable to persist SCIM resource metadata registry", e);
    }
  }

  private static void writeSection(ObjectNode section, Map<String, Entry> entries) {
    for (Map.Entry<String, Entry> entry : entries.entrySet()) {
      ObjectNode node = section.putObject(entry.getKey());
      Entry value = entry.getValue();
      if (value == null) {
        continue;
      }
      if (value.externalId() != null) {
        node.put(EXTERNAL_ID, value.externalId());
      }
      if (value.lastModified() != null) {
        node.put(LAST_MODIFIED, value.lastModified().toString());
      }
    }
  }
}
