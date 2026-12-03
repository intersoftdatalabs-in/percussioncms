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
package com.percussion.rest.migration;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Operator legacy definition-XML migration readiness REST surface (parent #2626).
 *
 * <pre>
 *   GET  /Rhythmyx/services/migration/legacy-definition-xml/status[?rescan=true]
 * </pre>
 *
 * <p>Read-only and additive: exposes the fail-open detector state already held server-side so
 * operators can check migration readiness without log scraping. Requires Admin role.
 *
 * <p>Bean id {@code restLegacyDefinitionXmlMigrationResource} is registered on the {@code
 * rest-jax-rs} CXF server in {@code sitemanage-beans.xml}.
 */
@PSSiteManageBean(value = "restLegacyDefinitionXmlMigrationResource")
@Path("/migration")
@Tag(
    name = "Template Migration",
    description = "Legacy definition-XML migration readiness operator API")
public class LegacyDefinitionXmlMigrationResource {

  private static final Logger log = LogManager.getLogger(LegacyDefinitionXmlMigrationResource.class);

  private final ILegacyDefinitionXmlMigrationAdaptor adaptor;

  public LegacyDefinitionXmlMigrationResource() {
    this.adaptor = null;
  }

  @Autowired
  public LegacyDefinitionXmlMigrationResource(ILegacyDefinitionXmlMigrationAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/legacy-definition-xml/status")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Report legacy definition-XML migration readiness",
      description =
          "Returns per-kind legacy/malformed definition-XML counts, a bounded file listing, and"
              + " the upgrade-procedure doc ids. Reuses the last poll detection unless rescan=true"
              + " forces a fresh scan. Read-only: never migrates. Requires Admin role.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = LegacyDefinitionXmlStatus.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Server error")
      })
  public LegacyDefinitionXmlStatus getStatus(
      @QueryParam("rescan") @DefaultValue("false") boolean rescan) {
    try {
      return requireAdaptor().getStatus(rescan);
    } catch (SecurityException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.FORBIDDEN);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.BAD_REQUEST);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to evaluate legacy definition-XML migration status", e);
      throw new WebApplicationException(
          "Failed to evaluate legacy definition-XML migration status", e, 500);
    }
  }

  private ILegacyDefinitionXmlMigrationAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Legacy definition-XML migration adaptor not configured",
          Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
