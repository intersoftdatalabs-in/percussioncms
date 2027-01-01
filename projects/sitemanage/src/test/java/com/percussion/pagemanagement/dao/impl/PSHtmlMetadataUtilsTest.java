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
package com.percussion.pagemanagement.dao.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.percussion.pagemanagement.data.PSHtmlMetadata;
import org.junit.jupiter.api.Test;

/** Unit tests for {@link PSHtmlMetadataUtils} (#9803). */
class PSHtmlMetadataUtilsTest {

  private static PSHtmlMetadata fullMetadata(String description) {
    PSHtmlMetadata metadata = new PSHtmlMetadata();
    metadata.setId("1-101-7");
    metadata.setAdditionalHeadContent("<meta name=\"head\">");
    metadata.setAfterBodyStartContent("after-start");
    metadata.setBeforeBodyCloseContent("before-close");
    metadata.setProtectedRegion("region-1");
    metadata.setProtectedRegionText("Region text");
    metadata.setDescription(description);
    return metadata;
  }

  @Test
  void copyCopiesAllFieldsIncludingDescription() {
    PSHtmlMetadata from = fullMetadata("Template description");
    PSHtmlMetadata to = new PSHtmlMetadata();

    PSHtmlMetadataUtils.copy(from, to);

    assertEquals("<meta name=\"head\">", to.getAdditionalHeadContent());
    assertEquals("after-start", to.getAfterBodyStartContent());
    assertEquals("before-close", to.getBeforeBodyCloseContent());
    assertEquals("region-1", to.getProtectedRegion());
    assertEquals("Region text", to.getProtectedRegionText());
    assertEquals("Template description", to.getDescription());
  }

  @Test
  void copyClearsDescriptionWhenSourceIsNull() {
    PSHtmlMetadata from = fullMetadata(null);
    PSHtmlMetadata to = fullMetadata("stale description");

    PSHtmlMetadataUtils.copy(from, to);

    assertNull(to.getDescription());
  }
}
