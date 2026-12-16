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
package com.percussion.sitemanage.service.impl;

import com.percussion.cms.IPSConstants;
import com.percussion.cms.PSRelationshipChangeEvent;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.design.objectstore.PSRelationshipSet;
import com.percussion.error.PSException;
import com.percussion.itemmanagement.data.PSPageLinkedToItem;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pubserver.IPSPubServerService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.contentchange.IPSContentChangeService;
import com.percussion.services.contentchange.data.PSContentChangeEvent;
import com.percussion.services.contentchange.data.PSContentChangeType;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationServiceLocator;
import com.percussion.services.relationship.IPSRelationshipService;
import com.percussion.services.relationship.PSRelationshipServiceLocator;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSPagedItemList;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.data.PSPublishingActionList;
import com.percussion.sitemanage.data.PSSitePublishResponse;
import com.percussion.sitemanage.service.IPSSitePublishService;
import com.percussion.sitemanage.service.IPSSitePublishService.PubType;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Validate;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Implements the rest service layer which delegates to the {@link IPSSitePublishService} for
 * publishing operations.
 */
@Path("/publish")
@Component("sitePublishWebAdapter")
@Lazy
public class PSSitePublishServiceWebAdapter {

  @Autowired private IPSWorkflowHelper workflowHelper;

  @Autowired private IPSIdMapper idMapper;

  @Autowired private IPSContentWs contentWs;

  @Autowired private IPSContentChangeService changeSvc;

  @Autowired private IPSFolderHelper folderHelper;

  @Autowired IPSRelationshipService relationshipService;

  private static final Logger log = LogManager.getLogger(IPSConstants.PUBLISHING_LOG);

  /**
   * Constructs a PSSitePublishServiceWebAdapter object.
   *
   * @param sitePublishService the site publish service used for publishing operations.
   */
  @Autowired
  public PSSitePublishServiceWebAdapter(IPSSitePublishService sitePublishService) {
    this.sitePublishService = sitePublishService;
  }

