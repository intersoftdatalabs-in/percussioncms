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
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.net.URI;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * SCIM 2.0 discovery endpoints (RFC 7644 section 4, #9194, parent #8977): {@code
 * /scim/v2/ServiceProviderConfig}, {@code /scim/v2/ResourceTypes[/{id}]}, and {@code
 * /scim/v2/Schemas[/{id}]}.
 *
 * <p>Bearer-token authenticated exactly like the Users/Groups resources (the security filters
 * already exempt the whole {@code /scim/v2} subtree): the adaptor validates the {@code
 * Authorization} header and every failure is a SCIM error body (401 for unauthenticated/invalid
 * bearer requests).
 */
@PSSiteManageBean(value = "restScimDiscoveryResource")
@Path("/scim/v2")
@XmlRootElement
@Tag(
    name = "SCIM 2.0 provisioning",
    description = "SCIM 2.0 discovery endpoints (Bearer token; SCIM error schema)")
public class ScimDiscoveryResource {

  private final IScimProvisioningAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public ScimDiscoveryResource() {
    this.adaptor = null;
  }

  @Autowired
  public ScimDiscoveryResource(IScimProvisioningAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/ServiceProviderConfig")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "SCIM ServiceProviderConfig discovery",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "401", description = "Bearer token required")
      })
  public Response serviceProviderConfig(@HeaderParam("Authorization") String authorization) {
    try {
      requireAdaptor().authenticate(authorization);
      ScimServiceProviderConfig config = ScimDiscovery.serviceProviderConfig();
      config.setMeta(meta("ServiceProviderConfig", "ServiceProviderConfig"));
      return Response.ok(config, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @GET
  @Path("/ResourceTypes")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List SCIM resource types",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "401", description = "Bearer token required")
      })
  public Response resourceTypes(@HeaderParam("Authorization") String authorization) {
    try {
      requireAdaptor().authenticate(authorization);
      List<ScimResourceType> types = ScimDiscovery.resourceTypes();
      for (ScimResourceType type : types) {
        type.setMeta(meta("ResourceType", "ResourceTypes/" + type.getId()));
      }
      ScimResourceTypeListResponse body = new ScimResourceTypeListResponse();
      body.setTotalResults(types.size());
      body.setStartIndex(1);
      body.setItemsPerPage(types.size());
      body.setResources(types);
      return Response.ok(body, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @GET
  @Path("/ResourceTypes/{id}")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get one SCIM resource type",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "Resource type not found")
      })
  public Response resourceType(
      @HeaderParam("Authorization") String authorization, @PathParam("id") String id) {
    try {
      requireAdaptor().authenticate(authorization);
      ScimResourceType type = ScimDiscovery.resourceType(id);
      if (type == null) {
        throw ScimException.notFound("Resource type not found: " + id);
      }
      type.setMeta(meta("ResourceType", "ResourceTypes/" + type.getId()));
      return Response.ok(type, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @GET
  @Path("/Schemas")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List SCIM schemas",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "401", description = "Bearer token required")
      })
  public Response schemas(@HeaderParam("Authorization") String authorization) {
    try {
      requireAdaptor().authenticate(authorization);
      List<ScimSchema> schemas = ScimDiscovery.schemas();
      for (ScimSchema schema : schemas) {
        schema.setMeta(meta("Schema", "Schemas/" + schema.getId()));
      }
      ScimSchemaListResponse body = new ScimSchemaListResponse();
      body.setTotalResults(schemas.size());
      body.setStartIndex(1);
      body.setItemsPerPage(schemas.size());
      body.setResources(schemas);
      return Response.ok(body, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  @GET
  @Path("/Schemas/{id}")
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get one SCIM schema",
      responses = {
        @ApiResponse(responseCode = "200", description = "OK"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "404", description = "Schema not found")
      })
  public Response schema(
      @HeaderParam("Authorization") String authorization, @PathParam("id") String id) {
    try {
      requireAdaptor().authenticate(authorization);
      ScimSchema schema = ScimDiscovery.schema(id);
      if (schema == null) {
        throw ScimException.notFound("Schema not found: " + id);
      }
      schema.setMeta(meta("Schema", "Schemas/" + schema.getId()));
      return Response.ok(schema, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  private ScimMeta meta(String resourceType, String subPath) {
    ScimMeta meta = new ScimMeta();
    meta.setResourceType(resourceType);
    URI location = location(subPath);
    if (location != null) {
      meta.setLocation(location.toString());
    }
    return meta;
  }

  private URI location(String subPath) {
    if (uriInfo == null || subPath == null) {
      return null;
    }
    try {
      return uriInfo.getBaseUri().resolve("scim/v2/" + subPath);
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
