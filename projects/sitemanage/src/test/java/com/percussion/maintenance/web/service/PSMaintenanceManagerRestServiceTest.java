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
package com.percussion.maintenance.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.maintenance.service.IPSMaintenanceManager;
import com.percussion.maintenance.service.impl.PSMaintenanceManagerRestService;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.request.PSRequestInfo;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSMaintenanceManagerRestService} (issue #9129): server status is 200
 * while idle and 409 while work is in progress; process status reports failures as 409 unless an
 * admin clears them, in which case a non-admin or anonymous caller receives 403.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSMaintenanceManagerRestServiceTest {

  @Mock private IPSMaintenanceManager maintMgr;
  @Mock private IPSUserService userService;

  private PSMaintenanceManagerRestService restService;

  @BeforeEach
  void setUp() {
    restService = new PSMaintenanceManagerRestService(maintMgr, userService);
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<>());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void serverStatusIsOkWhenNoWorkInProgress() {
    when(maintMgr.isWorkInProgress()).thenReturn(false);

    assertEquals(200, restService.getServerStatus().getStatus());
  }

  @Test
  void serverStatusIsConflictWhenWorkInProgress() {
    when(maintMgr.isWorkInProgress()).thenReturn(true);

    assertEquals(409, restService.getServerStatus().getStatus());
  }

  @Test
  void processStatusIsOkWhenNoFailures() {
    when(maintMgr.hasFailures()).thenReturn(false);

    Response response = restService.getMaintStatus(false);

    assertEquals(200, response.getStatus());
    verify(maintMgr, never()).clearFailures();
    verifyNoInteractions(userService);
  }

  @Test
  void processStatusIsConflictWhenFailuresNotCleared() {
    when(maintMgr.hasFailures()).thenReturn(true);

    Response response = restService.getMaintStatus(false);

    assertEquals(409, response.getStatus());
    verify(maintMgr, never()).clearFailures();
    verifyNoInteractions(userService);
  }

  @Test
  void clearErrorsAsAdminClearsFailuresAndReturnsOk() {
    when(maintMgr.hasFailures()).thenReturn(true);
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "admin");
    when(userService.isAdminUser("admin")).thenReturn(true);

    Response response = restService.getMaintStatus(true);

    assertEquals(200, response.getStatus());
    verify(maintMgr).clearFailures();
  }

  @Test
  void clearErrorsAsNonAdminIsForbidden() {
    when(maintMgr.hasFailures()).thenReturn(true);
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "editor");
    when(userService.isAdminUser("editor")).thenReturn(false);

    Response response = restService.getMaintStatus(true);

    assertEquals(403, response.getStatus());
    verify(maintMgr, never()).clearFailures();
  }

  @Test
  void clearErrorsWithoutUserIsForbidden() {
    when(maintMgr.hasFailures()).thenReturn(true);

    Response response = restService.getMaintStatus(true);

    assertEquals(403, response.getStatus());
    verifyNoInteractions(userService);
    verify(maintMgr, never()).clearFailures();
  }
}
