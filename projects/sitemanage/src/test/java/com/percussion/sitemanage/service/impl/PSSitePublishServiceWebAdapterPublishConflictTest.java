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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.sitemanage.service.IPSSitePublishService;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.Test;

/** Publisher-busy errors become clean 409 words instead of raw exception JSON (#8310). */
class PSSitePublishServiceWebAdapterPublishConflictTest {

  @Test
  void fullPublishAlreadyRunningReturnsFriendlyConflict() throws Exception {
    IPSSitePublishService service = mock(IPSSitePublishService.class);
    when(service.publish(
            eq("MySite"), eq(IPSSitePublishService.PubType.FULL), isNull(), eq(false), eq("Srv")))
        .thenThrow(new IllegalStateException("Cannot start edition that is currently running: 99"));
    PSSitePublishServiceWebAdapter adapter = new PSSitePublishServiceWebAdapter(service);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adapter.publish("MySite", "Srv"));

    assertEquals(409, ex.getResponse().getStatus());
    String message = ex.getMessage();
    assertTrue(message.contains("already running"));
    assertFalse(message.contains("Cannot start edition"));
    assertEquals(PSSitePublishServiceWebAdapter.PUBLISH_ALREADY_RUNNING_MESSAGE, message);
  }

  @Test
  void incrementalPublishAlreadyRunningReturnsFriendlyConflict() throws Exception {
    IPSSitePublishService service = mock(IPSSitePublishService.class);
    when(service.publishIncremental(eq("MySite"), isNull(), eq(false), eq("Srv")))
        .thenThrow(new IllegalStateException("Cannot start edition that is currently running: 99"));
    PSSitePublishServiceWebAdapter adapter = new PSSitePublishServiceWebAdapter(service);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adapter.publishIncremental("MySite", "Srv"));

    assertEquals(409, ex.getResponse().getStatus());
    assertEquals(PSSitePublishServiceWebAdapter.PUBLISH_ALREADY_RUNNING_MESSAGE, ex.getMessage());
  }

  @Test
  void unrelatedIllegalStateKeepsServerError() throws Exception {
    IPSSitePublishService service = mock(IPSSitePublishService.class);
    when(service.publish(
            eq("MySite"),
            any(IPSSitePublishService.PubType.class),
            isNull(),
            eq(false),
            eq("Srv")))
        .thenThrow(new IllegalStateException("unexpected internal failure"));
    PSSitePublishServiceWebAdapter adapter = new PSSitePublishServiceWebAdapter(service);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adapter.publish("MySite", "Srv"));

    assertEquals(500, ex.getResponse().getStatus());
    assertNotNull(ex.getCause());
  }
}
