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
   * Update the non-secret metadata (name, scopes, expiry) of one named token without rotating its
   * secret (#9910). The token plaintext keeps authenticating unchanged. Writes a structured audit
   * record. Requires the Admin role and recent MFA step-up when the acting admin has an enrolled
   * factor.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 on a missing/invalid name or scopes, a
   *     duplicate name, mutually exclusive expiry fields, or out-of-range expiry; 403 for
   *     non-Admins; 404 when no token has this id; 428 (via {@code PSStepUpRequiredException})
   *     when step-up MFA is required
   */
  ScimTokenSummary updateToken(String tokenId, ScimTokenUpdateRequest request);

  /**
   * Rotate one named token's secret (#9910): mints a new plaintext secret (returned once)
   * preserving the token's id, name, and scopes. With {@code overlapMinutes > 0} the old secret
   * keeps authenticating as a temporary expiring "previous" token entry until the grace deadline;
   * with 0/omitted the old secret stops authenticating immediately. Writes a structured audit
   * record. Requires the Admin role and recent MFA step-up when the acting admin has an enrolled
   * factor.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 on a blank id or out-of-range overlap/expiry;
   *     403 for non-Admins; 404 when no token has this id; 428 (via {@code
   *     PSStepUpRequiredException}) when step-up MFA is required
   */
  ScimTokenResult rotateToken(String tokenId, ScimTokenRotateRequest request);

  /**
   * Revoke (remove) one named token immediately. Tokens using the revoked bearer value fail
   * authentication with 401 from the next request onward.
   *
   * @throws jakarta.ws.rs.WebApplicationException 404 when no token has this id
   */
  void revokeToken(String tokenId);

  /**
   * List every user name currently recorded as deactivated by SCIM ({@code active=false});
   * sorted case-insensitively. Requires the Admin role.
   *
   * @throws jakarta.ws.rs.WebApplicationException 403 for non-Admins
   */
  ScimDeactivatedUsers listDeactivatedUsers();

  /**
   * Clear (reactivate) one SCIM-deactivated user entry so the user is no longer reported as
   * {@code active: false} by the SCIM provisioning endpoints. Writes a structured audit record.
   * Requires the Admin role and, when the acting admin has an enrolled MFA factor, recent MFA
   * step-up (#9800).
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 for a blank user name, 403 for non-Admins,
   *     404 when the user has no deactivation record; 428 (via {@code PSStepUpRequiredException})
   *     when step-up MFA is required
   */
  void clearDeactivatedUser(String userName);
}
