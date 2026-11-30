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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * TXN-01/TXN-02: the {@code PipelineTransactionMode} wire shape carries the closed mode
 * vocabulary through the same WRAP/UNWRAP_ROOT_VALUE envelope the REST layer uses (see {@code
 * JacksonContextResolver}), and blank/unknown modes fail closed before any adaptor call.
 */
@DisplayName("PipelineTransactionMode JSON wire shape")
class PipelineTransactionModeJsonTest {

  private static final ObjectMapper MAPPER =
      JsonMapper.builder()
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.UNWRAP_ROOT_VALUE)
          .build();

  @Test
  @DisplayName("wrapped mode deserializes and normalizes")
  void wrappedMode_deserializes() throws Exception {
    String json = "{\"PipelineTransactionMode\":{\"mode\":\"all\"}}";

    PipelineTransactionMode body = MAPPER.readValue(json, PipelineTransactionMode.class);

    assertEquals("all", body.getMode());
    body.requireWriteFields();
    assertTrue(PipelineTransactionMode.isKnownMode(body.getMode()));
  }

  @Test
  @DisplayName("blank mode fails closed")
  void blankMode_failsClosed() {
    PipelineTransactionMode body = new PipelineTransactionMode();
    body.setMode("  ");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, body::requireWriteFields);
    assertTrue(ex.getMessage().contains("required"));
  }

  @Test
  @DisplayName("unknown mode fails closed naming the vocabulary")
  void unknownMode_failsClosed() {
    PipelineTransactionMode body = new PipelineTransactionMode();
    body.setMode("batch");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, body::requireWriteFields);
    assertTrue(ex.getMessage().contains("batch"));
    assertTrue(ex.getMessage().contains("none, row, all"));
  }

  @Test
  @DisplayName("mixed-case mode with whitespace normalizes to a known mode")
  void mixedCaseMode_normalizesToKnown() {
    assertTrue(PipelineTransactionMode.isKnownMode(" ALL "));
    assertEquals("all", PipelineTransactionMode.normalizeMode(" ALL "));
  }
}
