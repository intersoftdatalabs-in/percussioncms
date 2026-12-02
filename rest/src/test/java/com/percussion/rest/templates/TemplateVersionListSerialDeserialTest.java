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
package com.percussion.rest.templates;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for {@link TemplateVersionList} under WRAP_ROOT_VALUE / UNWRAP_ROOT_VALUE.
 *
 * <p>The page is deliberately a POJO envelope rather than an {@code ArrayList} subclass: Jackson
 * serializes collection subclasses as bare arrays and would silently drop {@code total}, leaving
 * history clients without a page count (#7569 Codex P2 round 2).
 */
@Tag("UnitTest")
public class TemplateVersionListSerialDeserialTest {

  private final ObjectMapper pageMapper =
      new JacksonContextResolver().getContext(TemplateVersionList.class);

  @Test
  public void serializesPageWithVersionsAndTotal() {
    TemplateVersion v = new TemplateVersion();
    v.setTemplateId(42L);
    v.setTemplateName("perc.page");
    v.setRevision(2);
    v.setActor("Admin");
    TemplateVersionList page = new TemplateVersionList(List.of(v), 2L, 0, 50);

    String json = pageMapper.writeValueAsString(page);

    assertTrue(json.contains("\"TemplateVersionList\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"versions\""), json);
    assertTrue(json.contains("\"total\""), json);
    assertTrue(json.contains("perc.page"), json);
  }

  @Test
  public void deserializesWrappedPageWithVersions() {
    String json =
        "{\"TemplateVersionList\":{"
            + "\"versions\":[{"
            + "\"templateId\":42,"
            + "\"templateName\":\"perc.page\","
            + "\"revision\":2,"
            + "\"actor\":\"Admin\""
            + "}],"
            + "\"total\":2,"
            + "\"offset\":0,"
            + "\"limit\":50"
            + "}}";

    TemplateVersionList page = pageMapper.readValue(json, TemplateVersionList.class);

    assertEquals(2L, page.getTotal());
    assertEquals(0, page.getOffset());
    assertEquals(50, page.getLimit());
    assertNotNull(page.getVersions());
    assertEquals(1, page.getVersions().size());
    assertEquals(2, page.getVersions().get(0).getRevision());
  }
}
