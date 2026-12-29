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
package com.percussion.services.auth.readiness;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Secret-free snapshot of SCIM provisioning configuration for readiness evaluation (#9433).
 *
 * <p>The system layer cannot depend on the sitemanage SCIM registry, so the sitemanage adaptor
 * projects the stored configuration onto this input: whether provisioning is enabled, whether any
 * named token is configured, and for each configured token only its expiry instant plus whether it
 * is a migrated legacy previous-overlap grace token. Token values, token hashes, scopes, and token
 * names or ids never cross this boundary (expiry instants and counts only).
 */
public final class PSScimProvisioningReadinessInput {

  /**
   * One configured SCIM bearer token reduced to non-secret expiry state.
   *
   * @param expiresAt persisted expiry instant, or {@code null} when the token never expires (or
   *     when {@code unparseableExpiry} is true)
   * @param overlapGrace {@code true} when this token is a migrated legacy previous-overlap token
   *     whose grace window is closing
   * @param unparseableExpiry {@code true} when a persisted expiry exists but cannot be parsed;
   *     authentication fails closed on such a token
   */
  public record TokenExpiry(
      Instant expiresAt, boolean overlapGrace, boolean unparseableExpiry) {}

  private final boolean enabled;
  private final boolean tokenConfigured;
  private final List<TokenExpiry> tokens;

  public PSScimProvisioningReadinessInput(
      boolean enabled, boolean tokenConfigured, List<TokenExpiry> tokens) {
    this.enabled = enabled;
    this.tokenConfigured = tokenConfigured;
    // ArrayList copy (not List.copyOf): the evaluator skips null entries defensively.
    this.tokens =
        tokens == null
            ? List.of()
            : Collections.unmodifiableList(new ArrayList<>(tokens));
  }

  /** Disabled, unconfigured snapshot: SCIM provisioning token health is a PASS. */
  public static PSScimProvisioningReadinessInput disabled() {
    return new PSScimProvisioningReadinessInput(false, false, List.of());
  }

  public boolean isEnabled() {
    return enabled;
  }

  public boolean isTokenConfigured() {
    return tokenConfigured;
  }

  public List<TokenExpiry> getTokens() {
    return tokens;
  }
}
