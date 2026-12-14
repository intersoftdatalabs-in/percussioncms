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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.pathmanagement.data.PSFolderPermission.Access;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.IPSPathService.PSPathNotFoundServiceException;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.folders.Folder;
import com.percussion.rest.folders.SectionInfo;
import com.percussion.rest.folders.SectionLinkRef;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.data.PSCreateSiteSection;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Pins the behavior of the {@code FolderAdaptor} paths slimmed by the #8160
 * complexity refactor ({@code getFolder} target resolution and
 * {@code createSubSection} dispatch): extraction moved every branch verbatim
 * into private helpers, so these tests drive the same public entry points
 * ({@code updateFolder} new-folder flow, public {@code getFolder}) and assert
 * the preserved outcomes — default subsection type, template inheritance,
 * section-link missing-target error, and folder resolution/error mapping.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class FolderAdaptorRefactorTest {

  @Mock private IPSPathService pathService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSSiteSectionService sectionService;
  @Mock private IPSManagedNavService navSrv;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSPageService pageService;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSPageDaoHelper pageDaoHelper;
  @Mock private IPSPageDao pageDao;
  @Mock private IPSContentWs contentService;
  @Mock private IPSRenderAssemblyBridge asmBridge;
  @Mock private IPSUserService userService;
  @Mock private IPSRedirectService redirectService;
  @Mock private IPSSiteDataService siteDataService;
  @Mock private IPSRecentService recentService;

  @Mock private PSComponentSummary navSummary;
  @Mock private IPSGuid templateGuid;
  @Mock private PSSiteSection createdSection;
  @Mock private PSFolderProperties folderProperties;
  @Mock private PSFolderPermission folderPermission;
  @Mock private IPSItemSummary itemSummary;

  private FolderAdaptor adaptor;
  private final URI base = URI.create("http://localhost/rest");

  @BeforeEach
  void setUp() throws Exception {
    adaptor =
        new FolderAdaptor(
            pathService,
            folderHelper,
            sectionService,
            navSrv,
            idMapper,
            pageService,
            templateService,
            pageDaoHelper,
            pageDao,
            contentService,
            asmBridge,
            userService,
            redirectService,
            siteDataService,
            recentService);
    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);
  }

  @Test
  void createSubSectionLinkMissingTargetThrowsBackendException() throws Exception {
    Folder folder = newSectionFolder("newparent");
    SectionLinkRef link = new SectionLinkRef();
    link.setName("link1");
    link.setType("sectionlink");
    link.setHref("http://cms/Rhythmyx/by-path/Sites/mysite/target");
    folder.setSubsections(List.of(link));

    stubNewSectionChain("newparent", "Sites/mysite/newparent");

    // No nav target behind the section-link href: findNavSummary returns null.
    when(navSrv.findNavSummary("//Sites/Sites/mysite/target")).thenReturn(null);

    BackendException thrown =
        assertThrows(BackendException.class, () -> adaptor.updateFolder(base, folder));
    assertTrue(thrown.getMessage().contains("does not yet exist"));
  }

  @Test
  void createSubSectionDefaultsTypeAndInheritsTemplate() throws Exception {
    Folder folder = newSectionFolder("newparent");
    SectionLinkRef child = new SectionLinkRef();
    child.setName("child");
    child.setType(null);
    folder.setSubsections(List.of(child));

    stubNewSectionChain("newparent", "Sites/mysite/newparent");

    Folder result = adaptor.updateFolder(base, folder);

    ArgumentCaptor<PSCreateSiteSection> captor =
        ArgumentCaptor.forClass(PSCreateSiteSection.class);
    verify(sectionService, times(2)).create(captor.capture());
    assertEquals("newparent", captor.getAllValues().get(0).getPageUrlIdentifier());
    assertEquals("child", captor.getAllValues().get(1).getPageUrlIdentifier());
    assertEquals("tg1", captor.getAllValues().get(1).getTemplateId());
    assertEquals("n1", result.getId());
    assertEquals("[default]", result.getWorkflow());
  }

  @Test
  void getFolderSitePathReturnsFolderWithDefaultWorkflow() throws Exception {
    PSPathItem pathItem = new PSPathItem();
    pathItem.setLeaf(true);
    pathItem.setFolderPath("/Assets");
    when(pathService.find("/Assets")).thenReturn(pathItem);
    when(folderHelper.findFolder("/Assets")).thenReturn(itemSummary);
    when(itemSummary.getId()).thenReturn("s1");
    stubFolderProperties();

    Folder result = adaptor.getFolder(base, "Assets", "", "");

    assertEquals("Assets", result.getSiteName());
    assertEquals("s1", result.getId());
    assertEquals("[default]", result.getWorkflow());
  }

  @Test
  void getFolderMissingPathThrowsFolderNotFound() throws Exception {
    when(pathService.find("/Assets"))
        .thenThrow(new PSPathNotFoundServiceException("missing"));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.getFolder(base, "Assets", "", ""));
  }

  private Folder newSectionFolder(String name) {
    Folder folder = new Folder();
    folder.setSiteName("mysite");
    folder.setPath("");
    folder.setName(name);
    SectionInfo sectionInfo = new SectionInfo();
    sectionInfo.setType("section");
    sectionInfo.setTemplateName("tpl1");
    folder.setSectionInfo(sectionInfo);
    return folder;
  }

  private void stubNewSectionChain(String folderName, String folderUrl) throws Exception {
    PSPathItem created = new PSPathItem();
    created.setId("n1");
    created.setName(folderName);
    // updateFolder new-folder flow: the first site-path lookup must miss, later
    // createNewSection lookups hit. One consecutive stub: re-stubbing the same
    // args with when() would trip the earlier thenThrow during stubbing.
    when(pathService.find("/Sites/mysite/" + folderName))
        .thenThrow(new PSPathNotFoundServiceException("new"));
    // createNewSection re-reads via substring(getFolderPath(), 1): no leading slash.
    when(pathService.find("Sites/mysite/" + folderName)).thenReturn(created);
    // createNewSection parent lookup + landing section creation.
    when(navSrv.findNavSummary(anyString())).thenReturn(navSummary);
    when(templateService.findUserTemplateIdByName("tpl1", "mysite")).thenReturn(templateGuid);
    when(idMapper.getString(templateGuid)).thenReturn("tg1");
    when(sectionService.create(any(PSCreateSiteSection.class))).thenReturn(createdSection);
    when(createdSection.getFolderPath()).thenReturn("/" + folderUrl);
    stubFolderProperties();
    // updateFolder tail: re-read by id through the guid branch. Lenient: the
    // section-link test never reaches the tail re-read.
    PSLocator locator = org.mockito.Mockito.mock(PSLocator.class);
    lenient().when(idMapper.getLocator("n1")).thenReturn(locator);
    lenient().when(idMapper.getString(locator)).thenReturn("n1");
    PSPathItem tailItem = new PSPathItem();
    tailItem.setId("n1");
    tailItem.setLeaf(true);
    tailItem.setFolderPath("Sites/mysite/" + folderName);
    lenient().when(folderHelper.findItemById("n1")).thenReturn(tailItem);
    lenient()
        .when(folderHelper.findFolder("Sites/mysite/" + folderName))
        .thenReturn(itemSummary);
    lenient().when(itemSummary.getId()).thenReturn("n1");
    lenient().when(navSrv.findNavSummary("/" + folderUrl)).thenReturn(null);
  }

  private void stubFolderProperties() throws Exception {
    when(folderHelper.findFolderProperties(anyString())).thenReturn(folderProperties);
    when(folderProperties.getPermission()).thenReturn(folderPermission);
    when(folderPermission.getAccessLevel()).thenReturn(Access.ADMIN);
    // Lenient: only read when the request carries a workflow (updateWorkflow
    // returns early on null) or the tail re-read applies the default.
    lenient().when(folderProperties.getWorkflowId()).thenReturn(0);
    // Lenient: the create-path updateFolderProperties never reads these.
    lenient().when(folderProperties.getCommunityId()).thenReturn(1);
    lenient().when(folderProperties.getCommunityName()).thenReturn("Default");
    lenient().when(folderProperties.getLocale()).thenReturn("en-us");
    lenient().when(folderProperties.getDisplayFormatName()).thenReturn("default");
  }
}
