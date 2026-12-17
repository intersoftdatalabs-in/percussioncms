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

package com.percussion.rest.contenttypes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the #8348 FTS field flags on {@link ContentTypeField} and {@code
 * lookupParams} on {@link ContentTypeChoiceCatalog} / {@link ContentTypeChoiceFilter}.
 */
@Tag("UnitTest")
public class ContentTypeFtsAndLookupParamsSerialDeserialTest {

  @Test
  public void fieldFtsFlagsRoundTrip() {
    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeField.class);
    ContentTypeField field = new ContentTypeField();
    field.setName("summary");
    field.setVisibleToGlobalQuery(false);
    field.setEnableTransformation(true);
    field.setTokenizeSearchContent(true);
    field.setUserCustomizable(false);

    String json = mapper.writeValueAsString(field);
    assertTrue(json.contains("\"visibleToGlobalQuery\":false"), json);
    assertTrue(json.contains("\"enableTransformation\":true"), json);
    assertTrue(json.contains("\"tokenizeSearchContent\":true"), json);
    assertTrue(json.contains("\"userCustomizable\":false"), json);

    ContentTypeField roundTrip = mapper.readValue(json, ContentTypeField.class);
    assertEquals(Boolean.FALSE, roundTrip.getVisibleToGlobalQuery());
    assertEquals(Boolean.TRUE, roundTrip.getEnableTransformation());
    assertEquals(Boolean.TRUE, roundTrip.getTokenizeSearchContent());
    assertEquals(Boolean.FALSE, roundTrip.getUserCustomizable());
  }

  @Test
  public void fieldFtsFlagsOmittedWhenNull() {
    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeField.class);
    ContentTypeField field = new ContentTypeField();
    field.setName("summary");

    String json = mapper.writeValueAsString(field);
    assertFalse(json.contains("visibleToGlobalQuery"), json);
    assertFalse(json.contains("enableTransformation"), json);
    assertFalse(json.contains("tokenizeSearchContent"), json);
    assertFalse(json.contains("userCustomizable"), json);
  }

  @Test
  public void catalogLookupParamsRoundTrip() {
    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeChoiceCatalog.class);
    ContentTypeChoiceCatalog catalog = new ContentTypeChoiceCatalog();
    catalog.setType("internalLookup");
    catalog.setLookupHref("../sys_lookup/foo.xml");
    catalog.setLookupParams(List.of(new ContentTypeChoiceLookupParam("q", "abc")));

    ContentTypeChoiceFilter filter = new ContentTypeChoiceFilter();
    filter.setDependentFields(List.of(new ContentTypeChoiceFilterField("category", "optional")));
    filter.setLookupHref("../sys_lookup/filter.xml");
    filter.setLookupParams(List.of(new ContentTypeChoiceLookupParam("site", "main")));
    catalog.setFilter(filter);

    String json = mapper.writeValueAsString(catalog);
    assertTrue(json.contains("\"lookupParams\""), json);

    ContentTypeChoiceCatalog roundTrip = mapper.readValue(json, ContentTypeChoiceCatalog.class);
    assertEquals("q", roundTrip.getLookupParams().get(0).getName());
    assertEquals("abc", roundTrip.getLookupParams().get(0).getValue());
    assertEquals("site", roundTrip.getFilter().getLookupParams().get(0).getName());
    assertEquals("main", roundTrip.getFilter().getLookupParams().get(0).getValue());
  }
}
