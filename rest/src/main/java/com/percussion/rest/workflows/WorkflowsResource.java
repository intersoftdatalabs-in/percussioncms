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

package com.percussion.rest.workflows;

import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.contenttypes.NamedObjectRefList;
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
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Public REST for workflow → content-type associations (SY-06).
 *
 * <p>Peer of {@code ContentTypesResource} {@code .../allowedWorkflows} (CD-08). Distinct from the
 * stepped-workflow catalog under {@code /services/workflowmanagement/workflows}.
 */
@PSSiteManageBean(value = "restWorkflowsResource")
@Path("/workflows")
@XmlRootElement
@Tag(name = "Workflows", description = "Workflow association operations (SY-06)")
public class WorkflowsResource {

  /**
   * Package-private and non-final so unit tests can install a mock {@link Logger} and assert
   * unexpected-failure diagnostics.
   */
  static Logger log = LogManager.getLogger(WorkflowsResource.class);

  private final IWorkflowsAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public WorkflowsResource() {
    this.adaptor = null;
  }

  @Autowired
  public WorkflowsResource(IWorkflowsAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /** Package-private test hook so unit tests need not reflect on {@code uriInfo}. */
  void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  private IWorkflowsAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Workflows adaptor not configured (resource constructed without injection)", 503);
    }
    return adaptor;
  }

  private static NamedObjectRefList asNamedObjectRefList(List<NamedObjectRef> items) {
    return items instanceof NamedObjectRefList list
        ? list
        : new NamedObjectRefList(items != null ? items : List.of());
  }

  /** Publishing eligibility codes accepted on step writes ({@code PSState.contentValidValue}). */
  static final Set<String> STEP_CONTENT_VALID_VALUES = Set.of("y", "n", "i", "u", "x");

  /**
   * Rejects step-write fields that can never be stored: a present {@code contentValidValue} must be
   * one of {@code y}/{@code n}/{@code i}/{@code u}/{@code x} (case-insensitive; blank is invalid) and
   * a present {@code sortOrder} must be non-negative. Omitted fields stay omitted (unchanged on
   * update, documented defaults on create).
   */
  static void validateWorkflowStepWrite(WorkflowStepWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow step body is required", 400);
    }
    String contentValidValue = body.getContentValidValue();
    if (contentValidValue != null
        && !STEP_CONTENT_VALID_VALUES.contains(
            contentValidValue.trim().toLowerCase(Locale.ROOT))) {
      throw new WebApplicationException(
          "Invalid contentValidValue '"
              + contentValidValue
              + "': expected one of y (Public), n (Draft), i (Ignore), u (Unpublish), x (Archive)",
          400);
    }
    if (body.getSortOrder() != null && body.getSortOrder() < 0) {
      throw new WebApplicationException(
          "Invalid sortOrder " + body.getSortOrder() + ": must be a whole number >= 0", 400);
    }
  }

  private static WebApplicationException mapMutationFailure(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return wae;
    }
    if (e instanceof WorkflowContentTypesDesignLockException) {
      String msg = e.getMessage() != null ? e.getMessage() : "Conflict";
      return new WebApplicationException(msg, 409);
    }
    if (e instanceof IllegalArgumentException) {
      return new WebApplicationException(e.getMessage(), 400);
    }
    return new WebApplicationException(e, 500);
  }

  @GET
  @Path("/{idOrName}/allowedContentTypes")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List allowed content types for a workflow",
      description =
          "SY-06 Admin GET: content types associated with the workflow (workflow → CT)."
              + " No design lock required. Empty list means none. Peer of CD-08 CT → workflow"
              + " associations on ContentTypeDetail.allowedWorkflows / PUT"
              + " /contenttypes/{id}/allowedWorkflows.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = NamedObjectRefList.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public NamedObjectRefList getAllowedContentTypes(@PathParam("idOrName") String idOrName) {
    try {
      List<NamedObjectRef> items =
          requireAdaptor().getAllowedContentTypes(uriInfo.getBaseUri(), idOrName);
      if (items == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return asNamedObjectRefList(items);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to list workflow allowed content types ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/allowedContentTypes")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace allowed content types for a workflow",
      description =
          "SY-06 Admin full-replace of content types associated with the workflow. Empty"
              + " allowedContentTypes clears associations for this workflow. Acquires a design"
              + " lock on each affected content type and releases it on save (unlike CD-08 CT →"
              + " workflow PUT, which requires a pre-held CT lock). Jackson root wrap is"
              + " WorkflowContentTypes. After PUT, GET on this path lists the new set.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Replaced",
            content = @Content(schema = @Schema(implementation = NamedObjectRefList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "allowedContentTypes is required, or a content-type id is invalid"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Design lock conflict on an affected content type"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public NamedObjectRefList setAllowedContentTypes(
      @PathParam("idOrName") String idOrName, WorkflowContentTypes body) {
    if (body == null) {
      throw new WebApplicationException("allowedContentTypes is required", 400);
    }
    // CXF Jackson UNWRAP of {"WorkflowContentTypes":{"allowedContentTypes":[]}} often yields
    // null for the list field; treat null as empty (clear associations) per SY-06.
    List<NamedObjectRef> allowed =
        body.getAllowedContentTypes() != null ? body.getAllowedContentTypes() : List.of();
    try {
      List<NamedObjectRef> items =
          requireAdaptor().setAllowedContentTypes(uriInfo.getBaseUri(), idOrName, allowed);
      if (items == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return asNamedObjectRefList(items);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to replace workflow allowed content types ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a workflow",
      description =
          "Slice 21 Admin. Creates and persists a stepped workflow via"
              + " IPSSteppedWorkflowService.createWorkflow (same backend the workflow-admin"
              + " editor uses). Name is required, must be unique (case-insensitive), and must"
              + " match workflow-admin rules (letters, digits, underscore, hyphen, space; max 50"
              + " chars). Optional description is stored on the new workflow. States,"
              + " transitions, and roles come from the product base-workflow template. Returns"
              + " the new WorkflowSummary (GET workflowmanagement metadata then lists it)."
              + " Jackson root wrap is WorkflowCreate. Full graph design stays outside this"
              + " surface.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created and saved",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid name (blank, too long, or invalid characters)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description = "A workflow with that name already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary createWorkflow(WorkflowCreate body) {
    if (body == null) {
      throw new WebApplicationException("Workflow name is required", 400);
    }
    try {
      return requireAdaptor().createWorkflow(uriInfo.getBaseUri(), body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to create workflow ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Copy a workflow",
      description =
          "Slice 36 Admin. Copies an existing workflow, including states and transitions, under"
              + " a new unique name. The source is not modified. Name rules match create"
              + " (letters, digits, underscore, hyphen, space; max 50). A duplicate name is 409"
              + " and does not overwrite. Optional description replaces the copied description;"
              + " omit it to keep the source description. Jackson root wrap is WorkflowCreate.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Copied",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid new name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Source workflow not found"),
        @ApiResponse(responseCode = "409", description = "A workflow with the new name exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary copyWorkflow(
      @PathParam("idOrName") String idOrName, WorkflowCreate body) {
    if (body == null) {
      throw new WebApplicationException("Workflow name is required", 400);
    }
    try {
      return requireAdaptor().copyWorkflow(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to copy workflow ({}): {}", e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/rename")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rename a custom workflow",
      description =
          "Slice 60 Admin. Renames one custom workflow via IPSSteppedWorkflowService.updateWorkflow"
              + " (new name validated against the previous name). Description, steps, transitions,"
              + " and roles are unchanged. Packaged workflows (Default Workflow, Simple Workflow,"
              + " Local Content) and the current system default are 403 and are not renamed."
              + " Duplicate name is 409. Invalid name is 400. This does not change PUT"
              + " /{idOrName}, which still requires WorkflowUpdate.name to match the path."
              + " Jackson root wrap is WorkflowRename.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Renamed",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid new name"),
        @ApiResponse(responseCode = "403", description = "Admin required, or packaged/default"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "409", description = "A workflow with the new name exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary renameWorkflow(
      @PathParam("idOrName") String idOrName, WorkflowRename body) {
    if (body == null) {
      throw new WebApplicationException("Workflow name is required", 400);
    }
    try {
      return requireAdaptor().renameWorkflow(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to rename workflow ({}): {}", e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update a workflow's description",
      description =
          "Slice 21 Admin. Updates the description of an existing stepped workflow. The body's"
              + " `name` must match the path idOrName (a mismatch is 400). Renames use POST"
              + " /{idOrName}/rename and are not accepted on this body. A non-null description"
              + " (including the empty string) replaces the stored value; a missing/null"
              + " description leaves the stored value untouched. Jackson root wrap is"
              + " WorkflowUpdate.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, mismatched name, or invalid idOrName"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary updateWorkflow(
      @PathParam("idOrName") String idOrName, WorkflowUpdate body) {
    if (body == null) {
      throw new WebApplicationException("Workflow update body is required", 400);
    }
    try {
      return requireAdaptor().updateWorkflow(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update workflow ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/default")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set the system default workflow",
      description =
          "Slice 37 Admin. Marks this workflow as the single system default. A later call for"
              + " another workflow replaces the stored name so the previous workflow is no longer"
              + " default. Does not rewrite content items.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Default updated",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid idOrName"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary setDefaultWorkflow(@PathParam("idOrName") String idOrName) {
    try {
      return requireAdaptor().setDefaultWorkflow(uriInfo.getBaseUri(), idOrName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to set default workflow ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Delete a workflow",
      description =
          "Slice 21 Admin. Deletes a stepped workflow via IPSSteppedWorkflowService.deleteWorkflow"
              + " (same backend the workflow-admin editor uses). Path idOrName is name, numeric"
              + " uuid, or rest guid (same resolution as PUT). System workflows and workflows"
              + " that still own content items return 409; a missing workflow returns 404.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(
            responseCode = "400",
            description = "Missing or invalid idOrName (blank, wildcards)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Workflow is a system workflow or still owns content items"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public void deleteWorkflow(@PathParam("idOrName") String idOrName) {
    try {
      requireAdaptor().deleteWorkflow(uriInfo.getBaseUri(), idOrName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to delete workflow ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/graph")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Read a workflow state/transition graph",
      description =
          "Slice 32 Admin. Read-only projection of workflow states and transitions (including"
              + " aging transitions). Packaged workflows (Default Workflow, Simple Workflow,"
              + " Local Content, or the default flag) are marked packaged=true and remain"
              + " readable. Does not create or edit steps or transitions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Graph",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(responseCode = "400", description = "Invalid idOrName"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph getWorkflowGraph(@PathParam("idOrName") String idOrName) {
    try {
      return requireAdaptor().getWorkflowGraph(uriInfo.getBaseUri(), idOrName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to read workflow graph ({}): {}", e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/steps")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a workflow step",
      description =
          "Slice 30 Admin. Inserts a step after `afterStep` (or the first existing step) via"
              + " IPSSteppedWorkflowService.createStep. Packaged default workflows (Default"
              + " Workflow, Simple Workflow, Local Content) are forbidden (403). Invalid names"
              + " are 400. Optional contentValidValue (y/n/i/u/x), description, and sortOrder are"
              + " stored on the new step. Jackson root wrap is WorkflowStepWrite. Transition graph"
              + " design stays outside this surface.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid step or afterStep name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "409", description = "Step name already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary createWorkflowStep(
      @PathParam("idOrName") String idOrName, WorkflowStepWrite body) {
    validateWorkflowStepWrite(body);
    try {
      return requireAdaptor().createWorkflowStep(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to create workflow step ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/steps/{stepName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update a workflow step",
      description =
          "Slice 30 Admin. Renames a step and/or replaces assigned roles via"
              + " IPSSteppedWorkflowService.updateStep. Path stepName is the current name. Body"
              + " `name` is the new name (may match). Optional contentValidValue (y/n/i/u/x),"
              + " description, and sortOrder replace the stored step values; omitted fields are"
              + " unchanged. Packaged default workflows are 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = WorkflowSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid step name or missing body"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or step not found"),
        @ApiResponse(responseCode = "409", description = "Target step name already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowSummary updateWorkflowStep(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepWrite body) {
    validateWorkflowStepWrite(body);
    try {
      return requireAdaptor()
          .updateWorkflowStep(uriInfo.getBaseUri(), idOrName, stepName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update workflow step ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/comment-required")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set whether a transition requires a comment",
      description =
          "Slice 38 Admin. Sets the comment-required flag on one existing transition. Query"
              + " `from` is the source step and `label` is the transition label (or trigger)."
              + " Query `to` is required when more than one transition on the source step shares"
              + " the label. Does not create or delete the transition. Packaged default workflows"
              + " are forbidden (403). Jackson root wrap is WorkflowTransitionComment. Editor and"
              + " Explorer transition dialogs read this flag from item getTransitions.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with commentRequired on the edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, from, or label, or the label is ambiguous, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph updateTransitionCommentRequired(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionComment body) {
    if (body == null) {
      throw new WebApplicationException("Workflow transition comment body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .updateTransitionCommentRequired(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.isCommentRequired());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update transition comment requirement ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/action")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set or clear the workflow action on a transition",
      description =
          "Admin. Sets or clears TRANSITIONACTIONS on one existing regular or aging transition."
              + " Query `from` is the source step and `label` is the transition label (or"
              + " trigger). Query `to` is required when more than one transition on the source"
              + " step shares the label. A non-blank body value must match a registered"
              + " IPSWorkflowAction extension FQN; blank or omitted clears the stored action."
              + " Does not create or delete the transition and does not change its label,"
              + " destination, flags, or role restriction. Packaged default workflows are forbidden"
              + " (403). Jackson root wrap is WorkflowTransitionAction.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with transitionAction on the edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, from, or label, ambiguous label, or unknown workflow action"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph updateTransitionAction(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionAction body) {
    if (body == null) {
      throw new WebApplicationException("Workflow transition action body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .updateTransitionAction(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.getTransitionAction());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update transition action ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/approvals-required")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set how many approvals a transition requires",
      description =
          "Slice 70 Admin. Sets TRANSITIONAPPROVALSREQUIRED on one existing regular transition."
              + " Query `from` is the source step and `label` is the transition label (or trigger)."
              + " Query `to` is required when more than one transition on the source step shares"
              + " the label. The body count must be a non-negative whole number. Does not create or"
              + " delete the transition and does not change the label, destination, comment flag,"
              + " or default flag. A stored negative count is each-role approval and is 409."
              + " Packaged default workflows are forbidden (403). Jackson root wrap is"
              + " WorkflowTransitionApprovals.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with approvalsRequired on the edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, from, or label, negative count, unchanged count, ambiguous label,"
                    + " or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(
            responseCode = "409",
            description = "The transition uses each-role approval and was not changed"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph updateTransitionApprovalsRequired(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionApprovals body) {
    if (body == null || body.getApprovalsRequired() == null) {
      throw new WebApplicationException("Workflow transition approvals body is required", 400);
    }
    if (body.getApprovalsRequired() < 0) {
      throw new WebApplicationException("approvals required must be a non-negative whole number", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .updateTransitionApprovalsRequired(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.getApprovalsRequired());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update transition approvals ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/default")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Mark one transition as the default",
      description =
          "Slice 71 Admin. Sets DEFAULTTRANSITION on one existing regular transition and clears"
              + " it on the other regular transitions from the same step. Query `from` is the"
              + " source step and `label` is the transition label (or trigger). Query `to` is"
              + " required when more than one transition on the source step shares the label."
              + " The body must be true to mark. False does not clear a stored default (409 when"
              + " that transition is already the default, 400 otherwise). Does not create or"
              + " delete the transition and does not change the label, destination, comment flag,"
              + " or approval count. Aging transitions are 400. Packaged default workflows are"
              + " forbidden (403). The previous default stays until this call succeeds. Jackson"
              + " root wrap is WorkflowTransitionDefault.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with defaultTransition on regular edges",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, from, or label, false on a transition that is not the default,"
                    + " already the only default, ambiguous label, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(
            responseCode = "409",
            description = "The body would clear the current default and nothing was changed"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph updateTransitionDefault(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionDefault body) {
    if (body == null || body.getDefaultTransition() == null) {
      throw new WebApplicationException("Workflow transition default body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .updateTransitionDefault(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.getDefaultTransition());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to mark the default transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/allowed-role")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Restrict one transition to a single role",
      description =
          "Slice 72 Admin. Sets one existing regular transition so only one workflow role may"
              + " fire it. The transition must currently allow every role. Query `from` is the"
              + " source step and `label` is the transition label (or trigger). Query `to` is"
              + " required when more than one transition on the source step shares the label."
              + " The body is one existing role name. The allow-all marker *ALL* is 409 and does"
              + " not write. A transition that is already restricted is 409 and keeps its role"
              + " list. Does not add a second role, clear the restriction, edit step roles, or"
              + " change the label, destination, comment flag, approval count, or default flag."
              + " Aging transitions are 400. Packaged default workflows are forbidden (403)."
              + " The graph shows that one role, and not allow-all, only after success. Jackson"
              + " root wrap is WorkflowTransitionAllowedRole.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with allowAllRoles false and one role",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, from, label, or role, ambiguous label, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, transition, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Allow-all marker, or the transition is already restricted; nothing was written"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph restrictTransitionToOneRole(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionAllowedRole body) {
    if (body == null || body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Workflow transition role body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .restrictTransitionToOneRole(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.getRoleName());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to restrict transition to one role ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/transitions/allowed-roles")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Add one role allowed to fire a transition",
      description =
          "Slice 73 Admin. Adds one existing workflow role to one regular transition that is"
              + " already restricted. Query `from` is the source step and `label` is the"
              + " transition label (or trigger). Query `to` is required when more than one"
              + " transition on the source step shares the label. The body is one role name that"
              + " is not already on that transition. The transition stays restricted. Both the"
              + " previous roles and the new role are listed only after success. This is not PUT"
              + " allowed-role, which only replaces allow-all with one role. The allow-all marker"
              + " *ALL* is 409 and does not write. A transition that still allows every role is"
              + " 409 and stays allow-all. A role already on the list is 409 and the list is not"
              + " changed. Does not clear the restriction, edit step roles, or change the label,"
              + " destination, comment flag, approval count, or default flag. Aging transitions"
              + " are 400. Packaged default workflows are forbidden (403). Jackson root wrap is"
              + " WorkflowTransitionAllowedRole.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description =
                "Updated; returns the graph with allowAllRoles false and the previous roles plus"
                    + " the added role",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, from, label, or role, ambiguous label, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, transition, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Allow-all marker, the transition still allows every role, or the role is already"
                    + " allowed; nothing was written"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph addTransitionAllowedRole(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionAllowedRole body) {
    if (body == null || body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Workflow transition role body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .addTransitionAllowedRole(
              uriInfo.getBaseUri(),
              idOrName,
              fromStep,
              label,
              toStep,
              body.getRoleName());
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to add a transition role ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/transitions/allowed-roles")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Allow every role to fire a transition again",
      description =
          "Slice 74 Admin. Clears the role list on one regular transition that is already"
              + " restricted so every role may fire it. Query `from` is the source step and"
              + " `label` is the transition label (or trigger). Query `to` is required when more"
              + " than one transition on the source step shares the label. No request body. This"
              + " is not POST allowed-roles, which appends one role, not PUT allowed-role,"
              + " which only replaces allow-all with one role, and not DELETE"
              + " allowed-roles/{roleName}, which removes one role and stays restricted."
              + " allowAllRoles becomes true and the"
              + " role list is gone only after success. A transition that already allows every"
              + " role is 409 and the previous list is not changed. Does not add a role, edit"
              + " step roles, or change the label, destination, comment flag, approval count, or"
              + " default flag. Aging transitions are 400. Packaged default workflows are"
              + " forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with allowAllRoles true and no role list",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing from or label, ambiguous label, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, or transition not found"),
        @ApiResponse(
            responseCode = "409",
            description = "The transition already allows every role; nothing was written"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph clearTransitionAllowedRoles(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep) {
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .clearTransitionAllowedRoles(uriInfo.getBaseUri(), idOrName, fromStep, label, toStep);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to clear transition roles ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/transitions/allowed-roles/{roleName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Remove one role allowed to fire a transition",
      description =
          "Slice 80 Admin. Removes one workflow role from one regular transition that already"
              + " lists two or more roles. Query `from` is the source step and `label` is the"
              + " transition label (or trigger). Query `to` is required when more than one"
              + " transition on the source step shares the label. The path role must already be"
              + " on that transition. The transition stays restricted. The remaining roles are"
              + " listed, and the removed role is gone, only after success. This is not DELETE"
              + " allowed-roles without a role name, which clears the list so every role may"
              + " fire it, and not POST allowed-roles, which appends one role. The allow-all"
              + " marker *ALL* is 409 and does not write. A transition that still allows every"
              + " role is 409 and stays allow-all. A role that is not on the list is 409 and the"
              + " list is not changed. Removing the last remaining role is 409; use the clear"
              + " call instead. Does not edit step roles or change the label, destination,"
              + " comment flag, approval count, or default flag. Aging transitions are 400."
              + " Packaged default workflows are forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description =
                "Updated; returns the graph with allowAllRoles false and that role removed",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing from, label, or role, ambiguous label, or the match is aging"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, transition, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Allow-all marker, the transition still allows every role, the role is not on"
                    + " the list, or it is the last remaining role; nothing was written"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph removeTransitionAllowedRole(
      @PathParam("idOrName") String idOrName,
      @PathParam("roleName") String roleName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep) {
    if (roleName == null || roleName.isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .removeTransitionAllowedRole(
              uriInfo.getBaseUri(), idOrName, fromStep, label, toStep, roleName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to remove a transition role ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/transitions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create one workflow transition",
      description =
          "Slice 31 Admin. Inserts one transition between two existing steps. Body from, to,"
              + " and label are required. Optional transitionAction must match a registered"
              + " IPSWorkflowAction extension FQN or be blank/none. Does not create steps. A"
              + " duplicate from/label/to edge is 409. Packaged default workflows are forbidden"
              + " (403). Jackson root wrap is WorkflowTransitionWrite.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created; returns the updated graph",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(responseCode = "400", description = "Missing body or invalid from, to, or label"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or step not found"),
        @ApiResponse(responseCode = "409", description = "That transition already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph createWorkflowTransition(
      @PathParam("idOrName") String idOrName, WorkflowTransitionWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow transition body is required", 400);
    }
    if (body.getFrom() == null
        || body.getFrom().isBlank()
        || body.getTo() == null
        || body.getTo().isBlank()
        || body.getLabel() == null
        || body.getLabel().isBlank()) {
      throw new WebApplicationException("from, to, and label are required", 400);
    }
    try {
      return requireAdaptor().createWorkflowTransition(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to create workflow transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/aging-transitions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create one absolute, repeated, or system-field aging transition",
      description =
          "Slice 57, slice 75, and slice 76 Admin. Inserts one aging transition between two"
              + " existing steps on this resource. Body from and to are required. A positive"
              + " intervalMinutes (minutes, IPSAgingTransition setInterval) is required for"
              + " absolute and repeated. Optional type REPEATED inserts one repeated aging"
              + " transition. Type SYSTEM_FIELD plus systemField (CONTENTSTARTDATE,"
              + " CONTENTEXPIRYDATE, or REMINDERDATE) inserts one system-field aging transition"
              + " and does not use the interval. Omitted type, or ABSOLUTE, stays absolute. Does"
              + " not create steps, change an existing interval, delete an edge, or set"
              + " comment-required. Any other type, a blank system field, or an unknown system"
              + " field is 400 and is not saved. A duplicate aging edge of that same type for that"
              + " from, to, and interval (or the same system field) is 409. An absolute or"
              + " repeated edge does not block a system-field create. Packaged default workflows"
              + " are forbidden (403). Jackson root wrap is WorkflowAgingTransitionWrite.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created; returns the updated graph including the aging edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, blank from or to, a non-positive interval for absolute or"
                    + " repeated, a blank or unknown system field, or a type other than ABSOLUTE,"
                    + " REPEATED, or SYSTEM_FIELD"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or step not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "That aging transition of the same type and interval, or the same system field,"
                    + " already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph createAbsoluteAgingTransition(
      @PathParam("idOrName") String idOrName, WorkflowAgingTransitionWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow aging transition body is required", 400);
    }
    if (body.getFrom() == null
        || body.getFrom().isBlank()
        || body.getTo() == null
        || body.getTo().isBlank()) {
      throw new WebApplicationException("from and to are required", 400);
    }
    final WorkflowAgingTransitionWrite.Kind kind;
    try {
      kind = body.kind();
    } catch (IllegalArgumentException ex) {
      String message =
          ex.getMessage() != null
              ? ex.getMessage()
              : "aging type must be ABSOLUTE, REPEATED, or SYSTEM_FIELD";
      throw new WebApplicationException(message, 400);
    }
    if (kind == WorkflowAgingTransitionWrite.Kind.SYSTEM_FIELD) {
      try {
        body.canonicalSystemField();
      } catch (IllegalArgumentException ex) {
        String message = ex.getMessage() != null ? ex.getMessage() : "system field is required";
        throw new WebApplicationException(message, 400);
      }
    } else if (body.getIntervalMinutes() <= 0) {
      throw new WebApplicationException("interval must be a positive number of minutes", 400);
    }
    try {
      return requireAdaptor()
          .createAbsoluteAgingTransition(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to create aging transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/aging-transitions/interval")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Change one absolute or repeated aging interval",
      description =
          "Slice 58 and slice 78 Admin. Changes the minute interval on one existing absolute or"
              + " repeated aging transition. Body from, to, and intervalMinutes identify the edge."
              + " Omit type, or send ABSOLUTE, to change one absolute edge. Send type REPEATED to"
              + " change one repeated edge; an absolute edge that shares from, to, and the current"
              + " interval stays. newIntervalMinutes is the replacement and must be a different"
              + " positive number of minutes. Does not move the destination step, change the aging"
              + " type, delete the transition, edit system-field aging, or edit packaged workflows."
              + " A duplicate interval of that same type for that from and to is 409. Jackson root"
              + " wrap is WorkflowAgingIntervalWrite.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with the new interval on that aging edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, blank from or to, a non-positive interval, an unchanged interval,"
                    + " or a type other than omitted, ABSOLUTE, or REPEATED"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, or aging transition of that type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "That aging interval already exists for the same type"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph changeAbsoluteAgingInterval(
      @PathParam("idOrName") String idOrName, WorkflowAgingIntervalWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow aging interval body is required", 400);
    }
    if (body.getFrom() == null
        || body.getFrom().isBlank()
        || body.getTo() == null
        || body.getTo().isBlank()) {
      throw new WebApplicationException("from and to are required", 400);
    }
    if (body.getIntervalMinutes() <= 0 || body.getNewIntervalMinutes() <= 0) {
      throw new WebApplicationException("interval must be a positive number of minutes", 400);
    }
    if (body.getIntervalMinutes() == body.getNewIntervalMinutes()) {
      throw new WebApplicationException("new interval must differ from the current interval", 400);
    }
    try {
      body.intervalKind();
    } catch (IllegalArgumentException ex) {
      String message =
          ex.getMessage() != null ? ex.getMessage() : "aging type must be ABSOLUTE or REPEATED";
      throw new WebApplicationException(message, 400);
    }
    try {
      return requireAdaptor().changeAbsoluteAgingInterval(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to change aging interval ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/aging-transitions/system-field")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Change the date column on one system-field aging transition",
      description =
          "Slice 79 Admin. Changes the content-status date column on one existing system-field"
              + " aging transition. Body from, to, and systemField identify the edge."
              + " newSystemField is the replacement and must be a different column from"
              + " CONTENTSTARTDATE, CONTENTEXPIRYDATE, or REMINDERDATE. The edge stays"
              + " SYSTEM_FIELD. Absolute and repeated aging transitions are not changed. Does not"
              + " move the destination step, change a minute interval, delete the transition, or"
              + " edit packaged workflows. A duplicate system field for that from and to is 409."
              + " A blank column, the same column, or a column outside that set is 400 and is not"
              + " written. Jackson root wrap is WorkflowAgingSystemFieldWrite.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph with the new column on that aging edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing body, blank from or to, a blank or unknown column, or a column that is"
                    + " the same as the current one"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, or system-field aging transition not found"),
        @ApiResponse(
            responseCode = "409",
            description = "That system field already exists for the same from and to"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph changeSystemFieldAging(
      @PathParam("idOrName") String idOrName, WorkflowAgingSystemFieldWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow aging system field body is required", 400);
    }
    if (body.getFrom() == null
        || body.getFrom().isBlank()
        || body.getTo() == null
        || body.getTo().isBlank()) {
      throw new WebApplicationException("from and to are required", 400);
    }
    final String current;
    final String next;
    try {
      current = body.canonicalSystemField();
      next = body.canonicalNewSystemField();
    } catch (IllegalArgumentException ex) {
      String message = ex.getMessage() != null ? ex.getMessage() : "system field is required";
      throw new WebApplicationException(message, 400);
    }
    if (current.equals(next)) {
      throw new WebApplicationException(
          "new system field must differ from the current system field", 400);
    }
    try {
      return requireAdaptor().changeSystemFieldAging(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to change system-field aging column ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/aging-transitions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Delete one aging transition",
      description =
          "Slice 59 and slice 77 Admin. Deletes one aging transition on this same resource."
              + " Query from and to are required. Omit type, or send ABSOLUTE, with a positive"
              + " intervalMinutes to delete one absolute aging transition. Send type REPEATED and"
              + " intervalMinutes to delete one repeated aging transition; an absolute edge that"
              + " shares from, to, and interval stays. Send type SYSTEM_FIELD and systemField"
              + " (CONTENTSTARTDATE, CONTENTEXPIRYDATE, or REMINDERDATE) to delete one"
              + " system-field aging transition; do not send a minute interval. Absolute and"
              + " repeated edges stay. The edge disappears only after the delete succeeds. Does"
              + " not delete steps or regular transitions. A match of a different aging type is"
              + " not deleted (409). Packaged default workflows are forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Deleted; returns the updated graph without that aging edge",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing from or to, an unknown type, a non-positive absolute or repeated"
                    + " interval, or a blank or unknown system field"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, or aging transition of that type not found"),
        @ApiResponse(
            responseCode = "409",
            description = "The matching aging transition is a different type and was not deleted"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph deleteAbsoluteAgingTransition(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("to") String toStep,
      @QueryParam("intervalMinutes") String intervalMinutes,
      @QueryParam("type") String agingType,
      @QueryParam("systemField") String systemField) {
    if (fromStep == null || fromStep.isBlank() || toStep == null || toStep.isBlank()) {
      throw new WebApplicationException("from and to are required", 400);
    }
    String type = normalizeAgingDeleteType(agingType);
    if ("SYSTEM_FIELD".equals(type)) {
      if (systemField == null || systemField.isBlank()) {
        throw new WebApplicationException("system field is required", 400);
      }
      try {
        return requireAdaptor()
            .deleteTypedAgingTransition(
                uriInfo.getBaseUri(), idOrName, fromStep, toStep, null, type, systemField);
      } catch (WebApplicationException e) {
        throw e;
      } catch (RuntimeException e) {
        throw mapMutationFailure(e);
      } catch (Exception e) {
        log.error(
            "Failed to delete aging transition ({}): {}",
            e.getClass().getName(),
            e.getMessage(),
            e);
        throw new WebApplicationException(e, 500);
      }
    }
    long minutes = parsePositiveMinutes(intervalMinutes);
    try {
      if ("REPEATED".equals(type)) {
        return requireAdaptor()
            .deleteTypedAgingTransition(
                uriInfo.getBaseUri(), idOrName, fromStep, toStep, minutes, type, null);
      }
      return requireAdaptor()
          .deleteAbsoluteAgingTransition(
              uriInfo.getBaseUri(), idOrName, fromStep, toStep, minutes);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to delete aging transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  private static String normalizeAgingDeleteType(String agingType) {
    if (agingType == null || agingType.isBlank()) {
      return "ABSOLUTE";
    }
    String normalized = agingType.trim().toUpperCase(Locale.ROOT);
    if (!"ABSOLUTE".equals(normalized)
        && !"REPEATED".equals(normalized)
        && !"SYSTEM_FIELD".equals(normalized)) {
      throw new WebApplicationException(
          "aging type must be ABSOLUTE, REPEATED, or SYSTEM_FIELD", 400);
    }
    return normalized;
  }

  private static long parsePositiveMinutes(String raw) {
    if (raw == null || raw.isBlank()) {
      throw new WebApplicationException("interval must be a positive number of minutes", 400);
    }
    final long minutes;
    try {
      minutes = Long.parseLong(raw.trim());
    } catch (NumberFormatException ex) {
      throw new WebApplicationException("interval must be a positive number of minutes", 400);
    }
    if (minutes <= 0) {
      throw new WebApplicationException("interval must be a positive number of minutes", 400);
    }
    return minutes;
  }

  @PUT
  @Path("/{idOrName}/transitions")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update one workflow transition",
      description =
          "Slice 31 Admin. Changes the label and destination of one existing transition. Query"
              + " from and label identify the edge; query to is required when the label is not"
              + " unique on the source step. Body label and to are the new values. Optional"
              + " transitionAction must match a registered IPSWorkflowAction extension FQN;"
              + " blank clears it and omitting it leaves the stored action unchanged. Does not"
              + " move the source step or create steps. Packaged default workflows are forbidden"
              + " (403). Jackson root wrap is WorkflowTransitionWrite.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the graph",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, from, or label, or the label is ambiguous, or a name is invalid"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(responseCode = "409", description = "The new from/label/to edge already exists"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph updateWorkflowTransition(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionWrite body) {
    if (body == null) {
      throw new WebApplicationException("Workflow transition body is required", 400);
    }
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    if (body.getTo() == null || body.getTo().isBlank() || body.getLabel() == null || body.getLabel().isBlank()) {
      throw new WebApplicationException("label and to are required", 400);
    }
    try {
      return requireAdaptor()
          .updateWorkflowTransition(
              uriInfo.getBaseUri(), idOrName, fromStep, label, toStep, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update workflow transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/transitions")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Delete one workflow transition",
      description =
          "Slice 33 Admin. Deletes a single transition between existing steps. Query `from` is"
              + " the source step and `label` is the transition label (or trigger). Query `to`"
              + " is the destination step and is required when more than one transition on the"
              + " source step shares the label. Does not delete steps. Packaged default workflows"
              + " (Default Workflow, Simple Workflow, Local Content) are forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Deleted; returns the updated graph",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing from/label, or label is ambiguous without to"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or transition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph deleteWorkflowTransition(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep) {
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .deleteWorkflowTransition(uriInfo.getBaseUri(), idOrName, fromStep, label, toStep);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to delete workflow transition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/steps/{stepName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Delete one workflow step",
      description =
          "Slice 34 Admin. Deletes a single step only when no regular or aging transition still"
              + " uses it (outgoing or incoming). Does not rewire neighboring steps. Packaged"
              + " default workflows (Default Workflow, Simple Workflow, Local Content) are"
              + " forbidden (403). A step that is still referenced returns 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Deleted; returns the updated graph",
            content = @Content(schema = @Schema(implementation = WorkflowGraph.class))),
        @ApiResponse(responseCode = "400", description = "Missing or invalid step name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or step not found"),
        @ApiResponse(
            responseCode = "409",
            description = "A transition still references the step"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowGraph deleteWorkflowStep(
      @PathParam("idOrName") String idOrName, @PathParam("stepName") String stepName) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("stepName is required", 400);
    }
    try {
      return requireAdaptor().deleteWorkflowStep(uriInfo.getBaseUri(), idOrName, stepName);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to delete workflow step ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/role-assignments")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List step role assignment types",
      description =
          "Slice 61 Admin. Lists every role already assigned to a step and its stored assignment"
              + " type, including Reader. Does not mutate. Missing workflow is 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Assignment rows",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList listStepRoleAssignments(
      @PathParam("idOrName") String idOrName) {
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().listStepRoleAssignments(uriInfo.getBaseUri(), idOrName);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      if (list.getAssignments() == null) {
        list.setAssignments(List.of());
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(
          "Failed to list step role assignments ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/steps/{stepName}/role-assignment")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set one step role assignment type",
      description =
          "Slice 61 Admin. Sets Reader or Assignee on one role already assigned to the path step."
              + " Does not rename the step, add or remove roles, or change notify and inbox flags."
              + " Packaged and system-default workflows are 403. An Admin or None role is 409 and"
              + " is not changed. An unchanged type, a blank role, or a type other than Reader or"
              + " Assignee is 400. Missing workflow, step, or role is 404. Jackson root wrap is"
              + " WorkflowStepRoleAssignmentWrite. Returns the assignment list after the write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns assignment rows including the new type",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, blank role, invalid type, or unchanged type"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Current assignment type is not Reader or Assignee"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList setStepRoleAssignment(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepRoleAssignmentWrite body) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (body == null) {
      throw new WebApplicationException("Workflow step role assignment body is required", 400);
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (!isReaderOrAssignee(body.getAssignmentType())) {
      throw new WebApplicationException("assignment type must be READER or ASSIGNEE", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor()
              .setStepRoleAssignment(uriInfo.getBaseUri(), idOrName, stepName, body);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to set step role assignment ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/steps/{stepName}/role-notify")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set notify on one step role",
      description =
          "Slice 65 Admin. Turns notify (ISNOTIFYON) on or off for one role already assigned to"
              + " the path step. Does not change the assignment type, add or remove roles, or edit"
              + " the inbox flag. This is not PUT role-assignment. Packaged and system-default"
              + " workflows are 403. An unchanged flag, a blank role, or a missing notify value is"
              + " 400. Missing workflow, step, or role is 404. Jackson root wrap is"
              + " WorkflowStepRoleNotifyWrite. Returns the assignment list after the write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns assignment rows including the stored notify flag",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, blank role, missing notify, or unchanged notify"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList setStepRoleNotify(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepRoleNotifyWrite body) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (body == null) {
      throw new WebApplicationException("Workflow step role notify body is required", 400);
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (body.getNotify() == null) {
      throw new WebApplicationException("notify is required", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().setStepRoleNotify(uriInfo.getBaseUri(), idOrName, stepName, body);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to set step role notify ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/steps/{stepName}/role-inbox")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set inbox on one step role",
      description =
          "Slice 66 Admin. Turns inbox (SHOWININBOX) on or off for one Reader or Assignee already"
              + " assigned to the path step. Does not change the assignment type, add or remove"
              + " roles, or edit notify. This is not PUT role-notify and not PUT role-assignment."
              + " Packaged and system-default workflows are 403. An Admin or None role is 409 and"
              + " is not changed. An unchanged flag, a blank role, or a missing inbox value is"
              + " 400. Missing workflow, step, or role is 404. Jackson root wrap is"
              + " WorkflowStepRoleInboxWrite. Returns the assignment list after the write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns assignment rows including the stored inbox flag",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, blank role, missing inbox, or unchanged inbox"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Current assignment type is not Reader or Assignee"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList setStepRoleInbox(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepRoleInboxWrite body) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (body == null) {
      throw new WebApplicationException("Workflow step role inbox body is required", 400);
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (body.getInbox() == null) {
      throw new WebApplicationException("inbox is required", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().setStepRoleInbox(uriInfo.getBaseUri(), idOrName, stepName, body);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to set step role inbox ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/steps/{stepName}/role-adhoc")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Set the adhoc type on one step role",
      description =
          "Slice 69 Admin. Sets the adhoc type (disabled, enabled, or anonymous) for one Reader"
              + " or Assignee already assigned to the path step. Does not change the assignment"
              + " type, add or remove roles, or edit notify or inbox. This is not PUT role-inbox"
              + " and not PUT role-notify. Packaged and system-default workflows are 403. An"
              + " Admin or None role is 409 and is not changed. An unchanged type, a blank role,"
              + " or a value other than disabled, enabled, or anonymous is 400. Missing workflow,"
              + " step, or role is 404. Jackson root wrap is WorkflowStepRoleAdhocWrite. Returns"
              + " the assignment list after the write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns assignment rows including the stored adhoc type",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, blank role, invalid adhoc type, or unchanged adhoc type"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Current assignment type is not Reader or Assignee"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList setStepRoleAdhoc(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepRoleAdhocWrite body) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (body == null) {
      throw new WebApplicationException("Workflow step role adhoc body is required", 400);
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (!isAdhocType(body.getAdhocType())) {
      throw new WebApplicationException(
          "adhoc type must be disabled, enabled, or anonymous", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().setStepRoleAdhoc(uriInfo.getBaseUri(), idOrName, stepName, body);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to set step role adhoc ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/steps/{stepName}/roles")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Add one role to a workflow step",
      description =
          "Slice 63 Admin. Adds one existing workflow role onto the path step. This is not PUT"
              + " role-assignment, which only sets Reader or Assignee on a role already assigned."
              + " Assignment type is Reader or Assignee. Notify and inbox stay at the entity"
              + " defaults and are not edited. Does not rename the step or change other roles."
              + " Packaged and system-default workflows are 403. A role already on the step is"
              + " 409 and is not added again. A blank role or a type other than Reader or Assignee"
              + " is 400. Missing workflow, step, or role is 404. Jackson root wrap is"
              + " WorkflowStepRoleAdd. Returns the assignment list after the write.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Added; returns assignment rows including the new role",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing body, blank role, or invalid assignment type"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(responseCode = "409", description = "Role is already assigned to this step"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList addStepRole(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      WorkflowStepRoleAdd body) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (body == null) {
      throw new WebApplicationException("Workflow step role body is required", 400);
    }
    if (body.getRoleName() == null || body.getRoleName().isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    if (!isReaderOrAssignee(body.getAssignmentType())) {
      throw new WebApplicationException("assignment type must be READER or ASSIGNEE", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().addStepRole(uriInfo.getBaseUri(), idOrName, stepName, body);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to add step role ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/steps/{stepName}/roles/{roleName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Remove one role from a workflow step",
      description =
          "Slice 64 Admin. Removes one Reader or Assignee role from the path step. This is not"
              + " PUT role-assignment, which only sets Reader or Assignee, and it is not POST"
              + " .../roles, which adds a role. Other steps keep the role. Notify and inbox flags"
              + " on remaining roles are not edited. Packaged and system-default workflows are"
              + " 403. An Admin or None assignment is 409 and is not removed. A blank step or role"
              + " is 400. Missing workflow, step, or role is 404. The role stays assigned until"
              + " this call succeeds. Returns the assignment list after the delete.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Removed; returns assignment rows without that step role",
            content =
                @Content(schema = @Schema(implementation = WorkflowStepRoleAssignmentList.class))),
        @ApiResponse(responseCode = "400", description = "Blank step or role name"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow, step, or role not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Current assignment type is not Reader or Assignee"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowStepRoleAssignmentList removeStepRole(
      @PathParam("idOrName") String idOrName,
      @PathParam("stepName") String stepName,
      @PathParam("roleName") String roleName) {
    if (stepName == null || stepName.isBlank()) {
      throw new WebApplicationException("Step name is required", 400);
    }
    if (roleName == null || roleName.isBlank()) {
      throw new WebApplicationException("Role name is required", 400);
    }
    try {
      WorkflowStepRoleAssignmentList list =
          requireAdaptor().removeStepRole(uriInfo.getBaseUri(), idOrName, stepName, roleName);
      if (list == null) {
        throw new WebApplicationException("Workflow not found: " + idOrName, 404);
      }
      return list;
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to remove step role ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  private static boolean isReaderOrAssignee(String raw) {
    if (raw == null) {
      return false;
    }
    String n = raw.trim();
    return n.equalsIgnoreCase("READER")
        || n.equalsIgnoreCase("Reader")
        || n.equalsIgnoreCase("ASSIGNEE")
        || n.equalsIgnoreCase("Assignee");
  }

  private static boolean isAdhocType(String raw) {
    if (raw == null) {
      return false;
    }
    String n = raw.trim();
    return n.equalsIgnoreCase("disabled")
        || n.equalsIgnoreCase("enabled")
        || n.equalsIgnoreCase("anonymous");
  }

  @GET
  @Path("/{idOrName}/notifications")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List workflow notification definitions",
      description =
          "Slice 81 Admin. Reads the notification definitions (subject, body, description)"
              + " stored on one workflow. This is not the transition assignment list"
              + " (GET .../transitions/notifications), which shows which definitions are"
              + " attached to one transition and their recipient settings. Sorted by"
              + " description then id. Packaged default workflows are readable.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Definitions; may be empty",
            content = @Content(schema = @Schema(implementation = WorkflowNotificationDefList.class))),
        @ApiResponse(responseCode = "403", description = "Admin required"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowNotificationDefList listNotificationDefs(
      @PathParam("idOrName") String idOrName) {
    try {
      WorkflowNotificationDefList list =
          requireAdaptor().listNotificationDefs(uriInfo.getBaseUri(), idOrName);
      return list != null ? list : new WorkflowNotificationDefList();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to list workflow notification definitions ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @POST
  @Path("/{idOrName}/notifications")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a workflow notification definition",
      description =
          "Slice 81 Admin. Creates one reusable notification definition. The body carries"
              + " subject (required), body, and description; the server allocates the"
              + " notification id and returns it. This does not attach the definition to a"
              + " transition; use PUT .../transitions/notifications for that. Subject is"
              + " required, may not be blank, and is capped at 998 characters. Packaged"
              + " default workflows are forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created; returns the definition with its new id",
            content = @Content(schema = @Schema(implementation = WorkflowNotificationDef.class))),
        @ApiResponse(responseCode = "400", description = "Missing or blank subject"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowNotificationDef createNotificationDef(
      @PathParam("idOrName") String idOrName, WorkflowNotificationDefWrite body) {
    if (body == null) {
      throw new WebApplicationException("Notification definition body is required", 400);
    }
    if (body.getSubject() == null || body.getSubject().isBlank()) {
      throw new WebApplicationException("Notification subject is required", 400);
    }
    try {
      return requireAdaptor().createNotificationDef(uriInfo.getBaseUri(), idOrName, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to create workflow notification definition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/notifications/{notificationId}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update a workflow notification definition",
      description =
          "Slice 81 Admin. Updates subject, body, and description on one existing definition."
              + " Subject is required; a null body or description keeps the stored text and the"
              + " empty string clears it. Existing transition attachments that point at this"
              + " definition are kept and see the new text. Packaged default workflows are"
              + " forbidden (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated; returns the definition",
            content = @Content(schema = @Schema(implementation = WorkflowNotificationDef.class))),
        @ApiResponse(responseCode = "400", description = "Missing or blank subject"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or definition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowNotificationDef updateNotificationDef(
      @PathParam("idOrName") String idOrName,
      @PathParam("notificationId") String notificationId,
      WorkflowNotificationDefWrite body) {
    long id = parseNotificationId(notificationId);
    if (body == null) {
      throw new WebApplicationException("Notification definition body is required", 400);
    }
    if (body.getSubject() == null || body.getSubject().isBlank()) {
      throw new WebApplicationException("Notification subject is required", 400);
    }
    try {
      return requireAdaptor().updateNotificationDef(uriInfo.getBaseUri(), idOrName, id, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to update workflow notification definition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/notifications/{notificationId}")
  @Operation(
      summary = "Delete a workflow notification definition",
      description =
          "Slice 81 Admin. Deletes one definition and detaches every transition attachment that"
              + " points at it so no transition is left with a dangling reference. Other"
              + " definitions and other transitions are unchanged. Packaged default workflows are"
              + " forbidden (403).",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(responseCode = "404", description = "Workflow or definition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public void deleteNotificationDef(
      @PathParam("idOrName") String idOrName,
      @PathParam("notificationId") String notificationId) {
    long id = parseNotificationId(notificationId);
    try {
      requireAdaptor().deleteNotificationDef(uriInfo.getBaseUri(), idOrName, id);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to delete workflow notification definition ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}/transitions/notifications")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List notifications attached to one transition",
      description =
          "Slice 81 Admin. Lists the definitions attached to one regular transition with their"
              + " state-role recipient type and additional TO/CC addresses. Query `from` is the"
              + " source step and `label` is the transition label (or trigger). Query `to` is"
              + " required when more than one transition on the source step shares the label."
              + " Aging transitions are 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Attachments; may be empty",
            content =
                @Content(schema = @Schema(implementation = WorkflowTransitionNotificationList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing from or label, ambiguous label, or the match is aging"),
        @ApiResponse(responseCode = "403", description = "Admin required"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, or transition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowTransitionNotificationList listTransitionNotifications(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep) {
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    try {
      return requireAdaptor()
          .listTransitionNotifications(
              uriInfo.getBaseUri(), idOrName, fromStep, label, toStep);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to list transition notifications ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{idOrName}/transitions/notifications")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Attach or update one notification on a transition",
      description =
          "Slice 81 Admin. Attaches one existing definition to one regular transition, or"
              + " updates the recipient settings when that definition is already attached."
              + " Query `from` is the source step and `label` is the transition label (or"
              + " trigger). Query `to` is required when more than one transition on the source"
              + " step shares the label. The body carries notificationId (required),"
              + " stateRoleRecipientType (defaults to NO_STATE_RECIPIENTS), and the additional"
              + " recipients and ccRecipients lists. Blank addresses are dropped and duplicates"
              + " are ignored. The definition must already exist on the workflow. Packaged"
              + " default workflows are forbidden (403). Aging transitions are 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Written; returns the attachments on the transition",
            content =
                @Content(schema = @Schema(implementation = WorkflowTransitionNotificationList.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Missing from, label, notificationId, or an unknown recipient type"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, transition, or definition not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowTransitionNotificationList setTransitionNotification(
      @PathParam("idOrName") String idOrName,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep,
      WorkflowTransitionNotificationWrite body) {
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    if (body == null || body.getNotificationId() == null || body.getNotificationId() <= 0) {
      throw new WebApplicationException("notificationId is required", 400);
    }
    try {
      return requireAdaptor()
          .setTransitionNotification(
              uriInfo.getBaseUri(), idOrName, fromStep, label, toStep, body);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to attach a transition notification ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  @DELETE
  @Path("/{idOrName}/transitions/notifications/{notificationId}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Detach one notification from a transition",
      description =
          "Slice 81 Admin. Detaches one definition from one regular transition. The definition"
              + " stays on the workflow and can be attached again. Other attachments on the same"
              + " transition are kept. Query `from` is the source step and `label` is the"
              + " transition label (or trigger). Query `to` is required when more than one"
              + " transition on the source step shares the label. A definition that is not"
              + " attached to that transition is 404. Packaged default workflows are forbidden"
              + " (403).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Detached; returns the remaining attachments",
            content =
                @Content(schema = @Schema(implementation = WorkflowTransitionNotificationList.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Missing from or label, or ambiguous label"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin required, or packaged/default workflow is protected"),
        @ApiResponse(
            responseCode = "404",
            description = "Workflow, step, transition, or attachment not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public WorkflowTransitionNotificationList removeTransitionNotification(
      @PathParam("idOrName") String idOrName,
      @PathParam("notificationId") String notificationId,
      @QueryParam("from") String fromStep,
      @QueryParam("label") String label,
      @QueryParam("to") String toStep) {
    if (fromStep == null || fromStep.isBlank() || label == null || label.isBlank()) {
      throw new WebApplicationException("from and label are required", 400);
    }
    long id = parseNotificationId(notificationId);
    try {
      return requireAdaptor()
          .removeTransitionNotification(
              uriInfo.getBaseUri(), idOrName, fromStep, label, toStep, id);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw mapMutationFailure(e);
    } catch (Exception e) {
      log.error(
          "Failed to detach a transition notification ({}): {}",
          e.getClass().getName(),
          e.getMessage(),
          e);
      throw new WebApplicationException(e, 500);
    }
  }

  private static long parseNotificationId(String raw) {
    if (raw == null || raw.isBlank()) {
      throw new WebApplicationException("notificationId is required", 400);
    }
    try {
      long id = Long.parseLong(raw.trim());
      if (id <= 0) {
        throw new WebApplicationException("notificationId must be a positive number", 400);
      }
      return id;
    } catch (NumberFormatException e) {
      throw new WebApplicationException("notificationId must be a positive number", 400);
    }
  }
}
