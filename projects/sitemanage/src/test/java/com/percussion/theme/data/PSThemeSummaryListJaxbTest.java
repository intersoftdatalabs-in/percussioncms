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
package com.percussion.theme.data;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.sitemanage.json.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Theme catalog wire verification for the Design SPA theme/CSS editor (issue #8395).
 *
 * <p>{@code GET /pagemanagement/theme/summary/all} uses {@code PSThemeSummaryList}; CXF/JAXB
 * requires a no-arg constructor for wrapped list types. Without it the endpoint returned HTTP 500
 * with {@code IllegalAnnotationException: PSThemeSummaryList does not have a no-arg default
 * constructor}. The same applies to {@code PSRichTextCustomStyleList}.</p>
 */
public class PSThemeSummaryListJaxbTest {

  @Test
  void themeSummaryListMaterializesAndSerializesJson() throws Exception {
    var list = new PSThemeSummaryList();
    var theme = new PSThemeSummary();
    theme.setName("perc-default");
    theme.setCssFilePath("perc-default.css");
    list.add(theme);

    assertTrue(list.size() == 1);
    var mapper = new JacksonContextResolver().getContext(PSThemeSummaryList.class);
    var json = mapper.writeValueAsString(new PSThemeSummaryList(List.of(theme)));
    assertNotNull(json);
    assertTrue(json.contains("\"ThemeSummary\""));
    assertTrue(json.contains("\"perc-default\""));
    assertTrue(json.contains("\"perc-default.css\""));
    assertTrue(new PSThemeSummaryList(List.of(theme)).get(0).getName().equals("perc-default"));
    // JAXB context/marshaller construction must succeed (no-arg constructor present).
    assertNotNull(PSSerializerUtils.marshal(new PSThemeSummaryList()));
  }

  @Test
  void richTextCustomStyleListMaterializes() {
    var list = new PSRichTextCustomStyleList();
    assertTrue(list.isEmpty());
  }
}
