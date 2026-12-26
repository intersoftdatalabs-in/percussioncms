// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
/** */
package com.percussion.share.dao.impl;

import static com.percussion.share.dao.PSFolderPermissionUtils.getFolderPermission;
import static com.percussion.share.dao.PSFolderPermissionUtils.getUserAcl;
import static com.percussion.share.dao.PSFolderPermissionUtils.hasEveryoneAdminAccess;
import static com.percussion.share.dao.PSFolderPermissionUtils.setFolderPermission;
import static com.percussion.share.service.exception.PSParameterValidationUtils.validateParameters;
import static com.percussion.webservices.PSWebserviceUtils.getItemSummary;
import static com.percussion.webservices.PSWebserviceUtils.getStateById;
import static com.percussion.webservices.PSWebserviceUtils.getUserName;
import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;
import static com.percussion.webservices.PSWebserviceUtils.getWorkflow;
import static java.util.Arrays.asList;
import static java.util.Collections.unmodifiableList;
import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.Validate.isTrue;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.cms.objectstore.PSDisplayFormat;
import com.percussion.cms.objectstore.PSFolder;
import com.percussion.cms.objectstore.PSObjectAclEntry;
import com.percussion.cms.objectstore.PSObjectAclNextNumberReconciler;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.designmanagement.service.IPSFileSystemService.PSInvalidCharacterInFolderNameException;
import com.percussion.i18n.PSLocale;
import com.percussion.i18n.PSI18nUtils;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pathmanagement.data.PSFolderAllowedSitesCatalog;
import com.percussion.pathmanagement.data.PSFolderCommunityCatalog;
import com.percussion.pathmanagement.data.PSFolderCommunityChoice;
import com.percussion.pathmanagement.data.PSFolderDisplayFormatCatalog;
import com.percussion.pathmanagement.data.PSFolderLocaleCatalog;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.pathmanagement.data.PSFolderPermission.Access;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.pathmanagement.data.PSFolderWorkflowCatalog;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService.PSPathNotFoundServiceException;
import com.percussion.pathmanagement.service.IPSPathService.PSReservedNameServiceException;
import com.percussion.pathmanagement.service.impl.PSAssetPathItemService;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.pathmanagement.service.impl.PSRecyclePathItemService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.recycle.service.impl.PSRecycleService;
import com.percussion.security.PSSecurityProvider;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.content.data.PSItemSummary;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.notification.IPSNotificationListener;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.data.PSCommunity;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.data.PSContentStatusHistory;
import com.percussion.services.utils.jspel.PSRoleUtilities;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.IPSGenericDao.LoadException;
import com.percussion.share.dao.PSDateUtils;
import com.percussion.share.dao.PSFolderPathUtils;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.data.PSItemSummaryUtils;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSDataService.DataServiceLoadException;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrorsBuilder;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.ui.IPSUiWs;
import com.percussion.webservices.ui.PSUiWsLocator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.jcr.Node;
import javax.jcr.RepositoryException;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Validate;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.transaction.annotation.Transactional;

@PSSiteManageBean("folderHelper")
@Lazy
@Transactional
public class PSFolderHelper implements IPSFolderHelper {
  /** Description of the folder property. */
  private static final String FOLDER_WORKFLOW_ID_PROPERTY_DESCRIPTION =
      "The workflow ID assigned to the folder";

  /** Description of the allowed sites property for folders */
  private static final String ALLOWED_SITES_PROPERTY_DESCRIPTION =
      "The workflow ID assigned to the folder";

  private static final String FOLDER_RELATE_TYPE = PSRelationshipConfig.TYPE_FOLDER_CONTENT;

  private IPSDataItemSummaryService dataItemSummaryService;
  private IPSContentWs contentWs;
  private IPSIdMapper idMapper;
  private IPSContentDesignWs contentDesignWs;
  private IPSPublisherService pubService;
  private IPSSystemService sysService;
  private IPSSiteManager siteMgr;
  private IPSWorkflowService workflowService;
  private IPSRecycleService recycleService;

  private static final Logger log = LogManager.getLogger(PSFolderHelper.class);

  private final List<String> reservedPathNames =
      List.of("web_resources", "rx_resources", "web-inf", "meta-inf");

  private final List<String> invalidPathNames = List.of(".", "..");

  // A list of characters that can't be used in the file or folder name
  private static final List<Character> INVALID_CHARS =
      List.of('/', '\\', ':', '*', '?', '"', '<', '>', '|', '\'', '%');

  private static final String PAGE_THUMB_ROOT = "/rx_resources/images/TemplateImages/";
  private static final String PAGE_THUMB_SUFFIX = "-page.jpg";
  private static final String RECYCLED_TYPE = PSRelationshipConfig.TYPE_RECYCLED_CONTENT;
  private static final String FOLDER_TYPE = PSRelationshipConfig.TYPE_FOLDER_CONTENT;
  private static final String RECYCLING_ROOT = PSRecycleService.RECYCLING_ROOT;

  /**
   * Intentional publish-to-registry via inner server-startup listener. Not {@code final}: bean is
   * {@code @Transactional}. Justified {@code this-escape} suppress.
   */
  @SuppressWarnings("this-escape")
  @Autowired
  public PSFolderHelper(
      IPSContentWs contentWs,
      IPSDataItemSummaryService dataItemSummaryService,
      IPSContentDesignWs contentDesignWs,
      IPSIdMapper idMapper,
      IPSPublisherService pubService,
      IPSSystemService sysService,
      IPSNotificationService notificationService,
      IPSSiteManager siteMgr,
      IPSWorkflowService workflowService,
      // @Lazy breaks constructor cycles that re-enter folderHelper via recycle →
      // widgetAssetRelationshipService → pageIndexService → pageDaoHelper (and via
      // assetDao → contentItemDao). Class-level @Lazy alone does not break ctor edges.
      // See #2423 / #2437 Docker Rhythmyx startup.
      @Lazy IPSRecycleService recycleService) {
    this.contentWs = contentWs;
    this.dataItemSummaryService = dataItemSummaryService;
    this.idMapper = idMapper;
    this.contentDesignWs = contentDesignWs;
    this.pubService = pubService;
    this.sysService = sysService;
    this.siteMgr = siteMgr;
    this.workflowService = workflowService;
    this.recycleService = recycleService;
    setupServerStartupListener(notificationService);
  }

  /**
   * Registers {@link PSCreateBaseFoldersNotificationListener} for server startup.
   *
   * <p>Final so subclass constructors cannot override registration order.
   *
   * @param notificationService never <code>null</code>.
   */
  protected final void setupServerStartupListener(IPSNotificationService notificationService) {
    if (notificationService != null) {
      PSCreateBaseFoldersNotificationListener listener =
          new PSCreateBaseFoldersNotificationListener();
      notificationService.addListener(EventType.CORE_SERVER_INITIALIZED, listener);
    }
  }

  /**
   * Resets the root assets folder's ACLs to Read/Write for Everyone on server startup.
   *
   * @author adamgent
   */
  protected class PSCreateBaseFoldersNotificationListener implements IPSNotificationListener {

    private String errorMessage =
        "The server could not reset the security on the base asset folders.";

