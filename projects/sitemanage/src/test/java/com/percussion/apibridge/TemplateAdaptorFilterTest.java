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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.rest.templates.TemplateFilter;
import com.percussion.rest.templates.TemplateSummary;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.IPSNodeDefinition;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSServiceSecurityException;
import com.percussion.services.security.data.PSCommunity;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Issue #8756: {@code TemplateAdaptor.listTemplateSummaries} applies every populated {@link
 * TemplateFilter} option (contentId, contentTypeId, siteId, communityId, workflowId) and
 * intersects multiple filters.
 */
@Tag("UnitTest")
class TemplateAdaptorFilterTest {

  private static final long T1 = 101L;
  private static final long T2 = 102L;
  private static final long T3 = 103L;
  private static final int CONTENT_TYPE_ID = 311;
  private static final int SITE_ID = 7;
  private static final int COMMUNITY_ID = 1001;
  private static final int WORKFLOW_ID = 4;

  private IPSAssemblyService asm;
  private IPSContentWs contentWs;
  private IPSSiteManager siteManager;
  private IPSAclService aclService;
  private IPSBackEndRoleMgr roleManager;
  private IPSContentMgr contentManager;
  private TemplateAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    asm = mock(IPSAssemblyService.class);
    contentWs = mock(IPSContentWs.class);
    siteManager = mock(IPSSiteManager.class);
    IPSContentDesignWs contentDesign = mock(IPSContentDesignWs.class);
    aclService = mock(IPSAclService.class);
    roleManager = mock(IPSBackEndRoleMgr.class);
    contentManager = mock(IPSContentMgr.class);
    adaptor =
        new TemplateAdaptor(
            asm, contentWs, null, null, contentDesign, siteManager, () -> true);
    adaptor.setAclService(aclService);
    adaptor.setRoleManager(roleManager);
    adaptor.setContentManager(contentManager);
    List<IPSAssemblyTemplate> all = List.of(template("t1", T1), template("t2", T2), template("t3", T3));
    when(asm.findTemplates(any(), any(), any(), any(), any(), any(), any())).thenReturn(all);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  private static IPSAssemblyTemplate template(String name, long uuid) {
    PSAssemblyTemplate t = mock(PSAssemblyTemplate.class);
    when(t.getGUID()).thenReturn(new PSGuid(PSTypeEnum.TEMPLATE, uuid));
    when(t.getName()).thenReturn(name);
    when(t.getLabel()).thenReturn(name + " label");
    when(t.getDescription()).thenReturn(name + " description");
    when(t.isVariant()).thenReturn(false);
    return t;
  }

  private static List<String> names(List<TemplateSummary> rows) {
    return rows.stream().map(TemplateSummary::getTemplateName).toList();
  }

  @Test
  void noFilterReturnsAllTemplates() {
    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, new TemplateFilter());

