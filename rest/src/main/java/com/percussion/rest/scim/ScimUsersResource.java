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

package com.percussion.rest.scim;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.net.URI;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * SCIM 2.0 Users provisioning (#9124, parent #8977): {@code /services/scim/v2/Users}.
 *
 * <p>Bearer-token authenticated (no CMS session): the sitemanage adaptor validates the {@code
 * Authorization} header against the hashed Admin-issued token and every failure is a SCIM error
 * body (401 in the SCIM error schema for unauthenticated/invalid-bearer requests).
 */
@PSSiteManageBean(value = "restScimUsersResource")
@Path("/scim/v2/Users")
@XmlRootElement
@Tag(
    name = "SCIM 2.0 provisioning",
    description = "SCIM 2.0 user and group provisioning (Bearer token; SCIM error schema)")
public class ScimUsersResource {

  private final IScimProvisioningAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public ScimUsersResource() {
    this.adaptor = null;
  }

  @Autowired
  public ScimUsersResource(IScimProvisioningAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List SCIM users",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid filter, sort, or attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required")
      })
  public Response listUsers(
      @HeaderParam("Authorization") String authorization,
      @QueryParam("filter") String filter,
      @QueryParam("startIndex") @DefaultValue("1") int startIndex,
      @QueryParam("count") @DefaultValue("100") int count,
      @QueryParam("sortBy") String sortBy,
      @QueryParam("sortOrder") String sortOrder,
      @QueryParam("attributes") String attributes,
      @QueryParam("excludedAttributes") String excludedAttributes) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_READ);
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      ScimUserListResponse list = a.listUsers(filter, startIndex, count, sortBy, sortOrder);
      annotateAll(list);
      projectAll(list, projection);
      return Response.ok(list, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @POST
  @Path("/.search")
  @Consumes({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Search SCIM users (POST /.search)",
      description =
          "RFC 7644 section 3.4.3 search: filter, startIndex, count, sortBy, sortOrder, "
              + "attributes, and excludedAttributes in a SearchRequest body; same semantics as "
              + "the GET list",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid SearchRequest, filter, sort, or attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required")
      })
  public Response searchUsers(
      @HeaderParam("Authorization") String authorization, ScimSearchRequest body) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_READ);
      ScimSearchRequest request = ScimSearchRequest.requireValid(body);
      // Validate the projection before adaptor work (fail fast, #9275) and apply it after the
      // ETag/meta annotation below so meta.version stays projection-invariant, exactly as list.
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(
              request.attributesParameter(),
              request.excludedAttributesParameter(),
              ScimUser.SCHEMA);
      ScimUserListResponse list = a.searchUsers(request);
      annotateAll(list);
      projectAll(list, projection);
      return Response.ok(list, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @GET
  @Path("/{id}")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get one SCIM user",
      description =
          "Accepts attributes/excludedAttributes (RFC 7644 section 3.9) and If-None-Match for "
              + "conditional GET (304 Not Modified when the current ETag matches)",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "304", description = "Not Modified (If-None-Match matched)"),
        @ApiResponse(responseCode = "400", description = "Invalid attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "User not found")
      })
  public Response getUser(
      @HeaderParam("Authorization") String authorization,
      @HeaderParam("If-None-Match") String ifNoneMatch,
      @PathParam("id") String id,
      @QueryParam("attributes") String attributes,
      @QueryParam("excludedAttributes") String excludedAttributes) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_READ);
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      ScimUser user = a.getUser(id);
      // ETag/meta are derived from the full resource first (#9275): applying the projection
      // before this would make the ETag (and meta.version) depend on which attributes were
      // requested, breaking If-Match for clients that read with a projection.
      String etag = applyUserMeta(user);
      if (ScimPreconditions.matchesIfNoneMatch(ifNoneMatch, etag)) {
        return ScimResponses.notModified(etag);
      }
      projection.applyToUser(user);
      Response.ResponseBuilder builder = Response.ok(user, ScimResponses.WIRE_JSON);
      if (etag != null) {
        builder.header("ETag", etag);
      }
      return builder.build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @POST
  @Consumes({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a SCIM user",
      description =
          "Accepts attributes/excludedAttributes (RFC 7644 section 3.9) to project the created "
              + "representation; the ETag is computed from the full resource",
      responses = {
        @ApiResponse(responseCode = "201", description = "Created"),
        @ApiResponse(responseCode = "400", description = "Invalid user or attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "409", description = "Duplicate userName")
      })
  public Response createUser(
      @HeaderParam("Authorization") String authorization,
      @QueryParam("attributes") String attributes,
      @QueryParam("excludedAttributes") String excludedAttributes,
      ScimUser user) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_WRITE);
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      ScimUser created = a.createUser(user);
      // Compute the ETag/meta from the full resource before projecting (#9275, #9486).
      String etag = applyUserMeta(created);
      projection.applyToUser(created);
      Response.ResponseBuilder builder =
          Response.status(201).entity(created).type(ScimResponses.WIRE_JSON);
      if (etag != null) {
        builder.header("ETag", etag);
      }
      URI location = location(created == null ? null : created.getId());
      if (location != null) {
        builder.location(location);
      }
      return builder.build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @PUT
  @Path("/{id}")
  @Consumes({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Replace a SCIM user",
      description =
          "Accepts attributes/excludedAttributes (RFC 7644 section 3.9) to project the replaced "
              + "representation; the ETag is computed from the full resource",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid user or attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "User not found"),
        @ApiResponse(responseCode = "412", description = "If-Match precondition failed")
      })
  public Response replaceUser(
      @HeaderParam("Authorization") String authorization,
      @HeaderParam("If-Match") String ifMatch,
      @PathParam("id") String id,
      @QueryParam("attributes") String attributes,
      @QueryParam("excludedAttributes") String excludedAttributes,
      ScimUser user) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_WRITE);
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      return okUser(a.replaceUser(id, user, ifMatch), projection);
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @PATCH
  @Path("/{id}")
  @Consumes({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Patch a SCIM user",
      description =
          "Accepts attributes/excludedAttributes (RFC 7644 section 3.9) to project the patched "
              + "representation; the ETag is computed from the full resource",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "400", description = "Invalid patch or attributes"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "User not found"),
        @ApiResponse(responseCode = "412", description = "If-Match precondition failed")
      })
  public Response patchUser(
      @HeaderParam("Authorization") String authorization,
      @HeaderParam("If-Match") String ifMatch,
      @PathParam("id") String id,
      @QueryParam("attributes") String attributes,
      @QueryParam("excludedAttributes") String excludedAttributes,
      ScimPatchRequest body) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_WRITE);
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      return okUser(
          a.patchUser(id, body == null ? null : body.getOperations(), ifMatch), projection);
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @DELETE
  @Path("/{id}")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Deprovision a SCIM user (revokes sessions, deletes the CMS user)",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deprovisioned"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "User not found"),
        @ApiResponse(responseCode = "412", description = "If-Match precondition failed")
      })
  public Response deleteUser(
      @HeaderParam("Authorization") String authorization,
      @HeaderParam("If-Match") String ifMatch,
      @PathParam("id") String id) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.USERS_WRITE);
      a.deleteUser(id, ifMatch);
      return Response.noContent().build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  private Response okUser(ScimUser user, ScimAttributeProjection projection) {
    // ETag/meta come from the full resource before the #9275 projection is applied.
    String etag = applyUserMeta(user);
    projection.applyToUser(user);
    Response.ResponseBuilder builder = Response.ok(user, ScimResponses.WIRE_JSON);
    if (etag != null) {
      builder.header("ETag", etag);
    }
    return builder.build();
  }

  private void annotateAll(ScimUserListResponse list) {
    if (list == null || list.getResources() == null) {
      return;
    }
    for (ScimUser user : list.getResources()) {
      applyUserMeta(user);
    }
  }

  /** Apply the RFC 7644 section 3.9 projection (#9275) after meta annotation (see {@link #getUser}). */
  private void projectAll(ScimUserListResponse list, ScimAttributeProjection projection) {
    if (list == null || list.getResources() == null) {
      return;
    }
    for (ScimUser user : list.getResources()) {
      projection.applyToUser(user);
    }
  }

  /**
   * Set {@code meta.resourceType}/{@code meta.location} and the strong ETag-derived {@code
   * meta.version} on the returned user (#9194). Returns the ETag for the HTTP {@code ETag}
   * header so header and {@code meta.version} always agree.
   */
  private String applyUserMeta(ScimUser user) {
    if (user == null) {
      return null;
    }
    String etag = ScimEtag.forUser(user);
    ScimMeta meta = user.getMeta();
    if (meta == null) {
      meta = new ScimMeta();
      user.setMeta(meta);
    }
    meta.setResourceType("User");
    meta.setVersion(etag);
    URI loc = location(user.getId());
    if (loc != null) {
      meta.setLocation(loc.toString());
    }
    return etag;
  }

  private URI location(String id) {
    if (uriInfo == null || id == null) {
      return null;
    }
    try {
      return uriInfo.getBaseUri().resolve("scim/v2/Users/" + id);
    } catch (RuntimeException e) {
      return null;
    }
  }

  private IScimProvisioningAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new ScimException(503, null, "SCIM provisioning adaptor not configured");
    }
    return adaptor;
  }
}
