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

import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

@Tag("UnitTest")
public class DoctorResourceTest {

  private IDoctorAdaptor adaptor;
  private DoctorResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = Mockito.mock(IDoctorAdaptor.class);
    resource = new DoctorResource(adaptor);
  }

  @Test
  public void listCommandsDelegates() {
    List<DoctorCommandSummary> commands =
        List.of(new DoctorCommandSummary("diagnose", "d", false, false, "commands"));
    Mockito.when(adaptor.listCommands()).thenReturn(commands);
    assertSame(commands, resource.listCommands());
    Mockito.verify(adaptor).listCommands();
  }

  @Test
  public void listCommandsForbiddenIs403() {
    Mockito.when(adaptor.listCommands()).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listCommands());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void listFixesDelegates() {
    List<RxFixSummary> summaries = List.of(new RxFixSummary("Fix A"));
    Mockito.when(adaptor.listFixes()).thenReturn(summaries);
    assertSame(summaries, resource.listFixes());
    Mockito.verify(adaptor).listFixes();
  }

  @Test
  public void previewDelegates() {
    List<String> fixes = List.of("Fix A");
    List<RxFixReport> reports = List.of(new RxFixReport("Fix A", List.of()));
    Mockito.when(adaptor.preview(Mockito.eq(fixes))).thenReturn(reports);
    assertSame(reports, resource.preview(new RxFixRequest(fixes)));
    Mockito.verify(adaptor).preview(fixes);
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
    Mockito.when(adaptor.preview(Mockito.eq(fixes)))
        .thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.preview(new RxFixRequest(fixes)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void executeIllegalArgumentIs400() {
    List<String> fixes = List.of("Unknown");
    Mockito.when(adaptor.execute(Mockito.eq(fixes)))
        .thenThrow(new IllegalArgumentException("Unknown RxFix"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.execute(new RxFixRequest(fixes)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void runCommandDelegates() {
    DoctorCommandRequest request = new DoctorCommandRequest();
    DoctorCommandReport report = new DoctorCommandReport();
    Mockito.when(adaptor.runCommand(Mockito.eq("diagnose"), Mockito.same(request)))
        .thenReturn(report);
    assertSame(report, resource.runCommand("diagnose", request));
    Mockito.verify(adaptor).runCommand("diagnose", request);
  }

  @Test
  public void runCommandUnknownIs404() {
    Mockito.when(adaptor.runCommand(Mockito.eq("nope"), Mockito.any()))
        .thenThrow(new UnknownDoctorCommandException("nope"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.runCommand("nope", new DoctorCommandRequest()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void runCommandForbiddenIs403() {
    Mockito.when(adaptor.runCommand(Mockito.any(), Mockito.any()))
        .thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.runCommand("diagnose", new DoctorCommandRequest()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorIs503() {
    DoctorResource unconfigured = new DoctorResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, unconfigured::listCommands);
    assertEquals(503, ex.getResponse().getStatus());
    WebApplicationException runEx =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.runCommand("diagnose", new DoctorCommandRequest()));
    assertEquals(503, runEx.getResponse().getStatus());
  }
}
