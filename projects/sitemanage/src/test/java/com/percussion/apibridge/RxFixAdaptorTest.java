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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.admintools.RxFixReport;
import com.percussion.rest.admintools.RxFixResult;
import com.percussion.rest.admintools.RxFixSummary;
import com.percussion.rxfix.IPSFix;
import com.percussion.rxfix.PSFixResult;
import com.percussion.rxfix.PSRxFix;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Admin gating + stateless selection for the RxFix tool (#8176). */
@Tag("UnitTest")
class RxFixAdaptorTest {

  private static final List<String> ADMIN = List.of("Admin");

  /** Records what the adaptor asked the engine to do. */
  private static final class FakeEngine implements RxFixAdaptor.RxFixEngine {
    List<String> lastFixes;
    boolean lastPreview;
    List<RxFixReport> reports = List.of();

    @Override
    public List<RxFixSummary> list() {
      return List.of(new RxFixSummary("Fix A"));
    }

    @Override
    public List<RxFixReport> run(List<String> fixes, boolean preview) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = preview;
      return reports;
    }
  }

  private FakeEngine engine;
  private RxFixAdaptor adaptor;

  @BeforeEach
  void setUp() {
    engine = new FakeEngine();
    adaptor = new RxFixAdaptor(engine, () -> ADMIN);
  }

  @Test
  void listDelegatesToEngine() {
    assertEquals("Fix A", adaptor.listFixes().get(0).getFixName());
  }

  @Test
  void previewRunsInPreviewMode() {
    adaptor.preview(List.of("Fix A"));
    assertTrue(engine.lastPreview);
    assertEquals(List.of("Fix A"), engine.lastFixes);
  }

  @Test
  void executeRunsForReal() {
    adaptor.execute(List.of("Fix A"));
    assertEquals(false, engine.lastPreview);
    assertEquals(List.of("Fix A"), engine.lastFixes);
  }

  @Test
  void emptySelectionIsRejectedBeforeEngine() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.preview(List.of()));
    assertThrows(IllegalArgumentException.class, () -> adaptor.preview(null));
    assertThrows(IllegalArgumentException.class, () -> adaptor.execute(List.of("   ")));
    assertEquals(null, engine.lastFixes, "engine must not run for an empty selection");
  }

  @Test
  void nonAdminIsForbidden() {
    RxFixAdaptor nonAdmin = new RxFixAdaptor(engine, () -> List.of("Designer"));
    assertThrows(SecurityException.class, () -> nonAdmin.listFixes());
    assertThrows(SecurityException.class, () -> nonAdmin.preview(List.of("Fix A")));
    assertThrows(SecurityException.class, () -> nonAdmin.execute(List.of("Fix A")));
  }

  @Test
  void engineReportsAreReturnedByReference() {
    List<RxFixReport> reports = List.of(new RxFixReport("Fix A", List.of()));
    engine.reports = reports;
    assertSame(reports, adaptor.preview(List.of("Fix A")));
  }

  /** Minimal IPSFix modules for exercising the production engine selection logic. */
  public static class FakeFixA implements IPSFix {
    @Override
    public void fix(boolean preview) {}

    @Override
    public List<PSFixResult> getResults() {
      return List.of();
    }

    @Override
    public String getOperation() {
      return "Fix A";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  public static class FakeFixB implements IPSFix {
    @Override
    public void fix(boolean preview) {}

    @Override
    public List<PSFixResult> getResults() {
      return List.of();
    }

    @Override
    public String getOperation() {
      return "Fix B";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  @Test
  void engineNormalizesSelectionTrimsDedupesAndRejectsEmpty() {
    Set<String> requested =
        RxFixAdaptor.PSRxFixEngine.normalizeRequested(
            List.of(" Fix A ", "Fix A", "  ", "Fix B"));
    assertEquals(Set.of("Fix A", "Fix B"), requested);
    assertThrows(
        IllegalArgumentException.class,
        () -> RxFixAdaptor.PSRxFixEngine.normalizeRequested(List.of(" ")));
    assertThrows(
        IllegalArgumentException.class,
        () -> RxFixAdaptor.PSRxFixEngine.normalizeRequested(null));
  }

  @Test
  void engineSelectionMarksRequestedEntriesAndRejectsUnknownFix() {
    List<PSRxFix.Entry> entries =
        new ArrayList<>(
            List.of(new PSRxFix.Entry(FakeFixA.class), new PSRxFix.Entry(FakeFixB.class)));

    RxFixAdaptor.PSRxFixEngine.applySelection(entries, Set.of("Fix A"));
    assertTrue(entries.get(0).isDofix());
    assertFalse(entries.get(1).isDofix());

    assertThrows(
        IllegalArgumentException.class,
        () -> RxFixAdaptor.PSRxFixEngine.applySelection(entries, Set.of("Unknown Fix")));
  }

  @Test
  void engineMapsEntriesAndResults() {
    List<PSRxFix.Entry> entries =
        List.of(new PSRxFix.Entry(FakeFixA.class), new PSRxFix.Entry(FakeFixB.class));
    assertEquals(
        List.of("Fix A", "Fix B"),
        RxFixAdaptor.PSRxFixEngine.toSummaries(entries).stream()
            .map(RxFixSummary::getFixName)
            .toList());
    assertEquals(List.of(), RxFixAdaptor.PSRxFixEngine.toSummaries(null));

    List<RxFixResult> mapped =
        RxFixAdaptor.PSRxFixEngine.toResults(
            List.of(
                new PSFixResult(PSFixResult.Status.PREVIEW, "id1", "Fix A", "would fix"),
                new PSFixResult(PSFixResult.Status.SUCCESS, null, "Fix B", "fixed")));
    assertEquals(2, mapped.size());
    assertEquals("PREVIEW", mapped.get(0).getStatus());
    assertEquals("id1", mapped.get(0).getItemId());
    assertEquals("would fix", mapped.get(0).getMessage());
    assertEquals("SUCCESS", mapped.get(1).getStatus());
    assertEquals(List.of(), RxFixAdaptor.PSRxFixEngine.toResults(null));
  }
}
