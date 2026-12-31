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

import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.scim.IPSScimStateStore;
import java.nio.file.Path;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Resolves the cluster-wide database-backed SCIM state store bean ({@code sys_scimStateStore},
 * #9705) for the SCIM registry stores. Production servers get the shared database store; isolated
 * unit tests without a Spring context get {@code null} and keep the legacy JSON-file seam. On the
 * first successful resolve the one-time legacy {@code rxconfig/Scim/*.json} import is run
 * (idempotent across nodes/restarts via the database marker row).
 */
final class ScimStateStoreResolver {

  private static final Logger log = LogManager.getLogger(ScimStateStoreResolver.class);

  private static volatile IPSScimStateStore resolved;
  private static volatile boolean legacyImportDone;

  private ScimStateStoreResolver() {}

  /**
   * The shared database store, or {@code null} when no Spring context/bean is available (isolated
   * unit tests keep the JSON registry seam).
   */
  static IPSScimStateStore dbStore() {
    IPSScimStateStore store = resolved;
    if (store == null) {
      try {
        IPSScimStateStore bean = PSAuthServiceLocator.getScimStateStore();
        if (bean == null) {
          return null;
        }
        resolved = bean;
        store = bean;
      } catch (RuntimeException e) {
        log.debug(
            "SCIM database state store unavailable; using legacy JSON registries: {}",
            e.getMessage());
        return null;
      }
    }
    if (!legacyImportDone) {
      try {
        Path legacyDir = ScimConfigStore.defaultRegistryDir();
        if (legacyDir != null) {
          ScimLegacyMigration.importFrom(store, legacyDir);
        }
        legacyImportDone = true;
      } catch (RuntimeException e) {
        // A store outage at startup must not break store construction; retry on the next call.
        log.warn("Legacy SCIM registry import deferred: {}", e.getMessage());
      }
    }
    return store;
  }

  /** Test seam: forget the cached bean and import flag. */
  static void resetForTest() {
    resolved = null;
    legacyImportDone = false;
  }
}
