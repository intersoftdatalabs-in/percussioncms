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
package com.percussion.rest.migration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.JacksonContextResolver;
import jakarta.ws.rs.WebApplicationException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@Tag("UnitTest")
class LegacyDefinitionXmlMigrationResourceTest {

  @Test
  void getStatusDelegatesRescanFlagAndReturnsStatus() {
    ILegacyDefinitionXmlMigrationAdaptor adaptor = mock(ILegacyDefinitionXmlMigrationAdaptor.class);
    LegacyDefinitionXmlStatus expected = new LegacyDefinitionXmlStatus();
    expected.setClean(true);
    when(adaptor.getStatus(true)).thenReturn(expected);

    LegacyDefinitionXmlMigrationResource resource =
        new LegacyDefinitionXmlMigrationResource(adaptor);
    assertSame(expected, resource.getStatus(true));
    verify(adaptor).getStatus(true);
  }

  @Test
  void getStatusDefaultsToNoRescan() {
    ILegacyDefinitionXmlMigrationAdaptor adaptor = mock(ILegacyDefinitionXmlMigrationAdaptor.class);
    LegacyDefinitionXmlStatus expected = new LegacyDefinitionXmlStatus();
    when(adaptor.getStatus(false)).thenReturn(expected);

    assertSame(expected, new LegacyDefinitionXmlMigrationResource(adaptor).getStatus(false));
    verify(adaptor).getStatus(false);
  }

  @Test
  void mapsForbiddenAndMissingAdaptor() {
    ILegacyDefinitionXmlMigrationAdaptor forbidden = mock(ILegacyDefinitionXmlMigrationAdaptor.class);
    when(forbidden.getStatus(false)).thenThrow(new SecurityException("Admin role required"));
    WebApplicationException ex403 =
        assertThrows(
            WebApplicationException.class,
            () -> new LegacyDefinitionXmlMigrationResource(forbidden).getStatus(false));
    assertEquals(403, ex403.getResponse().getStatus());

    ILegacyDefinitionXmlMigrationAdaptor failing = mock(ILegacyDefinitionXmlMigrationAdaptor.class);
    when(failing.getStatus(false)).thenThrow(new RuntimeException("boom"));
    WebApplicationException ex500 =
        assertThrows(
            WebApplicationException.class,
            () -> new LegacyDefinitionXmlMigrationResource(failing).getStatus(false));
    assertEquals(500, ex500.getResponse().getStatus());

    WebApplicationException ex503 =
        assertThrows(
            WebApplicationException.class,
            () -> new LegacyDefinitionXmlMigrationResource().getStatus(false));
    assertEquals(503, ex503.getResponse().getStatus());
  }

  @Test
  void jacksonContextResolverUsesWrapRootValue() {
    ObjectMapper mapper = new JacksonContextResolver().getContext(LegacyDefinitionXmlStatus.class);
    ObjectMapper treeMapper = JsonMapper.builder().build();

    LegacyDefinitionXmlStatus status = new LegacyDefinitionXmlStatus();
    status.setGeneratedAt(Instant.parse("2026-12-03T00:00:00Z"));
    status.setDetectionRan(true);
    status.setDetectionSource("ON_DEMAND");
    status.setClean(false);
    status.setLegacyFileCount(2);
    status.setMalformedFileCount(1);
    status.setWidgetCount(2);
    status.setGuidanceDocIds(List.of("admin-definition-xml-dual-run"));
    status.setSummary("2 legacy file(s), 1 malformed file(s) still on disk.");
    status.setFindings(
        List.of(new LegacyDefinitionXmlFinding("WIDGET", "/srv/cms/rxconfig/Widgets/a.xml", false)));
    status.setFindingsTruncated(false);

    String json = mapper.writeValueAsString(status);
    JsonNode root = treeMapper.readTree(json);
    assertTrue(root.has("LegacyDefinitionXmlStatus"));
    JsonNode inner = root.get("LegacyDefinitionXmlStatus");
    assertTrue(inner.get("findings").isArray());
    assertTrue(inner.get("guidanceDocIds").isArray());
    assertEquals("ON_DEMAND", inner.get("detectionSource").asString());

    LegacyDefinitionXmlStatus decoded =
        mapper.readValue(json, LegacyDefinitionXmlStatus.class);
    assertEquals(2, decoded.getLegacyFileCount());
    assertEquals(1, decoded.getFindings().size());
    assertEquals("WIDGET", decoded.getFindings().get(0).getKind());
  }
}
