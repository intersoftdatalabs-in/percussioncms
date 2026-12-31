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

package com.percussion.services.auth.sso;

/**
 * Public sign-in page summary of one enabled SSO provider (#8979 OIDC; #8981 adds SAML).
 *
 * @param id stable provider id (safe path/token characters)
 * @param displayName human label shown on the login page button
 * @param type provider protocol ({@code OIDC} or {@code SAML}); the login page builds the
 *     protocol-specific login-start href from it. Never {@code null} from production listing.
 * @param displayOrder optional configured display order (#9567): {@code null} means unordered
 *     (after every ordered provider). Listings arrive already sorted by it (nulls last, ties by
 *     id); the value rides along so consumers can re-apply the same deterministic order.
 */
public record PSSsoProviderSummary(
    String id, String displayName, String type, Integer displayOrder) {

  /** Back-compat constructor for callers/tests predating the display-order field (#9567). */
  public PSSsoProviderSummary(String id, String displayName, String type) {
    this(id, displayName, type, null);
  }

  /** Back-compat constructor for OIDC-only callers/tests predating the SAML listing (#8981). */
  public PSSsoProviderSummary(String id, String displayName) {
    this(id, displayName, "OIDC", null);
  }
}
