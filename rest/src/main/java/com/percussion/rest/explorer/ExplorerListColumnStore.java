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
package com.percussion.rest.explorer;

import com.percussion.server.PSServer;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Per-user Explorer folder-list column overlay (#4722), durable across server restart (#9712).
 *
 * <p>Production instances ({@link #production()}) persist overlays as JSON under {@code
 * rxconfig/ExplorerListColumns/explorer-list-columns.json} below the Rx dir — the same portable
 * NIO/atomic-write pattern as the sitemanage {@code ScimConfigStore} — so customizations survive
 * a restart and stay isolated per user (user names normalized case-insensitively, as before).
 * Every operation re-reads the registry file under a lock shared by all store instances pointing
 * at the same file, so a re-instantiated store (new JVM/protocol restart) sees exactly what the
 * previous one saved. A missing or corrupt registry reads as no overlays (defaults), never an
 * error.
 *
 * <p>The no-arg constructor keeps the original in-memory seam for unit tests that do not care
 * about durability; {@link #ExplorerListColumnStore(Path)} is the explicit file-backed seam the
 * durability tests drive across re-instantiation. When the production file cannot be resolved
 * (no Rx dir — e.g. a test classpath), production instances degrade to the in-memory map instead
 * of failing every request.
 */
public final class ExplorerListColumnStore {

  private static final Logger log = LogManager.getLogger(ExplorerListColumnStore.class);

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  static final String REGISTRY_DIR_NAME = "ExplorerListColumns";
  static final String REGISTRY_FILE_NAME = "explorer-list-columns.json";

  /**
   * Shared per-registry-file monitors so every store instance pointing at the same file
   * serializes read-modify-write mutations on the same lock (peer: {@code ScimConfigStore}).
   */
  private static final ConcurrentHashMap<String, Object> REGISTRY_LOCKS = new ConcurrentHashMap<>();

  private static final Object NULL_PATH_LOCK = new Object();

  /** Resolves the registry file per operation; {@code null} means in-memory mode. */
  private final Supplier<Path> registryFile;

  /** In-memory overlays for the no-arg seam and the unresolved-production fallback. */
  private final ConcurrentHashMap<String, List<String>> memory = new ConcurrentHashMap<>();

  /** One durable overlay: normalized user, normalized folder path, ordered column sources. */
  private record Entry(String user, String folderPath, List<String> columns) {}

  /** In-memory store (original seam). Not durable across restart. */
  public ExplorerListColumnStore() {
    this.registryFile = null;
  }

  /** File-backed durable store rooted at the given registry file (explicit test seam). */
  public ExplorerListColumnStore(Path registryFile) {
    Objects.requireNonNull(registryFile, "registryFile");
    this.registryFile = () -> registryFile;
  }

  private ExplorerListColumnStore(Supplier<Path> registryFile) {
    this.registryFile = registryFile;
  }

  /** Production store: durable JSON registry below the Rx dir, resolved per operation. */
  public static ExplorerListColumnStore production() {
    return new ExplorerListColumnStore(ExplorerListColumnStore::defaultRegistryFile);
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
      log.debug("Unable to resolve Rx dir for Explorer list columns: {}", e.getMessage());
      return null;
    }
  }

  private Path fileOrNull() {
    return registryFile == null ? null : registryFile.get();
  }

  private static Object lockFor(Path file) {
    if (file == null) {
      return NULL_PATH_LOCK;
    }
    String lockKey = file.toAbsolutePath().normalize().toString();
    return REGISTRY_LOCKS.computeIfAbsent(lockKey, ignored -> new Object());
  }

  public void put(String user, String folderPath, List<String> columns) {
    List<String> copy = List.copyOf(columns);
    Path file = fileOrNull();
    if (file == null) {
      memory.put(key(user, folderPath), copy);
      return;
    }
    synchronized (lockFor(file)) {
      Map<String, Entry> entries = loadLocked(file);
      entries.put(key(user, folderPath), new Entry(normalizeUser(user), folderPath, copy));
      saveLocked(file, entries);
    }
  }

  public List<String> get(String user, String folderPath) {
    Path file = fileOrNull();
    if (file == null) {
      List<String> found = memory.get(key(user, folderPath));
      return found == null ? List.of() : List.copyOf(found);
    }
    synchronized (lockFor(file)) {
      Entry entry = loadLocked(file).get(key(user, folderPath));
      return entry == null ? List.of() : List.copyOf(entry.columns());
    }
  }

  /** Removes the user's overlay for the folder (reset-to-default). Absent overlays are a no-op. */
  public void remove(String user, String folderPath) {
    Path file = fileOrNull();
    if (file == null) {
      memory.remove(key(user, folderPath));
      return;
    }
    synchronized (lockFor(file)) {
      Map<String, Entry> entries = loadLocked(file);
      if (entries.remove(key(user, folderPath)) != null) {
        saveLocked(file, entries);
      }
    }
  }

  static String key(String user, String folderPath) {
    return normalizeUser(user) + "\u0000" + folderPath;
  }

  private static String normalizeUser(String user) {
    return user.trim().toLowerCase(Locale.ROOT);
  }

  private static Map<String, Entry> loadLocked(Path file) {
    Map<String, Entry> entries = new LinkedHashMap<>();
    if (!Files.exists(file)) {
      return entries;
    }
    try {
      JsonNode root = MAPPER.readTree(Files.readString(file, StandardCharsets.UTF_8));
      if (root == null || !root.isObject()) {
        return entries;
      }
      JsonNode overlays = root.get("overlays");
      if (overlays == null || !overlays.isArray()) {
        return entries;
      }
      for (JsonNode node : overlays) {
        Entry entry = parseEntry(node);
        if (entry != null) {
          entries.put(key(entry.user(), entry.folderPath()), entry);
        }
      }
      return entries;
    } catch (IOException | RuntimeException e) {
      log.warn(
          "Explorer list column registry unreadable; treating overlays as empty: {}",
          e.getMessage());
      return new LinkedHashMap<>();
    }
  }

  private static Entry parseEntry(JsonNode node) {
    if (node == null || !node.isObject()) {
      return null;
    }
    JsonNode userNode = node.get("user");
    JsonNode folderNode = node.get("folderPath");
    if (userNode == null || !userNode.isString() || folderNode == null || !folderNode.isString()) {
      return null;
    }
    List<String> columns = new ArrayList<>();
    JsonNode columnsNode = node.get("columns");
    if (columnsNode != null && columnsNode.isArray()) {
      for (JsonNode column : columnsNode) {
        if (column != null && column.isString() && !column.stringValue().isBlank()) {
          columns.add(column.stringValue());
        }
      }
    }
    return new Entry(normalizeUser(userNode.stringValue()), folderNode.stringValue(), List.copyOf(columns));
  }

  private static void saveLocked(Path file, Map<String, Entry> entries) {
    ObjectNode root = MAPPER.createObjectNode();
    ArrayNode overlays = root.putArray("overlays");
    for (Entry entry : entries.values()) {
      ObjectNode node = overlays.addObject();
      node.put("user", entry.user());
      node.put("folderPath", entry.folderPath());
      ArrayNode columns = node.putArray("columns");
      for (String column : entry.columns()) {
        columns.add(column);
      }
    }
    try {
      Path parent = file.toAbsolutePath().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      Path temp = file.resolveSibling(file.getFileName() + ".tmp");
      Files.writeString(temp, MAPPER.writeValueAsString(root), StandardCharsets.UTF_8);
      try {
        Files.move(temp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
      } catch (AtomicMoveNotSupportedException e) {
        Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
      }
    } catch (IOException e) {
      throw new IllegalStateException("Unable to persist Explorer list columns", e);
    }
  }
}
