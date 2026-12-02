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
package com.percussion.rest.templates;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.lang.reflect.Field;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Mockito coverage for the template version history/read/compare/restore endpoints (#7569, parent
 * #7546): happy paths, 404 mappings, and failure propagation.
 */
@Tag("UnitTest")
public class TemplatesResourceVersionsTest {

  private ITemplatesAdaptor adaptor;
  private TemplatesResource resource;

  @BeforeEach
  public void setUp() throws Exception {
    adaptor = mock(ITemplatesAdaptor.class);
    resource = new TemplatesResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    Field f = TemplatesResource.class.getDeclaredField("uriInfo");
    f.setAccessible(true);
    f.set(resource, uriInfo);
  }

  @Test
  public void listTemplateVersionsReturnsPage() {
    TemplateVersionList page = new TemplateVersionList(List.of(version(2)), 2L, 0, 50);
    when(adaptor.listTemplateVersions(any(), eq("perc.page"), eq(0), eq(50))).thenReturn(page);

    TemplateVersionList out = resource.listTemplateVersions("perc.page", 0, 50);

    assertEquals(1, out.getVersions().size());
    assertEquals(2L, out.getTotal());
    assertEquals(0, out.getOffset());
    assertEquals(2, out.getVersions().get(0).getRevision());
  }

  @Test
  public void listTemplateVersionsMissingTemplateIs404() {
    when(adaptor.listTemplateVersions(any(), eq("missing"), eq(0), eq(50))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.listTemplateVersions("missing", 0, 50));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void listTemplateVersionsForbiddenPropagates() {
    when(adaptor.listTemplateVersions(any(), eq("perc.page"), eq(0), eq(50)))
        .thenThrow(new WebApplicationException("forbidden", 403));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listTemplateVersions("perc.page", 0, 50));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getTemplateVersionReturnsDetail() {
    TemplateVersionDetail detail = detail(3);
    when(adaptor.getTemplateVersion(any(), eq("perc.page"), eq(3))).thenReturn(detail);

    TemplateVersionDetail out = resource.getTemplateVersion("perc.page", 3);

    assertEquals(3, out.getRevision());
    assertEquals("<xml/>", out.getDesignXml());
  }

  @Test
  public void getTemplateVersionMissingIs404() {
    when(adaptor.getTemplateVersion(any(), eq("perc.page"), eq(9))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getTemplateVersion("perc.page", 9));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void compareTemplateVersionsReturnsNotes() {
    TemplateVersionCompare compared = new TemplateVersionCompare();
    compared.setTemplateId(42L);
    compared.setFromRevision(1);
    compared.setToRevision(2);
    compared.setNotes(List.of("label: 'A' -> 'B'"));
    when(adaptor.compareTemplateVersions(any(), eq("perc.page"), eq(1), eq(2)))
        .thenReturn(compared);

    TemplateVersionCompare out = resource.compareTemplateVersions("perc.page", 1, 2);

    assertEquals(List.of("label: 'A' -> 'B'"), out.getNotes());
  }

  @Test
  public void compareTemplateVersionsMissingTemplateIs404() {
    when(adaptor.compareTemplateVersions(any(), eq("missing"), eq(1), eq(2))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.compareTemplateVersions("missing", 1, 2));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void restoreTemplateVersionReturnsUpdatedDetail() {
    TemplateDetail detail = new TemplateDetail();
    detail.setName("perc.page");
    when(adaptor.restoreTemplateVersion(any(), eq("perc.page"), eq(1))).thenReturn(detail);

    TemplateDetail out = resource.restoreTemplateVersion("perc.page", 1);

    assertEquals("perc.page", out.getName());
  }

  @Test
  public void restoreTemplateVersionMissingIs404() {
    when(adaptor.restoreTemplateVersion(any(), eq("perc.page"), eq(9))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.restoreTemplateVersion("perc.page", 9));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void restoreTemplateVersionConflictPropagates() {
    when(adaptor.restoreTemplateVersion(any(), eq("perc.page"), eq(1)))
        .thenThrow(new WebApplicationException("locked", Response.Status.CONFLICT));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.restoreTemplateVersion("perc.page", 1));
    assertEquals(409, ex.getResponse().getStatus());
  }

  private static TemplateVersion version(int revision) {
    TemplateVersion v = new TemplateVersion();
    v.setTemplateId(42L);
    v.setTemplateName("perc.page");
    v.setRevision(revision);
    v.setActor("Admin");
    return v;
  }

  private static TemplateVersionDetail detail(int revision) {
    TemplateVersionDetail d = new TemplateVersionDetail();
    d.setTemplateId(42L);
    d.setTemplateName("perc.page");
    d.setRevision(revision);
    d.setActor("Admin");
    d.setDesignXml("<xml/>");
    return d;
  }
}
