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
package com.percussion.itemmanagement.service.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfBlank;
import static com.percussion.share.service.exception.PSParameterValidationUtils.validateParameters;
import static com.percussion.webservices.PSWebserviceUtils.getStateById;
import static com.percussion.webservices.PSWebserviceUtils.getWorkflow;
import static java.util.Arrays.asList;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSReportFailedToRunException;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSAssetRestService;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.data.PSConversionException;
import com.percussion.design.objectstore.PSDetails;
import com.percussion.design.objectstore.PSDisplayError;
import com.percussion.design.objectstore.PSFieldError;
import com.percussion.design.objectstore.PSFieldValidationException;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.error.PSEvaluationException;
import com.percussion.itemmanagement.data.PSAssetSiteImpact;
import com.percussion.itemmanagement.data.PSComment;
import com.percussion.itemmanagement.data.PSItemCopyResult;
import com.percussion.itemmanagement.data.PSItemDates;
import com.percussion.itemmanagement.data.PSItemCreateRequest;
import com.percussion.itemmanagement.data.PSItemCreateResult;
import com.percussion.itemmanagement.data.PSItemEditorBinaryMeta;
import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.itemmanagement.data.PSItemChildTable;
import com.percussion.itemmanagement.data.PSItemRevisionCompareResult;
import com.percussion.itemmanagement.data.PSPageLinkedToItem;
import com.percussion.itemmanagement.data.PSRevision;
import com.percussion.itemmanagement.data.PSRevisionsSummary;
import com.percussion.itemmanagement.data.PSSoProMetadata;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.data.PSFolderPermission;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.security.PSAuthorizationException;
import com.percussion.security.PSEncryptor;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.content.data.PSItemSummary;
import com.percussion.services.contentchange.IPSContentChangeService;
import com.percussion.services.contentchange.data.PSContentChangeEvent;
import com.percussion.services.contentchange.data.PSContentChangeType;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.services.linkmanagement.data.PSManagedLink;
import com.percussion.services.notification.IPSNotificationListener;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.data.PSItemPublishingHistory;
import com.percussion.services.publisher.data.PSItemPublishingHistoryList;
import com.percussion.services.purge.IPSSqlPurgeHelper;
import com.percussion.services.purge.PSSqlPurgeHelperLocator;
import com.percussion.services.relationship.IPSRelationshipService;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.data.PSContentStatusHistory;
import com.percussion.services.useritems.IPSUserItemsDao;
import com.percussion.services.useritems.data.PSUserItem;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.share.dao.PSDateUtils;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.data.PSItemPropertiesList;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.rx.PSLegacyExtensionUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrorsBuilder;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.exceptions.PSORMException;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.io.PathUtils;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.publishing.IPSPublishingWs;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.beans.PropertyChangeEvent;
import java.beans.PropertyChangeListener;
import java.io.InputStream;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.Multipart;
import java.nio.charset.StandardCharsets;
import java.text.MessageFormat;
import java.text.ParseException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.apache.commons.lang3.ArrayUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Validate;
import org.apache.commons.lang3.time.FastDateFormat;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * @author Jose_Annunziato
 */
@Path("/item")
@PSSiteManageBean("itemRestService")
public class PSItemService implements IPSItemService {
  private static int MAX_PAGES_SITEIMPACT =
      25; // Stop looking for relationships after we hit this # of Pages.

  static final Map<String, String> UNIQUE_FIELDS =
      new HashMap<String, String>() {
        {
          put("percCalendarAsset", "calendar_unique_name");
          put("percPollAsset", "pollUniqueName");
        }
      };

  IPSIdMapper idMapper;
  IPSSystemService systemService;
  IPSWorkflowHelper workflowHelper;
  IPSContentWs contentWs;
  IPSWidgetAssetRelationshipService waRelService;
  IPSItemWorkflowService itemWfService;
  IPSFolderHelper folderHelper;
  IPSContentItemDao contentItemDao;
  IPSAssetDao assetDao;
  IPSTemplateService templateService;
  IPSUserItemsDao userItemDao;
  IPSNotificationService notificationService;
  IPSPublisherService pubService;
  IPSManagedLinkDao linkService;
  /** When null, the CMS object manager locator writes a cleared item community. */
  private IPSCmsObjectMgr cmsObjectMgr;
  @Autowired IPSPublishingWs publishingWs;
  IPSPageService pageService;
  @Autowired IPSContentChangeService changeService;
  @Autowired IPSRelationshipService relationshipService;
  @Autowired private IPSRecycleService recycleService;

  /** Package-visible for unit tests. */
  void setRecycleService(IPSRecycleService recycleService) {
    this.recycleService = recycleService;
  }

  /** Package-visible so editor community-clear tests do not touch the object-manager locator. */
  void setCmsObjectMgr(IPSCmsObjectMgr cmsObjectMgr) {
    this.cmsObjectMgr = cmsObjectMgr;
  }

  /**
   * Community id {@code 0} is an explicit clear: the editor must show the empty option. A positive
   * id is copied only when the field was omitted. {@code -1} (visible to all communities) is left
   * unchanged.
   */
  private static void applyCommunityOnRead(PSItemEditorFields out, int communityId) {
    if (communityId == 0) {
      PSItemEditorFieldsMapper.presentEmptyCommunity(out);
      return;
    }
    PSItemEditorFieldsMapper.fillCommunityWhenAbsent(out, communityId);
  }

  /**
   * Persist the empty community option onto {@code CONTENTSTATUS.COMMUNITYID} before {@code
   * sys_communityid} is written. Id {@code 0} means unassigned so a later GET does not refill the
   * previous community. {@code PSContentItemDao.save} commits when it returns and this service is
   * not transactional, so the summary must be saved first. HTTP 409 when the summary cannot be
   * saved — the in-memory id is restored and the content item is left unchanged.
   */
  private void persistClearedCommunity(PSComponentSummary target) {
    if (target.getCommunityId() == 0) {
      return;
    }
    int previous = target.getCommunityId();
    target.setCommunityId(0);
    IPSCmsObjectMgr mgr = cmsObjectMgr();
    try {
      mgr.saveComponentSummaries(List.of(target));
    } catch (PSORMException e) {
      target.setCommunityId(previous);
      throw new WebApplicationException(
          e.getMessage() == null ? "Could not clear the item community." : e.getMessage(),
          Response.Status.CONFLICT);
    } catch (RuntimeException e) {
      target.setCommunityId(previous);
      throw e;
    }
    mgr.evictComponentSummaries(List.of(target.getContentId()));
  }

  private IPSCmsObjectMgr cmsObjectMgr() {
    return cmsObjectMgr != null ? cmsObjectMgr : PSCmsObjectMgrLocator.getObjectManager();
  }

  @Autowired(required = false)
  @Qualifier("pageService")
  public void setPageService(IPSPageService pageService) {
    this.pageService = pageService;
  }

  private SecureKeyRotationListener secureKeyRotationListener;

  @Autowired
  public PSItemService(
      IPSIdMapper idMapper,
      IPSSystemService systemService,
      IPSWorkflowHelper workflowHelper,
      IPSContentWs contentWs,
      IPSWidgetAssetRelationshipService waRelService,
      IPSItemWorkflowService itemWfService,
      IPSFolderHelper folderHelper,
      @Qualifier("contentItemDao") IPSContentItemDao contentItemDao,
      IPSAssetDao assetDao,
      IPSTemplateService templateService,
      IPSUserItemsDao userItemDao,
      IPSNotificationService notificationService,
      IPSPublisherService pubService,
      IPSManagedLinkDao linkService) {
    super();
    this.idMapper = idMapper;
    this.systemService = systemService;
    this.workflowHelper = workflowHelper;
    this.contentWs = contentWs;
    this.waRelService = waRelService;
    this.itemWfService = itemWfService;
    this.folderHelper = folderHelper;
    this.contentItemDao = contentItemDao;
    this.assetDao = assetDao;
    this.templateService = templateService;
    this.userItemDao = userItemDao;
    this.notificationService = notificationService;
    this.pubService = pubService;
    this.linkService = linkService;

    notificationService.addListener(
        EventType.PAGE_DELETE,
        new IPSNotificationListener() {
          @Override
          public void notifyEvent(PSNotificationEvent event) {
            deleteUserItems((String) event.getTarget(), false);
          }
        });
    notificationService.addListener(
        EventType.USER_DELETE,
        new IPSNotificationListener() {
          @Override
          public void notifyEvent(PSNotificationEvent event) {
            deleteUserItems((String) event.getTarget(), true);
          }
        });

    // Adding Secure Key Rotation Listener, such that Assets with Encryption can republish
    // pages after reencrypting using new key on rotation of secure key.
    secureKeyRotationListener = new SecureKeyRotationListener();
    PSEncryptor encryptor =
        PSEncryptor.getInstance(
            "AES", PathUtils.getRxDir(null).getAbsolutePath().concat(PSEncryptor.SECURE_DIR));
    encryptor.addPropertyChangeListener(secureKeyRotationListener);
  }

  @GET
  @Path("revisions/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSRevisionsSummary getRevisions(@PathParam("id") String id) throws PSItemServiceException {
    try {
      rejectIfBlank("getRevisions", "id", id);
      var guid = PSLegacyExtensionUtils.getGUID(id);
      var revSummary = new PSRevisionsSummary();
      try {
        validateItemRestorable(guid);
        revSummary.setRestorable(true);
      } catch (PSValidationException | PSNotFoundException e) {
        revSummary.setRestorable(false);
      }
      var revisions = new ArrayList<PSRevision>();
      var _revisions = systemService.findContentStatusHistory(idMapper.getGuid(guid));
      var comments = createCommentsFromHistory(_revisions);
      PSComponentSummary sum = null;
      try {
        sum = workflowHelper.getComponentSummary(guid);
      } catch (Exception e) {
        throw new PSItemServiceException(
            "The page you are trying to act on no longer exists in the system.", e);
      }
      if (_revisions.isEmpty()) {
        if (sum.getCurrentLocator().getRevision() == 1) {
          revisions.add(getRevision(sum));
        }
      } else {
        var revs = getRevisions(_revisions);
        revisions.addAll(revs);
        int headRev = sum.getHeadLocator().getRevision();
        if (workflowHelper.isCheckedOutToCurrentUser(guid)) {
          boolean found = revs.stream().anyMatch(rev -> rev.getRevId() == headRev);
          if (!found) {
            revisions.add(getRevision(sum));
          }
        }
      }
      revSummary.setRevisions(revisions);
      revSummary.setComments(comments);
      // Edit revision when checked out (including just-restored), else current.
      revSummary.setCurrentRevision(explorerCurrentRevision(sum));
      revSummary.setPublishedRevision(publishedRevision(sum));
      return revSummary;
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    }
  }

  @GET
  @Path("compare/{id}/{rev1}/{rev2}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemRevisionCompareResult compareRevisions(
      @PathParam("id") String id, @PathParam("rev1") int rev1, @PathParam("rev2") int rev2)
      throws PSItemServiceException {
    if (StringUtils.isBlank(id) || rev1 <= 0 || rev2 <= 0) {
      throw new WebApplicationException("Revision not found.", Response.Status.NOT_FOUND);
    }
    try {
      String guid = PSLegacyExtensionUtils.getGUID(id);
      try {
        workflowHelper.getComponentSummary(guid);
      } catch (Exception e) {
        throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
      }
      try {
        List<PSAssignmentTypeEnum> atypes =
            systemService.getContentAssignmentTypes(asList(idMapper.getGuid(guid)));
        PSAssignmentTypeEnum asmt =
            atypes == null || atypes.isEmpty() ? PSAssignmentTypeEnum.NONE : atypes.get(0);
        if (asmt == PSAssignmentTypeEnum.NONE) {
          throw new WebApplicationException(
              "Not authorized to compare this item.", Response.Status.FORBIDDEN);
        }
      } catch (WebApplicationException e) {
        throw e;
      } catch (Exception e) {
        throw new WebApplicationException(
            "Not authorized to compare this item.", Response.Status.FORBIDDEN);
      }
      PSContentItem leftItem = loadRevisionItem(guid, rev1);
      PSContentItem rightItem = loadRevisionItem(guid, rev2);
      if (leftItem == null || rightItem == null) {
        throw new WebApplicationException("Revision not found.", Response.Status.NOT_FOUND);
      }
      return PSItemRevisionCompare.diff(
          guid,
          rev1,
          rev2,
          PSItemEditorFieldsMapper.fromContentItem(leftItem, ""),
          PSItemEditorFieldsMapper.fromContentItem(rightItem, ""));
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new WebApplicationException("Revision not found.", Response.Status.NOT_FOUND);
    }
  }

  private PSContentItem loadRevisionItem(String itemId, int revId) throws PSDataServiceException {
    String revGuid = PSItemRevisionCompare.revisionGuid(itemId, revId);
    return contentItemDao.find(revGuid, false);
  }

  /** Current CMS tip revision, or 0 when the locator is missing. */
  static int currentRevision(PSComponentSummary sum) {
    if (sum == null) {
      return 0;
    }
    PSLocator loc = sum.getCurrentLocator();
    return loc == null ? 0 : loc.getRevision();
  }

