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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.http.PSPipelineHttpHeaders;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * REST datasource header/param/path rules (Slice C part 2, parent #1690): persist and execute
 * agree by construction — anything saved here passes the adapter's execute-time checks.
 */
@DisplayName("Pipeline HTTP header rules (Slice C part 2)")
class PSPipelineHttpHeadersTest {

  @Test
  @DisplayName("normalizeHeaders accepts tokens and rejects credentials and controls")
  void normalizeHeaders_acceptsAndRejects() throws Exception {
    assertEquals(
        Map.of("X-Pipe-Test", "yes"),
        PSPipelineHttpHeaders.normalizeHeaders(Map.of("X-Pipe-Test", "yes")));
    assertTrue(PSPipelineHttpHeaders.normalizeHeaders(null).isEmpty());
    // Latin-1 and HT pass the wire (JDK HttpRequest allows them); CJK and CTLs do not.
    assertEquals(
        Map.of("X-Latin", "caf\u00e9"),
        PSPipelineHttpHeaders.normalizeHeaders(Map.of("X-Latin", "caf\u00e9")));

    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeHeaders(Map.of("Authorization", "Bearer s")));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeHeaders(Map.of("X-Bad Name", "v")));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeHeaders(Map.of("X-Uni", "日本")));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeHeaders(Map.of("X-Cr", "a\rb")));
  }

  @Test
  @DisplayName("normalizeParams enforces the name allow-list")
  void normalizeParams_enforcesAllowList() throws Exception {
    assertEquals(
        Map.of("status", "OPEN"),
        PSPipelineHttpHeaders.normalizeParams(Map.of("status", "OPEN")));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeParams(Map.of("a b", "v")));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeParams(Map.of("", "v")));
  }

  @Test
  @DisplayName("normalizeResponsePath keeps blanks and delegates bounds to the parser")
  void normalizeResponsePath_delegatesBounds() throws Exception {
    assertNull(PSPipelineHttpHeaders.normalizeResponsePath(null));
    assertNull(PSPipelineHttpHeaders.normalizeResponsePath("   "));
    assertEquals(
        "$.data.items", PSPipelineHttpHeaders.normalizeResponsePath("  $.data.items  "));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineHttpHeaders.normalizeResponsePath(
                "$.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpHeaders.normalizeResponsePath("$.items[2147483648]"));
  }
}
