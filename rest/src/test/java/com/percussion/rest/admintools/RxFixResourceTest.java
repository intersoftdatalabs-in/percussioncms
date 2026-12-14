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
package com.percussion.rest.admintools;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class RxFixResourceTest {

  private IRxFixAdaptor adaptor;
  private RxFixResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IRxFixAdaptor.class);
    resource = new RxFixResource(adaptor);
  }

  @Test
  public void listFixesDelegates() {
    List<RxFixSummary> summaries = List.of(new RxFixSummary("Fix Next Number Table"));
    when(adaptor.listFixes()).thenReturn(summaries);
    assertSame(summaries, resource.listFixes());
    verify(adaptor).listFixes();
  }

  @Test
  public void listFixesForbiddenIs403() {
    when(adaptor.listFixes()).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listFixes());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void previewDelegates() {
    List<String> fixes = List.of("Fix A");
    List<RxFixReport> reports = List.of(new RxFixReport("Fix A", List.of()));
    when(adaptor.preview(eq(fixes))).thenReturn(reports);
    assertSame(reports, resource.preview(new RxFixRequest(fixes)));
    verify(adaptor).preview(fixes);
  }

  @Test
  public void previewNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.preview(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void previewForbiddenIs403() {
    List<String> fixes = List.of("Fix A");
    when(adaptor.preview(eq(fixes))).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.preview(new RxFixRequest(fixes)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void previewIllegalArgumentIs400() {
    List<String> fixes = List.of("Unknown");
    when(adaptor.preview(eq(fixes))).thenThrow(new IllegalArgumentException("Unknown RxFix"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.preview(new RxFixRequest(fixes)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void executeDelegates() {
    List<String> fixes = List.of("Fix A");
    List<RxFixReport> reports = List.of(new RxFixReport("Fix A", List.of()));
    when(adaptor.execute(eq(fixes))).thenReturn(reports);
    assertSame(reports, resource.execute(new RxFixRequest(fixes)));
    verify(adaptor).execute(fixes);
  }

  @Test
  public void missingAdaptorIs503() {
    RxFixResource bare = new RxFixResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listFixes());
    assertEquals(503, ex.getResponse().getStatus());
  }
}
