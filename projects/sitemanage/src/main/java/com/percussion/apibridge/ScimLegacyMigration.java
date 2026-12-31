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

import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyConfig;
import com.percussion.services.auth.scim.IPSScimStateStore.PSScimLegacyData;
import com.percussion.services.auth.scim.PSScimEnterprise;
import com.percussion.services.auth.scim.PSScimMetadataEntry;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * One-time migration of the legacy node-local SCIM JSON registries ({@code
 * rxconfig/Scim/scim-config.json}, {@code scim-deactivated-users.json}, {@code
 * scim-resource-metadata.json}) into the shared database store (#9705). Parsing and legacy
 * single-token migration reuse the stores' own JSON parsers so an upgraded deployment keeps token
 * hashes, expiry, deactivation state, and metadata exactly as it authenticated before the upgrade.
 * Only token hashes ever leave the JSON file — plaintext tokens are never present in it or logged.
 */
final class ScimLegacyMigration {

  private static final Logger log = LogManager.getLogger(ScimLegacyMigration.class);

  private ScimLegacyMigration() {}

  /**
   * Import legacy registries from {@code legacyDir} into {@code store} when not already recorded.
   * Returns {@code true} when this call recorded the import.
   */
  static boolean importFrom(IPSScimStateStore store, Path legacyDir) {
    if (store == null || legacyDir == null) {
      return false;
    }
    if (store.isLegacyImportRecorded()) {
      return false;
    }
    PSScimLegacyConfig config = readConfig(legacyDir.resolve(ScimConfigStore.REGISTRY_FILE_NAME));
    Set<String> deactivated =
        readDeactivated(legacyDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME));
    ScimResourceMetadataStore.Snapshot snapshot =
        readMetadata(legacyDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME));
    PSScimLegacyData data =
        new PSScimLegacyData(
            config,
            deactivated,
            toMetadataEntries(snapshot.usersEntries()),
            toMetadataEntries(snapshot.groupsEntries()));
    return store.importLegacyIfNeeded(data);
  }

  private static PSScimLegacyConfig readConfig(Path file) {
    String text = readText(file, "SCIM configuration registry");
    if (text == null) {
      return null;
    }
    try {
      ScimConfigStore.Config config = ScimConfigStore.parseConfigJson(text);
      return new PSScimLegacyConfig(config.enabled(), toTokenRecords(config.tokens()));
    } catch (RuntimeException e) {
      log.warn("Legacy SCIM configuration registry unreadable; skipping import: {}", e.getMessage());
      return null;
    }
  }

  private static Set<String> readDeactivated(Path file) {
    String text = readText(file, "SCIM deactivation registry");
    if (text == null) {
      return Set.of();
    }
    try {
      return new LinkedHashSet<>(ScimDeactivationStore.parseNames(text));
    } catch (RuntimeException e) {
      log.warn("Legacy SCIM deactivation registry unreadable; skipping import: {}", e.getMessage());
      return Set.of();
    }
  }

  private static ScimResourceMetadataStore.Snapshot readMetadata(Path file) {
    String text = readText(file, "SCIM resource metadata registry");
    if (text == null) {
      return ScimResourceMetadataStore.Snapshot.EMPTY;
    }
    try {
      return ScimResourceMetadataStore.parse(text);
    } catch (RuntimeException e) {
      log.warn("Legacy SCIM resource metadata registry unreadable; skipping import: {}", e.getMessage());
      return ScimResourceMetadataStore.Snapshot.EMPTY;
    }
  }

  private static String readText(Path file, String description) {
    if (file == null || !Files.isRegularFile(file)) {
      return null;
    }
    try {
      return Files.readString(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      log.warn("Unable to read legacy {}; skipping import: {}", description, e.getMessage());
      return null;
    }
  }

  private static java.util.List<PSScimTokenRecord> toTokenRecords(
      java.util.List<ScimConfigStore.Token> tokens) {
    java.util.List<PSScimTokenRecord> records = new java.util.ArrayList<>();
    for (ScimConfigStore.Token token : tokens) {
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

  private static Map<String, PSScimMetadataEntry> toMetadataEntries(
      Map<String, ScimResourceMetadataStore.Entry> entries) {
    Map<String, PSScimMetadataEntry> out = new LinkedHashMap<>();
    for (Map.Entry<String, ScimResourceMetadataStore.Entry> entry : entries.entrySet()) {
      ScimResourceMetadataStore.Entry value = entry.getValue();
      if (value == null) {
        out.put(entry.getKey(), null);
        continue;
      }
      out.put(
          entry.getKey(),
          new PSScimMetadataEntry(
              value.externalId(), value.lastModified(), toEnterprise(value.enterprise())));
    }
    return out;
  }

  private static PSScimEnterprise toEnterprise(ScimResourceMetadataStore.Enterprise enterprise) {
    if (enterprise == null) {
      return null;
    }
    return new PSScimEnterprise(
        enterprise.employeeNumber(),
        enterprise.costCenter(),
        enterprise.organization(),
        enterprise.division(),
        enterprise.department(),
        enterprise.managerValue(),
        enterprise.managerRef(),
        enterprise.managerDisplayName());
  }
}
