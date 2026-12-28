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

package com.percussion.rest.views;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the writable execution/placement fields added to {@link ViewDef} (#9360,
 * parent #1690): {@code maximumResultSize}, {@code caseSensitive}, {@code userCustomizable}, and
 * {@code useExternalSearch}. Presence marker accessors must stay off the wire, and an explicit
 * {@code false} must be distinguishable from an omitted boolean.
 */
@Tag("UnitTest")
public class ViewDefWriteSettingsSerialTest {

  private final ObjectMapper mapper = new JacksonContextResolver().getContext(ViewDef.class);

  @Test
  public void viewDefSerializesExecutionSettings() {
    ViewDef def = new ViewDef();
    def.setParentCategory(3);
    def.setMaximumResultSize(-1);
    def.setCaseSensitive(true);
    def.setUserCustomizable(true);
    def.setUseExternalSearch(true);

    String json = mapper.writeValueAsString(def);

    for (String prop :
        new String[] {
          "parentCategory",
          "maximumResultSize",
          "caseSensitive",
          "userCustomizable",
          "useExternalSearch"
        }) {
      assertTrue(json.contains("\"" + prop + "\""), prop + " missing from " + json);
    }
    for (String internal :
        new String[] {
          "caseSensitiveSet",
          "userCustomizableSet",
          "useExternalSearchSet",
          "hasCaseSensitive",
          "hasUserCustomizable",
          "hasUseExternalSearch"
        }) {
      assertFalse(json.contains(internal), internal + " leaked onto the wire: " + json);
    }
  }

  @Test
  public void viewDefDeserializesExplicitFalseAsPresent() {
    String json =
        "{\"ViewDef\":{\"name\":\"MyView\",\"parentCategory\":2,"
            + "\"maximumResultSize\":75,\"caseSensitive\":false,"
            + "\"userCustomizable\":false,\"useExternalSearch\":false}}";

    ViewDef def = mapper.readValue(json, ViewDef.class);

    assertEquals(2, def.getParentCategory());
    assertEquals(75, def.getMaximumResultSize());
    assertFalse(def.isCaseSensitive());
    assertFalse(def.isUserCustomizable());
    assertFalse(def.isUseExternalSearch());
    assertTrue(def.hasCaseSensitive(), "explicit false must set the presence marker");
    assertTrue(def.hasUserCustomizable(), "explicit false must set the presence marker");
    assertTrue(def.hasUseExternalSearch(), "explicit false must set the presence marker");
  }

  @Test
  public void viewDefOmittedBooleansAreNotPresent() {
    String json = "{\"ViewDef\":{\"name\":\"MyView\"}}";

    ViewDef def = mapper.readValue(json, ViewDef.class);

    assertEquals(0, def.getMaximumResultSize());
    assertFalse(def.hasCaseSensitive());
    assertFalse(def.hasUserCustomizable());
    assertFalse(def.hasUseExternalSearch());
    assertFalse(def.isCaseSensitive());
    assertFalse(def.isUserCustomizable());
    assertFalse(def.isUseExternalSearch());
  }
}
