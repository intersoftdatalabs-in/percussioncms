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
package com.percussion.rest.templateversions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.data.PSTemplateVersion;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import java.util.NoSuchElementException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class TemplateVersionResourceTest {

  private ITemplateVersionAdaptor adaptor;
  private TemplateVersionResource resource;

  @BeforeEach
  void setUp() {
    adaptor = mock(ITemplateVersionAdaptor.class);
    resource = new TemplateVersionResource(adaptor);
  }

  @Test
  void listDelegates() {
    PSTemplateVersion snapshot = snapshot(7L, 2);
    when(adaptor.listVersions(eq(7L))).thenReturn(List.of(snapshot));

    List<PSTemplateVersion> out = resource.listVersions(7L);

    assertEquals(1, out.size());
    assertSame(snapshot, out.get(0));
    verify(adaptor).listVersions(eq(7L));
  }

  @Test
  void listRejectsBadTemplateId() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listVersions(0L));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void listMapsSecurityExceptionTo403() {
    when(adaptor.listVersions(eq(7L))).thenThrow(new SecurityException("not allowed"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listVersions(7L));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void getDelegates() {
    PSTemplateVersion snapshot = snapshot(7L, 3);
    when(adaptor.getVersion(eq(7L), eq(3))).thenReturn(snapshot);

    assertSame(snapshot, resource.getVersion(7L, 3));
  }

  @Test
  void getMissingIs404() {
    when(adaptor.getVersion(eq(7L), eq(9))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getVersion(7L, 9));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void getRejectsBadRevision() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getVersion(7L, 0));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void compareDelegates() {
    TemplateVersionComparison comparison = new TemplateVersionComparison(7L, 1, 2, List.of("label: 'A' -> 'B'"));
    when(adaptor.compareVersions(eq(7L), eq(1), eq(2))).thenReturn(comparison);

    assertSame(comparison, resource.compareVersions(7L, 1, 2));
  }

  @Test
  void compareMissingRevisionIs404() {
    when(adaptor.compareVersions(eq(7L), eq(1), eq(9)))
        .thenThrow(new NoSuchElementException("not recorded"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.compareVersions(7L, 1, 9));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void compareForbiddenIs403() {
    when(adaptor.compareVersions(eq(7L), eq(1), eq(2)))
        .thenThrow(new SecurityException("denied"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.compareVersions(7L, 1, 2));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void restoreDelegates() {
    PSTemplateVersion created = snapshot(7L, 4);
    when(adaptor.restoreVersion(eq(7L), eq(2))).thenReturn(created);

    assertSame(created, resource.restoreVersion(7L, new TemplateVersionRestoreRequest(2)));
  }

  @Test
  void restoreLockConflictIs409() {
    when(adaptor.restoreVersion(eq(7L), eq(1)))
        .thenThrow(new WebApplicationException("Could not restore template; locked by other", 409));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.restoreVersion(7L, new TemplateVersionRestoreRequest(1)));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void restoreMissingBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.restoreVersion(7L, null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void restoreMissingRevisionIs404() {
    when(adaptor.restoreVersion(eq(7L), eq(9)))
        .thenThrow(new NoSuchElementException("not recorded"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.restoreVersion(7L, new TemplateVersionRestoreRequest(9)));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void restoreForbiddenIs403() {
    when(adaptor.restoreVersion(eq(7L), eq(1)))
        .thenThrow(new SecurityException("not admin"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.restoreVersion(7L, new TemplateVersionRestoreRequest(1)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void missingAdaptorIs503() {
    TemplateVersionResource bare = new TemplateVersionResource();

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listVersions(7L));
    assertEquals(503, ex.getResponse().getStatus());
  }

  private static PSTemplateVersion snapshot(long templateId, int revision) {
    return new PSTemplateVersion(
        templateId,
        "template-" + templateId,
        revision,
        "admin",
        "2026-12-02T00:00:00Z",
        "<assembly-template/>",
        "label",
        "sys_Assembler",
        "HTML",
        1,
        0,
        10);
  }
}
