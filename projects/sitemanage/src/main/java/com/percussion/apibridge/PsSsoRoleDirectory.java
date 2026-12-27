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

import com.percussion.design.objectstore.PSSubject;
import com.percussion.security.IPSTypedPrincipal;
import com.percussion.security.PSSecurityCatalogException;
import com.percussion.security.PSThreadRequestUtils;
import com.percussion.server.PSServer;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.utils.request.PSRequestInfo;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Production {@link SsoRoleDirectory} over the Rhythmyx backend role manager (#8979).
 *
 * <p>Membership is verified with {@link IPSRoleMgr#getRoleMembers(String)} and an exact
 * case-insensitive name comparison because the backend "get roles for subject" APIs match subject
 * names by SQL LIKE substring; relying on those would let a mapped user name such as {@code adm}
 * inherit {@code Admin}.
 */
final class PsSsoRoleDirectory implements SsoRoleDirectory {

  static final String DISPLAY_NAME_ATTRIBUTE = "sys_displayName";

  @Override
  public List<String> allRoles() {
    IPSRoleMgr roleMgr = PSRoleMgrLocator.getRoleManager();
    List<String> defined = roleMgr.getDefinedRoles();
    return defined == null ? List.of() : new ArrayList<>(defined);
  }

  @Override
  public List<String> rolesForUser(String userName) {
    if (StringUtils.isBlank(userName)) {
      return List.of();
    }
    String target = userName.trim();
    IPSRoleMgr roleMgr = PSRoleMgrLocator.getRoleManager();
    List<String> roles = new ArrayList<>();
    for (String role : allRoles()) {
      if (StringUtils.isBlank(role)) {
        continue;
      }
      Set<IPSTypedPrincipal> members;
      try {
        members = roleMgr.getRoleMembers(role);
      } catch (PSSecurityCatalogException e) {
        throw new IllegalStateException("CMS role catalog lookup failed", e);
      }
      if (members == null) {
        continue;
      }
      for (IPSTypedPrincipal member : members) {
        if (member == null || member.getName() == null) {
          continue;
        }
        if (IPSTypedPrincipal.PrincipalTypes.GROUP.equals(member.getPrincipalType())) {
          continue;
        }
        if (member.getName().equalsIgnoreCase(target)) {
          roles.add(role);
          break;
        }
      }
    }
    return roles;
  }

  @Override
  public void setUserRoles(String userName, Collection<String> roles) {
    // Role-configuration writes ACL-check for an authenticated server-config
    // editor (PSBackEndRoleMgr.getRoleConfig -> checkCanEditServerConfig);
    // the SSO callback runs before any CMS subject exists, so the write must
    // run on the internal request — same pattern as
    // PSAccountSecurityService.runPrivilegedRoleUpdate for recovery flows.
    runPrivileged(
        () ->
            PSRoleMgrLocator.getBackEndRoleManager()
                .setRhythmyxRoles(
                    userName,
                    PSSubject.SUBJECT_TYPE_USER,
                    roles == null ? List.of() : roles));
  }

  @Override
  public void setUserEmail(String userName, String email) {
    runPrivileged(
        () -> PSRoleMgrLocator.getBackEndRoleManager().setSubjectEmail(userName, email));
  }

  @Override
  public void setUserDisplayName(String userName, String displayName) {
    runPrivileged(
        () ->
            PSRoleMgrLocator.getBackEndRoleManager()
                .setSubjectAttribute(userName, DISPLAY_NAME_ATTRIBUTE, displayName));
  }

  /**
   * Run a role-configuration write on the internal (rxserver) request context, restoring the
   * caller's request info afterwards. Mirrors {@code
   * PSAccountSecurityService.runPrivilegedRoleUpdate}.
   */
  static void runPrivileged(Runnable task) {
    if (!PSServer.isInitialized()) {
      task.run();
      return;
    }
    boolean wasInited = PSRequestInfo.isInited();
    PSThreadRequestUtils.changeToInternalRequest(true);
    try {
      task.run();
    } finally {
      PSThreadRequestUtils.restoreOriginalRequest();
      if (!wasInited) {
        PSRequestInfo.resetRequestInfo();
      }
    }
  }
}
