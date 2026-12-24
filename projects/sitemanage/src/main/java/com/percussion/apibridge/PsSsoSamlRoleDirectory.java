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
import com.percussion.security.PSThreadRequestUtils;
import com.percussion.server.PSServer;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.utils.request.PSRequestInfo;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/**
 * Production {@link SsoSamlRoleDirectory} over the Rhythmyx backend role manager (#8980).
 *
 * <p>Membership uses the backend exact subject-name lookup ({@link
 * com.percussion.services.security.IPSBackEndRoleMgr#getExactRhythmyxRoles(String, int)}), never
 * the SQL LIKE/string-substring catalog queries: those would let a user name such as {@code adm}
 * inherit {@code Admin} or wildcard role names match sibling roles.
 */
final class PsSsoSamlRoleDirectory implements SsoSamlRoleDirectory {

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
    // Use the exact subject-name lookup: getRoleMembers(role)/getRhythmyxRoles use SQL LIKE
    // patterns, so wildcard/substring matches (for example '_' or substring usernames) could
    // otherwise grant roles the user does not actually hold.
    List<String> roles =
        PSRoleMgrLocator.getBackEndRoleManager()
            .getExactRhythmyxRoles(userName.trim(), PSSubject.SUBJECT_TYPE_USER);
    return roles == null ? List.of() : new ArrayList<>(roles);
  }

  @Override
  public void setUserRoles(String userName, Collection<String> roles) {
    // Role-configuration writes ACL-check for an authenticated server-config
    // editor (PSBackEndRoleMgr.getRoleConfig -> checkCanEditServerConfig);
    // the SAML ACS callback runs before any CMS subject exists, so the write
    // must run on the internal request (same pattern as the OIDC flow).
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
   * caller's request info afterwards.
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
