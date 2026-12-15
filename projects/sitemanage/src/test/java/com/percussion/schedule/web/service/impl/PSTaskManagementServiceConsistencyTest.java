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
package com.percussion.schedule.web.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.schedule.IPSSchedulingService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * The legacy {@code /tasks/consistency} endpoints delegate to the shared perc-doctor engine
 * (#8207): real preview findings (never fabricated), Admin-only access (403), per-issue repair
 * with re-verification.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSTaskManagementServiceConsistencyTest {

  @Mock private IPSSchedulingService schedulingService;

  @Mock private IPSGuidManager guidManager;

  private FakeEngine engine;
  private PSTaskManagementService adminService;
  private PSTaskManagementService editorService;

  @BeforeEach
  void setUp() {
    engine = new FakeEngine();
    adminService = new PSTaskManagementService(schedulingService, guidManager, () -> true, engine);
    editorService =
        new PSTaskManagementService(schedulingService, guidManager, () -> false, engine);
  }

  @Test
  @SuppressWarnings("unchecked")
  void startCheckReturnsRealPreviewFindings() {
    Response response = adminService.startConsistencyCheck();
    assertEquals(202, response.getStatus());
    Map<String, Object> body = (Map<String, Object>) response.getEntity();
    assertTrue(body.get("jobId") instanceof String);
    assertEquals("COMPLETE", body.get("status"));
    List<Map<String, Object>> issues = (List<Map<String, Object>>) body.get("issues");
    assertEquals(1, issues.size());
    assertEquals("consistency-1", issues.get(0).get("issueId"));
    assertEquals("Fix orphaned folders", issues.get(0).get("type"));
    assertEquals(Boolean.TRUE, issues.get(0).get("fixable"));
    assertEquals("Fix orphaned folders", issues.get(0).get("fixName"));
    assertTrue(engine.previewCalls.contains(Boolean.TRUE));
  }

  @Test
  void nonAdminStartCheckIsForbidden() {
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class, () -> editorService.startConsistencyCheck());
    assertEquals(403, e.getResponse().getStatus());
  }

  @Test
  void nonAdminStatusCheckIsForbidden() {
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class, () -> editorService.getConsistencyCheckStatus("x"));
    assertEquals(403, e.getResponse().getStatus());
  }

  @Test
  void unknownJobStatusIsNotFound() {
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> adminService.getConsistencyCheckStatus("no-such-job"));
    assertEquals(404, e.getResponse().getStatus());
  }

  @Test
  @SuppressWarnings("unchecked")
  void fixAppliesModuleAndReverifies() {
    Map<String, Object> started =
        (Map<String, Object>) adminService.startConsistencyCheck().getEntity();
    String jobId = (String) started.get("jobId");

    Response fixed = adminService.fixConsistencyIssue(jobId, "consistency-1");
    assertEquals(200, fixed.getStatus());
    Map<String, Object> body = (Map<String, Object>) fixed.getEntity();
    assertEquals(Boolean.TRUE, body.get("success"));
    assertEquals("Fix orphaned folders", body.get("appliedFix"));
    assertEquals(0, body.get("remainingIssues"));
    assertTrue(engine.previewCalls.contains(Boolean.FALSE));
  }

  @Test
  @SuppressWarnings("unchecked")
  void getAfterFixReflectsReverifiedState() {
    Map<String, Object> started =
        (Map<String, Object>) adminService.startConsistencyCheck().getEntity();
    String jobId = (String) started.get("jobId");
    assertEquals(1, started.get("issueCount"));

    adminService.fixConsistencyIssue(jobId, "consistency-1");

    Map<String, Object> fetched =
        (Map<String, Object>) adminService.getConsistencyCheckStatus(jobId).getEntity();
    assertEquals(0, fetched.get("issueCount"));
    assertTrue(((List<Map<String, Object>>) fetched.get("issues")).isEmpty());
    // GET returns a snapshot: mutating it must not corrupt the stored job.
    ((List<Map<String, Object>>) fetched.get("issues")).add(Map.of("issueId", "bogus"));
    Map<String, Object> refetched =
        (Map<String, Object>) adminService.getConsistencyCheckStatus(jobId).getEntity();
    assertTrue(((List<Map<String, Object>>) refetched.get("issues")).isEmpty());
  }

  @Test
  @SuppressWarnings("unchecked")
  void fixApplyFailureSurfacedInResponseAndGet() {
    engine.applyFails = true;
    Map<String, Object> started =
        (Map<String, Object>) adminService.startConsistencyCheck().getEntity();
    String jobId = (String) started.get("jobId");

    Response fixed = adminService.fixConsistencyIssue(jobId, "consistency-1");
    assertEquals(200, fixed.getStatus());
    Map<String, Object> body = (Map<String, Object>) fixed.getEntity();
    assertEquals(Boolean.FALSE, body.get("success"));
    assertEquals("Fix orphaned folders", body.get("appliedFix"));
    // The apply-phase FAILURE the clean follow-up preview cannot reproduce must survive
    // the merge: the fix response and the stored job both report it (parity with CLI/API).
    assertEquals(1, body.get("remainingIssues"));
    assertTrue(body.get("error") instanceof String);
    List<Map<String, Object>> issues = (List<Map<String, Object>>) body.get("issues");
    assertEquals(1, issues.size());

    Map<String, Object> fetched =
        (Map<String, Object>) adminService.getConsistencyCheckStatus(jobId).getEntity();
    assertEquals(1, fetched.get("issueCount"));
    assertEquals(1, ((List<Map<String, Object>>) fetched.get("issues")).size());
  }

  @Test
  void fixUnknownIssueIsNotFound() {
    Map<String, Object> started =
        (Map<String, Object>) adminService.startConsistencyCheck().getEntity();
    String jobId = (String) started.get("jobId");
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> adminService.fixConsistencyIssue(jobId, "consistency-9"));
    assertEquals(404, e.getResponse().getStatus());
  }

  @Test
  void fixReportOnlyIssueIsBadRequest() {
    engine.reportOnly = true;
    Map<String, Object> started =
        (Map<String, Object>) adminService.startConsistencyCheck().getEntity();
    String jobId = (String) started.get("jobId");
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> adminService.fixConsistencyIssue(jobId, "consistency-1"));
    assertEquals(400, e.getResponse().getStatus());
  }

  @Test
  void nonAdminFixIsForbidden() {
    WebApplicationException e =
        assertThrows(
            WebApplicationException.class,
            () -> editorService.fixConsistencyIssue("job", "consistency-1"));
    assertEquals(403, e.getResponse().getStatus());
  }

  /** Minimal engine: first preview reports one finding; apply and later previews are clean. */
  private static final class FakeEngine implements DoctorRxFixEngine {
    final List<Boolean> previewCalls = new ArrayList<>();
    boolean reportOnly;
    boolean applyFails;

    @Override
    public void prepare(Path installRoot) {}

    @Override
    public List<DoctorRxFixSummary> listFixes() {
      return List.of(new DoctorRxFixSummary("Fix orphaned folders"));
    }

    @Override
    public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
      previewCalls.add(preview);
      if (!preview) {
        List<DoctorRxFixReport> out = new ArrayList<>();
        for (String fix : fixes) {
          if (applyFails) {
            out.add(
                new DoctorRxFixReport(
                    fix, List.of(new DoctorRxFixResult("FAILURE", "42", "repair blew up"))));
          } else {
            out.add(
                new DoctorRxFixReport(
                    fix, List.of(new DoctorRxFixResult("SUCCESS", "42", "fixed"))));
          }
        }
        return out;
      }
      if (previewCalls.size() == 1) {
        if (reportOnly) {
          return List.of(
              new DoctorRxFixReport(
                  "Fix orphaned folders",
                  List.of(new DoctorRxFixResult("FAILURE", null, "Module failed: boom"))));
        }
        return List.of(
            new DoctorRxFixReport(
                "Fix orphaned folders",
                List.of(new DoctorRxFixResult("PREVIEW", "42", "orphaned folder"))));
      }
      return List.of(new DoctorRxFixReport("Fix orphaned folders", List.of()));
    }
  }
}
