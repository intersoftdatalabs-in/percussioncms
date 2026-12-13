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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.rest.relationsummary;

import com.percussion.share.relationship.data.PSDependencyDetailList;
import com.percussion.share.relationship.data.PSExplorerRelationshipCreate;
import com.percussion.share.relationship.data.PSExplorerRelationshipEdge;
import com.percussion.share.relationship.data.PSExplorerRelationshipList;
import com.percussion.share.relationship.data.PSLocalDependencySummary;
import com.percussion.share.relationship.data.PSNodeRelationshipSummary;
import com.percussion.share.relationship.data.PSRelationshipSummary;
import com.percussion.share.relationship.data.PSTaxonomySummary;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * REST surface (US8 / T098) for the modern Content Explorer's DependencyViewer and
 * RelationshipsView. Five typed GET endpoints + one consolidated summary endpoint +
 * one item-level drill-down endpoint (#8114):
 *
 * <pre>
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/outgoing
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/incoming
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/taxonomy
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/local
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/reverse
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/summary
 *   GET /Rhythmyx/rest/content-explorer/relationships/{itemId}/details/{dimension}
 * </pre>
 *
 * <p>All endpoints are read-only (GETs are CSRF-exempt). AuthZ is enforced server-side by the
 * underlying sitemanage service: id-resolution failure or read-access denial returns {@code
 * Optional.empty()}, which the sitemanage apibridge adaptor surfaces as a JAX-RS {@code
 * WebApplicationException} with status {@code 403 FORBIDDEN}. No exception mapper is required — the
 * framework translates the status code automatically.
 *
 * <p>Bean id {@code restRelationshipSummaryResource} matches the CXF server registration at {@code
 * projects/sitemanage-beans.xml}. Wiring is auto-discovered via {@code @PSSiteManageBean} + {@code
 * component-scan}; no manual bean definition is required.
 *
 * @author Kilo (US8 / T098)
 */
@PSSiteManageBean(value = "restRelationshipSummaryResource")
@Path("/content-explorer/relationships")
@Tag(
    name = "Content Explorer Relationships",
    description = "Relationship summary for the modern Content Explorer")
public class RelationshipSummaryResource {

  private final IRelationshipSummaryAdaptor adaptor;

  @Context private UriInfo uriInfo;

  @Autowired
  public RelationshipSummaryResource(IRelationshipSummaryAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  /**
   * Setter used by the test harness; the runtime JAX-RS service injects the same field via
   * {@code @Context} and never calls this setter.
   */
  public void setUriInfo(UriInfo uriInfo) {
    this.uriInfo = uriInfo;
  }

  @GET
  @Path("/{itemId}/outgoing")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Outgoing relationships for an item",
      description =
          "Counts the outgoing translation / linkback relationships for the supplied item id.")
  @ApiResponse(responseCode = "200", description = "OK — outgoing summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  public Response outgoing(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSRelationshipSummary body = adaptor.outgoing(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/incoming")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Incoming AA / linkback for an item",
      description =
          "Counts the incoming active-assembly / linkback relationships for the supplied item id.")
  @ApiResponse(responseCode = "200", description = "OK — incoming summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  public Response incoming(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSRelationshipSummary body = adaptor.incoming(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/taxonomy")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Taxonomy / site edges for an item",
      description = "Counts the taxonomy / site edges incident on the supplied item id.")
  @ApiResponse(responseCode = "200", description = "OK — taxonomy summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  public Response taxonomy(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    // Taxonomy finder is path-only. Content ids and host-type-uuid GUIDs return
    // an empty taxonomy summary (HTTP 200) rather than 403 (#3811). Mapping a
    // content id to a folder path for real taxonomy counts remains a follow-up.
    PSTaxonomySummary body = adaptor.taxonomy(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/local")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Local page-assembly edges for a page or template",
      description = "Counts the local + linked assets incident on the supplied page / template id.")
  @ApiResponse(responseCode = "200", description = "OK — local-dependency summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  public Response local(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSLocalDependencySummary body = adaptor.local(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/reverse")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Reverse-dependency count for an item",
      description = "Counts the reverse (incoming + inline-link parents) for the supplied item id.")
  @ApiResponse(responseCode = "200", description = "OK — reverse-dependency summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  public Response reverse(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSRelationshipSummary body = adaptor.reverse(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/summary")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Consolidated per-node relationship summary",
      description =
          "Single-shot summary consumed by the modern Content Explorer's DependencyViewer /"
              + " RelationshipsView.")
  @ApiResponse(responseCode = "200", description = "OK — consolidated summary returned")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  @ApiResponse(responseCode = "404", description = "Item id is unknown or cannot be resolved")
  public Response summary(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSNodeRelationshipSummary body = adaptor.summary(base, itemId);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/details/{dimension}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Item-level drill-down for one dependency dimension",
      description =
          "Lists the actual dependent items (title, path, type, workflow state) for one"
              + " dependency dimension of the supplied item. Powers the DependencyViewer"
              + " expand + Open / Reveal navigation (#8114).")
  @ApiResponse(responseCode = "200", description = "OK — detail rows returned (possibly empty)")
  @ApiResponse(responseCode = "400", description = "Blank item id or unknown dimension")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  @ApiResponse(responseCode = "404", description = "Item was not found")
  public Response details(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId,
      @Parameter(name = "dimension", required = true) @PathParam("dimension") String dimension) {
    if (itemId == null || itemId.isBlank()) {
      throw new jakarta.ws.rs.WebApplicationException("itemId is required", 400);
    }
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSDependencyDetailList body = adaptor.listDetails(base, itemId, dimension);
    return Response.ok(body).build();
  }

  @GET
  @Path("/{itemId}/edges")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Removable relationships for the selected item",
      description =
          "Lists non-folder relationships owned by the item. Folder membership is omitted.")
  @ApiResponse(responseCode = "200", description = "OK")
  @ApiResponse(responseCode = "400", description = "Item id is blank")
  @ApiResponse(responseCode = "403", description = "Caller cannot read the item")
  @ApiResponse(responseCode = "404", description = "Item was not found")
  public Response edges(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId) {
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSExplorerRelationshipList body = adaptor.listEdges(base, itemId);
    return Response.ok(body).build();
  }

  @DELETE
  @Path("/{itemId}/edges/{relationshipId}")
  @Operation(
      summary = "Remove one relationship from the selected item",
      description =
          "Deletes one relationship only when it is owned by the selected item and is not a"
              + " folder membership. Does not report success on 400, 403, or 409.")
  @ApiResponse(responseCode = "204", description = "Removed")
  @ApiResponse(responseCode = "400", description = "Missing relationship id")
  @ApiResponse(responseCode = "403", description = "Not allowed")
  @ApiResponse(responseCode = "404", description = "Relationship was not found")
  @ApiResponse(responseCode = "409", description = "Relationship cannot be removed")
  public Response removeEdge(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId,
      @Parameter(name = "relationshipId", required = true) @PathParam("relationshipId")
          int relationshipId) {
    if (relationshipId <= 0) {
      throw new jakarta.ws.rs.WebApplicationException("relationshipId is required", 400);
    }
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    adaptor.removeEdge(base, itemId, relationshipId);
    return Response.noContent().build();
  }

  @POST
  @Path("/{itemId}/edges")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Add one owned relationship from the selected item",
      description =
          "Creates one non-folder relationship owned by the selected item. Does not report"
              + " success on 400, 403, or 409. Folder relationship types are refused.")
  @ApiResponse(responseCode = "201", description = "Created")
  @ApiResponse(responseCode = "400", description = "Missing target or relationship type")
  @ApiResponse(responseCode = "403", description = "Not allowed")
  @ApiResponse(responseCode = "404", description = "Item was not found")
  @ApiResponse(responseCode = "409", description = "Relationship cannot be added")
  public Response addEdge(
      @Parameter(name = "itemId", required = true) @PathParam("itemId") String itemId,
      PSExplorerRelationshipCreate body) {
    if (body == null
        || body.getTargetItemId() == null
        || body.getTargetItemId().isBlank()
        || body.getConfigName() == null
        || body.getConfigName().isBlank()) {
      throw new jakarta.ws.rs.WebApplicationException("targetItemId and configName are required", 400);
    }
    URI base = uriInfo == null ? null : uriInfo.getBaseUri();
    PSExplorerRelationshipEdge created = adaptor.addEdge(base, itemId, body);
    return Response.status(Response.Status.CREATED).entity(created).build();
  }
}
