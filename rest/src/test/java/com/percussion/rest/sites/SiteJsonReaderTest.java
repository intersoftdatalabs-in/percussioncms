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

package com.percussion.rest.sites;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/**
 * #8177: present {@code associatedTemplates: []} is an empty list (clear), omitted stays
 * {@code null} (preserve) — the CXF UNWRAP_ROOT_VALUE empty-array quirk also affects Site PUTs
 * (same contract as {@code TemplateDetailJsonReader} #4465).
 */
class SiteJsonReaderTest {

  @Test
  void parse_emptyAssociatedTemplatesArrayIsEmptyListNotNull() {
    Site s = SiteJsonReader.parse("{\"Site\":{\"name\":\"EI\",\"associatedTemplates\":[]}}");
    assertEquals("EI", s.getName());
    assertNotNull(s.getAssociatedTemplates());
    assertTrue(s.getAssociatedTemplates().isEmpty());
  }

  @Test
  void parse_omittedAssociatedTemplatesStaysNull() {
    Site s = SiteJsonReader.parse("{\"Site\":{\"name\":\"EI\"}}");
    assertEquals("EI", s.getName());
    assertNull(s.getAssociatedTemplates());
  }

  @Test
  void parse_associatedTemplatesPresentIsParsed() {
    Site s =
        SiteJsonReader.parse(
            "{\"Site\":{\"name\":\"EI\",\"associatedTemplates\":[{\"name\":\"site.base\"}]}}");
    assertNotNull(s.getAssociatedTemplates());
    assertEquals(1, s.getAssociatedTemplates().size());
    assertEquals("site.base", s.getAssociatedTemplates().get(0).getName());
  }

  @Test
  void parse_nullAssociatedTemplatesStaysNull() {
    Site s = SiteJsonReader.parse("{\"Site\":{\"name\":\"EI\",\"associatedTemplates\":null}}");
    assertNull(s.getAssociatedTemplates());
  }

  @Test
  void parse_bareBodyWithoutEnvelope() {
    Site s = SiteJsonReader.parse("{\"name\":\"EI\",\"associatedTemplates\":[]}");
    assertEquals("EI", s.getName());
    assertNotNull(s.getAssociatedTemplates());
    assertTrue(s.getAssociatedTemplates().isEmpty());
  }
}
