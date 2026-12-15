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

package com.percussion.rest.sharedfields;

import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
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
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Catalog and write of content-editor shared field groups for the Developer module (CD-15).
 *
 * <p>Registered via {@link PSSiteManageBean} like sibling catalog resources.
 */
@PSSiteManageBean(value = "restSharedFieldsResource")
@Path("/sharedfields")
@XmlRootElement
@Tag(name = "SharedFields", description = "Shared field group design catalog and write")
public class SharedFieldsResource {

  private final ISharedFieldsAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public SharedFieldsResource() {
    this.adaptor = null;
  }

  @Autowired
  public SharedFieldsResource(ISharedFieldsAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /** Package-private test hook so unit tests need not reflect on {@code uriInfo}. */
  void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List shared field groups",
      description =
          "Lists shared field groups from the content-editor shared definition. Admin (Design)"
              + " only. Create uses POST /sharedfields; save uses PUT /sharedfields/{name}; delete"
              + " uses DELETE /sharedfields/{name}. Add a field with POST /sharedfields/{name}/fields;"
              + " remove one with DELETE /sharedfields/{name}/fields/{fieldName}. Control properties"
              + " use GET/PUT /sharedfields/{idOrName}/fields/{fieldName}/controlProperties. Field"
              + " rule expressions use GET/PUT"
              + " /sharedfields/{idOrName}/fields/{fieldName}/ruleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = SharedFieldGroupSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<SharedFieldGroupSummary> listGroups() {
    try {
      return requireAdaptor().listGroups(uriInfo.getBaseUri());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{name}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get shared field group detail",
      description =
          "Loads one shared field group by name (Admin/Design only). Includes field catalog."
              + " Field add/remove use nested POST/DELETE .../fields. Control properties use"
              + " GET/PUT .../fields/{fieldName}/controlProperties. System-def remains a separate"
              + " catalog (see designGaps).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SharedFieldGroupDetail.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldGroupDetail getGroup(@PathParam("name") String name) {
    try {
      SharedFieldGroupDetail detail = requireAdaptor().getGroup(uriInfo.getBaseUri(), name);
      if (detail == null) {
        // Generic body: do not echo raw name (path probing).
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a shared field group",
      description =
          "Admin. Creates and persists an empty shared field group via"
              + " IPSContentDesignWs.loadContentEditorSharedDef (lock) then"
              + " saveContentEditorSharedDef (release). Name is required, must be unique"
              + " (case-insensitive), and must not contain spaces or path characters. Optional"
              + " filename defaults to {name}.xml. Duplicate name is 409. Lock held by another"
              + " user is 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created and saved",
            content = @Content(schema = @Schema(implementation = SharedFieldGroupDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or filename"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description = "A group with that name exists, or shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldGroupDetail createGroup(SharedFieldGroupDetail body) {
    try {
      return requireAdaptor().createGroup(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{name}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update a shared field group",
      description =
          "Admin. Saves filename, optional rename (body.name different from path), and patches"
              + " to existing fields (searchable, occurrence/required). Null fields leaves the"
              + " catalog unchanged. Does not create or delete fields. Acquires the shared-def"
              + " design lock for this request and releases it on save. Blank path name is 400;"
              + " missing or unsafe path name is 404. When a field patch includes both occurrence"
              + " and required they must agree (else 400); occurrence is applied when present."
              + " Lock held by another user is 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = SharedFieldGroupDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input or unknown field name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Rename target exists, or shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldGroupDetail updateGroup(
      @PathParam("name") String name, SharedFieldGroupDetail body) {
    try {
      SharedFieldGroupDetail detail = requireAdaptor().updateGroup(uriInfo.getBaseUri(), name, body);
      if (detail == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{name}")
  @Operation(
      summary = "Delete a shared field group",
      description =
          "Admin. Removes the group from the content-editor shared definition and saves via"
              + " IPSContentDesignWs.saveContentEditorSharedDef (releases the request lock)."
              + " Refused with 409 while content types still include the group (detach it from"
              + " those types first). Missing group is 404; lock held by another user is 409.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Shared def locked by another user, or the group is still included by content"
                    + " types"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteGroup(@PathParam("name") String name) {
    try {
      requireAdaptor().deleteGroup(uriInfo.getBaseUri(), name);
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{name}/fields")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Add a field to a shared field group",
      description =
          "Admin. Adds a persistable field (backend column + display mapping) to an existing"
              + " shared field group via IPSContentDesignWs.loadContentEditorSharedDef (lock) then"
              + " saveContentEditorSharedDef (release). Body name is required, unique"
              + " case-insensitive across shared groups, and must be a letter followed by letters,"
              + " digits, or underscore. Optional dataType defaults to text. Optional searchable"
              + " and occurrence/required use the same rules as PUT field patches. Duplicate field"
              + " is 409. Missing group is 404. Lock held by another user is 409. Control properties"
              + " use GET/PUT .../fields/{fieldName}/controlProperties.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Field added and saved",
            content = @Content(schema = @Schema(implementation = SharedFieldGroupDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid group or field input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group not found"),
        @ApiResponse(
            responseCode = "409",
            description = "A field with that name exists, or shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldGroupDetail addField(
      @PathParam("name") String name, SharedFieldSummary body) {
    try {
      SharedFieldGroupDetail detail = requireAdaptor().addField(uriInfo.getBaseUri(), name, body);
      if (detail == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{name}/fields/{fieldName}")
  @Operation(
      summary = "Delete a field from a shared field group",
      description =
          "Admin. Removes the field and its display mapping from the group and saves via"
              + " IPSContentDesignWs.saveContentEditorSharedDef (releases the request lock)."
              + " Missing group or field is 404; lock held by another user is 409.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "409", description = "Shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteField(
      @PathParam("name") String name, @PathParam("fieldName") String fieldName) {
    try {
      requireAdaptor().deleteField(uriInfo.getBaseUri(), name, fieldName);
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/fields/{fieldName}/controlProperties")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get shared field control property values and choice catalog",
      description =
          "CD-15 GET (CD-07 on shared defs): control parameter name/value pairs and the choice"
              + " catalog for one shared field. Admin only. No design lock is required. Empty"
              + " properties means none. choices is omitted when none. Jackson root wrap is"
              + " SharedFieldControlProperties.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = SharedFieldControlProperties.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldControlProperties getFieldControlProperties(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      SharedFieldControlProperties out =
          requireAdaptor().getFieldControlProperties(uriInfo.getBaseUri(), idOrName, fieldName);
      if (out == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/fields/{fieldName}/controlProperties")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace shared field control property values and optional choice catalog",
      description =
          "CD-15 PUT (CD-07 on shared defs): full replace of control parameter values via"
              + " IPSContentDesignWs.loadContentEditorSharedDef (lock) then"
              + " saveContentEditorSharedDef (release). Admin only. Empty properties clears."
              + " choices omitted leaves the catalog unchanged; type none clears. Jackson root wrap"
              + " is SharedFieldControlProperties.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (shared-def lock released)",
            content =
                @Content(schema = @Schema(implementation = SharedFieldControlProperties.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing properties, invalid choice catalog, or blank group/field path name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "409", description = "Shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldControlProperties replaceFieldControlProperties(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldName") String fieldName,
      SharedFieldControlProperties body) {
    if (body == null || body.getProperties() == null) {
      throw new WebApplicationException("properties is required", 400);
    }
    try {
      SharedFieldControlProperties out =
          requireAdaptor()
              .replaceFieldControlProperties(
                  uriInfo.getBaseUri(), idOrName, fieldName, body);
      if (out == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/fields/{fieldName}/ruleExpressions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get shared field rule expressions",
      description =
          "CD-15 GET (shared rule DTO with content types): field-level validation, visibility,"
              + " input/output translation expressions, field-validation apply-when, and read-only"
              + " (editability) rules for one shared field. Admin only. No design lock is"
              + " required. Empty lists mean none. Summary strings match field rows. Jackson root"
              + " wrap is ContentTypeFieldRuleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(
      @PathParam("idOrName") String idOrName, @PathParam("fieldName") String fieldName) {
    try {
      ContentTypeFieldRuleExpressions out =
          requireAdaptor().getFieldRuleExpressions(uriInfo.getBaseUri(), idOrName, fieldName);
      if (out == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (SharedFieldNotFoundException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Shared field not found", 404);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/fields/{fieldName}/ruleExpressions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace shared field rule expressions",
      description =
          "CD-15 PUT (shared rule DTO with content types): full replace of field validation,"
              + " visibility, and input/output translation expressions via"
              + " IPSContentDesignWs.saveContentEditorSharedDef. Optional applyWhen writes"
              + " field-validation apply-when (empty list clears; omit preserves). Optional"
              + " readOnlyRules writes field editability rules on the field's PSUISet (empty list"
              + " clears; omit preserves; type=reference is 400). Admin only. Acquires the"
              + " shared-def design lock for this request and releases it on save. Empty lists"
              + " clear. Unknown group or field is 404. Invalid operators are 400. Jackson root"
              + " wrap is ContentTypeFieldRuleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (shared-def lock released)",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing required lists, invalid rule, or invalid apply-when/readOnlyRules"
                    + " operator"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "409", description = "Shared def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions replaceFieldRuleExpressions(
      @PathParam("idOrName") String idOrName,
      @PathParam("fieldName") String fieldName,
      ContentTypeFieldRuleExpressions body) {
    if (body == null
        || body.getValidation() == null
        || body.getVisibility() == null
        || body.getInputTranslation() == null
        || body.getOutputTranslation() == null) {
      throw new WebApplicationException(
          "validation, visibility, inputTranslation, and outputTranslation are required", 400);
    }
    try {
      ContentTypeFieldRuleExpressions out =
          requireAdaptor()
              .replaceFieldRuleExpressions(uriInfo.getBaseUri(), idOrName, fieldName, body);
      if (out == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{group}/fields/{fieldName}/usage")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List content types using a shared field",
      description =
          "Where-used inspector for one shared field (Developer module). Admin only. No design"
              + " lock is acquired. usedBy is name-sorted and empty when no content type"
              + " includes the field. A content type counts as using the field when it"
              + " carries the field display mapping and the field is not in the"
              + " shared-field excludes.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SharedFieldUsage.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Group or field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SharedFieldUsage getFieldUsage(
      @PathParam("group") String group, @PathParam("fieldName") String fieldName) {
    try {
      SharedFieldUsage out = requireAdaptor().getFieldUsage(uriInfo.getBaseUri(), group, fieldName);
      if (out == null) {
        throw new WebApplicationException("Shared field group not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (SharedFieldNotFoundException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Shared field not found", 404);
    } catch (RuntimeException e) {
      throw new WebApplicationException(e, 500);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Map adaptor write failures to HTTP status. Lock conflicts are always 409 via {@link
   * SharedFieldDesignLockException}.
   */
  static WebApplicationException mapWriteFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof SharedFieldDesignLockException) {
      return new WebApplicationException(e.getMessage(), 409);
    }
    if (e instanceof SharedFieldNotFoundException) {
      return new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Shared field group not found", 404);
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    if (e instanceof IllegalStateException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      if (msg.toLowerCase().contains("lock")) {
        return new WebApplicationException(msg, 409);
      }
      return new WebApplicationException(e, 500);
    }
    return new WebApplicationException(e, 500);
  }

  private ISharedFieldsAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new IllegalStateException(
          "Shared fields adaptor not configured (resource constructed without injection)");
    }
    return adaptor;
  }
}
