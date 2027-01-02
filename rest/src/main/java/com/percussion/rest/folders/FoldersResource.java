/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

// REFACTORED: CP-JAVA11

package com.percussion.rest.folders;

import com.percussion.rest.MoveFolderItem;
import com.percussion.rest.Status;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.LocationMismatchException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.io.UnsupportedEncodingException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * REST resource for Folder and Section operations. Sunny Sal: "Folders ka resource, operations ka
 * force!"
 */
@PSSiteManageBean(value = "restFoldersResource")
@Path("/folders")
@XmlRootElement
@Tag(name = "Folders", description = "Folder and Section operations")
public class FoldersResource {

  private final Pattern p = Pattern.compile("^\\/?([^\\/]+)(\\/(.*?))??(\\/([^\\/]+))?$");
  private static final Logger log = LogManager.getLogger(FoldersResource.class);

  private final IFolderAdaptor folderAdaptor;

  @Context private UriInfo uriInfo;

  /* package */ void setUriInfo(UriInfo ui) {
    this.uriInfo = ui;
  }

  /** True when a CMS finder path contains U+0000 (#5552). */
  static boolean pathContainsNul(String path) {
    return path != null && path.indexOf('\0') >= 0;
  }

  /** True when a CMS finder path is null, empty, or whitespace-only (#5574). */
  static boolean pathIsBlank(String path) {
    return StringUtils.isBlank(path);
  }

  /**
   * Move destination with a NUL is HTTP 400 and is not forwarded to the adaptor
   * (#5552).
   */
  static void rejectMoveDestNul(MoveFolderItem moveRequest) {
    if (moveRequest != null && pathContainsNul(moveRequest.getTargetFolderPath())) {
      throw new WebApplicationException(
          "targetFolderPath must not contain a NUL character", Response.Status.BAD_REQUEST);
    }
  }

  /**
   * Blank or whitespace-only move destination is HTTP 400 and is not forwarded
   * to the adaptor (#5574). NUL is checked first.
   */
  static void rejectMoveDestBlank(MoveFolderItem moveRequest) {
    if (moveRequest == null || pathIsBlank(moveRequest.getTargetFolderPath())) {
      throw new WebApplicationException(
          "itemPath and targetFolderPath are required", Response.Status.BAD_REQUEST);
    }
  }

  @Autowired
  public FoldersResource(IFolderAdaptor adaptor) {
    this.folderAdaptor = adaptor;
  }

