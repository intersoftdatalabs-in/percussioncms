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
package com.percussion.role.web.service;

import static com.percussion.role.service.IPSRoleService.HOMEPAGE_TYPE_DASHBOARD;
import static com.percussion.role.service.IPSRoleService.HOMEPAGE_TYPE_EDITOR;
import static com.percussion.role.service.IPSRoleService.HOMEPAGE_TYPE_EXPLORER;
import static com.percussion.role.service.IPSRoleService.HOMEPAGE_TYPE_HOME;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSSubject;
import com.percussion.metadata.data.PSMetadata;
import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.role.data.PSRole;
import com.percussion.role.service.impl.PSRoleService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.data.PSStringWrapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.service.IPSUserService;
import com.percussion.user.service.IPSUserService.PSNoCurrentUserException;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the disabled placeholder never exercised the role REST service. Restored
 * as hermetic Mockito tests of {@link PSRoleService}: available-user filtering, current-user
 * homepage resolution (override / role metadata / fallbacks), role-name lookup validation, and
 * delete-user validation.
 */
class PSRoleServiceRestTest {

  private IPSUserService userService;
  private IPSBackEndRoleMgr backEndRoleMgr;
  private IPSWorkflowService workflowService;
  private IPSMetadataService metadataService;
  private IPSRoleMgr roleMgr;
  private PSRoleService roleService;

  @BeforeEach
  void setUp() {
    userService = mock(IPSUserService.class);
    backEndRoleMgr = mock(IPSBackEndRoleMgr.class);
    workflowService = mock(IPSWorkflowService.class);
    metadataService = mock(IPSMetadataService.class);
    roleMgr = mock(IPSRoleMgr.class);
    roleService =
        new PSRoleService(userService, backEndRoleMgr, workflowService, metadataService, roleMgr);
  }

  private static PSCurrentUser currentUser(String name, List<String> roles) {
    var user = new PSUser();
    user.setName(name);
    user.setRoles(roles);
    return new PSCurrentUser(user);
  }

  @Test
  void getAvailableUsers_filtersOutExistingRoleMembers() throws Exception {
    var allUsers = new PSUserList();
    allUsers.setUsers(List.of("Admin", "Author", "Editor"));
    when(userService.getUsers()).thenReturn(allUsers);
    var role = new PSRole();
    role.setName("AuthorRole");
    role.setUsers(List.of("Author"));

    PSUserList available = roleService.getAvailableUsers(role);

    assertEquals(List.of("Admin", "Editor"), available.getUsers());
  }

  @Test
  void getAvailableUsers_nullRole_throwsValidationException() {
    assertThrows(PSValidationException.class, () -> roleService.getAvailableUsers(null));
  }

  @Test
  void getUserHomepage_userOverrideWinsOverRoleMetadata() throws Exception {
    when(userService.getCurrentUser()).thenReturn(currentUser("Admin", List.of(HOMEPAGE_TYPE_EDITOR)));
    when(userService.getHomepageOverride("Admin")).thenReturn("editor");

    assertEquals(HOMEPAGE_TYPE_EDITOR, roleService.getUserHomepage());
  }

  @Test
  void getUserHomepage_noOverride_usesRoleStoredHomepage() throws Exception {
    when(userService.getCurrentUser()).thenReturn(currentUser("Admin", List.of(HOMEPAGE_TYPE_EDITOR)));
    when(userService.getHomepageOverride("Admin")).thenReturn(null);
    when(metadataService.find(anyString()))
        .thenReturn(new PSMetadata("perc.user.homepage.Editor", HOMEPAGE_TYPE_DASHBOARD));

    assertEquals(HOMEPAGE_TYPE_DASHBOARD, roleService.getUserHomepage());
  }

  @Test
  void getUserHomepage_invalidOverride_fallsBackToRoleHomepage() throws Exception {
    when(userService.getCurrentUser()).thenReturn(currentUser("Admin", List.of(HOMEPAGE_TYPE_EDITOR)));
    when(userService.getHomepageOverride("Admin")).thenReturn("not-a-real-landing");
    when(metadataService.find(anyString()))
        .thenReturn(new PSMetadata("perc.user.homepage.Editor", HOMEPAGE_TYPE_EXPLORER));

    assertEquals(HOMEPAGE_TYPE_EXPLORER, roleService.getUserHomepage());
  }

  @Test
  void getUserHomepage_noCurrentUser_returnsHome() throws Exception {
    when(userService.getCurrentUser()).thenThrow(new PSNoCurrentUserException("not signed in"));

    assertEquals(HOMEPAGE_TYPE_HOME, roleService.getUserHomepage());
  }

  @Test
  void getUserHomepage_noRoles_returnsHome() throws Exception {
    when(userService.getCurrentUser()).thenReturn(currentUser("Admin", List.of()));
    when(userService.getHomepageOverride("Admin")).thenReturn(null);

    assertEquals(HOMEPAGE_TYPE_HOME, roleService.getUserHomepage());
  }

  @Test
  void find_missingRole_throwsValidationException() {
    when(backEndRoleMgr.getRhythmyxRoles()).thenReturn(new ArrayList<>(List.of("Admin")));

    assertThrows(
        PSValidationException.class,
        () -> roleService.find(new PSStringWrapper("MissingRole")));
  }

  @Test
  void validateDeleteUsersFromRole_noSingleRoleUsers_doesNotThrow() {
    when(backEndRoleMgr.getRhythmyxRoles("Alice", PSSubject.SUBJECT_TYPE_USER))
        .thenReturn(new ArrayList<>(List.of("Default", "Author")));
    var userList = new PSUserList();
    userList.setUsers(List.of("Alice"));

    assertDoesNotThrow(() -> roleService.validateDeleteUsersFromRole(userList));
  }

  @Test
  void validateDeleteUsersFromRole_singleRoleUser_throwsValidationException() {
    when(backEndRoleMgr.getRhythmyxRoles("Alice", PSSubject.SUBJECT_TYPE_USER))
        .thenReturn(new ArrayList<>(List.of("Author")));
    var userList = new PSUserList();
    userList.setUsers(List.of("Alice"));

    assertThrows(
        PSValidationException.class, () -> roleService.validateDeleteUsersFromRole(userList));
  }

  @Test
  void validateDeleteUsersFromRole_nullList_throwsValidationException() {
    assertThrows(
        PSValidationException.class, () -> roleService.validateDeleteUsersFromRole(null));
  }
}
