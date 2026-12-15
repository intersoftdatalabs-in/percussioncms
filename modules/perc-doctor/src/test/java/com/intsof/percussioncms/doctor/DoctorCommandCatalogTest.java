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
package com.intsof.percussioncms.doctor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class DoctorCommandCatalogTest {

  @Test
  void catalogExposesDiagnosticsCleanupsAndPermissions() {
    var names = DoctorCommandCatalog.commands().stream().map(c -> c.name()).toList();
    assertTrue(names.contains("diagnose"));
    assertTrue(names.contains("check-config"));
    assertTrue(names.contains("check-logs"));
    assertTrue(names.contains("clean-heap-dumps"));
    assertTrue(names.contains("clean-install-backups"));
    assertTrue(names.contains("clean-logs"));
    assertTrue(names.contains("clean-temp"));
    assertTrue(names.contains("fix-permissions"));
    assertTrue(names.contains("check-consistency"));
  }

  @Test
  void mutatingFlagDistinguishesReadOnlyCommands() {
    assertFalse(DoctorCommandCatalog.find("diagnose").orElseThrow().mutating());
    assertFalse(DoctorCommandCatalog.find("check-config").orElseThrow().mutating());
    assertFalse(DoctorCommandCatalog.find("check-logs").orElseThrow().mutating());
    assertTrue(DoctorCommandCatalog.find("clean-temp").orElseThrow().mutating());
    assertTrue(DoctorCommandCatalog.find("fix-permissions").orElseThrow().mutating());
  }

  @Test
  void aliasesResolveToCanonicalCommands() {
    assertEquals("diagnose", DoctorCommandCatalog.canonicalName("health"));
    assertEquals("check-logs", DoctorCommandCatalog.canonicalName("check-startup-logs"));
    assertEquals("clean-logs", DoctorCommandCatalog.canonicalName("  Clean-Logs "));
    assertTrue(DoctorCommandCatalog.find("health").isPresent());
    assertTrue(DoctorCommandCatalog.find("check-startup-logs").isPresent());
    assertTrue(DoctorCommandCatalog.find("nope").isEmpty());
    assertTrue(DoctorCommandCatalog.find("").isEmpty());
    assertTrue(DoctorCommandCatalog.find(null).isEmpty());
  }
}
