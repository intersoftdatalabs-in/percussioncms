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

package com.percussion.apibridge;

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoRoleSyncMode;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Claim-driven role reconciliation shared by the OIDC and SAML sign-in flows (#9316, parent
 * #8977).
 *
 * <p>{@code ADDITIVE} (the default, including {@code null}/legacy stored configs) keeps the
 * historical behavior: existing roles plus mapped roles. {@code AUTHORITATIVE} revokes roles
 * targeted by <em>this provider's</em> claim-role mappings when the current claims no longer
 * map them, because the IdP is the authority for those roles. Two guardrails always apply in
 * authoritative mode, so an IdP misconfiguration cannot lock operators out:
 *
 * <ul>
 *   <li>the protected local {@code Admin} role is never revoked by SSO sync, even when a mapping
 *       targets it and the IdP no longer asserts it; and
 *   <li>roles not targeted by any of this provider's mappings (local/manual assignments) are
 *       preserved untouched.
 * </ul>
 *
 * <p>Callers additionally refuse to persist an empty authoritative result (see {@code
 * mapClaims}/{@code mapIdentity}): sign-in is denied with {@code NO_ROLES} instead of leaving
 * the account roleless.
 */
final class SsoRoleSync {

  /** Protected local administrator role name (compared case-insensitively, exact match). */
  static final String PROTECTED_ADMIN_ROLE = "Admin";

  private SsoRoleSync() {}

  /** Effective mode for one provider; {@code null} (legacy configs) means {@code ADDITIVE}. */
  static SsoRoleSyncMode effectiveMode(SsoIdpConfig cfg) {
    if (cfg == null || cfg.getRoleSyncMode() == null) {
      return SsoRoleSyncMode.ADDITIVE;
    }
    return cfg.getRoleSyncMode();
  }

  static boolean isAuthoritative(SsoIdpConfig cfg) {
    return effectiveMode(cfg) == SsoRoleSyncMode.AUTHORITATIVE;
  }

  /**
   * Lowercase keys of every CMS role targeted by {@code mappings}, canonicalized against {@code
   * allRoles} when possible (the same canonicalization sign-in applies to mapped roles). A
   * mapping whose role is not a defined CMS role contributes its trimmed configured name, so a
   * role renamed/recreated later is still recognized as SSO-managed.
   */
  static Set<String> mappableRoleKeys(List<ClaimRoleMapping> mappings, List<String> allRoles) {
    Set<String> keys = new LinkedHashSet<>();
    if (mappings == null) {
      return keys;
    }
    for (ClaimRoleMapping mapping : mappings) {
      if (mapping == null) {
        continue;
      }
      String roleName = StringUtils.trimToNull(mapping.getRoleName());
      if (roleName == null) {
        continue;
      }
      String canonical = canonicalRoleName(allRoles, roleName);
      keys.add((canonical != null ? canonical : roleName).toLowerCase(Locale.ROOT));
    }
    return keys;
  }

  /**
   * Reconciles {@code existingRoles} with {@code mappedRoles} under the provider's mode. {@code
   * mappableKeys} is only consulted in authoritative mode; pass {@link #mappableRoleKeys} for
   * the provider's mappings. Order is stable: preserved existing roles first, then mapped roles
   * in claim-evaluation order, deduplicated case-insensitively.
   */
  static List<String> syncRoles(
      SsoRoleSyncMode mode,
      List<String> existingRoles,
      List<String> mappedRoles,
      Set<String> mappableKeys) {
    Set<String> out = new LinkedHashSet<>();
    Set<String> seenLower = new LinkedHashSet<>();
    boolean authoritative = mode == SsoRoleSyncMode.AUTHORITATIVE;
    if (existingRoles != null) {
      for (String role : existingRoles) {
        if (isRevocable(role, authoritative, mappableKeys)) {
          continue;
        }
        addRole(out, seenLower, role);
      }
    }
    if (mappedRoles != null) {
      for (String role : mappedRoles) {
        addRole(out, seenLower, role);
      }
    }
    return new ArrayList<>(out);
  }

  /** {@code true} when authoritative sync must drop this existing role (SSO-managed, unmapped). */
  private static boolean isRevocable(
      String role, boolean authoritative, Set<String> mappableKeys) {
    if (!authoritative || StringUtils.isBlank(role) || mappableKeys == null) {
      return false;
    }
    String trimmed = role.trim();
    if (PROTECTED_ADMIN_ROLE.equalsIgnoreCase(trimmed)) {
      return false;
    }
    return mappableKeys.contains(trimmed.toLowerCase(Locale.ROOT));
  }

  private static String canonicalRoleName(List<String> allRoles, String candidate) {
    if (allRoles == null) {
      return null;
    }
    for (String role : allRoles) {
      if (role != null && role.trim().equalsIgnoreCase(candidate)) {
        return role.trim();
      }
    }
    return null;
  }

  private static void addRole(Set<String> out, Set<String> seenLower, String role) {
    if (StringUtils.isBlank(role)) {
      return;
    }
    String trimmed = role.trim();
    if (seenLower.add(trimmed.toLowerCase(Locale.ROOT))) {
      out.add(trimmed);
    }
  }
}
