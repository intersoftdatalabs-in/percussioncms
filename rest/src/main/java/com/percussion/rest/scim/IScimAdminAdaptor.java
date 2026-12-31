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

package com.percussion.rest.scim;

/**
 * Adaptor for Admin-managed SCIM provisioning configuration (#9124, #9366). Every method requires
 * the Admin role (session authenticated, unlike the bearer-authenticated provisioning endpoints).
 * Bearer tokens are named, scoped, and independently revocable; plaintext is returned once on
 * creation and stored only as a SHA-256 hash.
 */
public interface IScimAdminAdaptor {

  /** Current configuration with non-secret summaries of every named token. */
  ScimAdminConfig getConfig();

  /** Enable or disable SCIM provisioning. Disabling rejects every bearer request with 401. */
  ScimAdminConfig setEnabled(boolean enabled);

  /**
   * Create one named, scoped bearer token. The plaintext is returned exactly once in the result;
   * only its SHA-256 hash is persisted.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 on a missing/invalid name, unsupported or
   *     empty scope set, duplicate name, or out-of-range expiry
   */
  ScimTokenResult createToken(ScimTokenCreateRequest request);

  /**
   * Revoke (remove) one named token immediately. Tokens using the revoked bearer value fail
   * authentication with 401 from the next request onward.
   *
   * @throws jakarta.ws.rs.WebApplicationException 404 when no token has this id
   */
  void revokeToken(String tokenId);

  /**
   * List every user currently recorded as SCIM-deactivated ({@code active=false} from an IdP),
   * sorted by normalized user name. Only names are returned — never credentials or tokens.
   *
   * @throws jakarta.ws.rs.WebApplicationException 403 for non-Admins
   */
  ScimDeactivatedUserList listDeactivatedUsers();

  /**
   * Clear the SCIM deactivation record for one user so SCIM reports the user active again. This
   * only removes the registry marker; it does not restore the user's sessions, remembered
   * devices, or password (the deprovisioning {@code SESSION_VERSION} bump stays in effect).
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 on a blank user name, 403 for non-Admins,
   *     404 when the user is not currently in the deactivated registry
   */
  void clearDeactivatedUser(String userName);
}
