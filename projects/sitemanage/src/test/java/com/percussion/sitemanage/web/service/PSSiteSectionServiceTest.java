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

package com.percussion.sitemanage.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.data.PSNoContent;
import com.percussion.sitemanage.data.PSCreateSiteSection;
import com.percussion.sitemanage.data.PSSectionLandingTemplate;
import com.percussion.sitemanage.data.PSSiteBlogProperties;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSectionProperties;
import com.percussion.sitemanage.service.impl.PSSiteSectionRestService;
import com.percussion.sitemanage.service.impl.PSSiteSectionService;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link
 * PSSiteSectionRestService} delegation over a mocked {@link PSSiteSectionService}. Pins the null
 * guards that answer HTTP 400 (updateBlog, changeLandingTemplate), landing-template status
 * mapping, list wrapping, and plain passthroughs. loadTree/loadRoot mapping is pinned by the
 * {@code impl} peers.
 */
@Tag("UnitTest")
class PSSiteSectionServiceTest {

  @Mock private PSSiteSectionService siteSectionService;

  private PSSiteSectionRestService rest;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    rest = new PSSiteSectionRestService(siteSectionService);
  }

  @Test
  void constructorRejectsNullService() {
    assertThrows(NullPointerException.class, () -> new PSSiteSectionRestService(null));
  }

  @Test
  void createPassesThrough() throws Exception {
    PSCreateSiteSection req = new PSCreateSiteSection();
    PSSiteSection created = new PSSiteSection();
    when(siteSectionService.create(req)).thenReturn(created);
    assertSame(created, rest.create(req));
  }

  @Test
  void getSectionPropertiesPassesThrough() throws Exception {
    PSSiteSectionProperties props = new PSSiteSectionProperties();
    when(siteSectionService.getSectionProperties("300-1-1")).thenReturn(props);
    assertSame(props, rest.getSectionProperties("300-1-1"));
  }

  @Test
  void loadPassesThrough() throws Exception {
    PSSiteSection section = new PSSiteSection();
    when(siteSectionService.load("300-1-1")).thenReturn(section);
    assertSame(section, rest.load("300-1-1"));
  }

  @Test
  void deleteSectionLinkRequiresBothGuids() {
    PSNoContent noContent = new PSNoContent();
    when(siteSectionService.deleteSectionLink("t1", "p1")).thenReturn(noContent);
    assertSame(noContent, rest.deleteSectionLink("t1", "p1"));

    assertThrows(NullPointerException.class, () -> rest.deleteSectionLink(null, "p1"));
    assertThrows(NullPointerException.class, () -> rest.deleteSectionLink("t1", null));
    verify(siteSectionService, never()).deleteSectionLink(null, "p1");
  }

  @Test
  void updateBlogRejectsNullRequestWith400() throws Exception {
    var ex = assertThrows(WebApplicationException.class, () -> rest.updateBlog(null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(siteSectionService, never()).updateBlog(org.mockito.ArgumentMatchers.any());
  }

  @Test
  void updateBlogMapsIllegalArgumentTo400() throws Exception {
    PSSiteBlogProperties req = new PSSiteBlogProperties();
    when(siteSectionService.updateBlog(req)).thenThrow(new IllegalArgumentException("bad blog"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.updateBlog(req));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void blogListsAreWrappedAndPassedThrough() throws Exception {
    PSSiteBlogProperties blog = new PSSiteBlogProperties();
    when(siteSectionService.getBlogsForSite("Demo")).thenReturn(List.of(blog));
    var forSite = rest.getBlogsForSite("Demo");
    assertEquals(1, forSite.size());
    assertSame(blog, forSite.get(0));

    when(siteSectionService.getAllBlogs()).thenReturn(List.of(blog, blog));
    assertEquals(2, rest.getAllBlogs().size());
  }

  @Test
  void loadLandingTemplateMapsStatusException() {
    PSSectionLandingTemplate expected = new PSSectionLandingTemplate();
    when(siteSectionService.loadSectionLandingTemplate("s1")).thenReturn(expected);
    assertSame(expected, rest.loadLandingTemplate("s1"));

    when(siteSectionService.loadSectionLandingTemplate("gone"))
        .thenThrow(new PSSiteSectionService.PSSectionLandingTemplateStatus(404, "no landing"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.loadLandingTemplate("gone"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void changeLandingTemplateRejectsNullAndMapsStatus() {
    var nullEx = assertThrows(WebApplicationException.class, () -> rest.changeLandingTemplate(null));
    assertEquals(400, nullEx.getResponse().getStatus());

    PSSectionLandingTemplate req = new PSSectionLandingTemplate();
    req.setSectionId("s1");
    req.setTemplateId("t1");
    PSSectionLandingTemplate expected = new PSSectionLandingTemplate();
    when(siteSectionService.changeSectionLandingTemplate("s1", "t1")).thenReturn(expected);
    assertSame(expected, rest.changeLandingTemplate(req));

    when(siteSectionService.changeSectionLandingTemplate("s1", "t1"))
        .thenThrow(new PSSiteSectionService.PSSectionLandingTemplateStatus(409, "conflict"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.changeLandingTemplate(req));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void loadChildSectionsWrapsServiceList() {
    PSSiteSection child = new PSSiteSection();
    PSSiteSection parent = new PSSiteSection();
    when(siteSectionService.loadChildSections(parent)).thenReturn(List.of(child));
    var result = rest.loadChildSections(parent);
    assertEquals(1, result.size());
    assertSame(child, result.get(0));
  }
}
