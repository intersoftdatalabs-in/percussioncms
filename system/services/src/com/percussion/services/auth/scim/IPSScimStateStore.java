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

package com.percussion.services.auth.scim;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Database-backed registry shared by every cluster node for SCIM 2.0 provisioning state (#9705):
 * the enabled flag and named bearer-token hashes, the deactivated-user registry, and the SCIM
 * resource metadata sidecar ({@code externalId}, {@code meta.lastModified}, Enterprise User
 * extension). Replaces the node-local {@code rxconfig/Scim/*.json} files as the production store;
 * the JSON files remain only as the legacy unit-test seam and the one-time migration source.
 *
 * <p>Only SHA-256 hashes of bearer tokens are ever stored — never plaintext token values. Mutations
 * apply per-resource (insert/update/delete) or, for the configuration document, through an
 * optimistic version check so two nodes cannot lose each other's token create/revoke/last-used
 * update.
 */
public interface IPSScimStateStore {

  /** Resource type discriminator for SCIM users in the metadata table. */
  String RESOURCE_USER = "USER";

  /** Resource type discriminator for SCIM groups (CMS roles) in the metadata table. */
  String RESOURCE_GROUP = "GROUP";

  /** Load the configuration document (enabled flag plus ordered named tokens). */
  PSScimConfigState loadConfig();

  /**
   * Replace the configuration document only when the stored version still equals {@code
   * expectedVersion} (0 means "no document stored yet"). Returns {@code false} when another node
   * updated the document first.
   */
  boolean saveConfigIfVersion(
      long expectedVersion, boolean enabled, List<PSScimTokenRecord> tokens);

  /** Replace the configuration document unconditionally (test/import seam). */
  void saveConfig(boolean enabled, List<PSScimTokenRecord> tokens);

  /** Lowercased, trimmed deactivated user names shared across the cluster. */
  Set<String> deactivatedUserNames();

  /** Persist a deactivation; idempotent when the name is already deactivated. */
  void markDeactivated(String userName);

  /** Remove a deactivation; returns {@code true} when an existing entry was removed. */
  boolean clearDeactivated(String userName);

  /** Load the full resource metadata sidecar (users and groups). */
  PSScimMetadataSnapshot loadMetadata();

  /** Replace one resource's metadata entry (insert when absent). */
  void putMetadata(String resourceType, String resourceName, PSScimMetadataEntry entry);

  /**
   * Refresh {@code lastModified} for each listed resource in one transaction, preserving any
   * existing {@code externalId} and Enterprise User extension values; creates entries for keys
   * that had none (with a {@code null} external id).
   */
  void touchMetadata(String resourceType, Collection<String> resourceNames, Instant lastModified);

  /** Delete one resource's metadata entry; a no-op when absent. */
  void removeMetadata(String resourceType, String resourceName);

  /** True when the one-time legacy JSON import has already been recorded in the database. */
  boolean isLegacyImportRecorded();

  /**
   * Import legacy {@code rxconfig/Scim/*.json} registries into an empty database exactly once.
   * Each registry is imported only when its tables are empty; a database-level marker row makes
   * the operation idempotent across restarts and concurrent nodes. Returns {@code true} when this
   * call recorded the import.
   */
  boolean importLegacyIfNeeded(PSScimLegacyData data);

  /** Immutable legacy import payload parsed by the caller from the JSON registries. */
  record PSScimLegacyData(
      PSScimLegacyConfig config,
      Set<String> deactivatedUserNames,
      Map<String, PSScimMetadataEntry> userMetadata,
      Map<String, PSScimMetadataEntry> groupMetadata) {}

  /** Legacy configuration document payload (enabled flag plus already-migrated tokens). */
  record PSScimLegacyConfig(boolean enabled, List<PSScimTokenRecord> tokens) {}
}
