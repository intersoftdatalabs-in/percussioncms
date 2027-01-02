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
 * Optional request body for rotating one named SCIM bearer token (#9910, parent #8977): mints a
 * new plaintext secret while preserving the token's name, scopes, and id. {@code overlapMinutes}
 * keeps the old secret authenticating until that many minutes have elapsed (a temporary
 * "previous" token entry that expires at the grace deadline); {@code 0} or omitted revokes the
 * old secret immediately. {@code expiresInDays} optionally resets the rotated token's expiry;
 * omitted keeps the existing expiry unchanged.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimTokenRotateRequest {

  /** Minutes the old secret stays valid after rotation (0..10080); 0 or null = immediate. */
  private Integer overlapMinutes;
  /** Optional new lifetime in days (1..3650) from now; {@code null} keeps the current expiry. */
  private Integer expiresInDays;

  public ScimTokenRotateRequest() {}

  public ScimTokenRotateRequest(Integer overlapMinutes, Integer expiresInDays) {
    this.overlapMinutes = overlapMinutes;
    this.expiresInDays = expiresInDays;
  }

  public Integer getOverlapMinutes() {
    return overlapMinutes;
  }

  public void setOverlapMinutes(Integer overlapMinutes) {
    this.overlapMinutes = overlapMinutes;
  }

  public Integer getExpiresInDays() {
    return expiresInDays;
  }

  public void setExpiresInDays(Integer expiresInDays) {
    this.expiresInDays = expiresInDays;
  }
}
