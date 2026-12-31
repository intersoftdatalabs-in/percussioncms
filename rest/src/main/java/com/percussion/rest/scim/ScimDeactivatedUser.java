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
 * One user name that SCIM has marked deactivated ({@code active=false}) and not yet reactivated
 * (#9660, parent #8977). The registry stores only the normalized (lowercased) CMS user name.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimDeactivatedUser {

  private String userName;

  public ScimDeactivatedUser() {}

  public ScimDeactivatedUser(String userName) {
    this.userName = userName;
  }

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }
}
