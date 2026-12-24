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

package com.percussion.rest.sso;

import java.util.List;

/**
 * Adaptor for the SSO identity-provider configuration registry (#8978). Every method is
 * Admin-only; secret fields are write-only on the wire DTO.
 */
public interface ISsoIdpConfigAdaptor {

  /** All stored providers, id-sorted, secrets redacted. */
  List<SsoIdpConfig> listConfigs();

  /**
   * One provider by id, or {@code null} when no provider with that id is stored.
   *
   * @param id provider id (blank is illegal)
   */
  SsoIdpConfig getConfig(String id);

  /**
   * Create or replace one provider configuration (Admin). Secrets supplied in the body are
   * encrypted before persistence; a blank secret on update keeps the stored value.
   *
   * @param id provider id from the path; the body id (when present) must match
   * @param body configuration to store
   * @return stored configuration with secrets redacted and {@code *Configured} flags set
   * @throws IllegalArgumentException blank/unsafe id, id mismatch, missing required fields, or
   *     invalid URLs/mappings (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 when the caller is not an Admin
   */
  SsoIdpConfig saveConfig(String id, SsoIdpConfig body);

  /**
   * Remove one provider configuration (Admin).
   *
   * @param id provider id
   * @throws IllegalArgumentException blank or unsafe id (HTTP 400)
   * @throws jakarta.ws.rs.WebApplicationException 403 non-Admin, 404 unknown id
   */
  void deleteConfig(String id);

  /**
   * Locally validate one stored configuration (Admin). No IdP network call is made; see {@link
   * SsoIdpConfigTestResult}.
   *
   * @param id provider id
   * @return test outcome, or {@code null} when no provider with that id is stored
   */
  SsoIdpConfigTestResult testConfig(String id);
}
