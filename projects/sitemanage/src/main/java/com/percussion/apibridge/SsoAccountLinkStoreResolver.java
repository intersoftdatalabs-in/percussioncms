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
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Resolves the cluster-wide database-backed SSO account-link store ({@code
 * sys_ssoAccountLinkStore}, #9706) for {@link SsoAccountLinkService}. Production servers get the
 * shared database store; isolated unit tests without a Spring context get {@code null} and keep
 * the legacy JSON-file seam. On the first successful resolve the one-time legacy {@code
 * rxconfig/SsoIdp/account-links.json} import is run (idempotent across nodes/restarts via the
 * database marker row; a node with no legacy links on disk records no marker, so a node still
 * holding the registry can import later).
 */
final class SsoAccountLinkStoreResolver {

  private static final Logger log = LogManager.getLogger(SsoAccountLinkStoreResolver.class);

  private static volatile IPSSsoAccountLinkService resolved;
  private static volatile boolean legacyImportDone;

  private SsoAccountLinkStoreResolver() {}

  /**
   * The shared database store, or {@code null} when no Spring context/bean is available (isolated
   * unit tests keep the JSON registry seam).
   */
  static IPSSsoAccountLinkService dbStore() {
    IPSSsoAccountLinkService store = resolved;
    if (store == null) {
      try {
        IPSSsoAccountLinkService bean = PSAuthServiceLocator.getSsoAccountLinkStore();
        if (bean == null) {
          return null;
        }
        resolved = bean;
        store = bean;
      } catch (RuntimeException e) {
        log.debug(
            "SSO account-link database store unavailable; using legacy JSON registry: {}",
            e.getMessage());
        return null;
      }
    }
    if (!legacyImportDone) {
      importLegacyOnce(store);
    }
    return store;
  }

  /** Runs the one-time legacy import for {@code store} from its default registry file. */
  private static void importLegacyOnce(IPSSsoAccountLinkService store) {
    synchronized (SsoAccountLinkStoreResolver.class) {
      if (legacyImportDone) {
        return;
      }
      try {
        if (store.isLegacyImportRecorded()) {
          legacyImportDone = true;
          return;
        }
        importLegacyOnce(store, SsoAccountLinkService.defaultRegistryFile());
        // Only mark this JVM done when the store recorded the import (or already had it);
        // an empty/missing legacy file leaves the attempt retryable for a later node boot.
        legacyImportDone = store.isLegacyImportRecorded();
      } catch (RuntimeException e) {
        // A store outage at first use must not break link lookups; retry on the next call.
        log.warn("Legacy SSO account-link import deferred: {}", e.getMessage());
      }
    }
  }

  /**
   * Imports the legacy registry at {@code legacyFile} into {@code store} when not already
   * recorded. Returns {@code true} when this call recorded the import. Parsing reuses {@link
   * SsoAccountLinkService#parseLinks} so upgraded deployments keep exactly the links the file
   * registry validated. Subjects are never logged.
   */
  static boolean importLegacyOnce(IPSSsoAccountLinkService store, Path legacyFile) {
    if (store == null || legacyFile == null || !Files.isRegularFile(legacyFile)) {
      return false;
    }
    if (store.isLegacyImportRecorded()) {
      return false;
    }
    List<PSSsoLinkedIdentity> links;
    try {
      links = SsoAccountLinkService.parseLinks(Files.readString(legacyFile, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.warn(
          "Legacy SSO account-link registry unreadable; skipping import: {}", e.getMessage());
      return false;
    }
    return store.importLegacyLinksIfNeeded(links);
  }

  /** Test seam: forget the cached bean and import flag. */
  static void resetForTest() {
    resolved = null;
    legacyImportDone = false;
  }
}
