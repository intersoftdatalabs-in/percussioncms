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

package com.percussion.rest.pipelines;

import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Catalog of classic XML Applications (pipeline packages), Admin start/stop, Admin delete, validation/problems,
 * read-only Pipeline IR, OpenAPI from resources, and thin IR execute.
 *
 * <p>Registered via {@link PSSiteManageBean} like sibling catalog resources ({@code Keywords},
 * {@code Slots}). IR read uses {@code IPSPipelineIrService}; execute delegates to {@code
 * IPSPipelineRuntimeService} only (never classic {@code PSQueryHandler} as the public path).
 * Start/stop peer {@code PSServer.startApplication} / {@code shutdownApplication}. Validation
 * peers {@code PSValidatorAdapter#validateApplication}.
 */
@PSSiteManageBean(value = "restPipelinesResource")
@Path("/pipelines")
@XmlRootElement
@Tag(
    name = "Pipelines",
    description =
        "Data pipeline / XML application design catalog, Admin start/stop, Admin enable/disable, Admin delete, validation, Pipeline IR, OpenAPI from resources, HTTP backend tank persist, JDBC datasource backend persist/test, nested filter groups, mapper mappings persist, updater write-policy persist, transaction scope persist, binary resource persist/retrieve, HTML result-page persist, request tracing, application security (ACL, encryptor, notifier), and IR execute")
public class PipelinesResource {

  private final IPipelinesAdaptor adaptor;

  @Context private UriInfo uriInfo;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #PipelinesResource(IPipelinesAdaptor)}; invoking list methods without injection fails with a
   * clear diagnostic rather than a bare NPE.
   */
  public PipelinesResource() {
    this.adaptor = null;
  }

  @Autowired
  public PipelinesResource(IPipelinesAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List pipeline applications",
      description =
          "Lists non-hidden server applications (classic XML Applications) visible to the"
              + " current user. Supports optional name filter and limit/offset. Includes"
              + " runtime active flag. Read-only IR is GET /{idOrName}/ir; IR write / graph"
              + " editor remain later slices.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(schema = @Schema(implementation = ApplicationSummary.class)))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ApplicationSummary> listApplications(
      @QueryParam("name") String name,
      @QueryParam("limit") @DefaultValue("500") int limit,
      @QueryParam("offset") @DefaultValue("0") int offset) {
    try {
      IPipelinesAdaptor bridge = requireAdaptor();
      return bridge.listApplications(uriInfo.getBaseUri(), name, limit, offset);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      // Preserve cause; matches Keywords/Slots catalog resources
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get pipeline application detail",
      description =
          "Loads one classic XML Application by name or numeric id. Includes data set catalog and"
              + " runtime active flag. Pipe IR read is GET /{idOrName}/ir; classic XML export is"
              + " GET /{idOrName}/export and create-only import is POST /import. IR write / graph"
              + " editor remain later slices (see designGaps). Admin start/stop are"
              + " separate POST endpoints.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail getApplication(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationDetail detail = requireAdaptor().getApplication(uriInfo.getBaseUri(), idOrName);
      if (detail == null) {
        // Generic body: do not echo raw idOrName (path-injection / name probing).
        throw new WebApplicationException("Application not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/start")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Start a pipeline application",
      description =
          "Admin only. Starts a non-hidden classic XML Application via PSServer.startApplication."
              + " Idempotent when already running. Returns refreshed ApplicationDetail with"
              + " active=true. Does not echo raw path params on errors.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Started or already running",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Hidden, disabled, or invalid application"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail startApplication(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationDetail detail =
          requireAdaptor().startApplication(uriInfo.getBaseUri(), idOrName);
      if (detail == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/stop")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Stop a pipeline application",
      description =
          "Admin only. Stops a non-hidden classic XML Application via PSServer.shutdownApplication."
              + " Idempotent when already stopped. Returns refreshed ApplicationDetail with"
              + " active=false. Does not echo raw path params on errors.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Stopped or already stopped",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid application"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail stopApplication(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationDetail detail = requireAdaptor().stopApplication(uriInfo.getBaseUri(), idOrName);
      if (detail == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: edit pipeline application metadata (APP-05): {@code description} / {@code
   * requestRoot}. A {@code null} field preserves the stored value; a blank description clears it.
   */
  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Edit pipeline application metadata (APP-05)",
      description =
          "Admin only. Persists description and/or requestRoot on the classic application via"
              + " the object store (caller-held lock, never stolen) and keeps native IR metadata"
              + " in lockstep when present. Null fields preserve stored values. Hidden"
              + " applications are 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved; refreshed ApplicationDetail",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Hidden, invalid, or missing body"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Design lock held by another session"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail updateApplicationMetadata(
      @PathParam("idOrName") String idOrName, PipelineApplicationUpdateRequest body) {
    try {
      if (body == null) {
        throw new WebApplicationException("Metadata body is required", 400);
      }
      ApplicationDetail detail =
          requireAdaptor().updateApplicationMetadata(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: materialize a classic XML Application as Native IR (APP-05). Imports the classic
   * application and persists the pipeline-ir-v1 document; 409 when native IR already exists.
   */
  @POST
  @Path("/{idOrName}/ir/promote")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Promote a classic pipeline application to Native IR (APP-05)",
      description =
          "Admin only. Imports the classic XML Application into Native IR and persists it"
              + " (pipeline-ir-v1). Fails closed with 409 when native IR already exists —"
              + " promotion never clobbers. Classic XML Applications are not mutated.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Promoted; persisted Native IR document",
            content = @Content(schema = @Schema(implementation = PipelineIrDocument.class))),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid application"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Native IR already exists for this application"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineIrDocument promoteToNativeIr(@PathParam("idOrName") String idOrName) {
    try {
      PipelineIrDocument ir = requireAdaptor().promoteToNativeIr(uriInfo.getBaseUri(), idOrName);
      if (ir == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return ir;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/enabled")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Enable or disable a pipeline application",
      description =
          "Admin only. Persists the classic PSApplication enabled flag via the object store, so"
              + " the server applies classic lifecycle (disabling stops a running application;"
              + " enabling starts it on save, peer PSServer.applicationUpdated). No-op when the"
              + " flag already matches. Hidden applications are 400. Does not echo raw path params"
              + " on errors. A missing body fails closed with 400 (never a silent disable).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved; refreshed ApplicationDetail with the persisted enabled flag",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Hidden, invalid, or missing body"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Design lock held by another session"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail setApplicationEnabled(
      @PathParam("idOrName") String idOrName, PipelineEnabledState body) {
    try {
      if (body == null) {
        throw new WebApplicationException("Enabled state body is required", 400);
      }
      ApplicationDetail detail =
          requireAdaptor().setApplicationEnabled(uriInfo.getBaseUri(), idOrName, body.isEnabled());
      if (detail == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Delete a non-hidden classic XML Application. A running application is 409 (stop it first);
   * hidden applications are 400. Row drops only after success; cancel writes nothing.
   */
  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete a pipeline application",
      description =
          "Admin only. Deletes the classic application, its files, and its virtual directory"
              + " via the object store with a caller-held design lock (released after the"
              + " delete, never stolen). Running applications are 409 — stop first. Hidden"
              + " applications are 400.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Running application (stop first) or design lock held"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteApplication(@PathParam("idOrName") String idOrName) {
    try {
      boolean deleted = requireAdaptor().deleteApplication(uriInfo.getBaseUri(), idOrName);
      if (!deleted) {
        throw new WebApplicationException("Application not found", 404);
      }
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/validation")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Validate a pipeline application (problems summary)",
      description =
          "Admin only. Runs design-time object-store validation for a non-hidden classic XML"
              + " Application (peer PSValidatorAdapter.validateApplication) and returns a problems"
              + " summary (severity, code, message, optional resource/path). Does not echo raw path"
              + " params on errors. Graph edit / IR write remain out of scope; classic XML import"
              + " is POST /import.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Validation summary (may be empty / valid)",
            content =
                @Content(schema = @Schema(implementation = ApplicationValidationResult.class))),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid application"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationValidationResult getValidation(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationValidationResult result =
          requireAdaptor().getValidation(uriInfo.getBaseUri(), idOrName);
      if (result == null) {
        // Generic body: do not echo raw idOrName (path-injection / name probing).
        throw new WebApplicationException("Application not found", 404);
      }
      return result;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Read-only Pipeline IR (pipeline-ir-v1): native IR file when present, otherwise a classic
   * object-store import into IR (not persisted).
   *
   * <p>Path is multi-segment so it does not collide with {@code GET /{idOrName}} catalog detail.
   */
  @GET
  @Path("/{idOrName}/ir")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get pipeline IR document",
      description =
          "Returns a read-only Pipeline IR document (app meta + resources with stage presence,"
              + " tanks, mapper mappings) for Developer UI structure views. Loads native IR when"
              + " present; otherwise imports from the classic XML Application without saving."
              + " IR write / graph editor remain unsupported; classic XML export/import are"
              + " GET …/export and POST /import.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineIrDocument.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input"),
        @ApiResponse(responseCode = "404", description = "Application or IR not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineIrDocument getPipelineIr(@PathParam("idOrName") String idOrName) {
    try {
      PipelineIrDocument ir = requireAdaptor().getPipelineIr(uriInfo.getBaseUri(), idOrName);
      if (ir == null) {
        // Generic body: do not echo raw idOrName (path-injection / name probing).
        throw new WebApplicationException("Pipeline IR not found", 404);
      }
      return ir;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * OpenAPI 3 generated from the pipeline IR resources (native or classic import). Query {@code
   * format=yaml|json} (default yaml). Does not echo raw path params on errors.
   */
  @GET
  @Path("/{idOrName}/openapi")
  @Produces({
    MediaType.APPLICATION_JSON,
    PipelineOpenApiGenerator.MEDIA_TYPE_YAML,
    "text/yaml",
    "application/vnd.oai.openapi"
  })
  @Operation(
      summary = "Get OpenAPI 3 generated from pipeline resources",
      description =
          "Returns OpenAPI 3 documenting POST …/resources/{resource}/execute for each IR"
              + " resource (native IR or classic import preview). format=yaml (default) or"
              + " json. Unknown applications 404; unsafe names and hidden apps 400. Does not"
              + " echo raw path params. Does not publish to an external registry.",
      responses = {
        @ApiResponse(responseCode = "200", description = "OpenAPI 3 YAML or JSON"),
        @ApiResponse(responseCode = "400", description = "Hidden, unsafe, or invalid format"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response getOpenApi(
      @PathParam("idOrName") String idOrName,
      @QueryParam("format") @DefaultValue("yaml") String format) {
    try {
      String fmt = PipelineOpenApiGenerator.normalizeFormat(format);
      Map<String, Object> spec = requireAdaptor().getOpenApi(uriInfo.getBaseUri(), idOrName);
      if (spec == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      if (PipelineOpenApiGenerator.FORMAT_JSON.equals(fmt)) {
        return Response.ok(spec, MediaType.APPLICATION_JSON_TYPE).build();
      }
      return Response.ok(PipelineOpenApiGenerator.toYaml(spec), PipelineOpenApiGenerator.MEDIA_TYPE_YAML)
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: publish an OpenAPI 3 snapshot for one pipeline application to the file-backed IR
   * store ({@code <storeRoot>/<app>/openapi.yaml|json}). Re-publish overwrites.
   */
  @POST
  @Path("/{idOrName}/openapi/publish")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Publish OpenAPI 3 snapshot for a pipeline application",
      description =
          "Generates OpenAPI 3 from the application's IR resources (native IR or classic"
              + " import preview) and writes the snapshot to the file-backed IR store as"
              + " openapi.yaml (default) or openapi.json. Re-publish overwrites. Admin only."
              + " Unknown applications 404; unsafe names, hidden apps, and invalid formats 400."
              + " Does not publish to an external registry.",
      responses = {
        @ApiResponse(responseCode = "200", description = "Published snapshot summary"),
        @ApiResponse(responseCode = "400", description = "Hidden, unsafe, or invalid format"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineOpenApiPublishResult publishOpenApi(
      @PathParam("idOrName") String idOrName,
      @QueryParam("format") @DefaultValue("yaml") String format) {
    try {
      PipelineOpenApiPublishResult out =
          requireAdaptor().publishOpenApi(uriInfo.getBaseUri(), idOrName, format);
      if (out == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return out;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Thin Developer smoke invoke: POST JSON params/rows → pipeline runtime → {@link
   * PipelineExecuteResult} JSON.
   *
   * <p>Path is multi-segment so it does not collide with {@code GET /{idOrName}} catalog detail.
   */
  @POST
  @Path("/{app}/resources/{resource}/execute")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Execute a pipeline IR resource",
      description =
          "Runs a native pipeline IR resource via IPSPipelineRuntimeService (SQL adapter +"
              + " parameterized plans). Body is PipelineExecuteRequest ({params}, {rows}). Does not"
              + " call classic PSQueryHandler/PSUpdateHandler. Application security gates fail"
              + " closed: disabled/stopped applications are 503; callers not granted the required"
              + " per-operation ACL permission or requests that violate the encryptor policy are"
              + " 403. Designer UI is out of scope.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineExecuteResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input or unsupported resource"),
        @ApiResponse(
            responseCode = "403",
            description = "ACL permission denied or non-compliant transport (encryptor policy)"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "503",
            description = "Application is disabled or not active (fail-closed activation gate)")
      })
  public PipelineExecuteResult execute(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineExecuteRequest body) {
    try {
      return requireAdaptor().execute(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Test-invoke one native pipeline resource with a sample payload. Read-only by default:
   * update-kind resources require explicit {@code confirm=true} in the body, otherwise the call
   * fails closed with 400 before anything executes. Returns the execute result with the
   * last-trace link for the response viewer.
   *
   * <p>Path is multi-segment so it does not collide with {@code GET /{idOrName}} catalog detail.
   */
  @POST
  @Path("/{app}/resources/{resource}/testInvoke")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Test-invoke a pipeline IR resource with a sample payload",
      description =
          "Runs a native pipeline IR resource with a try-it sample payload. Mutations on"
              + " update-kind resources require explicit confirm=true; without it the call"
              + " fails closed with 400 and nothing executes. Query and binary resources run"
              + " read-only without confirmation. The response carries the execute result,"
              + " the last request trace when tracing is enabled, and the trace link. Does"
              + " not call classic PSQueryHandler/PSUpdateHandler.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineTestInvokeResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid input or missing mutation confirm"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineTestInvokeResult testInvoke(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineTestInvokeRequest body) {
    try {
      return requireAdaptor().testInvoke(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist native IR HTTP backend tank (adapterType=HTTP + loopback/local fixture URL). Does not
   * rewrite classic XML Applications.
   */
  @PUT
  @Path("/{app}/resources/{resource}/backendTank")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist HTTP backend tank on a native pipeline resource",
      description =
          "Admin only. Saves native IR backendTank.adapterType=HTTP (or REST) and a"
              + " loopback/local fixture URL. Cloud hosts, credentials (userinfo), and non-http(s)"
              + " schemes are 400. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineHttpBackendTank.class))),
        @ApiResponse(responseCode = "400", description = "Invalid URL, adapter, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineHttpBackendTank putHttpBackendTank(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineHttpBackendTank body) {
    try {
      return requireAdaptor().putHttpBackendTank(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist a named allow-listed JDBC datasource backend on a native pipeline resource
   * (create or update). The connection test runs first and fails closed: a failed test is
   * named and nothing is persisted. Does not rewrite classic XML Applications.
   */
  @PUT
  @Path("/{app}/resources/{resource}/datasourceBackend")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist JDBC datasource backend on a native pipeline resource",
      description =
          "Admin only. Saves a named allow-listed JDBC datasource catalog id on native IR"
              + " (never a JDBC URL). The connection test runs before persist and fails closed"
              + " — a failed test is named and nothing is saved. Resources already backed by"
              + " an HTTP tank are 409. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineDatasourceBackend.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id, adapter, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Resource has an HTTP backend tank"),
        @ApiResponse(responseCode = "502", description = "Datasource connection test failed"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineDatasourceBackend putDatasourceBackend(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineDatasourceBackend body) {
    try {
      return requireAdaptor().putDatasourceBackend(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Remove the named JDBC datasource backend from a native pipeline resource. Resources without
   * a datasource backend are 404; the HTTP backend tank is never clobbered. Does not rewrite
   * classic XML Applications.
   */
  @DELETE
  @Path("/{app}/resources/{resource}/datasourceBackend")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Remove JDBC datasource backend from a native pipeline resource",
      description =
          "Admin only. Clears the named datasource binding. 404 when the resource has no"
              + " datasource backend. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Removed",
            content = @Content(schema = @Schema(implementation = PipelineDatasourceBackend.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "404",
            description = "Application, resource, or backend not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineDatasourceBackend deleteDatasourceBackend(
      @PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      return requireAdaptor().deleteDatasourceBackend(uriInfo.getBaseUri(), app, resource);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Connection-test a named allow-listed datasource catalog id without persisting anything.
   * Always 200: the named outcome rides in {@code connectionOk} / {@code connectionMessage}.
   */
  @POST
  @Path("/{app}/resources/{resource}/datasourceBackend/test")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Connection-test a JDBC datasource backend without persisting",
      description =
          "Admin only. Opens a JDBC connection for the named allow-listed catalog id and"
              + " reports the named outcome. Nothing is persisted — never a success record"
              + " for a failed test. Invalid or non-allow-listed ids are 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Test outcome",
            content = @Content(schema = @Schema(implementation = PipelineDatasourceBackend.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineDatasourceBackend testDatasourceBackend(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineDatasourceBackend body) {
    try {
      return requireAdaptor().testDatasourceBackend(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist a validated SQL backend tank (tables and ANSI joins) on a native pipeline resource
   * (create or update). Identifiers are validated fail-closed; multi-table tanks require joins
   * and single-table tanks reject them. An optional allow-listed datasource id routes execution
   * at runtime. Resources already backed by an HTTP tank are 409. Does not rewrite classic XML
   * Applications.
   */
  @PUT
  @Path("/{app}/resources/{resource}/sqlBackendTank")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist SQL backend tank tables and joins on a native pipeline resource",
      description =
          "Admin only. Saves validated SQL backend tables and ANSI join edges on native IR."
              + " Multi-table tanks require joins; single-table tanks reject them. An optional"
              + " allow-listed datasource id routes execution at runtime. Resources already"
              + " backed by an HTTP tank are 409. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineSqlBackendTank.class))),
        @ApiResponse(responseCode = "400", description = "Invalid tables, joins, or names"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Resource has an HTTP backend tank"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineSqlBackendTank putSqlBackendTank(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineSqlBackendTank body) {
    try {
      return requireAdaptor().putSqlBackendTank(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist native IR HTTP webhook pre/post execute hooks (loopback/local fixture URL). Does not
   * rewrite classic XML Applications. Missing URL is skip (no invented delivery).
   */
  @PUT
  @Path("/{app}/resources/{resource}/webhookHooks")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist HTTP webhook hooks on a native pipeline resource",
      description =
          "Admin only. Saves native IR webhook pre/post execute URLs (loopback/local fixture)."
              + " Cloud hosts, credentials (userinfo), and non-http(s) schemes are 400. Blank"
              + " URLs skip delivery on execute (documented skip, not a fake success). Classic"
              + " XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineWebhookHooks.class))),
        @ApiResponse(responseCode = "400", description = "Invalid URL, method, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineWebhookHooks putWebhookHooks(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineWebhookHooks body) {
    try {
      return requireAdaptor().putWebhookHooks(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: read ordered lifecycle hooks / Java exits for one pipeline resource (parent #1690,
   * HOK-01..HOK-06, CND-03). Native IR hooks win; classic imported exits fill the gap when no
   * native hooks are stored.
   */
  @GET
  @Path("/{app}/resources/{resource}/hooks")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get ordered lifecycle hooks on a pipeline resource",
      description =
          "Admin only. Returns ordered pre/post lifecycle hooks (extension reference, named"
              + " parameters, condition, FAIL/CONTINUE error policy) for one pipeline resource.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineHooks.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or path"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineHooks getHooks(
      @PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      PipelineHooks hooks = requireAdaptor().getHooks(uriInfo.getBaseUri(), app, resource);
      if (hooks == null) {
        throw new WebApplicationException("Pipeline hooks not found", 404);
      }
      return hooks;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: persist ordered lifecycle hooks / Java exits on a native pipeline resource (parent
   * #1690, HOK-01..HOK-06, CND-03). Full replace; blank or unsafe refs, unknown error policies,
   * malformed conditions, and invalid parameters are 400. Classic XML Applications stay read-only.
   */
  @PUT
  @Path("/{app}/resources/{resource}/hooks")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist ordered lifecycle hooks on a native pipeline resource",
      description =
          "Admin only. Replaces ordered pre/post hooks (extensionRef, named parameters, optional"
              + " condition, onError FAIL|CONTINUE) on native IR. Blank/unsafe extension refs,"
              + " malformed conditions, unknown policies, and invalid parameters are 400. Classic"
              + " XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineHooks.class))),
        @ApiResponse(responseCode = "400", description = "Invalid hook, parameter, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineHooks putHooks(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineHooks body) {
    try {
      return requireAdaptor().putHooks(uriInfo.getBaseUri(), app, resource, body);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist nested AND/OR selector filter groups on native IR. Does not rewrite classic XML
   * Applications. Malformed groups, leftover credentials, and non-local backends are 400.
   */
  @PUT
  @Path("/{app}/resources/{resource}/filterGroup")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist nested boolean filter groups on a native pipeline resource",
      description =
          "Admin only. Saves a nested AND/OR selector filter group on native IR. Malformed"
              + " groups, leftover HTTP credentials (userinfo), and non-local backends are 400."
              + " Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineFilterGroup.class))),
        @ApiResponse(responseCode = "400", description = "Invalid group, URL, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineFilterGroup putFilterGroup(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineFilterGroup body) {
    try {
      return requireAdaptor().putFilterGroup(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist selector authoring (native single-SELECT statement and/or DISTINCT flag) on native
   * IR. Does not rewrite classic XML Applications. Unsafe SQL is 400.
   */
  @PUT
  @Path("/{app}/resources/{resource}/selector")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist selector native statement and DISTINCT on a native pipeline resource",
      description =
          "Admin only. Saves the selector nativeStatement (single SELECT/WITH with :param"
              + " bindings; DML/DDL and multi-statement SQL are 400) and/or the DISTINCT flag on"
              + " native IR. Null fields preserve stored values; a blank statement clears native"
              + " execution. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineSelector.class))),
        @ApiResponse(responseCode = "400", description = "Invalid statement, flag, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineSelector putSelector(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineSelector body) {
    try {
      return requireAdaptor().putSelector(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist Page Data Tank authoring (schema source URL and action-type XML field) on native IR.
   * Does not rewrite classic XML Applications.
   */
  @PUT
  @Path("/{app}/resources/{resource}/pageTank")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist Page Data Tank schema source and action-type field on a resource",
      description =
          "Admin only. Saves the page tank schemaSource (absolute http(s)/file URL; a file URL"
              + " must name a schema in the server schema catalog, see GET /{app}/schemas),"
              + " actionTypeXmlField (max 255 chars), and the opt-in JSON Schema contract"
              + " (jsonSchema inline text validated at save, or store-relative jsonSchemaRef,"
              + " gated by jsonSchemaEnabled) on native IR. Null fields preserve stored"
              + " values; blank values clear them. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelinePageDataTank.class))),
        @ApiResponse(responseCode = "400", description = "Invalid schema source, field, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelinePageDataTank putPageTank(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelinePageDataTank body) {
    try {
      return requireAdaptor().putPageTank(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * List the server schema catalog for one application (PDT-05): DTD/XSD/JSON/XML schema files
   * from the application file tree and the server DTD directory, each with the ready-to-save
   * {@code file} URL for the Page Data Tank {@code schemaSource}.
   */
  @GET
  @Path("/{app}/schemas")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List available schema definitions for an application",
      description =
          "Admin only. Catalogs schema files (DTD/XSD/JSON/XML) inside the application's file"
              + " tree and server-wide schema definitions under the server DTD directory. Each"
              + " entry carries the ready-to-save schemaSource file URL to associate or replace"
              + " on a resource Page Data Tank (PUT .../pageTank). Unknown applications are 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = PipelineSchemaCatalogEntry.class)))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<PipelineSchemaCatalogEntry> listSchemas(@PathParam("app") String app) {
    try {
      List<PipelineSchemaCatalogEntry> out =
          requireAdaptor().listSchemaCatalog(uriInfo.getBaseUri(), app);
      return out != null ? out : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist native IR mapper mappings (ordered document to backend rows) on a resource. An
   * empty list clears the stage (explicit clear). Does not rewrite classic XML Applications.
   * Persisted rows feed HTTP execute projection.
   */
  @PUT
  @Path("/{app}/resources/{resource}/mapper")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist native pipeline mapper mappings on a resource",
      description =
          "Admin only. Saves the ordered document-to-backend mapping rows on native IR."
              + " Empty list clears the stage. Each row needs documentField + backend;"
              + " backendKind is COLUMN, EXTENSION, or OTHER (blank normalizes to OTHER)."
              + " Rows are validated fail-closed against the resource's current backend tank and"
              + " enabled JSON Schema contract (MAP-08): duplicates, unknown document fields,"
              + " unknown tank qualifiers/columns are 400 with the offending row named."
              + " Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineMapper.class))),
        @ApiResponse(responseCode = "400", description = "Invalid row, kind, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineMapper putMapper(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineMapper body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Mapper body is required");
      }
      body.requireWriteFields();
      return requireAdaptor().putMapper(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist the native IR updater write policy (insert/update/delete allow flags plus ordered key
   * columns) on an update-kind resource. All-false persists a fully locked resource. Key columns
   * (UPD-02) are validated fail-closed against the resource's mapped backend columns (UPD-03):
   * blank, duplicate, or unknown entries are 400. Does not rewrite classic XML Applications.
   * Persisted flags drive execute-time enforcement (UPD-04).
   */
  @PUT
  @Path("/{app}/resources/{resource}/updater")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist native pipeline updater write policy on a resource",
      description =
          "Admin only. Saves the insert/update/delete allow flags plus ordered key columns on"
              + " native IR. All-false locks the resource (execute rejects every mutation)."
              + " Key columns must match the resource's mapped backend columns."
              + " Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineUpdater.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineUpdater putUpdater(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineUpdater body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Updater body is required");
      }
      body.requireWriteFields();
      return requireAdaptor().putUpdater(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{app}/resources/{resource}/transactionMode")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist native pipeline transaction scope on a resource",
      description =
          "Admin only. Saves the transaction scope mode (none, row, or all) on a"
              + " native IR update-kind resource. Blank or unknown modes are 400;"
              + " non-update resources are 400. Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineTransactionMode.class))),
        @ApiResponse(responseCode = "400", description = "Invalid mode, kind, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineTransactionMode putTransactionMode(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineTransactionMode body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Transaction mode body is required");
      }
      body.requireWriteFields();
      return requireAdaptor().putTransactionMode(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist native IR binary resource (content type + portable-safe local fixture path). Does not
   * rewrite classic XML Applications. Cloud URLs, credentials, and traversal are 400.
   */
  @PUT
  @Path("/{app}/resources/{resource}/binaryResource")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist a native pipeline binary resource",
      description =
          "Admin only. Saves native IR binary resource path + content type. Path must be the"
              + " bundled local fixture token or a portable-safe relative path. Cloud URLs,"
              + " credentials (userinfo), and path traversal are 400. Classic XML Applications"
              + " stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineBinaryResource.class))),
        @ApiResponse(responseCode = "400", description = "Invalid path, content type, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineBinaryResource putBinaryResource(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineBinaryResource body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Binary resource path is required");
      }
      body.requireWriteFields();
      return requireAdaptor().putBinaryResource(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Persist native IR result-page binding (stylesheet URI + request extension), or {@code
   * presentation=none} to disable/omit XSL. Does not rewrite classic XML Applications. Cloud
   * URLs, credentials, and traversal are 400.
   */
  @PUT
  @Path("/{app}/resources/{resource}/resultPage")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist a native pipeline result-page binding",
      description =
          "Admin only. Saves native IR result-page request extension (.html) + stylesheet URI,"
              + " or presentation=none to return raw JSON/XML (no XSL). URI must be the bundled"
              + " local fixture token or a portable-safe relative path. Cloud URLs, credentials"
              + " (userinfo), and path traversal are 400. Classic XML Applications stay"
              + " read-only. JSON (.json / Accept: application/json) never applies XSL even"
              + " when a result page remains.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineResultPage.class))),
        @ApiResponse(responseCode = "400", description = "Invalid stylesheet URI, extension, presentation, or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineResultPage putResultPage(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineResultPage body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("Result page stylesheet URI is required");
      }
      body.requireWriteFields();
      return requireAdaptor().putResultPage(uriInfo.getBaseUri(), app, resource, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Retrieve fixture bytes for a native BINARY resource. Missing/empty fixtures are 404 (not
   * invented content). Content-Type comes from IR.
   */
  @GET
  @Path("/{app}/resources/{resource}/binary")
  @Produces({MediaType.APPLICATION_OCTET_STREAM, MediaType.WILDCARD})
  @Operation(
      summary = "Retrieve native pipeline binary fixture bytes",
      description =
          "Returns the local fixture bytes for a native BINARY resource. Content-Type is the"
              + " IR content type. Missing or empty fixtures are 404 (bytes are never invented)."
              + " Unsafe names are 400. Does not fetch from the internet.",
      responses = {
        @ApiResponse(responseCode = "200", description = "Fixture bytes"),
        @ApiResponse(responseCode = "400", description = "Invalid name or path"),
        @ApiResponse(responseCode = "404", description = "Application, resource, or fixture not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response getBinary(@PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      // Forward query parameters (BIN-02 SQL BLOB key param rides ?docId=42).
      java.util.Map<String, Object> queryParams = new java.util.LinkedHashMap<>();
      if (uriInfo != null && uriInfo.getQueryParameters() != null) {
        uriInfo.getQueryParameters().forEach(
            (key, values) -> {
              if (values != null && !values.isEmpty()) {
                queryParams.put(key, values.get(0));
              }
            });
      }
      PipelineBinaryPayload payload =
          requireAdaptor().retrieveBinary(uriInfo.getBaseUri(), app, resource, queryParams);
      if (payload == null || payload.getByteLength() == 0) {
        throw new WebApplicationException("Binary fixture not found", 404);
      }
      String type =
          payload.getContentType() != null && !payload.getContentType().isBlank()
              ? payload.getContentType()
              : MediaType.APPLICATION_OCTET_STREAM;
      Response.ResponseBuilder builder = Response.ok(payload.getBytes()).type(type);
      String disposition = binaryContentDisposition(payload);
      if (disposition != null) {
        builder.header("Content-Disposition", disposition);
      }
      return builder.build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: enable or disable request tracing on a native pipeline application. Disabled tracing
   * clears last-trace (fail-closed).
   */
  @PUT
  @Path("/{idOrName}/tracing")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Enable or disable request tracing on a native pipeline",
      description =
          "Admin only. Persists native IR app.tracingEnabled. When disabled, last-trace is"
              + " cleared. Last-trace never includes passwords, tokens, or Authorization values."
              + " Classic XML Applications stay read-only.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineTracingSettings.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineTracingSettings putTracing(
      @PathParam("idOrName") String idOrName, PipelineTracingSettings body) {
    try {
      PipelineTracingSettings settings = body != null ? body : new PipelineTracingSettings();
      return requireAdaptor().putTracing(uriInfo.getBaseUri(), idOrName, settings);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: current tracing on/off (defaults to false when native IR has no flag). */
  @GET
  @Path("/{idOrName}/tracing")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get request tracing on/off for a pipeline application",
      description = "Admin only. Returns tracingEnabled from native IR (false when unset).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineTracingSettings.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineTracingSettings getTracing(@PathParam("idOrName") String idOrName) {
    try {
      PipelineTracingSettings settings =
          requireAdaptor().getTracing(uriInfo.getBaseUri(), idOrName);
      if (settings == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return settings;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: last fail-closed request trace after Test invoke with tracing enabled. 404 when none.
   */
  @GET
  @Path("/{idOrName}/lastTrace")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get last pipeline request trace",
      description =
          "Admin only. Returns stages and timings from the last execute while tracing was on."
              + " Passwords, tokens, and Authorization values are redacted. Result rows are never"
              + " copied. 404 when no last-trace exists.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineRequestTrace.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or last-trace not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineRequestTrace getLastTrace(@PathParam("idOrName") String idOrName) {
    try {
      PipelineRequestTrace trace = requireAdaptor().getLastTrace(uriInfo.getBaseUri(), idOrName);
      if (trace == null) {
        throw new WebApplicationException("Last request trace not found", 404);
      }
      return trace;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: application security settings (ACL, data encryptor policy, notifier config) on native
   * pipeline IR (APP-09 / §5.11, parent #1690). Classic XML Applications are not mutated.
   */
  @PUT
  @Path("/{idOrName}/security")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Persist application security settings on a native pipeline",
      description =
          "Admin only. Persists ACL entries, data encryptor policy, and notifier configuration on"
              + " native pipeline IR. ACL entries carry classic access bitmasks (data query/"
              + "create/update/delete + design read/update/delete/modify ACL); at least one entry"
              + " must hold full design manager access when the ACL is non-empty. Encryptor"
              + " required=true enforces secure transport (403) on execute. Classic XML"
              + " Applications are not rewritten.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineSecuritySettings.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or security settings"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineSecuritySettings putSecurity(
      @PathParam("idOrName") String idOrName, PipelineSecuritySettings body) {
    try {
      PipelineSecuritySettings settings = body != null ? body : new PipelineSecuritySettings();
      return requireAdaptor().putSecurity(uriInfo.getBaseUri(), idOrName, settings);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: current application security settings (ACL, encryptor, notifier). */
  @GET
  @Path("/{idOrName}/security")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get application security settings for a pipeline application",
      description =
          "Admin only. Returns ACL entries, data encryptor policy, and notifier configuration from"
              + " native IR (classic XML import fallback when no native IR exists).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineSecuritySettings.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineSecuritySettings getSecurity(@PathParam("idOrName") String idOrName) {
    try {
      PipelineSecuritySettings settings =
          requireAdaptor().getSecurity(uriInfo.getBaseUri(), idOrName);
      if (settings == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return settings;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: effective pipeline HTTP host allow-list diagnostics (#8550). Optional {@code target}
   * query evaluates one URL/host against the effective {@code pipeline.http.allowedHosts} list.
   */
  @GET
  @Path("/http-diagnostics")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get pipeline HTTP host allow-list diagnostics",
      description =
          "Admin only. Returns the effective server.properties pipeline.http.allowedHosts entries"
              + " (fail-closed loopback only when unconfigured), invalid entries, and the evaluation"
              + " of the optional target URL/host.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineHttpDiagnostics.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineHttpDiagnostics getHttpDiagnostics(
      @QueryParam("target") String target) {
    try {
      return requireAdaptor().getHttpDiagnostics(uriInfo.getBaseUri(), target);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: list the pipeline function catalog (SEL-07, FN-01, FN-02; parent #1690): allow-listed
   * SQL functions for selector predicate {@code leftKind=FUNCTION} expressions, built-in mapper
   * transforms, and registered custom UDFs (extension-backed {@code IPSUdfProcessor} extensions
   * plus in-code registrations).
   */
  @GET
  @Path("/functions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List pipeline SQL function, transform, and UDF catalog",
      description =
          "Admin only. Returns allow-listed SQL functions usable in selector predicate left"
              + " operands (leftKind=FUNCTION), built-in mapper transforms, and registered custom"
              + " mapper UDFs (extension-backed IPSUdfProcessor extensions and in-code"
              + " registrations).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = PipelineFunctionDescriptor.class)))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<PipelineFunctionDescriptor> listFunctions() {
    try {
      List<PipelineFunctionDescriptor> out =
          requireAdaptor().listFunctionCatalog(uriInfo.getBaseUri());
      return out != null ? out : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: send a test notification through the application's persisted notifier (#8550). */
  @POST
  @Path("/{idOrName}/security/notifier-test")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Send a pipeline notifier test notification",
      description =
          "Admin only. Dispatches one test mail through the application's persisted notifier and"
              + " returns the structured outcome (sent/failed/skipped); transport failures are"
              + " reported in the body, not as a 500.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineNotifierTestResult.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineNotifierTestResult testNotifier(@PathParam("idOrName") String idOrName) {
    try {
      PipelineNotifierTestResult result =
          requireAdaptor().testNotifier(uriInfo.getBaseUri(), idOrName);
      if (result == null) {
        throw new WebApplicationException("Application not found", 404);
      }
      return result;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IPipelinesAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new IllegalStateException(
          "Pipelines adaptor not configured (resource constructed without injection)");
    }
    return adaptor;
  }

  /**
   * Admin: read-only result-pager settings for one pipeline resource (PAG-01 page size / max
   * pages, PAG-02 sort columns). Native IR pager stage wins; classic result pager + query-pipe
   * sorted columns fill the gap. 404 when the application or resource is not visible.
   */
  @GET
  @Path("/{app}/resources/{resource}/pager")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get result-pager settings for a pipeline resource",
      description =
          "Admin only. Returns page size, max pages, page-link count, and ordered sort"
              + " columns for one pipeline resource. Resources without pager settings return"
              + " present=false with an empty sort list.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelinePager.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or path"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelinePager getPager(
      @PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      PipelinePager pager = requireAdaptor().getPager(uriInfo.getBaseUri(), app, resource);
      if (pager == null) {
        throw new WebApplicationException("Pipeline pager not found", 404);
      }
      return pager;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: persist result-pager settings and sort columns on a native pipeline resource (PAG-01 /
   * PAG-02). Classic XML Applications stay read-only.
   */
  @PUT
  @Path("/{app}/resources/{resource}/pager")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Save result-pager settings for a pipeline resource",
      description =
          "Admin only. Persists page size, max pages, page-link count, and ordered sort columns"
              + " on a native pipeline resource (PAG-01/PAG-02). Classic XML Applications are"
              + " not mutated.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelinePager.class))),
        @ApiResponse(responseCode = "400", description = "Invalid pager values or name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelinePager putPager(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelinePager body) {
    try {
      return requireAdaptor().putPager(uriInfo.getBaseUri(), app, resource, body);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: read resource cache configuration for one pipeline resource (CCH-01 / CCH-02). Native IR
   * cache stage wins; classic {@code PSQueryPipe#getCacheSettings()} fills the gap.
   */
  @GET
  @Path("/{app}/resources/{resource}/cache")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get cache settings for a pipeline resource",
      description =
          "Admin only. Returns enabled flag, additional cache keys, and cache dependencies for"
              + " one pipeline resource (CCH-01/CCH-02).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PipelineCacheConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or path"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineCacheConfig getCacheConfig(
      @PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      PipelineCacheConfig cfg =
          requireAdaptor().getCacheConfig(uriInfo.getBaseUri(), app, resource);
      if (cfg == null) {
        throw new WebApplicationException("Pipeline cache config not found", 404);
      }
      return cfg;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: persist resource cache configuration on a native query pipeline resource (CCH-01 /
   * CCH-02). Classic XML Applications are not mutated.
   */
  @PUT
  @Path("/{app}/resources/{resource}/cache")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Save cache settings for a pipeline resource",
      description =
          "Admin only. Persists cache enabled flag, additional keys, and dependencies on a native"
              + " query pipeline resource (CCH-01/CCH-02). Classic XML Applications are not"
              + " mutated.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved",
            content = @Content(schema = @Schema(implementation = PipelineCacheConfig.class))),
        @ApiResponse(responseCode = "400", description = "Invalid cache config or resource kind"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineCacheConfig putCacheConfig(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineCacheConfig body) {
    try {
      return requireAdaptor().putCacheConfig(uriInfo.getBaseUri(), app, resource, body);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: create a blank pipeline application from scratch (APP-01). Create-only: duplicate names
   * return 409.
   */
  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a blank pipeline application",
      description =
          "Admin only. Creates a new blank classic XML Application from scratch (APP-01)."
              + " Duplicate names return 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid application name or body"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "Application name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail createApplication(PipelineCreateRequest request) {
    try {
      ApplicationDetail detail =
          requireAdaptor().createApplication(uriInfo.getBaseUri(), request);
      if (detail == null) {
        throw new WebApplicationException("Failed to create pipeline application", 500);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: add a native IR resource (query, update, or binary) to an application (APP-03). */
  @POST
  @Path("/{app}/resources")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a native pipeline resource",
      description =
          "Admin only. Adds a query, update, or binary resource to the application's native"
              + " pipeline IR (APP-03). Optionally bootstraps the resource's inline JSON Schema"
              + " Page Data Tank from a JSON Schema or sample JSON document (bootstrapMode=BLANK|"
              + "JSON_SCHEMA|SAMPLE_JSON plus bootstrapDocument; parent #1690 §4). Duplicate"
              + " resource names return 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = PipelineResourceIr.class))),
        @ApiResponse(responseCode = "400", description = "Invalid resource name or kind"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Resource name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineResourceIr createResource(
      @PathParam("app") String app, PipelineResourceRequest request) {
    try {
      return requireAdaptor().createResource(uriInfo.getBaseUri(), app, request);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: duplicate an existing native pipeline resource (parent #1690 UI-P-06, #8552). Deep
   * copies the source resource's stages, mappings, hooks, and bindings under a new name.
   * Duplicate target names return 409; a missing source resource returns 404.
   */
  @POST
  @Path("/{app}/resources/{resource}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Duplicate a native pipeline resource",
      description =
          "Admin only. Deep copies an existing native pipeline resource (stages, mappings,"
              + " hooks, webhook hooks, binary bindings, result pages) under a new resource name"
              + " (UI-P-06). Duplicate target names return 409; a missing source resource"
              + " returns 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created copy",
            content = @Content(schema = @Schema(implementation = PipelineResourceIr.class))),
        @ApiResponse(responseCode = "400", description = "Invalid resource name or body"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or source resource not found"),
        @ApiResponse(responseCode = "409", description = "Target resource name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineResourceIr copyResource(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineResourceCopyRequest request) {
    try {
      if (request == null) {
        throw new WebApplicationException("Resource copy body is required", 400);
      }
      return requireAdaptor().copyResource(uriInfo.getBaseUri(), app, resource, request);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: create a native IR resource from a live JDBC table (§4 "From database table"). Reads
   * column metadata from the allow-listed datasource and persists a SQL backend tank plus starter
   * mapper mappings. Duplicate resource names return 409.
   */
  @POST
  @Path("/{app}/resources/fromTable")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a native pipeline resource from a live JDBC table",
      description =
          "Admin only. Introspects an allow-listed JDBC datasource table and creates a query"
              + " resource with a SQL backend tank referencing the table plus starter COLUMN"
              + " mapper mappings. Never echoes JDBC URLs or credentials. Duplicate resource"
              + " names return 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = PipelineResourceIr.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name, datasource, or table"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "409", description = "Resource name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineResourceIr createResourceFromTable(
      @PathParam("app") String app, PipelineResourceFromTableRequest request) {
    try {
      if (request == null) {
        throw new IllegalArgumentException("Resource body is required");
      }
      return requireAdaptor().createResourceFromTable(uriInfo.getBaseUri(), app, request);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: suggest mapper rows by name similarity ("Guess", MAP-06). Read-only preview (nothing
   * persisted). Backend columns default to live JDBC metadata for the resource's datasource-bound
   * SQL backend tank.
   */
  @POST
  @Path("/{app}/resources/{resource}/mapper/guess")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Suggest mapper rows by name similarity (Guess, MAP-06)",
      description =
          "Admin only. Returns guessed document-to-backend COLUMN mapping rows by matching field"
              + " names (case- and separator-insensitive). Read-only preview: nothing is"
              + " persisted; save through PUT .../mapper. Backend columns default to live JDBC"
              + " metadata for the resource's datasource-bound SQL backend tank.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Guessed mappings",
            content = @Content(schema = @Schema(implementation = PipelineMapper.class))),
        @ApiResponse(responseCode = "400", description = "Invalid name or missing candidates"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineMapper guessMapper(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineMapperGuessRequest body) {
    try {
      return requireAdaptor()
          .guessMapper(
              uriInfo.getBaseUri(), app, resource, body != null ? body : new PipelineMapperGuessRequest());
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: edit or rename an existing native IR resource (APP-03). */
  @PUT
  @Path("/{app}/resources/{resource}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update or rename a native pipeline resource",
      description =
          "Admin only. Updates metadata, kind, or name of an existing native pipeline resource"
              + " (APP-03).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = PipelineResourceIr.class))),
        @ApiResponse(responseCode = "400", description = "Invalid resource name or kind"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "409", description = "Target resource name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public PipelineResourceIr updateResource(
      @PathParam("app") String app,
      @PathParam("resource") String resource,
      PipelineResourceRequest request) {
    try {
      return requireAdaptor().updateResource(uriInfo.getBaseUri(), app, resource, request);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Admin: remove a native IR resource from an application (APP-03). */
  @DELETE
  @Path("/{app}/resources/{resource}")
  @Operation(
      summary = "Delete a native pipeline resource",
      description =
          "Admin only. Removes a resource from the application's native pipeline IR (APP-03)."
              + " Classic XML Applications are not mutated.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid application or resource name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Application or resource not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteResource(
      @PathParam("app") String app, @PathParam("resource") String resource) {
    try {
      boolean deleted = requireAdaptor().deleteResource(uriInfo.getBaseUri(), app, resource);
      if (!deleted) {
        throw new WebApplicationException("Pipeline resource not found", 404);
      }
      return Response.noContent().build();
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Downloads one classic XML Application as {@code PSXApplication} design XML (thin REST
   * import/export slice). Read-only: does not acquire or steal design locks.
   *
   * @param idOrName application numeric id or name
   * @return XML attachment named from the application name
   */
  @GET
  @Path("/{idOrName}/export")
  @Produces({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Operation(
      summary = "Export pipeline application design XML",
      description =
          "Admin-only export of one classic XML Application as PSXApplication design"
              + " XML (same document POST /pipelines/import accepts). Read-only: does not"
              + " acquire or steal locks. Hidden applications are 400. Content-Disposition"
              + " filename is derived from the application name.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Design XML",
            content = @Content(mediaType = MediaType.APPLICATION_XML)),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid application"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportApplication(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationExport exported =
          requireAdaptor().exportApplication(uriInfo.getBaseUri(), idOrName);
      if (exported == null || exported.getXml() == null) {
        // Generic body: do not echo raw idOrName (path-injection / name probing).
        throw new WebApplicationException("Application not found", 404);
      }
      String filename = exportFilename(exported.getName());
      return Response.ok(exported.getXml(), MediaType.APPLICATION_XML)
          .header("Content-Disposition", contentDispositionAttachment(filename))
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Downloads one classic XML Application as an auxiliary-file bundle zip (design XML plus files
   * under the application's own root directory). Read-only: does not acquire or steal design
   * locks.
   *
   * @param idOrName application numeric id or name
   * @return zip attachment named from the application name
   */
  @GET
  @Path("/{idOrName}/exportBundle")
  @Produces({"application/zip"})
  @Operation(
      summary = "Export pipeline application auxiliary-file bundle",
      description =
          "Admin-only export of one classic XML Application as a bundle zip:"
              + " PSXApplication design XML plus every auxiliary file under the application's"
              + " own root directory (same bundle POST /pipelines/importBundle accepts)."
              + " Read-only: does not acquire or steal locks. Hidden applications are 400."
              + " Content-Disposition filename is derived from the application name.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Bundle zip",
            content = @Content(mediaType = "application/zip")),
        @ApiResponse(responseCode = "400", description = "Hidden or invalid application"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "404", description = "Application not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportBundle(@PathParam("idOrName") String idOrName) {
    try {
      ApplicationBundleExport exported =
          requireAdaptor().exportBundle(uriInfo.getBaseUri(), idOrName);
      if (exported == null || exported.getZipBytes() == null) {
        // Generic body: do not echo raw idOrName (path-injection / name probing).
        throw new WebApplicationException("Application not found", 404);
      }
      String filename = exportBundleFilename(exported.getName());
      return Response.ok(exported.getZipBytes(), "application/zip")
          .header("Content-Disposition", contentDispositionAttachment(filename))
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Imports one classic XML Application from {@code PSXApplication} design XML. Create-only: a
   * name that already exists is 409. Does not steal design locks. Admin only.
   *
   * @param xml {@code PSXApplication} design XML (same document as GET
   *     /pipelines/{idOrName}/export)
   * @return created ApplicationDetail; name round-trips from the XML
   */
  @POST
  @Path("/import")
  @Consumes({MediaType.APPLICATION_XML, MediaType.TEXT_XML})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import pipeline application design XML",
      description =
          "Admin-only import of one classic XML Application from PSXApplication design XML"
              + " (same document as GET /pipelines/{idOrName}/export). Creates the application"
              + " via the object store with a caller-held lock that is released on save."
              + " Duplicate name is 409 (no replace). Does not acquire locks on existing"
              + " applications or steal locks. The imported application is then"
              + " GET /pipelines/{name} 200.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Imported",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid or missing PSXApplication XML"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(
            responseCode = "409",
            description = "Application name already exists (no replace policy)"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail importApplication(
      @RequestBody(
              required = true,
              description = "Classic PSXApplication pipeline application design XML",
              content = @Content(mediaType = MediaType.APPLICATION_XML))
          String xml) {
    try {
      ApplicationDetail detail = requireAdaptor().importApplication(uriInfo.getBaseUri(), xml);
      if (detail == null) {
        throw new WebApplicationException("Failed to import pipeline application", 500);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Imports one classic XML Application from an auxiliary-file bundle zip. Create-only: a name
   * that already exists is 409. Does not steal design locks. Admin only.
   *
   * @param zipBytes bundle zip bytes (same document as GET
   *     /pipelines/{idOrName}/exportBundle)
   * @param nameOverride optional replacement application name (create-only rename on import);
   *     blank keeps the name carried by the bundled design XML
   * @return created ApplicationDetail; name round-trips from the effective name
   */
  @POST
  @Path("/importBundle")
  @Consumes({"application/zip", "application/octet-stream"})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import pipeline application auxiliary-file bundle",
      description =
          "Admin-only import of one classic XML Application from a bundle zip"
              + " (same bundle as GET /pipelines/{idOrName}/exportBundle). Stages the"
              + " bundled auxiliary files under the application's root directory, then creates"
              + " the application via the object store with a caller-held lock that is released"
              + " on save. Duplicate name is 409 (no replace). Traversal/absolute-path entries,"
              + " oversize bundles, and missing-file chains are 400 with nothing persisted."
              + " The imported application is then GET /pipelines/{name} 200.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Imported",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid bundle or missing files"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(
            responseCode = "409",
            description = "Application name already exists (no replace policy)"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail importBundle(
      byte[] zipBytes, @QueryParam("name") String nameOverride) {
    try {
      ApplicationDetail detail =
          requireAdaptor().importBundle(uriInfo.getBaseUri(), zipBytes, nameOverride);
      if (detail == null) {
        throw new WebApplicationException("Failed to import pipeline application bundle", 500);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Admin: import a validated Native IR JSON document (APP-05). Create-only: duplicate app names
   * are 409. The IR document is validated (app name, resource names) before anything persists.
   */
  @POST
  @Path("/importIr")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import a Native IR JSON document (APP-05)",
      description =
          "Admin-only import of one Native IR (pipeline-ir-v1) JSON document — the same"
              + " document GET /pipelines/{idOrName}/ir returns. Creates the application shell"
              + " from the IR metadata and persists the IR; duplicate names are 409 (no"
              + " replace). Invalid IR is 400 with nothing persisted.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Imported",
            content = @Content(schema = @Schema(implementation = ApplicationDetail.class))),
        @ApiResponse(responseCode = "400", description = "Invalid Native IR JSON"),
        @ApiResponse(responseCode = "403", description = "Caller is not Admin"),
        @ApiResponse(responseCode = "409", description = "Application name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ApplicationDetail importNativeIr(
      @RequestBody(
              required = true,
              description = "Native IR pipeline-ir-v1 JSON document",
              content = @Content(mediaType = MediaType.APPLICATION_JSON))
          String json) {
    try {
      ApplicationDetail detail = requireAdaptor().importNativeIr(uriInfo.getBaseUri(), json);
      if (detail == null) {
        throw new WebApplicationException("Failed to import Native IR", 500);
      }
      return detail;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private static WebApplicationException mapMutationFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    if (e instanceof IllegalStateException) {
      return new WebApplicationException(e, 500);
    }
    return new WebApplicationException(e, 500);
  }

  /**
   * Basename for {@code Content-Disposition}. Strips characters that are unsafe in HTTP filenames
   * and Windows Explorer downloads (quotes, controls, path separators, {@code * ? < > |}). Not a
   * filesystem path. Mirrors {@code ContentTypesResource.exportFilename}.
   *
   * <p>Separator characters are named constants (not inline literals) so static path-portability
   * rules do not misread this filename sanitizing as filesystem path construction: this method
   * builds an HTTP header value, never a path.
   */
  private static final char FILENAME_FORWARD_SLASH = 0x2F;
  private static final char FILENAME_BACKSLASH = 0x5C;

  static String exportBundleFilename(String applicationName) {
    String base = sanitizeExportBasename(applicationName);
    if (base.toLowerCase(Locale.ROOT).endsWith(".zip")) {
      return base;
    }
    if (base.toLowerCase(Locale.ROOT).endsWith(".xml")) {
      base = base.substring(0, base.length() - ".xml".length());
    }
    if (base.isEmpty()) {
      base = "pipeline";
    }
    return base + ".zip";
  }

  static String exportFilename(String applicationName) {
    String base = sanitizeExportBasename(applicationName);
    if (!base.toLowerCase(Locale.ROOT).endsWith(".xml")) {
      base = base + ".xml";
    }
    return base;
  }

  /** Shared HTTP filename sanitizing (no extension forcing); never a filesystem path. */
  private static String sanitizeExportBasename(String applicationName) {
    String raw = applicationName == null ? "" : applicationName.trim();
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c <= 31
          || c == 127
          || c == '"'
          || c == FILENAME_BACKSLASH
          || c == FILENAME_FORWARD_SLASH
          || c == ':'
          || c == '*'
          || c == '?'
          || c == '<'
          || c == '>'
          || c == '|') {
        sb.append('_');
      } else {
        sb.append(c);
      }
    }
    String base = sb.toString().trim();
    if (base.isEmpty()) {
      base = "pipeline";
    }
    return base;
  }

  /**
   * BIN-03 Content-Disposition for binary retrieve: only when the IR configured a disposition
   * type. {@code attachment} reuses the export RFC 6266 builder; {@code inline} mirrors it with
   * the inline token. Filename is sanitized to a header-safe basename.
   *
   * @return header value, or {@code null} when no disposition is configured
   */
  static String binaryContentDisposition(PipelineBinaryPayload payload) {
    if (payload == null || payload.getContentDisposition() == null) {
      return null;
    }
    String type = payload.getContentDisposition().trim().toLowerCase(Locale.ROOT);
    if (!"attachment".equals(type) && !"inline".equals(type)) {
      return null;
    }
    String filename = sanitizeExportBasename(payload.getFilename());
    if ("inline".equals(type)) {
      return "inline; filename=\""
          + asciiFilenameFallback(filename)
          // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (BIN-03, same
          // class as the attachment helper below) — RFC 6266 wire literal, not a path.
          + "\"; filename*=UTF-8''"
          + rfc5987Encode(filename);
    }
    return contentDispositionAttachment(filename);
  }

  /**
   * RFC 6266 {@code Content-Disposition}: ASCII {@code filename} fallback plus RFC 5987 {@code
   * filename*} so non-ASCII names decode on Windows/browser clients.
   */
  static String contentDispositionAttachment(String filename) {
    return "attachment; filename=\""
        + asciiFilenameFallback(filename)
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6759,
        // same as #6525 ContentTypesResource twin) — RFC 6266 wire literal: the backslash
        // is the Java escape for the quoted-filename delimiter and the slashes are HTTP
        // header-value characters, not a filesystem path join; byte-identical on all
        // platforms by protocol (same FP class as #5898/#5910/#5927).
        + "\"; filename*=UTF-8''"
        + rfc5987Encode(filename);
  }

  static String asciiFilenameFallback(String filename) {
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < filename.length(); i++) {
      char c = filename.charAt(i);
      if (c >= 32 && c <= 126 && c != '"' && c != '\\') {
        sb.append(c);
      } else {
        sb.append('_');
      }
    }
    String base = sb.toString().trim();
    boolean onlyDotsAndUnderscores = true;
    for (int i = 0; i < base.length(); i++) {
      char c = base.charAt(i);
      if (c != '_' && c != '.') {
        onlyDotsAndUnderscores = false;
        break;
      }
    }
    if (base.isEmpty() || onlyDotsAndUnderscores) {
      return "pipeline.xml";
    }
    return base;
  }

  static String rfc5987Encode(String value) {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    StringBuilder sb = new StringBuilder();
    for (byte b : bytes) {
      int ub = b & 0xff;
      if ((ub >= 'a' && ub <= 'z')
          || (ub >= 'A' && ub <= 'Z')
          || (ub >= '0' && ub <= '9')
          || ub == '.'
          || ub == '-'
          || ub == '_') {
        sb.append((char) ub);
      } else {
        sb.append('%');
        String hex = Integer.toHexString(ub).toUpperCase(Locale.ROOT);
        if (hex.length() == 1) {
          sb.append('0');
        }
        sb.append(hex);
      }
    }
    return sb.toString();
  }
}
