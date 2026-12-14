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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Admin Tools wire DTOs: Jackson root-wrap round trips (#8197). */
@Tag("UnitTest")
public class AdminToolsSerialDeserialTest {

  @Test
  public void doctorCommandRequestRoundTripWithRootWrap() {
    DoctorCommandRequest body = new DoctorCommandRequest();
    body.setDryRun(false);
    body.setOlderThan("7d");
    body.setKeepCurrent(false);

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorCommandRequest.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("DoctorCommandRequest"), json);

    DoctorCommandRequest roundTrip = mapper.readValue(json, DoctorCommandRequest.class);
    assertFalse(roundTrip.getDryRun());
    assertFalse(roundTrip.isEffectiveDryRun());
    assertEquals("7d", roundTrip.getOlderThan());
    assertFalse(roundTrip.isEffectiveKeepCurrent());
  }

  @Test
  public void doctorFixRequestRoundTripWithRootWrap() {
    DoctorFixRequest body = new DoctorFixRequest(List.of("Fix A", "Fix B"));

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorFixRequest.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("DoctorFixRequest"), json);
    assertTrue(json.contains("Fix B"), json);

    DoctorFixRequest roundTrip = mapper.readValue(json, DoctorFixRequest.class);
    assertEquals(List.of("Fix A", "Fix B"), roundTrip.getFixes());
  }

  @Test
  public void doctorCommandReportRoundTripWithRootWrap() {
    DoctorCommandReport report = new DoctorCommandReport();
    report.setCommand("diagnose");
    report.setInstallRoot("/opt/Percussion");
    report.setDryRun(true);
    report.setHealthy(true);
    report.setCheckCount(2);
    report.setPassCount(1);
    report.setWarnCount(1);
    report.setEntries(
        List.of(
            new DoctorCommandEntry("PASS", "layout", "ok", "/opt/Percussion", null, 0),
            new DoctorCommandEntry("WARN", "disk", "low", null, "1GiB", 0)));

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorCommandReport.class);
    String json = mapper.writeValueAsString(report);
    assertTrue(json.contains("DoctorCommandReport"), json);
    assertTrue(json.contains("diagnose"), json);

    DoctorCommandReport roundTrip = mapper.readValue(json, DoctorCommandReport.class);
    assertEquals("diagnose", roundTrip.getCommand());
    assertEquals(Boolean.TRUE, roundTrip.getHealthy());
    assertEquals(2, roundTrip.getCheckCount());
    assertEquals(2, roundTrip.getEntries().size());
    assertEquals("layout", roundTrip.getEntries().get(0).getId());
    assertEquals("1GiB", roundTrip.getEntries().get(1).getDetail());
  }

  @Test
  public void doctorFixReportRoundTripWithRootWrap() {
    DoctorFixReport report =
        new DoctorFixReport(
            "Fix A", List.of(new DoctorFixResult("PREVIEW", "row-1", "would fix")));

    ObjectMapper mapper = new JacksonContextResolver().getContext(DoctorFixReport.class);
    String json = mapper.writeValueAsString(report);
    assertTrue(json.contains("DoctorFixReport"), json);

    DoctorFixReport roundTrip = mapper.readValue(json, DoctorFixReport.class);
    assertEquals("Fix A", roundTrip.getFixName());
    assertEquals(1, roundTrip.getResults().size());
    assertEquals("PREVIEW", roundTrip.getResults().get(0).getStatus());
    assertEquals("row-1", roundTrip.getResults().get(0).getItemId());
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
