/*
 * Copyright 1999-2023 Percussion Software, Inc.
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

import static com.percussion.share.dao.PSFolderPathUtils.concatPath;
import static com.percussion.webservices.PSWebserviceUtils.getItemSummary;
import static com.percussion.webservices.PSWebserviceUtils.isItemCheckedOutToUser;
import static org.apache.commons.lang3.StringUtils.isEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.cms.PSCmsException;
import com.percussion.cms.objectstore.PSCloningOptions;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemPropertiesDisplayTitleClear;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.share.dao.impl.PSFolderHelper;
import com.percussion.error.PSExceptionUtils;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.fastforward.managednav.PSNavException;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.data.PSDeleteFolderCriteria;
import com.percussion.pathmanagement.data.PSDeleteFolderCriteria.SkipItemsType;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.pathmanagement.data.PSFolderPermission.Access;
import com.percussion.pathmanagement.data.PSFolderPermission.Principal;
import com.percussion.pathmanagement.data.PSFolderPermission.PrincipalType;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.data.PSRenameFolderItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.IPSPathService.PSPathNotFoundServiceException;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.recycle.data.PSEmptyRecycleResult;
import com.percussion.recycle.service.IPSEmptyRecycleService;
import com.percussion.recycle.service.IPSEmptyRecycleService.PSEmptyRecycleException;
import com.percussion.recycle.service.IPSEmptyRecycleService.PSEmptyRecycleNotAuthorizedException;
import com.percussion.recycle.service.IPSEmptyRecycleService.PSEmptyRecycleNotFoundException;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.recycle.service.impl.PSRecycleService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.LinkRef;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.folders.Folder;
import com.percussion.rest.folders.IFolderAdaptor;
import com.percussion.rest.folders.SectionInfo;
import com.percussion.rest.folders.SectionLinkRef;
import com.percussion.rest.pages.Page;
import com.percussion.server.webservices.PSServerFolderProcessor;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSParametersValidationException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.data.PSCreateExternalLinkSection;
import com.percussion.sitemanage.data.PSCreateSectionFromFolderRequest;
import com.percussion.sitemanage.data.PSCreateSiteSection;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTargetEnum;
import com.percussion.sitemanage.data.PSSiteSection.PSSectionTypeEnum;
import com.percussion.sitemanage.data.PSSiteSectionProperties;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import org.apache.commons.collections.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@PSSiteManageBean
@Lazy
public class FolderAdaptor implements IFolderAdaptor {

  public static final String ASSETS = "Assets";

  public static final String EXTERNAL_SECTION_NAME_PREFIX = "percEs-";

  public static final String ASSETS_JCRPATH = "//Folders/$System$/Assets";

  @Autowired private IPSPathService pathService;

  @Autowired private IPSFolderHelper folderHelper;

  @Autowired private IPSSiteSectionService sectionService;

  @Autowired private IPSPageService pageService;

  @Autowired private IPSTemplateService templateService;

  /** The ID map service, initialized by constructor. */
  private IPSIdMapper idMapper;

  /** The navigation service, initialized by constructor. */
  @Autowired private IPSManagedNavService navSrv;

  @Autowired private IPSPageDaoHelper pageDaoHelper;

  @Autowired private IPSPageDao pageDao;

  @Autowired private IPSUserService userService;

  @Autowired private IPSContentWs contentService;

  @Autowired private IPSRedirectService redirectService;

  @Autowired private IPSSiteDataService siteDataService;

  @Autowired private IPSRecentService recentService;

  @Autowired private IPSRenderAssemblyBridge asmBridge;

  @Autowired private IPSItemService itemService;

  @Autowired(required = false)
  private IPSAssetService assetService;

  @Autowired(required = false)
  private PlatformTransactionManager transactionManager;

  @Autowired(required = false)
  private IPSRecycleService recycleService;

  @Autowired(required = false)
  private IPSEmptyRecycleService emptyRecycleService;

  /** Logger for this service. */
  public static final Logger log = LogManager.getLogger(FolderAdaptor.class);

  @Autowired
  public FolderAdaptor(
      @Qualifier("pathService") IPSPathService pathService,
      IPSFolderHelper folderHelper,
      @Qualifier("siteSectionService") IPSSiteSectionService sectionService,
      IPSManagedNavService navSrv,
      IPSIdMapper idMapper,
      IPSPageService pageService,
      @Qualifier("sys_templateService") IPSTemplateService templateService,
      IPSPageDaoHelper pageDaoHelper,
      IPSPageDao pageDao,
      IPSContentWs contentService,
      @Qualifier("renderAssemblyBridge") IPSRenderAssemblyBridge asmBridge,
      IPSUserService userService,
      IPSRedirectService redirectService,
      IPSSiteDataService siteDataService,
      IPSRecentService recentService) {
    this.pathService = pathService;
    this.folderHelper = folderHelper;
    this.sectionService = sectionService;
    this.navSrv = navSrv;
    this.idMapper = idMapper;
    this.pageService = pageService;
    this.templateService = templateService;
    this.pageDaoHelper = pageDaoHelper;
    this.pageDao = pageDao;
    this.contentService = contentService;
    this.asmBridge = asmBridge;
    this.userService = userService;
    this.redirectService = redirectService;
    this.siteDataService = siteDataService;
    this.recentService = recentService;
  }

  /** Test seam for recycle restore (#4700). */
  public void setRecycleService(IPSRecycleService recycleService) {
    this.recycleService = recycleService;
  }

  /** Test seam for empty recycle bin (#4762). */
  public void setEmptyRecycleService(IPSEmptyRecycleService emptyRecycleService) {
    this.emptyRecycleService = emptyRecycleService;
  }

  @Override
  public Folder getFolder(URI baseUri, String site, String path, String folderName)
      throws BackendException {
    try {
      checkAPIPermission();

      return getFolder(baseUri, null, site, path, folderName);
    } catch (FolderNotFoundException e) {
      log.warn("Folder {} not found. Error: {}", folderName, PSExceptionUtils.getMessageForLog(e));
      throw (e);
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  private Folder getFolder(
      URI baseUri, String folderGuid, String site, String path, String folderName)
      throws BackendException, PSDataServiceException {
    FolderTarget target =
        StringUtils.isNotEmpty(folderGuid) && site == null && path == null && folderName == null
            ? resolveFolderTargetByGuid(folderGuid)
            : resolveFolderTargetBySitePath(site, path, folderName);
    PSSectionTypeEnum sectionType = target.sectionType;
    PSPathItem pathItem = target.pathItem;
    String fullPath = target.fullPath;
    String pathUtilsPath = target.pathUtilsPath;
    site = target.site;
    path = target.path;
    folderName = target.folderName;

    Folder folder = new Folder();

    folder.setSiteName(site);
    folder.setPath(path);
    folder.setName(StringUtils.remove(folderName, EXTERNAL_SECTION_NAME_PREFIX));

    // Get Folder Guid
    IPSItemSummary folderSummary = loadFolderSummary(pathItem, folderGuid);

    boolean isSiteRoot = false;
    if (StringUtils.isEmpty(path) && StringUtils.isEmpty(folderName)) {
      isSiteRoot = true;
    }
    // convert summary to string id
    String summaryId = folderSummary.getId();
    folder.setId(summaryId);

    // Folder properties for workflow
    PSFolderProperties folderProperties = loadFolderProperties(summaryId);

    applyFolderWorkflow(folder, folderProperties);

    // Security
    extractSecurityInfo(folder, folderProperties);

    folder.setCommunityId(folderProperties.getCommunityId());
    folder.setCommunityName(folderProperties.getCommunityName());
    folder.setLocale(folderProperties.getLocale());
    folder.setDefaultDisplayFormatName(folderProperties.getDisplayFormatName());

    // SubSections
    if (!site.equals("Assets")) {
      extractSectionInfo(baseUri, fullPath, folder, sectionType);
    }

    try {
      // Sub Pages and Folders
      if (sectionType.equals(PSSectionTypeEnum.section)) {
        extractSubPagesFolders(baseUri, pathItem, pathUtilsPath, folder);
      }
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new BackendException(e);
    }

    String folderNameStr = folder.getName();
    if (folderNameStr != null
        && StringUtils.startsWith(folderNameStr, EXTERNAL_SECTION_NAME_PREFIX)) {
      folder.setName(StringUtils.substringAfter(folderNameStr, EXTERNAL_SECTION_NAME_PREFIX));
    }

    folder.setRecentUsers(new ArrayList<>());

    return folder;
  }

  /** Resolved folder address for {@link #getFolder(URI, String, String, String, String)}. */
  private static final class FolderTarget {
    private PSSectionTypeEnum sectionType = PSSectionTypeEnum.section;
    private PSPathItem pathItem;
    private String fullPath;
    private String pathUtilsPath;
    private String site;
    private String path;
    private String folderName;
  }

  private FolderTarget resolveFolderTargetByGuid(String folderGuid)
      throws BackendException, PSDataServiceException {
    FolderTarget target = new FolderTarget();
    try {
      PSLocator loc = idMapper.getLocator(folderGuid);
      loc.setRevision(-1);
      target.pathItem = folderHelper.findItemById(idMapper.getString(loc));
    } catch (PSParametersValidationException | PSNotFoundException e) {
      throw new FolderNotFoundException();
    } catch (PSValidationException | IPSDataService.DataServiceLoadException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new BackendException(e);
    }

    target.pathUtilsPath = target.pathItem.getFolderPath();
    if (target.pathUtilsPath == null
        && CollectionUtils.isNotEmpty(target.pathItem.getFolderPaths())) {
      target.fullPath =
          joinLogicalPath(target.pathItem.getFolderPaths().get(0), target.pathItem.getName());
      target.pathUtilsPath = StringUtils.substringAfter(target.fullPath, "/");
    } else {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
      // same as #6257/#8113/#8153) — leading '/' normalizes the CMS repository logical path.
      target.fullPath = "/" + target.pathUtilsPath;
    }

    UrlParts folderSections = new UrlParts(target.fullPath);
    target.site = folderSections.getSite();
    target.path = folderSections.getPath();
    target.folderName = folderSections.getName();
    if (target.folderName.startsWith(EXTERNAL_SECTION_NAME_PREFIX)) {
      target.sectionType = PSSectionTypeEnum.externallink;
      target.folderName =
          StringUtils.substringAfter(target.folderName, EXTERNAL_SECTION_NAME_PREFIX);
    }
    return target;
  }

  private FolderTarget resolveFolderTargetBySitePath(String site, String path, String folderName)
      throws BackendException, PSDataServiceException {
    FolderTarget target = new FolderTarget();
    target.site = site;
    target.path = path;
    target.folderName = folderName;

    target.fullPath = generateFullSitePath(site, path, folderName);

    // Handle sites pointed at folders that don't match site name
    target.fullPath = PSPathUtils.fixSiteFolderPath(siteDataService, target.fullPath);

    target.pathUtilsPath = StringUtils.substringAfter(target.fullPath, "/");

    try {

      target.pathItem = pathService.find(target.pathUtilsPath);

    } catch (PSPathNotFoundServiceException e) {
      // Check if this is an external link
      String extLinkPath =
          generateFullSitePath(site, path, EXTERNAL_SECTION_NAME_PREFIX + folderName);

      target.pathUtilsPath = StringUtils.substringAfter(target.fullPath, "/");

    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new BackendException(e);
    }
    return target;
  }

  private IPSItemSummary loadFolderSummary(PSPathItem pathItem, String folderGuid)
      throws BackendException, PSDataServiceException {
    try {
      if (folderGuid == null) {
        return folderHelper.findFolder(pathItem.getFolderPath());
      }
      return folderHelper.findItemById(folderGuid);
    } catch (Exception e) {
      throw new FolderNotFoundException();
    }
  }

  private PSFolderProperties loadFolderProperties(String summaryId) throws BackendException {
    try {
      return folderHelper.findFolderProperties(summaryId);
    } catch (PSValidationException e) {
      throw new BackendException(e);
    }
  }

  private void applyFolderWorkflow(Folder folder, PSFolderProperties folderProperties) {
    int wfid = folderProperties.getWorkflowId();
    if (wfid > 0) {
      PSWorkflow wf = loadWorkflow(wfid);
      // Invalid Workflow
      folder.setWorkflow(wf.getName());
    } else {
      folder.setWorkflow("[default]");
    }
  }

  private void checkAPIPermission() throws PSDataServiceException {
    if (!userService.isAdminUser(userService.getCurrentUser().getName())) {
      throw new NotAuthorizedException();
    }
  }

  private void extractSubPagesFolders(
      URI baseUri, PSPathItem pathItem, String pathUtilsPath, Folder folder)
      throws IPSPathService.PSPathServiceException, PSDataServiceException {
    List<LinkRef> folderChildren = new ArrayList<>();
    folder.setSubfolders(folderChildren);
    List<LinkRef> folderPages = new ArrayList<>();
    List<LinkRef> folderAssets = new ArrayList<>();

    List<String> existingFolders = new ArrayList<>();
    if (folder.getSubsections() != null) {
      for (SectionLinkRef section : folder.getSubsections()) {
        existingFolders.add(section.getName());
      }
    }
    folder.setPages(folderPages);
    folder.setAssets(folderAssets);

    if (!pathItem.isLeaf()) {
      List<PSPathItem> children = pathService.findChildren(pathUtilsPath);

      for (PSPathItem child : children) {
        if (child.isFolder()) {
          String name = child.getName();
          // We do not include sections in list of subfolders
          if (!existingFolders.contains(name)) {
            // Generate LinkRef from folder path.
            LinkRef subfolder = new LinkRef();
            subfolder.setName(name);
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
            // same as #6257/#8113/#8153) — pathUtilsPath is a CMS repository logical path.
            UrlParts parts = new UrlParts(pathUtilsPath + "/" + name);
            URI folderUri =
                Folder.getFolderURI(baseUri, parts.getSite(), parts.getPath(), parts.getName());

            subfolder.setHref(folderUri.toASCIIString());
            folderChildren.add(subfolder);
          }
        } else if (child.isPage()) {
          String name = child.getName();
          // Generate LinkRef from folder path.
          LinkRef page = new LinkRef();
          page.setName(name);
          UrlParts parts = new UrlParts(pathUtilsPath);

          URI pageUri = Page.getPageUri(baseUri, parts.getSite(), parts.getPath(), parts.getName());

          page.setHref(pageUri.toASCIIString());
          folderPages.add(page);
        } else if (!child.getType().equalsIgnoreCase("NavOn")) {
          String name = child.getName();
          // Generate LinkRef from folder path.
          LinkRef asset = new LinkRef();
          asset.setName(name);
          UrlParts parts = new UrlParts(pathUtilsPath);

          URI assetUri =
              Page.getPageUri(baseUri, parts.getSite(), parts.getPath(), parts.getName());

          asset.setHref(assetUri.toASCIIString());
          folderAssets.add(asset);
        }
      }
    }
  }

  private void extractSecurityInfo(Folder folder, PSFolderProperties folderProperties)
      throws BackendException {
    PSFolderPermission permissions = folderProperties.getPermission();
    Access accessLevel = permissions.getAccessLevel();
    folder.setAccessLevel(accessLevel.toString());

    if (accessLevel.equals(Access.READ)) {
      List<String> editUsers = new ArrayList<>();
      folder.setEditUsers(editUsers);
      if (permissions.getWritePrincipals() != null) {
        for (Principal principal : permissions.getWritePrincipals()) {
          if (!principal.getType().equals(PrincipalType.USER)) {
            throw new BackendException("Currently only support User type");
          }

          editUsers.add(principal.getName());
        }
      }
    }
  }

  private void extractSectionInfo(
      URI baseUri, String fullPath, Folder folder, PSSectionTypeEnum sectionType)
      throws PSDataServiceException {
    PSComponentSummary navSummary = navSrv.findNavSummary(fullPath);
    if (navSummary != null) {
      PSLegacyGuid id = new PSLegacyGuid(navSummary.getCurrentLocator());
      // normalize id, remove revision
      PSLocator loc = idMapper.getLocator(id);
      loc.setRevision(-1);
      PSSiteSection section = sectionService.load(idMapper.getString(loc));

      SectionInfo sectionInfo = new SectionInfo();
      folder.setSectionInfo(sectionInfo);
      sectionInfo.setNavClass(ApiUtils.orNull(section.getCssClassNames()));
      sectionInfo.setTargetWindow(section.getTarget().name());
      sectionInfo.setDisplayTitle(section.getTitle());

      if (sectionType == PSSectionTypeEnum.section) {
        List<SectionLinkRef> sectionChildren = new ArrayList<>();
        folder.setSubsections(sectionChildren);
        List<PSSiteSection> childSections = sectionService.loadChildSections(section);

        if (!childSections.isEmpty()) {

          for (PSSiteSection subSection : childSections) {

            SectionLinkRef sectionLink = new SectionLinkRef();
            sectionChildren.add(sectionLink);
            sectionLink.setType(subSection.getSectionType().name());

            sectionLink.setName(
                StringUtils.remove(
                    StringUtils.substringAfterLast(subSection.getFolderPath(), "/"),
                    EXTERNAL_SECTION_NAME_PREFIX));

            String subSectionfolder = subSection.getFolderPath();
            UrlParts parts = new UrlParts(subSectionfolder);
            URI folderUri =
                Folder.getFolderURI(baseUri, parts.getSite(), parts.getPath(), parts.getName());

            sectionLink.setHref(
                StringUtils.remove(folderUri.toASCIIString(), EXTERNAL_SECTION_NAME_PREFIX));
          }
        }

        IPSGuid landingPageId = navSrv.getLandingPageFromNavnode(id);
        if (landingPageId != null) {
          PSPage landingPage = pageService.find(idMapper.getString(landingPageId));
          String landingTemplateId = landingPage.getTemplateId();
          PSTemplateSummary template = templateService.find(landingTemplateId);
          String templateName = template.getName();

          sectionInfo.setTemplateName(templateName);
          String landingPagePath =
              joinLogicalPath(landingPage.getFolderPath(), landingPage.getName());
          LinkRef linkRef = new LinkRef();
          linkRef.setName(landingPage.getName());

          UrlParts parts = new UrlParts(landingPagePath);

          URI pageUri = Page.getPageUri(baseUri, parts.getSite(), parts.getPath(), parts.getName());
          linkRef.setHref(pageUri.toASCIIString());
          sectionInfo.setLandingPage(linkRef);
        }
      } else if (sectionType == PSSectionTypeEnum.externallink) {
        sectionInfo.setType(sectionType.name());
        sectionInfo.setExternalLinkUrl(section.getExternalLinkUrl());
      }
    }
  }

  private PSWorkflow loadWorkflow(int workflowId) {
    IPSGuid id = new PSGuid(PSTypeEnum.WORKFLOW, workflowId);
    IPSWorkflowService srv = PSWorkflowServiceLocator.getWorkflowService();
    return srv.loadWorkflow(id);
  }

  private int workflowIdByName(String wfName) {
    IPSWorkflowService srv = PSWorkflowServiceLocator.getWorkflowService();
    List<PSObjectSummary> summary = srv.findWorkflowSummariesByName(wfName);
    return (summary == null || summary.isEmpty()) ? -1 : summary.get(0).getGUID().getUUID();
  }

  @Override
  public Folder updateFolder(URI baseUri, Folder folder) throws BackendException {
    try {
      checkAPIPermission();

      String baseName = folder.getName();
      String baseSite = folder.getSiteName();
      String basePath = folder.getPath();
      Folder existingFolder = null;
      boolean newFolder = false;
      boolean byId =
          StringUtils.isNotEmpty(folder.getId())
              && folder.getSiteName() == null
              && folder.getPath() == null
              && folder.getName() == null;
      try {
        if (byId) {

          existingFolder = getFolder(baseUri, folder.getId());
        } else {
          existingFolder =
              getFolder(baseUri, folder.getSiteName(), folder.getPath(), folder.getName());
        }
      } catch (FolderNotFoundException | BackendException e) {
        newFolder = true;
        if (StringUtils.isEmpty(folder.getPath()) && StringUtils.isEmpty(folder.getName()))
          throw new BackendException(
              "Trying to create site root folder.  Create site first : " + folder.getSiteName());
      }

      if (!byId && existingFolder == null && folder.getId() != null) {
        // If id is passed into update and it looks as if the item does not
        // already exist, we are probably trying to update a purged item, or
        // the id is from a different item.
        throw new FolderNotFoundException();
      }

      if (existingFolder != null
          && folder.getId() != null
          && existingFolder.getId() != null
          && !existingFolder.getId().equals(folder.getId()))
        throw new BackendException(
            "Id "
                + folder.getId()
                + " passed into update but Id does not match item referenced by site and path "
                + existingFolder.getId());

      if (newFolder) {
        String folderId = createNewFolder(baseUri, folder);
        folder = getFolder(baseUri, folderId);

      } else {
        folder = modifyExistingFolder(baseUri, existingFolder, folder);
      }
      if ("".equalsIgnoreCase(folder.getName())) {
        folder.setName(baseName);
        folder.setSiteName(baseSite);
        folder.setPath(basePath);
      }

      return folder;
    } catch (PSDataServiceException | IPSPathService.PSPathServiceException e) {
      throw new BackendException(e);
    }
  }

  private Folder modifyExistingFolder(URI baseUri, Folder existingFolder, Folder folder)
      throws IPSPathService.PSPathServiceException, PSDataServiceException, BackendException {

    String realName = folder.getName();
    SectionInfo existingSec = existingFolder.getSectionInfo();
    if (existingSec != null) {
      String existingType = existingSec.getType();
      if (existingType != null
          && existingType.equalsIgnoreCase(PSSectionTypeEnum.externallink.name())) {
        realName = EXTERNAL_SECTION_NAME_PREFIX + realName;
      }
    }
    PSPathItem pathItem = null;
    String fullPath = null;
    String pathUtilsPath = null;
    UrlParts folderSections = null;

    try {
      PSLocator loc = idMapper.getLocator(existingFolder.getId());
      loc.setRevision(-1);
      pathItem = folderHelper.findItemById(idMapper.getString(loc));
    } catch (IPSDataService.DataServiceLoadException
        | PSValidationException
        | PSNotFoundException e) {
      throw new FolderNotFoundException(e);
    }

    pathUtilsPath = pathItem.getFolderPath();
    if (pathUtilsPath == null && CollectionUtils.isNotEmpty(pathItem.getFolderPaths())) {
      fullPath = joinLogicalPath(pathItem.getFolderPaths().get(0), pathItem.getName());
      pathUtilsPath = StringUtils.substringAfter(fullPath, "/");
    } else {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
      // same as #6257/#8113/#8153) — leading '/' normalizes the CMS repository logical path.
      if (pathUtilsPath != null && !pathUtilsPath.startsWith("//")) fullPath = "/" + pathUtilsPath;
      else fullPath = pathUtilsPath;
    }

    folderSections = new UrlParts(fullPath);

    if (folder.getRecentUsers() != null && !folder.getRecentUsers().isEmpty()) {
      updateRecentUsers(fullPath, folder.getRecentUsers());
    }

    updateFolderProperties(folder, pathItem.getId(), existingFolder);

    // Skip the section stuff for Asset folders.
    if (!"Assets".equals(folder.getSiteName())) {
      SectionInfo reqSection = folder.getSectionInfo();
      SectionInfo currSection = existingFolder.getSectionInfo();
      if (reqSection != null && currSection == null) {
        convertFolderToSection(
            folderSections.getUrl(), folder.getName(), folder.getSiteName(), reqSection);
      }

      updateLandingPage(folder, existingFolder, folderSections.getUrl());

      updateSectionInfo(folder, folderSections.getUrl(), existingFolder);

      reorderSiteSection(baseUri, existingFolder.getId(), folder, existingFolder);
    }

    return existingFolder;
  }

  /***
   * Adds this folder to the recent list for the list of user names.
   * @param folderPath
   * @param userNames
   */
  private void updateRecentUsers(String folderPath, List<String> userNames) {

    if (folderPath.startsWith("//")) folderPath = folderPath.substring(1);
    folderPath = folderPath.replace("/Folders/$System$", "");

    for (String u : userNames) {
      try {
        if (folderPath.startsWith("/Assets/"))
          recentService.addRecentAssetFolderByUser(u, folderPath);
        else if (folderPath.startsWith("/Sites/")) {
          recentService.addRecentSiteFolderByUser(u, folderPath);
        } else {
          recentService.addRecentSiteFolderByUser(u, "/Sites/" + folderPath);
        }
      } catch (Exception e) {
        log.warn("Error adding " + "/Sites/{} to the Recent list for user {}", folderPath, u);
      }
    }
  }

  private void updateLandingPage(Folder folder, Folder existingFolder, String folderPath)
      throws IPSPathService.PSPathServiceException, PSDataServiceException, BackendException {
    SectionInfo reqSectionInfo = folder.getSectionInfo();
    SectionInfo currSectionInfo = existingFolder.getSectionInfo();

    if (reqSectionInfo != null && currSectionInfo != null) {
      LinkRef reqLanding = reqSectionInfo.getLandingPage();
      LinkRef existingLanding = currSectionInfo.getLandingPage();

      String reqName = reqLanding == null ? null : reqLanding.getName();
      String existingName = existingLanding == null ? null : existingLanding.getName();

      if (reqName != null && !reqName.equals(existingName)) {
        // get child folders
        boolean foundPage = false;
        List<LinkRef> existingPages = existingFolder.getPages();
        for (LinkRef page : existingPages == null ? List.<LinkRef>of() : existingPages) {
          if (reqName.equals(page.getName())) {
            foundPage = true;
            break;
          }
        }

        PSComponentSummary navSummary = navSrv.findNavSummary(folderPath);
        PSLegacyGuid sectionId = new PSLegacyGuid(navSummary.getCurrentLocator());
        PSItemStatus navonStatus = prepareForEdit(sectionId, false);

        if (foundPage) {
          PSPathItem pathItem =
              pathService.find(StringUtils.substring(joinLogicalPath(folderPath, reqName), 1));
          navSrv.addLandingPageToNavnode(
              idMapper.getGuid(pathItem.getId()), sectionId, asmBridge.getDispatchTemplate());
        } else {
          IPSGuid landingPageId = navSrv.getLandingPageFromNavnode(sectionId);
          PSItemStatus itemStatus = prepareForEdit(landingPageId, true);
          PSPage landingPage = pageDao.find(idMapper.getString(landingPageId));
          landingPage.setName(reqName);
          pageService.save(landingPage);
          releaseFromEdit(itemStatus);
        }
        releaseFromEdit(navonStatus);
      }
    }
  }

  private void updateSectionInfo(Folder folder, String folderUrl, Folder existingFolder)
      throws PSDataServiceException {
    PSComponentSummary navSummary = navSrv.findNavSummary(folderUrl);
    if (navSummary != null) {
      PSLegacyGuid id = new PSLegacyGuid(navSummary.getCurrentLocator());
      PSLocator loc = new PSLocator(id.getUUID(), -1);
      String normId = idMapper.getString(loc);

      PSSiteSection currentSection = sectionService.load(idMapper.getString(id));

      PSFolderProperties folderProps =
          folderHelper.findFolderProperties(existingFolder.getId());

      // Blog navons carry the same SectionInfo fields as regular sections (#8444);
      // PSSiteSectionService.update does not overwrite no_type, so blog type is preserved.
      if (currentSection.getSectionType() == PSSectionTypeEnum.section
          || currentSection.getSectionType() == PSSectionTypeEnum.blog) {
        PSSiteSectionProperties req = new PSSiteSectionProperties();

        req.setId(normId);
        req.setAllowAccessTo(ApiUtils.orNull(currentSection.getAllowAccessTo()));
        req.setCssClassNames(ApiUtils.orNull(currentSection.getCssClassNames()));
        req.setFolderName(folderProps.getName());
        req.setFolderPermission(folderProps.getPermission());
        req.setRequiresLogin(currentSection.isRequiresLogin());
        req.setTarget(currentSection.getTarget());
        req.setTitle(currentSection.getTitle());

        SectionInfo toSection = folder.getSectionInfo();
        if (toSection != null) {
          if (toSection.getDisplayTitle() != null) {
            req.setTitle(toSection.getDisplayTitle());
          }

          if (toSection.getNavClass() != null) {
            req.setCssClassNames(toSection.getNavClass());
          }

          if (toSection.getTargetWindow() != null) {
            req.setTarget(PSSectionTargetEnum.valueOf(toSection.getTargetWindow()));
          }
        }
        // update landing page
        // no update template

        sectionService.update(req);
      } else if (currentSection.getSectionType() == PSSectionTypeEnum.externallink) {
        PSCreateExternalLinkSection req = new PSCreateExternalLinkSection();
        req.setCssClassNames(ApiUtils.orNull(currentSection.getCssClassNames()));
        req.setExternalUrl(currentSection.getExternalLinkUrl());
        req.setFolderPath(currentSection.getFolderPath());
        req.setLinkTitle(currentSection.getTitle());
        req.setSectionType(PSSectionTypeEnum.externallink);
        PSSectionTargetEnum target =
            (currentSection.getTarget() == null)
                ? PSSectionTargetEnum._self
                : currentSection.getTarget();
        req.setTarget(target);

        SectionInfo toSection = folder.getSectionInfo();
        if (toSection != null) {
          if (toSection.getDisplayTitle() != null) req.setLinkTitle(toSection.getDisplayTitle());

          if (toSection.getNavClass() != null) req.setCssClassNames(toSection.getNavClass());

          if (toSection.getTargetWindow() != null) {
            req.setTarget(PSSectionTargetEnum.valueOf(toSection.getTargetWindow()));
          }

          if (toSection.getExternalLinkUrl() != null) {
            req.setExternalUrl(toSection.getExternalLinkUrl());
          }
        }

        sectionService.updateExternalLink(normId, req);
      }
    }
  }

  private void convertFolderToSection(
      String folderPath, String folderName, String siteName, SectionInfo sectionInfo)
      throws PSDataServiceException, IPSPathService.PSPathServiceException, BackendException {

    folderPath = folderPath.startsWith("//") ? StringUtils.substring(folderPath, 1) : folderPath;
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
    // same as #6257/#8113/#8153) — folderPath is a CMS repository logical path.
    String parentFolderPath = StringUtils.substringBeforeLast(folderPath, "/" + folderName);

    String name = "index.html";
    LinkRef landOpt = sectionInfo.getLandingPage();
    // compute landing name and if available override default
    String landingName = landOpt == null ? null : landOpt.getName();
    if (landingName != null) {
      name = landingName;
    }
    // CMS-3210 - NC
    boolean exists = checkIfPageExists(joinLogicalPath(folderPath, name));

    String templateId = getTemplateIdForName(sectionInfo.getTemplateName(), siteName);

    if (!exists) {
      PSPage page = new PSPage();
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
      // same as #6257/#8113/#8153) — PSPage folderPath is a CMS repository logical path.
      page.setFolderPath("/" + folderPath);

      String title =
          StringUtils.defaultString(sectionInfo.getDisplayTitle(), folderName);

      page.setName(name);
      page.setTitle(title);
      page.setTemplateId(templateId);
      page.setLinkTitle(title);

      pageDaoHelper.setWorkflowAccordingToParentFolder(page);

      page = pageDao.save(page);
    }

    PSCreateSectionFromFolderRequest req = new PSCreateSectionFromFolderRequest();

    // Check if parent of this folder is a section.
    req.setPageName(name);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
    // same as #6257/#8113/#8153) — section request paths are CMS repository logical paths.
    req.setParentFolderPath("/" + parentFolderPath);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
    // same as #6257/#8113/#8153) — section request paths are CMS repository logical paths.
    req.setSourceFolderPath("/" + folderPath);

    sectionService.createSectionFromFolder(req);
  }

  private String getTemplateIdForName(String templateName, String siteName)
      throws BackendException, IPSDataService.DataServiceLoadException, PSValidationException {
    IPSGuid template = null;
    if (templateName == null) {
      throw new BackendException("templateName is required");
    }

    template = templateService.findUserTemplateIdByName(templateName, siteName);

    return idMapper.getString(template);
  }

  private boolean checkIfPageExists(String folderPath)
      throws IPSPathService.PSPathServiceException, PSDataServiceException {
    PSPathItem pathItem = null;
    try {
      pathItem = pathService.find(folderPath);
      if (pathItem != null) return true;

    } catch (PSPathNotFoundServiceException e) {
      // Not an error we want to create if not found.
    }
    return false;
  }

  private void reorderSiteSection(URI baseUri, String id, Folder folder, Folder existingFolder)
      throws PSDataServiceException, IPSPathService.PSPathServiceException, BackendException {
    List<String> existingSubSections = new ArrayList<>();
    List<String> requestedSubSections = new ArrayList<>();

    if (folder.getSubsections() != null) {
      if (folder.getSectionInfo() == null && existingFolder.getSectionInfo() == null)
        throw new BackendException("non-section folders cannot have subsections");
      String nameCheck = null;
      for (SectionLinkRef subsection : folder.getSubsections()) {
        String secName = subsection.getName();
        String secHref = subsection.getHref();
        if (PSSectionTypeEnum.sectionlink.name().equals(subsection.getType()))
          nameCheck = secName + "-" + secHref;
        else nameCheck = secName;

        if (requestedSubSections.contains(nameCheck))
          throw new BackendException(
              "Cannot specify more than one subsection with the same name, other than sectionlinks"
                  + " which must have unique name and href");

        requestedSubSections.add(nameCheck);
      }

      if (existingFolder.getSubsections() != null) {

        for (SectionLinkRef subsection : existingFolder.getSubsections()) {
          String secName = subsection.getName();
          String secHref = subsection.getHref();
          if (PSSectionTypeEnum.sectionlink.name().equals(subsection.getType()))
            nameCheck = secName + "-" + secHref;
          else nameCheck = secName;

          existingSubSections.add(nameCheck);
        }
      }

      Collection<String> subSectionsToCreate = new ArrayList<>(requestedSubSections);
      subSectionsToCreate.removeAll(existingSubSections);

      for (String createName : subSectionsToCreate) {
        for (SectionLinkRef subsection : folder.getSubsections()) {
          String nameVal = subsection.getName();
          String hrefVal = subsection.getHref();
          if (nameVal.equals(createName)
              || (PSSectionTypeEnum.sectionlink.name().equals(subsection.getType())
                  && createName.equals(nameVal + "-" + hrefVal))) {
            createSubSection(
                baseUri, existingFolder, folder, nameVal, subsection.getType(), hrefVal);
          }
        }
      }

      existingSubSections.addAll(subSectionsToCreate);

      reorderSubSections(baseUri, folder, existingFolder);
    }
  }

  /**
   * Applies the requested subsection order through the managed-navigation service. Children are
   * matched by the same key used to de-duplicate the request (name, plus href for section links)
   * and moved to their requested position with {@link IPSManagedNavService#moveNavon} under the
   * parent section navon. Missing children or a folder without a navon are left untouched.
   */
  private void reorderSubSections(URI baseUri, Folder folder, Folder existingFolder)
      throws PSDataServiceException {
    List<SectionLinkRef> requested = folder.getSubsections();
    if (requested == null || requested.isEmpty()) {
      return;
    }
    String parentFolderUrl =
        new UrlParts(
                existingFolder.getSiteName(), existingFolder.getPath(), existingFolder.getName())
            .getUrl();
    String parentNavId = getNavGuidByPath(parentFolderUrl);
    if (parentNavId == null) {
      return;
    }
    IPSGuid parentNavGuid = idMapper.getGuid(parentNavId);
    PSSiteSection parentSection = sectionService.load(parentNavId);
    if (parentSection == null) {
      return;
    }
    List<PSSiteSection> children = sectionService.loadChildSections(parentSection);
    if (children == null || children.isEmpty()) {
      return;
    }
    List<PSSiteSection> current = new ArrayList<>(children);
    int position = 0;
    for (SectionLinkRef ref : requested) {
      if (ref == null || position >= current.size()) {
        continue;
      }
      String key = requestedSubSectionKey(ref);
      int currentIndex = findChildSectionByKey(baseUri, current, key, position);
      if (currentIndex < 0) {
        continue;
      }
      PSSiteSection child = current.remove(currentIndex);
      if (currentIndex != position) {
        String childId = child.getId();
        if (childId != null) {
          navSrv.moveNavon(idMapper.getGuid(childId), parentNavGuid, parentNavGuid, position);
        }
      }
      current.add(position, child);
      position++;
    }
  }

  private static String requestedSubSectionKey(SectionLinkRef ref) {
    String type = ref.getType();
    if (StringUtils.isBlank(type)) {
      type = PSSectionTypeEnum.section.name();
    }
    if (PSSectionTypeEnum.sectionlink.name().equalsIgnoreCase(type)) {
      return ref.getName() + "-" + ref.getHref();
    }
    return ref.getName();
  }

  private int findChildSectionByKey(
      URI baseUri, List<PSSiteSection> children, String key, int fromIndex) {
    for (int i = fromIndex; i < children.size(); i++) {
      if (key != null && key.equals(childSubSectionKey(baseUri, children.get(i)))) {
        return i;
      }
    }
    return -1;
  }

  private static String childSubSectionKey(URI baseUri, PSSiteSection child) {
    if (child == null) {
      return null;
    }
    String folderPath = child.getFolderPath();
    String name =
        StringUtils.remove(
            StringUtils.substringAfterLast(StringUtils.defaultString(folderPath), "/"),
            EXTERNAL_SECTION_NAME_PREFIX);
    PSSectionTypeEnum type = child.getSectionType();
    if (type == PSSectionTypeEnum.sectionlink && StringUtils.isNotBlank(folderPath)) {
      UrlParts parts = new UrlParts(folderPath);
      String href =
          StringUtils.remove(
              Folder.getFolderURI(baseUri, parts.getSite(), parts.getPath(), parts.getName())
                  .toASCIIString(),
              EXTERNAL_SECTION_NAME_PREFIX);
      return name + "-" + href;
    }
    return name;
  }

  private String createNewFolder(URI baseUri, Folder folder)
      throws PSDataServiceException, IPSPathService.PSPathServiceException, BackendException {

    UrlParts fullUrl = new UrlParts(folder.getSiteName(), folder.getPath(), folder.getName());
    UrlParts parentUrl = new UrlParts(folder.getSiteName(), folder.getPath(), "");

    PSPathItem newFolder = null;

    // Create a folder with a section.
    if (!"Assets".equals(folder.getSiteName()) && folder.getSectionInfo() != null) {
      newFolder = createNewSection(folder, parentUrl);
    } else
    // Create a regular folder
    {

      // Will create all ancestor folders that do no already exist.
      newFolder = pathService.addFolder(fullUrl.getUrl());
    }

    if (folder.getRecentUsers() != null && !folder.getRecentUsers().isEmpty()) {
      updateRecentUsers(fullUrl.getUrl(), folder.getRecentUsers());
    }
    updateFolderProperties(folder, newFolder.getId(), null);

    // create subsections
    if (!"Assets".equals(folder.getSiteName())) createSubSections(baseUri, folder, folder);

    return newFolder.getId();
  }

  private void updateFolderProperties(Folder folder, String folderId, Folder existingFolder)
      throws PSValidationException {

    // Folder properties for workflow
    PSFolderProperties folderProperties = folderHelper.findFolderProperties(folderId);

    boolean changedProperties = updatePermissions(folder, folderProperties, existingFolder);
    changedProperties |= updateWorkflow(folder, folderProperties);

    if (changedProperties) folderHelper.saveFolderProperties(folderProperties);
  }

  private void createSubSections(URI baseUri, Folder existingFolder, Folder folder)
      throws BackendException, PSDataServiceException, IPSPathService.PSPathServiceException {

    if (folder.getSubsections() != null) {
      if (folder.getSectionInfo() == null)
        throw new BackendException("non-section folders cannot have subsections");

      for (SectionLinkRef subSection : folder.getSubsections()) {
        String name = subSection.getName();
        createSubSection(
            baseUri,
            existingFolder,
            folder,
            name,
            subSection.getType(),
            subSection.getHref());
      }
    }
  }

  private void createSubSection(
      URI baseUri, Folder existingFolder, Folder folder, String name, String type, String extUrl)
      throws PSDataServiceException, BackendException, IPSPathService.PSPathServiceException {
    notNull(folder);
    notNull(existingFolder);

    String resolvedType = type == null ? PSSectionTypeEnum.section.name() : type;

    if (!resolvedType.equalsIgnoreCase(PSSectionTypeEnum.sectionlink.name())) {
      Folder subFolder = buildSubSectionFolder(folder, existingFolder, name, resolvedType, extUrl);
      createNewFolder(baseUri, subFolder);
    } else {
      // Deal with section links;
      createSubSectionLink(folder, extUrl);
    }
  }

  private Folder buildSubSectionFolder(
      Folder folder, Folder existingFolder, String name, String type, String extUrl) {
    Folder subFolder = new Folder();
    subFolder.setSiteName(folder.getSiteName());
    subFolder.setPath(joinLogicalPath(folder.getPath(), folder.getName()));
    subFolder.setName(name);

    String wf = resolveSubSectionWorkflow(folder, existingFolder);
    if (wf != null) {
      subFolder.setWorkflow(wf);
    }

    SectionInfo subSectionInfo = new SectionInfo();
    subFolder.setSectionInfo(subSectionInfo);

    subSectionInfo.setType(type);
    if (type.equalsIgnoreCase(PSSectionTypeEnum.externallink.name())) {
      subSectionInfo.setExternalLinkUrl(extUrl);
    }
    subSectionInfo.setDisplayTitle(name);
    subSectionInfo.setTemplateName(resolveSubSectionTemplateName(folder, existingFolder));
    return subFolder;
  }

  private String resolveSubSectionWorkflow(Folder folder, Folder existingFolder) {
    String wf = folder.getWorkflow();
    if (wf != null) {
      return wf;
    }
    if (existingFolder != null) {
      wf = existingFolder.getWorkflow();
      if (wf != null) {
        return wf;
      }
    }
    return null;
  }

  private String resolveSubSectionTemplateName(Folder folder, Folder existingFolder) {
    SectionInfo folderSection = folder.getSectionInfo();
    if (folderSection != null && folderSection.getTemplateName() != null) {
      return folderSection.getTemplateName();
    }
    if (existingFolder.getSectionInfo() != null
        && existingFolder.getSectionInfo().getTemplateName() != null) {
      return existingFolder.getSectionInfo().getTemplateName();
    }
    return null;
  }

  private void createSubSectionLink(Folder folder, String extUrl) throws BackendException {
    String path = "//Sites/" + StringUtils.substringAfter(extUrl, "by-path/");

    String toGuid = getNavGuidByPath(path);
    if (toGuid == null) {
      throw new BackendException(
          "Cannot create section link to section that does not yet exist " + path);
    }
    UrlParts fromFolder = new UrlParts(folder.getSiteName(), folder.getPath(), folder.getName());
    String fromGuid = getNavGuidByPath(fromFolder.getUrl());
    sectionService.createSectionLink(toGuid, fromGuid);
  }

  private String getNavGuidByPath(String path) {
    String guid = null;
    PSComponentSummary navSummary = navSrv.findNavSummary(path);
    if (navSummary != null) {
      PSLegacyGuid id = new PSLegacyGuid(navSummary.getCurrentLocator());
      // normalize id, remove revision
      PSLocator loc = idMapper.getLocator(id);
      loc.setRevision(-1);

      guid = idMapper.getString(loc);
    }
    return guid;
  }

  private PSPathItem createNewSection(Folder folder, UrlParts parentUrl)
      throws BackendException, PSDataServiceException, IPSPathService.PSPathServiceException {
    PSPathItem newFolder = null;

    String parentFolderUrl = parentUrl.getUrl();
    PSComponentSummary parentSummary = null;
    try {
      parentSummary = navSrv.findNavSummary(parentFolderUrl);
    } catch (PSNavException e) {
      // Cannot find folder
    }

    if (parentSummary == null) {
      throw new BackendException(
          "can only create section folders that are child folders of other sections.");
    }

    SectionInfo section = folder.getSectionInfo();
    PSSiteSection newSection = null;
    String sectionType = section == null ? null : section.getType();
    if (sectionType != null
        && sectionType.equalsIgnoreCase(PSSectionTypeEnum.externallink.name())) {
      PSCreateExternalLinkSection req = new PSCreateExternalLinkSection();
      req.setCssClassNames(section == null ? null : section.getNavClass());
      req.setExternalUrl(section == null ? null : section.getExternalLinkUrl());
      req.setFolderPath(parentFolderUrl);
      req.setLinkTitle(section == null ? null : section.getDisplayTitle());
      req.setSectionType(PSSectionTypeEnum.externallink);
      String targetWindow = section == null ? null : section.getTargetWindow();
      PSSectionTargetEnum target =
          (targetWindow == null)
              ? PSSectionTargetEnum._self
              : PSSectionTargetEnum.valueOf(targetWindow);
      req.setTarget(target);
      newSection = sectionService.createExternalLinkSection(req);

    } else if (sectionType == null
        || sectionType.equalsIgnoreCase(PSSectionTypeEnum.section.name())) {
      PSCreateSiteSection request = new PSCreateSiteSection();
      request.setCopyTemplates(false);

      request.setFolderPath(parentFolderUrl);

      // get specified landing page name or use index if does not exist.
      LinkRef landing = section == null ? null : section.getLandingPage();
      String landingName = landing == null ? null : landing.getName();
      if (landingName != null) {
        request.setPageName(landingName);
      } else {
        request.setPageName("index.html");
      }
      String displayTitle = section == null ? null : section.getDisplayTitle();
      if (displayTitle == null) {
        displayTitle = folder.getName();
      }

      request.setPageLinkTitle(displayTitle);
      request.setPageTitle(displayTitle);
      request.setPageUrlIdentifier(folder.getName());
      request.setSectionType(PSSectionTypeEnum.section);
      IPSGuid template = null;

      if (section == null || section.getTemplateName() == null) {
        throw new BackendException("templateName is required for section");
      }
      try {
        template =
            templateService.findUserTemplateIdByName(
                section.getTemplateName(), folder.getSiteName());
      } catch (PSParametersValidationException | IPSDataService.DataServiceLoadException e) {
        throw new BackendException("Cannot find template " + section.getTemplateName());
      }

      request.setTemplateId(idMapper.getString(template));

      newSection = sectionService.create(request);
    }
    if (newSection != null) {
      newFolder = pathService.find(StringUtils.substring(newSection.getFolderPath(), 1));
    }
    return newFolder;
  }

  private boolean updateWorkflow(Folder folder, PSFolderProperties folderProperties) {
    String requestWorkflow = folder.getWorkflow();
    if (requestWorkflow != null) {
      int wfid;
      if (requestWorkflow.equalsIgnoreCase("[default]")) {
        // Real strange code, wf is removed by passing this.
        wfid = Integer.MIN_VALUE;
      } else {
        wfid = workflowIdByName(requestWorkflow);
      }

      if (wfid != folderProperties.getWorkflowId()) {
        folderProperties.setWorkflowId(wfid);
        return true;
      }
    }
    return false;
  }

  private boolean updatePermissions(
      Folder folder, PSFolderProperties folderProperties, Folder existingFolder) {
    boolean changed = false;
    PSFolderPermission permission = folderProperties.getPermission();
    Access accessLevel = permission.getAccessLevel();

    boolean isSection =
        (existingFolder != null && existingFolder.getSectionInfo() != null)
            || folder.getSectionInfo() != null;

    // Need to change to write if we are converting to a section and the
    // original access level was ADMIN

    if (existingFolder != null
        && isSection
        && existingFolder.getSectionInfo() == null
        && "ADMIN".equals(existingFolder.getAccessLevel())) {
      folder.setAccessLevel("WRITE");
      changed = true;
    }

    // FB: EC_UNRELATED_TYPES NC 1-16-16
    if (folder.getAccessLevel() != null && !folder.getAccessLevel().equals(accessLevel.name())) {
      // default for section is write, does not allow admin. default for
      // non section is admin. Unknown will be set to correct default
      String level = folder.getAccessLevel();
      if (isSection) {
        if (!(level.equals("READ") || level.equals("WRITE"))) {
          level = "WRITE";
        }
      } else {
        if (!(level.equals("READ") || level.equals("WRITE") || level.equals("ADMIN")))
          level = "ADMIN";
      }
      permission.setAccessLevel(Access.valueOf(level));
      changed = true;
    }

    Collection<String> editUsers = folder.getEditUsers();
    if (editUsers != null) {
      List<String> serverUsers = new ArrayList<>();
      List<Principal> writePrincipals = permission.getWritePrincipals();

      if (writePrincipals == null) writePrincipals = new ArrayList<>();

      if (writePrincipals.size() > 0) {
        for (Principal principal : writePrincipals) {
          if (principal.getType().equals(PrincipalType.USER)) serverUsers.add(principal.getName());
        }
      }
      if (!CollectionUtils.isEqualCollection(editUsers, serverUsers)) {

        changed = true;
        writePrincipals.clear();
        for (String user : editUsers) {
          Principal p = new Principal();
          p.setName(user);
          p.setType(PrincipalType.USER);
          writePrincipals.add(p);
        }
        permission.setWritePrincipals(writePrincipals);

        // Clear any Read principals as CM1 doesn't support them in the UI, remove this if that
        // feature is ever enabled.
        permission.setReadPrincipals(new ArrayList<>());
      }
    }
    folderProperties.setPermission(permission);
    return changed;
  }

  protected String generateFullSitePath(String siteName, String path, String name) {
    StringBuilder sb = new StringBuilder();
    if (StringUtils.isNotEmpty(siteName) && !siteName.equals(FolderAdaptor.ASSETS)) {
      sb.append("//Sites/").append(siteName);
    } else {
      sb.append("//Assets");
    }
    if (StringUtils.isNotEmpty(path)) sb.append("/").append(path);
    if (StringUtils.isNotEmpty(name)) sb.append("/").append(name);
    return sb.toString();
  }

  private void releaseFromEdit(PSItemStatus itemStatus) {
    contentService.releaseFromEdit(itemStatus, false);
  }

  private PSItemStatus prepareForEdit(IPSGuid id, boolean isPage) throws BackendException {
    try {
      return contentService.prepareForEdit(id);
    } catch (PSErrorException e) {
      log.warn(
          "prepareForEdit failed contentId={} : {}",
          ((PSLegacyGuid) id).getContentId(),
          e.getMessage());

      String type = isPage ? "page" : "asset";
      PSComponentSummary summary = getItemSummary(((PSLegacyGuid) id).getContentId());
      String msg;
      if (!isEmpty(summary.getCheckoutUserName()) && !isItemCheckedOutToUser(summary)) {
        msg =
            "The "
                + type
                + " '"
                + summary.getName()
                + "' is being edited by user '"
                + summary.getCheckoutUserName()
                + "', please open it to override.";
      } else {
        msg =
            "You are not authorized to modify "
                + type
                + " \""
                + summary.getName()
                // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8445) — escaped
                // double quote in the error message, not a path separator.
                + "\", please open it to override.";
      }

      throw new BackendException(msg);
    }
  }

  public IPSPathService getPathService() {
    return pathService;
  }

  public void setPathService(IPSPathService pathService) {
    this.pathService = pathService;
  }

  @Override
  public void deleteFolder(
      URI baseUri, String siteName, String path, String folderName, boolean includeSubFolders)
      throws BackendException {
    try {
      checkAPIPermission();

      UrlParts urlParts = new UrlParts(siteName, path, folderName);
      String folderUrl = urlParts.getUrl();

      // Fix for sites with mismatched sitefolders
      if (!siteName.equalsIgnoreCase("assets"))
        folderUrl = PSPathUtils.fixSiteFolderPath(siteDataService, folderUrl);

      PSPathItem folderPathItem = null;
      try {
        folderPathItem = pathService.find(folderUrl);
      } catch (PSParametersValidationException | PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      }
      boolean hasChildren = false;

      List<PSPathItem> children = pathService.findChildren(StringUtils.substring(folderUrl, 1));

      hasChildren = !CollectionUtils.sizeIsEmpty(children);

      if (hasChildren && !includeSubFolders)
        throw new BackendException(
            "Folder includes subfolder, use includeSubFolders=true html parameter to delete all");
      PSDeleteFolderCriteria criteria = new PSDeleteFolderCriteria();
      criteria.setPath(StringUtils.substring(folderUrl, 1));
      pathService.deleteFolder(criteria);
    } catch (PSDataServiceException | IPSPathService.PSPathServiceException e) {
      throw new BackendException(e);
    } catch (PSNotFoundException e) {
      throw new FolderNotFoundException();
    }
  }

  @Override
  public Folder getFolder(URI baseUri, String id) throws BackendException {
    try {
      checkAPIPermission();

      return getFolder(baseUri, id, null, null, null);
    } catch (BackendException | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public void moveFolderItem(URI baseURI, String itemPath, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      itemPath = PSPathUtils.fixSiteFolderPath(siteDataService, itemPath);
      targetFolderPath = PSPathUtils.fixSiteFolderPath(siteDataService, targetFolderPath);

      PSPathItem folderPathItem = null;
      try {
        folderPathItem = pathService.find(itemPath);
      } catch (PSParametersValidationException e) {
        throw new FolderNotFoundException();
      } catch (PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      }

      PSMoveFolderItem request = new PSMoveFolderItem();
      request.setItemPath(itemPath);
      request.setTargetFolderPath(targetFolderPath);

      try {
        getPathService().moveItem(request);
      } catch (org.springframework.transaction.UnexpectedRollbackException e) {
        // Folder-child move can persist while Spring still marks the wrapping
        // TX rollback-only (same Hibernate-vs-JDBC race copyFolderItem handles
        // under #3667). Treat as success so REST move/item is HTTP 200 and the
        // destination list shows the moved item.
        log.warn("move/item folder-children move completed with rollback-only TX (#3667)", e);
      }

      PSPathItem targetPathItem = null;
      try {
        targetPathItem = pathService.find(joinLogicalPath(targetFolderPath, folderPathItem.getName()));
      } catch (PSParametersValidationException e) {
        throw new FolderNotFoundException();
      } catch (PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      }

    } catch (IPSPathService.PSPathServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public void moveFolder(URI baseURI, String folderPath, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      folderPath = PSPathUtils.fixSiteFolderPath(siteDataService, folderPath);
      targetFolderPath = PSPathUtils.fixSiteFolderPath(siteDataService, targetFolderPath);

      PSPathItem folderPathItem = null;
      try {
        folderPathItem = pathService.find(folderPath);
      } catch (PSParametersValidationException | PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      }

      PSMoveFolderItem request = new PSMoveFolderItem();
      request.setItemPath(folderPath);
      request.setTargetFolderPath(targetFolderPath);

      getPathService().moveItem(request);
    } catch (IPSPathService.PSPathServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public Folder renameFolder(
      URI baseURI, String site, String path, String folderName, String newName)
      throws BackendException {
    try {
      checkAPIPermission();

      UrlParts urlParts = new UrlParts(site, path, folderName);
      String folderUrl = urlParts.getUrl();
      PSPathItem folderPathItem = null;
      try {
        folderPathItem = pathService.find(StringUtils.substring(folderUrl, 1));
      } catch (PSParametersValidationException e) {
        throw new FolderNotFoundException();
      } catch (PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      }

      PSRenameFolderItem request = new PSRenameFolderItem();
      request.setName(newName);
      request.setPath(StringUtils.substring(folderUrl, 1));

      PSPathItem ret = pathService.renameFolder(request);

      return getFolder(baseURI, site, path, newName);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException | BackendException e) {
      throw new BackendException(e);
    }
  }

  private PSDataItemSummary getFolderPathItem(String path) throws Exception {
    return (PSDataItemSummary) folderHelper.findFolder(path);
  }

  @Override
  public void copyFolderItem(URI baseURI, String itemPath, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      // Finder /Assets and /Folders/... need //. toRepositoryPath keeps the
      // item leaf so findItem resolves the source item, not its parent (#3656).
      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));
      String correctedTargetPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(targetFolderPath));

      PSDataItemSummary sourceItem =
          (PSDataItemSummary) this.folderHelper.findItem(correctedItemPath);

      // Destination must exist; missing dest maps to 404 like missing source (#4626).
      this.folderHelper.findFolder(correctedTargetPath);

      // If it is a page, treat it special
      if (sourceItem.isPage()) {
        pageService.copy(sourceItem.getId(), correctedTargetPath, true);
      } else if (sourceItem.isFolder()) {
        throw new BackendException(
            "Bad call to copyFolderItem.  copyFolder must be called to copy a folder.");
      } else {
        PSLegacyGuid guid = (PSLegacyGuid) idMapper.getGuid(sourceItem.getId());

        List<IPSGuid> guids = new ArrayList<>();

        guids.add(guid);

        List<String> paths = new ArrayList<>();

        paths.add(correctedTargetPath);

        // NewCopy is the non-folder copy relationship. Clone auto-checkin is
        // skipped when CONTENTSTATEID is 0 (#3667 / #3662).
        try {
          contentService.newCopies(guids, paths, PSRelationshipConfig.TYPE_NEW_COPY, false);
        } catch (org.springframework.transaction.UnexpectedRollbackException e) {
          // Clone insert already persisted; Spring still marked the wrapping
          // TX rollback-only (Hibernate vs clone JDBC). Treat as success so
          // Explorer Copy is HTTP 200 and the dest list can show the copy.
          log.warn("copy/item NewCopy insert completed with rollback-only TX (#3667)", e);
        }
      }
    } catch (NotAuthorizedException e) {
      throw e;
    } catch (FolderNotFoundException e) {
      throw e;
    } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
      throw new FolderNotFoundException(e);
    } catch (PSErrorResultsException | PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      // NotAuthorizedException is rethrown by the specific catch above. folderHelper.findItem and
      // findFolder declare a checked Exception; map any other failure to a named BackendException
      // preserving the cause.
      throw new BackendException(e);
    }
  }

  @Override
  public String copyFolder(URI baseURI, String folderPath, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      // Both sides need getFolderPath: finder /Assets and single-slash
      // /Folders/$System$/Assets fail folderHelper.findFolder with
      // "Path must start with '//'" (#3647). Source already converted;
      // target used to skip getFolderPath.
      String correctedTarget =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.getFolderPath(targetFolderPath));
      String correctedSource =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.getFolderPath(folderPath));
      String targetFolderName = PSPathUtils.getFolderName(correctedSource);

      PSDataItemSummary item = getFolderPathItem(correctedSource);
      PSLocator sourceLoc = idMapper.getLocator(item.getId());

      if (item == null) {
        throw new NotFoundException(
            "Source Folder "
                + folderPath
                + " was not found.  Please check the path and try again.");
      }

      IPSGuid guid = idMapper.getGuid(item.getId());
      List<IPSGuid> guids = new ArrayList<>();

      PSDataItemSummary targetItem = getFolderPathItem(correctedTarget);

      PSLocator destLoc = null;
      String folderName = null;
      destLoc = idMapper.getLocator(targetItem.getId());

      IPSGuid targetGuid = idMapper.getGuid(targetItem.getId());

      folderName = folderHelper.getUniqueFolderName(correctedTarget, targetFolderName);

      if (correctedSource.equals(correctedTarget)) {
        throw new WebApplicationException(
            "Cannot paste a folder into itself", Response.Status.CONFLICT);
      }

      PSServerFolderProcessor folderProc = PSServerFolderProcessor.getInstance();
      String result =
          folderProc.copyFolder(
              sourceLoc,
              destLoc,
              new PSCloningOptions(
                  PSCloningOptions.TYPE_SITE_SUBFOLDER,
                  folderName,
                  PSCloningOptions.COPY_ALL_CONTENT,
                  PSCloningOptions.COPYCONTENT_AS_NEW_COPY,
                  null));

      if (result != null) {
        throw new BackendException("Failed to copy folder");
      } else {
        log.info("Copied folder:" + folderPath + " to " + targetFolderPath);
        return folderName;
      }
    } catch (NotAuthorizedException e) {
      throw e;
    } catch (FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
      throw new FolderNotFoundException(e);
    } catch (PSCmsException | PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      throw new BackendException(e);
    }
  }

  /**
   * Resolves a link/unlink target folder or throws the mapped REST error (#8205).
   *
   * <p>{@code IPSFolderHelper.findFolder} resolves through {@code PathTarget.getFolder}: a
   * missing path throws {@code PSDataServiceException} ("Item not found."), a path that
   * names a non-folder throws {@code RuntimeException} ("Item is not a folder."). The
   * former maps to 404, the latter to 409 (target is not a folder).
   */
  private void requireTargetFolder(String correctedTargetPath) throws BackendException {
    try {
      this.folderHelper.findFolder(correctedTargetPath);
    } catch (PSPathNotFoundServiceException | PSNotFoundException | PSDataServiceException e) {
      throw new FolderNotFoundException(e);
    } catch (RuntimeException e) {
      String detail = e.getMessage();
      if (detail != null && detail.contains("not a folder")) {
        throw new WebApplicationException(detail, Response.Status.CONFLICT);
      }
      throw new BackendException(e);
    } catch (Exception e) {
      throw new BackendException(e);
    }
  }

  /**
   * True when a duplicate-name / already-linked addFolderChildren failure message
   * should surface as HTTP 409 rather than 500 (#8205). Covers the
   * {@code DUPLICATE_ITEM_NAME} (13212, "non-unique names") text the folder
   * processor throws for a same-name collision.
   */
  private static boolean isLinkConflictMessage(String detail) {
    if (detail == null) {
      return false;
    }
    String lower = detail.toLowerCase(java.util.Locale.ROOT);
    return lower.contains("already exists")
        || lower.contains("already linked")
        || lower.contains("must be unique")
        || lower.contains("non-unique")
        || lower.contains("duplicate");
  }

  /**
   * Compares repository folder paths ignoring trailing slashes, so a
   * {@code findPaths} entry matches the normalized link/unlink target (#8205).
   */
  private static boolean containsRepositoryPath(List<String> parents, String target) {
    if (parents == null || target == null) {
      return false;
    }
    String wanted = stripTrailingSlashes(target);
    for (String parent : parents) {
      if (parent != null && stripTrailingSlashes(parent).equals(wanted)) {
        return true;
      }
    }
    return false;
  }

  private static String stripTrailingSlashes(String path) {
    String result = path;
    while (result.endsWith("/") && result.length() > 1) {
      result = result.substring(0, result.length() - 1);
    }
    return result;
  }

  @Override
  public void linkFolderItem(URI baseURI, String itemPath, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));
      String correctedTargetPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(targetFolderPath));

      PSDataItemSummary sourceItem;
      try {
        sourceItem = (PSDataItemSummary) this.folderHelper.findItem(correctedItemPath);
      } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
        throw new FolderNotFoundException(e);
      }
      if (sourceItem == null) {
        throw new FolderNotFoundException();
      }
      if (sourceItem.isFolder()) {
        throw new WebApplicationException(
            "Use folder copy for folders", Response.Status.CONFLICT);
      }

      // Destination must exist; missing dest maps to 404 like missing source (#4626).
      // PSFolderHelper.findFolder resolves through PathTarget.getFolder: a missing
      // path throws PSDataServiceException ("Item not found."), a non-folder path
      // throws RuntimeException ("Item is not a folder.") — neither is 500 (#8205).
      requireTargetFolder(correctedTargetPath);

      // Already-linked is 409, not a silent no-op: PSServerFolderProcessor drops
      // an already-present child without throwing, so check membership first (#8205).
      List<String> parents;
      try {
        parents = folderHelper.findPaths(sourceItem.getId());
      } catch (Exception e) {
        throw new BackendException(e);
      }
      if (containsRepositoryPath(parents, correctedTargetPath)) {
        throw new WebApplicationException(
            "Item is already linked in the folder", Response.Status.CONFLICT);
      }

      PSLegacyGuid guid = (PSLegacyGuid) idMapper.getGuid(sourceItem.getId());
      List<IPSGuid> guids = new ArrayList<>();
      guids.add(guid);

      try {
        contentService.addFolderChildren(correctedTargetPath, guids);
      } catch (PSErrorException e) {
        String detail = PSExceptionUtils.getMessageForLog(e);
        if (isLinkConflictMessage(detail)) {
          throw new WebApplicationException(
              detail != null ? detail : "Item cannot be linked in the folder",
              Response.Status.CONFLICT);
        }
        throw new BackendException(e);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      throw new BackendException(e);
    }
  }

  @Override
  public void unlinkFolderItem(URI baseURI, String itemPath, String folderPath)
      throws BackendException {
    try {
      checkAPIPermission();

      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));
      String correctedFolderPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(folderPath));

      PSDataItemSummary sourceItem;
      try {
        sourceItem = (PSDataItemSummary) this.folderHelper.findItem(correctedItemPath);
      } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
        throw new FolderNotFoundException(e);
      }
      if (sourceItem == null) {
        throw new FolderNotFoundException();
      }
      if (sourceItem.isFolder()) {
        throw new WebApplicationException(
            "Use folder delete for folders", Response.Status.CONFLICT);
      }

      // The named folder must exist; missing folder maps to 404.
      requireTargetFolder(correctedFolderPath);

      // Refuse to orphan the item: unlinking its last folder is 409, not a silent
      // delete (#8205). findPaths lists every parent folder of the item. Unlinking
      // from a folder that is not a parent is 404, not a silent no-op.
      List<String> parents;
      try {
        parents = folderHelper.findPaths(sourceItem.getId());
      } catch (Exception e) {
        throw new BackendException(e);
      }
      if (!containsRepositoryPath(parents, correctedFolderPath)) {
        throw new FolderNotFoundException();
      }
      if (parents.size() <= 1) {
        throw new WebApplicationException(
            "Cannot unlink the last folder of an item", Response.Status.CONFLICT);
      }

      PSLegacyGuid guid = (PSLegacyGuid) idMapper.getGuid(sourceItem.getId());
      List<IPSGuid> guids = new ArrayList<>();
      guids.add(guid);

      try {
        contentService.removeFolderChildren(correctedFolderPath, guids, false);
      } catch (com.percussion.webservices.PSErrorsException
          | PSErrorException e) {
        throw new BackendException(e);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      throw new BackendException(e);
    }
  }

  @Override
  public void restoreRecycledItem(URI baseURI, String guid) throws BackendException {
    restoreRecycledItem(baseURI, guid, null);
  }

  @Override
  public void restoreRecycledItem(URI baseURI, String guid, String targetFolderPath)
      throws BackendException {
    try {
      checkAPIPermission();
      String id = StringUtils.trimToEmpty(guid);
      if (StringUtils.isBlank(id)) {
        throw new FolderNotFoundException();
      }
      if (recycleService == null) {
        throw new BackendException("Recycle service is not available");
      }

      PSPathItem item;
      try {
        item = folderHelper.findItemById(id, PSRelationshipConfig.TYPE_RECYCLED_CONTENT);
      } catch (PSParametersValidationException | PSNotFoundException e) {
        throw new FolderNotFoundException(e);
      } catch (Exception e) {
        throw new FolderNotFoundException(e);
      }
      if (item == null) {
        throw new FolderNotFoundException();
      }
      if (!recycleService.isInRecycler(id)) {
        throw new FolderNotFoundException();
      }

      String target = normalizeRestoreTargetFolderPath(targetFolderPath);
      if (target != null) {
        restoreRecycledItemToTarget(item, id, target);
        return;
      }

      List<String> folderPaths = item.getFolderPaths();
      if (folderPaths == null || folderPaths.isEmpty()) {
        throw new WebApplicationException(
            "Recycled item has no parent folder", Response.Status.CONFLICT);
      }
      // Normalize single-slash owner-title paths to repository form before
      // mirroring; the mirror helper requires '//' paths (#6257).
      String folderPath = firstRecycledParentPath(item);
      if (folderPath == null) {
        throw new WebApplicationException(
            "Recycled item has no parent folder", Response.Status.CONFLICT);
      }
      log.debug("Restoring recycled item {} from recycled parent {}", id, folderPath);
      String pathToCheck = PSFolderHelper.getOppositePath(folderPath);
      boolean valid;
      try {
        valid =
            folderHelper.isFolderValidForRecycleOrRestore(
                pathToCheck,
                folderPath,
                PSRelationshipConfig.TYPE_FOLDER_CONTENT,
                PSRelationshipConfig.TYPE_RECYCLED_CONTENT);
      } catch (Exception e) {
        throw new WebApplicationException(
            e.getMessage(), Response.Status.CONFLICT);
      }
      if (!valid) {
        throw new WebApplicationException(
            "Destination already contains an item with that name",
            Response.Status.CONFLICT);
      }

      if (item.isFolder()) {
        recycleService.restoreFolder(id);
      } else {
        recycleService.restoreItem(id);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  /**
   * Alternate-target restore (#9919): the destination must be an existing live folder outside the
   * recycle bin. Missing target is 404 and a destination name-in-use is 409; both reject before
   * the recycle service mutates anything, so the item stays in the bin.
   */
  private void restoreRecycledItemToTarget(PSPathItem item, String id, String target)
      throws BackendException {
    if (isRecycleBinTarget(target)) {
      throw new WebApplicationException(
          "Target folder is inside the recycle bin", Response.Status.CONFLICT);
    }
    if (findRestoreFolder(target) == null) {
      throw new FolderNotFoundException();
    }
    log.debug("Restoring recycled item {} to alternate target folder {}", id, target);
    try {
      if (item.isFolder()) {
        recycleService.restoreFolder(id, target);
      } else {
        recycleService.restoreItem(id, target);
      }
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.NOT_FOUND);
    } catch (IllegalStateException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
    }
  }

  private com.percussion.share.data.IPSItemSummary findRestoreFolder(String target) {
    try {
      // Finder paths ("/Assets/...") must convert to repository form before findFolder,
      // the same pair copyFolderItem uses for its target (#9919 live proof).
      String correctedTargetPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(target));
      return folderHelper.findFolder(correctedTargetPath);
    } catch (Exception e) {
      log.debug(
          "Restore target folder lookup failed for {}: {}",
          target,
          com.percussion.security.error.PSExceptionUtils.getMessageForLog(e));
      return null;
    }
  }

  /**
   * Normalizes an alternate restore target: {@code null} when blank (original-parent restore),
   * otherwise trimmed with trailing separators dropped. CMS logical paths always use {@code /}
   * regardless of OS.
   */
  static String normalizeRestoreTargetFolderPath(String targetFolderPath) {
    if (targetFolderPath == null) {
      return null;
    }
    String target = targetFolderPath.trim();
    while (target.endsWith("/")) {
      target = target.substring(0, target.length() - 1);
    }
    return target.isEmpty() ? null : target;
  }

  private static boolean isRecycleBinTarget(String target) {
    return target.startsWith(PSRecycleService.RECYCLING_ROOT)
        || target.equals("/Recycling")
        || target.startsWith("/Recycling/");
  }

  @Override
  public void emptyRecycleBin(URI baseURI) throws BackendException {
    try {
      checkAPIPermission();
      if (emptyRecycleService == null) {
        throw new BackendException("Empty recycle service is not available");
      }
      PSEmptyRecycleResult result = emptyRecycleService.emptyRecyclingBin();
      boolean partial =
          result != null
              && (result.getUndeletedCount() > 0
                  || (result.getErrors() != null && !result.getErrors().isEmpty()));
      if (partial) {
        throw new WebApplicationException(
            "Recycling bin could not be fully emptied", Response.Status.CONFLICT);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSEmptyRecycleNotAuthorizedException e) {
      throw new NotAuthorizedException();
    } catch (PSEmptyRecycleNotFoundException e) {
      throw new FolderNotFoundException(e);
    } catch (PSEmptyRecycleException e) {
      throw new BackendException(e);
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public void purgeRecycledItem(URI baseURI, String guid) throws BackendException {
    try {
      checkAPIPermission();
      String id = StringUtils.trimToEmpty(guid);
      if (StringUtils.isBlank(id)) {
        throw new FolderNotFoundException();
      }
      PSPathItem item;
      try {
        item = folderHelper.findItemById(id, PSRelationshipConfig.TYPE_RECYCLED_CONTENT);
      } catch (Exception e) {
        throw new FolderNotFoundException(e);
      }
      if (item == null) {
        throw new FolderNotFoundException();
      }
      try {
        if (item.isFolder()) {
          PSDeleteFolderCriteria criteria = new PSDeleteFolderCriteria();
          // Recycled folder summaries carry no finder path; derive it from the
          // actual recycled parent (the bin path the delete dispatcher routes
          // to the recycle service). Never purge outside the Recycling root.
          String finderPath = recyclingFinderPath(firstRecycledParentPath(item), item.getName());
          if (finderPath == null) {
            String existing = StringUtils.trimToEmpty(item.getPath());
            finderPath = existing.startsWith("/Recycling/") ? existing : null;
          }
          if (StringUtils.isBlank(finderPath)) {
            throw new WebApplicationException(
                "Recycled folder has no path", Response.Status.CONFLICT);
          }
          if (!finderPath.endsWith("/")) {
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
            // same as #6257/#8113/#8153) — finder path is a CMS repository logical path.
            finderPath = finderPath + "/";
          }
          criteria.setPath(finderPath);
          criteria.setShouldPurge(true);
          criteria.setSkipItems(SkipItemsType.NO);
          criteria.setGuid(id);
          int undeleted = pathService.deleteFolder(criteria);
          if (undeleted > 0) {
            throw new WebApplicationException(
                "Recycled folder could not be fully purged", Response.Status.CONFLICT);
          }
        } else {
          // Purge against the item's actual recycled parent, not the Recycling root:
          // recycled items hang off their recycled parent, so removing via
          // the root id fails containment with 409 (#6257). The summary
          // reports single-slash owner-title paths; normalize to repository
          // form first (the containment check itself stays the safety gate).
          String recycledParent = firstRecycledParentPath(item);
          if (recycledParent == null) {
            throw new WebApplicationException(
                "Recycled item has no parent folder", Response.Status.CONFLICT);
          }
          log.debug("Purging recycled item {} under recycled parent {}", id, recycledParent);
          folderHelper.removeItem(recycledParent, id, true);
        }
      } catch (WebApplicationException e) {
        throw e;
      } catch (Exception e) {
        throw new WebApplicationException(e.getMessage(), Response.Status.CONFLICT);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public void deleteFolderItem(URI baseURI, String itemPath) throws BackendException {
    try {
      checkAPIPermission();

      PSPathItem ps;
      try {
        ps = pathService.find(itemPath);
      } catch (PSPathNotFoundServiceException e) {
        throw new FolderNotFoundException();
      } catch (Exception e) {
        throw new FolderNotFoundException();
      }

      if (ps == null) {
        throw new FolderNotFoundException();
      }

      if (ps.isFolder()) {
        throw new WebApplicationException(
            "Use folder delete for folders", jakarta.ws.rs.core.Response.Status.CONFLICT);
      }

      String parent = null;
      try {
        List<String> fps = folderHelper.findPaths(ps.getId());
        if (fps != null && !fps.isEmpty()) {
          parent = fps.get(0);
        }
      } catch (Exception ignored) {
        // Fall back to path item folder path.
      }
      if (StringUtils.isBlank(parent)) {
        parent = ps.getFolderPath();
      }
      if (StringUtils.isBlank(parent)) {
        parent = PSPathUtils.getFolderPath(StringUtils.defaultString(ps.getPath()));
      }
      if (StringUtils.isBlank(parent)) {
        throw new FolderNotFoundException();
      }
      if (!parent.startsWith("//")) {
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
        // same as #6257/#8113/#8153) — parent is a CMS repository logical path.
        parent = "/" + StringUtils.stripStart(parent, "/");
        if (!parent.startsWith("//")) {
          // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
          // same as #6257/#8113/#8153) — parent is a CMS repository logical path.
          parent = "/" + parent;
        }
      }

      try {
        folderHelper.removeItem(parent, ps.getId(), false);
      } catch (org.springframework.transaction.UnexpectedRollbackException e) {
        log.warn("delete/item recycle completed with rollback-only TX (#3667)", e);
      } catch (Exception e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        throw new WebApplicationException(
            e.getMessage(), jakarta.ws.rs.core.Response.Status.CONFLICT);
      }
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public Folder createFolder(URI baseURI, String parentPath, String name) throws BackendException {
    try {
      checkAPIPermission();
      String wanted = StringUtils.trimToEmpty(name);
      validateExplorerFolderName(wanted);

      String parentRaw = StringUtils.trimToEmpty(parentPath);
      if (StringUtils.isBlank(parentRaw)) {
        throw new WebApplicationException("parentPath is required", Response.Status.BAD_REQUEST);
      }

      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8445,
      // same as #6257/#8113/#8153) — finder parent is a CMS repository logical path.
      String finderParent = parentRaw.startsWith("/") ? parentRaw : "/" + parentRaw;
      finderParent = StringUtils.stripEnd(finderParent, "/");
      if (finderParent.isEmpty()) {
        finderParent = "/";
      }

      PSPathItem parentItem;
      try {
        parentItem = pathService.find(finderParent);
      } catch (PSPathNotFoundServiceException | PSParametersValidationException e) {
        throw new FolderNotFoundException(e);
      }
      if (parentItem == null) {
        throw new FolderNotFoundException();
      }
      if (!parentItem.isFolder()) {
        throw new WebApplicationException(
            "Parent path is not a folder", Response.Status.CONFLICT);
      }

      String destFinder = folderHelper.concatPath(finderParent, wanted, "/");
      try {
        PSPathItem existing = pathService.find(destFinder);
        if (existing != null) {
          throw new WebApplicationException(
              "A folder with that name already exists", Response.Status.CONFLICT);
        }
      } catch (PSPathNotFoundServiceException e) {
        // expected when the name is free
      }

      PSPathItem created = pathService.addFolder(destFinder);
      Folder folder = new Folder();
      if (created != null) {
        folder.setId(created.getId());
        folder.setName(created.getName());
        folder.setPath(created.getPath());
        folder.setAccessLevel(Folder.ACCESS_LEVEL_WRITE);
      } else {
        folder.setName(wanted);
        folder.setPath(destFinder);
      }
      return folder;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPathNotFoundServiceException e) {
      throw new FolderNotFoundException(e);
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      if (e instanceof FolderNotFoundException fnf) {
        throw fnf;
      }
      if (e instanceof WebApplicationException wae) {
        throw wae;
      }
      if (e instanceof BackendException be) {
        throw be;
      }
      String msg = PSExceptionUtils.getMessageForLog(e);
      if (msg != null
          && (msg.contains("already exists")
              || msg.contains("must be unique")
              || msg.contains("Failed to add folder"))) {
        throw new WebApplicationException(msg, Response.Status.CONFLICT);
      }
      throw new BackendException(e);
    }
  }

  /**
   * First recycled parent of a bin row in repository form ({@code //...}), or {@code null}
   * when the row reports none. Recycled summaries report single-slash owner-title paths;
   * normalize them the same way pathmanagement maps finder paths (#6257).
   */
  static String firstRecycledParentPath(PSPathItem item) {
    if (item == null) {
      return null;
    }
    List<String> parents = item.getFolderPaths();
    if (parents == null || parents.isEmpty()) {
      return null;
    }
    String parent = StringUtils.trimToEmpty(parents.get(0));
    if (parent.isEmpty()) {
      return null;
    }
    return StringUtils.removeEnd(PSPathUtils.getFolderPath(parent), "/");
  }

  /**
   * Finder path ({@code /Recycling/...}) that the path dispatcher routes to the recycle
   * service for purging a recycled folder, or {@code null} when the recycled parent is not
   * under the Recycling root (never purge outside the bin, #6257).
   *
   * @param recycledRepoParent repository parent from {@link #firstRecycledParentPath}, may be
   *     {@code null}
   * @param name recycled folder name, may be {@code null}
   */
  static String recyclingFinderPath(String recycledRepoParent, String name) {
    if (StringUtils.isBlank(recycledRepoParent) || StringUtils.isBlank(name)) {
      return null;
    }
    if (!recycledRepoParent.startsWith(PSRecycleService.RECYCLING_ROOT)) {
      return null;
    }
    String rest = recycledRepoParent.substring(PSRecycleService.RECYCLING_ROOT.length());
    if (!rest.isEmpty() && !rest.startsWith("/")) {
      return null;
    }
    String leaf = StringUtils.trimToEmpty(name);
    if (leaf.isEmpty() || leaf.contains("/") || leaf.contains("\\")) {
      return null;
    }
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6257) —
    // slashes join the CMS finder path (/Recycling/...), not an OS path.
    return "/Recycling" + rest + "/" + leaf + "/";
  }

  /**
   * Joins two CMS repository logical path segments with the canonical {@code "/"} separator
   * (#8153). Unlike a raw {@code + "/" +} join this collapses a duplicate separator at the joint,
   * and unlike {@link com.percussion.share.dao.PSFolderPathUtils#concatPath} it tolerates a
   * blank parent: top-level site folders legitimately carry an empty path (see {@code UrlParts}),
   * which used to string-concat to a leading-slash {@code "/name"} (a latent double-slash in
   * {@code createSubSection}) and must not throw.
   *
   * @param parent CMS logical parent path, may be blank for top-level folders
   * @param child single logical segment name, may be {@code null}
   * @return the joined logical path, never {@code null}
   */
  static String joinLogicalPath(String parent, String child) {
    if (StringUtils.isBlank(parent)) {
      return StringUtils.defaultString(child);
    }
    if (StringUtils.isBlank(child)) {
      return parent;
    }
    return concatPath(parent, child);
  }

  /**
   * Folder names are a single NIO path segment (no separators, not {@code .} / {@code ..}).
   */
  static void validateExplorerFolderName(String name) {
    String n = StringUtils.trimToEmpty(name);
    if (StringUtils.isBlank(n) || ".".equals(n) || "..".equals(n)) {
      throw new WebApplicationException("invalid folder name", Response.Status.BAD_REQUEST);
    }
    if (n.indexOf('/') >= 0 || n.indexOf('\\') >= 0) {
      throw new WebApplicationException(
          "name must be a single folder segment", Response.Status.BAD_REQUEST);
    }
    java.nio.file.Path asPath = java.nio.file.Path.of(n);
    if (asPath.isAbsolute() || asPath.getNameCount() != 1) {
      throw new WebApplicationException(
          "name must be a single folder segment", Response.Status.BAD_REQUEST);
    }
    if (n.length() > 50) {
      throw new WebApplicationException(
          "name exceeds character limit", Response.Status.CONFLICT);
    }
  }

  @Override
  public void renameFolderItem(URI baseURI, String itemPath, String newName)
      throws BackendException {
    try {
      checkAPIPermission();

      String wanted = StringUtils.trimToEmpty(newName);
      if (StringUtils.isBlank(wanted)) {
        throw new WebApplicationException("newName is required", Response.Status.BAD_REQUEST);
      }

      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));

      // Listing name is sys_title. Lookup and save share REQUIRES_NEW so the caller
      // transaction does not pin CONTENTSTATUS (#4655, #5246). Null display title
      // leaves the stored title unchanged.
      persistItemDisplayName(
          wanted, correctedItemPath, null, "Use folder rename for folders");
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(
          e.getLocalizedMessage(), Response.Status.CONFLICT);
    } catch (PSPathNotFoundServiceException e) {
      throw new FolderNotFoundException(e);
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      if (e instanceof FolderNotFoundException fnf) {
        throw fnf;
      }
      if (e instanceof WebApplicationException wae) {
        throw wae;
      }
      if (e instanceof BackendException be) {
        throw be;
      }
      String msg = PSExceptionUtils.getMessageForLog(e);
      if (msg != null
          && (msg.contains("already exists")
              || msg.contains("must be unique")
              || msg.contains("locked"))) {
        throw new WebApplicationException(msg, Response.Status.CONFLICT);
      }
      throw new BackendException(e);
    }
  }

  @Override
  public com.percussion.rest.folders.ItemProperties getItemProperties(URI baseURI, String itemPath)
      throws BackendException {
    try {
      checkAPIPermission();
      if (StringUtils.isBlank(itemPath)) {
        throw new WebApplicationException("itemPath is required", Response.Status.BAD_REQUEST);
      }
      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));
      PSDataItemSummary sourceItem;
      try {
        sourceItem = (PSDataItemSummary) this.folderHelper.findItem(correctedItemPath);
      } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
        throw new FolderNotFoundException(e);
      }
      if (sourceItem == null) {
        throw new FolderNotFoundException();
      }
      if (sourceItem.isFolder()) {
        throw new WebApplicationException(
            "Use folder properties for folders", Response.Status.CONFLICT);
      }
      String displayTitle = null;
      String summary = null;
      try {
        IPSGuid guid = idMapper.getGuid(sourceItem.getId());
        List<PSCoreItem> items =
            contentService.loadItems(
                Collections.singletonList(guid), false, false, false, false);
        if (items != null && !items.isEmpty() && items.get(0) != null) {
          displayTitle = readTextField(items.get(0), "displaytitle");
          if (sourceItem.isPage()) {
            summary = readTextField(items.get(0), "page_summary");
          }
        }
      } catch (Exception e) {
        log.debug("item properties displaytitle load skipped: {}", e.getMessage());
      }
      String name = StringUtils.defaultIfBlank(sourceItem.getName(), "");
      com.percussion.rest.folders.ItemProperties out =
          new com.percussion.rest.folders.ItemProperties(itemPath, name, displayTitle);
      out.setSummary(StringUtils.trimToNull(summary));
      out.setSize(loadItemPropertiesSize(sourceItem));
      enrichItemProperties(out, sourceItem, correctedItemPath);
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      if (e instanceof FolderNotFoundException fnf) {
        throw fnf;
      }
      throw new BackendException(e);
    }
  }

  /**
   * Best-effort full metadata for the item-properties panel (#8113). Every source degrades to
   * {@code null} independently so a missing workflow row, date, or binary never fails the panel
   * load; the UI renders placeholders instead.
   */
  private void enrichItemProperties(
      com.percussion.rest.folders.ItemProperties out,
      PSDataItemSummary sourceItem,
      String correctedItemPath) {
    out.setContentType(StringUtils.trimToNull(sourceItem.getType()));
    out.setContentTypeLabel(StringUtils.trimToNull(sourceItem.getLabel()));
    try {
      com.percussion.share.data.PSItemProperties rich =
          this.folderHelper.findItemProperties(correctedItemPath);
      if (rich != null) {
        out.setWorkflow(StringUtils.trimToNull(rich.getWorkflow()));
        out.setState(StringUtils.trimToNull(rich.getStatus()));
        out.setLastModifier(StringUtils.trimToNull(rich.getLastModifier()));
        out.setLastModifiedDate(StringUtils.trimToNull(rich.getLastModifiedDate()));
        out.setLastPublishedDate(StringUtils.trimToNull(rich.getLastPublishedDate()));
        out.setScheduledPublishDate(StringUtils.trimToNull(rich.getScheduledPublishDate()));
        out.setScheduledUnpublishDate(StringUtils.trimToNull(rich.getScheduledUnpublishDate()));
      }
    } catch (Exception e) {
      log.debug("item properties rich metadata skipped: {}", e.getMessage());
    }
    try {
      IPSGuid guid = idMapper.getGuid(sourceItem.getId());
      if (guid instanceof PSLegacyGuid legacy) {
        PSComponentSummary comp = loadComponentSummary(legacy.getContentId());
        if (comp != null) {
          out.setCheckoutUser(StringUtils.trimToNull(comp.getCheckoutUserName()));
          out.setAuthor(StringUtils.trimToNull(comp.getContentCreatedBy()));
          out.setCreatedDate(
              StringUtils.trimToNull(
                  com.percussion.share.dao.PSDateUtils.getDateToString(
                      comp.getContentCreatedDate())));
          if (out.getLastModifier() == null) {
            out.setLastModifier(StringUtils.trimToNull(comp.getContentLastModifier()));
          }
        }
      }
    } catch (Exception e) {
      log.debug("item properties checkout/author metadata skipped: {}", e.getMessage());
    }
  }

  /**
   * Separated for tests: resolves the component summary for checkout/author metadata (#8113).
   * The static backend is unavailable in unit tests, where spies stub this seam.
   */
  PSComponentSummary loadComponentSummary(int contentId) throws Exception {
    return getItemSummary(contentId);
  }

  /**
   * Page summary for the properties panel, {@code null} for non-pages or when the field is
   * unavailable (#8113). Field name follows {@code PSPageDao} ({@code page_summary}).
   */
  private String readPageSummary(PSDataItemSummary sourceItem) {
    if (!sourceItem.isPage()) {
      return null;
    }
    try {
      IPSGuid guid = idMapper.getGuid(sourceItem.getId());
      if (guid == null) {
        return null;
      }
      List<PSCoreItem> items =
          contentService.loadItems(Collections.singletonList(guid), false, false, false, false);
      if (items == null || items.isEmpty() || items.get(0) == null) {
        return null;
      }
      return StringUtils.trimToNull(readTextField(items.get(0), "page_summary"));
    } catch (Exception e) {
      log.debug("item properties page summary skipped: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Byte size for file/image assets, {@code null} for pages and when the binary is unavailable
   * (#8113). Binary field names follow {@code AssetAdaptor#getFileFieldByType}.
   */
  private String loadItemPropertiesSize(PSDataItemSummary sourceItem) {
    try {
      boolean isImage = "percImageAsset".equalsIgnoreCase(sourceItem.getType());
      if (!isImage && !isFileAssetType(sourceItem.getType())) {
        return null;
      }
      IPSGuid guid = idMapper.getGuid(sourceItem.getId());
      if (guid == null) {
        return null;
      }
      List<PSCoreItem> items =
          contentService.loadItems(Collections.singletonList(guid), true, false, false, false);
      if (items == null || items.isEmpty() || items.get(0) == null) {
        return null;
      }
      String fieldName = isImage ? "img" : "item_file_attachment";
      var field = items.get(0).getFieldByName(fieldName);
      if (field == null || field.getValue() == null) {
        return null;
      }
      if (field.getValue() instanceof com.percussion.cms.objectstore.PSBinaryValue bin) {
        return String.valueOf(bin.getLength());
      }
      return null;
    } catch (Exception e) {
      log.debug("item properties size skipped: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Best-effort metadata for a freshly saved item (#8113). The save already committed; enrichment
   * failures degrade to the basic saved properties.
   */
  private void enrichSavedItemProperties(
      com.percussion.rest.folders.ItemProperties saved,
      String correctedItemPath,
      String wanted) {
    try {
      String savedParent = StringUtils.substringBeforeLast(correctedItemPath, "/");
      String savedCorrected =
          // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8113,
          // same as #6257) — slashes join the CMS repository logical path, not an OS path.
          StringUtils.isBlank(savedParent) ? "/" + wanted : savedParent + "/" + wanted;
      PSDataItemSummary savedSummary =
          (PSDataItemSummary) this.folderHelper.findItem(savedCorrected);
      if (savedSummary != null) {
        enrichItemProperties(saved, savedSummary, savedCorrected);
        if (saved.getSummary() == null) {
          saved.setSummary(readPageSummary(savedSummary));
        }
        if (saved.getSize() == null) {
          saved.setSize(loadItemPropertiesSize(savedSummary));
        }
      }
    } catch (Exception e) {
      log.debug("item properties save enrichment skipped: {}", e.getMessage());
    }
  }

  @Override
  public com.percussion.rest.folders.ItemProperties saveItemProperties(
      URI baseURI, String itemPath, String name, String displayTitle) throws BackendException {
    try {
      checkAPIPermission();
      String wanted = StringUtils.trimToEmpty(name);
      if (StringUtils.isBlank(wanted)) {
        throw new WebApplicationException("name is required", Response.Status.BAD_REQUEST);
      }
      String correctedItemPath =
          PSPathUtils.fixSiteFolderPath(
              siteDataService, PSPathUtils.toRepositoryPath(itemPath));
      String title = displayTitle == null ? null : displayTitle.trim();
      // Lookup and checkout share one transaction. The caller REST transaction otherwise
      // keeps the CONTENTSTATUS row locked, and H2 rejects the REQUIRES_NEW Quick Edit
      // update on that row (#5246).
      persistItemDisplayName(
          wanted, correctedItemPath, title, "Use folder properties for folders");
      com.percussion.rest.folders.ItemProperties saved =
          new com.percussion.rest.folders.ItemProperties(itemPath, wanted, title);
      enrichSavedItemProperties(saved, correctedItemPath, wanted);
      return saved;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(
          e.getLocalizedMessage(), Response.Status.CONFLICT);
    } catch (PSPathNotFoundServiceException e) {
      throw new FolderNotFoundException(e);
    } catch (PSDataServiceException e) {
      throw new BackendException(e);
    } catch (Exception e) {
      if (e instanceof NotAuthorizedException nae) {
        throw nae;
      }
      if (e instanceof FolderNotFoundException fnf) {
        throw fnf;
      }
      if (e instanceof WebApplicationException wae) {
        throw wae;
      }
      if (e instanceof BackendException be) {
        throw be;
      }
      if (e instanceof RuntimeException && e.getCause() instanceof BackendException be) {
        throw be;
      }
      String msg = PSExceptionUtils.getMessageForLog(e);
      if (msg != null
          && (msg.contains("already exists")
              || msg.contains("must be unique")
              || msg.contains("locked"))) {
        throw new WebApplicationException(msg, Response.Status.CONFLICT);
      }
      throw new BackendException(e);
    }
  }

  /**
   * Resolve the item, then save {@code sys_title} plus the display title.
   *
   * <p>The lookup commits on its own. Leaving {@code findItem} open across Quick Edit deadlocks
   * H2 (#5246). Content-editor preview ({@code loadItems}) can mark that JPA session
   * rollback-only after the in-memory {@code PSCoreItem} is already built. The save therefore
   * runs in a later transaction so a poisoned preview session is not the save commit (#5246 /
   * #4655).
   */
  private void persistItemDisplayName(
      String wanted, String correctedItemPath, String displayTitle, String folderConflictMessage)
      throws Exception {
    PSDataItemSummary sourceItem = resolveItemCommitted(correctedItemPath, folderConflictMessage);
    PSCoreItem core = loadItemForProperties(sourceItem);
    if (transactionManager == null) {
      saveItemPropertiesFields(sourceItem, core, wanted, correctedItemPath, displayTitle);
      return;
    }
    TransactionTemplate tt = new TransactionTemplate(transactionManager);
    tt.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    tt.execute(
        status -> {
          saveItemPropertiesFields(sourceItem, core, wanted, correctedItemPath, displayTitle);
          return null;
        });
  }

  /**
   * Load the core item. Preview may mark the session rollback-only; the returned item is XML-backed
   * and stays usable for the save transaction.
   */
  private PSCoreItem loadItemForProperties(PSDataItemSummary sourceItem) throws Exception {
    if (transactionManager == null) {
      return readCoreItem(sourceItem);
    }
    PSCoreItem[] loaded = new PSCoreItem[1];
    TransactionTemplate tt = new TransactionTemplate(transactionManager);
    tt.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    try {
      tt.execute(
          status -> {
            loaded[0] = readCoreItem(sourceItem);
            return null;
          });
    } catch (org.springframework.transaction.UnexpectedRollbackException e) {
      if (loaded[0] == null) {
        throw e;
      }
      log.debug(
          "item properties preview load left the JPA session rollback-only; saving separately");
    }
    if (loaded[0] == null) {
      throw new FolderNotFoundException();
    }
    return loaded[0];
  }

  private PSCoreItem readCoreItem(PSDataItemSummary sourceItem) {
    boolean isPage = sourceItem.isPage();
    IPSGuid guid = idMapper.getGuid(sourceItem.getId());
    boolean loadBinary = isPage || isFileAssetType(sourceItem.getType());
    List<PSCoreItem> items;
    try {
      items =
          contentService.loadItems(
              Collections.singletonList(guid), loadBinary, false, false, false);
    } catch (PSErrorResultsException e) {
      throw new RuntimeException(e);
    }
    if (items == null || items.isEmpty() || items.get(0) == null) {
      throw new FolderNotFoundException();
    }
    return items.get(0);
  }

  private PSDataItemSummary resolveItemCommitted(
      String correctedItemPath, String folderConflictMessage) throws Exception {
    if (transactionManager == null) {
      try {
        return resolveItemForProperties(correctedItemPath, folderConflictMessage);
      } catch (ItemPropertiesTxException e) {
        rethrowItemPropertiesCause(e);
        throw e;
      }
    }
    TransactionTemplate tt = new TransactionTemplate(transactionManager);
    tt.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    try {
      return tt.execute(
          status -> resolveItemForProperties(correctedItemPath, folderConflictMessage));
    } catch (ItemPropertiesTxException e) {
      rethrowItemPropertiesCause(e);
      throw e;
    }
  }

  private static void rethrowItemPropertiesCause(ItemPropertiesTxException wrapped)
      throws Exception {
    Throwable cause = wrapped.getCause();
    if (cause instanceof Exception ex) {
      throw ex;
    }
    throw wrapped;
  }

  /**
   * Text stored on the field. {@link PSItemField#getValue()} is an {@code IPSFieldValue}
   * ({@code PSTextValue}); {@code String.valueOf} on that object is the identity, not the title.
   */
  private static String readTextField(PSCoreItem core, String fieldName) throws PSCmsException {
    if (core == null || StringUtils.isBlank(fieldName)) {
      return null;
    }
    var field = core.getFieldByName(fieldName);
    if (field == null || field.getValue() == null) {
      return null;
    }
    return StringUtils.trimToNull(field.getValue().getValueAsString());
  }

  private PSDataItemSummary resolveItemForProperties(
      String correctedItemPath, String folderConflictMessage) {
    try {
      PSDataItemSummary sourceItem =
          (PSDataItemSummary) this.folderHelper.findItem(correctedItemPath);
      if (sourceItem == null) {
        throw new FolderNotFoundException();
      }
      if (sourceItem.isFolder()) {
        throw new WebApplicationException(folderConflictMessage, Response.Status.CONFLICT);
      }
      return sourceItem;
    } catch (PSPathNotFoundServiceException | PSNotFoundException e) {
      throw new FolderNotFoundException(e);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new ItemPropertiesTxException(e);
    }
  }

  private void saveItemPropertiesFields(
      PSDataItemSummary sourceItem,
      PSCoreItem core,
      String wanted,
      String correctedItemPath,
      String displayTitle) {
    // Empty (including whitespace already trimmed by the caller) is a clear. Null leaves
    // the stored title alone. The content editor rejects a blank displaytitle unless this
    // save opened the clear scope (#5297).
    boolean clearDisplayTitle = displayTitle != null && displayTitle.isEmpty();
    PSItemPropertiesDisplayTitleClear allowBlank =
        clearDisplayTitle ? PSItemPropertiesDisplayTitleClear.open() : null;
    try {
      boolean isPage = sourceItem.isPage();
      IPSGuid guid = idMapper.getGuid(sourceItem.getId());
      boolean loadBinary = isPage || isFileAssetType(sourceItem.getType());
      PSItemStatus status = prepareForEdit(guid, isPage);
      try {
        alignSavedItemWithCheckout(core, guid.getUUID());
        core.setTextField("sys_title", wanted);
        if (loadBinary) {
          core.setTextField("filename", wanted);
        }
        if (displayTitle != null) {
          core.setTextField("displaytitle", displayTitle);
        }
        // Preview omits hidden CONTENTSTATUS fields. The modify pipe still writes them, and a
        // blank sys_workflowid is rejected as NULL WORKFLOWAPPID (#5246).
        preserveBlankContentStatus(core, guid.getUUID());
        IPSGuid folderId = null;
        String parent = StringUtils.substringBeforeLast(correctedItemPath, "/");
        if (StringUtils.isNotBlank(parent)) {
          folderId = contentService.getIdByPath(parent);
        }
        contentService.saveItems(Collections.singletonList(core), false, false, folderId);
      } finally {
        releaseCheckedOutItem(status);
      }
    } catch (FolderNotFoundException e) {
      throw e;
    } catch (BackendException e) {
      throw new RuntimeException(e);
    } catch (PSErrorResultsException e) {
      log.error("item properties save failed: {}", e.getAllErrorString());
      throw new RuntimeException(e);
    } finally {
      if (allowBlank != null) {
        allowBlank.close();
      }
    }
  }

  private void releaseCheckedOutItem(PSItemStatus status) {
    if (status == null) {
      return;
    }
    try {
      releaseFromEdit(status);
    } catch (Exception e) {
      log.warn("rename/item releaseFromEdit failed", e);
    }
  }

  /**
   * Reads the edit revision checkout just committed. A missing summary must not fail the save; the
   * modify pipe still validates the revision the preview load already has.
   */
  private void alignSavedItemWithCheckout(PSCoreItem core, int contentId) {
    try {
      ItemPropertiesSystemFields.useCheckoutEditRevision(core, getItemSummary(contentId, true));
    } catch (Exception e) {
      log.warn(
          "item properties could not read the checkout revision for content id {}", contentId, e);
    }
  }

  /**
   * Copies committed CONTENTSTATUS values onto blank system fields before the content editor
   * modify. Refresh sees the Quick Edit commit from {@code updateContentStatusState}.
   */
  private void preserveBlankContentStatus(PSCoreItem core, int contentId) {
    if (!ItemPropertiesSystemFields.needsBackfill(core)) {
      return;
    }
    try {
      ItemPropertiesSystemFields.preserveBlank(core, getItemSummary(contentId, true));
    } catch (PSErrorException e) {
      log.warn(
          "item properties could not copy content status fields for content id {}", contentId, e);
    }
  }

  /**
   * Carries a checked failure out of {@link TransactionTemplate}, which only propagates runtime
   * exceptions. Unwrapped before the item-properties catch ladder.
   */
  private static final class ItemPropertiesTxException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    ItemPropertiesTxException(Exception cause) {
      super(cause);
    }
  }

  static boolean isFileAssetType(String type) {
    if (StringUtils.isBlank(type)) {
      return false;
    }
    String t = type.trim();
    return "percFileAsset".equalsIgnoreCase(t)
        || "percFile".equalsIgnoreCase(t)
        || "rffFile".equalsIgnoreCase(t);
  }
}
