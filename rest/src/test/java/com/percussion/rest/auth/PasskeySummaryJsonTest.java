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
package com.percussion.rest.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * Pins the passkey timestamp wire contract (#8983): {@code createdAt} must serialize as a
 * non-empty ISO-8601 string under a default Jackson mapper (the CXF {@code
 * JacksonJsonProvider} default), never as an empty string. {@code Instant}-typed DTO
 * fields serialized as {@code ""} on the live QA cell, so the DTO carries ISO strings.
 */
@Tag("UnitTest")
class PasskeySummaryJsonTest {

  @Test
  void serializesCreatedAtAsIsoStringAndOmitsNullLastUsedAt() throws Exception {
    PasskeySummary summary =
        new PasskeySummary(
            "pk-1",
            "YubiKey",
            "0000",
            List.of("usb"),
            false,
            false,
            "2026-11-19T00:00:00Z",
            null);

    String json = JsonMapper.builder().build().writeValueAsString(summary);

    assertTrue(json.contains("\"createdAt\":\"2026-11-19T00:00:00Z\""), json);
    assertFalse(json.contains("\"createdAt\":\"\""), json);
    assertFalse(json.contains("lastUsedAt"), json);
  }

  @Test
  void roundTripsLastUsedAtWhenPresent() throws Exception {
    PasskeySummary summary =
        new PasskeySummary(
            "pk-2",
            "Touch ID",
            "0000",
            List.of("internal"),
            true,
            true,
            "2026-11-19T00:00:00Z",
            "2026-12-01T09:30:00Z");

    String json = JsonMapper.builder().build().writeValueAsString(summary);

    assertTrue(json.contains("\"lastUsedAt\":\"2026-12-01T09:30:00Z\""), json);
    assertEquals("pk-2", summary.getPasskeyId());
  }
}
