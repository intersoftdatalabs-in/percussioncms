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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.data.PSTemplateSummaryList;
import com.percussion.sitemanage.json.JacksonContextResolver;
import com.percussion.sitemanage.service.PSBlogBaseTemplatesRequest;
import com.percussion.sitemanage.service.PSBlogTemplateEligibility;
import com.percussion.sitemanage.service.PSBlogTemplateEligibilityList;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire shapes for the #8343 blog endpoints under the production {@link JacksonContextResolver}
 * (WRAP_ROOT_VALUE). Raw {@code ArrayList} roots would serialize as {@code {"ArrayList":[...]}} /
 * bean shapes that the SPA parsers silently read as empty (badges vanish, success names blank) —
 * same class as #3529, hence the {@code *List} wrappers. Modeled on
 * {@code PSTemplateSummaryListJacksonTest}.
 */
@Tag("UnitTest")
class PSBlogBaseWireJacksonTest {

  @Test
  void eligibilityListSerializesAsJsonArray() {
    var mapper = new JacksonContextResolver().getContext(PSBlogTemplateEligibilityList.class);
    var list = new PSBlogTemplateEligibilityList();
    list.add(new PSBlogTemplateEligibility("BlogIndexBase", true, false));

    String json = mapper.writeValueAsString(list);

    // WRAP_ROOT_VALUE wraps the array under the root name (peer: PSTemplateSummaryList).
    assertTrue(json.contains("\"BlogTemplateEligibility\""), json);
    assertTrue(json.contains("["), "eligibility list must carry a JSON array: " + json);
    assertTrue(json.contains("\"templateName\""), json);
    assertTrue(json.contains("BlogIndexBase"), json);
    assertTrue(json.contains("\"blogList\""), json);
    assertFalse(json.contains("\"empty\""), json);
    assertFalse(json.contains("ArrayList"), json);

    var roundTrip = mapper.readValue(json, PSBlogTemplateEligibilityList.class);
    assertEquals(1, roundTrip.size());
    assertEquals("BlogIndexBase", roundTrip.get(0).getTemplateName());
    assertTrue(roundTrip.get(0).isBlogList());
    assertFalse(roundTrip.get(0).isBlogPost());
  }

  @Test
  void provisionResultSerializesAsJsonArray() {
    var mapper = new JacksonContextResolver().getContext(PSTemplateSummaryList.class);
    var summary = new PSTemplateSummary();
    summary.setId("0-1-201");
    summary.setName("BlogIndexBase");
    var list = new PSTemplateSummaryList();
    list.add(summary);

    String json = mapper.writeValueAsString(list);

    assertTrue(json.contains("\"TemplateSummary\""), json);
    assertTrue(json.contains("["), "provision result must carry a JSON array: " + json);
    assertTrue(json.contains("BlogIndexBase"), json);
    assertFalse(json.contains("ArrayList"), json);
  }

  @Test
  void provisionRequestBodyRoundTrips() throws Exception {
    var mapper = new JacksonContextResolver().getContext(PSBlogBaseTemplatesRequest.class);
    String body =
        "{\"BlogBaseTemplates\":{"
            + "\"siteId\":\"Demo\","
            + "\"indexSourceTemplateId\":\"src-index\","
            + "\"postSourceTemplateId\":\"src-post\","
            + "\"indexTemplateName\":\"BlogIndexBase\","
            + "\"postTemplateName\":\"BlogPostBase\"}}";

    var request = mapper.readValue(body, PSBlogBaseTemplatesRequest.class);

    assertEquals("Demo", request.getSiteId());
    assertEquals("src-index", request.getIndexSourceTemplateId());
    assertEquals("src-post", request.getPostSourceTemplateId());
    assertEquals("BlogIndexBase", request.getIndexTemplateName());
    assertEquals("BlogPostBase", request.getPostTemplateName());
  }
}
