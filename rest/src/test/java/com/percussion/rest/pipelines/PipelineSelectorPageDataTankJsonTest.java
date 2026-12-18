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

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the selector and Page Data Tank authoring bodies/results (parent #1690,
 * SEL-05/SEL-06, PDT-01..PDT-04) under the REST layer's WRAP_ROOT_VALUE /
 * UNWRAP_ROOT_VALUE Jackson configuration. The frontend sends
 * {@code {"PipelineSelector":{...}}} and {@code {"PipelinePageDataTank":{...}}}.
 */
@Tag("UnitTest")
@DisplayName("Pipeline selector / Page Data Tank JSON wire shape")
class PipelineSelectorPageDataTankJsonTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(PipelineSelector.class);

  @Test
  void selectorDeserializesWrappedBody() {
    String json =
        "{\"PipelineSelector\":{\"nativeStatement\":\"SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id\",\"unique\":true}}";
    PipelineSelector body = mapper.readValue(json, PipelineSelector.class);
    assertEquals(
        "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id", body.getNativeStatement());
    assertEquals(Boolean.TRUE, body.getUnique());
  }

  @Test
  void selectorSerializesUnderSelectorRoot() {
    PipelineSelector out = new PipelineSelector();
    out.setNativeStatement("SELECT contentid FROM CONTENTSTATUS");
    out.setUnique(Boolean.TRUE);
    String json = mapper.writeValueAsString(out);
    assertTrue(json.contains("\"PipelineSelector\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"nativeStatement\""), json);
    assertTrue(json.contains("\"unique\":true"), json);
  }

  @Test
  void pageTankDeserializesWrappedBody() {
    String json =
        "{\"PipelinePageDataTank\":{\"schemaSource\":\"http://localhost/schema/content.dtd\",\"actionTypeXmlField\":\"action\"}}";
    PipelinePageDataTank body = mapper.readValue(json, PipelinePageDataTank.class);
    assertEquals("http://localhost/schema/content.dtd", body.getSchemaSource());
    assertEquals("action", body.getActionTypeXmlField());
  }

  @Test
  void pageTankJsonSchemaContractRoundTrips() {
    String json =
        "{\"PipelinePageDataTank\":{\"jsonSchema\":\"{\\\"type\\\":\\\"object\\\"}\","
            // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON wire
            // fixture store-relative schema ref value, not an OS path join; runtime resolves
            // it via java.nio.file.Path under the IR store base.
            + "\"jsonSchemaRef\":\"schemas/item.json\",\"jsonSchemaEnabled\":true}}";
    PipelinePageDataTank body = mapper.readValue(json, PipelinePageDataTank.class);
    assertEquals("{\"type\":\"object\"}", body.getJsonSchema());
    assertEquals("schemas/item.json", body.getJsonSchemaRef());
    assertEquals(Boolean.TRUE, body.getJsonSchemaEnabled());

    PipelinePageDataTank out = new PipelinePageDataTank();
    out.setJsonSchema("{\"type\":\"object\"}");
    out.setJsonSchemaRef("schemas/item.json");
    out.setJsonSchemaEnabled(Boolean.TRUE);
    String serialized = mapper.writeValueAsString(out);
    assertTrue(serialized.contains("\"jsonSchema\""), serialized);
    assertTrue(serialized.contains("\"jsonSchemaRef\""), serialized);
    assertTrue(serialized.contains("\"jsonSchemaEnabled\":true"), serialized);
  }

  @Test
  void pageTankSerializesUnderPageDataTankRoot() {
    PipelinePageDataTank out = new PipelinePageDataTank();
    out.setSchemaSource("file:///opt/perc/schema/content.dtd");
    out.setActionTypeXmlField("action");
    String json = mapper.writeValueAsString(out);
    assertTrue(json.contains("\"PipelinePageDataTank\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"schemaSource\""), json);
    assertTrue(json.contains("\"actionTypeXmlField\""), json);
    assertFalse(json.contains("null"), json);
  }
}
