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
import java.util.ArrayList;
import java.util.List;

/**
 * Admin view of the SCIM deactivated-user registry ({@code
 * rxconfig/Scim/scim-deactivated-users.json}, #9660, parent #8977): every user name the identity
 * provider deprovisioned via SCIM {@code active=false} and that has not been cleared or
 * reactivated by the provider or an Administrator.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimDeactivatedUsers {

  /** Deactivated user names, sorted case-insensitively for deterministic listing. */
  private List<ScimDeactivatedUser> users = new ArrayList<>();

  /** Number of deactivated user entries ({@code users.size()}). */
  private int count;

  public ScimDeactivatedUsers() {}

  public ScimDeactivatedUsers(List<ScimDeactivatedUser> users) {
    setUsers(users);
  }

  public List<ScimDeactivatedUser> getUsers() {
    return users;
  }

  public void setUsers(List<ScimDeactivatedUser> users) {
    this.users = users == null ? new ArrayList<>() : new ArrayList<>(users);
    this.count = this.users.size();
  }

  public int getCount() {
    return count;
  }

  public void setCount(int count) {
    this.count = count;
  }
}
