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
 * Admin view of the SCIM deactivated-user registry (#9660, parent #8977): every user name a SCIM
 * IdP deprovisioned via {@code active=false}, sorted by normalized user name. Only names are
 * exposed — never credentials, session state, or bearer-token material.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimDeactivatedUserList {

  /** Deactivated user entries sorted by normalized user name (never empty-null). */
  private List<ScimDeactivatedUserSummary> users = new ArrayList<>();

  /** Number of deactivated user entries in {@link #users}. */
  private int count;

  public ScimDeactivatedUserList() {}

  public ScimDeactivatedUserList(List<ScimDeactivatedUserSummary> users) {
    setUsers(users);
  }

  public List<ScimDeactivatedUserSummary> getUsers() {
    return users;
  }

  public void setUsers(List<ScimDeactivatedUserSummary> users) {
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
