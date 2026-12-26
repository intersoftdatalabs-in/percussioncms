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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.util.ArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

/**
 * SCIM 2.0 provisioning paths ({@code /services/scim/v2/*}, #9124) pass the security filter as
 * ANONYMOUS so the SCIM resources can own bearer authentication; all other REST paths keep the
 * configured session authentication.
 */
public class PSSecurityFilterScimAuthTypeTest {

  private final PSSecurityFilter filter = new PSSecurityFilter();

  @BeforeEach
  void initConfiguredEntries() throws Exception {
    // A fresh filter has no loaded security configuration; an empty entry list makes
    // calculateAuthType fall through to the FORM default for non-SCIM paths.
    Field entries = PSSecurityFilter.class.getDeclaredField("m_configuredEntries");
    entries.setAccessible(true);
    entries.set(filter, new ArrayList<>());
  }

  private PSSecurityFilter.AuthType authTypeFor(String servletPath, String method) throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setServletPath(servletPath);
    request.setMethod(method);
    return filter.calculateAuthType(request);
  }

  @Test
  public void scimProvisioningPathsAreAnonymous() throws Exception {
    assertEquals(PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2/Users", "GET"));
    assertEquals(PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2/Users", "POST"));
    assertEquals(
        PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2/Groups/Editors", "DELETE"));
    assertEquals(PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2", "GET"));
    assertEquals(
        PSSecurityFilter.AuthType.ANONYMOUS,
        authTypeFor("/services/scim/v2/ServiceProviderConfig", "GET"));
    assertEquals(
        PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2/ResourceTypes", "GET"));
    assertEquals(
        PSSecurityFilter.AuthType.ANONYMOUS, authTypeFor("/services/scim/v2/Schemas", "GET"));
  }

  @Test
  public void nonScimServicePathsKeepConfiguredAuth() throws Exception {
    assertEquals(PSSecurityFilter.AuthType.FORM, authTypeFor("/services/sso/idp-configs", "GET"));
    assertEquals(PSSecurityFilter.AuthType.FORM, authTypeFor("/services/scim/admin/config", "GET"));
    assertEquals(PSSecurityFilter.AuthType.FORM, authTypeFor("/services/scim/v2x/Users", "GET"));
  }

  @Test
  public void scimPathDetectionIsExact() {
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2/Users"));
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2/ServiceProviderConfig"));
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2/ResourceTypes/User"));
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2/Schemas"));
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2"));
    assertTrue(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2/"));
    assertFalse(PSSecurityFilter.isScimProvisioningRequest("/services/scim/v2x/Users"));
    assertFalse(PSSecurityFilter.isScimProvisioningRequest("/services/scim/admin/config"));
    assertFalse(PSSecurityFilter.isScimProvisioningRequest(null));
  }

  @Test
  public void scimPathDetectionIsCaseSensitive() throws Exception {
    // Aligned with PSRestApiAuthFilter and the case-sensitive SCIM JAX-RS resource paths (#9149).
    assertFalse(PSSecurityFilter.isScimProvisioningRequest("/services/SCIM/v2/Users"));
    assertFalse(PSSecurityFilter.isScimProvisioningRequest("/services/Scim/V2"));
    assertEquals(PSSecurityFilter.AuthType.FORM, authTypeFor("/services/SCIM/v2/Users", "GET"));
  }
}
