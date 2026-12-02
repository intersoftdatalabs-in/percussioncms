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
package com.percussion.services.assembly.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/**
 * Unit coverage for template version snapshots (#7546).
 */
class PSTemplateVersionTest {

  private static final Instant AT = Instant.parse("2026-03-01T12:00:00Z");

  @Test
  void capture_recordsScalarMetadataAndDesignXml() {
    PSAssemblyTemplate template = template("page-template");

    PSTemplateVersion snapshot = PSTemplateVersion.capture(template, 3, "alice", AT);

    assertEquals(1003L, snapshot.getTemplateId());
    assertEquals("page-template", snapshot.getTemplateName());
    assertEquals(3, snapshot.getVersionNumber());
    assertEquals("alice", snapshot.getActor());
    assertEquals("2026-03-01T12:00:00Z", snapshot.getCapturedAt());
    assertTrue(snapshot.getDesignXml().contains("page-template"));
    assertEquals("velocity", snapshot.getAssembler());
  }

  @Test
  void capture_blankActorBecomesUnknownAndNullTimeBecomesNow() {
    PSAssemblyTemplate template = template("t");

    PSTemplateVersion snapshot = PSTemplateVersion.capture(template, 1, "  ", null);

    assertEquals("unknown", snapshot.getActor());
    assertTrue(snapshot.getCapturedAt().startsWith("20"));
  }

  @Test
  void capture_rejectsBadVersionAndNullTemplate() {
    PSAssemblyTemplate template = template("t");

    assertThrows(
        IllegalArgumentException.class, () -> PSTemplateVersion.capture(template, 0, "alice", AT));
    assertThrows(
        NullPointerException.class, () -> PSTemplateVersion.capture(null, 1, "alice", AT));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new PSTemplateVersion(
                1L, "t", 0, "a", "at", "", "", "", "", 0, 0, 0));
  }

  @Test
  void summarizeChangesSince_reportsFieldLevelNotes() {
    var older =
        new PSTemplateVersion(
            7L, "t", 1, "alice", "2026-01-01T00:00:00Z", "<xml/>", "Old", "asm", "Page",
            1, 0, 10);
    var newer =
        new PSTemplateVersion(
            7L, "t", 2, "bob", "2026-01-02T00:00:00Z", "<xml/>", "New", "asm", "Page",
            2, 0, 25);

    var notes = newer.summarizeChangesSince(older);

    assertTrue(notes.stream().anyMatch(n -> n.contains("label") && n.contains("Old")));
    assertTrue(notes.stream().anyMatch(n -> n.contains("bindings") && n.contains("1 -> 2")));
    assertTrue(notes.stream().anyMatch(n -> n.contains("template text changed")));
  }

  @Test
  void summarizeChangesSince_emptyWhenNothingChanged() {
    var older =
        new PSTemplateVersion(
            7L, "t", 1, "alice", "at", "<xml/>", "L", "asm", "Page", 0, 0, 5);
    var same =
        new PSTemplateVersion(
            7L, "t", 2, "alice", "at", "<xml/>", "L", "asm", "Page", 0, 0, 5);

    assertTrue(same.summarizeChangesSince(older).isEmpty());
  }

  @Test
  void summarizeChangesSince_nullOlderYieldsInitialNote() {
    var current =
        new PSTemplateVersion(
            7L, "t", 1, "alice", "at", "", "L", "asm", "Page", 0, 0, 0);

    var notes = current.summarizeChangesSince(null);

    assertEquals(1, notes.size());
    assertTrue(notes.get(0).contains("initial version"));
  }

  private static PSAssemblyTemplate template(String name) {
    PSAssemblyTemplate template = new PSAssemblyTemplate();
    template.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, 1003L));
    template.setName(name);
    template.setAssembler("velocity");
    return template;
  }
}
