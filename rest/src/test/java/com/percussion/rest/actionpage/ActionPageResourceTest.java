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

package com.percussion.rest.actionpage;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class ActionPageResourceTest {

  private IActionPageAdaptor adaptor;
  private ActionPageResource resource;

  @BeforeEach
  void setUp() {
    adaptor = mock(IActionPageAdaptor.class);
    resource = new ActionPageResource(adaptor);
  }

  @Test
  void delegatesToAdaptor() {
    ActionPageInfo info = new ActionPageInfo();
    info.setContentId(42);
    info.setTitle("Item");
    info.setAccessible(true);
    info.setPlacements(List.of(new ActionPagePlacement("Site", 7L, "/Sites/Site/folder", 10)));
    when(adaptor.getItemInfo(42, 7L, 10)).thenReturn(info);

    ActionPageInfo out = resource.getItemInfo(42, 7L, 10);

    assertEquals(42, out.getContentId());
    assertEquals("Item", out.getTitle());
    assertTrue(out.isAccessible());
    assertEquals(1, out.getPlacements().size());
    verify(adaptor).getItemInfo(42, 7L, 10);
  }

  @Test
  void missingItemIs404() {
    when(adaptor.getItemInfo(99, null, null)).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getItemInfo(99, null, null));

    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void nonPositiveIdIs400AndNeverDelegates() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getItemInfo(0, null, null));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).getItemInfo(any(Integer.class), any(), any());
  }

  @Test
  void bareResourceIs503() {
    ActionPageResource bare = new ActionPageResource();

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.getItemInfo(42, null, null));

    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  void adaptorFailureIs500() {
    when(adaptor.getItemInfo(eq(42), any(), any())).thenThrow(new IllegalStateException("boom"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getItemInfo(42, null, null));

    assertEquals(500, ex.getResponse().getStatus());
  }
}
