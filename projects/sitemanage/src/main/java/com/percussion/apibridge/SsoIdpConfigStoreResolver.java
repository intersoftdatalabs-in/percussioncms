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
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Resolves the cluster-wide database-backed SSO IdP configuration store ({@code
 * sys_ssoIdpConfigStore}, #9798) for {@link SsoIdpConfigAdaptor}. Production servers get the
 * shared database store; isolated unit tests without a Spring context get {@code null} and keep
 * the legacy JSON-file seam. On the first successful resolve the one-time legacy {@code
 * rxconfig/SsoIdp/idp-configs.json} import is run (idempotent across nodes/restarts via the
 * database marker row; a node with no legacy registry on disk records no marker, so a node still
 * holding the registry can import later).
 */
final class SsoIdpConfigStoreResolver {

  private static final Logger log = LogManager.getLogger(SsoIdpConfigStoreResolver.class);

  private static volatile IPSSsoIdpConfigStore resolved;
  private static volatile boolean legacyImportDone;

  private SsoIdpConfigStoreResolver() {}

  /**
   * The shared database store, or {@code null} when no Spring context/bean is available (isolated
   * unit tests keep the JSON registry seam).
   */
  static IPSSsoIdpConfigStore dbStore() {
    IPSSsoIdpConfigStore store = resolved;
    if (store == null) {
      try {
        IPSSsoIdpConfigStore bean = PSAuthServiceLocator.getSsoIdpConfigStore();
        if (bean == null) {
          return null;
        }
        resolved = bean;
        store = bean;
      } catch (RuntimeException e) {
        log.debug(
            "SSO IdP database store unavailable; using legacy JSON registry: {}", e.getMessage());
        return null;
      }
    }
    if (!legacyImportDone) {
      importLegacyOnce(store);
    }
    return store;
  }

  /** Runs the one-time legacy import for {@code store} from its default registry file. */
  private static void importLegacyOnce(IPSSsoIdpConfigStore store) {
    synchronized (SsoIdpConfigStoreResolver.class) {
      if (legacyImportDone) {
        return;
      }
      try {
        if (store.isLegacyImportRecorded()) {
          legacyImportDone = true;
          return;
        }
        importLegacyOnce(store, SsoIdpConfigAdaptor.defaultRegistryFile());
        // Only mark this JVM done when the store recorded the import (or already had it); an
        // empty/missing legacy file leaves the attempt retryable for a later node boot.
        legacyImportDone = store.isLegacyImportRecorded();
      } catch (RuntimeException e) {
        // A store outage at startup must not break adaptor construction; retry on the next call.
        log.warn("Legacy SSO IdP configuration import deferred: {}", e.getMessage());
      }
    }
  }

  /**
   * Imports the legacy registry at {@code legacyFile} into {@code store} when not already
   * recorded. Returns {@code true} when this call recorded the import. Parsing reuses {@link
   * SsoIdpConfigAdaptor}'s own registry parser so upgraded deployments keep exactly the providers
   * (and already-encrypted secrets) the file registry validated.
   */
  static boolean importLegacyOnce(IPSSsoIdpConfigStore store, Path legacyFile) {
    if (store == null || legacyFile == null || !Files.isRegularFile(legacyFile)) {
      return false;
    }
    if (store.isLegacyImportRecorded()) {
      return false;
    }
    Map<String, String> providers;
    try {
      providers =
          SsoIdpConfigAdaptor.parseLegacyProviderJsonRows(
              Files.readString(legacyFile, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.warn(
          "Legacy SSO IdP configuration registry unreadable; skipping import: {}",
          e.getMessage());
      return false;
    }
    return store.importLegacyIfNeeded(providers);
  }

  /** Test seam: forget the cached bean and import flag. */
  static void resetForTest() {
    resolved = null;
    legacyImportDone = false;
  }
}
