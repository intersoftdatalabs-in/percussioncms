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
package com.percussion.servlets;

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.server.PSServer;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.PSServiceSecurityException;
import com.percussion.services.security.data.PSBackEndRole;
import com.percussion.services.security.data.PSCommunity;
import com.percussion.services.utils.jspel.PSActionPageSupport;
import com.percussion.services.utils.jspel.PSItemUtilities;
import com.percussion.utils.guid.IPSGuid;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Properties;
import org.apache.commons.collections.MultiMap;
import org.apache.commons.lang3.StringUtils;

/**
 * This servlet is now misnamed. A better name would be PSLinkDispatchServlet. However, that would
 * require creating an upgrade plugin to fixup web.xml.
 *
 * <p>Initially, dispatches to 1 or 2 pages, the action panel or active assembly, based on a 'flag'
 * in server.properties. In order to reach the AA page, a site, folder and template must be
 * obtained. If a site is not specified, a chooser page is returned listing all instances of the
 * item in a folder. A hard-coded algorithm attempts to determine a template to use for AA.
 *
 * @author dougrand
 */
public class PSActionPanelServlet extends HttpServlet {
  private static final String RXAP = "RxAP_";

  /**
   * (non-Javadoc)
   *
   * @see jakarta.servlet.http.HttpServlet#service(jakarta.servlet.http.HttpServletRequest,
   *     jakarta.servlet.http.HttpServletResponse)
   */
  @Override
  protected void service(HttpServletRequest request, HttpServletResponse response)
      throws ServletException, IOException {

    // If folder and site are defined, we can just display. Otherwise we
    // need to present a chooser
    HttpSession session = request.getSession(true);
    String contentid = request.getParameter("sys_contentid");
    String folderid = request.getParameter("sys_folderid");
    String siteid = request.getParameter("sys_siteid");
    validateRequestParameters(contentid, folderid, siteid);

    TargetType targetType = getDispatchTargetType();
    int cid = Integer.parseInt(contentid);
    String contextPath = request.getContextPath();
    String returnUrl = buildReturnUrl(request);

    MultiMap siteinfo = PSItemUtilities.getItemSiteInfo(cid);
    Integer fid = parseIntegerOrNull(folderid);
    Long sid = parseLongOrNull(siteid);
    rememberFolderAndSite(session, contentid, fid, sid);

    PSComponentSummary sum = loadComponentSummary(cid);
    if (!hasAccess(request, sum)) {
      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath, cid, null, null, false, true, sum.getName(), returnUrl));
      return;
    }

    PanelTarget panelTarget = resolvePanelTarget(session, contentid, siteinfo, fid, sid);
    String title = sum.getName();

    if (panelTarget.showPanel()) {
      if (targetType == TargetType.ACTIVE_ASSEMBLY
          && panelTarget.siteId() != null
          && panelTarget.folderId() != null) {
        Long templateId =
            PSActionPageSupport.findDefaultTemplateId(sum.getContentTypeId(), panelTarget.siteId());
        if (templateId != null) {
          redirect(response, buildAssemblySpaUrl(contextPath, cid, templateId));
          return;
        }
        // fall thru to default page if template can't be found
      }

      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath,
              cid,
              panelTarget.folderId(),
              panelTarget.siteId(),
              false,
              false,
              title,
              returnUrl));
    } else {
      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath, cid, null, null, true, false, title, returnUrl));
    }
  }

  /**
   * Validates the request's content, folder, and site parameters.
   *
   * @param contentid required numeric content id
   * @param folderid optional numeric folder id
   * @param siteid optional numeric site id
   */
  static void validateRequestParameters(String contentid, String folderid, String siteid) {
    if (StringUtils.isEmpty(contentid) || !StringUtils.isNumeric(contentid))
      throw new IllegalArgumentException("sys_contentid is required and must be numeric");

    if (StringUtils.isNotEmpty(folderid) && !StringUtils.isNumeric(folderid))
      throw new IllegalArgumentException("sys_folderid must be numeric");

    if (StringUtils.isNotEmpty(siteid) && !StringUtils.isNumeric(siteid))
      throw new IllegalArgumentException("sys_siteid must be numeric");
  }

  /**
   * Builds the original request URL including its query string, if any.
   *
   * @param request current request
   * @return the original request URL
   */
  static String buildReturnUrl(HttpServletRequest request) {
    String queryString = request.getQueryString();
    return request.getRequestURI() + (queryString == null ? "" : "?" + queryString);
  }

  /**
   * Parses a folder id parameter.
   *
   * @param folderid optional parameter value
   * @return the parsed id, or {@code null} when blank
   */
  static Integer parseIntegerOrNull(String folderid) {
    return StringUtils.isNotBlank(folderid) ? Integer.valueOf(folderid) : null;
  }

  /**
   * Parses a site id parameter.
   *
   * @param siteid optional parameter value
   * @return the parsed id, or {@code null} when blank
   */
  static Long parseLongOrNull(String siteid) {
    return StringUtils.isNotBlank(siteid) ? Long.valueOf(siteid) : null;
  }

  /**
   * Stores the caller-supplied folder and site ids on the session for later chooser navigation.
   *
   * @param session current session
   * @param contentid content item id as supplied in the request
   * @param fid parsed folder id, or {@code null}
   * @param sid parsed site id, or {@code null}
   */
  static void rememberFolderAndSite(HttpSession session, String contentid, Integer fid, Long sid) {
    if (fid != null) {
      session.setAttribute(RXAP + contentid + "_folderid", fid);
    }
    if (sid != null) {
      session.setAttribute(RXAP + contentid + "_siteid", sid);
    }
  }

  /**
   * Loads the component summary for the requested content id.
   *
   * @param cid content id
   * @return the summary, never {@code null}
   */
  private static PSComponentSummary loadComponentSummary(int cid) {
    IPSCmsObjectMgr cms = PSCmsObjectMgrLocator.getObjectManager();
    PSComponentSummary sum = cms.loadComponentSummary(cid);
    if (sum == null) {
      throw new IllegalArgumentException("Content id " + cid + " references no content item");
    }
    return sum;
  }

  /**
   * Checks whether the current user has a role in the item's community.
   *
   * @param request current request
   * @param sum component summary for the item
   * @return {@code true} when the user holds a community role, {@code false} otherwise
   */
  private static boolean hasAccess(HttpServletRequest request, PSComponentSummary sum) {
    IPSBackEndRoleMgr rmgr = PSRoleMgrLocator.getBackEndRoleManager();
    try {
      PSCommunity com =
          rmgr.loadCommunity(new PSGuid(PSTypeEnum.COMMUNITY_DEF, sum.getCommunityId()));
      for (IPSGuid roleid : com.getRoleAssociations()) {
        PSBackEndRole[] roles = rmgr.loadRoles(new IPSGuid[] {roleid});
        String rolename = roles[0].getNormalizedName();
        if (request.isUserInRole(rolename)) {
          return true;
        }
      }
    } catch (PSServiceSecurityException e) {
      // If we can't load the community, then what? Just assume no access
    }
    return false;
  }

  /**
   * Resolves whether to show the action panel and which folder/site ids to use. If folder and site
   * are defined, we can just display; otherwise we may need to present a chooser.
   *
   * @param session current session, used to recover a prior chooser selection
   * @param contentid content item id as supplied in the request
   * @param siteinfo item site/folder info
   * @param folderId caller-supplied folder id, or {@code null}
   * @param siteId caller-supplied site id, or {@code null}
   * @return the resolved panel target, never {@code null}
   */
  static PanelTarget resolvePanelTarget(
      HttpSession session, String contentid, MultiMap siteinfo, Integer folderId, Long siteId) {
    if (siteinfo.size() == 0) {
      // No folders at all, just do action panel
      return new PanelTarget(true, folderId, siteId);
    }
    if (folderId != null && siteId != null) {
      // We have the info
      return new PanelTarget(true, folderId, siteId);
    }
    if (siteinfo.size() == 1) {
      return resolveSingleSiteTarget(siteinfo, folderId, siteId);
    }
    Integer resolvedFolderId = (Integer) session.getAttribute(RXAP + contentid + "_folderid");
    Long resolvedSiteId = (Long) session.getAttribute(RXAP + contentid + "_siteid");
    return new PanelTarget(resolvedFolderId != null, resolvedFolderId, resolvedSiteId);
  }

  @SuppressWarnings("unchecked")
  private static PanelTarget resolveSingleSiteTarget(
      MultiMap siteinfo, Integer folderId, Long siteId) {
    String sitename = (String) siteinfo.keySet().iterator().next();
    List<String> folders = (List<String>) siteinfo.get(sitename);
    if (folders.size() == 1) {
      Long resolvedSiteId = PSItemUtilities.getSiteIdFromName(sitename);
      Integer resolvedFolderId = PSItemUtilities.getFolderIdFromPath(folders.get(0));
      return new PanelTarget(true, resolvedFolderId, resolvedSiteId);
    }
    if (folderId != null) {
      // One site (or no site) but the folder is specified
      return new PanelTarget(true, folderId, siteId);
    }
    return new PanelTarget(false, folderId, siteId);
  }

  /**
   * Resolved action panel dispatch target.
   *
   * @param showPanel whether to show the action panel instead of the chooser
   * @param folderId resolved folder id, or {@code null}
   * @param siteId resolved site id, or {@code null}
   */
  record PanelTarget(boolean showPanel, Integer folderId, Long siteId) {}

  /**
   * Query-contract URL for the React Action Page. The SPA rewrites {@code entry=actionpage} to
   * {@code /cm/app/actionpage} while the servlet keeps serving {@code /ui/actionpage/panel} for
   * bookmarks and legacy linkback redirects.
   *
   * @param contextPath webapp context path, may be empty
   * @param contentId content item id
   * @param folderId resolved folder id, or {@code null}
   * @param siteId resolved site id, or {@code null}
   * @param choose when {@code true} the React page renders the multi-folder chooser
   * @param noAccess when {@code true} the React page renders the no-access state
   * @param title item title, may be blank
   * @param returnUrl original request URL, may be blank
   * @return context-relative SPA URL, never blank
   */
  static String buildActionPageSpaUrl(
      String contextPath,
      int contentId,
      Integer folderId,
      Long siteId,
      boolean choose,
      boolean noAccess,
      String title,
      String returnUrl) {
    StringBuilder url = new StringBuilder(contextPath == null ? "" : contextPath);
    url.append("/cm/app/spa.jsp?entry=actionpage&contentId=").append(contentId);
    if (folderId != null) {
      url.append("&folderId=").append(folderId);
    }
    if (siteId != null) {
      url.append("&siteId=").append(siteId);
    }
    if (choose) {
      url.append("&choose=true");
    }
    if (noAccess) {
      url.append("&noAccess=true");
    }
    if (StringUtils.isNotBlank(title)) {
      url.append("&title=").append(encode(title));
    }
    if (StringUtils.isNotBlank(returnUrl)) {
      url.append("&returnUrl=").append(encode(returnUrl));
    }
    return url.toString();
  }

  /**
   * Query-contract URL for the chrome-less React Active Assembly window.
   *
   * @param contextPath webapp context path, may be empty
   * @param contentId content item id
   * @param templateId resolved assembly template (variant) id
   * @return context-relative SPA URL, never blank
   */
  static String buildAssemblySpaUrl(String contextPath, int contentId, long templateId) {
    StringBuilder url = new StringBuilder(contextPath == null ? "" : contextPath);
    url.append("/cm/app/spa.jsp?entry=assembly&contentId=").append(contentId);
    url.append("&templateId=").append(templateId);
    return url.toString();
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }

  private static void redirect(HttpServletResponse response, String url) throws IOException {
    response.sendRedirect(response.encodeRedirectURL(url));
  }

  /**
   * Looks up a certain property in server.properties and converts it to the proper enum. If not
   * found, or the value is not recognized, the default type is returned as specified by {@link
   * TargetType#getDefault()}.
   *
   * @return Never <code>null</code>.
   */
  private TargetType getDispatchTargetType() {
    Properties props = PSServer.getServerProps();
    String tmp = props.getProperty("notificationUrlTarget");
    TargetType result = TargetType.findMatch(tmp);
    if (result == null) result = TargetType.getDefault();
    return result;
  }

  /**
   * The types of pages that this dispatcher can process. It is expected that the server properties
   * file will contain a constant known to the containing class with one of the text values below.
   *
   * @author paulhoward
   */
  private enum TargetType {
    /**
     * Launch what is known as the Action Panel - a page that has the menu actions available for a
     * specified item.
     */
    ACTION_PANEL("actionPanel"),

    /** If a default template can be found, redirect to the AA page for that template. */
    ACTIVE_ASSEMBLY("activeAssembly");

    /**
     * The text that represents this enum.
     *
     * @param key Never blank.
     */
    TargetType(String key) {
      if (StringUtils.isBlank(key)) {
        throw new IllegalArgumentException("key cannot be blank");
      }
      mi_key = key.toLowerCase();
    }

    /**
     * @return The text that represents the enum. Never blank.
     */
    public String getKey() {
      return mi_key;
    }

    /**
     * Compare the supplied string against the keys of all known <code>TargetType</code>s.
     *
     * @param key May be <code>null</code> or empty. Case-insensitive.
     * @return <code>null</code> if <code>key</code> is blank or doesn't match any of the keys of
     *     the enums.
     */
    public static TargetType findMatch(String key) {
      TargetType result = null;
      if (StringUtils.isNotBlank(key)) {
        key = key.toLowerCase();
        for (TargetType t : TargetType.values()) {
          if (t.getKey().equals(key)) {
            result = t;
            break;
          }
        }
      }
      return result;
    }

    /**
     * @return One of the values in this enum.
     */
    public static TargetType getDefault() {
      return ACTION_PANEL;
    }

    /** Set in ctor, then never blank or modified. */
    private String mi_key;
  }
}
