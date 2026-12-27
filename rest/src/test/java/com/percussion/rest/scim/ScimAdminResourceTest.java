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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Admin SCIM token endpoints (#9239): expiry/overlap parameters pass through to the adaptor,
 * invalid-parameter adaptor failures surface as 400, and revoke-previous is a distinct 204
 * endpoint from revoke-all.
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
  public void generateTokenPassesExpiryAndOverlapParametersThrough() {
    ScimTokenResult expected =
        new ScimTokenResult("tok", "2026-01-01T00:00:00Z", "2026-01-31T00:00:00Z", "2026-01-01T01:00:00Z");
    when(adaptor.generateToken(30, 60)).thenReturn(expected);

    ScimTokenResult actual = resource.generateToken(30, 60);

    assertEquals(expected, actual);
    verify(adaptor).generateToken(30, 60);
  }

  @Test
  public void generateTokenWithoutParametersDelegatesNulls() {
    when(adaptor.generateToken(null, null)).thenReturn(new ScimTokenResult("tok", null));

    resource.generateToken(null, null);

    verify(adaptor).generateToken(null, null);
  }

  @Test
  public void generateTokenPropagatesAdaptor400() {
    when(adaptor.generateToken(0, null)).thenThrow(new WebApplicationException("bad", 400));

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.generateToken(0, null));
    assertEquals(400, thrown.getResponse().getStatus());
  }

  @Test
  public void revokePreviousTokenReturns204AndDelegates() {
    Response response = resource.revokePreviousToken();

    assertEquals(204, response.getStatus());
    verify(adaptor).revokePreviousToken();
  }

  @Test
  public void missingAdaptorIs503() {
    ScimAdminResource bare = new ScimAdminResource();

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, bare::revokePreviousToken);
    assertEquals(503, thrown.getResponse().getStatus());
  }
}
