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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSFolder;
import com.percussion.comments.service.IPSCommentsService;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSCreateSiteSection;
import com.percussion.sitemanage.data.PSSiteBlogPosts;
import com.percussion.sitemanage.data.PSSiteBlogProperties;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTypeEnum;
import com.percussion.sitemanage.service.IPSSiteTemplateService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.publishing.IPSPublishingWs;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import javax.jcr.NodeIterator;
import javax.jcr.Property;
import javax.jcr.Value;
import javax.jcr.query.Query;
import javax.jcr.query.QueryResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.MockitoAnnotations;

/**
 * Backend blog section authoring (#8396): create persists blog navon type and index template,
 * updateBlog edits title / description / post template binding, and getBlogPosts accepts a
 * blog-typed navon.
 */
class PSSiteSectionServiceBlogTest {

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
  @Mock private IPSSite site;

  private PSSiteSectionService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service =
        spy(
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
                contentMgr));
  }

  @Test
  void updateBlog_updatesNavonFolderAndLandingPage() throws Exception {
    IPSGuid navonId = new PSLegacyGuid(9001, -1);
    IPSGuid folderId = new PSLegacyGuid(501, -1);
    IPSGuid landingPageId = new PSLegacyGuid(77, 1);
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setFolderPath("//Sites/Demo/Blog");
    blog.setSectionType(PSSectionTypeEnum.blog);

    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    folder.setProperty("blogPostTemplate", "tpl-old");
    PSPage landingPage = new PSPage();
    landingPage.setId("77-1");
    landingPage.setFolderPath("//Sites/Demo/Blog");
    landingPage.setName("index.html");
    landingPage.setLinkTitle("Old blog");
    landingPage.setSummary("Old description");

    when(idMapper.getGuid("9001-1")).thenReturn(navonId);
    when(idMapper.getString(landingPageId)).thenReturn("77-1");
    when(folderHelper.getParentFolderId(navonId)).thenReturn(folderId);
    when(contentSrv.loadFolder(folderId, false)).thenReturn(folder);
    when(templateSrv.find("tpl-new")).thenReturn(new PSTemplateSummary());
    when(navService.getLandingPageFromNavnode(navonId)).thenReturn(landingPageId);
    PSItemStatus landingStatus = mock(PSItemStatus.class);
    when(contentSrv.prepareForEdit(landingPageId)).thenReturn(landingStatus);
    when(pageDao.find("77-1")).thenReturn(landingPage);
    when(pageDao.save(any(PSPage.class))).thenReturn(landingPage);
    when(folderHelper.concatPath("//Sites/Demo/Blog", "index.html"))
        .thenReturn("//Sites/Demo/Blog/index.html");
    doReturn(blog).when(service).load("9001-1");

    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("New blog");
    req.setDescription("New description");
    req.setBlogPostTemplateId("tpl-new");

    PSSiteBlogProperties result = service.updateBlog(req);

    assertEquals("9001-1", result.getId());
    assertEquals("New blog", result.getTitle());
    assertEquals("New description", result.getDescription());
    assertEquals("tpl-new", result.getBlogPostTemplateId());
    assertEquals("/Sites/Demo/Blog/index.html", result.getPath());
    assertEquals("tpl-new", folder.getPropertyValue("blogPostTemplate"));
    verify(contentSrv).saveFolder(folder);
    assertEquals("New blog", landingPage.getLinkTitle());
    assertEquals("New description", landingPage.getSummary());
    verify(contentSrv).prepareForEdit(landingPageId);
    verify(pageDao).save(landingPage);
    verify(contentSrv).releaseFromEdit(landingStatus, false);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<String, String>> props = ArgumentCaptor.forClass(Map.class);
    verify(navService).setNavonProperties(eq(navonId), props.capture());
    assertEquals("New blog", props.getValue().get("displaytitle"));
  }

  @Test
  void updateBlog_landingCheckoutFailureDoesNotMutate() throws Exception {
    IPSGuid navonId = new PSLegacyGuid(9001, -1);
    IPSGuid folderId = new PSLegacyGuid(501, -1);
    IPSGuid landingPageId = new PSLegacyGuid(77, 1);
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setFolderPath("//Sites/Demo/Blog");
    blog.setSectionType(PSSectionTypeEnum.blog);
    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    folder.setProperty("blogPostTemplate", "tpl-old");

    when(idMapper.getGuid("9001-1")).thenReturn(navonId);
    when(folderHelper.getParentFolderId(navonId)).thenReturn(folderId);
    when(contentSrv.loadFolder(folderId, false)).thenReturn(folder);
    when(templateSrv.find("tpl-new")).thenReturn(new PSTemplateSummary());
    when(navService.getLandingPageFromNavnode(navonId)).thenReturn(landingPageId);
    when(contentSrv.prepareForEdit(landingPageId))
        .thenThrow(new IllegalStateException("locked by another user"));
    doReturn(blog).when(service).load("9001-1");

    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("New blog");
    req.setBlogPostTemplateId("tpl-new");

    assertThrows(PSValidationException.class, () -> service.updateBlog(req));
    verify(navService, never()).setNavonProperties(any(), any());
    verify(contentSrv, never()).saveFolder(any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void sectionLinkToBlogNavonLoadsAsSectionLink() throws Exception {
    IPSGuid parentGuid = new PSLegacyGuid(9000, -1);
    IPSGuid childGuid = new PSLegacyGuid(9010, -1);
    PSSiteSection parent = new PSSiteSection();
    parent.setId("9000-1");
    parent.setSectionType(PSSectionTypeEnum.blog);
    parent.setChildIds(List.of("9010"));
    parent.setDisplayTitlePath("");

    Map<String, String> navProps = new java.util.HashMap<>();
    navProps.put("displaytitle", "Link to blog");
    navProps.put("no_type", "blog");
    navProps.put("no_target", "");
    navProps.put("no_externalurl", "");
    navProps.put("no_requireslogin", "false");
    navProps.put("no_allowaccessto", "");
    navProps.put("no_cssclassnames", "");

    when(idMapper.getGuid("9000-1")).thenReturn(parentGuid);
    when(idMapper.getGuid("9010")).thenReturn(childGuid);
    when(idMapper.getString(childGuid)).thenReturn("9010");
    when(idMapper.getString(parentGuid)).thenReturn("9000-1");
    when(idMapper.getStrings(any())).thenReturn(Collections.emptyList());
    when(contentDsSrv.getItemGuid(childGuid)).thenReturn(childGuid);
    when(navService.findChildNavonIds(childGuid)).thenReturn(Collections.emptyList());
    when(navService.getNavonProperties(eq(childGuid), any())).thenReturn(navProps);
    when(navService.isSectionLink(childGuid, parentGuid)).thenReturn(true);
    when(contentSrv.findFolderPaths(childGuid)).thenReturn(new String[] {"//Sites/Demo/Blog"});
    when(navService.findAncestorNavonIds(childGuid)).thenReturn(Collections.emptyList());
    when(navService.getNavTitle(childGuid)).thenReturn("Link to blog");

    List<PSSiteSection> children = service.loadChildSections(parent);

    assertEquals(1, children.size());
    assertEquals(PSSectionTypeEnum.sectionlink, children.get(0).getSectionType());
    assertEquals("9010_9000-1", children.get(0).getId());
  }

  @Test
  void updateBlog_rejectsNonBlogSection() throws Exception {
    IPSGuid navonId = new PSLegacyGuid(9001, -1);
    IPSGuid folderId = new PSLegacyGuid(501, -1);
    PSSiteSection section = new PSSiteSection();
    section.setId("9001-1");
    section.setFolderPath("//Sites/Demo/About");
    PSFolder folder = new PSFolder("About", 501, 1001, 1, "");

    when(idMapper.getGuid("9001-1")).thenReturn(navonId);
    when(folderHelper.getParentFolderId(navonId)).thenReturn(folderId);
    when(contentSrv.loadFolder(folderId, false)).thenReturn(folder);
    doReturn(section).when(service).load("9001-1");

    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("Not a blog");
    req.setBlogPostTemplateId("tpl-new");

    assertThrows(PSValidationException.class, () -> service.updateBlog(req));
    verify(navService, never()).setNavonProperties(any(), any());
    verify(contentSrv, never()).saveFolder(any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void updateBlog_rejectsNullRequest() {
    assertThrows(IllegalArgumentException.class, () -> service.updateBlog(null));
    verify(navService, never()).setNavonProperties(any(), any());
  }

  @Test
  void updateBlog_rejectsBlankTitle() {
    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("  ");
    req.setBlogPostTemplateId("tpl-new");

    assertThrows(PSValidationException.class, () -> service.updateBlog(req));
    verify(navService, never()).setNavonProperties(any(), any());
  }

  @Test
  void updateBlog_rejectsMissingPostTemplate() throws Exception {
    IPSGuid navonId = new PSLegacyGuid(9001, -1);
    IPSGuid folderId = new PSLegacyGuid(501, -1);
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setFolderPath("//Sites/Demo/Blog");
    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    folder.setProperty("blogPostTemplate", "tpl-old");

    when(idMapper.getGuid("9001-1")).thenReturn(navonId);
    when(folderHelper.getParentFolderId(navonId)).thenReturn(folderId);
    when(contentSrv.loadFolder(folderId, false)).thenReturn(folder);
    when(templateSrv.find("tpl-missing")).thenReturn(null);
    doReturn(blog).when(service).load("9001-1");

    PSSiteBlogProperties req = new PSSiteBlogProperties();
    req.setId("9001-1");
    req.setTitle("Blog");
    req.setBlogPostTemplateId("tpl-missing");

    assertThrows(PSValidationException.class, () -> service.updateBlog(req));
    verify(contentSrv, never()).saveFolder(any());
    verify(pageDao, never()).save(any());
  }

  @Test
  void getBlogPosts_acceptsBlogTypedNavon() throws Exception {
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setTitle("News blog");
    blog.setFolderPath("//Sites/Demo/Blog");
    blog.setSectionType(PSSectionTypeEnum.blog);
    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    folder.setProperty("blogPostTemplate", "tpl-post");

    doReturn(blog).when(service).load("9001-1");
    when(contentSrv.loadFolders(any(String[].class))).thenReturn(List.of(folder));
    stubEmptyJcrQuery();

    PSSiteBlogPosts posts = service.getBlogPosts("9001-1");

    assertEquals("//Sites/Demo/Blog", posts.getBlogSectionPath());
    assertEquals("News blog", posts.getBlogTitle());
    assertEquals("tpl-post", posts.getBlogPostTemplateId());
    assertNotNull(posts.getPosts());
    assertTrue(posts.getPosts().isEmpty());
  }

  @Test
  void createBlogSection_persistsBlogNavonTypeAndIndexTemplate() throws Exception {
    PSCreateSiteSection req = new PSCreateSiteSection();
    req.setPageTitle("News");
    req.setPageLinkTitle("News");
    req.setPageUrlIdentifier("news");
    req.setPageName("index.html");
    req.setTemplateId("tpl-index");
    req.setBlogPostTemplateId("tpl-post");
    req.setFolderPath("//Sites/Demo");
    req.setSectionType(PSSectionTypeEnum.blog);
    req.setCopyTemplates(Boolean.FALSE);

    IPSGuid parentId = new PSLegacyGuid(100, 1);
    IPSGuid navonId = new PSLegacyGuid(9004, 1);
    IPSGuid pageGuid = new PSLegacyGuid(8004, 1);
    PSFolder folder = new PSFolder("news", 501, 1001, 1, "");
    PSTemplateSummary template = new PSTemplateSummary();
    template.setId("tpl-index");
    PSPage saved = new PSPage();
    saved.setId("page-8004");
    PSItemStatus status = mock(PSItemStatus.class);

    when(contentSrv.getIdByPath("//Sites/Demo/news")).thenReturn(null);
    when(templateSrv.find("tpl-index")).thenReturn(template);
    when(templateSrv.find("tpl-post")).thenReturn(template);
    PSSiteSummary siteSummary = new PSSiteSummary();
    siteSummary.setId("site-1");
    when(siteDao.findByPath("//Sites/Demo")).thenReturn(siteSummary);
    when(contentSrv.getIdByPath("//Sites/Demo")).thenReturn(parentId);
    when(contentSrv.isChildExistInFolder("//Sites/Demo", "news")).thenReturn(false);
    when(contentSrv.addFolder("news", "//Sites/Demo", false)).thenReturn(folder);
    when(folderHelper.concatPath("//Sites/Demo", "news")).thenReturn("//Sites/Demo/news");
    when(pageDaoHelper.getWorkflowIdForPath("//Sites/Demo/news")).thenReturn(4);
    when(navService.addNavonToFolder(
            eq(parentId), any(), eq("news-Navon"), eq("News"), eq(4)))
        .thenReturn(navonId);
    when(pageDao.save(any(PSPage.class))).thenReturn(saved);
    when(idMapper.getGuid("page-8004")).thenReturn(pageGuid);
    when(contentSrv.prepareForEdit(navonId)).thenReturn(status);
    when(asmBridge.getDispatchTemplate()).thenReturn("perc.page");
    when(idMapper.getString(any(IPSGuid.class))).thenReturn("9004-1");
    when(idMapper.getGuid("9004-1")).thenReturn(new PSLegacyGuid(9004, -1));
    when(publishingWs.getItemSites(any())).thenReturn(Collections.singletonList(site));
    when(site.isSecure()).thenReturn(false);

    PSSiteSection created = service.create(req);

    assertEquals("//Sites/Demo/news", created.getFolderPath());
    assertEquals("News", created.getTitle());
    assertEquals(PSSectionTypeEnum.blog, created.getSectionType());
    assertEquals("tpl-post", folder.getPropertyValue("blogPostTemplate"));
    assertEquals("tpl-index", folder.getPropertyValue("blogIndexTemplate"));
    // createFolder save + blogIndexTemplate property save
    verify(contentSrv, Mockito.times(2)).saveFolder(folder);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<String, String>> props = ArgumentCaptor.forClass(Map.class);
    verify(navService).setNavonProperties(eq(navonId), props.capture());
    assertEquals("blog", props.getValue().get("no_type"));
  }

  @Test
  void createRegularSection_doesNotSetBlogTypeOrIndexTemplate() throws Exception {
    PSCreateSiteSection req = new PSCreateSiteSection();
    req.setPageTitle("About");
    req.setPageLinkTitle("About");
    req.setPageUrlIdentifier("about");
    req.setPageName("index.html");
    req.setTemplateId("tpl-1");
    req.setFolderPath("//Sites/Demo");
    req.setCopyTemplates(Boolean.FALSE);

    IPSGuid parentId = new PSLegacyGuid(100, 1);
    IPSGuid navonId = new PSLegacyGuid(9005, 1);
    IPSGuid pageGuid = new PSLegacyGuid(8005, 1);
    PSFolder folder = new PSFolder("about", 501, 1001, 1, "");
    PSPage saved = new PSPage();
    saved.setId("page-8005");
    PSItemStatus status = mock(PSItemStatus.class);

    when(contentSrv.getIdByPath("//Sites/Demo/about")).thenReturn(null);
    when(templateSrv.find("tpl-1")).thenReturn(new PSTemplateSummary());
    when(contentSrv.getIdByPath("//Sites/Demo")).thenReturn(parentId);
    when(contentSrv.isChildExistInFolder("//Sites/Demo", "about")).thenReturn(false);
    when(contentSrv.addFolder("about", "//Sites/Demo", false)).thenReturn(folder);
    when(folderHelper.concatPath("//Sites/Demo", "about")).thenReturn("//Sites/Demo/about");
    when(pageDaoHelper.getWorkflowIdForPath("//Sites/Demo/about")).thenReturn(4);
    when(navService.addNavonToFolder(
            eq(parentId), any(), eq("about-Navon"), eq("About"), eq(4)))
        .thenReturn(navonId);
    when(pageDao.save(any(PSPage.class))).thenReturn(saved);
    when(idMapper.getGuid("page-8005")).thenReturn(pageGuid);
    when(contentSrv.prepareForEdit(navonId)).thenReturn(status);
    when(asmBridge.getDispatchTemplate()).thenReturn("perc.page");
    when(idMapper.getString(any(IPSGuid.class))).thenReturn("9005-1");
    when(idMapper.getGuid("9005-1")).thenReturn(new PSLegacyGuid(9005, -1));
    when(publishingWs.getItemSites(any())).thenReturn(Collections.singletonList(site));
    when(site.isSecure()).thenReturn(false);

    service.create(req);

    verify(contentSrv, Mockito.times(1)).saveFolder(folder);
    verify(navService, never()).setNavonProperties(any(), any());
  }

  /**
   * #8449: comment counts are optional enrichment for the blog-posts listing. When the
   * comments delivery lookup fails — RuntimeException when no comments service is
   * configured for the site, or WebApplicationException when the site admin URL cannot
   * be resolved — getSiteCommentCounts must degrade to an empty map (zero counts)
   * instead of failing the listing in a CMS-only deployment.
   */
  @SuppressWarnings("unchecked")
  private Map<String, com.percussion.comments.data.PSCommentsSummary> invokeGetSiteCommentCounts(
      String siteName) throws Exception {
    java.lang.reflect.Method method =
        PSSiteSectionService.class.getDeclaredMethod("getSiteCommentCounts", String.class);
    method.setAccessible(true);
    try {
      return (Map<String, com.percussion.comments.data.PSCommentsSummary>)
          method.invoke(service, siteName);
    } catch (java.lang.reflect.InvocationTargetException e) {
      throw (Exception) e.getCause();
    }
  }

  @Test
  void getSiteCommentCounts_runtimeFailureDegradesToEmpty() throws Exception {
    when(commentsService.getCommentCountsForSite("Site"))
        .thenThrow(new RuntimeException("Cannot find service of: perc-comments-services"));

    Map<String, com.percussion.comments.data.PSCommentsSummary> result =
        invokeGetSiteCommentCounts("Site");

    assertNotNull(result);
    assertTrue(result.isEmpty());
  }

  @Test
  void getSiteCommentCounts_webApplicationFailureDegradesToEmpty() throws Exception {
    when(commentsService.getCommentCountsForSite("Site"))
        .thenThrow(new jakarta.ws.rs.WebApplicationException("no admin url"));

    Map<String, com.percussion.comments.data.PSCommentsSummary> result =
        invokeGetSiteCommentCounts("Site");

    assertNotNull(result);
    assertTrue(result.isEmpty());
  }

  @Test
  void getSiteCommentCounts_returnsCountsWhenServiceResponds() throws Exception {
    com.percussion.comments.data.PSCommentsSummary summary =
        new com.percussion.comments.data.PSCommentsSummary();
    summary.setPath("/Sites/Site/post.html");
    summary.setCommentCount(3);
    when(commentsService.getCommentCountsForSite("Site")).thenReturn(List.of(summary));

    Map<String, com.percussion.comments.data.PSCommentsSummary> result =
        invokeGetSiteCommentCounts("Site");

    assertEquals(1, result.size());
    assertEquals(3, result.get("/Sites/Site/post.html").getCommentCount());
  }

  @Test
  void getBlogPosts_nonBlogSectionSkipsTemplateLookup() throws Exception {
    PSSiteSection section = new PSSiteSection();
    section.setId("9002-1");
    section.setTitle("About");
    section.setFolderPath("//Sites/Demo/About");
    section.setSectionType(PSSectionTypeEnum.externallink);
    doReturn(section).when(service).load("9002-1");

    PSSiteBlogPosts posts = service.getBlogPosts("9002-1");

    assertNull(posts.getBlogPostTemplateId());
    assertTrue(posts.getPosts().isEmpty());
    verify(contentSrv, never()).loadFolders(any(String[].class));
  }

  @Test
  void getBlogPosts_blogWithoutPostTemplateReturnsEmptyPosts() throws Exception {
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setTitle("News blog");
    blog.setFolderPath("//Sites/Demo/Blog");
    blog.setSectionType(PSSectionTypeEnum.blog);
    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    doReturn(blog).when(service).load("9001-1");
    when(contentSrv.loadFolders(any(String[].class))).thenReturn(List.of(folder));

    PSSiteBlogPosts posts = service.getBlogPosts("9001-1");

    assertNull(posts.getBlogPostTemplateId());
    assertTrue(posts.getPosts().isEmpty());
  }

  @Test
  void getBlogPosts_mapsPostsSortsByNameAndAppliesCommentCounts() throws Exception {
    PSSiteSection blog = new PSSiteSection();
    blog.setId("9001-1");
    blog.setTitle("News blog");
    blog.setFolderPath("//Sites/Demo/Blog");
    blog.setSectionType(PSSectionTypeEnum.blog);
    PSFolder folder = new PSFolder("Blog", 501, 1001, 1, "");
    folder.setProperty("blogPostTemplate", "tpl-post");

    doReturn(blog).when(service).load("9001-1");
    when(contentSrv.loadFolders(any(String[].class))).thenReturn(List.of(folder));

    IPSGuid secondGuid = new PSLegacyGuid(7002, 1);
    IPSGuid firstGuid = new PSLegacyGuid(7001, 1);
    IPSNode second = mockPostNode(secondGuid, "Bob", "Second", "B");
    IPSNode first = mockPostNode(firstGuid, "Alice", "First", "A", "tag1", "tag2");
    stubJcrQuery(second, first);

    PSSiteSummary siteSummary = new PSSiteSummary();
    siteSummary.setName("Demo");
    when(siteDao.findByPath("//Sites/Demo/Blog")).thenReturn(siteSummary);

    com.percussion.comments.data.PSCommentsSummary withComments =
        new com.percussion.comments.data.PSCommentsSummary();
    withComments.setPath("/Sites/Demo/Blog/a-post.html");
    withComments.setCommentCount(3);
    withComments.setNewCount(1);
    when(commentsService.getCommentCountsForSite("Demo")).thenReturn(List.of(withComments));

    doReturn("//Sites/Demo/Blog")
        .when(service)
        .resolvePostFolderPath(any(IPSNode.class), any(PSComponentSummary.class));

    when(idMapper.getString(firstGuid)).thenReturn("7001-1");
    when(idMapper.getString(secondGuid)).thenReturn("7002-1");
    when(folderHelper.concatPath("//Sites/Demo/Blog", "a-post.html"))
        .thenReturn("//Sites/Demo/Blog/a-post.html");
    when(folderHelper.concatPath("//Sites/Demo/Blog", "b-post.html"))
        .thenReturn("//Sites/Demo/Blog/b-post.html");

    PSComponentSummary firstSummary = mock(PSComponentSummary.class);
    when(firstSummary.getName()).thenReturn("a-post.html");
    when(firstSummary.getCurrentLocator()).thenReturn(mock(PSLocator.class));
    PSComponentSummary secondSummary = mock(PSComponentSummary.class);
    when(secondSummary.getName()).thenReturn("b-post.html");
    when(secondSummary.getCurrentLocator()).thenReturn(mock(PSLocator.class));

    try (MockedStatic<PSWebserviceUtils> ws = mockStatic(PSWebserviceUtils.class)) {
      ws.when(() -> PSWebserviceUtils.getItemSummary(7001)).thenReturn(firstSummary);
      ws.when(() -> PSWebserviceUtils.getItemSummary(7002)).thenReturn(secondSummary);

      PSSiteBlogPosts result = service.getBlogPosts("9001-1");

      assertEquals("tpl-post", result.getBlogPostTemplateId());
      assertEquals(2, result.getPosts().size());
      PSItemProperties firstPost = result.getPosts().get(0);
      assertEquals("A", firstPost.getName());
      assertEquals("7001-1", firstPost.getId());
      assertEquals("Alice", firstPost.getAuthor());
      assertEquals("First", firstPost.getSummary());
      assertEquals(java.util.List.of("tag1", "tag2"), new java.util.ArrayList<>(firstPost.getTags()));
      assertEquals("/Sites/Demo/Blog/a-post.html", firstPost.getPath());
      assertEquals(3, firstPost.getCommentsCount());
      assertEquals(1, firstPost.getNewCommentsCount());
      PSItemProperties secondPost = result.getPosts().get(1);
      assertEquals("B", secondPost.getName());
      assertEquals("Bob", secondPost.getAuthor());
      assertEquals(0, secondPost.getCommentsCount());
      assertEquals(0, secondPost.getNewCommentsCount());
    }
  }

  private IPSNode mockPostNode(
      IPSGuid guid, String author, String summary, String linkTitle, String... tags)
      throws Exception {
    IPSNode node = mock(IPSNode.class);
    when(node.getGuid()).thenReturn(guid);
    Property tagsProp = mock(Property.class);
    Value[] values = new Value[tags.length];
    for (int i = 0; i < tags.length; i++) {
      values[i] = mock(Value.class);
      when(values[i].getString()).thenReturn(tags[i]);
    }
    when(tagsProp.getValues()).thenReturn(values);
    when(node.getProperty("page_tags")).thenReturn(tagsProp);
    Property authorProp = mock(Property.class);
    when(authorProp.getString()).thenReturn(author);
    when(node.getProperty("page_authorname")).thenReturn(authorProp);
    Property summaryProp = mock(Property.class);
    when(summaryProp.getString()).thenReturn(summary);
    when(node.getProperty("page_summary")).thenReturn(summaryProp);
    Property titleProp = mock(Property.class);
    when(titleProp.getString()).thenReturn(linkTitle);
    when(node.getProperty("resource_link_title")).thenReturn(titleProp);
    return node;
  }

  private void stubJcrQuery(IPSNode... posts) throws Exception {
    QueryResult qr = mock(QueryResult.class);
    NodeIterator nodes = mock(NodeIterator.class);
    java.util.List<IPSNode> list = java.util.List.of(posts);
    int[] index = {0};
    when(nodes.hasNext()).thenAnswer(inv -> index[0] < list.size());
    when(nodes.nextNode()).thenAnswer(inv -> list.get(index[0]++));
    when(qr.getNodes()).thenReturn(nodes);
    Query query = mock(Query.class);
    when(contentMgr.createQuery(anyString(), eq(Query.SQL))).thenReturn(query);
    when(contentMgr.executeQuery(eq(query), anyInt(), isNull(), isNull())).thenReturn(qr);
  }

  private void stubEmptyJcrQuery() throws Exception {
    QueryResult qr = mock(QueryResult.class);
    NodeIterator nodes = mock(NodeIterator.class);
    when(nodes.hasNext()).thenReturn(false);
    when(qr.getNodes()).thenReturn(nodes);
    Query query = mock(Query.class);
    when(contentMgr.createQuery(anyString(), eq(Query.SQL))).thenReturn(query);
    when(contentMgr.executeQuery(eq(query), anyInt(), isNull(), isNull())).thenReturn(qr);
  }
}
