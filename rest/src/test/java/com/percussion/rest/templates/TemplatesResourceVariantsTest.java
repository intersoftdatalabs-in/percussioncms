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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriInfo;
import java.lang.reflect.Field;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * AS-10 legacy-variant read surface (#7494, parent #1690): {@code GET /templates/variants}
 * lists variant template summaries. Mockito resource unit test (HTTP mapping only); adaptor
 * behavior is covered by {@code TemplateAdaptorVariantsTest} in sitemanage.
 */
@Tag("UnitTest")
public class TemplatesResourceVariantsTest {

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
  public void listVariantTemplatesReturnsVariantRows() {
    TemplateSummary v = new TemplateSummary();
    v.setTemplateName("perc.variant.page");
    v.setTemplateLabel("Variant Page");
    v.setVariant(Boolean.TRUE);
    when(adaptor.listVariantTemplateSummaries(any())).thenReturn(List.of(v));

    TemplateSummaryList out = resource.listVariantTemplates();

    assertEquals(1, out.size());
    assertEquals("perc.variant.page", out.get(0).getTemplateName());
    assertEquals(Boolean.TRUE, out.get(0).getVariant());
    verify(adaptor).listVariantTemplateSummaries(any());
  }

  @Test
  public void listVariantTemplatesEmptyWhenNone() {
    when(adaptor.listVariantTemplateSummaries(any())).thenReturn(List.of());

    TemplateSummaryList out = resource.listVariantTemplates();

    assertTrue(out.isEmpty());
  }

  @Test
  public void listVariantTemplatesNullAdaptorMapsToEmpty() {
    when(adaptor.listVariantTemplateSummaries(any())).thenReturn(null);

    TemplateSummaryList out = resource.listVariantTemplates();

    assertTrue(out.isEmpty());
  }

  @Test
  public void listVariantTemplatesPropagatesAdaptorFailure() {
    when(adaptor.listVariantTemplateSummaries(any()))
        .thenThrow(new WebApplicationException("boom", 500));

    assertThrows(WebApplicationException.class, () -> resource.listVariantTemplates());
  }
}
