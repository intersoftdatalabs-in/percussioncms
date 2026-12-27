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

import java.util.Collection;
import java.util.List;

/**
 * Seam over the CMS backend role directory used by the OIDC login flow (#8979).
 *
 * <p>Kept exact (no SQL LIKE substring matching): {@link #rolesForUser(String)} must return only
 * roles whose members contain a subject whose name equals the supplied user name
 * case-insensitively. This prevents a claim-mapped user name like {@code adm} from inheriting
 * {@code Admin}'s roles.
 */
interface SsoRoleDirectory {

  /** Canonical CMS role names, never {@code null}. */
  List<String> allRoles();

  /** Roles whose member list contains the exact user name, never {@code null}. */
  List<String> rolesForUser(String userName);

  /** Replace the user's complete CMS role set, creating the subject when needed. */
  void setUserRoles(String userName, Collection<String> roles);

  /** Store the user's CMS email attribute (best effort for JIT users). */
  void setUserEmail(String userName, String email);

  /** Store the user's display name attribute (best effort for JIT users, #9316 parity). */
  void setUserDisplayName(String userName, String displayName);
}
