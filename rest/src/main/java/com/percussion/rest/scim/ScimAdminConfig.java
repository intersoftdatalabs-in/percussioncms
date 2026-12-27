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
 * only {@code tokenConfigured} and its creation timestamp are exposed. Token expiry and the
 * previous-token overlap slot (#9239) are exposed as timestamps/flags only — never token material.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimAdminConfig {

  /** Service-relative SCIM base path appended to the CMS origin by clients. */
  public static final String BASE_PATH = "/services/scim/v2";

  private boolean enabled;
  private boolean tokenConfigured;
  private String tokenCreatedAt;
  /** ISO-8601 expiry of the primary bearer token, or {@code null} when it never expires. */
  private String tokenExpiresAt;

  /** Whether a previous token is currently accepted inside its overlap grace window. */
  private boolean previousTokenConfigured;

  /** ISO-8601 end of the previous token's overlap window, or {@code null} when none is configured. */
  private String previousTokenExpiresAt;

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

  public String getTokenExpiresAt() {
    return tokenExpiresAt;
  }

  public void setTokenExpiresAt(String tokenExpiresAt) {
    this.tokenExpiresAt = tokenExpiresAt;
  }

  public boolean isPreviousTokenConfigured() {
    return previousTokenConfigured;
  }

  public void setPreviousTokenConfigured(boolean previousTokenConfigured) {
    this.previousTokenConfigured = previousTokenConfigured;
  }

  public String getPreviousTokenExpiresAt() {
    return previousTokenExpiresAt;
  }

  public void setPreviousTokenExpiresAt(String previousTokenExpiresAt) {
    this.previousTokenExpiresAt = previousTokenExpiresAt;
  }

  public String getBasePath() {
    return basePath;
  }

  public void setBasePath(String basePath) {
    this.basePath = basePath;
  }
}
