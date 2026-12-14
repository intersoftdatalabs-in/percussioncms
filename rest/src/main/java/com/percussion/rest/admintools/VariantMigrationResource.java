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
package com.percussion.rest.admintools;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Admin-only REST surface for the legacy Variant Migration (ConvertVariant) tool (#8176).
 *
 * <pre>
 *   GET  /Rhythmyx/services/variantmigration/variants
 *   POST /Rhythmyx/services/variantmigration/convert
 * </pre>
 *
 * <p>AuthZ is enforced in the sitemanage apibridge ({@link IVariantMigrationAdaptor}); non-admins
 * receive HTTP 403. Bean id {@code restVariantMigrationResource} is registered on the
 * {@code rest-jax-rs} CXF server in {@code sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restVariantMigrationResource")
@Path("/variantmigration")
@Tag(
    name = "Variant Migration",
    description = "Admin legacy XSL variant to template migration (ConvertVariant) API")
public class VariantMigrationResource {

  private static final Logger log = LogManager.getLogger(VariantMigrationResource.class);

  private final IVariantMigrationAdaptor adaptor;

  /** No-arg constructor for bean-discovery edge cases. */
  public VariantMigrationResource() {
    this.adaptor = null;
  }

  @Autowired
  public VariantMigrationResource(IVariantMigrationAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/variants")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "List migratable variant sets",
      description =
          "Returns the legacy XSL variant sets that can be converted into shared templates."
              + " Requires the Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = VariantSummary.class)))),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<VariantSummary> listVariants() {
    try {
      return requireAdaptor().listVariants();
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to list variant sets", e);
      throw new WebApplicationException("Failed to list variant sets", e, 500);
    }
  }

  @POST
  @Path("/convert")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Convert selected variant sets",
      description =
          "Converts the selected legacy variant sets into shared templates. Requires the Admin"
              + " role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = VariantSummary.class)))),
        @ApiResponse(responseCode = "400", description = "Empty or unknown variant selection"),
        @ApiResponse(responseCode = "403", description = "Caller is not an administrator"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public List<VariantSummary> convert(VariantConversionRequest request) {
    try {
      IVariantMigrationAdaptor resolved = requireAdaptor();
      if (request == null) {
        throw new IllegalArgumentException("VariantConversionRequest body is required");
      }
      return resolved.convert(request.getVariants());
    } catch (WebApplicationException e) {
      throw e;
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      log.error("Failed to convert variant sets", e);
      throw new WebApplicationException("Failed to convert variant sets", e, 500);
    }
  }

  private IVariantMigrationAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Variant migration adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
