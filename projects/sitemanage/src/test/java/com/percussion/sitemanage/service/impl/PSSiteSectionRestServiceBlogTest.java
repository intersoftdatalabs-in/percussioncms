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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrorsBuilder;
import com.percussion.sitemanage.data.PSSiteBlogProperties;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/** REST wiring for blog properties update (#8396): POST /section/updateBlog. */
class PSSiteSectionRestServiceBlogTest {

  @Mock private PSSiteSectionService siteSectionService;

  private PSSiteSectionRestService rest;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    rest = new PSSiteSectionRestService(siteSectionService);
  }

  @Test
  void updateBlogDelegatesToService() throws Exception {
    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("News blog");
    req.setBlogPostTemplateId("tpl-post");
    PSSiteBlogProperties saved = new PSSiteBlogProperties();
    saved.setId("9001-1");
    saved.setTitle("News blog");
    saved.setBlogPostTemplateId("tpl-post");
    when(siteSectionService.updateBlog(any(PSSiteBlogProperties.class))).thenReturn(saved);

    PSSiteBlogProperties out = rest.updateBlog(req);

    assertEquals("9001-1", out.getId());
    assertEquals("tpl-post", out.getBlogPostTemplateId());
  }

  @Test
  void updateBlogPropagatesValidationError() throws Exception {
    when(siteSectionService.updateBlog(any(PSSiteBlogProperties.class)))
        .thenThrow(
            new com.percussion.share.service.exception.PSParametersValidationException(
                new PSValidationErrorsBuilder("updateBlog").reject("id", "invalid").build()));
    assertThrows(PSValidationException.class, () -> rest.updateBlog(new PSSiteBlogProperties()));
  }

  @Test
  void updateBlogPropagatesDataServiceError() throws Exception {
    when(siteSectionService.updateBlog(any(PSSiteBlogProperties.class)))
        .thenThrow(new PSDataServiceException("template lookup failed"));
    assertThrows(PSDataServiceException.class, () -> rest.updateBlog(new PSSiteBlogProperties()));
  }

  @Test
  void updateBlogNullBodyReturnsBadRequest() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> rest.updateBlog(null));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(String.valueOf(ex.getMessage()).contains("blog properties are required"));
    verifyNoInteractions(siteSectionService);
  }

  @Test
  void updateBlogMapsIllegalArgumentToBadRequest() throws Exception {
    when(siteSectionService.updateBlog(any(PSSiteBlogProperties.class)))
        .thenThrow(new IllegalArgumentException("req may not be null"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> rest.updateBlog(new PSSiteBlogProperties()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(String.valueOf(ex.getMessage()).contains("req may not be null"));
  }
}
