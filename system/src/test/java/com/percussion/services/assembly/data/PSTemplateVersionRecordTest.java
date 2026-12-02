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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/**
 * Unit coverage for the durable template-version row (#7569, parent #7546): construction guards,
 * snapshot round-trip, and null-safety of optional columns.
 */
class PSTemplateVersionRecordTest {

  @Test
  void constructor_rejectsNullSnapshot() {
    assertThrows(
        NullPointerException.class, () -> new PSTemplateVersionRecord("v1", null, 1));
  }

  @Test
  void constructor_rejectsNonPositiveRevision() {
    PSTemplateVersion snapshot = snapshot(42L, 7);
    assertThrows(
        IllegalArgumentException.class, () -> new PSTemplateVersionRecord("v1", snapshot, 0));
  }

  @Test
  void toSnapshot_roundTripsCanonicalRevisionAndScalars() {
    PSTemplateVersion snapshot = snapshot(42L, 7);

    PSTemplateVersionRecord record = new PSTemplateVersionRecord("version-id-1", snapshot, 3);

    assertEquals("version-id-1", record.getVersionId());
    assertEquals(42L, record.getTemplateId());
    assertEquals(3, record.getRevision());
    PSTemplateVersion back = record.toSnapshot();
    assertNotNull(back);
    assertEquals(42L, back.getTemplateId());
    assertEquals(3, back.getVersionNumber());
    assertEquals("page", back.getTemplateName());
    assertEquals("Admin", back.getActor());
    assertEquals("label", back.getLabel());
    assertEquals("velocity", back.getAssembler());
    assertEquals("HTML", back.getOutputFormat());
    assertEquals(2, back.getBindingCount());
    assertEquals(1, back.getSlotCount());
    assertEquals("<xml/>", back.getDesignXml());
    assertTrue(back.getTemplateTextLength() > 0);
  }

  @Test
  void constructor_emptyStringsBecomeNullColumns() {
    PSTemplateVersion snapshot =
        new PSTemplateVersion(
            9L, "", 1, "", "", "", "", "", "", 0, 0, 0);

    PSTemplateVersionRecord record = new PSTemplateVersionRecord("v", snapshot, 1);

    assertNull(record.getTemplateName());
    // Blank actor normalizes to "unknown" in the snapshot itself (same rule as the recorder).
    assertEquals("unknown", record.getActor());
    assertNull(record.getDesignXml());
    assertNotNull(record.getCapturedAt());
    assertEquals("", record.toSnapshot().getTemplateName());
  }

  private static PSTemplateVersion snapshot(long templateId, int versionNumber) {
    return new PSTemplateVersion(
        templateId,
        "page",
        versionNumber,
        "Admin",
        Instant.parse("2026-11-01T12:00:00Z").toString(),
        "<xml/>",
        "label",
        "velocity",
        "HTML",
        2,
        1,
        6);
  }
}