  /**
   * Get the specified folder by it's guid
   *
   * @param guid the guid of the folder
   * @return the folder with the specified guid
   */
  @GET
  @Path("/{guid}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Get the specified folder by it's guid",
      responses = {
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Folder.class)))
      })
  public Folder getFolderById(@PathParam("guid") String guid) {
    try {
      return folderAdaptor.getFolder(uriInfo.getBaseUri(), guid);
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Retrieve folder by Path
   *
   * @param path the path from the site to the folder
   * @return the folder at the specified path
   */
  @GET
  @Path("/by-path/{folderpath:.+}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Retrieve folder by Path",
      description =
          "Get folder with site name path and folder name.<br/> Simply send a GET request using the"
              + " site name, path to the folder, and folder name in the URL.<br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/folders/by-path/MySite/FolderA/FolderB/MyFolder"
              + " .<br/> <p> To work with Asset folders, replace MySite with Assets in the path,"
              + " for example: http://localhost:9992/Rhythmyx/rest/folders/by-path/Assets/uploads",
      responses = {
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Folder.class)))
      })
  public Folder getFolder(
      @Parameter(description = "The path from the site to the folder.", name = "folderpath")
          @PathParam("folderpath")
          String path) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");

      Matcher m = p.matcher(path);
      String siteName = "";
      String folderName = "";
      String apiPath = "";
      if (m.matches()) {
        siteName = StringUtils.defaultString(m.group(1));
        apiPath = StringUtils.defaultString(m.group(3));
        folderName = StringUtils.defaultString(m.group(5));
      }

      return folderAdaptor.getFolder(uriInfo.getBaseUri(), siteName, apiPath, folderName);
    } catch (FolderNotFoundException e) {
      throw new WebApplicationException(e.getMessage(), 404);
    } catch (BackendException | UnsupportedEncodingException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Update or create the folder
   *
   * @param folder The folder to create or update.
   * @param path the path from the site to the folder
   * @return The updated or created folder representation.
   */
  @PUT
  @Path("/by-path/{folderpath:.+}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Create or update folder below root of site",
      description =
          "Create or update folder using site name, path, and folder name.<br/> Simply send a PUT"
              + " request using the site name, the path to the folder, and folder name in the URL"
              + " along with a JSON payload of the folder.<br/> <b>Note:</b> When sending a PUT"
              + " request do not include the id field. <br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/folders/by-path/MySite/FolderA/FolderB/MyFolder"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Folder.class)))
      })
  public Folder updateFolder(
      @Parameter(description = "The body containing a JSON payload", name = "body") Folder folder,
      @Parameter(description = "The path from the site to the folder.", name = "folderpath")
          @PathParam("folderpath")
          String path) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");

      Matcher m = p.matcher(path);
      String siteName = "";
      String folderName = "";
      if (m.matches()) {
        siteName = StringUtils.defaultString(m.group(1));
        folderName = StringUtils.defaultString(m.group(5));
      }

      String objectName = folder.getName();
      String objectPath = folder.getPath();
      String objectSite = folder.getSiteName();

      if (objectName != null && !objectName.equals(folderName)) {
        throw new LocationMismatchException();
      }

      if (objectSite != null && !objectSite.equals(siteName)) {
        throw new LocationMismatchException();
      }
      folder.setName(folderName);
      folder.setPath(objectPath);
      folder.setSiteName(siteName);

      folder = folderAdaptor.updateFolder(uriInfo.getBaseUri(), folder);

      return folder;
    } catch (BackendException | UnsupportedEncodingException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Restore a recycled item or folder by GUID to its original folder, or to an alternate
   * destination folder when {@code targetFolderPath} is supplied (#9919).
   *
   * @param guid CMS GUID of the recycled item
   * @param targetFolderPath optional live destination folder path; blank restores to the original
   *     parent
   * @return status of the restore
   */
  @PUT
  @Path("/recycle/restore/{guid}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Restore a recycled item or folder by GUID",
      description =
          "PUT the recycled item GUID to restore it to its original parent folder, or pass"
              + " ?targetFolderPath=<live-folder-path> to restore it under that folder instead"
              + " (#9919). Explorer Recycle uses this for Restore. Missing GUID or target folder"
              + " is 404; non-admin callers 403; destination name-in-use 409.",
      responses = {
        @ApiResponse(responseCode = "404", description = "Recycled item or target folder not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to restore"),
        @ApiResponse(
            responseCode = "409",
            description = "Restore conflicts (destination already has that name)"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status restoreRecycledItem(
      @PathParam(value = "guid") String guid,
      @QueryParam("targetFolderPath") String targetFolderPath) {
    try {
      folderAdaptor.restoreRecycledItem(uriInfo.getBaseUri(), guid, targetFolderPath);
      return new Status(200, "Ok");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (NotFoundException nfe) {
      throw nfe;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Permanently empty the Recycling bin.
   *
   * @return status of the empty operation
   */
  @POST
  @Path("/recycle/empty")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Empty the recycle bin",
      description =
          "POST to permanently purge every item in the Recycling bin. Explorer uses this after"
              + " an explicit confirm. Missing Recycling root is 404; non-admin callers 403;"
              + " items that cannot be purged are 409 and must not be treated as success."
              + " An already-empty bin returns 200.",
      responses = {
        @ApiResponse(responseCode = "404", description = "Recycling bin not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to empty the bin"),
        @ApiResponse(
            responseCode = "409",
            description = "Empty conflicts (one or more items could not be purged)"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status emptyRecycleBin() {
    try {
      folderAdaptor.emptyRecycleBin(uriInfo.getBaseUri());
      return new Status(200, "Ok");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (NotFoundException nfe) {
      throw nfe;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Permanently purge one recycled item or folder by GUID. Does not empty the bin.
   *
   * @param guid CMS GUID of the recycled item
   * @return status of the purge
   */
  @DELETE
  @Path("/recycle/{guid}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Permanently purge one recycled item or folder by GUID",
      description =
          "DELETE the recycled item GUID to remove it permanently. Explorer Recycle uses this"
              + " for Purge of the current selection only. Missing GUID is 404; non-admin callers"
              + " 403; in-use or locked is 409. This is not empty-bin.",
      responses = {
        @ApiResponse(responseCode = "404", description = "Recycled item not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to purge"),
        @ApiResponse(
            responseCode = "409",
            description = "Purge conflicts (in use or locked)"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status purgeRecycledItem(@PathParam(value = "guid") String guid) {
    try {
      folderAdaptor.purgeRecycledItem(uriInfo.getBaseUri(), guid);
      return new Status(200, "Ok");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (NotFoundException nfe) {
      throw nfe;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Delete a folder item below root of site
   *
   * @param itempath the path to the item
   * @return status of the delete operation
   */
  @DELETE
  @Path("/item/{itempath:.+}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Delete a folder item below root of site",
      description =
          "Delete a folder item below the first level of the site.<br/> Simple send a DELETE"
              + " request using the site name, path to the folder, and the folder name.<br/><br/>"
              + " Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/folders/item/MySite/FolderA/FolderB/MyFolder/myitem.html"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Item not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to delete"),
        @ApiResponse(
            responseCode = "409",
            description = "Delete conflicts (folder selected, in use, or locked)"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status deleteFolderItem(@PathParam(value = "itempath") String itempath) {
    try {
      itempath = java.net.URLDecoder.decode(itempath, "UTF-8");
      folderAdaptor.deleteFolderItem(uriInfo.getBaseUri(), itempath);
      return new Status(200, "Ok");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (NotFoundException nfe) {
      throw nfe;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException | UnsupportedEncodingException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Delete a folder below root of site
   *
   * @param path the path from the site to the folder
   * @param includeSubFolders boolean to delete subfolders along with the folder
   * @return status of the delete operation
   */
  @DELETE
  @Path("/by-path/{folderpath:.+}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Delete a folder below root of site",
      description =
          "Delete a folder below the first level of the site.<br/> Simple send a DELETE request"
              + " using the site name, path to the folder, and the folder name.<br/> <b>Note:</b>"
              + " If the folder has subfolders then to delete the request must include the"
              + " <b>\"includeSubFolders\" : \"True\"</b> header. <br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/folders/by-path/MySite/FolderA/FolderB/MyFolder"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "500", description = "Error"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status deleteFolder(
      @Parameter(description = "The path from the site to the folder.", name = "folderpath")
          @PathParam("folderpath")
          String path,
      @Parameter(
              description = "Boolean to delete subfolders along with the folder.",
              name = "includeSubFolders")
          @DefaultValue("false")
          @QueryParam("includeSubFolders")
          boolean includeSubFolders) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");

      Matcher m = p.matcher(path);
      String siteName = "";
      String folderName = "";
      String apiPath = "";
      if (m.matches()) {
        siteName = StringUtils.defaultString(m.group(1));
        apiPath = StringUtils.defaultString(m.group(3));
        folderName = StringUtils.defaultString(m.group(5));
      }

      folderAdaptor.deleteFolder(
          uriInfo.getBaseUri(), siteName, apiPath, folderName, includeSubFolders);
      return new Status(200, "Deleted");
    } catch (BackendException | UnsupportedEncodingException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), 500);
    } catch (FolderNotFoundException e) {
      throw new WebApplicationException("Folder not found", 404);
    }
  }

  /**
   * Moves the specified item in the MoveFolderItem request to the target path.
   *
   * @param moveRequest the request containing item and target folder paths
   * @return status of the move operation
   */
  @POST
  @Path("/move/item")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Moves the specified item in the MoveFolderItem request to the target path.  Path should"
              + " include the full path to the item and folder, for example"
              + " /Sites/MySite/MyFolder/MyPage",
      responses = {
        @ApiResponse(
            responseCode = "404",
            description = "Item or destination folder not found"),
        @ApiResponse(
            responseCode = "400",
            description = "Destination path is blank or contains a NUL character"),
        @ApiResponse(responseCode = "403", description = "Not authorized to move"),
        @ApiResponse(
            responseCode = "409",
            description = "Move conflicts with the destination (locked, name in use, etc.)"),
        @ApiResponse(
            responseCode = "200",
            description = "Moved OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status moveFolderItem(MoveFolderItem moveRequest) {
    try {
      rejectMoveDestNul(moveRequest);
      rejectMoveDestBlank(moveRequest);
      folderAdaptor.moveFolderItem(
          uriInfo.getBaseUri(), moveRequest.getItemPath(), moveRequest.getTargetFolderPath());
      return new Status("Moved OK");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Moves the specified Folder in the MoveFolderItem request to the target path.
   *
   * @param moveRequest the request containing source and target folder paths
   * @return status of the move operation
   */
  @POST
  @Path("/move/folder")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Moves the specified Folder in the MoveFolderItem request to the target path.  Path"
              + " should include the full path to the source Folder and Target folder, for example"
              + " /Sites/MySite/MyFolder/MySubFolder",
      responses = {
        @ApiResponse(
            responseCode = "404",
            description = "Source folder or destination folder not found"),
        @ApiResponse(
            responseCode = "400",
            description = "Destination path is blank or contains a NUL character"),
        @ApiResponse(responseCode = "403", description = "Not authorized to move"),
        @ApiResponse(
            responseCode = "409",
            description = "Move conflicts with the destination (locked, name in use, etc.)"),
        @ApiResponse(
            responseCode = "200",
            description = "Moved OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status moveFolder(MoveFolderItem moveRequest) {
    try {
      rejectMoveDestNul(moveRequest);
      rejectMoveDestBlank(moveRequest);
      folderAdaptor.moveFolderItem(
          uriInfo.getBaseUri(), moveRequest.getItemPath(), moveRequest.getTargetFolderPath());
      return new Status("Moved OK");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Copies the specified item in the CopyFolderItemRequest request to the target path.
   *
   * @param request the request containing item and target folder paths
   * @return status of the copy operation
   */
  @POST
  @Path("/copy/item")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Copies the specified item in the CopyFolderItemRequest request to the target path.  Path"
              + " should include the full path to the item and folder, for example"
              + " /Sites/MySite/MyFolder/MyPage",
      responses = {
        @ApiResponse(responseCode = "404", description = "Item or destination folder not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to copy"),
        @ApiResponse(
            responseCode = "200",
            description = "Copied OK",
            content = @Content(schema = @Schema(implementation = Status.class))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Status copyFolderItem(CopyFolderItemRequest request) {
    try {
      if (request == null
          || StringUtils.isBlank(request.getItemPath())
          || StringUtils.isBlank(request.getTargetFolderPath())) {
        throw new WebApplicationException(
            "itemPath and targetFolderPath are required", Response.Status.BAD_REQUEST);
      }
      folderAdaptor.copyFolderItem(
          uriInfo.getBaseUri(), request.getItemPath(), request.getTargetFolderPath());
      return new Status(200, "Copied OK");
    } catch (NotAuthorizedException | FolderNotFoundException | NotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Moves the specified Folder in the CopyFolderItem request to the target path.
   *
   * @param request the request containing source and target folder paths
   * @return status of the copy operation. The Status message carries the
   *     created folder name (server-uniquified when the destination already
   *     held that name, #6255).
   */
  @POST
  @Path("/copy/folder")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Moves the specified Folder in the CopyFolderItem request to the target path.  Path"
              + " should include the full path to the folder, for example /Sites/MySite/MyFolder",
      responses = {
        @ApiResponse(responseCode = "400", description = "Missing item or destination path"),
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to copy"),
        @ApiResponse(responseCode = "409", description = "Destination conflict"),
        @ApiResponse(
            responseCode = "200",
            description =
                "Copied OK; the Status message carries the created folder name "
                    + "(server-uniquified when the destination already held that name, #6255)",
            content = @Content(schema = @Schema(implementation = Status.class))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Status copyFolder(CopyFolderItemRequest request) {
    try {
      if (request == null
          || StringUtils.isBlank(request.getItemPath())
          || StringUtils.isBlank(request.getTargetFolderPath())) {
        throw new WebApplicationException(
            "itemPath and targetFolderPath are required", Response.Status.BAD_REQUEST);
      }
      String createdName =
          folderAdaptor.copyFolder(
              uriInfo.getBaseUri(), request.getItemPath(), request.getTargetFolderPath());
      return new Status(200, createdName);
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (NotFoundException nfe) {
      throw nfe;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      if (isFolderCopyConflict(e)) {
        throw new WebApplicationException(
            e.getMessage() != null ? e.getMessage() : "Folder copy conflict",
            Response.Status.CONFLICT);
      }
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Server folder copy rejects a folder pasted onto itself or into a descendant
   * with {@code PSCmsException} ("Cannot copy a folder …"). That is a conflict,
   * not an internal error (#4750).
   */
  static boolean isFolderCopyConflict(Throwable error) {
    Throwable current = error;
    while (current != null) {
      String message = current.getMessage();
      if (message != null && message.contains("Cannot copy a folder")) {
        return true;
      }
      current = current.getCause();
    }
    return false;
  }

  /**
   * Links an existing item into another folder without cloning it (#8205, parent #4530).
   *
   * <p>The item keeps its existing folder memberships and gains the target folder as an
   * additional parent. Missing item or target is 404; non-admin is 403; an already-linked
   * item is 409.
   */
  @POST
  @Path("/link/item")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Links an existing item into another folder without cloning it",
      description =
          "Posts a MoveFolderItem body (itemPath + targetFolderPath). The item keeps its"
              + " existing folders and gains the target folder as an additional parent.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Missing item or destination path"),
        @ApiResponse(responseCode = "404", description = "Item or destination folder not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to link"),
        @ApiResponse(responseCode = "409", description = "Item is already linked in the folder"),
        @ApiResponse(
            responseCode = "200",
            description = "Linked OK",
            content = @Content(schema = @Schema(implementation = Status.class))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Status linkFolderItem(MoveFolderItem linkRequest) {
    try {
      rejectMoveDestNul(linkRequest);
      rejectMoveDestBlank(linkRequest);
      if (StringUtils.isBlank(linkRequest.getItemPath())) {
        throw new WebApplicationException(
            "itemPath and targetFolderPath are required", Response.Status.BAD_REQUEST);
      }
      folderAdaptor.linkFolderItem(
          uriInfo.getBaseUri(), linkRequest.getItemPath(), linkRequest.getTargetFolderPath());
      return new Status("Linked OK");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Removes an item from one of its folders without recycling it (#8205, parent #4530).
   *
   * <p>Posts a MoveFolderItem body where itemPath is the item and targetFolderPath is the
   * folder to remove it from. The content item itself is preserved. Unlinking the item's
   * last remaining folder is 409; missing item or folder is 404; non-admin is 403.
   */
  @POST
  @Path("/unlink/item")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Removes an item from one of its folders without recycling it",
      description =
          "Posts a MoveFolderItem body (itemPath + targetFolderPath naming the folder to"
              + " remove the item from). The content item itself is preserved.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Missing item or folder path"),
        @ApiResponse(responseCode = "404", description = "Item or folder not found"),
        @ApiResponse(responseCode = "403", description = "Not authorized to unlink"),
        @ApiResponse(responseCode = "409", description = "Cannot unlink the last folder"),
        @ApiResponse(
            responseCode = "200",
            description = "Unlinked OK",
            content = @Content(schema = @Schema(implementation = Status.class))),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Status unlinkFolderItem(MoveFolderItem unlinkRequest) {
    try {
      rejectMoveDestNul(unlinkRequest);
      rejectMoveDestBlank(unlinkRequest);
      if (StringUtils.isBlank(unlinkRequest.getItemPath())) {
        throw new WebApplicationException(
            "itemPath and targetFolderPath are required", Response.Status.BAD_REQUEST);
      }
      folderAdaptor.unlinkFolderItem(
          uriInfo.getBaseUri(), unlinkRequest.getItemPath(), unlinkRequest.getTargetFolderPath());
      return new Status("Unlinked OK");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Create a folder under the given Explorer parent path (#4637).
   *
   * <p>Name must be a single path segment (no {@code /} or {@code \}). Missing parent is 404;
   * non-admin is 403; name already in use is 409.
   */
  @POST
  @Path("/create")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Create a folder under a parent path",
      description =
          "Creates a folder named {@code name} under {@code parentPath}. Finder paths such as"
              + " /Assets/… are accepted. Name must be a single folder segment.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Created OK",
            content = @Content(schema = @Schema(implementation = Folder.class))),
        @ApiResponse(responseCode = "400", description = "Missing parentPath or name"),
        @ApiResponse(responseCode = "403", description = "Not authorized to create"),
        @ApiResponse(responseCode = "404", description = "Parent folder not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Name in use, parent is not a folder, or invalid destination")
      })
  public Folder createFolder(CreateFolderRequest request) {
    try {
      if (request == null
          || StringUtils.isBlank(request.getParentPath())
          || StringUtils.isBlank(request.getName())) {
        throw new WebApplicationException(
            "parentPath and name are required", Response.Status.BAD_REQUEST);
      }
      return folderAdaptor.createFolder(
          uriInfo.getBaseUri(), request.getParentPath().trim(), request.getName().trim());
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Renames a selected page, file, or asset. Folder rename remains {@code POST
   * /rename/{folderPath}/{name}} and pathmanagement {@code renameFolder}.
   */
  @POST
  @Path("/rename/item")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Rename a non-folder item (page, file, or asset)",
      description =
          "Renames the item at itemPath. Folder selections are HTTP 409 — use folder rename."
              + " Finder paths such as /Assets/… are accepted.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Renamed OK",
            content = @Content(schema = @Schema(implementation = Status.class))),
        @ApiResponse(responseCode = "400", description = "Missing itemPath or newName"),
        @ApiResponse(responseCode = "403", description = "Not authorized to rename"),
        @ApiResponse(responseCode = "404", description = "Item not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Folder selected, name in use, or item locked")
      })
  public Status renameFolderItem(RenameFolderItemRequest request) {
    try {
      if (request == null
          || StringUtils.isBlank(request.getItemPath())
          || StringUtils.isBlank(request.getNewName())) {
        throw new WebApplicationException(
            "itemPath and newName are required", Response.Status.BAD_REQUEST);
      }
      folderAdaptor.renameFolderItem(
          uriInfo.getBaseUri(), request.getItemPath().trim(), request.getNewName().trim());
      return new Status(200, "Renamed OK");
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Load listing name, display title, and full metadata for a selected page, file, or asset
   * (#4701, #8113).
   */
  @GET
  @Path("/item-properties/{itemPath:.+}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Get item properties (name / display title / metadata)",
      description =
          "Returns sys_title, displaytitle, and full metadata (content type, workflow/state,"
              + " checkout user, author, dates, size, summary) for the item at itemPath."
              + " Missing optional fields are null. Folders are HTTP 409.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Properties loaded",
            content = @Content(schema = @Schema(implementation = ItemProperties.class))),
        @ApiResponse(responseCode = "400", description = "Missing itemPath"),
        @ApiResponse(responseCode = "403", description = "Not authorized"),
        @ApiResponse(responseCode = "404", description = "Item not found"),
        @ApiResponse(responseCode = "409", description = "Folder selected")
      })
  public ItemProperties getItemProperties(
      @Parameter(description = "Full path to the item", required = true) @PathParam("itemPath")
          String itemPath) {
    try {
      if (StringUtils.isBlank(itemPath)) {
        throw new WebApplicationException("itemPath is required", Response.Status.BAD_REQUEST);
      }
      String path = itemPath.trim();
      if (!path.startsWith("/")) {
        path = "/" + path;
      }
      return folderAdaptor.getItemProperties(uriInfo.getBaseUri(), path);
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Save listing name and optional display title for a selected page, file, or
   * asset (#4701).
   */
  @POST
  @Path("/item-properties")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Save item properties (name / display title)",
      description =
          "Persists sys_title (and displaytitle when supplied) for the item at itemPath."
              + " Folder selections are HTTP 409. Blank name is HTTP 400.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "Saved OK",
            content = @Content(schema = @Schema(implementation = ItemProperties.class))),
        @ApiResponse(responseCode = "400", description = "Missing itemPath or name"),
        @ApiResponse(responseCode = "403", description = "Not authorized"),
        @ApiResponse(responseCode = "404", description = "Item not found"),
        @ApiResponse(
            responseCode = "409",
            description = "Folder selected, name in use, or item locked")
      })
  public ItemProperties saveItemProperties(ItemPropertiesRequest request) {
    try {
      if (request == null
          || StringUtils.isBlank(request.getItemPath())
          || StringUtils.isBlank(request.getName())) {
        throw new WebApplicationException(
            "itemPath and name are required", Response.Status.BAD_REQUEST);
      }
      return folderAdaptor.saveItemProperties(
          uriInfo.getBaseUri(),
          request.getItemPath().trim(),
          request.getName().trim(),
          request.getDisplayTitle());
    } catch (NotAuthorizedException | FolderNotFoundException e) {
      throw e;
    } catch (WebApplicationException e) {
      throw e;
    } catch (BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  /**
   * Rename the specified Folder.
   *
   * @param path the path to the folder
   * @param newName the new name for the folder
   * @return the renamed folder
   */
  @POST
  @Path("/rename/{folderPath:.+}/{name}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Rename the specified Folder.",
      description = "Renames the Folder at the given path.",
      responses = {
        @ApiResponse(responseCode = "404", description = "Folder not found"),
        @ApiResponse(
            responseCode = "200",
            description = "Update OK",
            content = @Content(schema = @Schema(implementation = Folder.class)))
      })
  public Folder renameFolder(
      @PathParam("folderPath") String path, @PathParam("name") String newName) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");

      Matcher m = p.matcher(path);
      String siteName = "";
      String folderName = "";
      String apiPath = "";

      if (m.matches()) {
        siteName = StringUtils.defaultString(m.group(1));
        apiPath = StringUtils.defaultString(m.group(3));
        folderName = StringUtils.defaultString(m.group(5));
      }

      return folderAdaptor.renameFolder(
          uriInfo.getBaseUri(), siteName, apiPath, folderName, newName);
    } catch (UnsupportedEncodingException | BackendException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }
}
