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
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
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
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.data.PSCreateExternalLinkSection;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTargetEnum;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTypeEnum;
import com.percussion.sitemanage.data.PSSiteSectionProperties;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import java.net.URI;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Regression test for the PR #8444 Erlang BLOCK: blog navons persist {@code no_type=blog}, so
 * {@code sectionService.load} returns {@link PSSectionTypeEnum#blog}. {@code
 * FolderAdaptor.updateSectionInfo} must route blog-typed folders through the same {@code
 * sectionService.update} path as regular sections instead of silently skipping REST Folders
 * SectionInfo updates (displayTitle / navClass / targetWindow).
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class FolderAdaptorBlogSectionInfoTest {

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
  void updateFolderAppliesSectionInfoToBlogTypedFolder() throws Exception {
    Folder existing = blogFolder(new SectionInfo());
    Folder request = blogFolder(sectionInfoWithNewBlogValues());

    FolderAdaptor spyAdaptor = spy(adaptor);
    doReturn(existing)
        .when(spyAdaptor)
        .getFolder(eq(base), eq("mysite"), eq(""), eq("blogfolder"));

    PSLocator locator = mock(PSLocator.class);
    when(idMapper.getLocator("1-101-7")).thenReturn(locator);
    when(idMapper.getString(any(PSLocator.class))).thenReturn("1-101-7");
    when(idMapper.getString(any(IPSGuid.class))).thenReturn("1-101-7");

    PSPathItem pathItem = new PSPathItem();
    pathItem.setId("1-101-7");
    pathItem.setFolderPath("Sites/mysite/blogfolder");
    when(folderHelper.findItemById("1-101-7")).thenReturn(pathItem);

    PSFolderPermission permission = mock(PSFolderPermission.class);
    when(permission.getAccessLevel()).thenReturn(Access.WRITE);
    PSFolderProperties folderProps = mock(PSFolderProperties.class);
    when(folderProps.getName()).thenReturn("blogfolder");
    when(folderProps.getPermission()).thenReturn(permission);
    when(folderHelper.findFolderProperties(anyString())).thenReturn(folderProps);

    PSComponentSummary navSummary = mock(PSComponentSummary.class);
    when(navSummary.getCurrentLocator()).thenReturn(new PSLocator(101, -1));
    when(navSrv.findNavSummary(anyString())).thenReturn(navSummary);

    PSSiteSection currentBlog = new PSSiteSection();
    currentBlog.setSectionType(PSSectionTypeEnum.blog);
    currentBlog.setTitle("Old Blog Title");
    currentBlog.setCssClassNames("old-class");
    currentBlog.setTarget(PSSectionTargetEnum._self);
    when(sectionService.load(anyString())).thenReturn(currentBlog);

    Folder result = spyAdaptor.updateFolder(base, request);

    assertSame(existing, result);
    ArgumentCaptor<PSSiteSectionProperties> captor =
        ArgumentCaptor.forClass(PSSiteSectionProperties.class);
    verify(sectionService).update(captor.capture());
    PSSiteSectionProperties sent = captor.getValue();
    assertEquals("1-101-7", sent.getId());
    assertEquals("blogfolder", sent.getFolderName());
    assertEquals("New Blog Title", sent.getTitle());
    assertEquals(Optional.of("blog-nav"), sent.getCssClassNames());
    assertEquals(PSSectionTargetEnum._blank, sent.getTarget());
    verify(sectionService, never()).updateExternalLink(anyString(), any(PSCreateExternalLinkSection.class));
  }

  private Folder blogFolder(SectionInfo sectionInfo) {
    Folder folder = new Folder();
    folder.setId("1-101-7");
    folder.setSiteName("mysite");
    folder.setPath("");
    folder.setName("blogfolder");
    sectionInfo.setType(PSSectionTypeEnum.blog.name());
    folder.setSectionInfo(sectionInfo);
    return folder;
  }

  private SectionInfo sectionInfoWithNewBlogValues() {
    SectionInfo sectionInfo = new SectionInfo();
    sectionInfo.setDisplayTitle("New Blog Title");
    sectionInfo.setNavClass("blog-nav");
    sectionInfo.setTargetWindow(PSSectionTargetEnum._blank.name());
    return sectionInfo;
  }
}
