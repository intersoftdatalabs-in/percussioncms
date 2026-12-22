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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

import com.percussion.services.error.PSNotFoundException;
import com.percussion.sitemanage.data.PSSectionNode;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * GET /section/tree/{site} must return an empty 200 tree for missing NavTree (#3218).
 */
class PSSiteSectionRestServiceLoadTreeEmptyTest {

  @Mock private PSSiteSectionService siteSectionService;

  private PSSiteSectionRestService rest;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    rest = new PSSiteSectionRestService(siteSectionService);
  }

  @Test
  void loadTreePassesThroughCreatedRoot() throws Exception {
    PSSectionNode created = new PSSectionNode();
    created.setId("0-101-360");
    created.setTitle("Corporate_Investments");
    created.setFolderPath("//Sites/CorporateInvestments");
    created.setChildNodes(java.util.Collections.emptyList());
    when(siteSectionService.loadTree("Corporate_Investments")).thenReturn(created);

    PSSectionNode tree = rest.loadTree("Corporate_Investments");
    assertEquals("0-101-360", tree.getId());
    assertEquals("Corporate_Investments", tree.getTitle());
    assertTrue(tree.getChildNodes().isEmpty());
  }

  @Test
  void loadTreeReturnsServiceEmptyTree() throws Exception {
    when(siteSectionService.loadTree("Demo"))
        .thenReturn(PSSectionNode.emptyTree("Demo", "//Sites/Demo"));

    PSSectionNode tree = rest.loadTree("Demo");
    assertNotNull(tree);
    assertNull(tree.getId());
    assertTrue(tree.getChildNodes().isEmpty());
    assertEquals("Demo", tree.getTitle());
  }

  @Test
  void loadTreeMapsMissingNavTreeExceptionToEmpty() throws Exception {
    when(siteSectionService.loadTree("Demo"))
        .thenThrow(
            new IPSSiteSectionService.PSSiteSectionException(
                "Cannot find navigation tree for site: Demo"));

    PSSectionNode tree = rest.loadTree("Demo");
    assertNotNull(tree);
    assertNull(tree.getId());
    assertTrue(tree.getChildNodes().isEmpty());
  }

  @Test
  void loadTreeMapsUnknownSiteTo404() throws Exception {
    // Unknown site must be a client 404 (consistent with GET /services/sites/{name}),
    // not a rethrown runtime exception that the mapper turns into a 500 (#8857).
    when(siteSectionService.loadTree("Missing"))
        .thenThrow(new PSNotFoundException("site Missing"));
    var ex =
        assertThrows(
            jakarta.ws.rs.WebApplicationException.class, () -> rest.loadTree("Missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void loadTreeRethrowsUnrelatedSectionErrors() throws Exception {
    when(siteSectionService.loadTree("Demo"))
        .thenThrow(new IPSSiteSectionService.PSSiteSectionException("database unavailable"));
    assertThrows(
        IPSSiteSectionService.PSSiteSectionException.class, () -> rest.loadTree("Demo"));
  }

  @Test
  void loadTreeDoesNotMapType315FailureToEmptyTree() throws Exception {
    when(siteSectionService.loadTree("Corporate_Investments"))
        .thenThrow(
            new RuntimeException(
                "Failed to find items by IDs: No content type info found for content type id: 315"));
    assertThrows(RuntimeException.class, () -> rest.loadTree("Corporate_Investments"));
  }
}
