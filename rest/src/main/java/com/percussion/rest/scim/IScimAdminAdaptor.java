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

package com.percussion.rest.scim;

/**
 * Adaptor for Admin-managed SCIM provisioning configuration (#9124). Every method requires the
 * Admin role (session authenticated, unlike the bearer-authenticated provisioning endpoints).
 */
public interface IScimAdminAdaptor {

  /** Current configuration (token never included). */
  ScimAdminConfig getConfig();

  /** Enable or disable SCIM provisioning. Disabling rejects every bearer request with 401. */
  ScimAdminConfig setEnabled(boolean enabled);

  /**
   * Generate a new bearer token with no expiry and no overlap grace (rotating any existing token:
   * the old token stops working immediately — the pre-#9239 behavior). Returns the plaintext
   * exactly once.
   */
  ScimTokenResult generateToken();

  /**
   * Generate a new bearer token with an optional expiry and dual-token overlap grace (#9239).
   *
   * @param expiresInDays {@code null} for a token that never expires; otherwise the new token
   *     expires this many days from issuance (expired tokens are rejected with 401)
   * @param overlapMinutes {@code null} or {@code 0} for immediate invalidation of the previous
   *     token; otherwise the previous token remains accepted alongside the new one until this
   *     many minutes from rotation (bounded by the implementation; also bounded by the previous
   *     token's own expiry when it has one)
   * @return the plaintext exactly once, plus the new expiry / overlap deadline when set
   */
  default ScimTokenResult generateToken(Integer expiresInDays, Integer overlapMinutes) {
    return generateToken();
  }

  /** Revoke the bearer token immediately (primary and any previous overlap token). */
  void revokeToken();

  /**
   * Revoke only the previous overlap token (#9239), leaving the current token untouched. The
   * previous token stops authenticating immediately. No-op when no previous token is configured.
   */
  default void revokePreviousToken() {
    // Default no-op keeps older adaptor implementations source-compatible.
  }
}
