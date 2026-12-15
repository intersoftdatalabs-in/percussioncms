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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.Guid;
import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Workflow graph canonical GUID for Developer Object ACL (#8209, FR §4.2 / SE-04). */
@Tag("UnitTest")
public class WorkflowGraphGuidSerialDeserialTest {

  @Test
  public void graphGuidRoundTripWithRootWrap() {
    WorkflowGraph graph = new WorkflowGraph();
    graph.setWorkflowName("My Workflow");
    graph.setGuid(new Guid("0-23-42"));

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowGraph.class);
    String json = mapper.writeValueAsString(graph);
    assertTrue(json.contains("My Workflow"), json);
    assertTrue(json.contains("0-23-42"), json);

    WorkflowGraph roundTrip = mapper.readValue(json, WorkflowGraph.class);
    assertEquals("My Workflow", roundTrip.getWorkflowName());
    assertNotNull(roundTrip.getGuid());
    assertEquals("0-23-42", roundTrip.getGuid().getStringValue());
  }

  @Test
  public void graphWithoutGuidOmitsGuid() {
    WorkflowGraph graph = new WorkflowGraph();
    graph.setWorkflowName("My Workflow");

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowGraph.class);
    WorkflowGraph roundTrip = mapper.readValue(mapper.writeValueAsString(graph), WorkflowGraph.class);
    assertEquals("My Workflow", roundTrip.getWorkflowName());
    assertNull(roundTrip.getGuid());
  }
}
