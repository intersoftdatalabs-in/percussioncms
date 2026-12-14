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
