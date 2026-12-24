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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeFalse;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSSubject;
import com.percussion.server.PSServer;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Role-directory seam for the SAML ACS callback (#8980): exact backend membership lookup and
 * privileged role/profile writes under the internal request.
 */
@Tag("UnitTest")
class PsSsoSamlRoleDirectoryTest {

  @Test
  void runPrivilegedExecutesTaskWhenServerNotInitialized() {
    assumeFalse(
        PSServer.isInitialized(), "only the uninitialized-server delegation path is unit-testable");
    AtomicBoolean ran = new AtomicBoolean(false);

    PsSsoSamlRoleDirectory.runPrivileged(() -> ran.set(true));

    assertTrue(ran.get(), "task must run directly when the server is not initialized");
  }

  @Test
  void runPrivilegedPropagatesTaskFailures() {
    assumeFalse(PSServer.isInitialized(), "only the uninitialized-server path is unit-testable");

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () ->
                PsSsoSamlRoleDirectory.runPrivileged(
                    () -> {
                      throw new IllegalStateException("role write failed");
                    }));

    assertEquals("role write failed", ex.getMessage());
  }

  @Test
  void rolesForUserUsesExactBackendLookupAndReturnsCopy() {
    IPSBackEndRoleMgr backend = mock(IPSBackEndRoleMgr.class);
    when(backend.getExactRhythmyxRoles("alice", PSSubject.SUBJECT_TYPE_USER))
        .thenReturn(List.of("Admin", "Editor"));
    try (MockedStatic<PSRoleMgrLocator> locator = mockStatic(PSRoleMgrLocator.class)) {
      locator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(backend);
      PsSsoSamlRoleDirectory directory = new PsSsoSamlRoleDirectory();

      assertEquals(List.of("Admin", "Editor"), directory.rolesForUser(" alice "));
      assertEquals(List.of(), directory.rolesForUser("  "));
      verify(backend, never()).getRhythmyxRoles("alice", PSSubject.SUBJECT_TYPE_USER);
    }
  }

  @Test
  void rolesForUserReturnsEmptyForNullBackendResultAndPropagatesFailures() {
    IPSBackEndRoleMgr nullBackend = mock(IPSBackEndRoleMgr.class);
    when(nullBackend.getExactRhythmyxRoles("alice", PSSubject.SUBJECT_TYPE_USER)).thenReturn(null);
    IPSBackEndRoleMgr failing = mock(IPSBackEndRoleMgr.class);
    when(failing.getExactRhythmyxRoles("alice", PSSubject.SUBJECT_TYPE_USER))
        .thenThrow(new IllegalStateException("role store unavailable"));
    try (MockedStatic<PSRoleMgrLocator> locator = mockStatic(PSRoleMgrLocator.class)) {
      locator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(nullBackend);
      assertTrue(new PsSsoSamlRoleDirectory().rolesForUser("alice").isEmpty());

      locator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(failing);
      IllegalStateException ex =
          assertThrows(
              IllegalStateException.class,
              () -> new PsSsoSamlRoleDirectory().rolesForUser("alice"));
      assertEquals("role store unavailable", ex.getMessage());
    }
  }

  @Test
  void allRolesReturnsDefinedRolesOrEmptyWhenUnavailable() {
    IPSRoleMgr roleMgr = mock(IPSRoleMgr.class);
    when(roleMgr.getDefinedRoles()).thenReturn(List.of("Admin", "Editor"));
    IPSRoleMgr nullRoles = mock(IPSRoleMgr.class);
    when(nullRoles.getDefinedRoles()).thenReturn(null);
    try (MockedStatic<PSRoleMgrLocator> locator = mockStatic(PSRoleMgrLocator.class)) {
      locator.when(PSRoleMgrLocator::getRoleManager).thenReturn(roleMgr);
      assertEquals(List.of("Admin", "Editor"), new PsSsoSamlRoleDirectory().allRoles());

      locator.when(PSRoleMgrLocator::getRoleManager).thenReturn(nullRoles);
      assertTrue(new PsSsoSamlRoleDirectory().allRoles().isEmpty());
    }
  }

  @Test
  void profileAndRoleWritesDelegateToBackEndRoleManager() {
    assumeFalse(PSServer.isInitialized(), "only the uninitialized-server path is unit-testable");
    IPSBackEndRoleMgr backend = mock(IPSBackEndRoleMgr.class);
    try (MockedStatic<PSRoleMgrLocator> locator = mockStatic(PSRoleMgrLocator.class)) {
      locator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(backend);
      PsSsoSamlRoleDirectory directory = new PsSsoSamlRoleDirectory();

      directory.setUserRoles("alice", List.of("Editor", "Viewer"));
      directory.setUserEmail("alice", "alice@example.com");
      directory.setUserDisplayName("alice", "Alice Example");

      verify(backend)
          .setRhythmyxRoles(eq("alice"), eq(PSSubject.SUBJECT_TYPE_USER), eq(List.of("Editor", "Viewer")));
      verify(backend).setSubjectEmail("alice", "alice@example.com");
      verify(backend)
          .setSubjectAttribute(
              "alice", PsSsoSamlRoleDirectory.DISPLAY_NAME_ATTRIBUTE, "Alice Example");
    }
  }

}
