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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.scim.IScimProvisioningAdaptor;
import com.percussion.rest.scim.ScimGroup;
import com.percussion.rest.scim.ScimGroupListResponse;
import com.percussion.rest.scim.ScimPatchOp;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimTokenPrincipal;
import com.percussion.rest.scim.ScimUser;
import com.percussion.rest.scim.ScimUserListResponse;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link IScimProvisioningAdaptor}. Required for ApplicationContext load after
 * constructor injection on the SCIM resources (see rest/AGENTS.md MainTest stubs). Bearer
 * validation and persistence live in the sitemanage production adaptor; this stub only keeps the
 * test context loadable.
 */
@Component
@Lazy
public class TestScimProvisioningAdaptor implements IScimProvisioningAdaptor {

  @Override
  public ScimTokenPrincipal authenticate(String authorizationHeader) {
    // Test stub: no bearer registry to validate against; grants every scope.
    return new ScimTokenPrincipal("test-token", "Test token", ScimScopes.ALL);
  }

  @Override
  public ScimUserListResponse listUsers(String filter, int startIndex, int count) {
    return new ScimUserListResponse();
  }

  @Override
  public ScimUser getUser(String id) {
    return null;
  }

  @Override
  public ScimUser createUser(ScimUser user) {
    return user;
  }

  @Override
  public ScimUser replaceUser(String id, ScimUser user, String ifMatch) {
    return user;
  }

  @Override
  public ScimUser patchUser(String id, List<ScimPatchOp> ops, String ifMatch) {
    return null;
  }

  @Override
  public void deleteUser(String id, String ifMatch) {
    // Test stub: no user store to mutate.
  }

  @Override
  public ScimGroupListResponse listGroups(String filter, int startIndex, int count) {
    return new ScimGroupListResponse();
  }

  @Override
  public ScimGroup getGroup(String id) {
    return null;
  }

  @Override
  public ScimGroup createGroup(ScimGroup group) {
    return group;
  }

  @Override
  public ScimGroup replaceGroup(String id, ScimGroup group, String ifMatch) {
    return group;
  }

  @Override
  public ScimGroup patchGroup(String id, List<ScimPatchOp> ops, String ifMatch) {
    return null;
  }

  @Override
  public void deleteGroup(String id, String ifMatch) {
    // Test stub: no role store to mutate.
  }
}