  /**
   * Publishes the specified site.
   *
   * @param name the name of the site to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/{name}/{server}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publish(
      @PathParam("name") String name, @PathParam("server") String server) {
    try {
      if (StringUtils.isBlank(name)) throw new IllegalArgumentException("name may not be blank");

      return sitePublishService.publish(name, PubType.FULL, null, false, server);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalStateException e) {
      throw publishInProgress(e);
    }
  }

  /**
   * Publishes the specified page.
   *
   * @param id of the page to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/page/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishPage(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.PUBLISH_NOW, id, false, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Publishes the specified resource.
   *
   * @param id of the resource to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/resource/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishResource(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("name may not be blank");

      return sitePublishService.publish(null, PubType.PUBLISH_NOW, id, true, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Publishes the specified page to staging server.
   *
   * @param id of the page to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/page/staging/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishPageToStaging(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.STAGE_NOW, id, false, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Publishes the specified resource to staging server.
   *
   * @param id of the resource to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/resource/staging/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishResourceToStaging(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("name may not be blank");

      return sitePublishService.publish(null, PubType.STAGE_NOW, id, true, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Returns the list of PSPublishingActionProperties objects and each object contains the publish
   * action.
   *
   * @param id of the guid representation of the id of the page or resource to be published, may not
   *     be blank.
   * @return The list of actions, may be empty never null.
   */
  @GET
  @Path("/publishingActions/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public Response getPublishingActions(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");
      return Response.ok(new PSPublishingActionList(sitePublishService.getPublishingActions(id)))
          .build();
    } catch (PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      // Return (not throw) so the shared runtime exception mapper keeps the
      // 404 status instead of flattening it to 500 (#4581). Do not echo the
      // path-param id into the entity (reflected XSS).
      return Response.status(Response.Status.NOT_FOUND)
          .entity("Item not found")
          .build();
    } catch (PSDataServiceException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e);
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  @PUT
  @Path("/takedown/page/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse takeDownPage(
      @PathParam("id") String id, ArrayList<PSPageLinkedToItem> linkedPages) {
    if (linkedPages != null) {
      var relsvc = PSRelationshipServiceLocator.getRelationshipService();
      var contentIds = new ArrayList<Integer>();
      var relationshipSet = new PSRelationshipSet();

      for (var item : linkedPages) {
        if (item.getRelationshipId() != null) {
          PSRelationship relationship = null;
          try {
            relationship =
                relsvc
                    .loadRelationship(idMapper.getGuid(item.getRelationshipId()).getUUID())
                    .orElse(null);

            if (relationship.isInlineRelationship()) {
              var filter = new PSRelationshipFilter();
              filter.setDependent(relationship.getOwner());
              filter.setName(PSRelationshipConfig.TYPE_LOCAL_CONTENT);

              final var owners =
                  contentWs.findOwners(idMapper.getGuid(relationship.getOwner()), filter, false);
              for (var owner : owners) {
                contentIds.add(owner.getGUID().getUUID());
              }
            } else {
              if (relationship != null) {
                relationshipSet.add(relationship);
              }
            }
          } catch (PSException e) {
            log.error("Unable to load related Relationships", e);
          }
        }
      }
      if (!relationshipSet.isEmpty()) {
        var event =
            new PSRelationshipChangeEvent(PSRelationshipChangeEvent.ACTION_MODIFY, relationshipSet);
        var notifyEvent =
            new PSNotificationEvent(PSNotificationEvent.EventType.RELATIONSHIP_CHANGED, event);
        var srv = PSNotificationServiceLocator.getNotificationService();
        srv.notifyEvent(notifyEvent);
      }
      for (var contentId : contentIds) {
        var changeEvent = new PSContentChangeEvent();
        changeEvent.setChangeType(PSContentChangeType.PENDING_LIVE);
        changeEvent.setContentId(contentId);
        var siteIds =
            folderHelper.getItemSites(idMapper.getGuidFromContentId(contentId).toString());
        if (siteIds != null && !siteIds.isEmpty()) {
          try {
            changeEvent.setSiteId(siteIds.get(0).getSiteId());
            changeSvc.contentChanged(changeEvent);
          } catch (PSDataServiceException e) {
            log.warn(
                "Error creating change event for takedown change. Error: {}",
                PSExceptionUtils.getMessageForLog(e));
          }
        }
      }
    }
    return takeDownPage(id);
  }

  /**
   * Takes the specified page down from its site.
   *
   * @param id of the page to be taken down, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/takedown/page/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse takeDownPage(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.TAKEDOWN_NOW, id, false, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Takes the specified resource down from all sites.
   *
   * @param id of the resource to be taken down, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/takedown/resource/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse takeDownResource(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.TAKEDOWN_NOW, id, true, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Takes the specified page down from its staging site.
   *
   * @param id of the page to be taken down, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/takedown/page/staging/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse takeDownPageFromStaging(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.REMOVE_FROM_STAGING_NOW, id, false, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Takes the specified resource down from all staging sites.
   *
   * @param id of the resource to be taken down, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/takedown/resource/staging/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse takeDownResourceFromStaging(@PathParam("id") String id) {
    try {
      if (StringUtils.isBlank(id)) throw new IllegalArgumentException("id may not be blank");

      return sitePublishService.publish(null, PubType.REMOVE_FROM_STAGING_NOW, id, true, null);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      if (isMalformedItemId(e)) {
        throw invalidItemId();
      }
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalArgumentException e) {
      throw invalidItemId();
    }
  }

  /**
   * Get a paged list of items that are queued for incremental publish
   *
   * @param siteName The name of the site that will be published, not <code>null</code> or empty.
   * @param serverName The name of the server that will be published to, not <code>null</code> or
   *     empty.
   * @param startIndex The starting index into the list to determine the page to return, if {@code
   *     <= 0}, the first page of results is returned
   * @param pageSize The max number of items to return per page, if {@code <=0}, all items will be
   *     returned in a single page
   * @return A paged item list with the specified page of items, not <code>null</code>, may be
   *     empty.
   */
  @GET
  @Path("/incremental/content/{name}/{server}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPagedItemList getQueuedIncrementalContent(
      @PathParam("name") String siteName,
      @PathParam("server") String serverName,
      @QueryParam("startIndex") int startIndex,
      @QueryParam("pageSize") int pageSize) {
    try {
      return sitePublishService.getQueuedIncrementalContent(
          siteName, serverName, startIndex, pageSize);
    } catch (IPSSitePublishService.PSSitePublishException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Clears every incremental-queue item for the site and server. HTTP 204 on success. HTTP 403
   * when publish is not allowed. HTTP 404 when the site or server cannot be resolved.
   */
  @DELETE
  @Path("/incremental/content/{name}/{server}")
  public Response clearQueuedIncrementalContent(
      @PathParam("name") String siteName, @PathParam("server") String serverName) {
    try {
      sitePublishService.clearQueuedIncrementalContent(siteName, serverName);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Removes one content id from the incremental queue for the site and server. HTTP 204 on
   * success. HTTP 403 when publish is not allowed. HTTP 404 when the id is not queued or the site
   * or server cannot be resolved.
   */
  @DELETE
  @Path("/incremental/content/{name}/{server}/{contentId}")
  public Response removeQueuedIncrementalContent(
      @PathParam("name") String siteName,
      @PathParam("server") String serverName,
      @PathParam("contentId") String contentId) {
    try {
      sitePublishService.removeQueuedIncrementalContent(siteName, serverName, contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Approves one queued content id for incremental publish. HTTP 204 on success. The item stays on
   * the queue. HTTP 400 when the id is not a content id or the workflow transition is rejected.
   * HTTP 403 when publish is not allowed. HTTP 404 when the id is not queued or the site or server
   * cannot be resolved.
   */
  @POST
  @Path("/incremental/content/{name}/{server}/{contentId}/approve")
  public Response approveQueuedIncrementalContent(
      @PathParam("name") String siteName,
      @PathParam("server") String serverName,
      @PathParam("contentId") String contentId) {
    try {
      sitePublishService.approveQueuedIncrementalContent(siteName, serverName, contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Removes approval from one queued content id. HTTP 204 on success. The item stays on the queue.
   * HTTP 400 when the id is not a content id or the reject transition is rejected. HTTP 403 when
   * publish is not allowed or the transition is forbidden. HTTP 404 when the id is not queued or
   * the site or server cannot be resolved.
   */
  @POST
  @Path("/incremental/content/{name}/{server}/{contentId}/unapprove")
  public Response unapproveQueuedIncrementalContent(
      @PathParam("name") String siteName,
      @PathParam("server") String serverName,
      @PathParam("contentId") String contentId) {
    try {
      sitePublishService.unapproveQueuedIncrementalContent(siteName, serverName, contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Approves one Explorer page or asset onto the incremental queue for each site the item belongs
   * to. HTTP 204 on success. HTTP 400 when the id is not a content id, the item is not on a site,
   * or the workflow transition is rejected. HTTP 403 when publish is not allowed. HTTP 409 when
   * shared assets block approval.
   */
  @POST
  @Path("/incremental/explorer/{contentId}/approve")
  public Response approveExplorerItemToIncrementalQueue(@PathParam("contentId") String contentId) {
    try {
      sitePublishService.approveExplorerItemToIncrementalQueue(contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException("Item could not be approved");
    }
  }

  /**
   * Removes approval from one Explorer page or asset that is already on the incremental queue.
   * HTTP 204 on success. The item stays queued. HTTP 400 when the id is not a content id, the item
   * is not on a site or the queue, or the reject transition is rejected. HTTP 403 when publish is
   * not allowed. HTTP 409 when the item state blocks the transition.
   */
  @POST
  @Path("/incremental/explorer/{contentId}/unapprove")
  public Response unapproveExplorerItemOnIncrementalQueue(
      @PathParam("contentId") String contentId) {
    try {
      sitePublishService.unapproveExplorerItemOnIncrementalQueue(contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException("Item could not be unapproved");
    }
  }

  /**
   * Removes one Explorer page or asset from the incremental queue. HTTP 204 on success. HTTP 400
   * when the id is not a content id, the item is not on a site, or it is not queued. HTTP 403 when
   * publish is not allowed. HTTP 409 when the queue cannot be updated.
   */
  @POST
  @Path("/incremental/explorer/{contentId}/remove")
  public Response removeExplorerItemFromIncrementalQueue(@PathParam("contentId") String contentId) {
    try {
      sitePublishService.removeExplorerItemFromIncrementalQueue(contentId);
      return Response.noContent().build();
    } catch (PSIncrementalQueueStatusException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.status(e.status())
          .entity(e.clientStatusText())
          .type(MediaType.TEXT_PLAIN)
          .build();
    } catch (IPSSitePublishService.PSSitePublishException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException("Item could not be removed");
    }
  }

  /**
   * Get a paged list of items that are unapproved but related to the items that are queued for
   * incremental publish items
   *
   * @param siteName The name of the site that will be published, not <code>null</code> or empty.
   * @param serverName The name of the server that will be published to, not <code>null</code> or
   *     empty.
   * @param startIndex The starting index into the list to determine the page to return, if {@code
   *     <= 0}, the first page of results is returned
   * @param pageSize The max number of items to return per page, if {@code <=0}, all items will be
   *     returned in a single page
   * @return A paged item list with the specified page of items, not <code>null</code>, may be
   *     empty.
   */
  @GET
  @Path("/incremental/relatedcontent/{name}/{server}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSPagedItemList getQueuedIncrementalRelatedContent(
      @PathParam("name") String siteName,
      @PathParam("server") String serverName,
      @QueryParam("startIndex") int startIndex,
      @QueryParam("pageSize") int pageSize) {
    try {
      return sitePublishService.getQueuedIncrementalRelatedContent(
          siteName, serverName, startIndex, pageSize);
    } catch (IPSSitePublishService.PSSitePublishException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Publishes the specified site.
   *
   * @param name the name of the site to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/incremental/publish/{name}/{server}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishIncremental(
      @PathParam("name") String name, @PathParam("server") String server) {
    try {
      Validate.notEmpty(name);
      Validate.notEmpty(server);

      return sitePublishService.publishIncremental(name, null, false, server);
    } catch (PSDataServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalStateException e) {
      throw publishInProgress(e);
    }
  }

  /**
   * Publishes the specified site.
   *
   * @param name the name of the site to be published, may not be blank.
   * @return response from the publishing request, never <code>null</code>.
   */
  @GET
  @Path("/incremental/publish/{name}/{server}/{itemsToApprove}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSitePublishResponse publishIncrementalWithApproval(
      @PathParam("name") String name,
      @PathParam("server") String server,
      @PathParam("itemsToApprove") String itemsToApprove) {
    try {
      Validate.notEmpty(name);
      Validate.notEmpty(server);

      return sitePublishService.publishIncrementalWithApproval(
          name, null, false, server, itemsToApprove);
    } catch (PSDataServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSPubServerService.PSPubServerServiceException
        | IPSItemService.PSItemServiceException
        | PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    } catch (IllegalStateException e) {
      throw publishInProgress(e);
    }
  }

  /** User-facing message for a publish request while the same edition is already running. */
  public static final String PUBLISH_ALREADY_RUNNING_MESSAGE =
      "A publish job for this site is already running. Wait for it to finish or stop it before"
          + " starting another.";

  /**
   * Maps the publisher's "edition is already running" state to a 409 client error with a
   * human-readable message instead of a raw IllegalStateException JSON payload (#8310).
   */
  static WebApplicationException publishInProgress(IllegalStateException e) {
    if (e.getMessage() != null && e.getMessage().contains("currently running")) {
      log.debug("Publish conflict: {}", e.getMessage());
      return new WebApplicationException(
          PUBLISH_ALREADY_RUNNING_MESSAGE, Response.Status.CONFLICT);
    }
    return new WebApplicationException(e);
  }

  /** The site publish service. Initialized in constructor, never <code>null</code> after that. */
  private IPSSitePublishService sitePublishService;

  /**
   * True when the failure was caused by a malformed (non-GUID) item id. Guid parsing fails with
   * {@link NumberFormatException}, often wrapped in a checked data-service exception by the time it
   * reaches this adapter. Malformed ids are client errors, not server errors (#4598).
   *
   * @param failure the failure to inspect, may be <code>null</code>.
   * @return <code>true</code> when a {@link NumberFormatException} is in the cause chain.
   */
  static boolean isMalformedItemId(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof NumberFormatException) {
        return true;
      }
    }
    return false;
  }

  /**
   * Client-error signal for a malformed item id. Thrown (not returned) because these endpoints
   * return entity types, not {@code Response}; the bus {@code runtimeExceptionMapper} maps {@link
   * IllegalArgumentException} to 400 (a thrown {@code WebApplicationException} would flatten to 500
   * on this bus).
   *
   * @return never <code>null</code>.
   */
  static IllegalArgumentException invalidItemId() {
    // Fixed message: never echo the raw path-param id (reflected XSS, cf. #4596).
    return new IllegalArgumentException("Invalid item id");
  }
}
