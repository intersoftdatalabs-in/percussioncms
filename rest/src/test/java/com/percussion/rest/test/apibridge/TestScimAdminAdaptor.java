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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.scim.IScimAdminAdaptor;
import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.rest.scim.ScimDeactivatedUsers;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimTokenCreateRequest;
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.rest.scim.ScimTokenRotateRequest;
import com.percussion.rest.scim.ScimTokenSummary;
import com.percussion.rest.scim.ScimTokenUpdateRequest;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link IScimAdminAdaptor}. Required for ApplicationContext load after
 * constructor injection on {@code ScimAdminResource} (see rest/AGENTS.md MainTest stubs). Admin
 * 403 and token persistence live in the sitemanage production adaptor.
 */
@Component
@Lazy
public class TestScimAdminAdaptor implements IScimAdminAdaptor {

  @Override
  public ScimAdminConfig getConfig() {
    return new ScimAdminConfig();
  }

  @Override
  public ScimAdminConfig setEnabled(boolean enabled) {
    ScimAdminConfig config = new ScimAdminConfig();
    config.setEnabled(enabled);
    return config;
  }

  @Override
  public ScimTokenResult createToken(ScimTokenCreateRequest request) {
    List<String> scopes =
        request == null || request.getScopes() == null || request.getScopes().isEmpty()
            ? List.of(ScimScopes.USERS_READ)
            : request.getScopes();
    return new ScimTokenResult(
        "test-token",
        "test-token-id",
        request == null || request.getName() == null ? "test" : request.getName(),
        scopes,
        "2026-01-01T00:00:00Z",
        null);
  }

  @Override
  public ScimTokenSummary updateToken(String tokenId, ScimTokenUpdateRequest request) {
    List<String> scopes =
        request == null || request.getScopes() == null || request.getScopes().isEmpty()
            ? List.of(ScimScopes.USERS_READ)
            : request.getScopes();
    return new ScimTokenSummary(
        tokenId,
        request == null || request.getName() == null ? "test" : request.getName(),
        scopes,
        "2026-01-01T00:00:00Z",
        null,
        null);
  }

  @Override
  public ScimTokenResult rotateToken(String tokenId, ScimTokenRotateRequest request) {
    return new ScimTokenResult(
        "test-rotated-token",
        tokenId,
        "test",
        List.of(ScimScopes.USERS_READ),
        "2026-01-01T00:00:00Z",
        null);
  }

  @Override
  public void revokeToken(String tokenId) {
    // Test stub: no registry to mutate.
  }

  @Override
  public ScimDeactivatedUsers listDeactivatedUsers() {
    return new ScimDeactivatedUsers();
  }

  @Override
  public void clearDeactivatedUser(String userName) {
    // Test stub: no deactivation registry to mutate.
  }
}
