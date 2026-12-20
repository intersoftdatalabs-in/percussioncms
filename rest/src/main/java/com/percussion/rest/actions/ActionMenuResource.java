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

package com.percussion.rest.actions;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/** REST resource exposing Action Menu operations. */
@PSSiteManageBean(value = "restActionMenuResource")
@Path("/actions")
@Tag(name = "Action Menu", description = "Action Menu operations")
public class ActionMenuResource {

  /** Logger used by this resource. */
  private static final Logger log = LogManager.getLogger(ActionMenuResource.class);

  /** Adaptor that implements the action menu operations. */
  @Autowired private IActionMenuAdaptor adaptor;

  /** Injected URI info, may be {@code null}. */
  @Context private UriInfo uriInfo;

  /** No-op constructor. */
  public ActionMenuResource() {}

  /**
   * Developer P0 catalog: all design-time action menus (UI-02 read).
   *
   * <p>Prefer this over {@code /find} when no filter criteria are needed; failures surface as 500
   * rather than empty lists.
   */
  @GET
  @Path("/catalog")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List action menus (catalog)",
      description =
          "Lists CX action menus for the Developer module. Admin create/save/delete user menus"
              + " via POST/PUT/DELETE on this resource. PUT round-trips usage/command fields"
              + " (handler, url, parameters, command properties) plus visibilityContexts and"
              + " uiContexts. Ordered child associations on a user cascading MENU use PUT"
              + " /actions/{idOrName}/children.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ActionMenu> listActionMenus() {
    try {
      List<ActionMenu> list = requireAdaptor().findMenus(null, null, null, null, null);
      return list != null ? list : Collections.emptyList();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Error listing action menus", e);
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/catalog/{idOrName}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Get action menu detail",
      description =
          "Loads one action menu by name or numeric id, including visibilityContexts and"
              + " uiContexts when present. Nested children come from RXMENUACTIONRELATION."
              + " Admin PUT of ordered children is /services/actions/{idOrName}/children.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ActionMenu.class))),
        @ApiResponse(responseCode = "404", description = "Menu not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ActionMenu getActionMenu(@PathParam("idOrName") String idOrName) {
    try {
      ActionMenu menu = requireAdaptor().findMenuByKey(idOrName);
      if (menu == null) {
        // Generic body: do not echo raw idOrName (path probing).
        throw new WebApplicationException("Action menu not found", 404);
      }
      return menu;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Error loading action menu", e);
      throw new WebApplicationException(e, 500);
    }
  }

  private IActionMenuAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new IllegalStateException(
          "Action menu adaptor not configured (resource constructed without injection)");
    }
    return adaptor;
  }

  @GET
  @Path("/find")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Finds action menus",
      description =
          "Returns a list of Action Menus that matches the criteria. Optional uiMode"
              + " scopes the tree to one UI mode (mode id or mode name, e.g. the SPA"
              + " Explorer shell claim): menus whose uiContexts entries are scoped"
              + " exclusively to other modes are hidden (cascade: hidden parents take"
              + " their subtree). Menus without uiContexts, and entries the server"
              + " cannot resolve, stay visible.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "404", description = "No Action Menu's found"),
        @ApiResponse(responseCode = "500", description = "Error searching for Action Menu")
      })
  public List<ActionMenu> findActions(
      @Parameter(name = "name", required = false) @QueryParam("name") String name,
      @Parameter(name = "label", required = false) @QueryParam("label") String label,
      @Parameter(name = "dynamic", required = false) @QueryParam("dynamic") Boolean dynamic,
      @Parameter(name = "item", required = false) @QueryParam("item") Boolean item,
      @Parameter(name = "cascading", required = false) @QueryParam("cascading") Boolean cascading,
      @Parameter(name = "uiMode", required = false) @QueryParam("uiMode") String uiMode) {
    var safeName = StringUtils.isBlank(name) ? null : name;
    var safeLabel = StringUtils.isBlank(label) ? null : label;
    try {
      List<ActionMenu> menus =
          Optional.ofNullable(adaptor.findMenus(safeName, safeLabel, item, dynamic, cascading))
              .orElse(Collections.emptyList());
      // SPA shell entry (#6619): hide menus scoped to foreign Workbench modes.
      if (!StringUtils.isBlank(uiMode)) {
        menus = ActionMenuUiModeFilter.filterMenusByUiMode(menus, uiMode.trim());
      }
      return menus;
    } catch (Exception e) {
      log.error("Error finding action menus: {}", e.getMessage(), e);
      return Collections.emptyList();
    }
  }

  /**
   * Bulk-loads action menus by GUID (HTTP entry point).
   *
   * <p>Body is a {@link GuidList}: {@code {"GuidList":[…]}}, a bare JSON array, or JAXB nested
   * {@code Guid} elements (same shapes {@code GuidListJsonReader} binds for ACL/community
   * bulk calls). Each element is a {@code Guid} object ({@code {"stringValue":"0-107-{id}"}}).
   *
   * @param guids the action menu GUIDs; missing/empty body loads nothing
   * @return the loaded menus in request order (empty array for empty input)
   */
  @POST
  @Path("/load")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Load action menus by GUIDs",
      description =
          "Bulk-loads persisted action menus by action GUID (PSTypeEnum.ACTION = 107, string"
              + " form 0-107-{actionId}) in one unlocked design load (IPSUiDesignWs.loadActions,"
              + " lock=false, overrideLock=false; no lock is taken). Body is a GuidList:"
              + " {\"GuidList\":[{\"stringValue\":\"0-107-42\"}]} or a bare JSON array of Guid"
              + " objects. Missing/empty body returns an empty array. Duplicates are"
              + " de-duplicated; results are in request order. Invalid, unparsable, or"
              + " wrong-type GUID is 400. No session/user is 403. Any GUID that cannot be"
              + " loaded is a generic 404 (the GUID is not echoed). Design lock failure is"
              + " 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "400", description = "Invalid GUID"),
        @ApiResponse(
            responseCode = "403",
            description = "Request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Action menu not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock required or held by another user"),
        @ApiResponse(responseCode = "500", description = "Error loading action menus")
      })
  public ActionMenu[] loadActionMenus(
      @Parameter(
              description = "Action menu GUIDs to load (GuidList body)",
              required = false)
          GuidList guids) {
    return loadActions(guids);
  }

  /**
   * Loads action menus by GUIDs via the adaptor's unlocked design load.
   *
   * <p>Wiring must fail loudly (500 via {@link #requireAdaptor()}), matching the other finders
   * on this resource; {@code null}/empty input then returns an empty array without a design
   * call.
   *
   * @param guids the action menu GUIDs
   * @return the loaded menus in request order (empty array for empty input)
   */
  public ActionMenu[] loadActions(List<Guid> guids) {
    IActionMenuAdaptor menuAdaptor = requireAdaptor();
    if (guids == null || guids.isEmpty()) {
      return new ActionMenu[0];
    }
    try {
      List<ActionMenu> menus = menuAdaptor.loadActions(guids);
      return menus != null ? menus.toArray(new ActionMenu[0]) : new ActionMenu[0];
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error("Error loading action menus by GUID: {}", e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Accepts content ids (and legacy assignment type ids) and returns the workflow transition
   * menus the current user may take on those items. Collection {@code POST /actions} is Admin
   * create; this finder stays under {@code /find/transitions}.
   *
   * @param request the request payload; {@code contentIds} is required and each id must be
   *     {@code > 0}
   * @return allowed transition items (synthesized {@code MENUITEM}s, one per trigger allowed
   *     for every requested item)
   */
  @POST
  @Path("/find/transitions")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Find allowed workflow transition menus",
      description =
          "Accepts an object with an array of content ids and optional legacy assignment type"
              + " ids and returns one ActionMenu MENUITEM per workflow transition the current"
              + " user may take on every requested item (server-computed from the authenticated"
              + " user/roles; client assignmentTypeIds are validated but never trusted to widen"
              + " the result). Synthesized items are not persisted catalog menus (id -1, no"
              + " GUID). Missing/empty/non-positive contentIds or out-of-range assignmentTypeIds"
              + " are 400. No session/user is 403. Unknown content id is 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Content item not found"),
        @ApiResponse(responseCode = "500", description = "Error searching for transitions")
      })
  public ActionMenuList getAllowedTransitions(AllowedWorkflowTransitionsRequest request) {
    // Wiring must fail loudly (500), matching the other finders on this resource.
    IActionMenuAdaptor menuAdaptor = requireAdaptor();
    if (request == null || request.getContentIds() == null || request.getContentIds().length == 0) {
      throw new WebApplicationException("contentIds is required", 400);
    }
    var contentIds =
        Arrays.stream(request.getContentIds()).boxed().toArray(Integer[]::new);
    for (Integer contentId : contentIds) {
      if (contentId == null || contentId <= 0) {
        throw new WebApplicationException("contentIds must be positive", 400);
      }
    }
    Integer[] assignmentTypeIds = null;
    if (request.getAssignmentTypeIds() != null) {
      assignmentTypeIds =
          Arrays.stream(request.getAssignmentTypeIds()).boxed().toArray(Integer[]::new);
      for (Integer assignmentTypeId : assignmentTypeIds) {
        if (assignmentTypeId == null || assignmentTypeId < 0 || assignmentTypeId > 4) {
          throw new WebApplicationException(
              "assignmentTypeIds must be assignment type ids (0-4)", 400);
        }
      }
    }
    try {
      List<ActionMenu> menus = menuAdaptor.findAllowedTransitions(contentIds, assignmentTypeIds);
      return new ActionMenuList(menus != null ? menus : Collections.emptyList());
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error("Error finding allowed workflow transitions: {}", e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create action menu",
      description =
          "Admin. Creates and persists a user action menu via IPSUiDesignWs.createActions then"
              + " saveActions (Workbench Finish, held design lock released on save). JSON body"
              + " is ActionMenu (wrap {\"ActionMenu\":{…}} or flat). Collection POST is create;"
              + " allowedWorkflowTransitionsRequest belongs on POST /actions/find/transitions"
              + " (#4123). Name is required, unique (case-insensitive), and must not contain"
              + " whitespace or wildcards. Optional label, description, menuType, and url (GET"
              + " detail fields) are applied before save. Duplicate name is 409. System menus"
              + " are not created here. Ordered child associations use PUT"
              + " /actions/{idOrName}/children after create.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = ActionMenu.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "409", description = "A menu with that name already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  /** Admin create of a user action menu. */
  public ActionMenu createActionMenu(ActionMenu body) {
    try {
      if (body != null) {
        body.setGuid(null);
        body.setId(-1);
      }
      ActionMenu created = requireAdaptor().createActionMenu(body);
      if (created == null) {
        throw new WebApplicationException("Failed to create action menu", 500);
      }
      return created;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin copy of a system or user action menu/entry into a new editable user copy. */
  @POST
  @Path("/{idOrName}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Copy action menu to a user copy",
      description =
          "Admin. Copies a system or user action menu/entry into a new editable user menu under a"
              + " unique target name (label, description, URL, menu type, handler, parameters,"
              + " command properties, visibility contexts, ui contexts, and ordered child"
              + " associations are cloned). The source is not modified and its design lock is not"
              + " stolen. JSON body is ActionMenuCopy ({\"ActionMenuCopy\":{\"name\":…}}) with the"
              + " new name. Duplicate target name is 409. Invalid or blank name is 400. Missing"
              + " source is 404. Non-Admin is 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Copied",
            content = @Content(schema = @Schema(implementation = ActionMenu.class))),
        @ApiResponse(responseCode = "400", description = "Invalid target name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Source action menu not found"),
        @ApiResponse(responseCode = "409", description = "A menu with the target name exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ActionMenu copyActionMenu(
      @PathParam("idOrName") String idOrName, ActionMenuCopy body) {
    if (body == null || StringUtils.isBlank(body.getName())) {
      throw new WebApplicationException("name is required", 400);
    }
    try {
      ActionMenu copied = requireAdaptor().copyActionMenu(idOrName, body.getName());
      if (copied == null) {
        throw new WebApplicationException("Action menu not found", 404);
      }
      return copied;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      log.error("Error copying action menu", e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update action menu",
      description =
          "Admin. Updates label, description, menuType, url, handler, URL parameters,"
              + " command/usage properties, visibilityContexts, and uiContexts by name, numeric"
              + " id, or GUID. Name is the catalog key and is not renamed on PUT. Loads with a"
              + " design lock (overrideLock=false) and releases on save. Unknown id is 404."
              + " Lock/dependency conflict is 409. System menus are 409 (not mutated; the lock"
              + " is not stolen). Invalid visibility or uiContext payload is 400. Nested"
              + " children on this body are ignored; ordered child associations use PUT"
              + " /actions/{idOrName}/children.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = ActionMenu.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Action menu not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Design lock, dependency conflict, or system menu cannot be mutated"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  /** Admin update of a user action menu by name, numeric id, or GUID. */
  public ActionMenu updateActionMenu(@PathParam("idOrName") String idOrName, ActionMenu body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      ActionMenu updated = requireAdaptor().saveActionMenu(idOrName, body);
      if (updated == null) {
        throw new WebApplicationException("Action menu not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/children")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace action menu children",
      description =
          "Admin. Replaces ordered child associations on a user cascading MENU (type MENU with"
              + " blank URL). Body is ActionMenuList: a JSON array, {\"ActionMenuList\":[…]},"
              + " or {\"children\":[…]}. Each child is identified by name, numeric id, or GUID"
              + " string (same catalog keys as GET). Array order is persisted (child SORTORDER"
              + " plus RXMENUACTIONRELATION). Other child fields are ignored. Empty array"
              + " clears children. Parent PUT /actions/{idOrName} does not honor children."
              + " Cycle (parent as its own child, or A→B→A), unknown child, or duplicate child"
              + " in one payload is 400 and is not persisted. System parent is 409. Non-Admin"
              + " is 403. Missing parent is 404. Non-cascading parent is 400. Loads with a"
              + " design lock (overrideLock=false) and releases on save.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated parent with children in request order",
            content = @Content(schema = @Schema(implementation = ActionMenu.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid input, unknown/duplicate child, cascading cycle, or parent is not a"
                    + " cascading MENU"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Parent action menu not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Design lock, dependency conflict, or system menu cannot be mutated"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  /** Admin replace of ordered child associations on a user cascading MENU. */
  public ActionMenu updateActionMenuChildren(
      @PathParam("idOrName") String idOrName, ActionMenuList children) {
    try {
      ActionMenuList body = children != null ? children : new ActionMenuList();
      ActionMenu updated = requireAdaptor().saveActionMenuChildren(idOrName, body);
      if (updated == null) {
        throw new WebApplicationException("Action menu not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete action menu",
      description =
          "Admin. Deletes a user action menu by name, numeric id, or GUID via"
              + " IPSUiDesignWs.deleteActions (ignoreDependencies=false). Unknown id is 404."
              + " Lock/dependency conflict is 409. System menus are 409 (not deleted; the lock"
              + " is not stolen). Following GET /catalog/{idOrName} is 404 after a successful"
              + " delete.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Action menu not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Design lock, dependency conflict, or system menu cannot be deleted"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  /** Admin delete of a user action menu by name, numeric id, or GUID. */
  public Response deleteActionMenu(@PathParam("idOrName") String idOrName) {
    try {
      boolean deleted = requireAdaptor().deleteActionMenu(idOrName);
      if (!deleted) {
        throw new WebApplicationException("Action menu not found", 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Map adaptor write failures to HTTP status. Admin/session 403 and duplicate/system 409 are
   * already {@link WebApplicationException}s from the adaptor.
   */
  static WebApplicationException mapWriteFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    if (e instanceof IllegalStateException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      String lower = msg.toLowerCase();
      if (lower.contains("lock") || lower.contains("depend")) {
        return new WebApplicationException(msg, 409);
      }
      return new WebApplicationException(e, 500);
    }
    return new WebApplicationException(e, 500);
  }

  @POST
  @Path("/find/types")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Finds action menus by content type",
      description =
          "Returns a list of Action Menus that matches the criteria. ActionId should be ignored for"
              + " these menus.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "404", description = "No Action Menu's found"),
        @ApiResponse(responseCode = "500", description = "Error searching for Action Menu")
      })
  public ActionMenuList getAllowedContentTypeMenus(AllowedContentTypeMenusRequest request) {
    // Wiring must 500; helper failures below still return an empty catalog (Explorer robustness).
    IActionMenuAdaptor menuAdaptor = requireAdaptor();
    try {
      AllowedContentTypeMenusRequest body =
          request != null ? request : new AllowedContentTypeMenusRequest();
      int[] raw = body.getContentIds() != null ? body.getContentIds() : new int[0];
      var contentIds = Arrays.stream(raw).boxed().toArray(Integer[]::new);
      List<ActionMenu> menus = menuAdaptor.findAllowedContentTypes(contentIds);
      return new ActionMenuList(menus != null ? menus : Collections.emptyList());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Error finding content-type action menus: {}", e.getMessage(), e);
      return new ActionMenuList();
    }
  }

  @GET
  @Path("/find/templates/{id}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Returns a list of allowed Templates for the given content id",
      description = "ActionId should be ignored for these menus.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Success",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = ActionMenu.class)))),
        @ApiResponse(responseCode = "404", description = "No Action Menu's found"),
        @ApiResponse(responseCode = "500", description = "Error searching for Action Menu")
      })
  public ActionMenuList getAllowedTemplateMenus(
      @Parameter(required = true, description = "The content id to retrieve template URLS for.")
          @PathParam(value = "id")
          int contentId,
      @Parameter(description = "Set to true to include AA menus.") @QueryParam(value = "isAA")
          boolean isAA) {
    // Wiring must 500; helper failures below still return an empty catalog (Explorer robustness).
    IActionMenuAdaptor menuAdaptor = requireAdaptor();
    try {
      List<ActionMenu> menus = menuAdaptor.findAllowedTemplates(contentId, isAA);
      return new ActionMenuList(menus != null ? menus : Collections.emptyList());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Error finding template action menus for contentId {}: {}", contentId, e.getMessage(), e);
      return new ActionMenuList();
    }
  }
}
