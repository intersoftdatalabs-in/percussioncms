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
package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Query-contract URLs the Action Panel dispatcher sends to the React SPA. */
@Tag("UnitTest")
class PSActionPanelServletTest {

  @Test
  void actionPageUrlCarriesItemFolderAndSite() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 42, 10, 7L, false, false, "My Item", "/Rhythmyx/ui/actionpage/panel");

    assertTrue(url.startsWith("/Rhythmyx/cm/app/spa.jsp?entry=actionpage"));
    assertTrue(url.contains("contentId=42"));
    assertTrue(url.contains("folderId=10"));
    assertTrue(url.contains("siteId=7"));
    assertTrue(url.contains("title=My+Item"));
    assertTrue(url.contains("returnUrl=%2FRhythmyx%2Fui%2Factionpage%2Fpanel"));
    assertFalse(url.contains("choose=true"));
    assertFalse(url.contains("noAccess=true"));
  }

  @Test
  void actionPageUrlMarksChooser() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "", 42, null, null, true, false, null, null);

    assertTrue(url.startsWith("/cm/app/spa.jsp?entry=actionpage"));
    assertTrue(url.contains("choose=true"));
    assertFalse(url.contains("folderId="));
    assertFalse(url.contains("siteId="));
    assertFalse(url.contains("title="));
  }

  @Test
  void actionPageUrlMarksNoAccess() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 42, null, null, false, true, "Secret", null);

    assertTrue(url.contains("noAccess=true"));
    assertTrue(url.contains("title=Secret"));
    assertFalse(url.contains("choose=true"));
  }

  @Test
  void actionPageUrlEncodesSpecialCharacters() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 1, null, null, false, false, "A & B <c>", null);

    assertTrue(url.contains("title=A+%26+B+%3Cc%3E"));
  }

  @Test
  void assemblyUrlCarriesItemAndTemplate() {
    String url = PSActionPanelServlet.buildAssemblySpaUrl("/Rhythmyx", 42, 99L);

    assertEquals(
        "/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=42&templateId=99", url);
  }
}