    @Override
    public void notifyEvent(PSNotificationEvent event) {
      notNull(event, "event");
      isTrue(
          EventType.CORE_SERVER_INITIALIZED == event.getType(),
          "Should only be registered for server startup.");

      try {
        log.info("Setting permissions for: " + PSAssetPathItemService.ASSET_ROOT);

        setDefaultPermissions(PSAssetPathItemService.ASSET_ROOT);

      } catch (Exception e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
      }
      log.info("Finished setting permissions for: " + PSAssetPathItemService.ASSET_ROOT);
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#findItemProperties(java.lang.String)
   */
  @Override
  public PSItemProperties findItemProperties(String path) throws Exception {
    return findItemProperties(path, FOLDER_RELATE_TYPE);
  }

  @Override
  public PSItemProperties findItemProperties(String path, String relationshipTypeName)
      throws Exception {
    var id = dataItemSummaryService.pathToId(path, relationshipTypeName);
    isTrue(id != null, "No item found for path: ", path);
    return findItemPropertiesById(id, relationshipTypeName);
  }

  @Override
  public PSItemProperties findItemPropertiesById(String id)
      throws DataServiceLoadException, LoadException {
    return findItemPropertiesById(id, FOLDER_RELATE_TYPE);
  }

  @Override
  public PSItemProperties findItemPropertiesById(String id, String relationshipTypeName)
      throws DataServiceLoadException, LoadException {
    var item = dataItemSummaryService.find(id, relationshipTypeName);
    var guid = idMapper.getGuid(id);
    if (guid == null) {
      throw new DataServiceLoadException("Unable to resolve GUID for id: " + id);
    }
    var contentId = ((PSLegacyGuid) guid).getContentId();
    var compSum = getItemSummary(contentId);

    var wf = getWorkflow(compSum.getWorkflowAppId());
    var state = getStateById(wf, compSum.getContentStateId());
    var pageNode = getPageNode(item);

    var itemId = new PSLegacyGuid(compSum.getHeadLocator());
    // Use interface method — Spring injects a JDK proxy of IPSPublisherService;
    // casting to PSPublisherService throws ClassCastException and empties
    // search/recent result rows (hits still counted via Lucene).
    var pubStatus = pubService.findLastPublishedItemStatus(itemId);
    var publishDate = PSDateUtils.getDateToString(pubStatus == null ? null : pubStatus.getDate());

    var userName = compSum.getContentLastModifier();
    var date = compSum.getContentLastModifiedDate();
    var modifiedInfo = fixupLastModified(itemId, userName, date, state.isPublishable());

    var itemProps = new PSItemProperties();
    itemProps.setId(id);
    itemProps.setName(getItemPropertyName(item, pageNode));
    itemProps.setStatus(state.getName());
    itemProps.setWorkflow(wf.getName());
    itemProps.setLastModifier(modifiedInfo.getFirst());
    itemProps.setLastModifiedDate(modifiedInfo.getSecond());
    itemProps.setLastPublishedDate(publishDate);
    itemProps.setType(getItemPropertyType(item, pageNode));

    var postDate = compSum.getContentPostDate();
    itemProps.setPostDate(PSDateUtils.getDateToString(postDate == null ? null : postDate));

    var schedPubDate = compSum.getContentStartDate();
    itemProps.setScheduledPublishDate(
        PSDateUtils.getDateToString(schedPubDate == null ? null : schedPubDate));

    var unpubDate = compSum.getContentExpiryDate();
    itemProps.setScheduledUnpublishDate(
        PSDateUtils.getDateToString(unpubDate == null ? null : unpubDate));

    var paths = contentWs.findItemPaths(idMapper.getGuid(id));
    var thumbPath = "";
    if (paths.length > 0) {
      var path = PSPathUtils.getFinderPath(paths[0]);
      itemProps.setPath(path);
      if (path.startsWith("/Sites")) {
        var split = StringUtils.split(path, '/');
        var siteName = split[1];
        var thumbUrl = "/Rhythmyx" + PAGE_THUMB_ROOT + siteName + "/" + id + PAGE_THUMB_SUFFIX;
        thumbPath = thumbUrl;
        itemProps.setThumbnailPath(thumbUrl);
      }
    }
    itemProps.setThumbnailPath(thumbPath);
    itemProps.setContentPostDateTz(compSum.getContentPostDateTz());
    return itemProps;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#saveFolderProperties(com.percussion.pathmanagement.data.PSFolderProperties)
   */
  public void saveFolderProperties(PSFolderProperties folderProps) throws PSValidationException {
    validateSaveFolderProperties(folderProps);

    PSFolder folder = contentWs.loadFolder(idMapper.getGuid(folderProps.getId()), false);
    folder.setName(folderProps.getName());
    applyPersistableFolderProperties(folder, folderProps);
    // Permission may be omitted by partial clients; only apply ACL when present
    // so setFolderPermission does not Validate.notNull(null) (#2749).
    if (folderProps.getPermission() != null) {
      setFolderPermission(folder, folderProps.getPermission());
    }

    // Store the workflow ID only if it's greater than zero.
    if (folderProps.getWorkflowId() > 0) {
      folder.setProperty(
          IPSHtmlParameters.SYS_WORKFLOWID,
          Integer.toString(folderProps.getWorkflowId()),
          FOLDER_WORKFLOW_ID_PROPERTY_DESCRIPTION);
    }
    /*
     * If the workflow ID is equals to Integer.MIN_VALUE, then that means
     * that the workflow ID property should be deleted.
     */
    else if (folderProps.getWorkflowId() == Integer.MIN_VALUE) {
      folder.deleteProperty(IPSHtmlParameters.SYS_WORKFLOWID);
    }

    if (folderProps.getAllowedSites() != null) {
      if (folderProps.getAllowedSites().length() > 0) {
        folder.setProperty(
            IPSHtmlParameters.SYS_ALLOWEDSITES,
            folderProps.getAllowedSites(),
            ALLOWED_SITES_PROPERTY_DESCRIPTION);
      } else {
        folder.deleteProperty(IPSHtmlParameters.SYS_ALLOWEDSITES);
      }
    }

    contentWs.saveFolder(folder);
  }

  /**
   * Copy locale, community id, and display-format id from the Folder Security DTO onto the
   * persisted folder. Community name and display-format name are transient on {@link PSFolder} and
   * are not written here (#3206 / #5131). A blank or non-positive display-format id leaves {@code
   * sys_displayformat} alone. A name is not an id.
   */
  static void applyPersistableFolderProperties(PSFolder folder, PSFolderProperties folderProps) {
    if (folder == null || folderProps == null) {
      return;
    }
    if (StringUtils.isNotBlank(folderProps.getLocale())) {
      folder.setLocale(folderProps.getLocale().trim());
    }
    folder.setCommunityId(folderProps.getCommunityId());
    FolderDisplayFormatCatalogRules.ParsedId formatId =
        FolderDisplayFormatCatalogRules.parseId(folderProps.getDisplayFormatId());
    if (formatId.kind() == FolderDisplayFormatCatalogRules.IdKind.POSITIVE) {
      folder.setDisplayFormatPropertyValue(formatId.canonical());
    }
  }

  /**
   * Validates for the specified folder properties, make sure the name is unique among its siblings.
   *
   * @param folderProps the folder properties in question.
   */
  private void validateSaveFolderProperties(PSFolderProperties folderProps)
      throws PSValidationException {
    PSValidationErrorsBuilder builder =
        validateParameters("saveFolderProperties")
            .rejectIfNull("folderProps", folderProps)
            .throwIfInvalid();
    // Reject blank id before idMapper.getGuid — avoids Apache Validate.notNull
    // "The validated object is null" from a missing wire field (#2749).
    builder.rejectIfBlank("id", folderProps.getId()).throwIfInvalid();

    IPSGuid id = idMapper.getGuid(folderProps.getId());
    int folderId = ((PSLegacyGuid) id).getContentId();
    String[] parentPaths = contentWs.findFolderPaths(id);
    // make sure there is a parent folder
    if (parentPaths != null && parentPaths.length == 0) {
      String msg =
          PSI18nUtils.getString(
              "com.percussion.share.dao.impl.PSFolderHelper@Cannot Find Parent Folder",
              PSRoleUtilities.getUserCurrentLocale());
      builder.rejectField("name", msg, folderProps.getName());
      builder.throwIfInvalid();
    }

    // check if the name contains invalid chars
    if (containsInvalidChars(folderProps.getName())) {
      String msg =
          PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Cannot Save Folder",
                  PSRoleUtilities.getUserCurrentLocale())
              + folderProps.getName()
              + PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Folder Name Invalid Characters",
                  PSRoleUtilities.getUserCurrentLocale())
              + getInvalidCharsAsString();
      builder.rejectField("invalidName", msg, folderProps.getName());
      builder.throwIfInvalid();
    }

    // make sure there is no other siblings with the same name
    String path = parentPaths[0] + "/" + folderProps.getName();
    IPSGuid itemId = contentWs.getIdByPath(path);
    int contentId = (itemId != null) ? ((PSLegacyGuid) itemId).getContentId() : -1;
    if (contentId != -1 && contentId != folderId) {
      String msg =
          PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Cannot Save Folder",
                  PSRoleUtilities.getUserCurrentLocale())
              + folderProps.getName()
              + PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Object Same Name Exists",
                  PSRoleUtilities.getUserCurrentLocale());
      builder.rejectField("name", msg, folderProps.getName());
      builder.throwIfInvalid();
    }

