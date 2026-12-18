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

package com.percussion.rest.workflows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Step-write body and graph node: Jackson root-wrap round-trip for the publishing eligibility ({@code
 * contentValidValue}), description, and sort order fields (#8401). Omitted fields stay off the wire.
 */
@Tag("UnitTest")
public class WorkflowStepWriteSerialDeserialTest {

  @Test
  public void writeBodyRoundTripCarriesEligibilityFields() {
    WorkflowStepWrite body = new WorkflowStepWrite();
    body.setName("Legal Review");
    body.setAfterStep("Draft");
    body.setContentValidValue("y");
    body.setDescription("Legal sign-off before publish");
    body.setSortOrder(40);

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowStepWrite.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("WorkflowStepWrite"), json);
    assertTrue(json.contains("contentValidValue"), json);
    assertTrue(json.contains("\"y\""), json);
    assertTrue(json.contains("Legal sign-off before publish"), json);
    assertTrue(json.contains("40"), json);

    WorkflowStepWrite roundTrip = mapper.readValue(json, WorkflowStepWrite.class);
    assertEquals("Legal Review", roundTrip.getName());
    assertEquals("Draft", roundTrip.getAfterStep());
    assertEquals("y", roundTrip.getContentValidValue());
    assertEquals("Legal sign-off before publish", roundTrip.getDescription());
    assertEquals(Integer.valueOf(40), roundTrip.getSortOrder());
  }

  @Test
  public void omittedEligibilityFieldsStayOffWire() {
    WorkflowStepWrite body = new WorkflowStepWrite();
    body.setName("Review");

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowStepWrite.class);
    String json = mapper.writeValueAsString(body);
    assertFalse(json.contains("contentValidValue"), json);
    assertFalse(json.contains("description"), json);
    assertFalse(json.contains("sortOrder"), json);

    WorkflowStepWrite roundTrip = mapper.readValue(json, WorkflowStepWrite.class);
    assertNull(roundTrip.getContentValidValue());
    assertNull(roundTrip.getDescription());
    assertNull(roundTrip.getSortOrder());
  }

  @Test
  public void graphNodeSerializesEligibilityFields() {
    WorkflowGraph.Node node = new WorkflowGraph.Node("Archive", "Retired content", "x", 90);

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowGraph.class);
    String json = mapper.writeValueAsString(node);
    assertTrue(json.contains("Retired content"), json);
    assertTrue(json.contains("contentValidValue"), json);
    assertTrue(json.contains("\"x\""), json);
    assertTrue(json.contains("90"), json);
  }
}
