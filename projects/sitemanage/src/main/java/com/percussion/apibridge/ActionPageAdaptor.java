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

package com.percussion.apibridge;

import com.percussion.cms.objectstore.PSComponentSummary;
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
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.rest.actionpage.ActionPageInfo;
import com.percussion.rest.actionpage.ActionPagePlacement;
import com.percussion.rest.actionpage.IActionPageAdaptor;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.apache.commons.collections.MultiMap;

/**
 * Resolves the React Action Page state from the same CMS services the legacy {@code
 * PSActionPanelServlet} used: community access from the item community's roles, site/folder
 * placements from {@link PSItemUtilities#getItemSiteInfo(int)}, and the default Active Assembly
 * template from {@link PSActionPageSupport}.
 */
@PSSiteManageBean
public class ActionPageAdaptor implements IActionPageAdaptor {

  @FunctionalInterface
  interface ItemSummaryLoader {
    PSComponentSummary load(int contentId);
  }

  @FunctionalInterface
  interface SiteInfoLoader {
    MultiMap load(int contentId);
  }

  @FunctionalInterface
  interface SiteIdLookup {
    Long find(String siteName);
  }

  @FunctionalInterface
  interface FolderIdLookup {
    Integer find(String folderPath);
  }

  @FunctionalInterface
  interface TemplateLookup {
    Long find(long contentTypeId, long siteId);
  }

  @FunctionalInterface
  interface CommunityRoleLoader {
    List<String> load(int communityId);
  }

  @FunctionalInterface
  interface UserRoleSupplier {
    List<String> get();
  }

  private static final String NO_SITE = "*";

  private final ItemSummaryLoader summaries;
  private final SiteInfoLoader siteInfo;
  private final SiteIdLookup siteIds;
  private final FolderIdLookup folderIds;
  private final TemplateLookup templates;
  private final CommunityRoleLoader communityRoles;
  private final UserRoleSupplier userRoles;

  public ActionPageAdaptor() {
    this(
        contentId -> {
          IPSCmsObjectMgr cms = PSCmsObjectMgrLocator.getObjectManager();
          return cms.loadComponentSummary(contentId);
        },
        PSItemUtilities::getItemSiteInfo,
        PSItemUtilities::getSiteIdFromName,
        PSItemUtilities::getFolderIdFromPath,
        PSActionPageSupport::findDefaultTemplateId,
        ActionPageAdaptor::loadCommunityRoleNames,
        PSWebserviceUtils::getUserRoles);
  }

  /** Package-visible for unit tests. */
  ActionPageAdaptor(
      ItemSummaryLoader summaries,
      SiteInfoLoader siteInfo,
      SiteIdLookup siteIds,
      FolderIdLookup folderIds,
      TemplateLookup templates,
      CommunityRoleLoader communityRoles,
      UserRoleSupplier userRoles) {
    this.summaries = summaries;
    this.siteInfo = siteInfo;
    this.siteIds = siteIds;
    this.folderIds = folderIds;
    this.templates = templates;
    this.communityRoles = communityRoles;
    this.userRoles = userRoles;
  }

  @Override
  public ActionPageInfo getItemInfo(int contentId, Long siteId, Integer folderId) {
    PSComponentSummary summary = summaries.load(contentId);
    if (summary == null) {
      return null;
    }
    ActionPageInfo info = new ActionPageInfo();
    info.setContentId(contentId);
    info.setTitle(summary.getName());
    boolean accessible = hasCommunityAccess(summary.getCommunityId());
    info.setAccessible(accessible);
    if (!accessible) {
      // Do not leak placements or templates to a user outside the item community.
      return info;
    }
    info.setPlacements(loadPlacements(contentId));
    if (siteId != null && folderId != null) {
      info.setDefaultTemplateId(templates.find(summary.getContentTypeId(), siteId));
    }
    return info;
  }

  private boolean hasCommunityAccess(int communityId) {
    List<String> held = userRoles.get();
    if (held == null || held.isEmpty()) {
      return false;
    }
    return communityRoles.load(communityId).stream()
        .anyMatch(role -> held.stream().anyMatch(heldRole -> heldRole.equalsIgnoreCase(role)));
  }

  private List<ActionPagePlacement> loadPlacements(int contentId) {
    MultiMap siteMap = siteInfo.load(contentId);
    List<ActionPagePlacement> placements = new ArrayList<>();
    if (siteMap == null) {
      return placements;
    }
    for (Object key : siteMap.keySet()) {
      String siteName = (String) key;
      Long resolvedSiteId = NO_SITE.equals(siteName) ? null : siteIds.find(siteName);
      Collection<?> paths = (Collection<?>) siteMap.get(siteName);
      if (paths == null) {
        continue;
      }
      for (Object rawPath : paths) {
        String folderPath = (String) rawPath;
        placements.add(
            new ActionPagePlacement(
                siteName, resolvedSiteId, folderPath, folderIds.find(folderPath)));
      }
    }
    placements.sort(
        (a, b) -> {
          int bySite = compareNullable(a.getSiteName(), b.getSiteName());
          return bySite != 0 ? bySite : compareNullable(a.getFolderPath(), b.getFolderPath());
        });
    return placements;
  }

  private static int compareNullable(String a, String b) {
    if (a == null) {
      return b == null ? 0 : -1;
    }
    return b == null ? 1 : a.compareTo(b);
  }

  /** Normalized role names of one community; empty when the community cannot be loaded. */
  static List<String> loadCommunityRoleNames(int communityId) {
    IPSBackEndRoleMgr rmgr = PSRoleMgrLocator.getBackEndRoleManager();
    List<String> names = new ArrayList<>();
    try {
      PSCommunity community =
          rmgr.loadCommunity(new PSGuid(PSTypeEnum.COMMUNITY_DEF, communityId));
      for (IPSGuid roleId : community.getRoleAssociations()) {
        PSBackEndRole[] roles = rmgr.loadRoles(new IPSGuid[] {roleId});
        if (roles != null && roles.length > 0 && roles[0].getNormalizedName() != null) {
          names.add(roles[0].getNormalizedName());
        }
      }
    } catch (PSServiceSecurityException e) {
      // Cannot load the community: treat as no matching access, like the legacy servlet.
      return List.of();
    }
    return names;
  }
}
