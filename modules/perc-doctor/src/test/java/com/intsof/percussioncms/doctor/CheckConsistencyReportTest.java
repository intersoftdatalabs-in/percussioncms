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

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Finding mapping for {@code check-consistency} engine reports. */
class CheckConsistencyReportTest {

  private static DoctorRxFixReport report(String fix, DoctorRxFixResult... results) {
    return new DoctorRxFixReport(fix, List.of(results));
  }

  private static DoctorRxFixResult row(String status, String item, String message) {
    return new DoctorRxFixResult(status, item, message);
  }

  @Test
  void cleanReportsYieldZeroIssues() {
    CheckConsistencyReport report =
        CheckConsistencyReport.fromReports(
            "check-consistency",
            null,
            true,
            List.of("Fix orphaned folders"),
            List.of(
                report(
                    "Fix orphaned folders",
                    row("SUCCESS", "1", "fixed"),
                    row("INFO", null, "nothing to do"),
                    row("DEBUG", null, "trace"))));
    assertTrue(report.isHealthy());
    assertEquals(0, report.getIssueCount());
    assertEquals(0, report.getFixableCount());
  }

  @Test
  void previewAndWarningRowsBecomeFixableIssues() {
    CheckConsistencyReport report =
        CheckConsistencyReport.fromReports(
            "check-consistency",
            null,
            true,
            List.of("Fix orphaned folders", "Fix broken relationships"),
            List.of(
                report("Fix orphaned folders", row("PREVIEW", "42", "orphaned folder")),
                report("Fix broken relationships", row("WARNING", null, "dangling owner"))));
    assertFalse(report.isHealthy());
    assertEquals(2, report.getIssueCount());
    assertEquals(2, report.getFixableCount());
    assertEquals("consistency-1", report.getIssues().get(0).getIssueId());
    assertEquals("consistency-2", report.getIssues().get(1).getIssueId());
    assertEquals("Fix orphaned folders", report.getIssues().get(0).getFixName());
    assertTrue(report.getIssues().get(0).isFixable());
    assertTrue(report.getIssues().get(0).getMessage().contains("orphaned folder"));
  }

  @Test
  void failureRowsAreReportOnly() {
    CheckConsistencyReport report =
        CheckConsistencyReport.fromReports(
            "check-consistency",
            null,
            true,
            List.of("Fix orphaned folders"),
            List.of(report("Fix orphaned folders", row("FAILURE", null, "Module failed: boom"))));
    assertFalse(report.isHealthy());
    assertEquals(1, report.getIssueCount());
    assertEquals(0, report.getFixableCount());
    assertFalse(report.getIssues().get(0).isFixable());
  }

  @Test
  void mergeApplyFailuresAttributesPerModuleWithoutDuplicates() {
    List<DoctorRxFixReport> reverify =
        List.of(
            report("Fix broken relationships", row("PREVIEW", "7", "still dangling")));
    List<DoctorRxFixReport> applied =
        List.of(
            report("Fix orphaned folders", row("FAILURE", "42", "write blew up")),
            report("Fix broken relationships", row("FAILURE", "7", "still dangling")),
            report("Fix orphaned slots", row("SUCCESS", "9", "fixed")));
    List<DoctorRxFixReport> merged =
        CheckConsistencyReport.mergeApplyFailures(reverify, applied);
    // One reverify report + one surfaced failure (orphaned folders); the reproduced
    // broken-relationships failure is not double-counted and SUCCESS rows never surface.
    assertEquals(2, merged.size());
    assertEquals("Fix broken relationships", merged.get(0).getFixName());
    assertEquals("Fix orphaned folders", merged.get(1).getFixName());
    assertEquals(1, merged.get(1).getResults().size());
    assertEquals("write blew up", merged.get(1).getResults().get(0).getMessage());
  }

  @Test
  void mergeApplyFailuresToleratesNulls() {
    assertTrue(CheckConsistencyReport.mergeApplyFailures(null, null).isEmpty());
  }

  @Test
  void nullAndEmptyReportsYieldHealthy() {
    CheckConsistencyReport report =
        CheckConsistencyReport.fromReports("check-consistency", null, true, List.of(), null);
    assertTrue(report.isHealthy());
    assertTrue(report.isDryRun());
    assertEquals("check-consistency", report.getCommand());
  }
}
