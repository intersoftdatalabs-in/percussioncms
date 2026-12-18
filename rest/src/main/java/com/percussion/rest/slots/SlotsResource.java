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

package com.percussion.rest.slots;

import com.percussion.rest.ObjectLockSummary;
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
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

@PSSiteManageBean(value = "restSlotsResource")
@Path("/slots")
@XmlRootElement
@Tag(name = "Slots", description = "Assembly slot design catalog")
public class SlotsResource {

  private static final Logger log = LogManager.getLogger(SlotsResource.class);

  private final ISlotsAdaptor adaptor;

  @Context private UriInfo uriInfo;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #SlotsResource(ISlotsAdaptor)}; list/detail methods call {@link #requireAdaptor()}.
   */
  public SlotsResource() {
    this.adaptor = null;
  }

  @Autowired
  public SlotsResource(ISlotsAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /** Package-private test hook so unit tests need not reflect on {@code uriInfo}. */
  void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List slots",
      description = "Lists all assembly template slots (design catalog).",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = SlotSummary.class)))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<SlotSummary> listSlots() {
    try {
      return requireAdaptor().listSlots(uriInfo.getBaseUri());
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to list slots ({}): {}", e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{idOrName}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get slot design detail",
      description =
          "Slot detail including finder metadata, content-type/template associations, and"
              + " ADR-003 slot_layout / slot_styles maps. Finder, relationship, and"
              + " finderArguments round-trip after an Admin PUT under a held design lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = SlotDetail.class))),
        @ApiResponse(responseCode = "404", description = "Slot not found"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SlotDetail getSlot(@PathParam("idOrName") String idOrName) {
    SlotDetail detail;
    try {
      detail = requireAdaptor().getSlot(uriInfo.getBaseUri(), idOrName);
    } catch (WebApplicationException e) {
      // Preserve mapped HTTP errors (e.g. 503 misconfiguration from requireAdaptor)
      throw e;
    } catch (Exception e) {
      // 404 is thrown outside this try; do not re-wrap mapped HTTP errors here
      log.error(
          "Failed to load slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
    if (detail == null) {
      throw new WebApplicationException("Slot not found: " + idOrName, 404);
    }
    return detail;
  }

  @PUT
  @Path("/{idOrName}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update slot design fields",
      description =
          "Updates mutable slot fields: label, description, slotLayout, and/or slotStyles. A"
              + " non-blank slotType (REGULAR or INLINE) changes the slot type as an Admin design"
              + " write under a held lock (#8402). When"
              + " associations is present (including empty), replaces the full content-type/template"
              + " association set (Admin, held lock). Each pair accepts content-type and template"
              + " name or guid. Non-null slotLayout/slotStyles replace definition maps (empty or"
              + " schema-only clears to defaults); omit to leave unchanged. Name/id is immutable."
              + " Non-null finderName, relationshipName, or finderArguments are Admin writes that"
              + " require a held design-session lock (POST .../lock first). Does not acquire or"
              + " steal the lock. Invalid finder extension, unknown relationship type, or unknown"
              + " association pair is 400. Unlocked or locked-by-another-user is 409. Non-Admin is"
              + " 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Updated",
            content = @Content(schema = @Schema(implementation = SlotDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid input, slot name, finder extension, relationship type, or unknown"
                    + " association pair"),
        @ApiResponse(
            responseCode = "403",
            description =
                "Admin role required to rename a slot or to write finder or associations"),
        @ApiResponse(responseCode = "404", description = "Slot not found"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Name already exists, system slot cannot be renamed, or finder/association write"
                    + " requires a held lock"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SlotDetail updateSlot(@PathParam("idOrName") String idOrName, SlotDetail body) {
    try {
      SlotDetail detail = requireAdaptor().updateSlot(uriInfo.getBaseUri(), idOrName, body);
      if (detail == null) {
        throw new WebApplicationException("Slot not found: " + idOrName, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error(
          "Failed to update slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Copies an assembly slot to a new unique name (#8402).
   *
   * @param idOrName source slot uuid or unique name
   * @param body copy body; {@code name} is the new slot name
   * @return created SlotDetail copy
   */
  @POST
  @Path("/{idOrName}/copy")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Copy assembly slot",
      description =
          "Admin. Copies label, description, slotType, finder, relationship, finder arguments,"
              + " layout/styles, and associations to the new name in the body (unique,"
              + " case-insensitive). The copy is never a system slot. Duplicate name is 409."
              + " Invalid name is 400. Missing source slot is 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created copy",
            content = @Content(schema = @Schema(implementation = SlotDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid new name (blank, whitespace, or wildcard)"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "404", description = "Source slot not found"),
        @ApiResponse(responseCode = "409", description = "A slot with that name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SlotDetail copySlot(@PathParam("idOrName") String idOrName, SlotCopyRequest body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      SlotDetail detail = requireAdaptor().copySlot(uriInfo.getBaseUri(), idOrName, body.getName());
      if (detail == null) {
        throw new WebApplicationException("Slot not found: " + idOrName, 404);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error(
          "Failed to copy slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Locks an assembly slot for a design session.
   *
   * @param idOrName slot uuid or unique name
   * @return lock summary
   */
  @POST
  @Path("/{idOrName}/lock")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Lock slot design session",
      description =
          "Admin. Acquires a self-only design-session lock via IPSAssemblyDesignWs.loadSlots"
              + " (lock=true, overrideLock=false). Does not save. Does not steal another user's"
              + " lock. Re-lock by the same session user extends the lock.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Locked",
            content = @Content(schema = @Schema(implementation = ObjectLockSummary.class))),
        @ApiResponse(responseCode = "400", description = "Invalid id/name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Slot not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ObjectLockSummary lockSlot(@PathParam("idOrName") String idOrName) {
    try {
      ObjectLockSummary summary = requireAdaptor().lockSlot(uriInfo.getBaseUri(), idOrName);
      if (summary == null) {
        throw new WebApplicationException("Slot not found: " + idOrName, 404);
      }
      // #8000 slice 2: stamp the acquisition instant so lock-status chrome can show
      // lock user + lock date/time without trusting client clocks.
      if (summary.getLockAcquiredTime() == null || summary.getLockAcquiredTime().isBlank()) {
        summary.setLockAcquiredTime(OffsetDateTime.now(ZoneOffset.UTC).toString());
      }
      return summary;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error(
          "Failed to lock slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Unlocks an assembly slot design session.
   *
   * @param idOrName slot uuid or unique name
   * @return 204 when released
   */
  @POST
  @Path("/{idOrName}/unlock")
  @Operation(
      summary = "Unlock slot design session",
      description =
          "Admin. Releases a design-session lock owned by the current user/session. Does not save."
              + " Locks held by another user are not stolen (409).",
      responses = {
        @ApiResponse(responseCode = "204", description = "Unlocked"),
        @ApiResponse(responseCode = "400", description = "Invalid id/name"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Slot not found"),
        @ApiResponse(responseCode = "409", description = "Locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response unlockSlot(@PathParam("idOrName") String idOrName) {
    try {
      Boolean unlocked = requireAdaptor().unlockSlot(uriInfo.getBaseUri(), idOrName);
      if (unlocked == null || !unlocked) {
        throw new WebApplicationException("Slot not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error(
          "Failed to unlock slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Creates an assembly slot (design catalog).
   *
   * @param body SlotDetail; {@code name} required
   * @return created SlotDetail
   */
  @POST
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create assembly slot",
      description =
          "Admin. Creates and persists a slot via IPSAssemblyDesignWs.createSlots then saveSlots"
              + " (Workbench Finish, not an unsaved stub). Name is required, must be unique"
              + " (case-insensitive), and must not contain whitespace. Optional label, description,"
              + " and slotType (REGULAR or INLINE) are applied before save. Duplicate name is"
              + " 409. Finder, relationship, and finderArguments are not written on create.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created",
            content = @Content(schema = @Schema(implementation = SlotDetail.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid name (blank, whitespace, or wildcard) or invalid slotType"),
        @ApiResponse(
            responseCode = "403",
            description = "Admin role required, or request has no session/user"),
        @ApiResponse(responseCode = "409", description = "A slot with that name already exists"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public SlotDetail createSlot(SlotDetail body) {
    try {
      SlotDetail detail = requireAdaptor().createSlot(uriInfo.getBaseUri(), body);
      if (detail == null) {
        throw new WebApplicationException("Failed to create slot", 500);
      }
      return detail;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error("Failed to create slot ({}): {}", e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Deletes an assembly slot (design catalog).
   *
   * @param idOrName slot uuid or unique name
   * @return 204 when deleted
   */
  @DELETE
  @Path("/{idOrName}")
  @Operation(
      summary = "Delete assembly slot",
      description =
          "Admin. Deletes a slot via IPSAssemblyDesignWs.deleteSlots. Acquires a design lock for"
              + " this request (does not steal another user's lock). System slots cannot be"
              + " deleted. Following GET .../{idOrName} is 404 after a successful delete.",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid id/name, or design WS rejected"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Slot not found"),
        @ApiResponse(
            responseCode = "409",
            description = "System slot, or locked by another user"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response deleteSlot(@PathParam("idOrName") String idOrName) {
    try {
      boolean deleted = requireAdaptor().deleteSlot(uriInfo.getBaseUri(), idOrName);
      if (!deleted) {
        throw new WebApplicationException("Slot not found: " + idOrName, 404);
      }
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      log.error(
          "Failed to delete slot {} ({}): {}", idOrName, e.getClass().getName(), e.getMessage(), e);
      throw new WebApplicationException(e, 500);
    }
  }

  private ISlotsAdaptor requireAdaptor() {
    if (adaptor == null) {
      // Misconfiguration — not a transient handler failure (align with KeywordsResource)
      throw new WebApplicationException(
          "Slots adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
