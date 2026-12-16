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

package com.percussion.rest.searches;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import com.percussion.rest.views.ViewDef;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the FTS / folder-scope fields added to {@link SearchDef} and {@link ViewDef}
 * (UI-06 / UI-07, parent #1690). Property names mirror {@code PSSearch.PROP_*} so the adaptors can
 * map them without translation.
 */
@Tag("UnitTest")
public class SearchViewFtsFolderScopeSerialTest {

  private final ObjectMapper searchMapper =
      new JacksonContextResolver().getContext(SearchDef.class);
  private final ObjectMapper viewMapper = new JacksonContextResolver().getContext(ViewDef.class);

  @Test
  public void searchDefSerializesFtsAndFolderScope() {
    SearchDef def = new SearchDef();
    def.setSearchEngineType("external");
    def.setUseExternalSearch(true);
    def.setSearchMode("simple");
    def.setFullTextQuery("foo bar");
    def.setQueryType("32");
    def.setExpansionLevel("2");
    def.setBodyFilter("body");
    def.setFolderPath("//Sites/Default");
    def.setIncludeSubFolders(true);

    String json = searchMapper.writeValueAsString(def);

    for (String prop :
        new String[] {
          "searchEngineType",
          "useExternalSearch",
          "searchMode",
          "fullTextQuery",
          "queryType",
          "expansionLevel",
          "bodyFilter",
          "folderPath",
          "includeSubFolders"
        }) {
      assertTrue(json.contains("\"" + prop + "\""), prop + " missing from " + json);
    }
  }

  @Test
  public void searchDefDeserializesFtsAndFolderScope() {
    String json =
        "{\"SearchDef\":{\"searchEngineType\":\"external\",\"searchMode\":\"advanced\","
            + "\"fullTextQuery\":\"q\",\"folderPath\":\"//Sites/Default\","
            + "\"includeSubFolders\":false}}";

    SearchDef def = searchMapper.readValue(json, SearchDef.class);

    assertEquals("external", def.getSearchEngineType());
    assertEquals("advanced", def.getSearchMode());
    assertEquals("q", def.getFullTextQuery());
    assertEquals("//Sites/Default", def.getFolderPath());
    assertFalse(def.getIncludeSubFolders());
  }

  @Test
  public void viewDefRoundTripsFtsAndFolderScope() {
    ViewDef def = new ViewDef();
    def.setSearchEngineType("internal");
    def.setSearchMode("simple");
    def.setFullTextQuery("vq");
    def.setFolderPath("//Sites/Default/Folder");
    def.setIncludeSubFolders(true);

    String json = viewMapper.writeValueAsString(def);
    ViewDef back = viewMapper.readValue(json, ViewDef.class);

    assertEquals("internal", back.getSearchEngineType());
    assertEquals("simple", back.getSearchMode());
    assertEquals("vq", back.getFullTextQuery());
    assertEquals("//Sites/Default/Folder", back.getFolderPath());
    assertTrue(back.getIncludeSubFolders());
  }
}
