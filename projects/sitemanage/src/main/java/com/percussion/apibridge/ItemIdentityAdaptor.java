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
import com.percussion.data.PSInternalRequestCallException;
import com.percussion.itemmanagement.data.PSItemUserInfo;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService.PSItemWorkflowServiceException;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.rest.explorer.IItemIdentityAdaptor;
import com.percussion.rest.explorer.ItemIdentity;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.PSSystemException;
import com.percussion.services.system.PSSystemServiceLocator;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.server.PSRequest;
import com.percussion.server.PSUserSession;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.system.utils.PSSiteManageBean;
import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import com.percussion.webservices.PSErrorException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Explorer row visibility identity (#6783 / parent #4530). Resolves the checkout-status token plus
 * numeric content / object / workflow / community ids the shell evaluator needs for Workbench
 * hide-on-match rules — facts that are not on {@code PSPathItem} rows (#6618).
 *
 * <p>Per-item failures (unknown id, unauthorized, or outside the caller's communities)
 * omit that row instead of failing the batch: the client stays permissive for anything
 * missing. Unknown numeric ids surface from the summary loader as {@code PSErrorException}
 * with {@code OBJECT_NOT_FOUND}; that code is omitted exactly like other unknown ids,
 * while any other webservice failure propagates. Only a missing/empty batch is a 400. Unexpected service failures propagate to
 * the resource's HTTP 500 mapping (they must not masquerade as "not found").
 *
 * <p>Assignment type ({@code PSActionVisibilityContext} {@code 1}) is the current user's workflow
 * assignment level resolved through {@link IPSSystemService#getContentAssignmentTypes(List)}
 * (session user/roles/community, mirroring {@code PSAssignmentTypeHelper}); publishable type
 * ({@code 10}) is the workflow state's content-valid flag ({@code PSState#getContentValidValue()},
 * e.g. {@code "y"} / {@code "n"}) via {@link IPSWorkflowHelper#getState(String)}. Both stay {@code
 * null} — permissive client-side — when the item has no workflow/state or resolution fails
 * (#9666, closing the #6618 server follow-on). The {@code PSItemUserInfo} assignment string from
 * the checkout-owner lookup is deliberately not used: {@code CheckoutOwnerInfo} hardcodes {@code
 * "Reader"} there.
 */
@PSSiteManageBean
public class ItemIdentityAdaptor implements IItemIdentityAdaptor {

  private static final Logger log = LogManager.getLogger(ItemIdentityAdaptor.class);

  private final IPSItemWorkflowService workflow;
  private final IPSWorkflowHelper workflowHelper;
  private final IPSSystemService systemService;

  @Autowired
  public ItemIdentityAdaptor(
      IPSItemWorkflowService workflow, IPSWorkflowHelper workflowHelper) {
    // Production: the system service is resolved through its locator at lookup
    // time (peer pattern: ServerConfigAdaptor's default ctor / AssemblyAdaptor).
    this(workflow, workflowHelper, null);
  }

  /** Package-visible for tests; a {@code null} system service falls back to the locator. */
  ItemIdentityAdaptor(
      IPSItemWorkflowService workflow,
      IPSWorkflowHelper workflowHelper,
      IPSSystemService systemService) {
    this.workflow = workflow;
    this.workflowHelper = workflowHelper;
    this.systemService = systemService;
  }

  @Override
  public List<ItemIdentity> lookupBatch(URI baseUri, List<String> ids) {
    if (ids == null || ids.isEmpty()) {
      throw new WebApplicationException("ids are required", Response.Status.BAD_REQUEST);
    }
    List<ItemIdentity> out = new ArrayList<>();
    for (String raw : ids) {
      String id = StringUtils.trimToEmpty(raw);
      if (id.isEmpty()) {
        continue;
      }
      ItemIdentity identity = lookupOne(id);
      if (identity != null) {
        out.add(identity);
      }
    }
    return out;
  }

  private ItemIdentity lookupOne(String id) {
    try {
      PSItemUserInfo owner = workflow.lookupCheckoutOwner(id);
      PSComponentSummary summary = workflowHelper.getComponentSummary(id);
      if (owner == null || summary == null) {
        return null;
      }
      if (!isVisibleToCaller(summary)) {
        log.debug("identity row omitted for id {}: outside caller communities", id);
        return null;
      }
      ItemIdentity identity = new ItemIdentity(id);
      identity.setCheckoutStatus(toCheckoutStatus(owner.getCheckOutUser(), owner.getCurrentUser()));
      identity.setContentTypeId(toPositiveLong(summary.getContentTypeId()));
      identity.setObjectType(toPositiveInt(summary.getObjectType()));
      identity.setWorkflowId(toPositiveInt(summary.getWorkflowAppId()));
      identity.setCommunityId(toPositiveInt(summary.getCommunityId()));
      identity.setAssignmentType(resolveAssignmentType(id, summary));
      identity.setPublishableType(resolvePublishableType(id, summary));
      return identity;
    } catch (PSItemWorkflowServiceException | PSValidationException e) {
      // Unknown id or unauthorized: omit the row, keep the batch permissive.
      log.debug("identity row omitted for id {}: {}", id, e.getMessage());
      return null;
    } catch (NumberFormatException e) {
      // Non-numeric ids never parse as guid/content ids in the summary loader
      // (PSIdMapper.makeGuid), so they are unknown ids: omit like any other
      // unknown row instead of failing the batch with HTTP 500 (#9666 live
      // proof: the spec's unknown-id probe uses a non-numeric id).
      log.debug("identity row omitted for non-numeric id {}: {}", id, e.getMessage());
      return null;
    } catch (PSErrorException e) {
      // Unknown numeric ids surface as OBJECT_NOT_FOUND from the summary
      // loader (getItemSummary throws when the item does not exist, issue
      // #7653): omit the row like any other unknown id, with no ERROR log.
      // Any other webservice failure propagates to the resource's HTTP 500
      // mapping so it never masquerades as "not found".
      if (e.getCode() == WebserviceErrorCodes.OBJECT_NOT_FOUND.numericCode()) {
        log.debug("identity row omitted for unknown id {}: {}", id, e.getMessage());
        return null;
      }
      throw e;
    } catch (RuntimeException e) {
      // Unexpected failure (DB/service outage): must not masquerade as "not found",
      // which would silently fall back to permissive visibility. Propagate so the
      // resource maps it to HTTP 500 (review #6814).
      log.warn("identity lookup failed for id {}", id, e);
      throw e;
    }
  }

  /**
   * Community visibility guard (review #6814, hardened #6852). The summary loaders perform no
   * caller-AuthZ check (raw {@code loadComponentSummary}), so without this gate any authenticated
   * caller could enumerate content-type / workflow / community ids and checkout owners of items
   * outside their communities. Rows outside the caller's session communities are omitted like
   * unknown ids. Non-community-scoped rows (community id {@code <= 0}: folders / all-community)
   * stay visible. Any AuthZ uncertainty fails closed: a missing request or session, or a null or
   * empty community list, omits community-scoped rows unless the session is a verified Admin-role
   * session. Finer folder-ACL parity remains with the row access-band evaluator client-side.
   */
  static boolean isVisibleToCaller(PSComponentSummary summary) {
    int communityId = summary.getCommunityId();
    if (communityId <= 0) {
      return true;
    }
    try {
      PSRequest req = PSSecurityFilter.getCurrentRequest();
      if (req == null || req.getUserSession() == null) {
        // No verifiable caller: omit community-scoped rows (issue #6852).
        log.debug("identity row omitted: no request/session for community {}", communityId);
        return false;
      }
      PSUserSession session = req.getUserSession();
      List<String> communities = session.getUserCommunities(req);
      if (communities != null && !communities.isEmpty()) {
        return communities.contains(String.valueOf(communityId));
      }
      // Null/empty community list: only a verified Admin-role session is
      // unrestricted, otherwise omit (issue #6852).
      return isAdminSession(session);
    } catch (RuntimeException | PSInternalRequestCallException e) {
      // AuthZ uncertainty fails closed: omit rather than disclose (review #6814).
      log.debug("identity community check failed, omitting row: {}", e.getMessage());
      return false;
    }
  }

  /**
   * Explicit unrestricted-session check for the null/empty-community-list branch (#6852).
   * Mirrors the {@code roles.contains("Admin")} gate used by sibling apibridge adaptors; a
   * session whose roles cannot be verified is not unrestricted.
   */
  static boolean isAdminSession(PSUserSession session) {
    if (session == null) {
      return false;
    }
    try {
      List<String> roles = session.getUserRoles();
      return roles != null && roles.contains("Admin");
    } catch (RuntimeException e) {
      log.debug("identity admin-role check failed, omitting row: {}", e.getMessage());
      return false;
    }
  }

  /**
   * Workflow assignment level ({@code PSActionVisibilityContext} {@code 1}) for the current user,
   * as the {@link PSAssignmentTypeEnum#getValue()} the server checker compares hide-on-match
   * ({@code NONE=1}, {@code READER=2}, {@code ASSIGNEE=3}, {@code ADMIN=4}). Null — permissive —
   * when the row has no workflow, the content id does not parse, the system service is
   * unavailable, or resolution fails (e.g. no state in the workflow): an enrichment failure must
   * not fail the whole batch (#9666).
   */
  Integer resolveAssignmentType(String id, PSComponentSummary summary) {
    if (summary == null || summary.getWorkflowAppId() <= 0) {
      return null;
    }
    IPSSystemService service = resolveSystemService();
    if (service == null) {
      return null;
    }
    int contentId = parseContentId(id, summary);
    if (contentId <= 0) {
      return null;
    }
    try {
      // PSLegacyGuid: PSAssignmentTypeHelper casts the guid to PSLegacyGuid
      // (PSSearchHandler builds the same form for the assignment lookup).
      List<PSAssignmentTypeEnum> types =
          service.getContentAssignmentTypes(List.of(new PSLegacyGuid(contentId, 1)));
      if (types == null || types.isEmpty() || types.get(0) == null) {
        return null;
      }
      return types.get(0).getValue();
    } catch (PSSystemException | RuntimeException e) {
      log.debug("identity assignment type unresolved for id {}: {}", id, e.getMessage());
      return null;
    }
  }

  /**
   * Publishable type ({@code PSActionVisibilityContext} {@code 10}): the workflow state's
   * content-valid flag token (e.g. {@code "y"}), mirroring {@code
   * PSActionVisibilityObjectState#getPublishableType()}. Null — permissive — when the row has no
   * workflow/state, the flag is blank, or resolution fails (#9666).
   */
  String resolvePublishableType(String id, PSComponentSummary summary) {
    if (summary == null || summary.getWorkflowAppId() <= 0) {
      return null;
    }
    try {
      PSState state = workflowHelper.getState(id);
      if (state == null) {
        return null;
      }
      String flag = StringUtils.trimToNull(state.getContentValidValue());
      return flag;
    } catch (PSValidationException | RuntimeException e) {
      log.debug("identity publishable type unresolved for id {}: {}", id, e.getMessage());
      return null;
    }
  }

  private IPSSystemService resolveSystemService() {
    if (systemService != null) {
      return systemService;
    }
    try {
      return PSSystemServiceLocator.getSystemService();
    } catch (RuntimeException e) {
      log.debug("identity system service unavailable: {}", e.getMessage());
      return null;
    }
  }

  private static int parseContentId(String id, PSComponentSummary summary) {
    try {
      int parsed = Integer.parseInt(StringUtils.trimToEmpty(id));
      if (parsed > 0) {
        return parsed;
      }
    } catch (NumberFormatException e) {
      // Fall through to the summary content id.
    }
    return summary.getContentId();
  }

  /**
   * Checkout token the shell evaluator compares hide-on-match. Mirrors {@code
   * PSActionVisibilityChecker} checkout-status values ({@code "Checked Out By Me"} /
   * {@code "Checked Out"}); blank when nobody holds the lock.
   */
  static String toCheckoutStatus(String checkoutUser, String currentUser) {
    String lock = StringUtils.trimToEmpty(checkoutUser);
    if (lock.isEmpty()) {
      return "";
    }
    String session = StringUtils.trimToEmpty(currentUser);
    if (!session.isEmpty() && lock.equalsIgnoreCase(session)) {
      return "Checked Out By Me";
    }
    return "Checked Out";
  }

  private static Long toPositiveLong(long value) {
    return value > 0 ? value : null;
  }

  private static Integer toPositiveInt(int value) {
    return value > 0 ? value : null;
  }
}
