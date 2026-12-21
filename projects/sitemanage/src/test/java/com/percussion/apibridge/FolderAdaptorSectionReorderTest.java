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

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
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
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.folders.Folder;
import com.percussion.rest.folders.SectionInfo;
import com.percussion.rest.folders.SectionLinkRef;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTargetEnum;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTypeEnum;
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
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Issue #8756: {@code FolderAdaptor.updateFolder} applies the requested subsection order through
 * {@code IPSManagedNavService.moveNavon} instead of the former {@code TODO Re-order sections.}
 * placeholder. Already-ordered requests perform no move.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class FolderAdaptorSectionReorderTest {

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

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String PARENT_ID = "1-101-7";
  private static final String CHILD1_ID = "1-101-9";
  private static final String CHILD2_ID = "1-101-10";

  private FolderAdaptor adaptor;
  private PSSiteSection parentSection;
  private IPSGuid parentGuid;
  private IPSGuid child1Guid;
  private IPSGuid child2Guid;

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

  private static SectionLinkRef sectionRef(String name) {
    SectionLinkRef ref = new SectionLinkRef();
    ref.setName(name);
    ref.setType(PSSectionTypeEnum.section.name());
    return ref;
  }

  private static PSSiteSection child(String id, String folderPath) {
    PSSiteSection section = new PSSiteSection();
    section.setId(id);
    section.setFolderPath(folderPath);
    section.setSectionType(PSSectionTypeEnum.section);
    section.setTarget(PSSectionTargetEnum._self);
    section.setTitle(folderPath.substring(folderPath.lastIndexOf('/') + 1));
    return section;
  }

  private Folder folderWithSubsections(String... names) {
    Folder folder = new Folder();
    folder.setId(PARENT_ID);
    folder.setSiteName("mysite");
    folder.setPath("");
    folder.setName("parent");
    SectionInfo info = new SectionInfo();
    info.setType(PSSectionTypeEnum.section.name());
    info.setDisplayTitle("Parent");
    folder.setSectionInfo(info);
    folder.setSubsections(java.util.Arrays.stream(names).map(FolderAdaptorSectionReorderTest::sectionRef).toList());
    return folder;
  }

  private void stubExistingUpdate(List<PSSiteSection> children) throws Exception {
    Folder existing = folderWithSubsections("s1", "s2");
    adaptor = spy(adaptor);
    doReturn(existing).when(adaptor).getFolder(eq(BASE), eq("mysite"), eq(""), eq("parent"));

    PSLocator locator = new PSLocator(101, -1);
    when(idMapper.getLocator(anyString())).thenReturn(locator);
    when(idMapper.getLocator(any(IPSGuid.class))).thenReturn(locator);
    when(idMapper.getString(any(PSLocator.class))).thenReturn(PARENT_ID);
    when(idMapper.getString(any(IPSGuid.class))).thenReturn(PARENT_ID);

    PSPathItem pathItem = new PSPathItem();
    pathItem.setId(PARENT_ID);
    pathItem.setFolderPath("Sites/mysite/parent");
    when(folderHelper.findItemById(anyString())).thenReturn(pathItem);

    PSFolderPermission permission = mock(PSFolderPermission.class);
    when(permission.getAccessLevel()).thenReturn(Access.WRITE);
    PSFolderProperties folderProps = mock(PSFolderProperties.class);
    when(folderProps.getPermission()).thenReturn(permission);
    when(folderProps.getName()).thenReturn("parent");
    when(folderHelper.findFolderProperties(anyString())).thenReturn(folderProps);

    PSComponentSummary navSummary = mock(PSComponentSummary.class);
    when(navSummary.getCurrentLocator()).thenReturn(new PSLocator(101, -1));
    when(navSrv.findNavSummary(anyString())).thenReturn(navSummary);

    parentSection = new PSSiteSection();
    parentSection.setId(PARENT_ID);
    parentSection.setFolderPath("/Sites/mysite/parent");
    parentSection.setSectionType(PSSectionTypeEnum.section);
    parentSection.setTarget(PSSectionTargetEnum._self);
    parentSection.setTitle("Parent");
    when(sectionService.load(anyString())).thenReturn(parentSection);
    when(sectionService.loadChildSections(parentSection)).thenReturn(children);

    parentGuid = mock(IPSGuid.class);
    child1Guid = mock(IPSGuid.class);
    child2Guid = mock(IPSGuid.class);
    lenient()
        .when(idMapper.getGuid(anyString()))
        .thenAnswer(
            inv -> {
              String key = inv.getArgument(0);
              if (PARENT_ID.equals(key)) {
                return parentGuid;
              }
              if (CHILD1_ID.equals(key)) {
                return child1Guid;
              }
              if (CHILD2_ID.equals(key)) {
                return child2Guid;
              }
              return null;
            });
  }

  @Test
  void updateFolder_reordersSubsectionsThroughMoveNavon() throws Exception {
    stubExistingUpdate(
        List.of(
            child(CHILD1_ID, "/Sites/mysite/parent/s1"),
            child(CHILD2_ID, "/Sites/mysite/parent/s2")));

    Folder request = folderWithSubsections("s2", "s1");

    adaptor.updateFolder(BASE, request);

    verify(navSrv).moveNavon(eq(child2Guid), eq(parentGuid), eq(parentGuid), eq(0));
    verify(navSrv, never()).moveNavon(eq(child1Guid), any(), any(), anyInt());
  }

  @Test
  void updateFolder_keepsOrderWithoutMoveCalls() throws Exception {
    stubExistingUpdate(
        List.of(
            child(CHILD1_ID, "/Sites/mysite/parent/s1"),
            child(CHILD2_ID, "/Sites/mysite/parent/s2")));

    Folder request = folderWithSubsections("s1", "s2");

    adaptor.updateFolder(BASE, request);

    verify(navSrv, never()).moveNavon(any(), any(), any(), anyInt());
    verify(navSrv, never()).moveNavon(isNull(), isNull(), isNull(), anyInt());
  }
}
