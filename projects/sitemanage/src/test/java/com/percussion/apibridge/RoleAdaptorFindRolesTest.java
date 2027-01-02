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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.roles.Role;
import com.percussion.role.data.PSRole;
import com.percussion.role.service.impl.PSRoleService;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.data.PSStringWrapper;
import com.percussion.webservices.security.IPSSecurityDesignWs;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * #9867: {@code RoleAdaptor.findRoles} must filter defined roles by the wild-card pattern
 * (SQL-LIKE, case-insensitive, {@code *} alias for {@code %}) instead of ignoring it.
 */
@Tag("UnitTest")
class RoleAdaptorFindRolesTest {

  private static final List<String> DEFINED = List.of("Admin", "Author", "Editor", "Designer");

  private PSRoleService roleService;
  private RoleAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    roleService = mock(PSRoleService.class);
    IPSRoleMgr roleMgr = mock(IPSRoleMgr.class);
    when(roleMgr.getDefinedRoles()).thenReturn(DEFINED);
    when(roleService.getRoleMgr()).thenReturn(roleMgr);
    when(roleService.find(any(PSStringWrapper.class)))
        .thenAnswer(
            invocation -> {
              PSStringWrapper wrapper = invocation.getArgument(0);
              PSRole stored = new PSRole();
              stored.setName(wrapper.getValue());
              return stored;
            });
    adaptor =
        new RoleAdaptor(
            roleService,
            mock(IPSSecurityDesignWs.class),
            mock(IPSWorkflowService.class),
            () -> true);
  }

  private static List<String> names(List<Role> roles) {
    return roles.stream().map(Role::getName).toList();
  }

  @Test
  void allMatchPatternsReturnFullCatalog() throws Exception {
    for (String pattern : new String[] {"%", "*", null, "  "}) {
      assertEquals(DEFINED, names(adaptor.findRoles(null, pattern)), "pattern=" + pattern);
    }
  }

  @Test
  void prefixPatternFiltersBeforeLoading() throws Exception {
    assertEquals(List.of("Admin", "Author"), names(adaptor.findRoles(null, "A%")));

    ArgumentCaptor<PSStringWrapper> captor = ArgumentCaptor.forClass(PSStringWrapper.class);
    verify(roleService, times(2)).find(captor.capture());
    assertEquals(
        List.of("Admin", "Author"),
        captor.getAllValues().stream().map(PSStringWrapper::getValue).toList());
  }

  @Test
  void containsPatternIsCaseInsensitive() throws Exception {
    assertEquals(List.of("Author"), names(adaptor.findRoles(null, "%THOR%")));
    assertEquals(List.of("Author"), names(adaptor.findRoles(null, "a*thor")));
  }

  @Test
  void underscoreMatchesExactlyOneCharacter() throws Exception {
    assertEquals(List.of("Author"), names(adaptor.findRoles(null, "Auth_r")));
    assertEquals(List.of("Editor"), names(adaptor.findRoles(null, "Ed_tor")));
    assertTrue(adaptor.findRoles(null, "Auth_").isEmpty());
  }

  @Test
  void exactNameAndNoMatch() throws Exception {
    assertEquals(List.of("Editor"), names(adaptor.findRoles(null, "Editor")));
    assertEquals(List.of("Editor"), names(adaptor.findRoles(null, "editor%")));
    assertTrue(adaptor.findRoles(null, "Missing").isEmpty());
  }

  /**
   * #9894 round-2 (codex P2): a defined role name may itself contain {@code %} (DB-loaded names
   * are not validated on the find path). The pattern's {@code %} is a wildcard and must be handled
   * before literal equality, or {@code %Team} wrongly fails to match {@code %SubTeam}.
   */
  @Test
  void percentInRoleNameDoesNotShortCircuitWildcard() {
    // Reported case (roleName, pattern) and its neighbours.
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "%Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "%TEAM"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "*Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "%%Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "%Team%"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "%Sub%"));
    // '%' in the pattern still matches the empty sequence and any prefix.
    assertTrue(RoleAdaptor.roleNameMatchesPattern("Team", "%Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%Team", "%Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("X%Team", "%Team"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%%SubTeam", "%Team"));
    // Suffix must still be anchored at the end; no other wildcards are introduced.
    assertFalse(RoleAdaptor.roleNameMatchesPattern("%SubTeamX", "%Team"));
    assertFalse(RoleAdaptor.roleNameMatchesPattern("%SubTea", "%Team"));
    assertFalse(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "A%"));
    assertFalse(RoleAdaptor.roleNameMatchesPattern("", "%Team"));
    // '_' still matches exactly one character, including a literal '%' in the name.
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "_SubTeam"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("%", "_"));
    assertFalse(RoleAdaptor.roleNameMatchesPattern("%SubTeam", "_Team"));
  }

  @Test
  void findRolesFiltersPercentContainingDefinedRoles() throws Exception {
    PSRoleService percentService = mock(PSRoleService.class);
    IPSRoleMgr percentMgr = mock(IPSRoleMgr.class);
    when(percentMgr.getDefinedRoles()).thenReturn(List.of("%SubTeam", "Team", "%Other"));
    when(percentService.getRoleMgr()).thenReturn(percentMgr);
    when(percentService.find(any(PSStringWrapper.class)))
        .thenAnswer(
            invocation -> {
              PSStringWrapper wrapper = invocation.getArgument(0);
              PSRole stored = new PSRole();
              stored.setName(wrapper.getValue());
              return stored;
            });
    RoleAdaptor percentAdaptor =
        new RoleAdaptor(
            percentService,
            mock(IPSSecurityDesignWs.class),
            mock(IPSWorkflowService.class),
            () -> true);

    assertEquals(List.of("%SubTeam", "Team"), names(percentAdaptor.findRoles(null, "%Team")));
  }

  @Test
  void matcherEdges() {
    assertTrue(RoleAdaptor.roleNameMatchesPattern("Editor", "Editor%"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("Editor", "%Editor"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("Editor", "E%r"));
    assertTrue(RoleAdaptor.roleNameMatchesPattern("", "%"));
    assertTrue(!RoleAdaptor.roleNameMatchesPattern("Editor", "Edit"));
    assertTrue(!RoleAdaptor.roleNameMatchesPattern(null, "%"));
  }
}
