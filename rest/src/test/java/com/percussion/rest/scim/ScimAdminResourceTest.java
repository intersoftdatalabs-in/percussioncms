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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import org.mockito.Mockito;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Admin SCIM named token endpoints (#9366) and SCIM deactivated-user registry endpoints (#9660):
 * create passes the request through to the adaptor, invalid-parameter adaptor failures surface as
 * 400, revoke/clear map unknown entries to 404, non-Admin adaptor failures surface as 403, and
 * missing adaptors are 503.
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
  public void setEnabledStepUpRequiredIs428() {
    Mockito.when(adaptor.setEnabled(true))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));
    ScimAdminConfig body = new ScimAdminConfig();
    body.setEnabled(true);

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.setEnabled(body));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
  }

  @Test
  public void createTokenStepUpRequiredIs428() {
    ScimTokenCreateRequest request =
        new ScimTokenCreateRequest("Okta", List.of("users:read"), null);
    when(adaptor.createToken(request))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.createToken(request));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
  }

  @Test
  public void revokeTokenStepUpRequiredIs428() {
    Mockito.doThrow(new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(adaptor)
        .revokeToken("tok-id");

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.revokeToken("tok-id"));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
  }

  @Test
  public void clearDeactivatedUserStepUpRequiredIs428() {
    Mockito.doThrow(new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(adaptor)
        .clearDeactivatedUser("alice");

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.clearDeactivatedUser("alice"));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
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
  public void updateTokenPassesRequestThroughAndReturnsSummary() {
    ScimTokenUpdateRequest request =
        new ScimTokenUpdateRequest(
            "Okta renamed", List.of("users:read", "groups:read"), 10, null);
    ScimTokenSummary expected =
        new ScimTokenSummary(
            "tok-id",
            "Okta renamed",
            List.of("users:read", "groups:read"),
            "2026-01-01T00:00:00Z",
            "2026-01-11T00:00:00Z",
            null);
    when(adaptor.updateToken("tok-id", request)).thenReturn(expected);

    ScimTokenSummary actual = resource.updateToken("tok-id", request);

    assertEquals(expected, actual);
    verify(adaptor).updateToken("tok-id", request);
  }

  @Test
  public void updateTokenRejectsMissingBodyWith400() {
    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> resource.updateToken("tok-id", null));
    assertEquals(400, thrown.getResponse().getStatus());
  }

  @Test
  public void updateTokenStepUpRequiredIs428() {
    ScimTokenUpdateRequest request =
        new ScimTokenUpdateRequest("Okta", List.of("users:read"), null, null);
    when(adaptor.updateToken("tok-id", request))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> resource.updateToken("tok-id", request));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
  }

  @Test
  public void updateTokenPropagatesAdaptorErrors() {
    ScimTokenUpdateRequest request =
        new ScimTokenUpdateRequest("Okta", List.of("users:read"), null, null);
    when(adaptor.updateToken("missing", request))
        .thenThrow(new WebApplicationException("Token not found", 404));
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.updateToken("missing", request))
            .getResponse()
            .getStatus());

    when(adaptor.updateToken("denied", request))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.updateToken("denied", request))
            .getResponse()
            .getStatus());

    when(adaptor.updateToken("bad", request))
        .thenThrow(new WebApplicationException("bad", 400));
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.updateToken("bad", request))
            .getResponse()
            .getStatus());
  }

  @Test
  public void rotateTokenPassesRequestThroughAndReturnsResult() {
    ScimTokenRotateRequest request = new ScimTokenRotateRequest(15, null);
    ScimTokenResult expected =
        new ScimTokenResult(
            "rotated",
            "tok-id",
            "Okta",
            List.of("users:read"),
            "2026-01-02T00:00:00Z",
            null);
    when(adaptor.rotateToken("tok-id", request)).thenReturn(expected);

    ScimTokenResult actual = resource.rotateToken("tok-id", request);

    assertEquals(expected, actual);
    verify(adaptor).rotateToken("tok-id", request);
  }

  @Test
  public void rotateTokenAllowsMissingBodyAndUsesDefaultRequest() {
    ScimTokenResult expected =
        new ScimTokenResult(
            "rotated", "tok-id", "Okta", List.of("users:read"), "2026-01-02T00:00:00Z", null);
    when(adaptor.rotateToken(eq("tok-id"), any(ScimTokenRotateRequest.class)))
        .thenReturn(expected);

    ScimTokenResult actual = resource.rotateToken("tok-id", null);

    assertEquals(expected, actual);
    org.mockito.ArgumentCaptor<ScimTokenRotateRequest> captor =
        org.mockito.ArgumentCaptor.forClass(ScimTokenRotateRequest.class);
    verify(adaptor).rotateToken(eq("tok-id"), captor.capture());
    assertNotNull(captor.getValue());
  }

  @Test
  public void rotateTokenStepUpRequiredIs428() {
    ScimTokenRotateRequest request = new ScimTokenRotateRequest(0, null);
    when(adaptor.rotateToken("tok-id", request))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> resource.rotateToken("tok-id", request));
    assertEquals(428, thrown.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) thrown.getResponse().getEntity()).get("error"));
  }

  @Test
  public void rotateTokenPropagatesAdaptorErrors() {
    ScimTokenRotateRequest request = new ScimTokenRotateRequest();
    when(adaptor.rotateToken("missing", request))
        .thenThrow(new WebApplicationException("Token not found", 404));
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.rotateToken("missing", request))
            .getResponse()
            .getStatus());

    when(adaptor.rotateToken("denied", request))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.rotateToken("denied", request))
            .getResponse()
            .getStatus());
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
        assertThrows(WebApplicationException.class, () -> bare.clearDeactivatedUser("jdoe"))
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () ->
                    bare.updateToken(
                        "tok-id",
                        new ScimTokenUpdateRequest(
                            "Okta", List.of("users:read"), null, null)))
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> bare.rotateToken("tok-id", new ScimTokenRotateRequest()))
            .getResponse()
            .getStatus());
  }

  @Test
  public void listDeactivatedUsersPassesThroughAdaptorResult() {
    ScimDeactivatedUsers expected =
        new ScimDeactivatedUsers(
            List.of(new ScimDeactivatedUser("alice"), new ScimDeactivatedUser("bob")));
    when(adaptor.listDeactivatedUsers()).thenReturn(expected);

    ScimDeactivatedUsers actual = resource.listDeactivatedUsers();

    assertEquals(2, actual.getCount());
    assertEquals("alice", actual.getUsers().get(0).getUserName());
    assertEquals("bob", actual.getUsers().get(1).getUserName());
    verify(adaptor).listDeactivatedUsers();
  }

  @Test
  public void listDeactivatedUsersPropagates403ForNonAdmin() {
    when(adaptor.listDeactivatedUsers()).thenThrow(new WebApplicationException("Admin", 403));

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, resource::listDeactivatedUsers);
    assertEquals(403, thrown.getResponse().getStatus());
  }

  @Test
  public void clearDeactivatedUserReturns204AndPropagatesErrors() {
    Response response = resource.clearDeactivatedUser("alice");
    assertEquals(204, response.getStatus());
    verify(adaptor).clearDeactivatedUser("alice");

    org.mockito.Mockito.doThrow(new WebApplicationException("missing", 404))
        .when(adaptor)
        .clearDeactivatedUser("missing");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.clearDeactivatedUser("missing"))
            .getResponse()
            .getStatus());

    org.mockito.Mockito.doThrow(new WebApplicationException("Admin", 403))
        .when(adaptor)
        .clearDeactivatedUser("denied");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.clearDeactivatedUser("denied"))
            .getResponse()
            .getStatus());

    org.mockito.Mockito.doThrow(new WebApplicationException("needs a name", 400))
        .when(adaptor)
        .clearDeactivatedUser(" ");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.clearDeactivatedUser(" "))
            .getResponse()
            .getStatus());
  }
}
