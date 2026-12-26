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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * SCIM 2.0 provisioning paths ({@code scim/v2/*}, #9124) bypass the Admin-session REST filter
 * (bearer auth happens in the SCIM resources); every other REST path keeps the Admin gate.
 */
public class PSRestApiAuthFilterScimExemptionTest {

  @Test
  public void scimPathsAreExemptFromAdminSessionFilter() throws Exception {
    PSRestApiAuthFilter filter = new PSRestApiAuthFilter();
    for (String path :
        new String[] {
          "scim/v2/Users",
          "scim/v2/Groups/Editors",
          "/scim/v2/Users",
          "scim/v2/ServiceProviderConfig",
          "/scim/v2/ResourceTypes/User",
          "scim/v2/Schemas/urn:ietf:params:scim:schemas:core:2.0:User"
        }) {
      ContainerRequestContext ctx = contextFor(path);
      filter.filter(ctx); // must not abort (no Admin session in this unit context)
      Mockito.verify(ctx, Mockito.never()).abortWith(Mockito.any());
    }
  }

  @Test
  public void scimPathDetectionIsExact() {
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("scim/v2"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("scim/v2/Users"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("scim/v2/ServiceProviderConfig"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("/scim/v2/ResourceTypes"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("/scim/v2/Schemas/urn:ietf:params:scim:schemas:core:2.0:User"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("/scim/v2/Groups"));
    assertTrue(PSRestApiAuthFilter.isScimProvisioningPath("scim/v2/"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("scim/v2x/Users"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("scim/admin/config"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("sso/idp-configs"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath(null));
  }

  @Test
  public void scimPathDetectionIsCaseSensitive() {
    // Aligned with PSSecurityFilter and the case-sensitive SCIM JAX-RS resource paths (#9149).
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("SCIM/v2/Users"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("/Scim/V2/Groups"));
    assertFalse(PSRestApiAuthFilter.isScimProvisioningPath("scim/V2"));
  }

  private static ContainerRequestContext contextFor(String path) {
    UriInfo uriInfo = Mockito.mock(UriInfo.class);
    Mockito.when(uriInfo.getPath(true)).thenReturn(path);
    Mockito.when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    ContainerRequestContext ctx = Mockito.mock(ContainerRequestContext.class);
    Mockito.when(ctx.getUriInfo()).thenReturn(uriInfo);
    return ctx;
  }
}
