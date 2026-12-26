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
package com.percussion.monitor.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSMonitorService} (issue #9129): the registry validates designators,
 * registers each monitor once with its name/designator stats, and lazily registers unknown
 * designators on lookup. Test monitors use unique designators and are removed from the shared
 * static registry after each test.
 */
@Tag("UnitTest")
class PSMonitorServiceTest {

  private static final String NAME_STAT = "name";
  private static final String DESIGNATOR_STAT = "designator";
  private static final String STATUS_STAT = "status";
  private static final String MESSAGE_STAT = "message";

  private final List<String> registered = new ArrayList<>();

  @AfterEach
  void removeTestMonitors() throws Exception {
    Field monitorsField = PSMonitorService.class.getDeclaredField("monitors");
    monitorsField.setAccessible(true);
    @SuppressWarnings("unchecked")
    Map<String, PSMonitor> monitors = (Map<String, PSMonitor>) monitorsField.get(null);
    for (String designator : registered) {
      monitors.remove(designator);
      PSMonitorService.getMonitorDesignators().designator.remove(designator);
    }
  }

  private String register(String suffix, String name) {
    String designator = "ut9129-" + suffix + "-" + System.nanoTime();
    registered.add(designator);
    return designator;
  }

  @Test
  void registerMonitorRejectsNullDesignator() {
    assertThrows(IllegalArgumentException.class, () -> PSMonitorService.registerMonitor(null, "x"));
  }

  @Test
  void registerMonitorRejectsAllDesignatorCaseInsensitively() {
    assertThrows(
        IllegalArgumentException.class, () -> PSMonitorService.registerMonitor("all", "x"));
    assertThrows(
        IllegalArgumentException.class, () -> PSMonitorService.registerMonitor("ALL", "x"));
  }

  @Test
  void registerMonitorStoresNameAndDesignatorStats() {
    String designator = register("alpha", "Alpha Monitor");

    IPSMonitor monitor = PSMonitorService.registerMonitor(designator, "Alpha Monitor");

    assertNotNull(monitor);
    assertEquals("Alpha Monitor", monitor.getStats().getEntries().get(NAME_STAT));
    assertEquals(designator, monitor.getStats().getEntries().get(DESIGNATOR_STAT));
    assertEquals("No information available", monitor.getStats().getEntries().get(MESSAGE_STAT));
    assertTrue(PSMonitorService.getMonitorDesignators().designator.contains(designator));
  }

  @Test
  void registerMonitorIsIdempotent() {
    String designator = register("idempotent", "Idempotent Monitor");

    IPSMonitor first = PSMonitorService.registerMonitor(designator, "Idempotent Monitor");
    IPSMonitor second = PSMonitorService.registerMonitor(designator, "Renamed Monitor");

    assertSame(first, second);
    assertEquals("Idempotent Monitor", second.getStats().getEntries().get(NAME_STAT));
  }

  @Test
  void getMonitorReturnsRegisteredMonitor() {
    String designator = register("lookup", "Lookup Monitor");
    IPSMonitor registeredMonitor = PSMonitorService.registerMonitor(designator, "Lookup Monitor");

    assertSame(registeredMonitor, PSMonitorService.getMonitor(designator));
  }

  @Test
  void getMonitorRegistersUnknownDesignatorWithDefaultName() {
    String designator = register("unknown", "unused");

    IPSMonitor monitor = PSMonitorService.getMonitor(designator);

    assertNotNull(monitor);
    assertEquals("No Name Available", monitor.getStats().getEntries().get(NAME_STAT));
    assertEquals(designator, monitor.getStats().getEntries().get(DESIGNATOR_STAT));
    assertTrue(PSMonitorService.getMonitorDesignators().designator.contains(designator));
  }

  @Test
  void getMonitorsIncludesRegisteredMonitor() {
    String designator = register("list", "Listed Monitor");
    PSMonitorService.registerMonitor(designator, "Listed Monitor");

    PSMonitorList list = PSMonitorService.getMonitors();

    assertTrue(
        list.monitor.stream()
            .anyMatch(m -> designator.equals(m.getStats().getEntries().get(DESIGNATOR_STAT))));
  }

  @Test
  void monitorStatsCanBeUpdated() {
    String designator = register("stats", "Stats Monitor");
    IPSMonitor monitor = PSMonitorService.registerMonitor(designator, "Stats Monitor");

    monitor.setStatus("OK");
    monitor.setMessage("healthy");

    assertEquals("OK", monitor.getStats().getEntries().get(STATUS_STAT));
    assertEquals("healthy", monitor.getStats().getEntries().get(MESSAGE_STAT));
    assertFalse(monitor.getStats().getEntries().isEmpty());
  }
}
