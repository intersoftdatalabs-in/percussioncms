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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.servlets;

import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Public bridge for terminating this node's local SSO sessions on behalf of the admin force
 * sign-out (#9657). The OIDC and SAML session registries stay package-private servlet internals;
 * sitemanage adaptors (a different package, same JVM) call this entry point instead. Each
 * protocol's termination is best-effort: the caller's {@code SESSION_VERSION} bump already ends
 * every session at its next request, so a failure here is logged, never surfaced.
 */
public final class PSSsoSessionTerminator {

  private static final Logger log = LogManager.getLogger(PSSsoSessionTerminator.class);

  private PSSsoSessionTerminator() {}

  /**
   * Terminate every locally registered OIDC and SAML session belonging to one CMS user.
   *
   * @param userName CMS user name (matched case-insensitively by the registries)
   * @return total sessions terminated across both protocols (0 for a blank user name)
   */
  public static int terminateSessionsForUser(String userName) {
    if (StringUtils.isBlank(userName)) {
      return 0;
    }
    int terminated = 0;
    try {
      terminated += PSSsoOidcSessionRegistry.terminateSessionsForUser(userName);
    } catch (RuntimeException ex) {
      log.warn("Local OIDC session termination skipped for {}: {}", userName, ex.getMessage());
    }
    try {
      terminated += PSSsoSamlSessionRegistry.terminateSessionsForUser(userName);
    } catch (RuntimeException ex) {
      log.warn("Local SAML session termination skipped for {}: {}", userName, ex.getMessage());
    }
    return terminated;
  }
}
