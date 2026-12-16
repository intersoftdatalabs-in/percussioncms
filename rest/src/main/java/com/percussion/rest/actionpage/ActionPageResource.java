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

package com.percussion.rest.actionpage;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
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
import org.springframework.beans.factory.annotation.Autowired;

/**
 * React Action Page support: replaces the legacy {@code sys_ActionPage/Entries.html} panel and the
 * {@code ui/actionpage/*.jsp} chooser / no-access pages for {@code /ui/actionpage/panel}.
 */
@PSSiteManageBean(value = "restActionPageResource")
@Path("/actionpage")
@XmlRootElement
@Tag(name = "Action Page", description = "Item action page state (access, placements, AA template)")
public class ActionPageResource {

  private final IActionPageAdaptor adaptor;

  /** No-arg constructor for bean-discovery edge cases. */
  public ActionPageResource() {
    this.adaptor = null;
  }

  /**
   * Production constructor.
   *
   * @param adaptor action page adaptor, never {@code null} in the live webapp
   */
  @Autowired
  public ActionPageResource(IActionPageAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Path("/item/{contentId}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Action Page state for an item",
      description =
          "Returns the item title, whether the current user shares the item community, every"
              + " site/folder placement, and the default Active Assembly template for a known"
              + " site and folder. Replaces the legacy Action Panel JSP dispatcher.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = ActionPageInfo.class))),
        @ApiResponse(responseCode = "400", description = "Invalid content id"),
        @ApiResponse(responseCode = "404", description = "Item not found"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ActionPageInfo getItemInfo(
      @Parameter(required = true, description = "Content item id") @PathParam("contentId")
          int contentId,
      @Parameter(description = "Site context") @QueryParam("siteId") Long siteId,
      @Parameter(description = "Folder context") @QueryParam("folderId") Integer folderId) {
    try {
      if (contentId <= 0) {
        throw new WebApplicationException("contentId must be positive", 400);
      }
      ActionPageInfo info = requireAdaptor().getItemInfo(contentId, siteId, folderId);
      if (info == null) {
        throw new WebApplicationException("Item not found", 404);
      }
      return info;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IActionPageAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Action Page adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
