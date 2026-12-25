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

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Admin view of SCIM provisioning configuration (#9124). The bearer token itself is never present:
 * only {@code tokenConfigured} and its creation timestamp are exposed.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimAdminConfig {

  /** Service-relative SCIM base path appended to the CMS origin by clients. */
  public static final String BASE_PATH = "/services/scim/v2";

  private boolean enabled;
  private boolean tokenConfigured;
  private String tokenCreatedAt;
  private String basePath = BASE_PATH;

  public ScimAdminConfig() {}

  public boolean isEnabled() {
    return enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public boolean isTokenConfigured() {
    return tokenConfigured;
  }

  public void setTokenConfigured(boolean tokenConfigured) {
    this.tokenConfigured = tokenConfigured;
  }

  public String getTokenCreatedAt() {
    return tokenCreatedAt;
  }

  public void setTokenCreatedAt(String tokenCreatedAt) {
    this.tokenCreatedAt = tokenCreatedAt;
  }

  public String getBasePath() {
    return basePath;
  }

  public void setBasePath(String basePath) {
    this.basePath = basePath;
  }
}
