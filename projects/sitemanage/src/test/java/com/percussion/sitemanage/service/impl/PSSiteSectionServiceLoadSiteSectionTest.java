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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.percussion.comments.service.IPSCommentsService;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTargetEnum;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTypeEnum;
import com.percussion.sitemanage.service.IPSSiteSectionService.PSSiteSectionException;
import com.percussion.sitemanage.service.IPSSiteTemplateService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.publishing.IPSPublishingWs;
import java.lang.reflect.Method;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Behavior coverage for the decomposed {@code loadSiteSection} helpers: navon guid resolution
 * (including the {@code _parent} section-link suffix), child-id de-duplication, enum parsing
 * fallbacks, folder path resolution and section-link display paths.
 */
class PSSiteSectionServiceLoadSiteSectionTest {

  @Mock private IPSPageDao pageDao;
  @Mock private IPSManagedNavService navService;
  @Mock private IPSContentWs contentSrv;
  @Mock private IPSContentDesignWs contentDsSrv;
  @Mock private IPSSiteManager siteMgr;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSRenderAssemblyBridge asmBridge;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSPublishingWs publishingWs;
  @Mock private IPSTemplateService templateSrv;
  @Mock private IPSiteDao siteDao;
  @Mock private IPSSiteTemplateService siteTemplateSrv;
  @Mock private IPSCommentsService commentsService;
  @Mock private IPSPageDaoHelper pageDaoHelper;
  @Mock private IPSItemWorkflowService itemWorkflowService;
  @Mock private IPSContentMgr contentMgr;

