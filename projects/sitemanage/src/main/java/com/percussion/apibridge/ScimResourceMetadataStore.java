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
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.scim.PSScimMetadataEntry;
import com.percussion.services.auth.scim.PSScimMetadataSnapshot;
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
 *
 * <p>User entries also carry the optional Enterprise User extension attributes (#9365) under an
 * {@code enterpriseUser} object, for the same reason: CMS users have no enterprise fields.
 * Registries written before #9365 (no {@code enterpriseUser} key) parse with a {@code null}
 * enterprise value.
 */
final class ScimResourceMetadataStore {

  private static final Logger log = LogManager.getLogger(ScimResourceMetadataStore.class);

  static final String REGISTRY_FILE_NAME = "scim-resource-metadata.json";
  private static final String USERS = "users";
  private static final String GROUPS = "groups";
  private static final String EXTERNAL_ID = "externalId";
  private static final String LAST_MODIFIED = "lastModified";
  private static final String ENTERPRISE_USER = "enterpriseUser";
  private static final String EMPLOYEE_NUMBER = "employeeNumber";
  private static final String COST_CENTER = "costCenter";
  private static final String ORGANIZATION = "organization";
  private static final String DIVISION = "division";
  private static final String DEPARTMENT = "department";
  private static final String MANAGER = "manager";
  private static final String MANAGER_VALUE = "value";
  private static final String MANAGER_REF = "$ref";
  private static final String MANAGER_DISPLAY_NAME = "displayName";

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> registryFile;
  private final Object registryLock = new Object();

  /**
   * Enterprise User extension values (#9365); each field may be null (blank values normalize to
   * null on write). {@link #isEmpty()} reports an extension carrying no values at all.
   */
  record Enterprise(
      String employeeNumber,
      String costCenter,
      String organization,
      String division,
      String department,
      String managerValue,
      String managerRef,
      String managerDisplayName) {

    boolean isEmpty() {
      return employeeNumber == null
          && costCenter == null
          && organization == null
          && division == null
          && department == null
          && managerValue == null
          && managerRef == null
          && managerDisplayName == null;
    }
  }

  /**
   * One resource's SCIM-owned metadata; any field may be null when unknown. The two-argument
   * constructor preserves the pre-#9365 shape for callers that carry no enterprise values.
   */
  record Entry(String externalId, Instant lastModified, Enterprise enterprise) {

    Entry(String externalId, Instant lastModified) {
      this(externalId, lastModified, null);
    }
  }

  /** Immutable snapshot of the registry for read paths. */
  static final class Snapshot {
    static final Snapshot EMPTY = new Snapshot(Map.of(), Map.of());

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

    Map<String, Entry> usersEntries() {
      return users;
    }

    Map<String, Entry> groupsEntries() {
      return groups;
    }
  }

  /** Database store shared across cluster nodes (#9705); {@code null} keeps the JSON registry. */
  private final IPSScimStateStore dbStore;

  ScimResourceMetadataStore(Supplier<Path> registryFile) {
    this.registryFile = registryFile != null ? registryFile : ScimResourceMetadataStore::defaultRegistryFile;
    this.dbStore = null;
  }

  /** Database-backed store shared across cluster nodes (#9705). */
  ScimResourceMetadataStore(IPSScimStateStore dbStore) {
    this.registryFile = ScimResourceMetadataStore::defaultRegistryFile;
    this.dbStore = dbStore;
  }

  static ScimResourceMetadataStore production() {
    IPSScimStateStore db = ScimStateStoreResolver.dbStore();
    return db != null
        ? new ScimResourceMetadataStore(db)
        : new ScimResourceMetadataStore(ScimResourceMetadataStore::defaultRegistryFile);
  }

  static Path defaultRegistryFile() {
    Path configFile = ScimConfigStore.defaultRegistryFile();
    return configFile == null ? null : configFile.resolveSibling(REGISTRY_FILE_NAME);
  }

  /** Fail-soft snapshot for reads: a missing or unreadable registry reads as empty. */
  Snapshot snapshot() {
    if (dbStore != null) {
      try {
        return fromDb(dbStore.loadMetadata());
      } catch (RuntimeException e) {
        log.error("SCIM resource metadata registry unreadable, treating as empty", e);
        return Snapshot.EMPTY;
      }
    }
    synchronized (registryLock) {
      return readSnapshot();
    }
  }

  void recordUser(String userName, String externalId, Instant lastModified) {
    mutate(userName, externalId, lastModified, null, true);
  }

  /** Record a user with its Enterprise User extension values (#9365); {@code enterprise} may be null. */
  void recordUser(
      String userName, String externalId, Instant lastModified, Enterprise enterprise) {
    mutate(userName, externalId, lastModified, normalizeEnterprise(enterprise), true);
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
    if (dbStore != null) {
      dbStore.touchMetadata(
          user ? IPSScimStateStore.RESOURCE_USER : IPSScimStateStore.RESOURCE_GROUP,
          keys,
          lastModified);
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
            new Entry(
                previous == null ? null : previous.externalId(),
                lastModified,
                previous == null ? null : previous.enterprise()));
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
    return normalizeText(externalId);
  }

  /** Trim and blank-to-null normalization shared by externalId and every enterprise value. */
  static String normalizeText(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private static Enterprise normalizeEnterprise(Enterprise enterprise) {
    if (enterprise == null) {
      return null;
    }
    Enterprise normalized =
        new Enterprise(
            normalizeText(enterprise.employeeNumber()),
            normalizeText(enterprise.costCenter()),
            normalizeText(enterprise.organization()),
            normalizeText(enterprise.division()),
            normalizeText(enterprise.department()),
            normalizeText(enterprise.managerValue()),
            normalizeText(enterprise.managerRef()),
            normalizeText(enterprise.managerDisplayName()));
    return normalized.isEmpty() ? null : normalized;
  }

  private void mutate(String name, String externalId, Instant lastModified, boolean user) {
    mutate(name, externalId, lastModified, null, user);
  }

  private void mutate(
      String name, String externalId, Instant lastModified, Enterprise enterprise, boolean user) {
    String key = normalizeName(name);
    if (key == null) {
      return;
    }
    if (dbStore != null) {
      dbStore.putMetadata(
          user ? IPSScimStateStore.RESOURCE_USER : IPSScimStateStore.RESOURCE_GROUP,
          key,
          new PSScimMetadataEntry(
              normalizeExternalId(externalId), lastModified, toDbEnterprise(enterprise)));
      return;
    }
    synchronized (registryLock) {
      Snapshot current = readSnapshotStrict();
      Map<String, Entry> users = new LinkedHashMap<>(current.users);
      Map<String, Entry> groups = new LinkedHashMap<>(current.groups);
      Entry entry = new Entry(normalizeExternalId(externalId), lastModified, enterprise);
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
    if (dbStore != null) {
      dbStore.removeMetadata(
          user ? IPSScimStateStore.RESOURCE_USER : IPSScimStateStore.RESOURCE_GROUP, key);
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

  private static Snapshot fromDb(PSScimMetadataSnapshot snapshot) {
    Map<String, Entry> users = new LinkedHashMap<>();
    Map<String, Entry> groups = new LinkedHashMap<>();
    if (snapshot != null) {
      for (Map.Entry<String, PSScimMetadataEntry> e : snapshot.users().entrySet()) {
        users.put(e.getKey(), fromDbEntry(e.getValue()));
      }
      for (Map.Entry<String, PSScimMetadataEntry> e : snapshot.groups().entrySet()) {
        groups.put(e.getKey(), fromDbEntry(e.getValue()));
      }
    }
    return new Snapshot(users, groups);
  }

  private static Entry fromDbEntry(PSScimMetadataEntry entry) {
    if (entry == null) {
      return null;
    }
    Enterprise enterprise = null;
    if (entry.enterprise() != null) {
      var dbEnterprise = entry.enterprise();
      enterprise =
          new Enterprise(
              dbEnterprise.employeeNumber(),
              dbEnterprise.costCenter(),
              dbEnterprise.organization(),
              dbEnterprise.division(),
              dbEnterprise.department(),
              dbEnterprise.managerValue(),
              dbEnterprise.managerRef(),
              dbEnterprise.managerDisplayName());
      if (enterprise.isEmpty()) {
        enterprise = null;
      }
    }
    return new Entry(entry.externalId(), entry.lastModified(), enterprise);
  }

  private static com.percussion.services.auth.scim.PSScimEnterprise toDbEnterprise(
      Enterprise enterprise) {
    if (enterprise == null) {
      return null;
    }
    return new com.percussion.services.auth.scim.PSScimEnterprise(
        enterprise.employeeNumber(),
        enterprise.costCenter(),
        enterprise.organization(),
        enterprise.division(),
        enterprise.department(),
        enterprise.managerValue(),
        enterprise.managerRef(),
        enterprise.managerDisplayName());
  }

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
      out.put(key, new Entry(externalId, lastModified, readEnterprise(value.get(ENTERPRISE_USER))));
    }
  }

  /**
   * Parse the optional {@code enterpriseUser} object (#9365). Non-object / all-blank payloads read
   * as {@code null}; non-string field values are ignored field-by-field so one malformed field
   * never discards the rest of the registry entry.
   */
  private static Enterprise readEnterprise(JsonNode node) {
    if (node == null || !node.isObject()) {
      return null;
    }
    String managerValue = null;
    String managerRef = null;
    String managerDisplayName = null;
    JsonNode manager = node.get(MANAGER);
    if (manager != null && manager.isObject()) {
      managerValue = textOrNull(manager.get(MANAGER_VALUE));
      managerRef = textOrNull(manager.get(MANAGER_REF));
      managerDisplayName = textOrNull(manager.get(MANAGER_DISPLAY_NAME));
    } else if (manager != null && manager.isString()) {
      managerValue = normalizeText(manager.stringValue());
    }
    Enterprise enterprise =
        new Enterprise(
            textOrNull(node.get(EMPLOYEE_NUMBER)),
            textOrNull(node.get(COST_CENTER)),
            textOrNull(node.get(ORGANIZATION)),
            textOrNull(node.get(DIVISION)),
            textOrNull(node.get(DEPARTMENT)),
            managerValue,
            managerRef,
            managerDisplayName);
    return enterprise.isEmpty() ? null : enterprise;
  }

  private static String textOrNull(JsonNode node) {
    return node != null && node.isString() ? normalizeText(node.stringValue()) : null;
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
      Enterprise enterprise = value.enterprise();
      if (enterprise != null && !enterprise.isEmpty()) {
        ObjectNode enterpriseNode = node.putObject(ENTERPRISE_USER);
        putText(enterpriseNode, EMPLOYEE_NUMBER, enterprise.employeeNumber());
        putText(enterpriseNode, COST_CENTER, enterprise.costCenter());
        putText(enterpriseNode, ORGANIZATION, enterprise.organization());
        putText(enterpriseNode, DIVISION, enterprise.division());
        putText(enterpriseNode, DEPARTMENT, enterprise.department());
        if (enterprise.managerValue() != null
            || enterprise.managerRef() != null
            || enterprise.managerDisplayName() != null) {
          ObjectNode managerNode = enterpriseNode.putObject(MANAGER);
          putText(managerNode, MANAGER_VALUE, enterprise.managerValue());
          putText(managerNode, MANAGER_REF, enterprise.managerRef());
          putText(managerNode, MANAGER_DISPLAY_NAME, enterprise.managerDisplayName());
        }
      }
    }
  }

  private static void putText(ObjectNode node, String field, String value) {
    if (value != null) {
      node.put(field, value);
    }
  }
}
