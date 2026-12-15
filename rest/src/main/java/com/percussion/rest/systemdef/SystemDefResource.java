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

package com.percussion.rest.systemdef;

import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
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
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Content-editor system definition catalog and field-property write for the Developer module
 * (CD-16).
 *
 * <p>Registered via {@link PSSiteManageBean} like sibling catalog resources.
 */
@PSSiteManageBean(value = "restSystemDefResource")
@Path("/systemdef")
@XmlRootElement
@Tag(
    name = "SystemDef",
    description =
        "Content editor system definition catalog, field-property write, field create/delete,"
            + " command-handler stylesheet associations, and application flow")
public class SystemDefResource {

  private final ISystemDefAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public SystemDefResource() {
    this.adaptor = null;
  }

  @Autowired
  public SystemDefResource(ISystemDefAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /** Package-private test hook so unit tests need not reflect on {@code uriInfo}. */
  void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get system definition field catalog",
      description =
          "Loads the content-editor system definition field catalog (global system fields)."
              + " Admin (Design) only. Save uses PUT /systemdef to patch existing field properties."
              + " Add a field with POST /systemdef/fields; remove one with DELETE"
              + " /systemdef/fields/{fieldName}. Control properties use GET/PUT"
              + " /systemdef/fields/{fieldName}/controlProperties. Field rule expressions use"
              + " GET/PUT /systemdef/fields/{fieldName}/ruleExpressions. Stylesheets use GET/PUT"
              + " /systemdef/stylesheets. Application flow uses GET/PUT"
              + " /systemdef/applicationFlow.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SystemDefDetail.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefDetail getSystemDef() {
    try {
      return requireAdaptor().getSystemDef(uriInfo.getBaseUri());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update system definition field properties",
      description =
          "Admin. Saves patches to existing system fields (searchable, occurrence/required) via"
              + " IPSContentDesignWs.loadContentEditorSystemDef (lock) then"
              + " saveContentEditorSystemDef (release). Null or empty fields leaves the catalog"
              + " unchanged. Does not create or delete fields — use nested POST/DELETE .../fields."
              + " When a field patch includes both occurrence and required they must agree (else"
              + " 400); occurrence is applied when present. Lock held by another user, or no lock"
              + " for this session, is 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = SystemDefDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input or unknown field name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description = "System def locked by another user, or design lock required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefDetail updateSystemDef(SystemDefDetail body) {
    try {
      return requireAdaptor().updateSystemDef(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/fields")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Add a field to the system definition",
      description =
          "Admin. Adds a persistable TYPE_SYSTEM field (backend column + display mapping) via"
              + " IPSContentDesignWs.loadContentEditorSystemDef (lock) then"
              + " saveContentEditorSystemDef (release). Body name is required, unique"
              + " case-insensitive, and must be a letter followed by letters, digits, or"
              + " underscore. Optional dataType defaults to text. Optional searchable and"
              + " occurrence/required use the same rules as PUT field patches. Duplicate field is"
              + " 409. Lock held by another user is 409. Control properties use GET/PUT"
              + " .../fields/{fieldName}/controlProperties. Stylesheets use GET/PUT"
              + " /systemdef/stylesheets. Application flow uses GET/PUT"
              + " /systemdef/applicationFlow.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Field added and saved",
            content = @Content(schema = @Schema(implementation = SystemDefDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid field input"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description = "A field with that name exists, or system def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefDetail addField(SystemDefFieldSummary body) {
    try {
      return requireAdaptor().addField(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/fields/{fieldName}")
  @Operation(
      summary = "Delete a field from the system definition",
      description =
          "Admin. Removes the field and its display mapping and saves via"
              + " IPSContentDesignWs.saveContentEditorSystemDef (releases the request lock)."
              + " Unknown, blank, system-mandatory, or system-internal field is 400; lock held by"
              + " another user is 409.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid, unknown, system-mandatory, or system-internal field name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "System def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteField(@PathParam("fieldName") String fieldName) {
    try {
      requireAdaptor().deleteField(uriInfo.getBaseUri(), fieldName);
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/fields/{fieldName}/controlProperties")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get system-def field control property values and choice catalog",
      description =
          "CD-16 GET (CD-07 on system def): control parameter name/value pairs and the choice"
              + " catalog for one system field. Admin only. No design lock is required. Empty"
              + " properties means none. choices is omitted when none. Jackson root wrap is"
              + " SystemDefControlProperties. Path separators and .. are 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = SystemDefControlProperties.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefControlProperties getFieldControlProperties(
      @PathParam("fieldName") String fieldName) {
    try {
      SystemDefControlProperties out =
          requireAdaptor().getFieldControlProperties(uriInfo.getBaseUri(), fieldName);
      if (out == null) {
        throw new WebApplicationException("System field not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/fields/{fieldName}/controlProperties")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace system-def field control property values and optional choice catalog",
      description =
          "CD-16 PUT (CD-07 on system def): full replace of control parameter values via"
              + " IPSContentDesignWs.loadContentEditorSystemDef (lock) then"
              + " saveContentEditorSystemDef (release). Admin only. Empty properties clears."
              + " choices omitted leaves the catalog unchanged; type none clears. Jackson root wrap"
              + " is SystemDefControlProperties. Blank field path name is 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (system-def lock released)",
            content =
                @Content(schema = @Schema(implementation = SystemDefControlProperties.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing properties, invalid choice catalog, or blank field path name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Field not found"),
        @ApiResponse(responseCode = "409", description = "System def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefControlProperties replaceFieldControlProperties(
      @PathParam("fieldName") String fieldName, SystemDefControlProperties body) {
    if (body == null || body.getProperties() == null) {
      throw new WebApplicationException("properties is required", 400);
    }
    try {
      SystemDefControlProperties out =
          requireAdaptor()
              .replaceFieldControlProperties(uriInfo.getBaseUri(), fieldName, body);
      if (out == null) {
        throw new WebApplicationException("System field not found", 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/fields/{fieldName}/ruleExpressions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get system-def field rule expressions",
      description =
          "CD-16 GET (shared rule DTO with content types): field-level validation, visibility,"
              + " input/output translation expressions, field-validation apply-when, and read-only"
              + " (editability) rules for one system field. Admin only. No design lock is"
              + " required. Empty lists mean none. Summary strings match field rows. Jackson root"
              + " wrap is ContentTypeFieldRuleExpressions. Path separators and .. are 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Field not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(
      @PathParam("fieldName") String fieldName) {
    try {
      ContentTypeFieldRuleExpressions out =
          requireAdaptor().getFieldRuleExpressions(uriInfo.getBaseUri(), fieldName);
      if (out == null) {
        throw new WebApplicationException("System field not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/fields/{fieldName}/ruleExpressions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace system-def field rule expressions",
      description =
          "CD-16 PUT (shared rule DTO with content types): full replace of field validation,"
              + " visibility, and input/output translation expressions via"
              + " IPSContentDesignWs.saveContentEditorSystemDef. Optional applyWhen writes"
              + " field-validation apply-when (empty list clears; omit preserves). Optional"
              + " readOnlyRules writes field editability rules on the field's PSUISet (empty list"
              + " clears; omit preserves; type=reference is 400). Admin only. Acquires the"
              + " system-def design lock for this request and releases it on save. Empty lists"
              + " clear. Unknown field is 404. Invalid operators are 400. Jackson root wrap is"
              + " ContentTypeFieldRuleExpressions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (system-def lock released)",
            content =
                @Content(schema = @Schema(implementation = ContentTypeFieldRuleExpressions.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing required lists, invalid rule, or invalid apply-when/readOnlyRules"
                    + " operator"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Field not found"),
        @ApiResponse(responseCode = "409", description = "System def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ContentTypeFieldRuleExpressions replaceFieldRuleExpressions(
      @PathParam("fieldName") String fieldName, ContentTypeFieldRuleExpressions body) {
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
          requireAdaptor().replaceFieldRuleExpressions(uriInfo.getBaseUri(), fieldName, body);
      if (out == null) {
        throw new WebApplicationException("System field not found", 404);
      }
      return out;
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/stylesheets")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get system-def command handler stylesheet associations",
      description =
          "CD-16 GET: command-handler default stylesheet hrefs and conditional stylesheet"
              + " entries (href + condition clauses). Admin only. No design lock is required."
              + " Jackson root wrap is SystemDefStylesheets.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SystemDefStylesheets.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefStylesheets getStylesheets() {
    try {
      return requireAdaptor().getStylesheets(uriInfo.getBaseUri());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/stylesheets")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace system-def command handler stylesheet associations",
      description =
          "CD-16 PUT: full replace of command-handler default stylesheet hrefs via"
              + " IPSContentDesignWs.loadContentEditorSystemDef (lock) then"
              + " saveContentEditorSystemDef (release). Admin only. Omitted handlers are"
              + " removed; blank href removes that handler. At least one remaining handler with"
              + " a valid file:../sys_resources|rx_resources/stylesheets/*.xsl href is required."
              + " Per handler, omitted conditionals preserve stored conditionals; a provided"
              + " conditionals list (including []) replaces them in order. Each conditional"
              + " requires a valid href and at least one condition clause (variable + operator)."
              + " Jackson root wrap is SystemDefStylesheets.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (system-def lock released)",
            content = @Content(schema = @Schema(implementation = SystemDefStylesheets.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing handlers, invalid name/href, duplicate handler, or empty set"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "System def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefStylesheets replaceStylesheets(SystemDefStylesheets body) {
    if (body == null || body.getHandlers() == null) {
      throw new WebApplicationException("handlers is required", 400);
    }
    try {
      return requireAdaptor().replaceStylesheets(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/applicationFlow")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get system-def command handler application-flow redirects",
      description =
          "CD-16 GET: command-handler default application-flow hrefs and conditional redirect"
              + " entries (href + condition clauses). Admin only. No design lock is required."
              + " Jackson root wrap is SystemDefApplicationFlow.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SystemDefApplicationFlow.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefApplicationFlow getApplicationFlow() {
    try {
      return requireAdaptor().getApplicationFlow(uriInfo.getBaseUri());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/applicationFlow")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace system-def command handler application-flow redirects",
      description =
          "CD-16 PUT: full replace of command-handler default application-flow hrefs via"
              + " IPSContentDesignWs.loadContentEditorSystemDef (lock) then"
              + " saveContentEditorSystemDef (release). Admin only. Omitted handlers are"
              + " removed. Empty href keeps an empty default path. At least one remaining"
              + " handler is required. Href must be empty or a relative"
              + " ../sys_*|rx_* CMS app path ending in .html/.xml/.jsp. Per handler, omitted"
              + " conditionals preserve stored conditionals; a provided conditionals list"
              + " (including []) replaces them in order. Each conditional requires a valid href"
              + " and at least one condition clause (variable + operator). Jackson root wrap is"
              + " SystemDefApplicationFlow.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced (system-def lock released)",
            content = @Content(schema = @Schema(implementation = SystemDefApplicationFlow.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing handlers, invalid name/href, duplicate handler, or empty set"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "System def locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SystemDefApplicationFlow replaceApplicationFlow(SystemDefApplicationFlow body) {
    if (body == null || body.getHandlers() == null) {
      throw new WebApplicationException("handlers is required", 400);
    }
    try {
      return requireAdaptor().replaceApplicationFlow(uriInfo.getBaseUri(), body);
    } catch (RuntimeException e) {
      throw mapWriteFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Map adaptor write failures to HTTP status. Lock conflicts are always 409 via {@link
   * SystemDefDesignLockException}. Unknown fields on control-property write are 404 via {@link
   * SystemDefFieldNotFoundException}.
   */
  static WebApplicationException mapWriteFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof SystemDefDesignLockException) {
      return new WebApplicationException(e.getMessage(), 409);
    }
    if (e instanceof SystemDefFieldNotFoundException) {
      return new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "System field not found", 404);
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

  private ISystemDefAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new IllegalStateException(
          "System def adaptor not configured (resource constructed without injection)");
    }
    return adaptor;
  }
}
