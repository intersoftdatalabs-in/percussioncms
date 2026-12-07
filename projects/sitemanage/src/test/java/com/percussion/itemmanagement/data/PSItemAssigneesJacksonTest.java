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
package com.percussion.itemmanagement.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.json.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire shape of {@code PSItemAssignees} through the production sitemanage
 * Jackson provider (#7811).
 *
 * <p>GET responses arrive wrapped ({@code ItemAssignees}, like every other
 * {@code @XmlRootElement} DTO under {@code WRAP_ROOT_VALUE}). The editor host
 * POSTs the same wrapped root: the deployed provider rejects the flat shape,
 * so the client and server pin the wrapped contract here and can never
 * drift.</p>
 */
class PSItemAssigneesJacksonTest {

  private static final ObjectMapper MAPPER =
      new JacksonContextResolver().getContext(PSItemAssignees.class);

  @Test
  void wrappedGetResponseUnwraps() throws Exception {
    PSItemAssignees read =
        MAPPER.readValue(
            "{\"ItemAssignees\":{\"itemId\":\"42\",\"assignees\":[\"alice\", \"bob\"]}}",
            PSItemAssignees.class);
    assertEquals("42", read.getItemId());
    assertEquals(List.of("alice", "bob"), read.getAssignees());
  }

  @Test
  void wrappedPostBodyDeserializes() throws Exception {
    PSItemAssignees read =
        MAPPER.readValue(
            "{\"ItemAssignees\":{\"itemId\":\"42\",\"assignees\":[\"alice\"]}}",
            PSItemAssignees.class);
    assertEquals("42", read.getItemId());
    assertEquals(List.of("alice"), read.getAssignees());
  }

  @Test
  void serializedResponseCarriesTheWrapper() throws Exception {
    PSItemAssignees body = new PSItemAssignees();
    body.setItemId("42");
    body.setAssignees(List.of("alice"));
    assertTrue(MAPPER.writeValueAsString(body).contains("\"ItemAssignees\""));
  }
}
