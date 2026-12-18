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
 * Wire contract for edition pre/post tasks under WRAP_ROOT_VALUE (#8399). The SPA posts {@code
 * {"editionTask":{...,"params":{"k":"v"}}}}; a flat body does not bind.
 */
@Tag("UnitTest")
class PSEditionTaskSummaryJacksonTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(PSEditionTaskSummary.class);

  @Test
  void deserializesWrappedEditionTaskWithParams() {
    String json =
        "{\"editionTask\":{\"extensionName\":\"Java/global/percussion/task/perc_AntEditionTask\"," // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are the CMS extension-name separator, not an OS path.
            + "\"continueOnFailure\":true,\"phase\":\"pre\"," // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths.
            + "\"params\":{\"ant_file\":\"copy-resources.xml\"}}}"; // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths.
    PSEditionTaskSummary body = mapper.readValue(json, PSEditionTaskSummary.class);
    assertEquals("Java/global/percussion/task/perc_AntEditionTask", body.getExtensionName()); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are the CMS extension-name separator, not an OS path.
    assertEquals(Boolean.TRUE, body.getContinueOnFailure());
    assertEquals("pre", body.getPhase());
    assertEquals(Map.of("ant_file", "copy-resources.xml"), body.getParams());
  }

  // Note (#8399): live CXF binding accepts only the JAXB entry form for the params Map
  // ({@code {entry:[{key,value}]}}), which the SPA sends; this resolver-only harness binds the
  // plain object form. The entry form is pinned by the live H2 Playwright spec instead.

  @Test
  void serializesWrappedEditionTask() {
    PSEditionTaskSummary task = new PSEditionTaskSummary();
    task.setTaskId("501");
    task.setEditionId("11");
    task.setExtensionName("someExtension");
    task.setContinueOnFailure(Boolean.FALSE);
    task.setSequence(-1);
    task.setPhase("pre");
    Map<String, String> params = new LinkedHashMap<>();
    params.put("k", "v");
    task.setParams(params);

    String json = mapper.writeValueAsString(task).replaceAll("\\s+", "");
    assertTrue(json.startsWith("{\"editionTask\":{"), json);
    assertTrue(json.contains("\"phase\":\"pre\""), json);
    assertTrue(json.contains("\"params\":{\"k\":\"v\"}"), json);
  }

  @Test
  void jaxbRoundTripsParamsMap() throws Exception {
    PSEditionTaskSummary task = new PSEditionTaskSummary();
    task.setTaskId("501");
    task.setExtensionName("someExtension");
    task.setContinueOnFailure(Boolean.TRUE);
    task.setSequence(-1);
    task.setPhase("pre");
    Map<String, String> params = new LinkedHashMap<>();
    params.put("ant_file", "copy.xml");
    task.setParams(params);

    var context = jakarta.xml.bind.JAXBContext.newInstance(PSEditionTaskSummary.class);
    var writer = context.createMarshaller();
    var reader = context.createUnmarshaller();
    java.io.StringWriter out = new java.io.StringWriter();
    writer.marshal(task, out);
    PSEditionTaskSummary restored =
        (PSEditionTaskSummary)
            reader.unmarshal(new java.io.StringReader(out.toString()));
    assertEquals("someExtension", restored.getExtensionName());
    assertEquals(Map.of("ant_file", "copy.xml"), restored.getParams());
  }

  @Test
  void editionSummaryCarriesEditionTypeAndPubServerId() {
    ObjectMapper editionMapper =
        new JacksonContextResolver().getContext(PSEditionSummary.class);
    String json =
        "{\"edition\":{\"name\":\"NightEd\",\"siteId\":\"42\","
            + "\"editionType\":\"NORMAL\",\"pubServerId\":\"77\"}}"; // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths.
    PSEditionSummary body = editionMapper.readValue(json, PSEditionSummary.class);
    assertEquals("NORMAL", body.getEditionType());
    assertEquals("77", body.getPubServerId());
  }
}