  private PSSiteSectionService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service =
        new PSSiteSectionService(
            pageDao,
            navService,
            contentSrv,
            contentDsSrv,
            siteMgr,
            idMapper,
            asmBridge,
            folderHelper,
            workflowHelper,
            publishingWs,
            templateSrv,
            siteDao,
            siteTemplateSrv,
            commentsService,
            pageDaoHelper,
            itemWorkflowService,
            contentMgr);
  }

  @Test
  void loadSiteSection_stripsSuffixDedupesChildrenAndDefaultsInvalidEnums() throws Exception {
    IPSGuid requested = new PSLegacyGuid(9010, 1);
    IPSGuid resolved = new PSLegacyGuid(9010, -1);
    Map<String, String> navProps = defaultNavProps();
    navProps.put("displaytitle", "About");
    navProps.put("no_type", "not-a-type");
    navProps.put("no_target", "not-a-target");
    navProps.put("no_externalurl", "https://example.test/about");
    navProps.put("requiresLogin", "true");
    navProps.put("allowAccessTo", "all");
    navProps.put("cssClassNames", "nav-cls");

    when(idMapper.getString(requested)).thenReturn("9010_9000-1");
    when(idMapper.getString(resolved)).thenReturn("9010-1");
    when(idMapper.getGuid("9010")).thenReturn(resolved);
    when(contentDsSrv.getItemGuid(resolved)).thenReturn(resolved);
    when(navService.findChildNavonIds(resolved)).thenReturn(Collections.emptyList());
    when(idMapper.getStrings(any())).thenReturn(List.of("9100", "9100", "9200"));
    when(navService.getNavonProperties(any(), any())).thenReturn(navProps);

    PSSiteSection section =
        invokeLoadSiteSection(
            requested, new PSLegacyGuid(9000, -1), "//Sites/Demo/About", false, false, null);

    assertEquals("9010-1", section.getId());
    assertEquals("About", section.getTitle());
    assertEquals("//Sites/Demo/About", section.getFolderPath());
    assertEquals(List.of("9100", "9200"), section.getChildIds());
    assertEquals(PSSectionTypeEnum.section, section.getSectionType());
    assertEquals(PSSectionTargetEnum._self, section.getTarget());
    assertEquals("https://example.test/about", section.getExternalLinkUrl());
    assertEquals(true, section.isRequiresLogin());
    assertEquals("all", section.getAllowAccessTo().orElse(null));
    assertEquals("nav-cls", section.getCssClassNames().orElse(null));
  }

  @Test
  void loadSiteSection_throwsWhenNavonGuidCannotBeResolved() throws Exception {
    IPSGuid requested = new PSLegacyGuid(9010, 1);
    when(idMapper.getString(requested)).thenReturn("9010-1");
    when(contentDsSrv.getItemGuid(requested)).thenReturn(null);

    PSSiteSectionException ex =
        assertThrows(
            PSSiteSectionException.class,
            () ->
                invokeLoadSiteSection(
                    requested, null, "//Sites/Demo/About", false, false, null));
    assertEquals("Cannot get guid for nav-id = 9010-1", ex.getMessage());
  }

  @Test
  void loadSiteSection_throwsWhenFolderPathCannotBeResolved() throws Exception {
    IPSGuid requested = new PSLegacyGuid(9010, 1);
    when(idMapper.getString(requested)).thenReturn("9010-1");
    when(contentDsSrv.getItemGuid(requested)).thenReturn(requested);
    when(navService.findChildNavonIds(requested)).thenReturn(Collections.emptyList());
    when(idMapper.getStrings(any())).thenReturn(Collections.emptyList());
    when(navService.getNavonProperties(any(), any())).thenReturn(defaultNavProps());
    when(contentSrv.findFolderPaths(requested)).thenReturn(new String[0]);

    PSSiteSectionException ex =
        assertThrows(
            PSSiteSectionException.class,
            () -> invokeLoadSiteSection(requested, null, null, true, false, null));
    assertEquals("Cannot find folder for nav-id = " + requested, ex.getMessage());
  }

  @Test
  void loadSiteSection_sectionLinkWithParentDisplayPathUsesParentPrefix() throws Exception {
    IPSGuid requested = new PSLegacyGuid(9010, -1);
    IPSGuid parent = new PSLegacyGuid(9000, -1);
    Map<String, String> navProps = defaultNavProps();
    navProps.put("displaytitle", "Linked blog");
    navProps.put("no_type", "blog");
    navProps.put("no_target", "_blank");

    when(idMapper.getString(requested)).thenReturn("9010-1");
    when(idMapper.getString(parent)).thenReturn("9000-1");
    when(contentDsSrv.getItemGuid(requested)).thenReturn(requested);
    when(navService.findChildNavonIds(requested)).thenReturn(Collections.emptyList());
    when(idMapper.getStrings(any())).thenReturn(Collections.emptyList());
    when(navService.getNavonProperties(any(), any())).thenReturn(navProps);
    when(navService.isSectionLink(requested, parent)).thenReturn(true);

    PSSiteSection section =
        invokeLoadSiteSection(requested, parent, "//Sites/Demo/Blog", false, true, "//Sites/Demo");

    assertEquals(PSSectionTypeEnum.sectionlink, section.getSectionType());
    assertEquals(PSSectionTargetEnum._blank, section.getTarget());
    assertEquals("9010-1_9000-1", section.getId());
    assertEquals("//Sites/Demo/Linked blog", section.getDisplayTitlePath().orElse(null));
  }

  private PSSiteSection invokeLoadSiteSection(
      IPSGuid id,
      IPSGuid parentGuid,
      String folderPath,
      boolean resolvePath,
      boolean resolveDisplayPath,
      String parentDisplayPath)
      throws Exception {
    Method method =
        PSSiteSectionService.class.getDeclaredMethod(
            "loadSiteSection",
            IPSGuid.class,
            IPSGuid.class,
            String.class,
            boolean.class,
            boolean.class,
            String.class);
    method.setAccessible(true);
    try {
      return (PSSiteSection)
          method.invoke(
              service, id, parentGuid, folderPath, resolvePath, resolveDisplayPath, parentDisplayPath);
    } catch (java.lang.reflect.InvocationTargetException e) {
      if (e.getCause() instanceof Exception) {
        throw (Exception) e.getCause();
      }
      throw e;
    }
  }

  private static Map<String, String> defaultNavProps() {
    Map<String, String> navProps = new HashMap<>();
    navProps.put("displaytitle", "Section");
    navProps.put("no_type", "section");
    navProps.put("no_target", "_self");
    navProps.put("no_externalurl", "");
    navProps.put("requiresLogin", "false");
    navProps.put("allowAccessTo", "");
    navProps.put("cssClassNames", "");
    return navProps;
  }
}
