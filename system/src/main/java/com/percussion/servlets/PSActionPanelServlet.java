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

    if (StringUtils.isEmpty(contentid) || !StringUtils.isNumeric(contentid))
      throw new IllegalArgumentException("sys_contentid is required and must be numeric");

    if (StringUtils.isNotEmpty(folderid) && !StringUtils.isNumeric(folderid))
      throw new IllegalArgumentException("sys_folderid must be numeric");

    if (StringUtils.isNotEmpty(siteid) && !StringUtils.isNumeric(siteid))
      throw new IllegalArgumentException("sys_siteid must be numeric");

    TargetType targetType = getDispatchTargetType();
    int cid = Integer.parseInt(contentid);
    String contextPath = request.getContextPath();
    String returnUrl =
        request.getRequestURI()
            + (request.getQueryString() == null ? "" : "?" + request.getQueryString());

    MultiMap siteinfo = PSItemUtilities.getItemSiteInfo(cid);
    boolean showpanel = false;
    Integer fid = StringUtils.isNotBlank(folderid) ? Integer.valueOf(folderid) : null;
    Long sid = StringUtils.isNotBlank(siteid) ? Long.valueOf(siteid) : null;

    if (fid != null) {
      session.setAttribute(RXAP + contentid + "_folderid", fid);
    }
    if (sid != null) {
      session.setAttribute(RXAP + contentid + "_siteid", sid);
    }

    IPSCmsObjectMgr cms = PSCmsObjectMgrLocator.getObjectManager();
    PSComponentSummary sum = cms.loadComponentSummary(cid);
    if (sum == null) {
      throw new IllegalArgumentException("Content id " + cid + " references no content item");
    }
    // Check access
    boolean accessible = false;
    IPSBackEndRoleMgr rmgr = PSRoleMgrLocator.getBackEndRoleManager();
    try {
      PSCommunity com =
          rmgr.loadCommunity(new PSGuid(PSTypeEnum.COMMUNITY_DEF, sum.getCommunityId()));
      for (IPSGuid roleid : com.getRoleAssociations()) {
        PSBackEndRole[] roles = rmgr.loadRoles(new IPSGuid[] {roleid});
        String rolename = roles[0].getNormalizedName();
        if (request.isUserInRole(rolename)) {
          accessible = true;
          break;
        }
      }
    } catch (PSServiceSecurityException e) {
      // If we can't load the community, then what? Just assume no access
    }

    if (!accessible) {
      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath, cid, null, null, false, true, sum.getName(), returnUrl));
      return;
    }

    String title = sum.getName();

    if (siteinfo.size() == 0) {
      // No folders at all, just do action panel
      showpanel = true;
    } else if (fid != null && sid != null) {
      // We have the info
      showpanel = true;
    } else {
      if (siteinfo.size() == 1) {
        String sitename = (String) siteinfo.keySet().iterator().next();
        List<String> folders = (List<String>) siteinfo.get(sitename);
        if (folders.size() == 1) {
          sid = PSItemUtilities.getSiteIdFromName(sitename);
          fid = PSItemUtilities.getFolderIdFromPath(folders.get(0));
          showpanel = true;
        } else if (fid != null) {
          // One site (or no site) but the folder is specified
          showpanel = true;
        }
      } else {
        fid = (Integer) session.getAttribute(RXAP + contentid + "_folderid");
        sid = (Long) session.getAttribute(RXAP + contentid + "_siteid");

        showpanel = fid != null;
      }
    }

    if (showpanel) {
      if (targetType == TargetType.ACTIVE_ASSEMBLY && sid != null && fid != null) {
        Long templateId =
            PSActionPageSupport.findDefaultTemplateId(sum.getContentTypeId(), sid);
        if (templateId != null) {
          redirect(response, buildAssemblySpaUrl(contextPath, cid, templateId));
          return;
        }
        // fall thru to default page if template can't be found
      }

      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath, cid, fid, sid, false, false, title, returnUrl));
    } else {
      redirect(
          response,
          buildActionPageSpaUrl(
              contextPath, cid, null, null, true, false, title, returnUrl));
    }
  }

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
