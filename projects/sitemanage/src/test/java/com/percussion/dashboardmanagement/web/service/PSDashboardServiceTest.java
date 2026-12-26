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
package com.percussion.dashboardmanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.percussion.dashboardmanagement.data.PSDashboard;
import com.percussion.dashboardmanagement.data.PSGadget;
import com.percussion.dashboardmanagement.service.IPSDashboardDataService;
import com.percussion.dashboardmanagement.service.impl.PSDashboardService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.utils.request.PSRequestInfo;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSDashboardService} (issue #9129; replaces the legacy REST-harness
 * test that was disabled because the REST client was no longer used). Load returns the persisted
 * dashboard for the current user and falls back to the seeded default dashboard when none exists;
 * save stamps the current user id and translates data-service failures into a 500 response.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSDashboardServiceTest {

  @Mock private IPSDashboardDataService dashboardDataService;

  private PSDashboardService dashboardService;

  @BeforeEach
  void setUp() {
    dashboardService = new PSDashboardService(dashboardDataService);
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "alice");
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void loadReturnsStoredDashboard() throws Exception {
    PSDashboard stored = new PSDashboard();
    stored.setId("alice");
    when(dashboardDataService.find("alice")).thenReturn(stored);

    assertSame(stored, dashboardService.load());
  }

  @Test
  void loadReturnsDefaultDashboardWhenNoneStored() throws Exception {
    when(dashboardDataService.find("alice")).thenThrow(new PSDataServiceException("not found"));

    PSDashboard dashboard = dashboardService.load();

    assertNotNull(dashboard);
    assertEquals("alice", dashboard.getId());
    assertNotNull(dashboard.getDashboardConfiguration());
    assertEquals(5, dashboard.getGadgets().size());
    PSGadget first = dashboard.getGadgets().get(0);
    assertEquals("http://www.labpixies.com/campaigns/todo/todo.xml", first.getUrl());
    assertEquals(123, first.getInstanceId());
    assertEquals(0, first.getCol());
    assertEquals(0, first.getRow());
    PSGadget last = dashboard.getGadgets().get(4);
    assertEquals("http://www.google.com/ig/modules/horoscope.xml", last.getUrl());
    assertEquals(567, last.getInstanceId());
    assertEquals(1, last.getCol());
    assertEquals(1, last.getRow());
  }

  @Test
  void saveStampsCurrentUserAndDelegates() throws Exception {
    PSDashboard submitted = new PSDashboard();
    PSDashboard saved = new PSDashboard();
    saved.setId("alice");
    when(dashboardDataService.save(any(PSDashboard.class))).thenReturn(saved);

    PSDashboard result = dashboardService.save(submitted);

    assertSame(saved, result);
    assertEquals("alice", submitted.getId());
  }

  @Test
  void saveWrapsDataServiceFailureAsInternalServerError() throws Exception {
    when(dashboardDataService.save(any(PSDashboard.class)))
        .thenThrow(new PSDataServiceException("save failed"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> dashboardService.save(new PSDashboard()));

    assertEquals(500, thrown.getResponse().getStatus());
  }
}
