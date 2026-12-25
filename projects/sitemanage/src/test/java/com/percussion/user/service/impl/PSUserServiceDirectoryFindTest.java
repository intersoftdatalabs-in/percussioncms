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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.user.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.security.IPSPasswordFilter;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSTypedPrincipal;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSUserLoginDao;
import com.percussion.user.data.PSExternalUser;
import com.percussion.utils.service.IPSUtilityService;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.security.IPSSecurityWs;
import java.util.List;
import javax.security.auth.Subject;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * Regression tests for directory find filtering (issue #9059).
 *
 * <p>When the QA CMS cell is wired to a real LDAP directory with a group
 * provider, {@code PSRoleMgr} adds GROUP principals to each user subject.
 * {@code PSUserService.isUser} previously inspected only the first
 * principal of the unordered principal set, so directory users vanished
 * from {@code GET /external/find/{query}} whenever a group principal
 * iterated first (live-proven against the seeded OpenLDAP sidecar).
 */
class PSUserServiceDirectoryFindTest {

  private Subject subjectOf(String userName, PSTypedPrincipal... principals) {
    Subject subject = new Subject();
    subject.getPublicCredentials().add(userName);
    for (PSTypedPrincipal principal : principals) {
      subject.getPrincipals().add(principal);
    }
    return subject;
  }

  private PSUserService serviceReturning(List<Subject> subjects) throws Exception {
    IPSRoleMgr roleMgr = Mockito.mock(IPSRoleMgr.class);
    Mockito.when(
            roleMgr.findUsers(
                Mockito.anyList(), Mockito.eq("DirectorySet"), Mockito.eq("directorySet"),
                Mockito.isNull(), Mockito.eq(true)))
        .thenReturn(subjects);
    return new PSUserService(
        Mockito.mock(IPSUserLoginDao.class),
        Mockito.mock(IPSPasswordFilter.class),
        Mockito.mock(IPSBackEndRoleMgr.class),
        roleMgr,
        null,
        Mockito.mock(IPSWorkflowService.class),
        Mockito.mock(IPSSecurityWs.class),
        Mockito.mock(IPSContentWs.class),
        Mockito.mock(IPSIdMapper.class),
        Mockito.mock(IPSUtilityService.class),
        Mockito.mock(IPSMetadataService.class));
  }

  @Test
  void findIncludesUserWhoseSubjectAlsoCarriesGroupPrincipals() throws Exception {
    Subject user =
        subjectOf(
            "qa.ldap.user",
            PSTypedPrincipal.createGroup("qa-ldap-users"),
            PSTypedPrincipal.createGroup("qa-ldap-admins"),
            PSTypedPrincipal.createSubject("qa.ldap.user"));

    List<PSExternalUser> found =
        serviceReturning(List.of(user)).findUsersFromDirectoryService("qa.ldap.user");

    assertEquals(1, found.size());
    assertEquals("qa.ldap.user", found.get(0).getName());
  }

  @Test
  void findExcludesSubjectWithOnlyGroupPrincipals() throws Exception {
    Subject groupOnly =
        subjectOf("qa-ldap-users", PSTypedPrincipal.createGroup("qa-ldap-users"));

    List<PSExternalUser> found =
        serviceReturning(List.of(groupOnly)).findUsersFromDirectoryService("qa-ldap-users");

    assertTrue(found.isEmpty());
  }

  @Test
  void findIncludesUserTypedPrincipal() throws Exception {
    Subject user =
        subjectOf(
            "qa.ldap.editor",
            new PSTypedPrincipal(
                "qa.ldap.editor",
                com.percussion.security.IPSTypedPrincipal.PrincipalTypes.USER));

    List<PSExternalUser> found =
        serviceReturning(List.of(user)).findUsersFromDirectoryService("qa.ldap.editor");

    assertEquals(1, found.size());
    assertEquals("qa.ldap.editor", found.get(0).getName());
  }
}
