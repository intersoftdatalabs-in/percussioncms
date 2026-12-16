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
package com.percussion.rest.displayformat;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;

/**
 * Presence tracking for usage flags on {@link DisplayFormat} write bodies (#8347). Omitted flags
 * must not be confused with explicit {@code false}.
 */
public class DisplayFormatUsageFlagPresenceTest {

  private static ObjectMapper mapper() {
    return JsonMapper.builder().build();
  }

  @Test
  public void omittedFlagsAreNotMarkedSpecified() throws Exception {
    DisplayFormat parsed = mapper().readValue("{\"name\":\"MyFmt\"}", DisplayFormat.class);
    assertFalse(parsed.isValidForFolderSpecified());
    assertFalse(parsed.isValidForViewsAndSearchesSpecified());
    assertFalse(parsed.isValidForRelatedContentSpecified());
  }

  @Test
  public void explicitFalseFlagIsMarkedSpecified() throws Exception {
    DisplayFormat parsed =
        mapper()
            .readValue(
                "{\"name\":\"MyFmt\",\"validForFolder\":false,\"validForViewsAndSearches\":true}",
                DisplayFormat.class);
    assertTrue(parsed.isValidForFolderSpecified());
    assertFalse(parsed.isValidForFolder());
    assertTrue(parsed.isValidForViewsAndSearchesSpecified());
    assertTrue(parsed.isValidForViewsAndSearches());
    assertFalse(parsed.isValidForRelatedContentSpecified());
  }

  @Test
  public void presenceHelpersAreNotSerialized() throws Exception {
    DisplayFormat format = new DisplayFormat();
    format.setName("MyFmt");
    format.setValidForFolder(true);
    String json = mapper().writeValueAsString(format);
    assertTrue(json.contains("\"validForFolder\":true"), json);
    assertFalse(json.contains("Specified"), json);
  }
}
