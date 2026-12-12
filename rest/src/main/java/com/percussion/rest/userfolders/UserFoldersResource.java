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

package com.percussion.rest.userfolders;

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
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * REST resource for Workbench user folders ({@code USER_FILE} / {@code PSHierarchyNode}) across
 * Content Types, Templates, and Slots (CD-02).
 */
@PSSiteManageBean(value = "restUserFoldersResource")
@Path("/user-folders")
@XmlRootElement
@Tag(name = "User Folders", description = "Workbench user folders for Developer catalogs")
public class UserFoldersResource {

  private final IUserFoldersAdaptor adaptor;

  public UserFoldersResource() {
    this.adaptor = null;
  }

  @Autowired
  public UserFoldersResource(IUserFoldersAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  private IUserFoldersAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }

  @GET
  @Path("/{domain}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List user folders and item placeholders for a design domain",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array = @ArraySchema(schema = @Schema(implementation = UserFolderNode.class)))),
        @ApiResponse(responseCode = "400", description = "Unsupported domain"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public UserFolderNodeList listNodes(@PathParam("domain") String domain) {
    try {
      List<UserFolderNode> nodes =
          Optional.ofNullable(requireAdaptor().listNodes(domain)).orElse(List.of());
      return new UserFolderNodeList(nodes);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @POST
  @Path("/{domain}/folders")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Create a user folder",
      responses = {
        @ApiResponse(responseCode = "200", description = "Created"),
        @ApiResponse(responseCode = "400", description = "Invalid request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "409", description = "Duplicate folder name")
      })
  public UserFolderNode createFolder(
      @PathParam("domain") String domain, CreateUserFolderRequest request) {
    if (request == null) {
      throw new WebApplicationException(
          "CreateUserFolderRequest body is required", Response.Status.BAD_REQUEST);
    }
    try {
      return requireAdaptor().createFolder(domain, request);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @PUT
  @Path("/{domain}/folders/{folderGuid}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Rename a user folder",
      responses = {
        @ApiResponse(responseCode = "200", description = "Updated"),
        @ApiResponse(responseCode = "400", description = "Invalid request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "409", description = "Duplicate folder name")
      })
  public UserFolderNode renameFolder(
      @PathParam("domain") String domain,
      @PathParam("folderGuid") String folderGuid,
      RenameUserFolderRequest request) {
    if (request == null) {
      throw new WebApplicationException(
          "RenameUserFolderRequest body is required", Response.Status.BAD_REQUEST);
    }
    try {
      UserFolderNode updated = requireAdaptor().renameFolder(domain, folderGuid, request);
      if (updated == null) {
        throw new WebApplicationException(Response.Status.NOT_FOUND);
      }
      return updated;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @DELETE
  @Path("/{domain}/folders/{folderGuid}")
  @Operation(
      summary = "Delete a user folder",
      responses = {
        @ApiResponse(responseCode = "204", description = "Deleted"),
        @ApiResponse(responseCode = "400", description = "Invalid request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Folder not found")
      })
  public Response deleteFolder(
      @PathParam("domain") String domain, @PathParam("folderGuid") String folderGuid) {
    try {
      requireAdaptor().deleteFolder(domain, folderGuid);
      return Response.noContent().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @POST
  @Path("/{domain}/items/move")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Move a design object into a user folder or unfile it",
      responses = {
        @ApiResponse(responseCode = "200", description = "Moved"),
        @ApiResponse(responseCode = "204", description = "Unfiled"),
        @ApiResponse(responseCode = "400", description = "Invalid request"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Target folder not found")
      })
  public Response assignItem(
      @PathParam("domain") String domain, AssignUserFolderItemRequest request) {
    if (request == null) {
      throw new WebApplicationException(
          "AssignUserFolderItemRequest body is required", Response.Status.BAD_REQUEST);
    }
    try {
      UserFolderNode assigned = requireAdaptor().assignItem(domain, request);
      if (assigned == null) {
        return Response.noContent().build();
      }
      return Response.ok(assigned).build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }
}
