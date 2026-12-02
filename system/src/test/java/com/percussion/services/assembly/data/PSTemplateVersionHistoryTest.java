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

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Unit coverage for per-template version history ordering and audit-trail views (#7546).
 */
class PSTemplateVersionHistoryTest {

  @Test
  void record_ordersAscendingAndLatestResolves() {
    var history = new PSTemplateVersionHistory(9L);
    assertTrue(history.latest().isEmpty());

    history.record(snapshot(9L, 1, "alice"));
    history.record(snapshot(9L, 2, "bob"));

    assertEquals(2, history.size());
    assertEquals(2, history.latest().orElseThrow().getVersionNumber());
    assertEquals("alice", history.findByVersion(1).orElseThrow().getActor());
    assertTrue(history.findByVersion(99).isEmpty());
  }

  @Test
  void record_rejectsForeignTemplateAndNonMonotonicRevision() {
    var history = new PSTemplateVersionHistory(9L);
    history.record(snapshot(9L, 1, "alice"));

    assertThrows(IllegalArgumentException.class, () -> history.record(snapshot(10L, 2, "bob")));
    assertThrows(IllegalArgumentException.class, () -> history.record(snapshot(9L, 1, "bob")));
    assertThrows(NullPointerException.class, () -> history.record(null));
    assertEquals(1, history.size());
  }

  @Test
  void versions_isUnmodifiableAscendingView() {
    var history = new PSTemplateVersionHistory(9L);
    history.record(snapshot(9L, 1, "alice"));
    history.record(snapshot(9L, 2, "bob"));

    List<PSTemplateVersion> versions = history.versions();

    assertEquals(2, versions.size());
    assertEquals(1, versions.get(0).getVersionNumber());
    assertThrows(UnsupportedOperationException.class, () -> versions.add(snapshot(9L, 3, "zed")));
  }

  @Test
  void compare_delegatesToNewerSnapshotSummary() {
    var history = new PSTemplateVersionHistory(9L);
    history.record(labeled(9L, 1, "Old"));
    history.record(labeled(9L, 2, "New"));

    var notes = history.compare(1, 2);

    assertTrue(notes.stream().anyMatch(n -> n.contains("Old") && n.contains("New")));
    assertThrows(IllegalArgumentException.class, () -> history.compare(1, 7));
    assertThrows(IllegalArgumentException.class, () -> history.compare(7, 2));
  }

  @Test
  void auditTrailLines_showWhoDidWhatPerVersion() {
    var history = new PSTemplateVersionHistory(9L);
    history.record(labeled(9L, 1, "Old"));
    history.record(labeled(9L, 2, "New"));

    var lines = history.auditTrailLines();

    assertEquals(2, lines.size());
    assertTrue(lines.get(0).startsWith("v1 by alice"));
    assertTrue(lines.get(1).startsWith("v2 by bob"));
    assertTrue(lines.get(1).contains("label"));
  }

  private static PSTemplateVersion snapshot(long templateId, int version, String actor) {
    return new PSTemplateVersion(
        templateId, "t", version, actor, "2026-01-0" + version + "T00:00:00Z", "", "L", "asm",
        "Page", 0, 0, 0);
  }

  private static PSTemplateVersion labeled(long templateId, int version, String label) {
    String actor = version == 1 ? "alice" : "bob";
    return new PSTemplateVersion(
        templateId, "t", version, actor, "2026-01-0" + version + "T00:00:00Z", "", label, "asm",
        "Page", 0, 0, 0);
  }
}
