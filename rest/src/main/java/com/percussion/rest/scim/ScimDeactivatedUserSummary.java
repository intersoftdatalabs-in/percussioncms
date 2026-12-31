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
 * One SCIM-deactivated user registry entry (#9660, parent #8977). The registry stores only the
 * normalized (trimmed, lowercased) CMS user name that a SCIM IdP deprovisioned via {@code
 * active=false}; no passwords, sessions, tokens, or other credential material are exposed here.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimDeactivatedUserSummary {

  /** Normalized CMS user name recorded in the deactivation registry. */
  private String userName;

  public ScimDeactivatedUserSummary() {}

  public ScimDeactivatedUserSummary(String userName) {
    this.userName = userName;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }
}
