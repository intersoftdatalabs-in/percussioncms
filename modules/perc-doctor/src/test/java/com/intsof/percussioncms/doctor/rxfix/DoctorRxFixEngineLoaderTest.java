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
package com.intsof.percussioncms.doctor.rxfix;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class DoctorRxFixEngineLoaderTest {

  @AfterEach
  void clearProperty() {
    System.clearProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY);
  }

  @Test
  void propertyOverrideLoadsEngine() {
    System.setProperty(
        DoctorRxFixEngineLoader.ENGINE_PROPERTY, StubEngine.class.getName());
    DoctorRxFixEngine engine = DoctorRxFixEngineLoader.load();
    assertEquals("Stub Fix", engine.listFixes().get(0).getFixName());
  }

  @Test
  void unknownOverrideClassFailsWithClassName() {
    System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, "com.example.MissingEngine");
    IllegalStateException ex =
        assertThrows(IllegalStateException.class, DoctorRxFixEngineLoader::load);
    assertTrue(ex.getMessage().contains("com.example.MissingEngine"));
  }

  @Test
  void classNotImplementingEngineFails() {
    System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, String.class.getName());
    IllegalStateException ex =
        assertThrows(IllegalStateException.class, DoctorRxFixEngineLoader::load);
    assertTrue(ex.getMessage().contains("does not implement DoctorRxFixEngine"));
  }

  @Test
  void missingEngineGivesActionableMessage() {
    IllegalStateException ex =
        assertThrows(IllegalStateException.class, DoctorRxFixEngineLoader::load);
    assertTrue(ex.getMessage().contains("not on the classpath"));
  }

  /** Test provider loaded reflectively by the engine loader. */
  public static class StubEngine implements DoctorRxFixEngine {
    public StubEngine() {}

    @Override
    public List<DoctorRxFixSummary> listFixes() {
      return List.of(new DoctorRxFixSummary("Stub Fix"));
    }

    @Override
    public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
      return List.of();
    }
  }
}