    assertEquals(List.of("t1", "t2", "t3"), names(out));
  }

  @Test
  void contentTypeIdFiltersTemplates() throws Exception {
    IPSAssemblyTemplate t2 = template("t2", T2);
    IPSAssemblyTemplate t3 = template("t3", T3);
    when(asm.findTemplatesByContentType(any())).thenReturn(List.of(t2, t3));
    TemplateFilter filter = new TemplateFilter();
    filter.setContentTypeId(CONTENT_TYPE_ID);

    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

    assertEquals(List.of("t2", "t3"), names(out));
  }

  @Test
  void siteIdFiltersBySiteTemplateAssociations() {
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc = new HashMap<>();
    assoc.put(
        new PSPair<>(new PSGuid(PSTypeEnum.SITE, SITE_ID), "My Site"),
        List.of(new PSGuid(PSTypeEnum.TEMPLATE, T3)));
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(assoc);
    TemplateFilter filter = new TemplateFilter();
    filter.setSiteId(SITE_ID);

    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

    assertEquals(List.of("t3"), names(out));
  }

  @Test
  void communityIdFiltersByAclVisibility() throws Exception {
    PSCommunity community = mock(PSCommunity.class);
    when(community.getName()).thenReturn("Default");
    when(roleManager.loadCommunity(any(IPSGuid.class))).thenReturn(community);
    when(aclService.findObjectsVisibleToCommunities(List.of("Default"), PSTypeEnum.TEMPLATE))
        .thenReturn(List.of(new PSGuid(PSTypeEnum.TEMPLATE, T2)));
    TemplateFilter filter = new TemplateFilter();
    filter.setCommunityId(COMMUNITY_ID);

    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

    assertEquals(List.of("t2"), names(out));
  }

  @Test
  void unknownCommunityMapsTo404() throws Exception {
    when(roleManager.loadCommunity(any(IPSGuid.class)))
        .thenThrow(new PSServiceSecurityException(0));
    TemplateFilter filter = new TemplateFilter();
    filter.setCommunityId(COMMUNITY_ID);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.listTemplateSummaries(null, filter));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void workflowIdFiltersByAllowedContentTypes() throws Exception {
    IPSNodeDefinition nodeDef = mock(IPSNodeDefinition.class);
    when(nodeDef.getGUID()).thenReturn(new PSGuid(PSTypeEnum.NODEDEF, CONTENT_TYPE_ID));
    when(contentManager.findNodeDefinitionsByWorkflow(any(IPSGuid.class)))
        .thenReturn(List.of(nodeDef));
    IPSAssemblyTemplate t1 = template("t1", T1);
    when(asm.findTemplatesByContentType(any())).thenReturn(List.of(t1));
    TemplateFilter filter = new TemplateFilter();
    filter.setWorkflowId(WORKFLOW_ID);

    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

    assertEquals(List.of("t1"), names(out));
  }

  @Test
  void contentIdStillResolvesContentTypeTemplatesAndMissingItemIs404() throws Exception {
    PSCoreItem item = mock(PSCoreItem.class);
    when(item.getContentTypeId()).thenReturn((long) CONTENT_TYPE_ID);
    when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(item));
    IPSAssemblyTemplate t2 = template("t2", T2);
    when(asm.findTemplatesByContentType(any())).thenReturn(List.of(t2));
    TemplateFilter filter = new TemplateFilter();
    filter.setContentId(500);

    IPSGuidManager guidMgr = mock(IPSGuidManager.class);
    when(guidMgr.makeGuid(org.mockito.ArgumentMatchers.anyLong(), any(PSTypeEnum.class)))
        .thenAnswer(
            inv -> new PSGuid((PSTypeEnum) inv.getArgument(1), (Long) inv.getArgument(0)));
    try (var locator = mockStatic(PSGuidManagerLocator.class)) {
      locator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidMgr);

      List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

      assertEquals(List.of("t2"), names(out));

      when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
          .thenReturn(new ArrayList<>());
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class, () -> adaptor.listTemplateSummaries(null, filter));
      assertEquals(404, ex.getResponse().getStatus());
    }
  }

  @Test
  void multipleFiltersIntersect() throws Exception {
    IPSAssemblyTemplate t2 = template("t2", T2);
    IPSAssemblyTemplate t3 = template("t3", T3);
    when(asm.findTemplatesByContentType(any())).thenReturn(List.of(t2, t3));
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc = new HashMap<>();
    assoc.put(
        new PSPair<>(new PSGuid(PSTypeEnum.SITE, SITE_ID), "My Site"),
        List.of(
            new PSGuid(PSTypeEnum.TEMPLATE, T1), new PSGuid(PSTypeEnum.TEMPLATE, T3)));
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(assoc);
    TemplateFilter filter = new TemplateFilter();
    filter.setContentTypeId(CONTENT_TYPE_ID);
    filter.setSiteId(SITE_ID);

    List<TemplateSummary> out = adaptor.listTemplateSummaries(null, filter);

    assertEquals(List.of("t3"), names(out));
  }

  @Test
  void assemblyFailureMapsTo500() throws Exception {
    when(asm.findTemplates(any(), any(), any(), any(), any(), any(), any()))
        .thenThrow(new PSAssemblyException(0));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listTemplateSummaries(null, new TemplateFilter()));

    assertEquals(500, ex.getResponse().getStatus());
    assertTrue(ex.getCause() instanceof PSAssemblyException);
  }
}
