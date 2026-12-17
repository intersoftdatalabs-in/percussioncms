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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire round-trip for the {@code PUT .../controlProperties} body used by the Developer Content
 * Types choice editor (#8348): empty {@code properties} plus a lookup catalog carrying {@code
 * lookupParams} on both the lookup and filter requests under WRAP_ROOT_VALUE /
 * UNWRAP_ROOT_VALUE.
 */
@Tag("UnitTest")
public class ContentTypeFieldControlPropertiesWireTest {

  private static final String WIRE_JSON =
      """
      {"ContentTypeFieldControlProperties":{"properties":[],"choices":{"type":"internalLookup",\
      "sortOrder":"ascending","lookupHref":"../sys_lookup/qa8348.xml","lookupParams":[\
      {"name":"q8348","value":"v8348"}],"filter":{"lookupHref":"../sys_lookup/qa8348-filter.xml",\
      "dependentFields":[{"fieldRef":"title","dependencyType":"optional"}],"lookupParams":[\
      {"name":"flang8348","value":"fval8348"}]}}}}
      """;

  @Test
  public void controlPropertiesPutBody_unwrapsWithLookupParams() {
    ObjectMapper mapper =
        new JacksonContextResolver().getContext(ContentTypeFieldControlProperties.class);
    ContentTypeFieldControlProperties body =
        mapper.readValue(WIRE_JSON, ContentTypeFieldControlProperties.class);

    assertNotNull(body.getProperties(), "empty properties list must survive unwrap");
    assertTrue(body.getProperties().isEmpty());
    assertNotNull(body.getChoices());
    assertEquals(1, body.getChoices().getLookupParams().size());
    assertEquals("q8348", body.getChoices().getLookupParams().get(0).getName());
    assertEquals(1, body.getChoices().getFilter().getLookupParams().size());
    assertEquals("flang8348", body.getChoices().getFilter().getLookupParams().get(0).getName());
  }

  @Test
  public void controlPropertiesResponse_serializesWithLookupParams() {
    ObjectMapper mapper =
        new JacksonContextResolver().getContext(ContentTypeFieldControlProperties.class);
    ContentTypeFieldControlProperties body = new ContentTypeFieldControlProperties();
    body.setProperties(List.of());
    ContentTypeChoiceCatalog choices = new ContentTypeChoiceCatalog();
    choices.setType("internalLookup");
    choices.setLookupHref("../sys_lookup/foo.xml");
    choices.setLookupParams(List.of(new ContentTypeChoiceLookupParam("q", "abc")));
    body.setChoices(choices);

    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("\"ContentTypeFieldControlProperties\""), json);
    assertTrue(json.contains("\"lookupParams\""), json);
    ContentTypeFieldControlProperties roundTrip =
        mapper.readValue(json, ContentTypeFieldControlProperties.class);
    assertEquals("q", roundTrip.getChoices().getLookupParams().get(0).getName());
  }

  @Test
  public void jsonReader_bindsWrappedBodyWithEmptyPropertiesAndLookupParams() {
    ContentTypeFieldControlProperties body =
        ContentTypeFieldControlPropertiesJsonReader.parse(WIRE_JSON);
    assertNotNull(body.getProperties(), "empty properties list must survive reader");
    assertTrue(body.getProperties().isEmpty());
    assertNotNull(body.getChoices());
    assertEquals(1, body.getChoices().getLookupParams().size());
    assertEquals("q8348", body.getChoices().getLookupParams().get(0).getName());
    assertEquals("v8348", body.getChoices().getLookupParams().get(0).getValue());
    assertEquals(1, body.getChoices().getFilter().getLookupParams().size());
    assertEquals(
        "flang8348", body.getChoices().getFilter().getLookupParams().get(0).getName());
  }

  @Test
  public void jsonReader_bindsFlatBody() {
    ContentTypeFieldControlProperties body =
        ContentTypeFieldControlPropertiesJsonReader.parse(
            "{\"properties\":[{\"name\":\"width\",\"value\":\"400\"}],"
                + "\"choices\":{\"type\":\"internalLookup\","
                + "\"lookupHref\":\"../sys_lookup/x.xml\","
                + "\"lookupParams\":[{\"name\":\"q\",\"value\":\"v\"}]}}");
    assertEquals(1, body.getProperties().size());
    assertEquals("width", body.getProperties().get(0).getName());
    assertEquals("q", body.getChoices().getLookupParams().get(0).getName());
  }

  @Test
  public void jsonReader_blankIsEmptyEnvelopeAndArrayIs400() {
    ContentTypeFieldControlProperties blank = ContentTypeFieldControlPropertiesJsonReader.parse(" ");
    assertNotNull(blank);
    assertTrue(blank.getProperties() == null);
    assertThrows(
        WebApplicationException.class, () -> ContentTypeFieldControlPropertiesJsonReader.parse("[1]"));
  }
}
