/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.rest.views;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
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
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * CX view design catalog (UI-07 list/detail/write) plus view execute façade for Explorer.
 *
 * <p>Searches (UI-06) remain a separate catalog. Admin POST/PUT/DELETE persist through {@link
 * IViewAdaptor} ({@code IPSUiDesignWs} create/save/delete views). Execute is a separate façade
 * and is not invoked from write. Custom-URL views invoke a path-safe classic application
 * resource; Inbox-family {@code sys_cxViews} pages stay executable for any operator. User
 * custom URL views require Admin on execute (403 otherwise). Unsafe/external/traversal URLs
 * return 400. Admin may POST/PUT a <em>user</em> custom URL view ({@code url} required).
 * Inbox-family and packaged {@code sys_cxViews} catalog keys cannot be updated or deleted
 * here.
 */
@PSSiteManageBean(value = "restViewResource")
@Path("/views")
@XmlRootElement
@Tag(name = "Views", description = "CX view design catalog, write, and view execute")
public class ViewResource {

  private final IViewAdaptor adaptor;

  public ViewResource() {
    this.adaptor = null;
  }

  @Autowired
  public ViewResource(IViewAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List view definitions",
      description =
          "Lists Content Explorer view definitions. Admin create/save/delete are POST/PUT/DELETE"
              + " on this resource.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(array = @ArraySchema(schema = @Schema(implementation = ViewDef.class)))),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ViewDef> listViews() {
    try {
      List<ViewDef> list = requireAdaptor().listViews();
      return list != null ? list : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get view detail",
      description =
          "Loads one view by name or GUID string. Field criteria included when present. Admin"
              + " write is POST/PUT/DELETE on this resource.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ViewDef.class))),
        @ApiResponse(responseCode = "404", description = "View not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewDef getView(@PathParam("idOrName") String idOrName) {
    try {
      ViewDef view = requireAdaptor().findViewByKey(idOrName);
      if (view == null) {
        throw new WebApplicationException("View not found", 404);
      }
      return view;
    } catch (WebApplicationException e) {
      // Preserve mapped HTTP errors (e.g. 503 misconfiguration from requireAdaptor)
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Execute a design view (standard field-criteria or Inbox-family custom URL). Path is
   * multi-segment so it does not collide with {@code GET /{idOrName}} catalog detail.
   */
  @POST
  @Path("/{idOrName}/execute")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Execute a design view",
      description =
          "Loads the CX view design by name, GUID, or id from the views catalog (not searches)"
              + " and executes it server-side. Standard views use design field operators, display"
              + " format, max results, and case sensitivity. Custom URL views invoke a path-safe"
              + " classic application resource (app/page) and return Explorer rows. Inbox-family"
              + " sys_cxViews pages stay executable for any operator. User custom URL views"
              + " (non-packaged names) require Admin. Optional body may override folder scope"
              + " (standard views), paging, and sort as a ViewExecuteRequest envelope or a flat"
              + " startIndex/maxResults object. Blank, external, or traversal URLs return 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ViewExecuteResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid body or invalid custom view URL"),
        @ApiResponse(responseCode = "403", description = "Admin role required for user custom URL execute"),
        @ApiResponse(responseCode = "404", description = "View not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewExecuteResult executeView(
      @PathParam("idOrName") String idOrName, ViewExecuteRequest body) {
    try {
      ViewExecuteResult result = requireAdaptor().executeView(idOrName, body);
      if (result == null) {
        throw new WebApplicationException("View not found", 404);
      }
      return result;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid execute request", 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create view",
      description =
          "Admin. Creates and persists a CX view via IPSUiDesignWs.createViews then saveViews"
              + " (held design lock, released on save). Name is required, unique"
              + " (case-insensitive), and must not contain whitespace or wildcards. Optional"
              + " label, description, type (View default), displayFormatId, and parentCategory"
              + " (1 My Content default, 2 Community Content, 3 All Content, 4 Other Content),"
              + " maximumResultSize (-1 unlimited or positive; below -1 is 400), caseSensitive,"
              + " userCustomizable, and useExternalSearch are"
              + " applied before save; a non-zero parentCategory outside 1–4 is 400. Type"
              + " CustomView (or customView=true) requires url. Duplicate name"
              + " is 409. Packaged Inbox-family names or sys_cxViews page URLs are 409."
              + " Blank/invalid url is 400. Searches are not created here (use"
              + " /services/searches). Execute is not invoked on write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = ViewDef.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Duplicate name, or Inbox-family / packaged sys_cxViews name or URL"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewDef createView(ViewDef body) {
    try {
      if (body != null) {
        body.setGuid(null);
        body.setId(0);
      }
      ViewDef created = requireAdaptor().createView(body);
      if (created == null) {
        throw new WebApplicationException("Failed to create view", 500);
      }
      return created;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update view",
      description =
          "Admin. Updates label, description, type, displayFormatId, parentCategory,"
              + " maximumResultSize, caseSensitive, userCustomizable, useExternalSearch, url,"
              + " and/or field criteria by name or GUID. Name is the catalog key and is not"
              + " renamed on PUT. Omitted fields leave stored values unchanged; parentCategory 0"
              + " and maximumResultSize 0 also mean omitted, while a non-zero parentCategory"
              + " outside 1–4 or maximumResultSize below -1 is 400. Omitted"
              + " fields leave existing criteria unchanged; an empty fields array clears them."
              + " Unknown field names are 400. User custom URL views may update url (blank url"
              + " is 400). Loads with a design lock (overrideLock=false) and releases on save."
              + " Unknown id is 404. Lock/dependency conflict is 409. Inbox-family and packaged"
              + " sys_cxViews views (name or packaged page URL) are 409 (not mutated). Searches"
              + " are not saved here. Execute"
              + " is not invoked on write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = ViewDef.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "View not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Design lock, dependency conflict, or packaged sys_cxViews view cannot be mutated"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewDef updateView(@PathParam("idOrName") String idOrName, ViewDef body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      ViewDef updated = requireAdaptor().saveView(idOrName, body);
      if (updated == null) {
        throw new WebApplicationException("View not found", 404);
      }
      return updated;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/rename")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rename a view",
      description =
          "Admin. Renames one custom CX view by name or GUID via IPSUiDesignWs load/save"
              + " (held design lock, released on save). Label, description, type, display"
              + " format, url, and field criteria are unchanged. Inbox-family and packaged"
              + " sys_cxViews views are 403 and are not renamed. Duplicate name is 409."
              + " Invalid name is 400. PUT /{idOrName} still requires the body name to match"
              + " the path and never renames. Jackson root wrap is ViewRename.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Renamed",
            content = @Content(schema = @Schema(implementation = ViewDef.class))),
        @ApiResponse(responseCode = "400", description = "Invalid new name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or packaged/system view"),
        @ApiResponse(responseCode = "404", description = "View not found"),
        @ApiResponse(responseCode = "409", description = "Name already used or design locked"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewDef renameView(@PathParam("idOrName") String idOrName, ViewRename body) {
    try {
      if (body == null || body.getName() == null || body.getName().isBlank()) {
        throw new IllegalArgumentException("name is required");
      }
      ViewDef renamed = requireAdaptor().renameView(idOrName, body.getName());
      if (renamed == null) {
        throw new WebApplicationException("View not found", 404);
      }
      return renamed;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Copies one CX view into a new unique editable view. Admin only. Packaged/system standard
   * views can be cloned into editable user copies; the source is not locked or modified.
   */
  @POST
  @Path("/{idOrName}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Copy a view",
      description =
          "Admin. Copies one CX view by name or GUID into a new unique editable view via"
              + " IPSUiDesignWs create/saveViews (held design lock, released on save). Clones"
              + " type, label, description, display format, custom URL, FTS/folder-scope"
              + " options, and field criteria. Packaged/system standard views can be cloned into"
              + " editable user copies; protected Inbox-family custom URL views cannot (409)."
              + " The source is not locked or modified. Duplicate target name is 409. Invalid"
              + " target name is 400. Missing source is 404. Searches are not copied here (use"
              + " /services/searches). Jackson root wrap is ViewCopy.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Copied",
            content = @Content(schema = @Schema(implementation = ViewDef.class))),
        @ApiResponse(responseCode = "400", description = "Invalid new name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Source view not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Target name already used, packaged/protected view, or design locked"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ViewDef copyView(@PathParam("idOrName") String idOrName, ViewCopy body) {
    if (body == null || body.getName() == null || body.getName().isBlank()) {
      throw new WebApplicationException("name is required", 400);
    }
    try {
      ViewDef copied = requireAdaptor().copyView(idOrName, body.getName());
      if (copied == null) {
        throw new WebApplicationException("View not found", 404);
      }
      return copied;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete view",
      description =
          "Admin. Deletes a CX view by name or GUID via IPSUiDesignWs.deleteViews"
              + " (ignoreDependencies=false). Unknown id is 404. Lock/dependency conflict is 409."
              + " Inbox-family and packaged sys_cxViews views are 409 (not deleted). Following"
              + " GET is 404 after a successful delete. Searches are not deleted here.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "View not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Design lock, dependency conflict, or packaged sys_cxViews view cannot be deleted"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteView(@PathParam("idOrName") String idOrName) {
    try {
      boolean deleted = requireAdaptor().deleteView(idOrName);
      if (!deleted) {
        throw new WebApplicationException("View not found", 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Map adaptor write failures to HTTP status. Admin/session 403 and duplicate 409 are already
   * {@link WebApplicationException}s from the adaptor.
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

  private IViewAdaptor requireAdaptor() {
    if (adaptor == null) {
      // Misconfiguration — not a transient handler failure (align with Slots/Locales/Keywords/Searches)
      throw new WebApplicationException(
          "View adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
