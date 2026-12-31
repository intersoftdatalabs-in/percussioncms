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

package com.percussion.rest.scim;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Admin SCIM named token endpoints (#9366): create passes the request through to the adaptor,
 * invalid-parameter adaptor failures surface as 400, revoke maps unknown ids to 404, and missing
 * adaptors are 503.
 */
@Tag("UnitTest")
public class ScimAdminResourceTest {

  private IScimAdminAdaptor adaptor;
  private ScimAdminResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimAdminAdaptor.class);
    resource = new ScimAdminResource(adaptor);
  }

  @Test
  public void createTokenPassesRequestThrough() {
    ScimTokenCreateRequest request =
        new ScimTokenCreateRequest("Okta", List.of("users:read", "groups:read"), 30);
    ScimTokenResult expected =
        new ScimTokenResult(
            "tok",
            "tok-id",
            "Okta",
            List.of("users:read", "groups:read"),
            "2026-01-01T00:00:00Z",
            "2026-01-31T00:00:00Z");
    when(adaptor.createToken(request)).thenReturn(expected);

    ScimTokenResult actual = resource.createToken(request);

    assertEquals(expected, actual);
    verify(adaptor).createToken(request);
  }

  @Test
  public void createTokenRejectsMissingBodyWith400() {
    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.createToken(null));
    assertEquals(400, thrown.getResponse().getStatus());
  }

  @Test
  public void createTokenPropagatesAdaptor400() {
    ScimTokenCreateRequest bad = new ScimTokenCreateRequest("Okta", List.of(), null);
    when(adaptor.createToken(bad)).thenThrow(new WebApplicationException("bad", 400));

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.createToken(bad));
    assertEquals(400, thrown.getResponse().getStatus());
  }

  @Test
  public void revokeTokenReturns204AndPropagates404() {
    Response response = resource.revokeToken("tok-id");
    assertEquals(204, response.getStatus());
    verify(adaptor).revokeToken("tok-id");

    org.mockito.Mockito.doThrow(new WebApplicationException("missing", 404))
        .when(adaptor)
        .revokeToken("missing");
    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.revokeToken("missing"));
    assertEquals(404, thrown.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorIs503() {
    ScimAdminResource bare = new ScimAdminResource();

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> bare.revokeToken("tok-id"));
    assertEquals(503, thrown.getResponse().getStatus());
    assertEquals(
        503,
        assertThrows(WebApplicationException.class, bare::listDeactivatedUsers)
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(WebApplicationException.class, () -> bare.clearDeactivatedUser("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  public void listDeactivatedUsersPassesThroughAdaptorList() {
    ScimDeactivatedUserList expected =
        new ScimDeactivatedUserList(
            List.of(
                new ScimDeactivatedUserSummary("alice"),
                new ScimDeactivatedUserSummary("bob")));
    when(adaptor.listDeactivatedUsers()).thenReturn(expected);

    ScimDeactivatedUserList actual = resource.listDeactivatedUsers();

    assertEquals(2, actual.getCount());
    assertEquals(
        List.of("alice", "bob"),
        actual.getUsers().stream().map(ScimDeactivatedUserSummary::getUserName).toList());
    verify(adaptor).listDeactivatedUsers();
  }

  @Test
  public void clearDeactivatedUserReturns204AndPropagates403And404() {
    Response response = resource.clearDeactivatedUser("alice");
    assertEquals(204, response.getStatus());
    verify(adaptor).clearDeactivatedUser("alice");

    org.mockito.Mockito.doThrow(new WebApplicationException("missing", 404))
        .when(adaptor)
        .clearDeactivatedUser("ghost");
    WebApplicationException missing =
        assertThrows(WebApplicationException.class, () -> resource.clearDeactivatedUser("ghost"));
    assertEquals(404, missing.getResponse().getStatus());

    org.mockito.Mockito.doThrow(new WebApplicationException("forbidden", 403))
        .when(adaptor)
        .clearDeactivatedUser("denied");
    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.clearDeactivatedUser("denied"));
    assertEquals(403, forbidden.getResponse().getStatus());

    org.mockito.Mockito.doThrow(new WebApplicationException("forbidden", 403))
        .when(adaptor)
        .listDeactivatedUsers();
    WebApplicationException listForbidden =
        assertThrows(WebApplicationException.class, resource::listDeactivatedUsers);
    assertEquals(403, listForbidden.getResponse().getStatus());
  }
}
