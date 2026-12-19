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
package com.percussion.services.assembly.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the PsAaPage decoration div escaping (#8541).
 *
 * <p>The div uses single-quoted attributes, so the label must be escaped
 * for that context: {@code & < > "} via escapeHtml4 plus {@code '} (which
 * escapeHtml4 leaves alone) as {@code &#39;}. A {@code null} label renders
 * as an empty attribute.
 */
@Tag("UnitTest")
@DisplayName("PSAssemblyServlet page decoration div escaping (#8541)")
class PSAssemblyServletPageDecorationTest {

  @Test
  @DisplayName("plain label and id render verbatim")
  void plainLabelRendersVerbatim() {
    assertEquals(
        "\n<div class='PsAaPage' psAaLabel='Home' id='page-1'>\n",
        PSAssemblyServlet.buildPageDecorationDiv("Home", "page-1"));
  }

  @Test
  @DisplayName("null label renders as empty attribute")
  void nullLabelRendersEmpty() {
    assertEquals(
        "\n<div class='PsAaPage' psAaLabel='' id='page-1'>\n",
        PSAssemblyServlet.buildPageDecorationDiv(null, "page-1"));
  }

  @Test
  @DisplayName("apostrophe in label is escaped for single-quoted attribute")
  void apostropheIsEscaped() {
    String div = PSAssemblyServlet.buildPageDecorationDiv("What's New", "page-1");
    assertEquals("\n<div class='PsAaPage' psAaLabel='What&#39;s New' id='page-1'>\n", div);
    assertFalse(div.contains("What's"), "raw apostrophe must not reach the attribute");
  }

  @Test
  @DisplayName("HTML metacharacters and double quotes are escaped")
  void metacharactersAreEscaped() {
    String div =
        PSAssemblyServlet.buildPageDecorationDiv("<script>\"x\" & 'y'", "page-1");
    assertEquals(
        "\n<div class='PsAaPage' psAaLabel='&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;'"
            + " id='page-1'>\n",
        div);
  }
}
