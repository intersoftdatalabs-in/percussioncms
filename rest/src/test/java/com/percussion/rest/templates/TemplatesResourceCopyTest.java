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
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriInfo;
import java.lang.reflect.Field;
import java.net.URI;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * REST contract for POST /services/templates/{idOrName}/copy (#8547, parent #1690).
 * Mockito resource unit test (HTTP mapping only); adaptor behavior lives in
 * {@code TemplateAdaptorCopyTest} in sitemanage.
 */
@Tag("UnitTest")
public class TemplatesResourceCopyTest {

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

  private static TemplateCopyRequest body(String name) {
    TemplateCopyRequest body = new TemplateCopyRequest();
    body.setName(name);
    return body;
  }

  @Test
  public void copyTemplateReturnsCreatedDetail() {
    TemplateDetail copied = new TemplateDetail();
    copied.setName("perc.page.copy");
    copied.setVariant(true);
    copied.setAssemblyUrl("../assembler/render");
    copied.setStyleSheet("page.xsl");
    when(adaptor.copyTemplate(any(), eq("perc.page"), eq("perc.page.copy"))).thenReturn(copied);

    TemplateDetail out = resource.copyTemplate("perc.page", body("perc.page.copy"));

    assertEquals("perc.page.copy", out.getName());
    assertEquals(Boolean.TRUE, out.getVariant());
    assertEquals("../assembler/render", out.getAssemblyUrl());
    assertEquals("page.xsl", out.getStyleSheet());
    verify(adaptor).copyTemplate(any(), eq("perc.page"), eq("perc.page.copy"));
  }

  @Test
  public void copyTemplateNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.copyTemplate("perc.page", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateBlankNameIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.copyTemplate("perc.page", body("   ")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateInvalidNameIs400() {
    when(adaptor.copyTemplate(any(), eq("perc.page"), eq("bad name")))
        .thenThrow(new IllegalArgumentException("name cannot contain spaces"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyTemplate("perc.page", body("bad name")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateNotFoundIs404() {
    when(adaptor.copyTemplate(any(), eq("missing"), eq("perc.page.copy"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyTemplate("missing", body("perc.page.copy")));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateDuplicateIs409() {
    when(adaptor.copyTemplate(any(), eq("perc.page"), eq("perc.page.copy")))
        .thenThrow(new WebApplicationException("Template already exists: perc.page.copy", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyTemplate("perc.page", body("perc.page.copy")));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateForbiddenIs403() {
    when(adaptor.copyTemplate(any(), eq("perc.page"), eq("perc.page.copy")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyTemplate("perc.page", body("perc.page.copy")));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void copyTemplateWrapsUnexpectedFailureAs500() {
    when(adaptor.copyTemplate(any(), eq("perc.page"), eq("perc.page.copy")))
        .thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyTemplate("perc.page", body("perc.page.copy")));
    assertEquals(500, ex.getResponse().getStatus());
  }
}