    // If reserved folder name in ROOT directory then throw exception
    if ((path.split("/")).length == 5 && !validateFolderReservedName(folderProps.getName())) {
      String msg =
          PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Cannot Save Folder",
                  PSRoleUtilities.getUserCurrentLocale())
              + folderProps.getName()
              + PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Reserved Folder Name",
                  PSRoleUtilities.getUserCurrentLocale());
      builder.rejectField("reservedName", msg, folderProps.getName());
      builder.throwIfInvalid();
    }

    // If name starts with .(dot) or .. (double dot) then throw exception
    if (!validateFolderName(folderProps.getName())) {
      String msg =
          PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Cannot Save Folder",
                  PSRoleUtilities.getUserCurrentLocale())
              + folderProps.getName()
              + PSI18nUtils.getString(
                  "com.percussion.share.dao.impl.PSFolderHelper@Reserved Folder Name",
                  PSRoleUtilities.getUserCurrentLocale());
      builder.rejectField("reservedName", msg, folderProps.getName());
      builder.throwIfInvalid();
    }
  }

  /**
   * Validates the folder name, make sure the name is valid.
   *
   * @param name the folder name in question.
   */
  private boolean validateFolderName(String name) {
    notEmpty(name);

    for (String invalidName : invalidPathNames) {
      if (invalidName.equalsIgnoreCase(name)) {
        log.info("Folder name uses an invalid word of the system: " + name);
        return false;
      }
    }

    return true;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#findFolderProperties(java.lang.String)
   */
  public PSFolderProperties findFolderProperties(String id) throws PSValidationException {
    notNull(id);
    notEmpty(id);

    PSFolder folder = loadFolder(id);

    PSFolderProperties props = new PSFolderProperties();
    props.setId(id);
    props.setName(folder.getName());
    PSFolderPermission permission = getFolderPermission(folder);
    // Never return a null permission DTO — clients and save re-hydrate need it (#2749).
    if (permission == null) {
      permission = new PSFolderPermission();
    }
    props.setPermission(permission);

    // Community / locale / display-format parity for Folder Security panel (#2410 / #2749).
    props.setCommunityId(folder.getCommunityId());
    if (folder.getCommunityName() != null) {
      props.setCommunityName(folder.getCommunityName());
    }
    if (folder.getLocale() != null) {
      props.setLocale(folder.getLocale());
    }
    PSFolderDisplayFormatCatalog formatCatalog = null;
    if (StringUtils.isBlank(folder.getDisplayFormatName())
        && FolderDisplayFormatCatalogRules.parseId(folder.getDisplayFormatPropertyValue()).kind()
            == FolderDisplayFormatCatalogRules.IdKind.POSITIVE) {
      formatCatalog = listFolderDisplayFormatCatalog();
    }
    FolderDisplayFormatCatalogRules.copyOntoProperties(
        props,
        folder.getDisplayFormatPropertyValue(),
        folder.getDisplayFormatName(),
        formatCatalog);

    String folderPropertyValue = folder.getPropertyValue(IPSHtmlParameters.SYS_WORKFLOWID);
    props.setWorkflowId(
        StringUtils.isEmpty(folderPropertyValue) ? -1 : Integer.parseInt(folderPropertyValue));

    String allowedSitesFolderPropertyValue =
        folder.getPropertyValue(IPSHtmlParameters.SYS_ALLOWEDSITES);
    props.setAllowedSites(allowedSitesFolderPropertyValue);

    return props;
  }

  @Override
  public PSFolderWorkflowCatalog listFolderWorkflowCatalog() {
    if (workflowService == null) {
      return FolderWorkflowCatalogRules.fromSummaries(null);
    }
    return FolderWorkflowCatalogRules.fromSummaries(workflowService.findWorkflowSummariesByName(""));
  }

  @Override
  public boolean isAssignableFolderWorkflow(int workflowId) {
    if (workflowId <= 0) {
      return false;
    }
    return FolderWorkflowCatalogRules.contains(listFolderWorkflowCatalog(), workflowId);
  }

  @Override
  public PSFolderCommunityCatalog listFolderCommunityCatalog() {
    try {
      IPSBackEndRoleMgr roles = PSRoleMgrLocator.getBackEndRoleManager();
      if (roles == null) {
        return FolderCommunityCatalogRules.fromChoices(null);
      }
      List<PSCommunity> communities = roles.findCommunitiesByName(null);
      List<PSFolderCommunityChoice> raw = new ArrayList<>();
      if (communities != null) {
        for (PSCommunity community : communities) {
          if (community == null) {
            continue;
          }
          PSFolderCommunityChoice choice = new PSFolderCommunityChoice();
          choice.setId(Long.toString(community.getId()));
          choice.setName(community.getName());
          raw.add(choice);
        }
      }
      return FolderCommunityCatalogRules.fromChoices(raw);
    } catch (RuntimeException ex) {
      log.debug("Could not catalog communities for folder assignment: {}", ex.toString());
      return FolderCommunityCatalogRules.fromChoices(null);
    }
  }

  @Override
  public boolean isAssignableFolderCommunity(int communityId) {
    if (communityId <= 0) {
      return false;
    }
    return FolderCommunityCatalogRules.contains(listFolderCommunityCatalog(), communityId);
  }

  @Override
  public PSFolderLocaleCatalog listFolderLocaleCatalog() {
    try {
      if (contentWs == null) {
        return FolderLocaleCatalogRules.fromChoices(null);
      }
      List<PSLocale> locales = contentWs.loadLocales(null, null);
      return FolderLocaleCatalogRules.fromChoices(FolderLocaleCatalogRules.choicesFromLocales(locales));
    } catch (RuntimeException ex) {
      log.debug("Could not catalog locales for folder assignment: {}", ex.toString());
      return FolderLocaleCatalogRules.fromChoices(null);
    }
  }

  @Override
  public boolean isAssignableFolderLocale(String localeCode) {
    if (StringUtils.isBlank(localeCode)) {
      return false;
    }
    return FolderLocaleCatalogRules.contains(listFolderLocaleCatalog(), localeCode);
  }

  @Override
  public PSFolderDisplayFormatCatalog listFolderDisplayFormatCatalog() {
    try {
      IPSUiWs uiws = PSUiWsLocator.getUiWebservice();
      if (uiws == null) {
        return FolderDisplayFormatCatalogRules.fromFormats(null);
      }
      List<PSDisplayFormat> formats = uiws.loadDisplayFormats(null);
      return FolderDisplayFormatCatalogRules.fromFormats(formats);
    } catch (RuntimeException ex) {
      log.debug("Could not catalog display formats for folder assignment: {}", ex.toString());
      return FolderDisplayFormatCatalogRules.fromFormats(null);
    }
  }

  @Override
  public boolean isAssignableFolderDisplayFormat(String displayFormatId) {
    if (FolderDisplayFormatCatalogRules.parseId(displayFormatId).kind()
        != FolderDisplayFormatCatalogRules.IdKind.POSITIVE) {
      return false;
    }
    return FolderDisplayFormatCatalogRules.contains(
        listFolderDisplayFormatCatalog(), displayFormatId);
  }

  @Override
  public PSFolderAllowedSitesCatalog listFolderAllowedSitesCatalog() {
    try {
      if (siteMgr == null) {
        return FolderAllowedSitesCatalogRules.fromSites(null);
      }
      return FolderAllowedSitesCatalogRules.fromSites(siteMgr.findAllSites());
    } catch (RuntimeException ex) {
      log.debug("Could not catalog publish sites for folder assignment: {}", ex.toString());
      return FolderAllowedSitesCatalogRules.fromSites(null);
    }
  }

  @Override
  public boolean isAssignableFolderAllowedSites(String allowedSites) {
    FolderAllowedSitesCatalogRules.Parsed parsed =
        FolderAllowedSitesCatalogRules.parse(allowedSites);
    if (parsed.kind() != FolderAllowedSitesCatalogRules.Kind.LIST) {
      return false;
    }
    return FolderAllowedSitesCatalogRules.containsAll(
        listFolderAllowedSitesCatalog(), parsed.canonical());
  }

  @Override
  public String getFolderPath(String path) {
    if (path.startsWith("/Assets") || path.startsWith("//Assets")) {
      return (path.startsWith("//Assets"))
          ? PSAssetPathItemService.ASSET_ROOT_SUB + path.substring(1)
          : PSAssetPathItemService.ASSET_ROOT_SUB + path;
    }

    return (path.startsWith("//")) ? path : "/" + path;
  }

  /**
   * Loads the specified folder.
   *
   * @param id the ID of the folder, assumed not blank.
   * @return the specified folder, never <code>null</code>.
   * @throws PSValidationException if cannot find the specified folder.
   */
  private PSFolder loadFolder(String id) throws PSValidationException {
    return loadFolder(id, true);
  }

  private PSFolder loadFolder(String id, boolean loadTransientData)
      throws PSValidationException {
    try {
      // loadTransientData=true so community/display-format names are available
      // on the Folder Security / properties panel (#2410 / #2749).
      PSFolder folder = contentWs.loadFolder(idMapper.getGuid(id), loadTransientData);
      if (folder == null) {
        PSValidationErrorsBuilder builder = validateParameters("findFolderProperties");
        builder
            .reject("invalid.folder.id", "Cannot find folder with id = \"" + id + "\".")
            .throwIfInvalid();
      }
      return folder;
    } catch (PSErrorException e) {
      PSValidationErrorsBuilder builder = validateParameters("findFolderProperties");
      builder
          .reject("invalid.folder.id", "Cannot find folder with id = \"" + id + "\".")
          .throwIfInvalid();
      return null;
    }
  }

  /**
   * Gets the parent folder ID for the specified item.
   *
   * @param itemId the ID of the item, assumed not <code>null</code>.
   * @param isRequired if <code>true</code>, then the returned value can never be <code>null</code>;
   *     otherwise the returned value may be <code>null</code> if there is no parent folder.
   * @return the folder ID, never <code>null</code> if <code>isRequired</code> is <code>true</code>.
   *     It may be <code>null</code> if cannot find parent folder and <code>isRequired</code> is
   *     <code>false</code>.
   */
  private PSItemSummary getParentFolder(IPSGuid itemId, boolean isRequired)
      throws PSValidationException {
    List<PSItemSummary> parents = contentWs.findFolderParents(itemId, false);
    if (parents.isEmpty() && (!isRequired)) return null;

    if (parents.isEmpty()) {
      PSValidationErrorsBuilder builder = validateParameters("findParentFolder");
      builder
          .reject("invalid.item.id", "Cannot find parent folder with id = \"" + itemId + "\".")
          .throwIfInvalid();
      return null;
    }

    return parents.get(0);
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#getParentFolderId(com.percussion.utils.guid.IPSGuid)
   */
  public IPSGuid getParentFolderId(IPSGuid itemId) throws PSValidationException {
    PSItemSummary parent = getParentFolder(itemId, true);
    return parent.getGUID();
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#getParentFolderId(com.percussion.utils.guid.IPSGuid, boolean)
   */
  public IPSGuid getParentFolderId(IPSGuid itemId, boolean isRequired)
      throws PSValidationException {
    PSItemSummary parent = getParentFolder(itemId, isRequired);
    return (parent == null) ? null : parent.getGUID();
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#addFolderAccessLevel(com.percussion.pathmanagement.data.PSPathItem)
   */
  public PSPathItem setFolderAccessLevel(PSPathItem item)
      throws PSValidationException, PSNotFoundException {
    // FIXME Change this. We need to skip PSPathItem that point
    // to the file system.
    if (StringUtils.startsWith(item.getType(), "FS")) return item;

    String folderId = item.getId();
    if ("site".equals(item.getType())) {
      // note, the getId() method returns the name of the site in current implementation.
      IPSSite site = siteMgr.loadSite(item.getId());
      IPSGuid id = contentWs.getIdByPath(site.getFolderRoot());

      if (id == null) {
        log.warn(
            "Invalid Site record detect for site:"
                + site.getName()
                + " missing site folder.  Attempting to auto correct...");
        return item;
      }
      folderId = idMapper.getString(id);

    } else if (item.isLeaf() && (!item.isFolder())) {
      IPSGuid folderGuid = getParentFolderId(idMapper.getGuid(item.getId()));
      folderId = idMapper.getString(folderGuid);
    }
    applyPageMobilePreview(item, siteMgr);
    if (folderId != null) {
      PSFolderPermission.Access acl = getFolderAccessLevel(folderId, isRecyclingRow(item));
      item.setAccessLevel(acl);
    }
    return item;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#setFolderAccessLevel(java.util.List)
   */
  public List<PSPathItem> setFolderAccessLevel(List<PSPathItem> children) {
    PSFolderPermission.Access parentAcl = null;
    for (PSPathItem item : children) {
      try {
        // FIXME Change this. We need to skip PSPathItem that point
        // to the file system.
        if (StringUtils.startsWith(item.getType(), "FS")) continue;

        if (item.isLeaf() && (!item.isFolder())) {
          if (parentAcl == null) {
            setFolderAccessLevel(item);
            parentAcl = item.getAccessLevel();
          } else {
            item.setAccessLevel(parentAcl);
          }
        } else {
          setFolderAccessLevel(item);
        }
      } catch (Exception e) {
        log.warn("Error processing folder permissions for:" + item.getFolderPath());
        log.debug("Exception was:", e);
      }
    }

    return children;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#getFolderAccessLevel(java.lang.String)
   */
  public PSFolderPermission.Access getFolderAccessLevel(String id) throws PSValidationException {
    return getFolderAccessLevel(id, false);
  }

  /**
   * Folder access level for listing rows. Recycling-bin rows have no live folder path, so the
   * transient path lookup in {@link IPSContentWs#loadFolder} throws and — escaping the content
   * service transaction — marks the listing transaction rollback-only before this helper can
   * catch it (bin listing 500, folder purge/restore 404, #6257). Loading those rows without
   * transient data keeps their stored ACL while live-folder behavior is unchanged.
   *
   * @param id folder id, never blank
   * @param recycledRow {@code true} when the row lives under the Recycling root
   */
  PSFolderPermission.Access getFolderAccessLevel(String id, boolean recycledRow)
      throws PSValidationException {
    String userName = getUserName();
    List<String> roles = getUserRoles();
    PSFolder folder = recycledRow ? loadFolder(id, false) : loadFolder(id);
    return getUserPermission(folder, userName, roles);
  }

  /**
   * True when the listing row lives under the Recycling root ({@code
   * //Folders/$System$/Recycling}). Recycled rows keep their stored ACL but resolve no live
   * folder path, so callers must avoid transient folder loads for them (#6257).
   */
  static boolean isRecyclingRow(PSPathItem item) {
    if (item == null) {
      return false;
    }
    String folderPath = item.getFolderPath();
    if (StringUtils.isBlank(folderPath)) {
      List<String> paths = item.getFolderPaths();
      folderPath = (paths == null || paths.isEmpty()) ? null : paths.get(0);
    }
    return !StringUtils.isBlank(folderPath) && folderPath.startsWith(RECYCLING_ROOT);
  }

  /**
   * Get the users permission to the folder, ensuring the folder has the correct admin access set.
   *
   * @param folder
   * @param userName
   * @param roles
   */
  private PSFolderPermission.Access getUserPermission(
      PSFolder folder, String userName, List<String> roles) {
    PSPair<Access, Boolean> result = getUserAcl(folder, userName, roles);
    // getUserAcl may add Designer/Admin in memory. Persisting that on a read
    // allocates a PSX_OBJECTACL id and marks the request rollback-only on H2
    // (#4798). The access check uses the in-memory ACL.
    if (result.getSecond() && persistAclRepairOnRead()) {
      contentWs.saveFolder(folder);
    }

    return result.getFirst();
  }

  /**
   * Read-path ACL repair must not write. Writes belong to folder save.
   *
   * @return {@code false}; kept as a method so tests lock the #4798 behavior
   */
  static boolean persistAclRepairOnRead() {
    return false;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#moveItem(java.lang.String, java.lang.String)
   */
  public void moveItem(String targetFolderPath, String itemPath, boolean isFolder) {
    IPSGuid tgtFolderId = contentWs.getIdByPath(targetFolderPath);
    IPSGuid itemId = contentWs.getIdByPath(itemPath);

    if (tgtFolderId == null || itemId == null) {
      // target folder or item path no longer exists, so don't attempt the move
      return;
    }

    int index = itemPath.lastIndexOf('/');
    if (itemPath.length() == index + 1) // if last char is '/'
    {
      index = itemPath.substring(0, index).lastIndexOf('/');
    }
    String srcFolderPath = itemPath.substring(0, index);
    IPSGuid srcFolderId = contentWs.getIdByPath(srcFolderPath);

    validateMovedItemAndFolder(srcFolderPath, targetFolderPath);

    contentWs.moveFolderChildren(
        srcFolderId, tgtFolderId, Collections.singletonList(itemId), false);
    if (isFolder) handleRemoveAllowedSites(itemId);
  }

  /**
   * Helper to remove the allowed sites property from the folder that's being moved. Cases: - If the
   * folder is a root level folder and it's moved to another subfolder it's removed - If the folder
   * is not a root level folder and it's moved to a non root location, there was no property already
   * - If the folder is not a root level folder and it's moved to be a root location, it's cleaned
   * as well. The only validation here is if the folder cannot be found (the id is not from a
   * folder). In that case nothing's done
   *
   * @author federicoromanelli
   * @param itemId - the id of the folder item to remove the property from
   */
  private void handleRemoveAllowedSites(IPSGuid itemId) {
    try {
      PSFolder folder = contentWs.loadFolder(itemId, false);
      folder.deleteProperty(IPSHtmlParameters.SYS_ALLOWEDSITES);
    } catch (PSErrorException e) {
      log.debug("handleRemoveAllowedSites: item is not a folder", e);
    }
  }

  /**
   * Validating the specified target and folders. Both folders must be under the same common root
   * folder, for example, their can be one of the following: //Sites/<site-name>/... (for site
   * folders) //Folders/... (for Assets folders)
   *
   * @param srcFolderPath the path of the source folder, assumed not <code>null</code>.
   * @param tgtFolderPath the path of the target folder, assumed not <code>null</code>.
   */
  private void validateMovedItemAndFolder(String srcFolderPath, String tgtFolderPath) {
    List<IPSGuid> srcIds = contentWs.findPathIds(srcFolderPath);
    List<IPSGuid> tgtIds = contentWs.findPathIds(tgtFolderPath);

    if (srcIds.size() < 2)
      throw new IllegalArgumentException(
          "Source folder (path=" + srcFolderPath + ") is not under a site or assets");

    if (tgtIds.size() < 2)
      throw new IllegalArgumentException(
          "Target folder (path=" + tgtFolderPath + ") is not under a site or assets");

    if (!srcIds.get(0).equals(tgtIds.get(0))) {
      throw new IllegalArgumentException(
          "Target folder (path="
              + tgtFolderPath
              + ") and source folder (path="
              + srcFolderPath
              + ") are not under the same site or assets.");
    }

    int rootId = ((PSLegacyGuid) srcIds.get(0)).getContentId();
    if (rootId == SITES_ID) {
      if (!srcIds.get(1).equals(tgtIds.get(1))) {
        throw new IllegalArgumentException(
            "Target folder (path="
                + tgtFolderPath
                + ") and source folder (path="
                + srcFolderPath
                + ") are not under the same site.");
      }
    }
  }

  /** The folder ID for all sites. */
  private static int SITES_ID = 2;

  @Override
  public PSPair<String, String> fixupLastModified(
      IPSGuid id, String userName, Date lastModified, boolean isPublishable) {
    Validate.notNull(id);
    Validate.notEmpty(userName);
    Validate.notNull(lastModified);

    if (isPublishable) {
      // if the item is in public/live state, which may be transfered the system during publishing
      // unfortunately, workflow transition also "touches" both last-modifier & date of the
      // compoment summary,
      // so we need to get the modifier and date from the history - last check in/out
      PSContentStatusHistory hist = sysService.findLastCheckInOut(id);
      if (hist != null) {
        userName = hist.getLastModifierName();
        lastModified = hist.getLastModifiedDate();
      }
    }
    String modifiedDate = PSDateUtils.getDateToString(lastModified);
    if (PSSecurityProvider.INTERNAL_USER_NAME.equalsIgnoreCase(userName))
      userName = PSItemProperties.SYSTEM_USER;

    return new PSPair<>(userName, modifiedDate);
  }

  /**
   * Gets the page node for the given item.
   *
   * @param item the item in question, assumed not <code>null</code>.
   * @return page node if the item is a page. It is <code>null</code> if the item in question is not
   *     a page.
   */
  private Node getPageNode(IPSItemSummary item) {
    if (!IPSPageService.PAGE_CONTENT_TYPE.equals(item.getType())) {
      return null;
    }

    IPSGuid pageId = idMapper.getGuid(item.getId());
    List<Node> nodes = contentDesignWs.findNodesByIds(asList(pageId), false);
    return nodes.get(0);
  }

  /**
   * Gets the name for an assert; but link text for a page.
   *
   * @param item the item in question, assumed not <code>null</code>.
   * @param pageNode the page node of the item. It is <code>null</code> if the item is not a page.
   * @return name or link text of the item, never <code>null</code>.
   */
  private String getItemPropertyName(IPSItemSummary item, Node pageNode) throws LoadException {
    if (pageNode == null) {
      return item.getName();
    }
    try {
      return pageNode.getProperty("rx:resource_link_title").getValue().getString();
    } catch (RepositoryException e) {
      String msg = "Failed to get \"rx:templateid\" from page node, page id = " + item.getId();
      log.error(msg, e);
      throw new LoadException(msg, e);
    }
  }

  /**
   * Gets the content type label for an asset; but template name for a page.
   *
   * @param item the item in question, assumed not <code>null</code>.
   * @param pageNode the page node of the item. It is <code>null</code> if the item is not a page.
   * @return content type label or template name of the item, never <code>null</code>.
   */
  private String getItemPropertyType(IPSItemSummary item, Node pageNode) throws LoadException {
    if (pageNode == null) {
      return item.getLabel();
    }

    String templateId = null;
    try {
      templateId = pageNode.getProperty("rx:templateid").getValue().getString();
    } catch (RepositoryException e) {
      String msg = "Failed to get \"rx:templateid\" from page node, page id = " + item.getId();
      log.error(msg, e);
      throw new LoadException(msg, e);
    }
    return resolveTemplateName(templateId, item.getLabel());
  }

  /**
   * Resolves the display name for a page's {@code rx:templateid} value (#9154). User/site
   * templates are legacy content items, so their guids (finder-form {@code 16777215-101-<id>} or
   * legacy-form {@code 1-101-<id>}) resolve through {@code contentWs.findItems}. Base/assembly
   * templates carry a TEMPLATE-type guid (for example {@code 0-4-1016}); {@code findItems}
   * validates {@code PSLegacyGuid} and rejected those ids, failing the whole {@code
   * findItemPropertiesById} enrichment so site-impact owner pages never landed in {@code
   * ownerPages}. Resolve those through the assembly service instead, and fall back to {@code
   * fallback} (the item label) whenever the name cannot be resolved — a display-name lookup must
   * not fail item enrichment.
   *
   * @param templateId the raw {@code rx:templateid} property value, may be blank
   * @param fallback label returned when the template name cannot be resolved, may be {@code null}
   * @return the template name, or {@code fallback} when unresolvable
   */
  String resolveTemplateName(String templateId, String fallback) {
    if (StringUtils.isBlank(templateId)) {
      return fallback;
    }
    IPSGuid guid;
    try {
      guid = idMapper.getGuid(templateId.trim());
    } catch (Exception e) {
      log.warn(
          "Could not parse template id {} for display name; using fallback. Error: {}",
          templateId,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return fallback;
    }
    if (guid instanceof PSLegacyGuid) {
      try {
        List<PSItemSummary> templates =
            contentWs.findItems(Collections.singletonList(guid), false);
        if (templates != null && !templates.isEmpty() && templates.get(0) != null
            && StringUtils.isNotBlank(templates.get(0).getName())) {
          return templates.get(0).getName();
        }
      } catch (Exception e) {
        log.warn(
            "Could not resolve legacy template name for {}; using fallback. Error: {}",
            templateId,
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
      return fallback;
    }
    try {
      var tpl = PSAssemblyServiceLocator.getAssemblyService().loadUnmodifiableTemplate(guid);
      if (tpl != null && StringUtils.isNotBlank(tpl.getName())) {
        return tpl.getName();
      }
    } catch (Exception e) {
      log.warn(
          "Could not resolve base template name for {}; using fallback. Error: {}",
          templateId,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
    return fallback;
  }

  public String findPathFromLegacyFolderId(Number id) throws Exception {
    notNull(id, "id");
    isTrue(id.intValue() > 0, "Id must be greater than zero");
    PSLocator locator = new PSLocator(id.intValue(), -1);
    IPSGuid guid = idMapper.getGuid(idMapper.getString(locator));
    String[] paths = contentWs.findItemPaths(guid);
    return (paths.length == 0) ? "" : paths[0];
  }

  @Override
  public Number findLegacyFolderIdFromPath(String path) throws Exception {
    IPSItemSummary folder = findFolder(path);
    return idMapper.getGuid(folder.getId()).getUUID();
  }

  public void removeItem(String path, String itemId, boolean purgeItem) throws PSErrorsException {
    validatePath(path);

    if (purgeItem) {
      IPSGuid guid = idMapper.getGuid(itemId);
      contentWs.removeFolderChildren(path, asList(guid), true);
    } else {
      int iGuid = idMapper.getContentId(itemId);
      recycleService.recycleItem(iGuid);
    }
  }

  /**
   * Gets the path for the item in recycling bin or vice versa. E.G if a path
   * //Sites/a-site/test-folder/ is passed in, the corresponding opposite path would be
   * //Folders/$System$/Recycling/Sites/a-site/test-folder.
   *
   * @param path the path to fetch the opposite path for.
   * @return a string with the path of the item inside or outside of the recycle bin.
   */
  public static String getOppositePath(String path) {
    StringBuilder pathToCheck = new StringBuilder(path);
    if (path.startsWith(PSRecycleService.RECYCLING_ROOT)) {
      pathToCheck.replace(0, PSRecycleService.RECYCLING_ROOT.length(), "/");
    }
    pathToCheck = PSRecycleService.attachPathPrefix(pathToCheck);
    if (path.startsWith(PSRecycleService.RECYCLING_ROOT)) {
      return pathToCheck.toString();
    }
    if (pathToCheck.charAt(1) == '/') {
      pathToCheck.replace(0, 1, ""); // remove first slash
    }
    pathToCheck.insert(0, RECYCLING_ROOT);
    return pathToCheck.toString();
  }

  public void addItem(String path, String id)
      throws PSErrorException, IPSDataService.DataServiceNotFoundException {
    validatePath(path);
    createFolder(path);
    IPSGuid guid = idMapper.getGuid(id);
    contentWs.addFolderChildren(path, asList(guid));
  }

  public List<IPSItemSummary> findItems(String path) throws PSDataServiceException {
    PathTarget p = pathTarget(path);
    if (p.isToNothing()) return new ArrayList<>();
    List<PSDataItemSummary> sums = dataItemSummaryService.findFolderChildren(p.getItem().getId());
    return new ArrayList<>(sums);
  }

  @Override
  public List<IPSItemSummary> findChildItems(String folderId) throws PSDataServiceException {
    if (isBlank(folderId)) {
      return new ArrayList<>();
    }
    List<PSDataItemSummary> sums = dataItemSummaryService.findFolderChildren(folderId);
    return new ArrayList<>(sums);
  }

  @Override
  public List<IPSItemSummary> findItems(String path, boolean foldersOnly)
      throws DataServiceLoadException, Exception {
    if (!foldersOnly) return findItems(path);

    PathTarget p = pathTarget(path);
    if (p.isToNothing()) return new ArrayList<>();
    List<PSDataItemSummary> sums = dataItemSummaryService.findChildFolders(p.getItem().getId());
    return new ArrayList<>(sums);
  }

  public List<String> findChildren(String path) throws DataServiceLoadException, Exception {
    List<IPSItemSummary> sums = findItems(path);
    List<String> paths = new ArrayList<>();
    for (IPSItemSummary sum : sums) {
      if (sum.isFolder()) {
        String p = concatPath(path, sum.getName());
        paths.add(p);
      }
    }
    return paths;
  }

  public List<String> findItemIdsByPath(String path) throws Exception {
    List<String> results = new ArrayList<>();
    List<Integer> ids = contentWs.findItemIdsByFolder(path);
    if (ids == null) return results;

    for (Integer id : ids) {
      results.add(idMapper.getString(new PSLocator(id)));
    }

    return results;
  }

  public String concatPath(String start, String... end) {
    return PSFolderPathUtils.concatPath(start, end);
  }

  @Override
  public PathTarget pathTarget(String path) throws IPSDataService.DataServiceNotFoundException {
    return pathTarget(path, true);
  }

  @Override
  public PathTarget pathTarget(String path, boolean shouldRecycle)
      throws IPSDataService.DataServiceNotFoundException {
    validatePath(path);
    String relType = shouldRecycle ? FOLDER_RELATE_TYPE : RECYCLED_TYPE;
    String id = dataItemSummaryService.pathToId(path, relType);
    if (id == null) return new PathTarget(path);

    IPSItemSummary item;
    try {
      // if we are purging we need to call recycled type
      // as the item is already in the recycle bin.
      item = dataItemSummaryService.find(id, relType);
    } catch (Exception e) {
      return new PathTarget(path, e);
    }

    return new PathTarget(path, item);
  }

  public void createFolder(String path)
      throws PSErrorException, IPSDataService.DataServiceNotFoundException {
    createFolder(path, null);
  }

  public void createFolder(String path, PSFolderPermission.Access acl)
      throws PSErrorException, IPSDataService.DataServiceNotFoundException {
    validatePath(path);
    PathTarget p = pathTarget(path);
    if (p.isToNothing()) {
      try {
        List<PSFolder> folders = contentWs.addFolderTree(path, false);
        if (acl == null) {
          acl = PSFolderPermission.Access.ADMIN;
        }
        // folders contains any new folders.  If path already exists it will be empty.
        for (PSFolder folder : folders) {
          // set permission
          setFolderPermission(folder, acl);
          contentWs.saveFolder(folder);
        }

      } catch (PSErrorResultsException e) {
        throw new PSErrorResultsExceptionDecorator("Failed to create folder", e);
      }
    }
  }

  /**
   * Sets the default ACL on a folder path. An exception will be thrown if the folder path is not a
   * path to a valid folder.
   *
   * @param path never <code>null</code> or empty.
   */
  public void setDefaultPermissions(String path) {
    notEmpty(path, "path");

    // Seed NEXTNR=1000 allocates SYSID 1001, already used by cmsTableData Everyone (#3282).
    boolean advanced = PSObjectAclNextNumberReconciler.reconcileOnServer();
    if (advanced) {
      log.info("Advanced PSX_OBJECTACL NEXTNUMBER past existing SYSID values before ACL persist");
    }

    IPSGuid id = contentWs.getIdByPath(path);
    PSFolder folder = contentWs.loadFolder(id, false);

    if (shouldSkipDefaultAclRewrite(folder)) {
      log.info("Skipping default ACL rewrite for {} — Everyone already has ADMIN", path);
      return;
    }

    // Set ADMIN for everyone
    setFolderPermission(folder, PSFolderPermission.Access.ADMIN);

    contentWs.saveFolder(folder);
  }

  /**
   * Default asset-root ACL rewrite is idempotent when virtual Everyone already has ADMIN. Adding
   * Admin/Designer ROLE rows on every start would allocate new SYSIDs.
   */
  static boolean shouldSkipDefaultAclRewrite(PSFolder folder) {
    return hasEveryoneAdminAccess(folder);
  }

  /**
   * The legacy ACL system uses a dangerous integer for user types. This an adapter for the user
   * type integer constants.
   *
   * @author adamgent
   */
  protected enum UserType {
    USER(PSObjectAclEntry.ACL_ENTRY_TYPE_USER),
    ROLE(PSObjectAclEntry.ACL_ENTRY_TYPE_ROLE),
    VIRTUAL(PSObjectAclEntry.ACL_ENTRY_TYPE_VIRTUAL);

    private int legacyValue;

    public int getLegacyValue() {
      return legacyValue;
    }

    private UserType(int legacyValue) {
      this.legacyValue = legacyValue;
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#deleteFolder(java.lang.String)
   */
  public void deleteFolder(String path) throws Exception {
    deleteFolder(path, true);
  }

  /** {@inheritDoc} */
  public void deleteFolder(String path, boolean recycleFolder) throws Exception {
    PathTarget p = pathTarget(path, recycleFolder);
    if (p.isToSomething()) {
      String id = p.getItem().getId();
      IPSGuid guid = idMapper.getGuid(id);
      // ignore folder permissions during the delete folder operation.
      if (recycleFolder) {
        recycleService.recycleFolder(guid);
      } else {
        contentWs.deleteFolders(asList(guid), false, false);
      }
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#validateFolderPermissionForDelete(java.lang.String)
   */
  public boolean validateFolderPermissionForDelete(String folderId) {
    notNull(folderId);
    notEmpty(folderId);

    if (!hasFolderPermission(folderId, PSFolderPermission.Access.ADMIN)) return false;

    String userName = getUserName();
    List<String> roles = getUserRoles();
    IPSGuid id = idMapper.getGuid(folderId);
    List<PSFolder> subFolders = contentWs.findDescendantFolders(id);

    for (PSFolder subFolder : subFolders) {
      PSFolderPermission.Access access = getUserPermission(subFolder, userName, roles);
      if ((access != PSFolderPermission.Access.ADMIN)) return false;
    }
    return true;
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#hasFolderPermission(java.lang.String, com.percussion.pathmanagement.data.PSFolderPermission.Access)
   */
  public boolean hasFolderPermission(String folderId, PSFolderPermission.Access acl) {
    notNull(folderId);
    notEmpty(folderId);

    IPSGuid id = idMapper.getGuid(folderId);
    String userName = getUserName();
    List<String> roles = getUserRoles();
    PSFolder folder = contentWs.loadFolder(id, false);
    PSFolderPermission.Access access = getUserPermission(folder, userName, roles);
    if (acl == PSFolderPermission.Access.ADMIN) {
      return access == PSFolderPermission.Access.ADMIN;
    } else if (acl == PSFolderPermission.Access.WRITE) {
      return access == PSFolderPermission.Access.WRITE || access == PSFolderPermission.Access.ADMIN;
    }

    // otherwise, READ access is the lowest level
    return true;
  }

  public void renameFolder(String path, String name)
      throws PSReservedNameServiceException,
          PSInvalidCharacterInFolderNameException,
          IPSDataService.DataServiceNotFoundException {
    if (StringUtils.isBlank(name)) {
      throw new IllegalArgumentException("name may not be blank");
    }
    // If reserved folder name in ROOT directory then throw exception
    if ((path.split("/")).length == 5 && !validateFolderReservedName(name)) {
      throw new PSReservedNameServiceException(
          "Cannot rename folder because that name is a reserved folder name");
    }

    // If name starts with .(dot) or .. (double dot) then throw exception
    if (!validateFolderName(name)) {
      throw new PSReservedNameServiceException(
          "Cannot rename folder because the name '" + name + "' is not valid");
    }

    // check if the name contains invalid chars
    if (containsInvalidChars(name)) {
      throw new PSInvalidCharacterInFolderNameException(getInvalidCharsAsString());
    }

    PathTarget p = pathTarget(path);
    if (p.isToSomething()) {
      String id = dataItemSummaryService.pathToId(path);
      IPSGuid guid = idMapper.getGuid(id);
      PSFolder folder = contentWs.loadFolder(guid, false);
      folder.setName(name);
      contentWs.saveFolder(folder);
    }
  }

  /**
   * Checks if the name contains an invalid character.
   *
   * @param name the name to check. Assumed not <code>null</code>
   * @return <code>true</code> if the name contains an invalid character. <code>false</code>
   *     otherwise.
   */
  private boolean containsInvalidChars(String name) {
    for (Character invalidChar : INVALID_CHARS) {
      if (StringUtils.contains(name, invalidChar)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Builds a string containing the invalid characters separated with a blank
   * space.
   *
   * @return a String object, may be empty but never <code>null<code>
   */
  private String getInvalidCharsAsString() {
    var chars = new StringBuilder();
    INVALID_CHARS.forEach(ch -> chars.append(ch).append(" "));
    return chars.toString();
  }

  protected void validatePath(String path) {
    PSFolderPathUtils.validatePath(path);
  }

  public List<String> findPaths(String itemId) throws Exception {
    return findPaths(itemId, FOLDER_RELATE_TYPE);
  }

  public List<String> findPaths(String itemId, String relationshipTypeName) throws Exception {
    IPSItemSummary item = dataItemSummaryService.find(itemId, relationshipTypeName);
    return unmodifiableList(item.getFolderPaths());
  }

  public String parentPath(String path) {
    return PSFolderPathUtils.parentPath(path);
  }

  public String name(String path) {
    return PSFolderPathUtils.getName(path);
  }

  public String pathSeparator() {
    return PSFolderPathUtils.pathSeparator();
  }

  public IPSItemSummary findFolder(String path) throws Exception {
    PathTarget p = pathTarget(path);
    return p.getFolder();
  }

  public IPSItemSummary findItem(String path) throws Exception {
    String id = dataItemSummaryService.pathToId(path);
    if (isBlank(id)) return null;

    return dataItemSummaryService.find(id);
  }

  public PSPathItem findItemById(String id)
      throws DataServiceLoadException, PSValidationException, PSNotFoundException {
    return findItemById(id, FOLDER_RELATE_TYPE);
  }

  public PSPathItem findItemById(String id, String relationshipTypeName)
      throws DataServiceLoadException, PSValidationException, PSNotFoundException {
    IPSItemSummary sum = dataItemSummaryService.find(id, relationshipTypeName);
    // throw validation exception if cannot find the item
    // FB: NP_NULL_PARAM_DEREF NC 1-16-16
    if (sum == null) {
      PSValidationErrorsBuilder builder = validateParameters("findItemById");
      builder.reject("cannot.find.item", "Cannot find item with id = " + id);
      builder.throwIfInvalid();
      return null;
    }
    PSPathItem item = new PSPathItem();
    PSItemSummaryUtils.copyProperties(sum, item);
    setFolderAccessLevel(item);

    applyPageMobilePreview(item, siteMgr);

    return item;
  }

  /**
   * Page rows store the repository folder leaf ({@code EnterpriseInvestments}), which is not the
   * site name ({@code Enterprise_Investments}). {@code loadSite} throws {@code PSNotFoundException}
   * from a {@code @Transactional} site manager and marks the folder-list transaction
   * rollback-only even when the caller catches it. {@code findSite} misses quietly.
   */
  /**
   * True when the last non-empty segment of a CMS folder root equals {@code leaf}.
   * {@code //} and {@code /} are repository separators, not OS filesystem joins.
   * A longer name such as {@code EnterpriseInvestmentsArchive} must not match
   * {@code EnterpriseInvestments}.
   */
  static boolean folderRootLeafEquals(String folderRoot, String leaf) {
    if (folderRoot == null || leaf == null || leaf.isBlank()) {
      return false;
    }
    String[] parts = folderRoot.replace('\\', '/').split("/");
    String last = "";
    for (String part : parts) {
      if (part != null && !part.isBlank()) {
        last = part;
      }
    }
    return leaf.equals(last);
  }

  static void applyPageMobilePreview(PSPathItem item, IPSSiteManager siteMgr) {
    if (item == null || siteMgr == null || !"percPage".equals(item.getType())) {
      return;
    }
    if (item.getFolderPaths() == null || item.getFolderPaths().isEmpty()) {
      return;
    }
    String folderPath = item.getFolderPaths().get(0);
    if (folderPath == null
        || folderPath.contains(PSRecyclePathItemService.RECYCLING_ROOT_SUB)) {
      return;
    }
    String[] folderPaths = folderPath.split("/");
    if (folderPaths.length < 4) {
      return;
    }
    String leaf = folderPaths[3];
    if (leaf == null || leaf.isBlank()) {
      return;
    }
    IPSSite site = siteMgr.findSite(leaf);
    if (site == null) {
      for (IPSSite candidate : siteMgr.findAllSites()) {
        if (candidate != null && folderRootLeafEquals(candidate.getFolderRoot(), leaf)) {
          site = candidate;
          break;
        }
      }
    }
    if (site != null) {
      item.setMobilePreviewEnabled(site.isMobilePreviewEnabled());
    }
  }

  @Override
  public String getUniqueFolderName(String parentPath, String baseName)
      throws PSPathNotFoundServiceException {
    notEmpty(baseName);

    String folderBase = baseName;
    if (StringUtils.containsAny(folderBase, SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS)) {
      // remove invalid characters
      for (int i = 0; i < SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.length(); i++) {
        folderBase =
            StringUtils.remove(
                folderBase, SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.charAt(i));
      }
    }

    if (StringUtils.isEmpty(folderBase)) {
      throw new IllegalArgumentException("baseName must contain at least one valid character");
    }

    return getUniqueNameInFolder(parentPath, folderBase, "", 2, false);
  }

  public boolean validateFolderReservedName(String name) {
    notEmpty(name);

    if (reservedPathNames.contains(name.toLowerCase())) {
      log.info("Folder name uses a reserved word of the system: " + name);
      return false;
    }

    return true;
  }

  /**
   * Calculates unique name within a given path/folder/context
   *
   * @param parentPath never <code>null</code>. Path/context where name must be unique
   * @param baseName of item, e.g., "MyFileName"
   * @param suffix to be appended to baseName to make it unique, e.g., "MyFileName-copy-1"
   * @param startingIndex to append to copy, e.g., "MyFileName-copy-1", "MyFileName-copy-2",
   *     "MyFileName-copy-3", etc.
   * @param skipFirstIndex set to true to not append first index, e.g., "MyFileName-copy",
   *     "MyFileName-copy-2", "MyFileName-copy-3", etc.
   */
  public String getUniqueNameInFolder(
      String parentPath, String baseName, String suffix, int startingIndex, boolean skipFirstIndex)
      throws PSPathNotFoundServiceException {
    List<IPSItemSummary> summaries;
    try {
      summaries = findItems(parentPath);
    } catch (Exception e) {
      throw new PSPathNotFoundServiceException("Path not found: " + parentPath, e);
    }

    String uniqueName = baseName;
    String name = uniqueName;

    Set<String> newFolderNames = new HashSet<>();
    for (IPSItemSummary summary : summaries) {
      String sumName = summary.getName();
      if (sumName.contains(uniqueName)) {
        newFolderNames.add(sumName);
      }
    }

    int i = startingIndex;
    while (newFolderNames.contains(name)) {
      name = uniqueName;
      if (!suffix.equals("")) {
        name += "-" + suffix;
      }

      if (i == startingIndex && skipFirstIndex) {
        // noop
      } else {
        name += "-" + i;
      }
      i++;
    }

    return name;
  }

  @Override
  public List<IPSSite> getItemSites(String contentId) {
    List<IPSSite> sites = siteMgr.getItemSites(idMapper.getGuid(contentId));
    return sites;
  }

  /* (non-Javadoc)
   * @see com.percussion.share.dao.IPSFolderHelper#getValidWorkflowId(com.percussion.cms.objectstore.PSFolder)
   */
  @Override
  public int getValidWorkflowId(PSFolderProperties folder) {
    Validate.notNull(folder, "folder cannot be null");

    if (folder.getWorkflowId() <= 0) return getDefaultWorkflowId();

    IPSGuid workflowId = PSGuidUtils.makeGuid(folder.getWorkflowId(), PSTypeEnum.WORKFLOW);

    if (workflowService.loadWorkflow(workflowId) != null) {
      return workflowId.getUUID();
    } else {
      return workflowService.getDefaultWorkflowId().getUUID();
    }
  }

  @Override
  public int getDefaultWorkflowId() {
    return workflowService.getDefaultWorkflowId().getUUID();
  }

  /** {@inheritDoc} */
  @Override
  public PSFolder getRootFolderForAsset(String assetId) {
    try {
      int contentId = ((PSLegacyGuid) idMapper.getGuid(assetId)).getContentId();
      String folderPath = findPathFromLegacyFolderId(Long.valueOf(contentId));

      if (folderPath != null && folderPath.contains(PSAssetPathItemService.ASSET_ROOT)) {
        List<String> folderPathList = Arrays.asList(folderPath.split(pathSeparator()));
        folderPathList = folderPathList.subList(0, 6);
        try {
          long rootLevelFolderId =
              findLegacyFolderIdFromPath(
                      StringUtils.join(folderPathList.toArray(), pathSeparator()))
                  .longValue();
          IPSGuid rootLevelFolderGuid =
              PSGuidUtils.makeGuid(Long.valueOf(rootLevelFolderId), PSTypeEnum.LEGACY_CONTENT);
          PSFolder folder = contentWs.loadFolder(rootLevelFolderGuid, false);
          return folder;
        } catch (Exception e) {
          return null;
        }
      }
    } catch (Exception e) {
      // Couldn't find asset item (Local Content)
      String msg = "Could not find path (Local Content)";
      log.error(msg, e);
    }
    return null;
  }

  /** {@inheritDoc} */
  @Override
  public boolean isFolderValidForRecycleOrRestore(
      String targetPath, String originalPath, String targetPathRel, String origPathRel) {
    IPSGuid targetGuid =
        contentWs.getIdByPath(targetPath, targetPathRel); // recycled (when recycling)
    IPSGuid originalGuid =
        contentWs.getIdByPath(originalPath, origPathRel); // folder (when recycling)

    Pattern pattern = Pattern.compile("/[^/]*$");
    String newTargetPath = getParentPath(targetPath, pattern);
    String newOrigPath = getParentPath(originalPath, pattern);

    // counter in place to prevent loop from running somehow more than 50 times.
    // no one has more than 50 paths in their finders :)
    int counter = 0;
    while (originalGuid.getUUID() > 300 && counter < 50) {
      if (targetGuid != null && (targetGuid.getUUID() != originalGuid.getUUID())) {
        return false;
      }

      targetGuid = contentWs.getIdByPath(newTargetPath, targetPathRel);
      originalGuid = contentWs.getIdByPath(newOrigPath, origPathRel);

      newTargetPath = getParentPath(newTargetPath, pattern);
      newOrigPath = getParentPath(newOrigPath, pattern);

      counter++;
    }

    return true;
  }

  private String getParentPath(String str, Pattern pattern) {
    if (str.endsWith("/")) {
      str = str.substring(0, str.length() - 1);
    }

    Matcher m = pattern.matcher(str);

    str = m.replaceAll("");

    return str;
  }

  /** {@inheritDoc} */
  @Override
  public String getRootLevelFolderAllowedSitesPropertyValue(String assetId) {
    PSFolder folder = getRootFolderForAsset(assetId);
    if (folder != null && folder.getProperty(IPSHtmlParameters.SYS_ALLOWEDSITES) != null) {
      return folder.getProperty(IPSHtmlParameters.SYS_ALLOWEDSITES).getValue();
    }
    return null;
  }
}
