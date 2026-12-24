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

package com.percussion.rest.configcatalog;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Centralized configuration catalog browser (#9029 Slice 1) — read-only, Server/JVM domain
 * ({@code server.properties} + {@code config.xml}). Secret values are always masked by the
 * adaptor; this resource never adds raw values. Read requires Admin or Designer role (403
 * otherwise, enforced in sitemanage).
 */
@PSSiteManageBean(value = "restConfigurationCatalogResource")
@Path("/configcatalog")
@XmlRootElement
@Tag(
    name = "Configuration Catalog",
    description =
        "Read-only typed configuration catalog (Server/JVM domain, secrets always masked)")
public class ConfigurationCatalogResource {

  private final IConfigurationCatalogAdaptor adaptor;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #ConfigurationCatalogResource(IConfigurationCatalogAdaptor)}; handlers call {@link
   * #requireAdaptor()}.
   */
  public ConfigurationCatalogResource() {
    this.adaptor = null;
  }

  @Autowired
  public ConfigurationCatalogResource(IConfigurationCatalogAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Search the configuration catalog",
      description =
          "Lists Server/JVM catalog entries (server.properties + config.xml) filtered by free"
              + " text, category, and source file. Secret current values are always masked"
              + " (********). Admin or Designer role required.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = ConfigurationCatalogEntry.class)))),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ConfigurationCatalogEntry> listEntries(
      @QueryParam("q") String query,
      @QueryParam("category") String category,
      @QueryParam("sourceFile") String sourceFile) {
    try {
      List<ConfigurationCatalogEntry> entries =
          requireAdaptor().listEntries(query, category, sourceFile);
      return entries != null ? entries : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{key}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Inspect one configuration catalog entry",
      description =
          "Returns one catalog entry by exact key (e.g. bindPort or auth.mail.password)."
              + " Secret values are always masked. Unknown keys are 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogEntry getEntry(@PathParam("key") String key) {
    try {
      ConfigurationCatalogEntry entry = requireAdaptor().findEntryByKey(key);
      if (entry == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return entry;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IConfigurationCatalogAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Configuration catalog adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
