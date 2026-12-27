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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.utils.jspel.PSRoleUtilities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.MultivaluedHashMap;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

/**
 * Configuration catalog read exemption (#9214, #9067 contract): a Designer session must reach
 * {@code GET /configcatalog} (the sitemanage adaptor enforces Admin-or-Designer reads,
 * DEVELOPER-only visibility for Designer-only callers, and Admin-only audit/history), while
 * every write and every other REST path stays behind the Admin gate. Before this exemption the
 * filter aborted Designer session reads with the HTML 404 default-error page.
 */
public class PSRestApiAuthFilterConfigCatalogReadTest {

  @Test
  public void configCatalogReadPredicateAdmitsOnlyGetHeadOnCatalogSubtree() {
    assertTrue(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog", "GET"));
    assertTrue(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog", "HEAD"));
    assertTrue(PSRestApiAuthFilter.isConfigCatalogReadRequest("/configcatalog", "GET"));
    assertTrue(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/export", "GET"));
    assertTrue(
        PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/auth.mfa.mode", "GET"));
    assertTrue(
        PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/bindPort/history", "GET"));
    assertTrue(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/audit", "get"));
  }

  @Test
  public void configCatalogReadPredicateRejectsWritesAndNearMisses() {
    // Writes stay Admin-only at the filter (the adaptor double-checks Admin -> 403).
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/bindPort", "PUT"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/import", "POST"));
    assertFalse(
        PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog/bindPort/rollback", "POST"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog", "DELETE"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog", "PATCH"));
    // Near-miss paths and other resources never qualify.
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalogx", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalogx/bindPort", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("users", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("user/current", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("api-docs", "GET"));
    // Case-sensitive path (mirrors the JAX-RS @Path and the SCIM exemption, #9149).
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("ConfigCatalog", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("/CONFIGCATALOG/bindPort", "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configCatalog/bindPort", "GET"));
    // Fail-closed on nulls.
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest(null, "GET"));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest("configcatalog", null));
    assertFalse(PSRestApiAuthFilter.isConfigCatalogReadRequest(null, null));
  }

  // The abort branch itself builds a JAX-RS Response, which needs a RuntimeDelegate provider
  // that is not on this module's test classpath (the pre-existing SCIM test never reaches it
  // either). The gate decision the abort consults is exactly isAuthorized(...), so the deny
  // matrix is verified against that helper; the filter-level tests below verify pass-through.
  // The unchanged abort rendering is live-proven by the QA-cell spec (non-Admin catalog POST
  // import denial) in admin-config-catalog.spec.js.
  @Test
  public void designerSessionReadsCatalogButCannotWrite() {
    assertTrue(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog", "GET"));
    assertTrue(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/auth.mfa.mode", "GET"));
    assertTrue(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/export", "GET"));
    // Audit/history reads also pass the filter; the adaptor answers 403 for non-Admins there.
    assertTrue(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/audit", "GET"));
    assertFalse(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/bindPort", "PUT"));
    assertFalse(PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/import", "POST"));
    assertFalse(
        PSRestApiAuthFilter.isAuthorized("Designer", "configcatalog/bindPort/rollback", "POST"));
    assertFalse(PSRestApiAuthFilter.isAuthorized("Designer", "users", "GET"));
  }

  @Test
  public void adminSessionUnaffected() {
    assertTrue(PSRestApiAuthFilter.isAuthorized("Admin", "configcatalog", "GET"));
    assertTrue(PSRestApiAuthFilter.isAuthorized("Admin", "configcatalog/bindPort", "PUT"));
    assertTrue(PSRestApiAuthFilter.isAuthorized("Admin", "users", "GET"));
    // Admin+Designer combined role string (comma-joined, as PSRoleUtilities returns it).
    assertTrue(PSRestApiAuthFilter.isAuthorized("Admin, Designer", "configcatalog/bindPort", "PUT"));
    assertTrue(PSRestApiAuthFilter.isAuthorized("Designer, Admin", "configcatalog", "GET"));
  }

  @Test
  public void nonDesignerRolesStayBlockedFromCatalogReads() {
    assertFalse(PSRestApiAuthFilter.isAuthorized("Editor", "configcatalog", "GET"));
    assertFalse(PSRestApiAuthFilter.isAuthorized("Contributor", "configcatalog", "GET"));
    assertFalse(PSRestApiAuthFilter.isAuthorized("", "configcatalog", "GET"));
    assertFalse(PSRestApiAuthFilter.isAuthorized(null, "configcatalog", "GET"));
  }

  @Test
  public void designerCatalogReadPassesFilterEndToEnd() throws Exception {
    assertNotAborted("Designer", "configcatalog", "GET");
    assertNotAborted("Designer", "configcatalog/auth.mfa.mode", "GET");
    assertNotAborted("Admin", "configcatalog/bindPort", "PUT");
    assertNotAborted("Admin", "users", "GET");
  }

  private static void assertNotAborted(String roles, String path, String method) throws Exception {
    ContainerRequestContext ctx = runFilter(roles, path, method);
    Mockito.verify(ctx, Mockito.never()).abortWith(Mockito.any());
  }

  private static ContainerRequestContext runFilter(String roles, String path, String method)
      throws Exception {
    ContainerRequestContext ctx = contextFor(path, method);
    try (MockedStatic<PSRoleUtilities> rolesStatic = Mockito.mockStatic(PSRoleUtilities.class)) {
      rolesStatic.when(PSRoleUtilities::getUserRoles).thenReturn(roles);
      new PSRestApiAuthFilter().filter(ctx);
    }
    return ctx;
  }

  private static ContainerRequestContext contextFor(String path, String method) {
    UriInfo uriInfo = Mockito.mock(UriInfo.class);
    Mockito.when(uriInfo.getPath(true)).thenReturn(path);
    Mockito.when(uriInfo.getQueryParameters()).thenReturn(new MultivaluedHashMap<>());
    Mockito.when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    ContainerRequestContext ctx = Mockito.mock(ContainerRequestContext.class);
    Mockito.when(ctx.getUriInfo()).thenReturn(uriInfo);
    Mockito.when(ctx.getMethod()).thenReturn(method);
    return ctx;
  }
}
