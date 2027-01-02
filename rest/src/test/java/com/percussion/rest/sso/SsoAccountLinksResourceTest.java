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

package com.percussion.rest.sso;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Self-service SSO account-links resource (#8981): caller-owned links only. */
@Tag("UnitTest")
public class SsoAccountLinksResourceTest {

  private ISsoAccountLinkAdaptor adaptor;
  private SsoAccountLinksResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(ISsoAccountLinkAdaptor.class);
    resource = new SsoAccountLinksResource(adaptor);
  }

  private static SsoLinkedIdentity link(String providerId, String subject) {
    SsoLinkedIdentity dto = new SsoLinkedIdentity();
    dto.setProviderId(providerId);
    dto.setProviderType(SsoProviderType.OIDC);
    dto.setSubject(subject);
    dto.setLinkedAtEpochMs(1_700_000_000_000L);
    return dto;
  }

  @Test
  public void listMyLinksDelegatesToAdaptor() {
    when(adaptor.listMyLinks()).thenReturn(List.of(link("corp", "sub-1")));

    List<SsoLinkedIdentity> out = resource.listMyLinks();

    assertEquals(1, out.size());
    assertEquals("sub-1", out.get(0).getSubject());
    verify(adaptor).listMyLinks();
  }

  @Test
  public void listMyLinksWithoutInjectionIs503() {
    SsoAccountLinksResource bare = new SsoAccountLinksResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, bare::listMyLinks);
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void unlinkExistingLinkIs204() {
    when(adaptor.unlinkMyLink("corp", "sub-1")).thenReturn(true);

    Response res = resource.unlinkMyLink("corp", "sub-1");

    assertEquals(204, res.getStatus());
  }

  @Test
  public void unlinkUnknownLinkIs404() {
    when(adaptor.unlinkMyLink("corp", "missing")).thenReturn(false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.unlinkMyLink("corp", "missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void unlinkStepUpRequiredIs428() {
    doThrow(new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(adaptor)
        .unlinkMyLink("corp", "sub-1");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.unlinkMyLink("corp", "sub-1"));
    assertEquals(428, ex.getResponse().getStatus());
    Map<?, ?> entity = (Map<?, ?>) ex.getResponse().getEntity();
    assertEquals("STEP_UP_REQUIRED", entity.get("error"));
    assertEquals("Recent MFA verification is required", entity.get("message"));
  }

  @Test
  public void unlinkWithoutSubjectIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.unlinkMyLink("corp", " "));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void signedOutCallerForbiddenIsPreserved() {
    when(adaptor.listMyLinks())
        .thenThrow(new WebApplicationException("Signed-in user required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, resource::listMyLinks);
    assertEquals(403, ex.getResponse().getStatus());
  }
}
