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

package com.percussion.services.auth.sso;

import java.util.Map;

/**
 * Database-backed SSO identity-provider configuration store shared by every cluster node (#9798,
 * parent #8977): one row per provider id holding the serialized provider configuration document
 * (encrypted secrets only — the same JSON shape as one entry of the legacy {@code
 * rxconfig/SsoIdp/idp-configs.json} registry). Replaces the node-local JSON registry as the
 * production store; the JSON file remains only as the legacy unit-test seam and the one-time
 * migration source.
 *
 * <p>All methods propagate storage failures as {@link RuntimeException} so callers fail closed
 * instead of silently falling back to per-node state. Provider ids are validated by the caller
 * before they reach this store; the store only accepts safe ids and bounded lengths.
 */
public interface IPSSsoIdpConfigStore {

  /** Maximum provider id length supported by the database key column. */
  int MAX_PROVIDER_ID_LENGTH = 64;

  /**
   * Load the provider configurations and registry version from one consistent database snapshot.
   * Returns version {@code 0} and an empty map when no provider or state row exists yet.
   */
  PSSsoIdpConfigSnapshot loadSnapshot();

  /**
   * Insert or replace one provider configuration row and bump the registry version. The JSON
   * document never contains plaintext secrets; callers encrypt before serializing.
   */
  void saveProvider(String providerId, String providerJson);

  /**
   * Delete one provider configuration row and bump the registry version; returns {@code true}
   * when an existing row was removed.
   */
  boolean deleteProvider(String providerId);

  /**
   * Atomically replace the stored provider snapshot with {@code providers} (provider id →
   * serialized provider node) in one transaction, only when the stored registry version still
   * equals {@code expectedVersion}. Rows absent from the map are deleted and added/changed rows
   * are inserted or updated. Returns {@code false} when another node changed the registry first
   * (so the caller must reject the stale write instead of reverting a concurrent edit).
   */
  boolean replaceProvidersIfVersion(long expectedVersion, Map<String, String> providers);

  /** Number of stored provider configurations (secret-free count for readiness reporting). */
  int providerCount();

  /** True when the one-time legacy JSON import has already been recorded in the database. */
  boolean isLegacyImportRecorded();

  /**
   * Import legacy {@code rxconfig/SsoIdp/idp-configs.json} providers into a pristine database
   * exactly once. A database-level marker row makes the operation idempotent across restarts and
   * concurrent nodes. A database that has already been used is never imported into — not even
   * when every provider was deleted again (the state-version row proves prior use), so a stale
   * legacy file on another node cannot resurrect deleted providers; in that case this call only
   * records the marker. Returns {@code true} when this call recorded the import/marker.
   */
  boolean importLegacyIfNeeded(Map<String, String> providers);
}
