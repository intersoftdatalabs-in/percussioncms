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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSFolderPath;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
import com.percussion.sitemanage.service.impl.PSSiteSectionMetaDataService;
import com.percussion.sitemanage.service.impl.PSSiteTemplateService;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link
 * PSSiteTemplateService} public lookups not pinned by the {@code impl} peers — blank-site
 * rejection, {@code findTemplatesWithNoSite} inclusion rules (read-only base templates included
 * without a metadata lookup; section-assigned templates excluded; orphans included), {@code
 * findSitesByTemplate} folder-path matching, and {@code generateNewTemplateName} collision
 * counting.
 */
@Tag("UnitTest")
class PSSiteTemplateServiceTest {

  @Mock private IPSiteDao siteDao;
  @Mock private IPSSiteSectionMetaDataService sectionMetaDataService;
  @Mock private IPSTemplateService templateService;

  private PSSiteTemplateService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service =
        new PSSiteTemplateService(
            siteDao,
            sectionMetaDataService,
            templateService,
            mock(IPSAsyncJobService.class),
            mock(IPSPageService.class),
            mock(IPSAssetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageTemplateService.class),
            mock(IPSSiteManager.class),
            mock(IPSFolderHelper.class));
  }

  @Test
  void findTemplatesBySiteRejectsBlankSiteId() throws Exception {
    assertThrows(WebApplicationException.class, () -> service.findTemplatesBySite(" "));
    assertThrows(WebApplicationException.class, () -> service.findTemplatesBySite("Demo", ""));
    verify(siteDao, never()).find(anyString());
  }

  @Test
  void findTemplatesWithNoSiteIncludesReadOnlyAndOrphansExcludesAssigned() throws Exception {
    PSTemplateSummary readOnly = templateSummary("300-1-1", "Base", true);
    PSTemplateSummary assigned = templateSummary("300-1-2", "Hero", false);
    PSTemplateSummary orphan = templateSummary("300-1-3", "Loose", false);
    when(templateService.findAllUserTemplates()).thenReturn(List.of(readOnly, assigned, orphan));
    when(templateService.find("300-1-1")).thenReturn(readOnly);
    when(templateService.find("300-1-2")).thenReturn(assigned);
    when(templateService.find("300-1-3")).thenReturn(orphan);
    when(sectionMetaDataService.findSections(IPSSiteSectionMetaDataService.TEMPLATES, "300-1-2"))
        .thenReturn(
            List.of(new PSSiteSectionMetaDataService.SectionPath("//Sites/Demo/.system/Templates")));
    when(sectionMetaDataService.findSections(anyString(), eq("300-1-3"))).thenReturn(List.of());

    var result = service.findTemplatesWithNoSite();
    assertEquals(
        List.of("Base", "Loose"), result.stream().map(PSTemplateSummary::getName).toList());
    // Read-only base templates have no section metadata: no lookup for them (#9157).
    verify(sectionMetaDataService, never())
        .findSections(anyString(), eq("300-1-1"));
  }

  @Test
  void findSitesByTemplateMatchesOnlySitesOnTemplateFolderPaths() throws Exception {
    PSTemplateSummary template = templateSummary("300-1-2", "Hero", false);
    when(templateService.find("300-1-2")).thenReturn(template);
    when(sectionMetaDataService.findSections(IPSSiteSectionMetaDataService.TEMPLATES, "300-1-2"))
        .thenReturn(
            List.of(new PSSiteSectionMetaDataService.SectionPath("//Sites/Demo/.system/Templates")));

    PSSiteSummary demo = siteSummary("Demo", "//Sites/Demo/.system/Templates");
    PSSiteSummary other = siteSummary("Other", "//Sites/Other/.system/Templates");
    when(siteDao.findAllSummaries()).thenReturn(List.of(demo, other));

    var result = service.findSitesByTemplate("300-1-2");
    assertEquals(1, result.size());
    assertEquals("Demo", result.get(0).getName());
  }

  @Test
  void generateNewTemplateNameSuffixesByCollisionCount() throws Exception {
    stubSiteTemplates(List.of("Hero", "Hero Copy", "Other"));

    // Two existing names contain "Hero" -> count starts at 1 and increments twice -> Hero-3.
    assertEquals("Hero-3", service.generateNewTemplateName("Hero", "Demo"));
    // No existing name contains "Fresh" -> initial count 1 -> Fresh-1.
    assertEquals("Fresh-1", service.generateNewTemplateName("Fresh", "Demo"));
  }

  @Test
  void generateNewTemplateNameWithUnknownSiteUsesBaseCount() throws Exception {
    when(siteDao.find("Missing")).thenReturn(null);
    assertEquals("Hero-1", service.generateNewTemplateName("Hero", "Missing"));
  }

  private void stubSiteTemplates(List<String> names) throws Exception {
    // IPSiteDao.find returns PSSite (which extends PSSiteSummary).
    com.percussion.sitemanage.data.PSSite site =
        new com.percussion.sitemanage.data.PSSite();
    site.setName("Demo");
    site.setFolderPath("//Sites/Demo");
    when(siteDao.find("Demo")).thenReturn(site);
    List<IPSItemSummary> items =
        names.stream()
            .map(
                name -> {
                  IPSItemSummary item = mock(IPSItemSummary.class);
                  when(item.getId()).thenReturn("300-1-" + name.hashCode());
                  return item;
                })
            .toList();
    when(sectionMetaDataService.findItems(any(IPSFolderPath.class), eq("Templates")))
        .thenReturn(items);
    List<PSTemplateSummary> summaries =
        names.stream().map(name -> templateSummary("300-1-x", name, false)).toList();
    when(templateService.loadUserTemplateSummaries(any(), eq("Demo"))).thenReturn(summaries);
  }

  private static PSSiteSummary siteSummary(String name, String folderPath) {
    PSSiteSummary site = new PSSiteSummary();
    site.setName(name);
    site.setFolderPath(folderPath);
    return site;
  }

  private static PSTemplateSummary templateSummary(String id, String name, boolean readOnly) {
    PSTemplateSummary summary = new PSTemplateSummary();
    summary.setId(id);
    summary.setName(name);
    summary.setReadOnly(readOnly);
    return summary;
  }

  @Test
  void blankTemplateIdRejectedForSiteLookup() {
    assertThrows(WebApplicationException.class, () -> service.findSitesByTemplate(" "));
  }
}