  @GET
  @Path("fields/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemEditorFields getEditorFields(@PathParam("id") String id)
      throws PSItemServiceException {
    try {
      rejectIfBlank("getEditorFields", "id", id);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new PSItemServiceException("The item no longer exists in the system.");
      }
      String checkoutUser = "";
      PSComponentSummary sum = null;
      try {
        sum = workflowHelper.getComponentSummary(guid);
        if (sum != null && StringUtils.isNotBlank(sum.getCheckoutUserName())) {
          checkoutUser = sum.getCheckoutUserName();
        }
      } catch (Exception e) {
        log.debug("Could not resolve checkout user for {}", guid, e);
      }
      PSItemEditorFields out = PSItemEditorFieldsMapper.fromContentItem(item, checkoutUser);
      if (sum != null) {
        applyCommunityOnRead(out, sum.getCommunityId());
      }
      out.setRevision(currentRevision(sum));
      // Repeatable child tables ride the core-item load (#8202): a failure
      // leaves the scalar payload intact rather than failing the editor.
      out.setChildTables(readChildTables(guid));
      return out;
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (PSDataServiceException e) {
      throw new PSItemServiceException("Could not load item fields.", e);
    }
  }

  @PUT
  @Path("fields/{id}")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemEditorFields saveEditorFields(
      @PathParam("id") String id, PSItemEditorFields req) throws PSItemServiceException {
    try {
      rejectIfBlank("saveEditorFields", "id", id);
      requireSavePayload(req);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSComponentSummary sum = workflowHelper.getComponentSummary(guid);
      rejectCheckoutConflict(guid, sum);
      rejectStaleRevision(req, currentRevision(sum));
      rejectInvalidFieldValues(req);
      rejectUnresolvedLinks(req.getFields());
      checkoutForSave(guid);
      PSContentItem item = loadItemForSave(guid);
      boolean clearCommunity = PSItemEditorFieldsMapper.isCommunityClear(req.getFields());
      persistClearedCommunityIfRequested(clearCommunity, sum, guid);
      PSItemEditorFieldsMapper.applyUpdates(item, req.getFields());
      contentItemDao.save(item);
      persistChildTables(guid, req.getChildTables());
      PSItemEditorFields saved = buildSavedResponse(item, guid, sum, clearCommunity);
      // Echo the stored child rows (with server row ids for new rows) so a
      // reload is not required before the next save (#8202). A payload
      // without child tables skips the extra item load and echoes empty.
      if (req.getChildTables() == null || req.getChildTables().isEmpty()) {
        saved.setChildTables(new ArrayList<>());
      } else {
        List<PSItemChildTable> storedTables = readChildTables(guid);
        saved.setChildTables(
            storedTables.isEmpty() && req.getChildTables() != null
                ? req.getChildTables()
                : storedTables);
      }
      return saved;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemServiceException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (Exception e) {
      WebApplicationException fieldRuleRejection = fieldRuleRejection(e, req);
      if (fieldRuleRejection != null) {
        throw fieldRuleRejection;
      }
      throw new PSItemServiceException("Could not save item fields.", e);
    }
  }

  /** Guard: a save without a payload is rejected before any workflow or DAO work. */
  static void requireSavePayload(PSItemEditorFields req) throws PSItemServiceException {
    if (req == null) {
      throw new PSItemServiceException("Field payload is required.");
    }
  }

  /**
   * Advisory per-field server validation for the React editor async field
   * check (#7960, parent #4532). Same guards as the fields PUT for one
   * field — embedded NUL, numeric / yes-no shape, link-target resolution —
   * with no persistence, no checkout requirement, and no revision check.
   * A blank value validates: required-ness stays save-time, so optional
   * clears never raise here. Returns the submitted field (link values
   * normalized as on save); a rejected value throws HTTP 400/404 naming
   * the field, mirroring the save mapping.
   */
  @POST
  @Path("fields/validate/{id}")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemEditorField validateEditorField(
      @PathParam("id") String id, PSItemEditorField req) throws PSItemServiceException {
    try {
      rejectIfBlank("validateEditorField", "id", id);
      if (req == null || StringUtils.isBlank(req.getName())) {
        throw new PSItemServiceException("Field name is required.");
      }
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new PSItemServiceException("The item no longer exists in the system.");
      }
      PSItemEditorFields probe = new PSItemEditorFields();
      probe.setFields(List.of(req));
      rejectInvalidFieldValues(probe);
      rejectUnresolvedLinks(probe.getFields());
      return req;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemServiceException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (Exception e) {
      throw new PSItemServiceException("Could not validate the field.", e);
    }
  }

  /** Guard: another user's checkout blocks the save and names the editor. */
  private void rejectCheckoutConflict(String guid, PSComponentSummary sum)
      throws PSItemServiceException, PSValidationException {
    if (sum != null
        && StringUtils.isNotBlank(sum.getCheckoutUserName())
        && !workflowHelper.isCheckedOutToCurrentUser(guid)) {
      throw new PSItemServiceException(
          "User " + sum.getCheckoutUserName() + " is editing this item.");
    }
  }

  /** Guard: a stale client revision maps to HTTP 409 before anything is written. */
  static void rejectStaleRevision(PSItemEditorFields req, int liveRevision) {
    if (req.getRevision() > 0 && liveRevision > 0 && req.getRevision() != liveRevision) {
      throw new WebApplicationException(
          "This item was saved with a newer revision. Reload and try again.",
          Response.Status.CONFLICT);
    }
  }

  /** Guard: embedded NUL, non-numeric, and non-yes/no values map to HTTP 400. */
  static void rejectInvalidFieldValues(PSItemEditorFields req) {
    try {
      PSItemEditorFieldsMapper.rejectEmbeddedNul(req.getFields());
      PSItemEditorFieldsMapper.rejectInvalidNumeric(req.getFields());
      PSItemEditorFieldsMapper.rejectInvalidYesNo(req.getFields());
      // Child-table cells share the scalar gates with the same messages
      // (#8202): the editor attaches catalog data types to child cells.
      List<PSItemEditorField> childCells =
          PSItemEditorFieldsMapper.flattenChildCells(req.getChildTables());
      PSItemEditorFieldsMapper.rejectEmbeddedNulInChildTables(req.getChildTables());
      PSItemEditorFieldsMapper.rejectInvalidNumeric(childCells);
      PSItemEditorFieldsMapper.rejectInvalidYesNo(childCells);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }
  }

  /** Checks the item out for edit and refreshes the local relationship asset when needed. */
  private void checkoutForSave(String guid) throws PSErrorException, PSValidationException {
    IPSGuid itemGuid = idMapper.getGuid(guid);
    PSItemStatus status = contentWs.prepareForEdit(itemGuid);
    if (status != null && status.isDidCheckout()) {
      waRelService.updateLocalRelationshipAsset(guid);
    }
  }

  /**
   * Loads the item being saved. A vanished item keeps the existing not-found surface; a load
   * failure propagates to the save-failure mapping exactly as before.
   */
  private PSContentItem loadItemForSave(String guid)
      throws PSDataServiceException, PSItemServiceException {
    PSContentItem item = contentItemDao.find(guid, false);
    if (item == null) {
      throw new PSItemServiceException("The item no longer exists in the system.");
    }
    return item;
  }

  /**
   * Reads the repeatable complex-child tables for the editor GET and the
   * post-save response (#8202). Any load failure yields no tables so the
   * scalar payload still works; the failure is debug-logged.
   */
  private List<PSItemChildTable> readChildTables(String guid) {
    try {
      IPSGuid itemGuid = idMapper.getGuid(guid);
      List<PSCoreItem> items = contentWs.loadItems(asList(itemGuid), false, true, false, false);
      if (items == null || items.isEmpty() || items.get(0) == null) {
        return new ArrayList<>();
      }
      return PSItemEditorFieldsMapper.childTablesFromCoreItem(items.get(0));
    } catch (Exception e) {
      log.debug("Could not load child tables for {}", guid, e);
      return new ArrayList<>();
    }
  }

  /**
   * Persists editor child-table rows onto the item's complex children
   * (#8202). Runs after the scalar save so row edits never corrupt scalar
   * fields; an empty payload is a no-op.
   */
  private void persistChildTables(String guid, List<PSItemChildTable> tables)
      throws PSItemServiceException {
    if (tables == null || tables.isEmpty()) {
      return;
    }
    try {
      IPSGuid itemGuid = idMapper.getGuid(guid);
      List<PSCoreItem> items = contentWs.loadItems(asList(itemGuid), false, true, false, false);
      if (items == null || items.isEmpty() || items.get(0) == null) {
        throw new PSItemServiceException("Could not load the item child tables.");
      }
      PSItemEditorFieldsMapper.applyChildTables(items.get(0), tables);
      contentWs.saveItems(asList(items.get(0)), false, false);
    } catch (PSItemServiceException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      // A child cell the entry field rejects (for example a non-numeric
      // value that slipped past the catalog gates) is a bad request naming
      // the cell, not a server failure (#8202).
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new PSItemServiceException("Could not save the item child tables.", e);
    }
  }

  /** Persists the empty community option first, re-resolving the summary when missing. */
  private void persistClearedCommunityIfRequested(
      boolean clearCommunity, PSComponentSummary sum, String guid) {
    if (!clearCommunity) {
      return;
    }
    PSComponentSummary communityTarget = sum;
    if (communityTarget == null) {
      try {
        communityTarget = workflowHelper.getComponentSummary(guid);
      } catch (Exception e) {
        log.debug("Could not resolve item summary before clearing community for {}", guid, e);
      }
    }
    if (communityTarget != null) {
      persistClearedCommunity(communityTarget);
    }
  }

  /**
   * Reads the saved item back into the response: checkout user, community option, and live
   * revision.
   */
  private PSItemEditorFields buildSavedResponse(
      PSContentItem item, String guid, PSComponentSummary sum, boolean clearCommunity) {
    String checkoutUser = "";
    PSComponentSummary after = null;
    try {
      after = workflowHelper.getComponentSummary(guid);
      if (after != null && StringUtils.isNotBlank(after.getCheckoutUserName())) {
        checkoutUser = after.getCheckoutUserName();
      }
    } catch (Exception e) {
      log.debug("Could not resolve checkout user after save for {}", guid, e);
    }
    PSItemEditorFields saved = PSItemEditorFieldsMapper.fromContentItem(item, checkoutUser);
    PSComponentSummary communitySource = after != null ? after : sum;
    int communityId = communitySource == null ? -1 : communitySource.getCommunityId();
    if (clearCommunity) {
      // The summary mock (and a failed read-back) may still report the previous id.
      communityId = 0;
    }
    applyCommunityOnRead(saved, communityId);
    saved.setRevision(currentRevision(communitySource));
    return saved;
  }

  /**
   * Maps a content-type field-rule failure to an HTTP 400 that names the failing fields (#7604).
   * The legacy save ({@code serverItem.save}) throws {@link PSFieldValidationException}; by the
   * time it reaches this service it is buried (contentWs wraps it in a {@code PSErrorException}
   * inside a {@code PSErrorResultsException}, and the DAO decorates that again). Without this
   * mapping the rejection surfaces as an empty HTTP 500 with the rule identity only in
   * {@code server.log}.
   *
   * <p>A rule whose extension cannot even be evaluated (a {@link PSEvaluationException} or {@link
   * PSConversionException} from the rule UDF, e.g. a bare {@code ext:} registration that passes
   * zero parameters to a one-parameter UDF) never produces a {@code PSFieldValidationException}:
   * {@code PSFieldValidationRulesEvaluator.isValid} wraps the evaluation failure in a {@code
   * RuntimeException} that aborts validation before the collector runs (#7624). That shape is
   * mapped here too, naming every submitted field (the evaluation error itself carries no field
   * identity) plus the evaluation detail.
   *
   * <p>The item is still not saved: the legacy save throws before the transaction commits, so
   * mapping the error changes nothing about persistence — only what the caller sees.
   *
   * @param failure the failure from the save attempt, never {@code null} here.
   * @param req the submitted fields, used to echo rejected values; may be {@code null}.
   * @return a 400 naming the failing fields, or {@code null} when the failure is not a
   *     field-rule rejection (the caller keeps the existing 500).
   */
  private static WebApplicationException fieldRuleRejection(Exception failure, PSItemEditorFields req) {
    PSFieldValidationException validation = findFieldValidationFailure(failure);
    if (validation != null) {
      return new WebApplicationException(
          Response.status(Response.Status.BAD_REQUEST)
              .entity(fieldRuleRejectionMessage(validation, req))
              .type(MediaType.TEXT_PLAIN)
              .build());
    }
    Throwable evaluation = findRuleEvaluationFailure(failure);
    if (evaluation != null) {
      return new WebApplicationException(
          Response.status(Response.Status.BAD_REQUEST)
              .entity(ruleEvaluationRejectionMessage(evaluation, req))
              .type(MediaType.TEXT_PLAIN)
              .build());
    }
    return null;
  }

  /**
   * Finds the field-validation failure buried in a save-failure chain. Descends into
   * {@link PSErrorResultsException} multi-error results as well as plain causes, because the DAO
   * decorator adopts the nested error's cause and drops the container itself.
   */
  static PSFieldValidationException findFieldValidationFailure(Throwable failure) {
    Deque<Throwable> pending = new ArrayDeque<>();
    Set<Throwable> seen = Collections.newSetFromMap(new IdentityHashMap<>());
    if (failure != null) {
      pending.add(failure);
    }
    while (!pending.isEmpty()) {
      Throwable current = pending.removeFirst();
      if (seen.add(current)) {
        if (current instanceof PSFieldValidationException) {
          return (PSFieldValidationException) current;
        }
        enqueueNestedFailures(current, pending);
      }
    }
    return null;
  }

  /** Enqueues the nested failures of a multi-error result plus the plain cause, if any. */
  private static void enqueueNestedFailures(Throwable current, Deque<Throwable> pending) {
    if (current instanceof PSErrorResultsException) {
      for (Object nested : ((PSErrorResultsException) current).getErrors().values()) {
        if (nested instanceof Throwable) {
          pending.add((Throwable) nested);
        }
      }
    }
    if (current.getCause() != null && current.getCause() != current) {
      pending.add(current.getCause());
    }
  }

  /**
   * Finds a field-rule <em>evaluation</em> failure buried in a save-failure chain: a {@link
   * PSEvaluationException} from the rule evaluator (or the {@link PSConversionException} a rule
   * UDF throws, e.g. an arity mismatch on a bare {@code ext:} registration) wrapped by the
   * legacy save path. Uses the same chain walk as {@link #findFieldValidationFailure}, so
   * multi-error results and DAO decoration are covered.
   *
   * @return the first evaluation failure found, or {@code null} when the chain holds none.
   */
  static Throwable findRuleEvaluationFailure(Throwable failure) {
    Deque<Throwable> pending = new ArrayDeque<>();
    Set<Throwable> seen = Collections.newSetFromMap(new IdentityHashMap<>());
    if (failure != null) {
      pending.add(failure);
    }
    while (!pending.isEmpty()) {
      Throwable current = pending.removeFirst();
      if (seen.add(current)) {
        if (current instanceof PSEvaluationException || current instanceof PSConversionException) {
          return current;
        }
        enqueueNestedFailures(current, pending);
      }
    }
    return null;
  }

  /**
   * Builds the rejection message for a rule that could not be evaluated. The evaluation error
   * carries no field identity, so every submitted field is named (one of them owns the failing
   * rule) plus the evaluation detail for diagnosis.
   */
  static String ruleEvaluationRejectionMessage(Throwable evaluation, PSItemEditorFields req) {
    String detail = evaluationDetail(evaluation);
    List<String> names = submittedFieldNames(req);
    String fields = names.isEmpty() ? "the submitted fields" : "'" + String.join("', '", names) + "'";
    return "Field validation failed, item not saved: a content-type field rule for field "
        + fields
        + " could not be evaluated ("
        + detail
        + ").";
  }

  /** Submitted field names in request order, blanks dropped; never {@code null}. */
  private static List<String> submittedFieldNames(PSItemEditorFields req) {
    List<String> names = new ArrayList<>();
    if (req == null || req.getFields() == null) {
      return names;
    }
    for (PSItemEditorField field : req.getFields()) {
      if (field != null && StringUtils.isNotBlank(field.getName())) {
        names.add(field.getName());
      }
    }
    return names;
  }

  /** Best-effort evaluation detail: never {@code null}, never blank, never throws. */
  private static String evaluationDetail(Throwable evaluation) {
    try {
      String message = evaluation.getLocalizedMessage();
      if (StringUtils.isNotBlank(message)) {
        return message.trim();
      }
    } catch (RuntimeException e) {
      // Fall through to the class-name detail below.
    }
    return evaluation.getClass().getSimpleName();
  }

  /**
   * Builds the rejection message from the structured display error each failed field carries: the
   * field display name and submit name, the rule's configured message, and the submitted value.
   */
  static String fieldRuleRejectionMessage(
      PSFieldValidationException validation, PSItemEditorFields req) {
    PSDisplayError displayError = validation.getDisplayError();
    List<String> parts = new ArrayList<>();
    for (PSDetails details : displayError.getDetails()) {
      for (PSFieldError fieldError : details.getFieldErrors()) {
        String submitName = StringUtils.defaultString(fieldError.getSubmitName());
        String displayName = fieldError.getDisplayName();
        StringBuilder part = new StringBuilder("field '");
        part.append(displayName.isEmpty() ? submitName : displayName);
        part.append("' (").append(submitName).append(')');
        String ruleMessage = fieldError.getErrorText();
        if (!ruleMessage.isEmpty()) {
          part.append(": ").append(ruleMessage);
        }
        String submitted = submittedValue(req, submitName);
        if (submitted != null) {
          part.append(", submitted value '").append(truncate(submitted, 200)).append('\'');
        }
        parts.add(part.toString());
      }
    }
    String detail = parts.isEmpty() ? displayError.getGenericMessage().trim() : String.join("; ", parts);
    if (detail.isEmpty()) {
      detail = "a content-type field rule rejected the submitted values";
    }
    return "Field validation failed, item not saved: " + detail + ".";
  }

  private static String submittedValue(PSItemEditorFields req, String submitName) {
    if (req == null || req.getFields() == null || submitName.isEmpty()) {
      return null;
    }
    for (PSItemEditorField field : req.getFields()) {
      if (field != null && submitName.equals(field.getName())) {
        return field.getValue();
      }
    }
    return null;
  }

  private static String truncate(String value, int max) {
    if (value.length() <= max) {
      return value;
    }
    return value.substring(0, max) + "...";
  }

  /**
   * Link fields ({@code dataType=link}) must name an existing item the caller may read. Blank
   * clears the field. Does not insert, remove, or reorder slot relationships.
   */
  private void rejectUnresolvedLinks(List<PSItemEditorField> updates) throws PSItemServiceException {
    if (updates == null || updates.isEmpty()) {
      return;
    }
    for (PSItemEditorField update : updates) {
      if (update == null || !PSItemEditorLink.isLinkDataType(update.getDataType())) {
        continue;
      }
      String value = PSItemEditorLink.normalize(update.getValue());
      update.setValue(value);
      String syntax =
          PSItemEditorLink.syntaxRejection(update.getName(), value, update.getDataType());
      if (syntax != null) {
        throw new WebApplicationException(syntax, Response.Status.BAD_REQUEST);
      }
      if (value.isEmpty()) {
        continue;
      }
      String name = update.getName() == null ? "" : update.getName();
      try {
        Object found =
            PSItemEditorLink.isPath(value)
                ? folderHelper.findItem(value)
                : folderHelper.findItemById(value);
        if (found == null) {
          throw new WebApplicationException(
              PSItemEditorLink.notFoundMessage(name), Response.Status.NOT_FOUND);
        }
      } catch (WebApplicationException e) {
        throw e;
      } catch (PSNotFoundException e) {
        throw new WebApplicationException(
            PSItemEditorLink.notFoundMessage(name), Response.Status.NOT_FOUND);
      } catch (PSValidationException | PSAuthorizationException e) {
        throw new WebApplicationException(
            PSItemEditorLink.forbiddenMessage(name), Response.Status.FORBIDDEN);
      } catch (Exception e) {
        String detail = e.getMessage() == null ? "" : e.getMessage().toLowerCase(Locale.ROOT);
        if (detail.contains("not found") || detail.contains("does not exist")) {
          throw new WebApplicationException(
              PSItemEditorLink.notFoundMessage(name), Response.Status.NOT_FOUND);
        }
        if (detail.contains("authoriz")
            || detail.contains("forbidden")
            || detail.contains("not allowed")
            || detail.contains("access denied")) {
          throw new WebApplicationException(
              PSItemEditorLink.forbiddenMessage(name), Response.Status.FORBIDDEN);
        }
        throw new PSItemServiceException("Could not resolve the link target.", e);
      }
    }
  }

  @GET
  @Path("binary/{id}/{field}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemEditorBinaryMeta getEditorBinary(
      @PathParam("id") String id, @PathParam("field") String field)
      throws PSItemServiceException {
    try {
      rejectIfBlank("getEditorBinary", "id", id);
      String fieldName = PSItemEditorBinarySupport.requireFieldName(field);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new PSItemServiceException("The item no longer exists in the system.");
      }
      return PSItemEditorBinarySupport.toMeta(item, fieldName);
    } catch (IllegalArgumentException e) {
      throw new PSItemServiceException(e.getMessage());
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (PSDataServiceException e) {
      throw new PSItemServiceException("Could not load item binary metadata.", e);
    }
  }

  /**
   * Streams the stored binary for a file or image field. Checkout is not required
   * (view / read-only items may download). A missing binary is HTTP 404 that names
   * the field — not an empty body. No read assignment is HTTP 403 that names the field.
   */
  @GET
  @Path("binary/{id}/{field}/content")
  @Produces(MediaType.APPLICATION_OCTET_STREAM)
  public Response downloadEditorBinary(
      @PathParam("id") String id, @PathParam("field") String field)
      throws PSItemServiceException {
    try {
      rejectIfBlank("downloadEditorBinary", "id", id);
      String fieldName = PSItemEditorBinarySupport.requireFieldName(field);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      try {
        workflowHelper.getComponentSummary(guid);
      } catch (Exception e) {
        throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
      }
      try {
        List<PSAssignmentTypeEnum> atypes =
            systemService.getContentAssignmentTypes(asList(idMapper.getGuid(guid)));
        PSAssignmentTypeEnum asmt =
            atypes == null || atypes.isEmpty() ? PSAssignmentTypeEnum.NONE : atypes.get(0);
        if (asmt == PSAssignmentTypeEnum.NONE) {
          throw new WebApplicationException(
              "Not authorized to download field " + fieldName + ".", Response.Status.FORBIDDEN);
        }
      } catch (WebApplicationException e) {
        throw e;
      } catch (Exception e) {
        throw new WebApplicationException(
            "Not authorized to download field " + fieldName + ".", Response.Status.FORBIDDEN);
      }
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
      }
      PSItemEditorBinaryMeta meta = PSItemEditorBinarySupport.toMeta(item, fieldName);
      Object raw = item.getFields() == null ? null : item.getFields().get(fieldName);
      byte[] bytes = PSItemEditorBinarySupport.readStoredBytes(raw);
      if (bytes == null) {
        throw new WebApplicationException(
            "Field " + fieldName + " has no file.", Response.Status.NOT_FOUND);
      }
      String filename =
          PSItemEditorBinarySupport.downloadFilename(meta.getFilename(), fieldName);
      String type =
          StringUtils.isBlank(meta.getContentType())
              ? MediaType.APPLICATION_OCTET_STREAM
              : meta.getContentType();
      return Response.ok(bytes, type)
          .header(
              "Content-Disposition", PSItemEditorBinarySupport.contentDisposition(filename))
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (PSDataServiceException e) {
      throw new PSItemServiceException("Could not download the binary field.", e);
    } catch (Exception e) {
      throw new PSItemServiceException("Could not download the binary field.", e);
    }
  }

  @PUT
  @Path("binary/{id}/{field}")
  @Consumes(MediaType.MULTIPART_FORM_DATA)
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSItemEditorBinaryMeta saveEditorBinary(
      @PathParam("id") String id,
      @PathParam("field") String field,
      @Multipart("file") Attachment attachment)
      throws PSItemServiceException {
    if (attachment == null) {
      throw new WebApplicationException(
          "A file attachment is required.", Response.Status.BAD_REQUEST);
    }
    try {
      var disposition = attachment.getContentDisposition();
      if (disposition == null) {
        throw new WebApplicationException(
            "A file attachment is required.", Response.Status.BAD_REQUEST);
      }
      String filename = disposition.getFilename();
      String type =
          attachment.getContentType() == null ? "" : attachment.getContentType().toString();
      try (InputStream in = attachment.getDataHandler().getInputStream()) {
        return saveEditorBinary(id, field, in, filename, type);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemServiceException e) {
      throw e;
    } catch (Exception e) {
      throw new PSItemServiceException("Could not read the uploaded file.", e);
    }
  }

  @Override
  public PSItemEditorBinaryMeta saveEditorBinary(
      String id, String field, InputStream data, String filename, String contentType)
      throws PSItemServiceException {
    try {
      rejectIfBlank("saveEditorBinary", "id", id);
      String fieldName = PSItemEditorBinarySupport.requireFieldName(field);
      if (data == null) {
        throw new WebApplicationException(
            "A file attachment is required.", Response.Status.BAD_REQUEST);
      }
      PSItemEditorBinarySupport.requireImagePayload(fieldName, contentType, filename);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSComponentSummary sum = workflowHelper.getComponentSummary(guid);
      if (sum != null
          && StringUtils.isNotBlank(sum.getCheckoutUserName())
          && !workflowHelper.isCheckedOutToCurrentUser(guid)) {
        throw new WebApplicationException(
            "User " + sum.getCheckoutUserName() + " is editing this item.",
            Response.Status.FORBIDDEN);
      }
      IPSGuid itemGuid = idMapper.getGuid(guid);
      PSItemStatus status = contentWs.prepareForEdit(itemGuid);
      if (status != null && status.isDidCheckout()) {
        waRelService.updateLocalRelationshipAsset(guid);
      }
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new PSItemServiceException("The item no longer exists in the system.");
      }
      var temp = PSItemEditorBinarySupport.writeTemp(data, filename, contentType);
      PSItemEditorBinarySupport.applyBinary(item, fieldName, temp, filename, contentType);
      contentItemDao.save(item);
      return PSItemEditorBinarySupport.toMeta(item, fieldName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSItemEditorBinarySupport.TooLargeException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.REQUEST_ENTITY_TOO_LARGE);
    } catch (PSItemServiceException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (Exception e) {
      throw new PSItemServiceException("Could not save the binary field.", e);
    }
  }

  /**
   * Clears a stored file or image field. Checkout rules match
   * {@link #saveEditorBinary}. The clear is not applied until this call; a
   * client that only marks the field locally does not change the item.
   */
  @DELETE
  @Path("binary/{id}/{field}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemEditorBinaryMeta clearEditorBinary(
      @PathParam("id") String id, @PathParam("field") String field)
      throws PSItemServiceException {
    try {
      rejectIfBlank("clearEditorBinary", "id", id);
      String fieldName = PSItemEditorBinarySupport.requireFieldName(field);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      PSComponentSummary sum = workflowHelper.getComponentSummary(guid);
      if (sum != null
          && StringUtils.isNotBlank(sum.getCheckoutUserName())
          && !workflowHelper.isCheckedOutToCurrentUser(guid)) {
        throw new WebApplicationException(
            "Not authorized to clear field " + fieldName + ".", Response.Status.FORBIDDEN);
      }
      IPSGuid itemGuid = idMapper.getGuid(guid);
      PSItemStatus status = contentWs.prepareForEdit(itemGuid);
      if (status != null && status.isDidCheckout()) {
        waRelService.updateLocalRelationshipAsset(guid);
      }
      PSContentItem item = contentItemDao.find(guid, false);
      if (item == null) {
        throw new PSItemServiceException("The item no longer exists in the system.");
      }
      PSItemEditorBinarySupport.clearBinary(item, fieldName);
      contentItemDao.save(item);
      return PSItemEditorBinarySupport.toMeta(item, fieldName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (Exception e) {
      throw new PSItemServiceException("Could not clear the binary field.", e);
    }
  }

  @POST
  @Path("create")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Override
  public PSItemCreateResult createEditorItem(PSItemCreateRequest req)
      throws PSItemServiceException {
    try {
      if (req == null || StringUtils.isBlank(req.getContentType())) {
        throw new PSItemServiceException("Content type is required.");
      }
      String folder = PSItemCreateSupport.toRepositoryFolderPath(req.getFolderPath());
      if (folder == null) {
        throw new PSItemServiceException("Select a folder before creating an item.");
      }
      String name = PSItemCreateSupport.sanitizeItemName(req.getName(), req.getContentType());
      if (PSItemCreateSupport.isPageType(req.getContentType())) {
        return createPageItem(req.getContentType().trim(), folder, name, req.getTemplateId());
      }
      PSContentItem item = new PSContentItem();
      item.setType(req.getContentType().trim());
      item.setName(name);
      item.setFolderPaths(Collections.singletonList(folder));
      Map<String, Object> fields = new HashMap<>();
      fields.put("sys_title", name);
      int workflowId = workflowIdForCreateFolder(folder);
      if (workflowId > 0) {
        // New-copy clone requires stateId > 0; folder default workflow
        // matches asset upload create (#3656).
        fields.put("sys_workflowid", String.valueOf(workflowId));
      }
      item.setFields(fields);
      PSContentItem saved = contentItemDao.save(item);
      String id = saved.getId();
      if (StringUtils.isBlank(id)) {
        throw new PSItemServiceException("Create succeeded but no item id was returned.");
      }
      return new PSItemCreateResult(id, folder, name, req.getContentType().trim());
    } catch (PSItemServiceException e) {
      throw e;
    } catch (Exception e) {
      throw new PSItemServiceException("Could not create the item.", e);
    }
  }

  /**
   * Folder default workflow for New Item create. Missing/unknown folders
   * return 0 so create still proceeds (editor can assign later).
   */
  int workflowIdForCreateFolder(String repositoryFolder) {
    try {
      IPSItemSummary summary = folderHelper.findItem(repositoryFolder);
      if (summary == null || StringUtils.isBlank(summary.getId())) {
        return 0;
      }
      String folderId = summary.getId();
      String type = StringUtils.defaultString(summary.getType());
      if (!"Folder".equalsIgnoreCase(type) && !"folder".equalsIgnoreCase(type)) {
        IPSGuid parent = folderHelper.getParentFolderId(idMapper.getGuid(folderId), true);
        if (parent == null) {
          return 0;
        }
        folderId = idMapper.getString(parent);
      }
      PSFolderProperties props = folderHelper.findFolderProperties(folderId);
      if (props == null) {
        return 0;
      }
      return folderHelper.getValidWorkflowId(props);
    } catch (Exception e) {
      log.warn(
          "Could not resolve folder workflow for create in {}: {}",
          repositoryFolder,
          e.getMessage());
      return 0;
    }
  }

  private PSItemCreateResult createPageItem(
      String contentType, String folder, String name, String templateId)
      throws PSItemServiceException {
    if (pageService == null) {
      throw new PSItemServiceException("Page service is not available.");
    }
    if (StringUtils.isBlank(templateId)) {
      throw new PSItemServiceException("A page template is required.");
    }
    try {
      String title = PSItemCreateSupport.titleFromItemName(name);
      PSPage page = new PSPage();
      page.setName(name);
      page.setTitle(title);
      page.setLinkTitle(title);
      page.setTemplateId(templateId.trim());
      page.setFolderPath(folder);
      page.setAddToRecent(true);
      PSPage saved = pageService.save(page);
      if (saved == null || StringUtils.isBlank(saved.getId())) {
        throw new PSItemServiceException("Create succeeded but no page id was returned.");
      }
      return new PSItemCreateResult(saved.getId(), folder, name, contentType);
    } catch (PSItemServiceException e) {
      throw e;
    } catch (Exception e) {
      throw new PSItemServiceException("Could not create the page.", e);
    }
  }

  @GET
  @Path("pubhistory/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSItemPublishingHistory> getPublishingHistory(@PathParam("id") String id)
      throws PSItemServiceException {
    try {
      rejectIfBlank("getPublishingHistory", "id", id);
      String guid = PSLegacyExtensionUtils.getGUID(id);
      try {
        workflowHelper.getComponentSummary(guid);
      } catch (Exception e) {
        throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
      }
      assertCanReadPublishingHistory(guid);
      List<PSItemPublishingHistory> pubHistoryList =
          pubService.findItemPublishingHistory(idMapper.getGuid(id));
      if (pubHistoryList == null) {
        pubHistoryList = new ArrayList<>();
      }
      return new PSItemPublishingHistoryList(pubHistoryList);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSValidationException | IllegalArgumentException e) {
      throw new WebApplicationException(
          "The content item id is not valid.", Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error(
          "Error fetching the publishing history for the supplied id: {} Error: {}",
          id,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(
          "An unexpected error occurred while fetching the publishing history, "
              + "see log for details.",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Schedule writes need assignee or admin. No assignment or reader is 403. A checkout held by
   * someone else is 409 so the client does not treat the save as success.
   */
  private void assertCanScheduleItem(String id) {
    try {
      List<PSAssignmentTypeEnum> atypes =
          systemService.getContentAssignmentTypes(asList(idMapper.getGuid(id)));
      PSAssignmentTypeEnum asmt =
          atypes == null || atypes.isEmpty() ? PSAssignmentTypeEnum.NONE : atypes.get(0);
      if (asmt != PSAssignmentTypeEnum.ASSIGNEE && asmt != PSAssignmentTypeEnum.ADMIN) {
        throw new WebApplicationException(
            "Not authorized to schedule publish dates for this item.",
            Response.Status.FORBIDDEN);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(
          "Not authorized to schedule publish dates for this item.",
          Response.Status.FORBIDDEN);
    }
    try {
      PSComponentSummary sum = workflowHelper.getComponentSummary(id);
      if (sum != null
          && StringUtils.isNotBlank(sum.getCheckoutUserName())
          && !workflowHelper.isCheckedOutToCurrentUser(id)) {
        String type = workflowHelper.isPage(id) ? PAGE : ASSET;
        throw new WebApplicationException(
            MessageFormat.format(
                "User {1} is editing this {0}. You cannot modify this item.",
                type,
                sum.getCheckoutUserName()),
            Response.Status.CONFLICT);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
    }
  }

  /**
   * Same assignment gate as revision compare: no assignment is forbidden, and a failed assignment
   * lookup is forbidden rather than an empty history.
   */
  private void assertCanReadPublishingHistory(String guid) {
    try {
      List<PSAssignmentTypeEnum> atypes =
          systemService.getContentAssignmentTypes(asList(idMapper.getGuid(guid)));
      PSAssignmentTypeEnum asmt =
          atypes == null || atypes.isEmpty() ? PSAssignmentTypeEnum.NONE : atypes.get(0);
      if (asmt == PSAssignmentTypeEnum.NONE) {
        throw new WebApplicationException(
            "Not authorized to view publishing history for this item.",
            Response.Status.FORBIDDEN);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(
          "Not authorized to view publishing history for this item.",
          Response.Status.FORBIDDEN);
    }
  }

  @GET
  @Path("lastComment/{id}")
  @Produces(MediaType.TEXT_PLAIN)
  public String getLastComment(@PathParam("id") String id) throws PSItemServiceException {
    String lastComment = "";
    List<PSContentStatusHistory> historyEntries =
        systemService.findContentStatusHistory(idMapper.getGuid(id));
    Collections.reverse(historyEntries);
    for (int i = 0; i < historyEntries.size(); i++) {
      PSContentStatusHistory entry = historyEntries.get(i);
      if (ArrayUtils.contains(WORKFLOW_TRANSITION_IGNORE_LIST, entry.getTransitionLabel())) {
        continue;
      }
      lastComment = entry.getTransitionComment();
      break;
    }
    return lastComment;
  }

  /**
   * Creates comments list from history entries.
   *
   * @param historyEntries assumed not <code>null</code>.
   * @return List of PSComment objects never <code>null</code> may be empty.
   */
  private List<PSComment> createCommentsFromHistory(List<PSContentStatusHistory> historyEntries) {
    var comments = new ArrayList<PSComment>();
    for (var entry : historyEntries) {
      if (StringUtils.isNotBlank(entry.getTransitionComment())) {
        comments.add(
            new PSComment(
                entry.getTransitionComment(),
                entry.getActor(),
                entry.getTransitionLabel(),
                entry.getEventTime()));
      }
    }
    comments.sort((o1, o2) -> o2.getCommentDate().compareTo(o1.getCommentDate()));
    return comments;
  }

  @GET
  @Path("restoreRevision/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent restoreRevision(@PathParam("id") String id) {
    try {
      rejectIfBlank("restoreRevision", "id", id);
      // If item can't be restored this method throws exception with a business message.
      validateItemRestorable(id);
      PSComponentSummary sum = workflowHelper.getComponentSummary(id);

      // Create a list of ids and add the supplied item id first.
      List<String> ids = new ArrayList<>();
      ids.add(id);
      Set<String> lids = waRelService.getLocalAssets(id);
      ids.addAll(lids);
      try {
        // prepare the item for promotion
        prepareForRestore(id);
        contentWs.promoteRevisions(idMapper.getGuids(ids));
        // Adjust the relationships
        sum = workflowHelper.getComponentSummary(id);
        String cid = idMapper.getGuid(sum.getHeadLocator()).toString();
        if (!lids.isEmpty()) {
          waRelService.adjustLocalContentRelationships(cid);
        }

      } catch (Exception e) {
        throw new WebApplicationException(
            "An unexpected error occurred while restoring the prior revision, "
                + "see log for details.",
            e);
      }

      return new PSNoContent("Item with id " + id + " has been restored.");
    } catch (PSNotFoundException e) {
      log.error("Restore Revision 404. Error: {}", PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e),
          Response.Status.NOT_FOUND);
    } catch (PSValidationException e) {
      log.error("Restore Revision 403. Error: {}", PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e),
          Response.Status.FORBIDDEN);
    } catch (PSItemServiceException
        | IPSWidgetAssetRelationshipService.PSWidgetAssetRelationshipServiceException e) {
      log.error("Restore Revision Failed. Error: {}", PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  @POST
  @Path("newCopy/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSItemCopyResult createNewCopy(@PathParam("id") String id) throws PSItemServiceException {
    return createRelatedCopy(id, false);
  }

  @POST
  @Path("promotableVersion/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSItemCopyResult createPromotableVersion(@PathParam("id") String id)
      throws PSItemServiceException {
    return createRelatedCopy(id, true);
  }

  /**
   * Copy or promotable-version the item into its first folder path.
   *
   * @param id content id or guid, must not be blank
   * @param promotable {@code true} for promotable version
   */
  PSItemCopyResult createRelatedCopy(String id, boolean promotable) throws PSItemServiceException {
    try {
      rejectIfBlank(promotable ? "createPromotableVersion" : "createNewCopy", "id", id);
      IPSGuid guid = idMapper.getGuid(PSLegacyExtensionUtils.getGUID(id));
      String[] folderPaths = contentWs.findFolderPaths(guid);
      if (folderPaths == null || folderPaths.length == 0 || StringUtils.isBlank(folderPaths[0])) {
        throw new PSItemServiceException("Item has no folder path and cannot be copied.");
      }
      String folderPath = folderPaths[0];
      List<PSCoreItem> items =
          promotable
              ? contentWs.newPromotableVersions(
                  Collections.singletonList(guid),
                  Collections.singletonList(folderPath),
                  null,
                  false)
              : contentWs.newCopies(
                  Collections.singletonList(guid),
                  Collections.singletonList(folderPath),
                  null,
                  false);
      if (items == null || items.isEmpty() || items.get(0) == null) {
        throw new PSItemServiceException("Copy did not return a new item.");
      }
      PSLocator locator = (PSLocator) items.get(0).getLocator();
      if (locator == null) {
        throw new PSItemServiceException("Copy did not return a new item.");
      }
      String newId = idMapper.getString(locator);
      return new PSItemCopyResult(newId, folderPath, promotable);
    } catch (PSItemServiceException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(e);
    } catch (PSErrorResultsException | PSErrorException e) {
      log.error("Item copy failed. Error: {}", PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  @Override
  public List<PSAssetSiteImpact> getAssetSiteImpact(List<String> assetIds) {

    ArrayList<PSAssetSiteImpact> ret = new ArrayList<>();

    for (String id : assetIds) {

      Set<String> ownerPages = new HashSet<>();
      Set<String> ownerTemplates = new HashSet<>();
      Set<IPSSite> ownerSites = new HashSet<>();

      PSAssetSiteImpact impact = new PSAssetSiteImpact();

      try {
        fillOwners(id, ownerPages, ownerTemplates);
        getManagedLinkOwners(id, ownerPages, ownerTemplates, MAX_PAGES_SITEIMPACT);
      } catch (Exception e) {
        log.error(
            "Error processing Site Impact for owner Pages and Templates for Asset id: {} Error: {}",
            id,
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        // continue
      }

      for (String page : ownerPages) {
        try {
          impact.getOwnerPages().add(folderHelper.findItemPropertiesById(page));
        } catch (Exception e) {
          log.error(
              "Error processing Site Impact with owner Page {} for Asset id: {} Error: {}",
              page,
              id,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }

        List<IPSSite> sites = new ArrayList<>();
        try {
          sites = folderHelper.getItemSites(page);
        } catch (Exception e) {
          log.error(
              "Error processing Site Impact detecting owner Site for Page {} for Asset id: {}"
                  + " Error: {}",
              page,
              id,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }

        ownerSites.addAll(sites);
      }

      for (String templateId : ownerTemplates) {

        try {
          impact.getOwnerTemplates().add(templateService.find(templateId));
        } catch (Exception e) {
          log.error(
              "Error processing Site Impact for Template " + templateId + " for Asset id:" + id, e);
        }

        List<IPSSite> sites = new ArrayList<>();
        try {
          sites = folderHelper.getItemSites(templateId);
        } catch (Exception e) {
          log.error(
              "Error processing Site Impact detecting owner Site for Template "
                  + templateId
                  + " for Asset id:"
                  + id,
              e);
        }

        for (IPSSite site : sites) {
          ownerSites.add(site);
        }
      }

      impact.setOwnerSites(ownerSites);

      ret.add(impact);
    }

    return ret;
  }

  // FIXME: This really needs to be re-factored so that it is working with Jackson or Jaxb or
  // something.
  @Override
  @GET
  @Path("siteimpact/asset/{assetId}")
  @Produces(MediaType.TEXT_PLAIN)
  public String getAssetSiteImpact(@PathParam("assetId") String assetId) {
    return buildSiteImpactJson(assetId, "asset");
  }

  @Override
  @GET
  @Path("siteimpact/page/{pageId}")
  @Produces(MediaType.TEXT_PLAIN)
  public String getPageSiteImpact(@PathParam("pageId") String pageId) {
    return buildSiteImpactJson(pageId, "page");
  }

  /**
   * Shared site-impact JSON builder for assets and pages. Finds relationship owners (walks nested
   * assets) and managed-link parents that reference the item, then resolves page/template details.
   *
   * @param itemId guid string of the asset or page, assumed not blank
   * @param itemKind label for logs ("asset" or "page")
   * @return JSON string with pages and templates arrays; never null
   */
  private String buildSiteImpactJson(String itemId, String itemKind) {
    Map<String, Object> result = new LinkedHashMap<>();
    Set<String> ownerPages = new HashSet<>();
    Set<String> ownerTemplates = new HashSet<>();
    try {
      fillOwners(itemId, ownerPages, ownerTemplates);

      getManagedLinkOwners(itemId, ownerPages, ownerTemplates, MAX_PAGES_SITEIMPACT);
      List<Object> pageArray = new ArrayList<>();
      for (String page : ownerPages) {
        PSItemProperties itemProps = null;
        try {
          itemProps = folderHelper.findItemPropertiesById(page);
        } catch (Exception e) {
          log.error(
              "An error occurred while processing Site Impact checking item properties for Page:"
                  + " {} (target {} id: {}) Error: {}",
              page,
              itemKind,
              itemId,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
        if (itemProps != null) {
          pageArray.add(itemProps);
        }
      }
      List<Object> templateArray = new ArrayList<>();
      for (String templateId : ownerTemplates) {
        PSTemplateSummary template = null;
        try {
          template = templateService.find(templateId);
        } catch (Exception e) {
          log.error(
              "An error occurred while processing Site Impact with Template {} (target {} id: {})"
                  + " Error: {}",
              templateId,
              itemKind,
              itemId,
              PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }

        List<IPSSite> sites = folderHelper.getItemSites(templateId);
        if (sites != null && !sites.isEmpty()) {
          Map<String, Object> templateItem = new LinkedHashMap<>();

          if (template != null) {
            templateItem.put("template", template);
          }

          if (sites != null) {
            if (sites.get(0) != null) templateItem.put("site", sites.get(0).getName());
          }
          templateArray.add(templateItem);
        } else {
          Map<String, Object> templateItem = new LinkedHashMap<>();

          if (null != template) {
            templateItem.put("template", template);
          }

          templateArray.add(templateItem);

          if (template != null)
            log.warn(
                "template {} with id {} is not associated to any sites",
                template.getName(),
                template.getId());
        }
      }
      result.put("pages", pageArray);
      result.put("templates", templateArray);
    } catch (Exception e) {
      log.error(
          "An unexpected error occurred while fetching the site impact details for the {}.",
          itemKind,
          e);
      throw new WebApplicationException(
          "An unexpected error occurred while fetching the site impact details for the "
              + itemKind
              + ".",
          e);
    }
    try {
      ObjectMapper mapper = JsonMapper.builder().build();
      return mapper.writeValueAsString(result);
    } catch (Exception e) {
      log.error("Error serializing site impact data: {}", PSExceptionUtils.getMessageForLog(e));
      return "{}";
    }
  }

  /**
   * Helper function that fills the supplied set of owner pages and templates with the owners of the
   * of the given item, calls itself if the owner is an asset (nested local content).
   *
   * @param itemId assumed not blank (asset or page guid string).
   * @param ownerPages assumed not <code>null</code>, may be empty.
   * @param ownerTemplates assumed not <code>null</code>, may be empty.
   */
  private void fillOwners(String itemId, Set<String> ownerPages, Set<String> ownerTemplates)
      throws PSValidationException {
    Set<String> owners = null;

    owners = waRelService.getRelationshipOwners(itemId, true);

    if (owners != null) {
      for (String owner : owners) {
        IPSWorkflowHelper.PSItemTypeEnum typeEnum = workflowHelper.getItemType(owner);

        if (typeEnum.equals(IPSWorkflowHelper.PSItemTypeEnum.PAGE)) ownerPages.add(owner);
        else if (typeEnum.equals(IPSWorkflowHelper.PSItemTypeEnum.TEMPLATE))
          ownerTemplates.add(owner);
        else if (typeEnum.equals(IPSWorkflowHelper.PSItemTypeEnum.ASSET))
          fillOwners(owner, ownerPages, ownerTemplates);
      }
    }
  }

  private void getManagedLinkOwners(
      String itemId, Set<String> ownerPages, Set<String> ownerTemplates, int limit) {

    IPSGuid itemGuid = idMapper.getGuid(itemId);
    List<PSManagedLink> links = linkService.findLinksByChildId(idMapper.getContentId(itemGuid));

    for (PSManagedLink link : links) {

      if (limit <= 0 || ownerPages.size() <= limit) {
        if (link.getParentId() > 0) {
          try {
            PSContentItem parent =
                contentItemDao.find(idMapper.getGuidFromContentId(link.getParentId()).toString());

            if (parent.isPage()) {
              ownerPages.add(parent.getId());
            } else {
              fillOwners(parent.getId(), ownerPages, ownerTemplates);
            }
          } catch (PSDataServiceException e) {
            log.warn(PSExceptionUtils.getMessageForLog(e));
            log.debug(PSExceptionUtils.getDebugMessageForLog(e));
            // continue processing
          }
        } else {
          log.warn(
              "Managed Link with a parentId of -1 detected for Link Id: {} . Skipping link in Site"
                  + " Impact.",
              link.getLinkId());
          // TODO: Add autofix here once we know what the correct fix is.
        }
      } else {
        // we've hit the limit on Pages so return to the caller.
        return;
      }
    }
  }

  /**
   * Used to generate a revision map from the content status history of an item.
   *
   * @param history content status history list, assumed not <code>null</code>.
   * @return a map where the key is a revision number and the value is a map (sorted descending) of
   *     content status history id's to content status history objects.
   */
  private Map<Integer, Map<Long, PSContentStatusHistory>> buildRevisionMap(
      List<PSContentStatusHistory> history) {
    var revMap = new HashMap<Integer, Map<Long, PSContentStatusHistory>>();
    var hComp = new HistoryIdComparator();
    for (var h : history) {
      Map<Long, PSContentStatusHistory> rMap;
      int hRev = h.getRevision();
      if (!revMap.containsKey(hRev)) {
        rMap = new TreeMap<>(hComp);
        revMap.put(hRev, rMap);
      } else {
        rMap = revMap.get(hRev);
      }
      rMap.put(h.getId(), h);
    }
    return revMap;
  }

  /**
   * Used to get the latest meaningful revisions from the content status history of an item. We are
   * not concerned with Quick Edit revisions unless this is all that is available.
   *
   * @param history content status history list, assumed not <code>null</code>.
   * @return list of revisions for the item, never <code>null</code>, may be empty.
   */
  private List<PSRevision> getRevisions(List<PSContentStatusHistory> history) {
    var revisions = new ArrayList<PSRevision>();
    var revMap = buildRevisionMap(history);
    for (var rev : revMap.keySet()) {
      PSRevision psRevision = null;
      String prevStateName = "";
      var rMap = revMap.get(rev);
      for (var historyId : rMap.keySet()) {
        var hist = rMap.get(historyId);
        String currentStateName = hist.getStateName();
        if (prevStateName.equalsIgnoreCase("Quick Edit")
            && currentStateName.equalsIgnoreCase("Quick Edit")) {
          // keep the latest quick edit revision
          continue;
        }

        prevStateName = currentStateName;
        String lastModifierName =
            currentStateName.equalsIgnoreCase("Live")
                ? getLastModifierFromCheckOut(rMap, historyId)
                : hist.getLastModifierName();
        psRevision =
            new PSRevision(
                hist.getRevision(),
                PSDateUtils.getDateToString(hist.getLastModifiedDate()),
                lastModifierName,
                prevStateName);
        String transitionLabel = hist.getTransitionLabel();
        if (!transitionLabel.equalsIgnoreCase("CheckOut")
            && !transitionLabel.equalsIgnoreCase("Edit")) {
          // found the revision with the correct state
          break;
        }
      }

      if (psRevision != null) {
        // add it to the list of revisions for the item
        revisions.add(psRevision);
      }
    }

    return revisions;
  }

  /**
   * Finds the last modifier name of the first occurrence of a checkout transition, starting from
   * the specified id.
   *
   * @param rMap map of history id to content status history, ordered descending. Assumed not <code>
   *     null</code>.
   * @param startId the history id from which to start the search. Assumed not <code>null</code>.
   * @return the first checkout user name found. May be empty if a name could not be found.
   */
  private String getLastModifierFromCheckOut(Map<Long, PSContentStatusHistory> rMap, Long startId) {
    String lastCheckOutUser = "";
    for (var historyId : rMap.keySet()) {
      if (historyId >= startId) {
        continue;
      }
      var hist = rMap.get(historyId);
      if (hist.getTransitionLabel().equalsIgnoreCase("CheckOut")) {
        lastCheckOutUser = hist.getLastModifierName();
        break;
      }
    }
    return lastCheckOutUser;
  }

  /**
   * Creates a new revision from a specified component summary.
   *
   * @param sum the component summary, assumed not <code>null</code>.
   * @return the newly created {@link PSRevision} object, never <code>null</code>.
   */
  private PSRevision getRevision(PSComponentSummary sum) {
    var wf = getWorkflow(sum.getWorkflowAppId());
    var stateName = getStateById(wf, sum.getContentStateId()).getName();
    return new PSRevision(
        sum.getHeadLocator().getRevision(),
        PSDateUtils.getDateToString(sum.getContentLastModifiedDate()),
        sum.getContentLastModifier(),
        stateName);
  }

  /**
   * Comparator used for sorting the content status history map for each revision. Entries are
   * sorted in descending order.
   *
   * @author peterfrontiero
   */
  private class HistoryIdComparator implements Comparator<Object> {
    public int compare(Object id1, Object id2) {
      return Long.compare((Long) id2, (Long) id1);
    }
  }

  /**
   * Converts the given from save to the display format and from display format to save format
   * depending on the supplied flag.
   *
   * @param inputDate date String expected to be in MM/dd/yyyy HH:mm format if the isForSave is true
   *     otherwise yyyy-MM-dd HH:mm:ss.S, may be <code>null</code> or empty.
   * @return date String in the following format yyyy-MM-dd HH:mm:ss.S if isForSave is true
   *     otherwise MM/dd/yyyy HH:mm, returns empty string if the inputDate is blank.
   * @throws ParseException
   */
  private String convertDate(String inputDate, boolean isForSave) throws ParseException {
    if (StringUtils.isBlank(inputDate)) {
      return "";
    }
    FastDateFormat format1 =
        FastDateFormat.getInstance(isForSave ? "MM/dd/yyyy hh:mm a" : "yyyy-MM-dd HH:mm:ss.S");
    FastDateFormat format2 =
        FastDateFormat.getInstance(isForSave ? "yyyy-MM-dd HH:mm:ss.S" : "MM/dd/yyyy hh:mm a");
    Date dbDate = format1.parse(inputDate);
    String date = format2.format(dbDate);
    return date;
  }

  /**
   * Revision Explorer marks current. A checked-out item (including one whose older revision was
   * just promoted) uses the edit revision, which is not always the highest revision number.
   *
   * @param summary component summary, may be {@code null}
   * @return a positive revision id, or {@code 0} when unknown
   */
  static int explorerCurrentRevision(PSComponentSummary summary) {
    if (summary == null) {
      return 0;
    }
    return Math.max(summary.getHeadLocator().getRevision(), 0);
  }

  /**
   * Revision that is currently published for the item.
   *
   * @param summary component summary, may be {@code null}
   * @return the public revision id, or {@code 0} when the item has never been published
   */
  static int publishedRevision(PSComponentSummary summary) {
    if (summary == null) {
      return 0;
    }
    return Math.max(summary.getPublicRevision(), 0);
  }

  /**
   * Prepares the supplied item for restoring a prior revision. Assumes that the item is valid for
   * restoring. Make sure to call {@link #validateItemRestorable(String)} before calling this
   * method. Checks in the item if it is checked out to the current user. Transitions to Quick edit
   * state if the item is in Live or Pending state. Uses the head locator to checkin and transition.
   *
   * @param id the ID of the item, must not be blank. Expects the string representation of guid.
   */
  private void prepareForRestore(String id)
      throws PSValidationException, IPSItemWorkflowService.PSItemWorkflowServiceException {
    rejectIfBlank("isCheckedOutToCurrentUser", "id", id);
    PSComponentSummary sum = workflowHelper.getComponentSummary(id);

    String cid = idMapper.getGuid(sum.getHeadLocator()).toString();

    // Checkin the item if it is checked out to the current user.
    if (workflowHelper.isCheckedOutToCurrentUser(cid)) {
      itemWfService.checkIn(cid);
    }
    // If the item is in pending or live state then move to quick edit state.
    if (workflowHelper.isPending(cid) || workflowHelper.isLive(cid)) {
      itemWfService.transition(cid, PSWorkflowHelper.WF_STATE_QUICKEDIT);
    }
  }

  /**
   * Validates whether the item can be restored or not, if not throws appropriate exception.
   *
   * @see IPSItemService#restoreRevision(String) for the cases in which the item is not restorable.
   * @param id the ID of the item, must not be blank. Expects the string representation of guid.
   * @throws PSItemServiceException when the item is not valid for revision promotion.
   */
  private void validateItemRestorable(String id)
      throws PSItemServiceException, PSValidationException, PSNotFoundException {
    rejectIfBlank("validateItemPromotable", "id", id);
    PSComponentSummary sum = workflowHelper.getComponentSummary(id);
    String type = workflowHelper.isPage(id) ? PAGE : ASSET;
    String opName = "Restore Revision";
    PSNoContent validationResponse = new PSNoContent("Success");

    // throw exception if the user is not an assignee
    PSAssignmentTypeEnum asmtType = null;
    try {
      List<PSAssignmentTypeEnum> atypes =
          systemService.getContentAssignmentTypes(asList(idMapper.getGuid(id)));
      asmtType = atypes.get(0);
    } catch (Exception e) {
      Object[] args = {type};

      String invalidMessage =
          new String(
              MessageFormat.format(
                      "An unexpected error occurred while promoting this {0}"
                          + ", see log for details.",
                      args)
                  .getBytes(StandardCharsets.UTF_8));
      validationResponse.setOperation(invalidMessage);
      validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
    }
    if (asmtType == PSAssignmentTypeEnum.READER || asmtType == PSAssignmentTypeEnum.NONE) {
      Object[] args = {type};

      String invalidMessage =
          new String(
              MessageFormat.format("You are not authorized to restore this {0}.", args)
                  .getBytes(StandardCharsets.UTF_8));
      validationResponse.setOperation(invalidMessage);
      validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
    }

    // throw exception if the user does not have folder permission
    IPSGuid pfGuid = folderHelper.getParentFolderId(idMapper.getGuid(id));
    PSFolderPermission.Access access = folderHelper.getFolderAccessLevel(pfGuid.toString());
    if (access == PSFolderPermission.Access.READ) {

      Object[] args = {type};
      String invalidMessage =
          new String(
              MessageFormat.format("You do not have permission to restore this {0}.", args)
                  .getBytes(StandardCharsets.UTF_8));
      validationResponse.setOperation(invalidMessage);
      validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
    }

    // if item is checked out to some one else throws exception.
    if (StringUtils.isNotBlank(sum.getCheckoutUserName())
        && !workflowHelper.isCheckedOutToCurrentUser(id)) {

      Object[] args = {type, sum.getCheckoutUserName()};
      String invalidMessage =
          new String(
              MessageFormat.format(
                      "User {1} is editing this {0}. You cannot restore " + "earlier revisions.",
                      args)
                  .getBytes(StandardCharsets.UTF_8));
      validationResponse.setOperation(invalidMessage);
      validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
    }
  }

  /**
   * Check the validity of the date againt startdate with current date and end date with current
   * date if req.startdate >= currentdate or req.enddate >=currentdate then that is valid. other
   * wise throws the error.
   *
   * @param req
   */
  private PSNoContent dateValidation(PSItemDates req) {
    PSNoContent validationResponse = new PSNoContent("Success");
    try {
      String opName = "dateValidation";
      FastDateFormat formatter = FastDateFormat.getInstance("MM/dd/yyyy hh:mm a");
      Date currentDate = new Date();
      String currentDateString = formatter.format(currentDate);
      Date currentDateFormat = formatter.parse(currentDateString);
      // Generate the message to pass in
      String invalidMessage = new String("Invalid date range:\n".getBytes(StandardCharsets.UTF_8));

      if (!StringUtils.isBlank(req.getStartDate())) {
        Date startDate = formatter.parse(req.getStartDate());
        if (!(startDate.getTime() >= currentDateFormat.getTime())) {
          // Update the invalid message: start date can not be greater than current date
          invalidMessage =
              invalidMessage.concat(
                  "Publish date or time precedes CM1 date of " + currentDateFormat + ".");
          validationResponse.setOperation(invalidMessage);
          validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
        }
      }
      if (!StringUtils.isBlank(req.getEndDate())) {
        Date endDate = formatter.parse(req.getEndDate());
        if (!(endDate.getTime() >= currentDateFormat.getTime())) {
          // Update the invalid message: end date can not be greater than current date
          invalidMessage =
              invalidMessage.concat(
                  "Removal date or time precedes CM1 date of " + currentDateFormat + ".");
          validationResponse.setOperation(invalidMessage);
          validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
        }
      }

      if (!StringUtils.isBlank(req.getStartDate()) && !StringUtils.isBlank(req.getEndDate())) {
        Date startDate = formatter.parse(req.getStartDate());
        Date endDate = formatter.parse(req.getEndDate());
        if (!(endDate.getTime() > startDate.getTime())) {
          // Update the invalid message: end date can not be greater than current date
          invalidMessage = invalidMessage.concat("Removal Date precedes Publish Date.\n");
          validationResponse.setOperation(invalidMessage);
          validateParameters(opName).reject(opName, invalidMessage).throwIfInvalid();
        }
      }
    } catch (Exception e) {
      validationResponse.setResult("error");
    }
    return validationResponse;
  }

  @GET
  @Path("getitemdates/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSItemDates getItemDates(@PathParam("id") String id) throws PSItemServiceException {

    try {
      rejectIfBlank("getItemDates", "id", id);
      try {
        idMapper.getGuid(id);
      } catch (IllegalArgumentException e) {
        throw new WebApplicationException(
            "The content item id is not valid.", Response.Status.BAD_REQUEST);
      }

      PSContentItem item = contentItemDao.find(id, true);
      if (item == null) {
        throw new WebApplicationException("Item not found.", Response.Status.NOT_FOUND);
      }
      Map<String, Object> fields = item.getFields();
      PSItemDates itemDates = new PSItemDates();
      String startDateField =
          fields.get(START_DATE) != null ? fields.get(START_DATE).toString() : "";
      String endDateField = fields.get(END_DATE) != null ? fields.get(END_DATE).toString() : "";

      try {
        startDateField = convertDate(startDateField, false);
        endDateField = convertDate(endDateField, false);
      } catch (ParseException e) {
        Object[] args = {startDateField, endDateField};
        throw new WebApplicationException(
            MessageFormat.format(
                "Error when converting one of the following date: {0}, {1}", args));
      }

      itemDates.setItemId(id);
      itemDates.setStartDate(startDateField.toLowerCase());
      itemDates.setEndDate(endDateField.toLowerCase());

      return itemDates;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSValidationException e) {
      throw new WebApplicationException(
          "The content item id is not valid.", Response.Status.BAD_REQUEST);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  @POST
  @Path("/setitemdates")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent setItemDates(PSItemDates req) throws Exception {
    if (req == null || StringUtils.isBlank(req.getItemId())) {
      throw new WebApplicationException(
          "Item id is required.", Response.Status.BAD_REQUEST);
    }
    PSNoContent validationResponse = dateValidation(req);
    if (!"Success".equals(validationResponse.getOperation())
        || "error".equalsIgnoreCase(validationResponse.getResult())) {
      String op = validationResponse.getOperation();
      String detail =
          op == null || "Success".equals(op) ? "Invalid schedule dates." : op;
      throw new WebApplicationException(detail, Response.Status.BAD_REQUEST);
    }
    String id = req.getItemId();
    IPSGuid guid = idMapper.getGuid(id);

    // Readers cannot write a schedule. Another user's checkout is a conflict, not a save.
    assertCanScheduleItem(id);
    String startDate = "";
    String endDate = "";

    try {
      startDate = convertDate(req.getStartDate(), true);
      endDate = convertDate(req.getEndDate(), true);
      startDate = StringUtils.isBlank(startDate) ? null : startDate;
      endDate = StringUtils.isBlank(endDate) ? null : endDate;
    } catch (ParseException e) {
      Object[] args = {req.getStartDate(), req.getEndDate()};
      throw new WebApplicationException(
          MessageFormat.format("Error when converting one of the following date: {0}, {1}", args),
          Response.Status.BAD_REQUEST);
    }

    PSItemStatus status = contentWs.prepareForEdit(guid);
    if (status.isDidCheckout()) {
      // Need to update the parent relationship's dependent revision for the asset
      waRelService.updateLocalRelationshipAsset(id);
    }

    PSContentItem item = contentItemDao.find(id);
    Map<String, Object> fields = item.getFields();
    fields.put(START_DATE, startDate);
    fields.put(END_DATE, endDate);
    item.setFields(fields);
    contentItemDao.save(item);
    try {
      List<String> paths = folderHelper.findPaths(idMapper.getString(guid));
      String dependentId =
          guid.toString().substring(guid.toString().lastIndexOf("-") + 1, id.length());

      if (!"".equals(startDate)) {
        auditSchedule(
            true,
            guid.toString(),
            String.valueOf(dependentId),
            paths.get(0),
            AuditOutcome.SUCCESS);
      }
      if (!"".equals(endDate)) {
        auditSchedule(
            false,
            guid.toString(),
            String.valueOf(dependentId),
            paths.get(0),
            AuditOutcome.SUCCESS);
      }
    } catch (Exception e) {
      List<String> paths = folderHelper.findPaths(idMapper.getString(guid));
      String dependentId =
          guid.toString().substring(guid.toString().lastIndexOf("-") + 1, id.length());

      auditSchedule(
          true, guid.toString(), dependentId, paths.get(0), AuditOutcome.FAILURE);
    }
    String comments = req.getComments();
    if (comments == null || comments.trim().equals("")) {
      comments = "Auto approval while scheduling";
    }

    // Below code has been done to approve page after scheduling
    try {
      itemWfService.performApproveTransition(id, true, comments);

    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException iwe) {
      log.error("PSItemWorkflowServiceException occur while approving page", iwe);

    } catch (Exception e) {
      log.error("Unexpected error occurred while approving the item while scheduling page", e);
    }
    return new PSNoContent("Item with id " + id + " has been Updated");
  }

  private void auditSchedule(
      boolean publish, String guid, String contentId, String path, AuditOutcome outcome) {
    try {
      var current = PSSecurityFilter.getCurrentRequest();
      var servletRequest = current != null ? current.getServletRequest() : null;
      if (publish) {
        PSSystemAuditLogger.pagePublishSchedule(
            servletRequest, outcome, guid, contentId, path);
      } else {
        PSSystemAuditLogger.pageRemovalSchedule(
            servletRequest, outcome, guid, contentId, path);
      }
    } catch (Exception ignored) {
      // audit must not mask primary failure
    }
  }

  @GET
  @Path("getsoprometadata/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Deprecated
  public PSSoProMetadata getSoProMetadata(@PathParam("id") String id) {
    try {
      rejectIfBlank("getSoProMetadata", "id", id);

      PSContentItem item = contentItemDao.find(id, true);
      Map<String, Object> fields = item.getFields();
      Object meta = fields.get(SOPRO_METADATA);
      String metadata = (meta != null) ? meta.toString() : "";

      return new PSSoProMetadata(id, metadata);

    } catch (PSDataServiceException e) {
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  @POST
  @Path("/setsoprometadata")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Deprecated
  public PSNoContent setSoProMetadata(PSSoProMetadata req) throws PSItemServiceException {
    try {
      String id = req.getItemId();

      // If item is checked out to some one else throw exception
      PSComponentSummary sum = workflowHelper.getComponentSummary(id);
      String type = workflowHelper.isPage(id) ? PAGE : ASSET;
      if (StringUtils.isNotBlank(sum.getCheckoutUserName())
          && !workflowHelper.isCheckedOutToCurrentUser(id)) {
        throw new PSItemServiceException(
            MessageFormat.format(
                "User {1} is editing this {0}. You cannot modify this item.",
                type, sum.getCheckoutUserName()));
      }

      PSContentItem item = contentItemDao.find(id);
      Map<String, Object> fields = item.getFields();
      fields.put(SOPRO_METADATA, req.getMetadata());
      contentItemDao.save(item);
      return new PSNoContent("Item with id " + id + " has been Updated");
    } catch (PSDataServiceException | PSNotFoundException e) {
      throw new WebApplicationException(e);
    }
  }

  /* (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#copyFolder(java.lang.String, java.lang.String, java.lang.String)
   */
  public Map<String, String> copyFolder(String srcPath, String destFolder, String name)
      throws IPSItemWorkflowService.PSItemWorkflowServiceException,
          PSErrorResultsException,
          PSDataServiceException {
    Map<String, String> assetMap = new HashMap<>();

    try {
      copyFolder(assetMap, srcPath, destFolder, name);
    } catch (Exception e) {
      throw new IPSItemWorkflowService.PSItemWorkflowServiceException(e);
    }

    return assetMap;
  }

  @GET
  @Path("findLinkedItems/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSPageLinkedToItem> findPagesLinkedToItem(@PathParam("id") String id) {
    try {
      rejectIfBlank("findPagesLinkedToItem", "id", id);

      List<PSPageLinkedToItem> linkedPages = new ArrayList<>();
      int contentId = idMapper.getContentId(id);

      List<PSManagedLink> ownerLinks = linkService.findLinksByChildId(contentId);
      for (PSManagedLink link : ownerLinks) {
        // parentId <= 0 means the link is orphaned / corrupt; skip and log (v8.1.7 #665)
        if (link.getParentId() <= 0) {
          log.warn(
              "Managed Link with an invalid parentId of {} detected for Link Id: {}. Skipping link"
                  + " in findPagesLinkedToItem.",
              link.getParentId(),
              link.getLinkId());
          continue;
        }

        final String s = idMapper.getGuidFromContentId(link.getParentId()).toString();
        PSLocator depLocator = new PSLocator(link.getParentId(), -1);
        try {
          linkedPages.addAll(getPageLinkItem(depLocator, s, null));
        } catch (Exception e) {
          log.warn(PSExceptionUtils.getMessageForLog(e));
        }
      }

      List<PSPageLinkedToItem> relationships = getLinkedItemFromRelationship(contentId);
      linkedPages.addAll(relationships);
      return linkedPages;
    } catch (PSValidationException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  private List<PSPageLinkedToItem> getPageLinkItem(
      PSLocator locator, String defaultString, PSRelationship relationship) throws Exception {

    List<PSPageLinkedToItem> items = new ArrayList<>();
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setDependent(locator);
    filter.setName(PSRelationshipConfig.TYPE_LOCAL_CONTENT);

    final List<PSItemSummary> owners =
        contentWs.findOwners(idMapper.getGuid(locator), filter, false);
    for (PSItemSummary owner : owners) {
      // In case RichTextEditor is associated with the current page and is having a link to
      // someother page
      // then don't want to return the same page as dependent
      if (isSelfReference(owner, relationship)) {
        continue;
      }
      String pagePath = resolvePagePath(owner, defaultString);
      if (pagePath == null) {
        continue;
      }
      items.add(toLinkedItem(owner, pagePath, relationship));
    }
    return items;
  }

  private boolean isSelfReference(PSItemSummary owner, PSRelationship relationship) {
    if (owner.getGUID() == null || relationship == null || relationship.getDependent() == null) {
      return true;
    }
    return owner.getGUID().getUUID() == relationship.getDependent().getId();
  }

  private String resolvePagePath(PSItemSummary owner, String defaultString) throws Exception {
    List<String> paths = null;
    if (defaultString != null) {
      paths = folderHelper.findPaths(idMapper.getString(owner.getGUID()));
    }
    if (paths != null && !paths.isEmpty()) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7615) —
      // CMS logical folder path join: findPaths() returns PSFolderPathUtils-style
      // '/'-separated logical paths on every OS, never a filesystem path.
      return paths.get(0) + "/" + owner.getName();
    }
    return owner.getName();
  }

  private PSPageLinkedToItem toLinkedItem(
      PSItemSummary owner, String pagePath, PSRelationship relationship) {
    String relationshipGuid = relationship == null ? null : relationship.getGuid().toString();
    return new PSPageLinkedToItem(owner.getGUID().toString(), pagePath, relationshipGuid);
  }

  private List<PSPageLinkedToItem> getLinkedItemFromRelationship(int itemId) {
    List<PSPageLinkedToItem> linkedPages = new ArrayList<>();
    try {
      // get all dependent relationships for the current content id and delete
      PSRelationshipFilter filter = new PSRelationshipFilter();
      filter.setCategory(PSRelationshipFilter.FILTER_CATEGORY_ACTIVE_ASSEMBLY);
      filter.setCommunityFiltering(false); // do not filter by community
      filter.setDependentId(itemId); // disregard dependent revision
      List<PSRelationship> relationships = this.relationshipService.findByFilter(filter);
      List<Integer> owners = new ArrayList<>();
      if (relationships != null && relationships.size() > 0) {
        for (PSRelationship relationship : relationships) {
          int ownerId = relationship.getOwner().getId();
          // Trying to avoid returning multiple of same owner or if Relationship is deleted
          // (dependent revision = -1)
          if (!owners.contains(Integer.valueOf(ownerId))
              && relationship.getDependent().getRevision() != -1) {
            owners.add(Integer.valueOf(ownerId));
            final String s = idMapper.getGuidFromContentId(ownerId).toString();
            linkedPages.addAll(getPageLinkItem(relationship.getOwner(), s, relationship));
          }
        }
      }

    } catch (Exception e) {
      // here it may be better not to throw exception, just proceed with the 'remove from site' as
      // it was previous behavior.
      log.error("Unable to retrieve pages which link to current item: " + itemId, e);
    }
    return linkedPages;
  }

  /**
   * Copy folder method is passed assetMap to store current state of copied assets while recursing
   * to allow for rollback on exception.
   *
   * @param assetMap
   * @param srcPath
   * @param destFolder
   * @param name
   */
  private void copyFolder(
      Map<String, String> assetMap, String srcPath, String destFolder, String name)
      throws Exception {
    rejectCopyFolderArgs(srcPath, destFolder, name);

    List<IPSItemSummary> sums = folderHelper.findItems(srcPath);
    String folderPath = ensureCopyDestinationFolder(destFolder, name, srcPath);
    copyFolderEntries(assetMap, sums, srcPath, folderPath);
  }

  /** Rejects blank folder-copy arguments before any CMS lookup. */
  private static void rejectCopyFolderArgs(String srcPath, String destFolder, String name) {
    if (StringUtils.isBlank(srcPath)) {
      throw new IllegalArgumentException("srcPath may not be blank");
    }

    if (StringUtils.isBlank(destFolder)) {
      throw new IllegalArgumentException("destFolder may not be blank");
    }

    if (StringUtils.isBlank(name)) {
      throw new IllegalArgumentException("name may not be blank");
    }
  }

  /** Resolves the destination folder path, creating the folder when it does not exist yet. */
  private String ensureCopyDestinationFolder(String destFolder, String name, String srcPath)
      throws Exception {
    String folderPath = folderHelper.concatPath(destFolder, name);
    IPSItemSummary destSum = null;
    try {
      destSum = folderHelper.findFolder(folderPath);
    } catch (Exception e) {
      // folder doesn't exist
    }

    if (destSum == null) {
      contentWs.addFolder(name, destFolder, srcPath, false);
    }
    return folderPath;
  }

  /** Copies each entry of a listed source folder: sub-folders recurse, assets are cloned. */
  private void copyFolderEntries(
      Map<String, String> assetMap, List<IPSItemSummary> sums, String srcPath, String folderPath)
      throws Exception {
    for (IPSItemSummary sum : sums) {
      String sumName = sum.getName();
      if (sum.isFolder()) {
        copyFolder(assetMap, folderHelper.concatPath(srcPath, sumName), folderPath, sumName);
      } else {
        copyFolderAsset(assetMap, sum, folderPath);
      }
    }
  }

  /**
   * Clones a single asset into the destination folder and records the id mapping for rollback.
   * Currently the item is assumed to be an asset; eventually this should delegate to the copy
   * methods of the page service (for site sub-folder copy) and asset service (when copy asset is
   * implemented).
   */
  private void copyFolderAsset(Map<String, String> assetMap, IPSItemSummary sum, String folderPath)
      throws Exception {
    String id = sum.getId();

    List<PSCoreItem> items =
        contentWs.newCopies(
            Collections.singletonList(idMapper.getGuid(id)),
            Collections.singletonList(folderPath),
            null,
            false);
    PSCoreItem item = items.get(0);
    PSLocator locator = (PSLocator) item.getLocator();

    String copyAssetId = idMapper.getString(locator);

    itemWfService.checkOut(copyAssetId);
    PSAsset copyAsset = assetDao.find(copyAssetId);
    Map<String, Object> fieldMap = copyAsset.getFields();
    String copyName = resolveFolderCopyName(copyAsset.getType(), fieldMap, sum.getName());

    fieldMap.put("sys_title", copyName);
    copyAsset.setName(copyName);
    assetDao.save(copyAsset);
    assetMap.put(id, idMapper.getString(locator));
    itemWfService.checkIn(copyAssetId);
  }

  /**
   * Resolves the display name for a copied asset, retargeting form and uniquely-named assets so
   * the copy does not collide with existing items.
   */
  private String resolveFolderCopyName(String type, Map<String, Object> fieldMap, String sumName)
      throws Exception {
    if (type.equals(PSAssetRestService.FORM_CONTENT_TYPE)) {
      return renameFormCopyFields(fieldMap, sumName);
    }
    if (UNIQUE_FIELDS.containsKey(type)) {
      return renameUniqueFieldCopyFields(type, fieldMap, sumName);
    }
    return sumName;
  }

  /** Assigns a system-unique form name and retargets the rendered form payload to it. */
  private String renameFormCopyFields(Map<String, Object> fieldMap, String sumName)
      throws Exception {
    // form names must be unique across the system
    int i = 2;
    String copyNameBase = sumName + "-copy";
    String copyName = copyNameBase;
    while (!assetDao.findByTypeAndName(PSAssetRestService.FORM_CONTENT_TYPE, copyName).isEmpty()) {
      copyName = copyNameBase + '-' + i++;
    }

    String renderedForm = (String) fieldMap.get(PSAssetRestService.FORM_RENDEREDFORM_FIELD_NAME);
    renderedForm =
        StringUtils.replaceOnce(
            renderedForm, "{jQuery('#" + sumName + "')", "{jQuery('#" + copyName + "')");
    renderedForm =
        StringUtils.replaceOnce(
            renderedForm,
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue
            // #7615) — '\"' sequences are Java escapes producing HTML attribute
            // quotes ('<form name="...">'), not path separators.
            "<form name=\"" + sumName + "\"",
            // mkd-code-review[paths.hardcoded_sep]: same adjudication as above (issue #7615).
            "<form name=\"" + copyName + "\"");
    renderedForm =
        StringUtils.replaceOnce(
            renderedForm,
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue
            // #7615) — '\"' sequences are Java escapes producing HTML attribute
            // quotes ('<input value="...">'), not path separators.
            "<input value=\"" + sumName + "\"",
            // mkd-code-review[paths.hardcoded_sep]: same adjudication as above (issue #7615).
            "<input value=\"" + copyName + "\"");
    fieldMap.put(PSAssetRestService.FORM_RENDEREDFORM_FIELD_NAME, renderedForm);

    String formData = (String) fieldMap.get(PSAssetRestService.FORM_FORMDATA_FIELD_NAME);
    formData =
        StringUtils.replaceOnce(
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue
            // #7615) — '\"' sequences are Java escapes producing JSON quotes
            // ('{"name":"..."}'), not path separators.
            formData, "{\"name\":\"" + sumName + "\"", "{\"name\":\"" + copyName + "\"");
    fieldMap.put(PSAssetRestService.FORM_FORMDATA_FIELD_NAME, formData);

    return copyName;
  }

  /**
   * Assigns a system-unique value to the asset's unique field and returns the matching unique
   * display title. The shared counter is preserved from the original implementation: title
   * suffixes continue the sequence used for the unique-field suffixes.
   */
  private String renameUniqueFieldCopyFields(
      String type, Map<String, Object> fieldMap, String sumName) throws Exception {
    String uniqueField = UNIQUE_FIELDS.get(type);

    // name must be unique across the system
    int i = 2;
    String unique_name = StringUtils.defaultString((String) fieldMap.get(uniqueField), sumName);

    String copyNameBase = unique_name + "-copy";
    String titleCopyNameBase = sumName + "-copy";

    String copyName = copyNameBase;
    String titleCopyName = titleCopyNameBase;
    HashSet<String> names = new HashSet<>();
    HashSet<String> titles = new HashSet<>();
    for (PSAsset asset : assetDao.findByType(type)) {
      names.add((String) asset.getFields().get(uniqueField));
      titles.add((String) asset.getFields().get("sys_title"));
    }

    while (names.contains(copyName)) {
      copyName = copyNameBase + '-' + i++;
    }

    while (titles.contains(titleCopyName)) {
      titleCopyName = titleCopyNameBase + '-' + i++;
    }

    if (unique_name != null) {
      fieldMap.put(uniqueField, copyName);
    }

    return titleCopyName;
  }

  @PUT
  @Path("/addtomypages/{pageId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent addToMyPages(@PathParam("pageId") String pageId) {
    try {
      rejectIfBlank("isMyPage", "pageId", pageId);

      int id = idMapper.getContentId(pageId);
      addUserItem(PSWebserviceUtils.getUserName(), id, PSUserItemTypeEnum.FAVORITE_PAGE);

      return new PSNoContent("Successfully added page to my pages");
    } catch (PSValidationException | IPSGenericDao.SaveException e) {
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  @PUT
  @Path("/addtomypages/{userName}/{pageId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent addToMyPages(
      @PathParam("userName") String userName, @PathParam("pageId") String pageId) {
    try {
      rejectIfBlank("isMyPage", "userName", userName);
      rejectIfBlank("isMyPage", "pageId", pageId);

      int id = idMapper.getContentId(pageId);
      addUserItem(userName, id, PSUserItemTypeEnum.FAVORITE_PAGE);

      return new PSNoContent("Successfully added page to my pages");
    } catch (PSValidationException | IPSGenericDao.SaveException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  @DELETE
  @Path("/removefrommypages/{pageId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent removeFromMyPages(@PathParam("pageId") String pageId) {
    try {
      rejectIfBlank("isMyPage", "pageId", pageId);

      int id = idMapper.getContentId(pageId);
      removeUserItem(PSWebserviceUtils.getUserName(), id);

      return new PSNoContent("Successfully removed page from my pages");
    } catch (PSValidationException e) {
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  /**
   * Whether the given page is in the current user's My Pages / bookmarks.
   *
   * <p>Internal sitemanage surface (not the public OpenAPI {@code rest} module). Produces JSON/XML
   * like sibling item endpoints so SPA clients that send {@code Accept: application/json} do not
   * receive HTTP 406.
   */
  @GET
  @Path("/ismypage/{pageId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public boolean isMyPage(@PathParam("pageId") String pageId) {
    try {
      rejectIfBlank("isMyPage", "pageId", pageId);
      boolean result = false;

      int id = idMapper.getContentId(pageId);
      PSUserItem userItem = userItemDao.find(PSWebserviceUtils.getUserName(), id);
      result = userItem != null;
      return result;
    } catch (PSValidationException e) {
      throw new WebApplicationException(PSExceptionUtils.getMessageForLog(e));
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#getUserItems(java.lang.String)
   */
  public List<PSUserItem> getUserItems(String userName) {
    userName = StringUtils.defaultString(userName);
    return userItemDao.find(userName);
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#getUserItems(int)
   */
  public List<PSUserItem> getUserItems(int itemId) {
    return userItemDao.find(itemId);
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#addUserItem(java.lang.String, int, com.percussion.itemmanagement.service.IPSItemService.PSUserItemTypeEnum)
   */
  public void addUserItem(String userName, int itemId, PSUserItemTypeEnum type)
      throws IPSGenericDao.SaveException {
    Validate.notEmpty(userName);
    PSUserItem userItem = userItemDao.find(userName, itemId);
    if (userItem == null) {
      userItem = new PSUserItem();
      userItem.setUserName(userName);
      userItem.setItemId(itemId);
      userItem.setType(type.toString());
      try {
        userItemDao.save(userItem);
      } catch (PSDataServiceException e) {
        throw new IPSGenericDao.SaveException("Failed to save user item", e);
      }
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#removeUserItem(java.lang.String, int)
   */
  public void removeUserItem(String userName, int itemId) {
    Validate.notEmpty(userName);
    PSUserItem userItem = userItemDao.find(userName, itemId);
    if (userItem != null) {
      userItemDao.delete(userItem);
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#deleteUserItems(int)
   */
  public void deleteUserItems(int itemId) {
    List<PSUserItem> userItems = userItemDao.find(itemId);
    for (PSUserItem userItem : userItems) {
      userItemDao.delete(userItem);
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.itemmanagement.service.IPSItemService#deleteUserItems(java.lang.String)
   */
  public void deleteUserItems(String userName) {
    Validate.notEmpty(userName);
    List<PSUserItem> userItems = userItemDao.find(userName);
    for (PSUserItem userItem : userItems) {
      userItemDao.delete(userItem);
    }
  }

  /**
   * Deletes all the user items either for a user or for an item
   *
   * @param source assumed to be username if the isUser is <code>true</code> otherwise assumed to be
   *     content item guid.
   * @param isUser set to <code>true</code> if the source is user name, <code>false</code> if the
   *     source is content item guid
   */
  private void deleteUserItems(String source, boolean isUser) {
    if (isUser) {
      deleteUserItems(source);
    } else {
      int id = idMapper.getContentId(source);
      deleteUserItems(id);
    }
  }

  /**
   * Cleanup assets folder on error
   *
   * @param itemMap map from copyFolder contains all known id maps until error.
   * @param folderName Root destination folder
   * @throws PSItemServiceException
   */
  @Override
  public void rollBackCopiedFolder(Map<String, String> itemMap, String folderName)
      throws PSItemServiceException {

    IPSSqlPurgeHelper purgeHelper = PSSqlPurgeHelperLocator.getPurgeHelper();
    if (itemMap != null) {
      ArrayList<PSLocator> itemsToDelete = new ArrayList<>();
      for (String guid : itemMap.values()) {
        itemsToDelete.add(idMapper.getLocator(guid));
      }
      try {
        purgeHelper.purgeAll(itemsToDelete);
      } catch (Exception e) {
        throw new PSItemServiceException("Cannot purge items in copy rollback", e);
      }
    }

    if (folderName != null) {
      Number id;
      PSLocator locator = null;
      try {
        id = folderHelper.findLegacyFolderIdFromPath(folderName);
        if (id != null) {
          locator = new PSLocator(id.intValue());
        }
      } catch (Exception e) {
        log.warn(
            "cannot find copied folder during rollback "
                + folderName
                + " it may not have been created",
            e);
      }

      if (locator != null) {
        try {
          purgeHelper.purgeAll(Collections.singletonList(locator));
        } catch (Exception e) {
          log.error("Cannot rollback copied folder " + folderName + " with id " + locator.getId());
        }
      }
    }
  }

  @Override
  @GET
  @Path("mycontent")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSItemProperties> getMyContent() {
    String user = PSWebserviceUtils.getUserName();
    List<PSUserItem> userItems = getUserItems(user);
    List<PSItemProperties> items = new ArrayList<>();
    for (PSUserItem uItem : userItems) {
      PSItemProperties itemProps = null;
      try {
        // Skip bookmarked items that have been recycled (GH-877 / v8.1.7 PR #893).
        if (recycleService.isInRecycler(String.valueOf(uItem.getItemId()))) {
          continue;
        }
        itemProps =
            folderHelper.findItemPropertiesById(
                idMapper.getGuid(new PSLocator(uItem.getItemId())).toString());
        if (itemProps != null) {
          items.add(itemProps);
        }
      } catch (Exception e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        // continue processing
      }
    }
    return new PSItemPropertiesList(items);
  }

  public class SecureKeyRotationListener implements PropertyChangeListener {
    @Override
    public void propertyChange(PropertyChangeEvent evt) {
      try {
        Set<Integer> processedPages = new HashSet<>();
        Collection<PSAsset> assets = assetDao.findAllAssetsUsingEncryption();
        for (PSAsset asset : assets) {
          Set<String> pages = waRelService.getRelationshipOwners(asset.getId());
          for (String page : pages) {
            if (workflowHelper.isTemplate(page)) {
              Collection<Integer> pageIds = templateService.getPageIdsForTemplate(page);
              for (Integer pageContentId : pageIds) {
                if (processedPages.contains(pageContentId)) {
                  continue;
                }
                if (addToIncrementalQueue(pageContentId)) {
                  processedPages.add(pageContentId);
                }
              }
            } else if (workflowHelper.isPage(page)) {
              int contentId = ((PSLegacyGuid) idMapper.getGuid(page)).getContentId();
              if (processedPages.contains(contentId)) {
                continue;
              }
              if (addToIncrementalQueue(contentId)) {
                processedPages.add(contentId);
              }
            }
          }
        }

      } catch (PSReportFailedToRunException
          | PSValidationException
          | PSNotFoundException
          | IPSGenericDao.LoadException e) {
        log.error(
            "Secure Key Rotation Failed to get Asset Pages with Encryption. ERROR: {}",
            PSExceptionUtils.getMessageForLog(e));
      }
    }

    private boolean addToIncrementalQueue(int pageId) {
      try {
        IPSGuid contentGuid = PSGuidUtils.makeGuid(pageId, PSTypeEnum.LEGACY_CONTENT);
        PSContentChangeEvent changeEvent = new PSContentChangeEvent();
        changeEvent.setChangeType(PSContentChangeType.PENDING_LIVE);
        changeEvent.setContentId(pageId);
        IPSSite site = publishingWs.getItemSites(contentGuid).get(0);
        changeEvent.setSiteId(site.getSiteId());
        changeService.contentChanged(changeEvent);

      } catch (PSDataServiceException e) {
        log.error(
            "Secure Key Rotation Failed to add page : {} to Incremental Queue. ERROR: {}",
            pageId,
            PSExceptionUtils.getMessageForLog(e));
        return false;
      }
      return true;
    }
  }

  public static final String PAGE = "page";
  public static final String ASSET = "asset";
  public static final String START_DATE = "sys_contentstartdate";
  public static final String END_DATE = "sys_contentexpirydate";
  public static final String SOPRO_METADATA = "social_promotion_metadata";
  private static final String[] WORKFLOW_TRANSITION_IGNORE_LIST = {
    "CheckOut", "CheckIn", "Edit", "Live"
  };

  /** Logger for this service. */
  public static final Logger log = LogManager.getLogger(PSItemService.class);
}
