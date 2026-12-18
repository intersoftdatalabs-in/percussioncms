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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.publishingdesign.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.json.JacksonContextResolver;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for content-list expander, type, edition type, and parameter maps (#8400) under
 * WRAP_ROOT_VALUE. The SPA posts {@code {"contentList":{...}}}; a flat body does not bind.
 */
@Tag("UnitTest")
class PSContentListSummaryJacksonTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(PSContentListSummary.class);

  @Test
  void deserializesWrappedContentListWithExpanderTypeAndParams() {
    String json =
        "{\"contentList\":{\"name\":\"NightCl\",\"generator\":\"sys_SearchGenerator\","
            + "\"expander\":\"sys_SiteTemplateExpander\",\"type\":\"Incremental\","
            + "\"editionType\":\"Publish\","
            + "\"generatorParams\":{\"query\":\"select 1\"},"
            + "\"expanderParams\":{\"template\":\"page\"},\"listType\":\"modern\"}}";
    PSContentListSummary body = mapper.readValue(json, PSContentListSummary.class);
    assertEquals("sys_SearchGenerator", body.getGenerator());
    assertEquals("sys_SiteTemplateExpander", body.getExpander());
    assertEquals("Incremental", body.getType());
    assertEquals("Publish", body.getEditionType());
    assertEquals(Map.of("query", "select 1"), body.getGeneratorParams());
    assertEquals(Map.of("template", "page"), body.getExpanderParams());
  }

  // Note (#8400): live CXF binding accepts only the JAXB entry form for the parameter Maps
  // ({@code {entry:[{key,value}]}}), which the SPA sends; this resolver-only harness binds the
  // plain object form. The entry form is pinned by the live H2 Playwright spec instead.

  @Test
  void serializesWrappedContentList() {
    PSContentListSummary summary = new PSContentListSummary();
    summary.setName("NightCl");
    summary.setGenerator("sys_SearchGenerator");
    summary.setExpander("sys_SiteTemplateExpander");
    summary.setType("Normal");
    summary.setEditionType("Unpublish Then Publish");
    Map<String, String> generatorParams = new LinkedHashMap<>();
    generatorParams.put("query", "select 1");
    summary.setGeneratorParams(generatorParams);
    Map<String, String> expanderParams = new LinkedHashMap<>();
    expanderParams.put("template", "page");
    summary.setExpanderParams(expanderParams);

    String json = mapper.writeValueAsString(summary).replaceAll("\\s+", "");
    assertTrue(json.startsWith("{\"contentList\":{"), json);
    assertTrue(json.contains("\"expander\":\"sys_SiteTemplateExpander\""), json);
    assertTrue(json.contains("\"type\":\"Normal\""), json);
    assertTrue(json.contains("\"editionType\":\"UnpublishThenPublish\""), json);
    assertTrue(json.contains("\"generatorParams\":{\"query\":\"select1\"}"), json);
    assertTrue(json.contains("\"expanderParams\":{\"template\":\"page\"}"), json);
  }

  @Test
  void jaxbRoundTripsParamMaps() throws Exception {
    PSContentListSummary summary = new PSContentListSummary();
    summary.setName("NightCl");
    summary.setExpander("sys_SiteTemplateExpander");
    summary.setType("Incremental");
    summary.setEditionType("Publish");
    Map<String, String> generatorParams = new LinkedHashMap<>();
    generatorParams.put("query", "select 1");
    summary.setGeneratorParams(generatorParams);
    Map<String, String> expanderParams = new LinkedHashMap<>();
    expanderParams.put("template", "page");
    summary.setExpanderParams(expanderParams);

    var context = jakarta.xml.bind.JAXBContext.newInstance(PSContentListSummary.class);
    var writer = context.createMarshaller();
    var reader = context.createUnmarshaller();
    java.io.StringWriter out = new java.io.StringWriter();
    writer.marshal(summary, out);
    PSContentListSummary restored =
        (PSContentListSummary) reader.unmarshal(new java.io.StringReader(out.toString()));
    assertEquals("sys_SiteTemplateExpander", restored.getExpander());
    assertEquals("Incremental", restored.getType());
    assertEquals("Publish", restored.getEditionType());
    assertEquals(Map.of("query", "select 1"), restored.getGeneratorParams());
    assertEquals(Map.of("template", "page"), restored.getExpanderParams());
  }
}
