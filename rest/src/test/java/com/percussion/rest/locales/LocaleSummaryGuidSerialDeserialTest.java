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

package com.percussion.rest.locales;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.Guid;
import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Locale summary/detail canonical GUID for Developer Object ACL (#8209, FR §4.2 / SE-04). */
@Tag("UnitTest")
public class LocaleSummaryGuidSerialDeserialTest {

  @Test
  public void summaryGuidRoundTripWithRootWrap() {
    LocaleSummary summary = new LocaleSummary();
    summary.setLanguageString("en-us");
    summary.setGuid(new Guid("0-100-1"));

    ObjectMapper mapper = new JacksonContextResolver().getContext(LocaleSummary.class);
    String json = mapper.writeValueAsString(summary);
    assertTrue(json.contains("en-us"), json);
    assertTrue(json.contains("0-100-1"), json);

    LocaleSummary roundTrip = mapper.readValue(json, LocaleSummary.class);
    assertEquals("en-us", roundTrip.getLanguageString());
    assertNotNull(roundTrip.getGuid());
    assertEquals("0-100-1", roundTrip.getGuid().getStringValue());
  }

  @Test
  public void detailInheritsGuid() {
    LocaleDetail detail = new LocaleDetail();
    detail.setLanguageString("en-us");
    detail.setGuid(new Guid("0-100-1"));

    ObjectMapper mapper = new JacksonContextResolver().getContext(LocaleDetail.class);
    LocaleDetail roundTrip =
        mapper.readValue(mapper.writeValueAsString(detail), LocaleDetail.class);
    assertEquals("en-us", roundTrip.getLanguageString());
    assertNotNull(roundTrip.getGuid());
    assertEquals("0-100-1", roundTrip.getGuid().getStringValue());
  }

  @Test
  public void summaryWithoutGuidOmitsGuid() {
    LocaleSummary summary = new LocaleSummary();
    summary.setLanguageString("en-us");

    ObjectMapper mapper = new JacksonContextResolver().getContext(LocaleSummary.class);
    LocaleSummary roundTrip =
        mapper.readValue(mapper.writeValueAsString(summary), LocaleSummary.class);
    assertEquals("en-us", roundTrip.getLanguageString());
    assertNull(roundTrip.getGuid());
  }
}
