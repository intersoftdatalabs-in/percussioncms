/*
 * Copyright 1999-2023 Percussion Software, Inc.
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

package com.percussion.rest.pages;

import com.percussion.error.PSExceptionUtils;
import com.percussion.rest.Status;
import com.percussion.rest.assets.PSCSVStreamingOutput;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.LocationMismatchException;
import com.percussion.rest.util.APIUtilities;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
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
import jakarta.ws.rs.core.Response.ResponseBuilder;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.io.UnsupportedEncodingException;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

@PSSiteManageBean(value = "restPagesResource")
@Path("/pages")
@XmlRootElement
@Tag(name = "Pages", description = "Page Operations")
public class PagesResource {

  private static final Logger log = LogManager.getLogger(PagesResource.class);

  @Autowired private IPageAdaptor pageAdaptor;

  @Context private UriInfo uriInfo;

  private Pattern p = Pattern.compile("^\\/?([^\\/]+)(\\/(.*?))??(\\/([^\\/]+))?$");

  @GET
  @Path("{id}")
  @Produces({MediaType.APPLICATION_JSON})
  public Page getPageById(@PathParam("id") String id) {
    try {
      return pageAdaptor.getPage(uriInfo.getBaseUri(), id);
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  @GET
  @Path("/by-path/{pagepath:.+}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Retrieve page by site, path, and pagename",
      description =
          "Get page with site name, path, and page name.<br/> Simply send a GET request using the"
              + " site name, path to the page, and page name in the URL.<br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/pages/by-path/MySite/FolderA/FolderB/MyPage ."
              + "<br/>",
      responses = {
        @ApiResponse(responseCode = "404", description = "Page not found"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Page.class)))
      })
  public Page getPage(
      @Parameter(description = "The path from the site to the page.", name = "pagepath")
          @PathParam("pagepath")
          String path) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {

      path = java.net.URLDecoder.decode(path, "UTF-8");
    } catch (UnsupportedEncodingException e) {
      // UTF-8 always supported
    }

    Matcher m = p.matcher(normalizePath(path));
    String siteName = "";
    String pageName = "";
    String apiPath = "";
    if (m.matches()) {
      siteName = StringUtils.defaultString(m.group(1));
      apiPath = StringUtils.defaultString(m.group(3));
      pageName = StringUtils.defaultString(m.group(5));
    }
    try {
      return pageAdaptor.getPage(uriInfo.getBaseUri(), siteName, apiPath, pageName);
    } catch (BackendException | PSDataServiceException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Update or create the page
   *
   * @param page The Page to create or update.
   * @return The updated or created folder representation.
   */
  @PUT
  @Path("/by-path/{pagepath:.+}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Create or Update page by site page and pagename",
      description =
          "Create or Update page using site name, path, and page name.<br/> Simply send a PUT"
              + " request using the site name, the path to the page, and page name in the URL along"
              + " with a JSON payload of the page.<br/> <b>Note:</b> When creating a new Page do"
              + " not include the id field. The template and page name can not be changed with this"
              + " method.  See the rename and change-template resources.<br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/pages/by-path/MySite/FolderA/FolderB/MyPage"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Page not found"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Page.class)))
      })
  public Page updatePage(
      @Parameter(description = "The body containing a JSON payload", name = "body") Page page,
      @Parameter(description = "The path from the site to the page.", name = "pagepath")
          @PathParam("pagepath")
          String path) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");
    } catch (UnsupportedEncodingException e) {
      // UTF-8 always supported
    }

    Matcher m = p.matcher(normalizePath(path));
    String siteName = "";
    String pageName = "";
    String apiPath = "";
    if (m.matches()) {
      siteName = StringUtils.defaultString(m.group(1));
      apiPath = StringUtils.defaultString(m.group(3));
      pageName = StringUtils.defaultString(m.group(5));
    }

    String objectName = page.getName();
    String objectPath = page.getFolderPath();
    String objectSite = page.getSiteName();

    if (pageName == null || (objectName != null && !objectName.equals(pageName))) {
      throw new LocationMismatchException();
    }
    if (objectPath != null && !objectPath.equals(apiPath)) {
      throw new LocationMismatchException();
    }
    if (siteName == null || (objectSite != null && !objectSite.equals(siteName))) {
      throw new LocationMismatchException();
    }
    page.setName(pageName);
    page.setFolderPath(apiPath);
    page.setSiteName(siteName);
    try {
      page = pageAdaptor.updatePage(uriInfo.getBaseUri(), page);
    } catch (BackendException | PSDataServiceException e) {
      throw new WebApplicationException(e);
    }

    return page;
  }

  /**
   * Returns the page's layout (body regions) and style (head) overrides for an author who can edit
   * the page. Unlike {@code GET /pages/{id}} / {@code GET /pages/by-path/{pagepath}}, which stay
   * administrator-only, this scoped operation authorizes page edit assignment (assignee/admin) so
   * regular percPage authors can load the Layout/Style panels.
   */
  @GET
  @Path("{id}/layout-style-overrides")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Get author-authorized page layout and style overrides",
      description =
          "Returns the page's body regions and head content for a caller with page edit"
              + " permission (assignee/admin workflow assignment). The full"
              + " Page GET/PUT resources remain administrator-only; this scoped contract and its"
              + " PUT companion are gated by page edit assignment and checkout ownership. Locked"
              + " template regions are reported with editable=false.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Invalid page id or request."),
        @ApiResponse(
            responseCode = "403",
            description = "Caller does not have page edit permission."),
        @ApiResponse(responseCode = "404", description = "Page not found."),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PageLayoutStyleOverrides.class)))
      })
  public PageLayoutStyleOverrides getPageLayoutStyleOverrides(
      @Parameter(description = "The page id.", name = "id") @PathParam("id") String id) {
    try {
      return pageAdaptor.getPageLayoutStyleOverrides(uriInfo.getBaseUri(), id);
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Saves page-level layout (body regions) and style (head) overrides for an author who can edit
   * the page.
   */
  @PUT
  @Path("{id}/layout-style-overrides")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Save author-authorized page layout and style overrides",
      description =
          "Applies only the submitted body regions and head content to the current page"
              + " document; all other page metadata is preserved. The caller must have page edit"
              + " permission (assignee/admin) and must not conflict with another user's checkout"
              + "(HTTP 409). Locked template regions are re-enforced server-side and never"
              + " modified. At least one of body or head must be present; null leaves that portion"
              + " unchanged and an empty head clears the page head content.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Override payload is missing or empty."),
        @ApiResponse(
            responseCode = "403",
            description = "Caller does not have page edit permission."),
        @ApiResponse(responseCode = "404", description = "Page not found."),
        @ApiResponse(
            responseCode = "409",
            description = "Page is checked out by another user or body id mismatches the path."),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = PageLayoutStyleOverrides.class)))
      })
  public PageLayoutStyleOverrides updatePageLayoutStyleOverrides(
      @Parameter(description = "The page id.", name = "id") @PathParam("id") String id,
      @Parameter(description = "The body containing a JSON payload", name = "body")
          PageLayoutStyleOverrides overrides) {
    if (overrides == null || (overrides.getBody() == null && overrides.getHead() == null)) {
      throw new WebApplicationException(
          "At least one of body or head is required for page layout/style overrides.",
          Response.Status.BAD_REQUEST);
    }
    if (StringUtils.isNotEmpty(overrides.getId()) && !overrides.getId().equals(id)) {
      throw new LocationMismatchException();
    }
    try {
      return pageAdaptor.updatePageLayoutStyleOverrides(uriInfo.getBaseUri(), id, overrides);
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Promotes a page widget's local asset to a shared asset (Spec 998 Phase 4 / #8969, gap G1).
   * Authorized by page edit assignment (assignee/admin) like the layout/style override contract,
   * not the administrator-only full-page PUT.
   */
  @POST
  @Path("{id}/widgets/{widgetId}/asset/promote")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Promote a page widget local asset to a shared asset",
      description =
          "Copies the widget's local asset to the requested shared name/folder and re-points"
              + " the widget relationship at the shared copy. The caller must have page edit"
              + " permission (assignee/admin) and must not conflict with another user's"
              + " checkout (HTTP 409). The widget must currently carry a local asset and no"
              + " shared asset may already exist at the target path.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Invalid page/widget id or payload."),
        @ApiResponse(
            responseCode = "403",
            description = "Caller does not have page edit permission."),
        @ApiResponse(responseCode = "404", description = "Page, widget or asset not found."),
        @ApiResponse(
            responseCode = "409",
            description =
                "Page is checked out by another user, the asset is not local, or a shared"
                    + " asset already exists at the target path."),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = WidgetAssetScopeChange.class)))
      })
  public WidgetAssetScopeChange promotePageWidgetAsset(
      @Parameter(description = "The page id.", name = "id") @PathParam("id") String id,
      @Parameter(description = "The widget instance id.", name = "widgetId")
          @PathParam("widgetId")
          String widgetId,
      @Parameter(description = "The body containing a JSON payload", name = "body")
          WidgetAssetPromoteRequest request) {
    if (request == null
        || StringUtils.isBlank(request.getWidgetType())
        || StringUtils.isBlank(request.getName())
        || StringUtils.isBlank(request.getFolderPath())) {
      throw new WebApplicationException(
          "widgetType, name and folderPath are required to promote a widget asset.",
          Response.Status.BAD_REQUEST);
    }
    try {
      return pageAdaptor.promotePageWidgetAsset(uriInfo.getBaseUri(), id, widgetId, request);
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Detaches a page widget's shared asset to a new local asset (Spec 998 Phase 4 / #8969, gap
   * G2). The shared original is left untouched for every other referencing page.
   */
  @POST
  @Path("{id}/widgets/{widgetId}/asset/detach")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Detach a page widget shared asset to a local asset",
      description =
          "Copies the widget's shared asset to a new local asset and re-points only this"
              + " widget's relationship at the copy. The caller must have page edit permission"
              + " (assignee/admin) and must not conflict with another user's checkout"
              + " (HTTP 409). The widget must currently carry a shared asset; the shared"
              + " original is not modified.",
      responses = {
        @ApiResponse(responseCode = "400", description = "Invalid page/widget id or payload."),
        @ApiResponse(
            responseCode = "403",
            description = "Caller does not have page edit permission."),
        @ApiResponse(responseCode = "404", description = "Page, widget or asset not found."),
        @ApiResponse(
            responseCode = "409",
            description =
                "Page is checked out by another user or the asset is not shared."),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = WidgetAssetScopeChange.class)))
      })
  public WidgetAssetScopeChange detachPageWidgetAsset(
      @Parameter(description = "The page id.", name = "id") @PathParam("id") String id,
      @Parameter(description = "The widget instance id.", name = "widgetId")
          @PathParam("widgetId")
          String widgetId,
      @Parameter(description = "The body containing a JSON payload", name = "body")
          WidgetAssetDetachRequest request) {
    if (request == null || StringUtils.isBlank(request.getWidgetType())) {
      throw new WebApplicationException(
          "widgetType is required to detach a widget asset.", Response.Status.BAD_REQUEST);
    }
    try {
      return pageAdaptor.detachPageWidgetAsset(
          uriInfo.getBaseUri(), id, widgetId, request.getWidgetType());
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Returns cross-page usage/impact for a page widget's asset (Spec 998 Phase 4 / #8969, gap
   * G6) so the visual editor can warn before editing a shared asset used elsewhere.
   */
  @GET
  @Path("{id}/widgets/{widgetId}/asset/usage")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Get usage/impact of a page widget asset",
      description =
          "Returns the pages and templates referencing the widget's asset (its site impact)."
              + " The caller must have page edit permission (assignee/admin).",
      responses = {
        @ApiResponse(responseCode = "400", description = "Invalid page/widget id."),
        @ApiResponse(
            responseCode = "403",
            description = "Caller does not have page edit permission."),
        @ApiResponse(responseCode = "404", description = "Page, widget or asset not found."),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = WidgetAssetUsage.class)))
      })
  public WidgetAssetUsage getPageWidgetAssetUsage(
      @Parameter(description = "The page id.", name = "id") @PathParam("id") String id,
      @Parameter(description = "The widget instance id.", name = "widgetId")
          @PathParam("widgetId")
          String widgetId) {
    try {
      return pageAdaptor.getPageWidgetAssetUsage(uriInfo.getBaseUri(), id, widgetId);
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Rename a Page
   *
   * @param path The Page to move.
   * @param name The new name
   * @return The updated Page
   */
  @POST
  @Path("/rename/{pagepath:.+}/{name}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Rename a page.",
      description =
          "Rename a page to a new a new name using site name, path, and page name.<br/> Simply send"
              + " a POST request using the site name, the path to the page, and current page name,"
              + " and the New name<br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/pages/rename/MySite/FolderA/FolderB/MyPage/NewName"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Page not found"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Page.class)))
      })
  public Page renamePage(
      @Parameter(description = "The path from the site to the page.", name = "pagepath")
          @PathParam("pagepath")
          String path,
      @Parameter(description = "The new name for the Page", name = "name") @PathParam("name")
          String name) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");
    } catch (UnsupportedEncodingException e) {
      // UTF-8 always supported
    }

    Matcher m = p.matcher(normalizePath(path));
    String siteName = "";
    String pageName = "";
    String apiPath = "";
    if (m.matches()) {
      siteName = StringUtils.defaultString(m.group(1));
      apiPath = StringUtils.defaultString(m.group(3));
      pageName = StringUtils.defaultString(m.group(5));
    }

    try {
      return pageAdaptor.renamePage(uriInfo.getBaseUri(), siteName, apiPath, pageName, name);
    } catch (BackendException | PSDataServiceException e) {
      throw new WebApplicationException(e);
    }
  }

  @DELETE
  @Path("/by-path/{pagepath:.+}")
  @Consumes(MediaType.APPLICATION_JSON)
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Delete page by site, path and pagename",
      description =
          "Delete a page below the site.<br/> Simple send a DELETE request using the site name,"
              + " path from the site to the page, and the page name.<br/> Example URL:"
              + " http://localhost:9992/Rhythmyx/rest/pages/by-path/MySite/FolderA/FolderB/MyPage"
              + " .",
      responses = {
        @ApiResponse(responseCode = "404", description = "Page not found"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status deletePage(
      @Parameter(description = "The path for the page.", name = "pagepath") @PathParam("pagepath")
          String path) {
    // Path param should be url decoded by default.  CXF jars interacting when running in cm1
    try {
      path = java.net.URLDecoder.decode(path, "UTF-8");
    } catch (UnsupportedEncodingException e) {
      // UTF-8 always supported
    }

    Matcher m = p.matcher(normalizePath(path));
    String siteName = "";
    String pageName = "";
    String apiPath = "";
    if (m.matches()) {
      siteName = StringUtils.defaultString(m.group(1));
      apiPath = StringUtils.defaultString(m.group(3));
      pageName = StringUtils.defaultString(m.group(5));
    }

    try {
      pageAdaptor.deletePage(uriInfo.getBaseUri(), siteName, apiPath, pageName);
    } catch (BackendException e) {
      throw new WebApplicationException();
    }
    return new Status("Deleted");
  }

  public IPageAdaptor getPageAdaptor() {
    return pageAdaptor;
  }

  public void setPageAdaptor(IPageAdaptor pageAdaptor) {
    this.pageAdaptor = pageAdaptor;
  }

  @POST
  @Path("/approve-all/{folderPath:.+}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Approves every Page on the system that are not in an Archive state and that live in the"
              + " specified folder.",
      description =
          "Example /Passing the root folder will result in all Pages being approved.  Will override"
              + " any checkout status and approve the Pages as the method caller.",
      responses = {
        @ApiResponse(responseCode = "500", description = "An unexpected exception occurred."),
        @ApiResponse(
            responseCode = "200",
            description = "Update OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status approveAllPages(@PathParam("folderPath") String folderPath) {
    Status status = new Status("OK");

    try {
      int ctr = pageAdaptor.approveAllPages(uriInfo.getBaseUri(), folderPath);
      status.setMessage("Approved " + ctr + " Pages");
      return status;
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  @POST
  @Path("/submit-all/{folderPath:.+}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary =
          "Submits every Page on the system that live in the specified folder to the Review state",
      description =
          "Example /Passing the root folder will result in all Pages being Submitted.  Will"
              + " override any checkout status and Submit the Pages as the method caller.",
      responses = {
        @ApiResponse(responseCode = "500", description = "An unexpected exception occurred."),
        @ApiResponse(
            responseCode = "200",
            description = "Update OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status submitAllPages(@PathParam("folderPath") String folderPath) {
    try {
      Status status = new Status("OK");

      int ctr = pageAdaptor.submitForReviewAllPages(uriInfo.getBaseUri(), folderPath);
      status.setMessage("Submitted " + ctr + " Pages");
      return status;
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  @POST
  @Path("/archive-all/{folderPath:.+}")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Archives every Page on the system that live in the specified folder.",
      description =
          "Example /Passing the root folder will result in all Pages being Archived.  Will override"
              + " any checkout status and Archives the Pages as the method caller.",
      responses = {
        @ApiResponse(responseCode = "500", description = "An unexpected exception occurred."),
        @ApiResponse(
            responseCode = "200",
            description = "Update OK",
            content = @Content(schema = @Schema(implementation = Status.class)))
      })
  public Status archiveAllPages(@PathParam("folderPath") String folderPath) {
    try {
      Status status = new Status("OK");

      int ctr = pageAdaptor.archiveAllPages(uriInfo.getBaseUri(), folderPath);
      status.setMessage("Archived " + ctr + " Pages");
      return status;
    } catch (BackendException e) {
      throw new WebApplicationException(e);
    }
  }

  @POST
  @Path("/change-template")
  @Produces(MediaType.APPLICATION_JSON)
  @Operation(
      summary = "Change the template for the posted page.",
      responses = {
        @ApiResponse(responseCode = "500", description = "An unexpected exception occurred."),
        @ApiResponse(
            responseCode = "200",
            description = "Update OK",
            content = @Content(schema = @Schema(implementation = Page.class)))
      })
  public Page changePageTemplate(Page p) {
    try {
      return pageAdaptor.changePageTemplate(uriInfo.getBaseUri(), p);
    } catch (BackendException e) {
      throw new WebApplicationException();
    }
  }

  @GET
  @Path("/reports/all-pages/{siteFolderPath:.+}")
  @Produces({MediaType.APPLICATION_OCTET_STREAM})
  @Operation(
      summary = "Returns a report in CSV format listing all Pages in the system.",
      responses = {
        @ApiResponse(responseCode = "404", description = "Path not found"),
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content = @Content(schema = @Schema(implementation = Response.class)))
      })
  public Response allPagesReport(@PathParam("siteFolderPath") String sitePath) {
    PSCSVStreamingOutput out = null;
    List<String> rows = null;

    try {
      rows = pageAdaptor.allPagesReport(uriInfo.getBaseUri(), sitePath);
      out = new PSCSVStreamingOutput(rows);

    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      return Response.serverError().build();
    }

    ResponseBuilder r = Response.ok(out);

    r.header("Content-Type", "application/csv");
    r.header(
        "Content-Disposition",
        "attachment; filename=" + APIUtilities.getReportFileName("all-pages", "csv"));

    return r.build();
  }

  /**
   * Normalizes a page-by-path argument so clients may pass CMS folder-tree paths.
   *
   * <p>Behavior (in order):
   *
   * <ol>
   *   <li>Treat {@code null} as empty.
   *   <li>Strip <em>all</em> leading {@code /} characters (so {@code //Sites/...} and {@code
   *       /Sites/...} are equivalent).
   *   <li>If the path then starts with the CMS sites-root folder name {@code Sites/}
   *       (case-sensitive, matching the folder-tree root), strip that single prefix once.
   * </ol>
   *
   * <p><b>Contract notes:</b> The leading {@code Sites/} segment is the CMS folder-tree root, not a
   * site name. A site that is itself named {@code Sites} is addressed as {@code
   * Sites/Sites/...&lt;page&gt;} after the root prefix is removed once. Lowercase {@code sites/} is
   * not treated as the CMS root (case-sensitive by design).
   *
   * @param path raw path param (may be URL-decoded already)
   * @return path suitable for the site/folder/page regex matcher
   */
  private String normalizePath(String path) {
    if (path == null) {
      return "";
    }
    String temp = path;
    // Collapse any number of leading slashes (covers //Sites/ from original #894 coverage).
    while (temp.startsWith("/")) {
      temp = temp.substring(1);
    }
    // CMS folder-tree root only (case-sensitive). Strip once so site named "Sites" remains
    // addressable as Sites/<rest-of-path> after this step.
    if (temp.startsWith("Sites/")) {
      temp = temp.substring(6);
    }
    return temp;
  }
}
