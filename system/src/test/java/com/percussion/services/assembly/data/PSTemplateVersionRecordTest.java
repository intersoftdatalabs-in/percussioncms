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

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Unit coverage for the durable template version store entity (#7569). */
@Tag("UnitTest")
class PSTemplateVersionRecordTest {

  @Test
  void fromAndToSnapshotRoundTrip() {
    PSTemplateVersion snapshot = snapshot(7L, 4);

    PSTemplateVersionRecord record = PSTemplateVersionRecord.from(snapshot, 4);
    PSTemplateVersion back = record.toSnapshot();

    assertEquals(36, record.getVersionId().length());
    assertEquals(7L, record.getTemplateId());
    assertEquals(4, record.getRevision());
    assertEquals("template-7", back.getTemplateName());
    assertEquals(4, back.getVersionNumber());
    assertEquals("admin", back.getActor());
    assertEquals("label", back.getLabel());
    assertEquals("velocity", back.getAssembler());
    assertEquals(2, back.getBindingCount());
    assertEquals(1, back.getSlotCount());
  }

  @Test
  void canonicalRevisionMayDifferFromSnapshotMirror() {
    PSTemplateVersion snapshot = snapshot(7L, 1);

    PSTemplateVersionRecord record = PSTemplateVersionRecord.from(snapshot, 9);

    assertEquals(9, record.toSnapshot().getVersionNumber());
  }

  @Test
  void rejectsBadRevision() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PSTemplateVersionRecord.from(snapshot(7L, 1), 0));
  }

  @Test
  void rejectsNullSnapshot() {
    assertThrows(NullPointerException.class, () -> PSTemplateVersionRecord.from(null, 1));
  }

  @Test
  void versionIdsAreUnique() {
    PSTemplateVersionRecord first = PSTemplateVersionRecord.from(snapshot(7L, 1), 1);
    PSTemplateVersionRecord second = PSTemplateVersionRecord.from(snapshot(7L, 2), 2);

    assertTrue(!first.getVersionId().equals(second.getVersionId()));
  }

  private static PSTemplateVersion snapshot(long templateId, int revision) {
    return new PSTemplateVersion(
        templateId,
        "template-" + templateId,
        revision,
        "admin",
        "2026-12-02T00:00:00Z",
        "<assembly-template/>",
        "label",
        "velocity",
        "HTML",
        2,
        1,
        10);
  }
}
