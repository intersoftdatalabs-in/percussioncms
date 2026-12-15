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
public class DoctorResourceTest {

  private IDoctorAdaptor adaptor;
  private DoctorResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IDoctorAdaptor.class);
    resource = new DoctorResource(adaptor);
  }

  @Test
  public void listCommandsDelegates() {
    List<DoctorCommandSummary> commands = List.of(new DoctorCommandSummary("diagnose", "d", false));
    when(adaptor.listCommands()).thenReturn(commands);
    assertSame(commands, resource.listCommands());
    verify(adaptor).listCommands();
  }

  @Test
  public void listCommandsForbiddenIs403() {
    when(adaptor.listCommands()).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listCommands());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void runCommandDelegates() {
    DoctorCommandRequest request = new DoctorCommandRequest();
    request.setDryRun(true);
    DoctorCommandReport report = new DoctorCommandReport();
    report.setCommand("diagnose");
    when(adaptor.runCommand(eq("diagnose"), eq(request))).thenReturn(report);
    assertSame(report, resource.runCommand("diagnose", request));
    verify(adaptor).runCommand("diagnose", request);
  }

  @Test
  public void runCommandForbiddenIs403() {
    when(adaptor.runCommand(eq("diagnose"), eq(null))).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.runCommand("diagnose", null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void runCommandUnknownIs404() {
    when(adaptor.runCommand(eq("bogus"), eq(null)))
        .thenThrow(new UnknownDoctorCommandException("bogus"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.runCommand("bogus", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void runCommandIllegalArgumentIs400() {
    when(adaptor.runCommand(eq("diagnose"), eq(null)))
        .thenThrow(new IllegalArgumentException("bad install root"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.runCommand("diagnose", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void listFixesDelegates() {
    List<DoctorFixSummary> fixes = List.of(new DoctorFixSummary("Fix A"));
    when(adaptor.listFixes()).thenReturn(fixes);
    assertSame(fixes, resource.listFixes());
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
  public void previewFixesDelegates() {
    List<String> fixes = List.of("Fix A");
    List<DoctorFixReport> reports = List.of(new DoctorFixReport("Fix A", List.of()));
    when(adaptor.previewFixes(eq(fixes))).thenReturn(reports);
    assertSame(reports, resource.previewFixes(new DoctorFixRequest(fixes)));
    verify(adaptor).previewFixes(fixes);
  }

  @Test
  public void previewNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.previewFixes(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void previewForbiddenIs403() {
    List<String> fixes = List.of("Fix A");
    when(adaptor.previewFixes(eq(fixes))).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.previewFixes(new DoctorFixRequest(fixes)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void previewIllegalArgumentIs400() {
    List<String> fixes = List.of("Unknown");
    when(adaptor.previewFixes(eq(fixes)))
        .thenThrow(new IllegalArgumentException("Unknown fix"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.previewFixes(new DoctorFixRequest(fixes)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void executeFixesDelegates() {
    List<String> fixes = List.of("Fix A");
    List<DoctorFixReport> reports = List.of(new DoctorFixReport("Fix A", List.of()));
    when(adaptor.executeFixes(eq(fixes))).thenReturn(reports);
    assertSame(reports, resource.executeFixes(new DoctorFixRequest(fixes)));
    verify(adaptor).executeFixes(fixes);
  }

  @Test
  public void executeNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.executeFixes(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorIs503() {
    DoctorResource bare = new DoctorResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, bare::listCommands);
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void unexpectedFailureIs500() {
    when(adaptor.listFixes()).thenThrow(new RuntimeException("boom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listFixes());
    assertEquals(500, ex.getResponse().getStatus());
  }
}
