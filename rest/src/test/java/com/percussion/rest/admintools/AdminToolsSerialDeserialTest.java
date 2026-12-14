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
package com.percussion.rest.admintools;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Admin Tools wire DTOs: Jackson root-wrap round trips (#8176). */
@Tag("UnitTest")
public class AdminToolsSerialDeserialTest {

  @Test
  public void rxFixRequestRoundTripWithRootWrap() {
    RxFixRequest body = new RxFixRequest(List.of("Fix A", "Fix B"));

    ObjectMapper mapper = new JacksonContextResolver().getContext(RxFixRequest.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("RxFixRequest"), json);
    assertTrue(json.contains("Fix B"), json);

    RxFixRequest roundTrip = mapper.readValue(json, RxFixRequest.class);
    assertEquals(List.of("Fix A", "Fix B"), roundTrip.getFixes());
  }

  @Test
  public void rxFixReportRoundTripWithRootWrap() {
    RxFixReport report =
        new RxFixReport(
            "Fix A", List.of(new RxFixResult("PREVIEW", "row-1", "would fix")));

    ObjectMapper mapper = new JacksonContextResolver().getContext(RxFixReport.class);
    String json = mapper.writeValueAsString(report);
    assertTrue(json.contains("RxFixReport"), json);

    RxFixReport roundTrip = mapper.readValue(json, RxFixReport.class);
    assertEquals("Fix A", roundTrip.getFixName());
    assertEquals(1, roundTrip.getResults().size());
    assertEquals("PREVIEW", roundTrip.getResults().get(0).getStatus());
    assertEquals("row-1", roundTrip.getResults().get(0).getItemId());
  }

  @Test
  public void doctorCommandRequestRoundTripWithRootWrap() {
    DoctorCommandRequest body = new DoctorCommandRequest();
    body.setDryRun(false);
    body.setOlderThan("7d");

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorCommandRequest.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("DoctorCommandRequest"), json);
    assertTrue(json.contains("7d"), json);

    DoctorCommandRequest roundTrip = mapper.readValue(json, DoctorCommandRequest.class);
    assertEquals(Boolean.FALSE, roundTrip.getDryRun());
    assertEquals("7d", roundTrip.getOlderThan());
  }

  @Test
  public void doctorCommandReportRoundTripWithRootWrap() {
    DoctorCommandReport report = new DoctorCommandReport();
    report.setCommand("diagnose");
    report.setDryRun(true);
    report.setCandidateCount(3);
    report.setFailedCount(1);
    report.setEntries(
        List.of(new DoctorCommandReport.DoctorCommandEntry("p", 0, "FAIL", "bad")));

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorCommandReport.class);
    String json = mapper.writeValueAsString(report);
    assertTrue(json.contains("DoctorCommandReport"), json);

    DoctorCommandReport roundTrip = mapper.readValue(json, DoctorCommandReport.class);
    assertEquals("diagnose", roundTrip.getCommand());
    assertEquals(1, roundTrip.getFailedCount());
    assertEquals(1, roundTrip.getEntries().size());
    assertEquals("FAIL", roundTrip.getEntries().get(0).getStatus());
  }

  @Test
  public void doctorCommandSummaryRoundTripWithRootWrap() {
    DoctorCommandSummary summary =
        new DoctorCommandSummary(
            "fix-repository", "Run repository fixes", true, true, "repository-fixes");

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorCommandSummary.class);
    String json = mapper.writeValueAsString(summary);
    assertTrue(json.contains("DoctorCommandSummary"), json);

    DoctorCommandSummary roundTrip = mapper.readValue(json, DoctorCommandSummary.class);
    assertEquals("fix-repository", roundTrip.getName());
    assertEquals("repository-fixes", roundTrip.getVia());
  }

  @Test
  public void variantConversionRequestRoundTripWithRootWrap() {
    VariantConversionRequest body =
        new VariantConversionRequest(
            List.of(new VariantSelection("legacy.variant", "legacy.variant_v1")));

    ObjectMapper mapper =
        new JacksonContextResolver().getContext(VariantConversionRequest.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("VariantConversionRequest"), json);

    VariantConversionRequest roundTrip =
        mapper.readValue(json, VariantConversionRequest.class);
    assertEquals(1, roundTrip.getVariants().size());
    assertEquals("legacy.variant", roundTrip.getVariants().get(0).getName());
    assertEquals("legacy.variant_v1", roundTrip.getVariants().get(0).getNewTemplateName());
  }
}
