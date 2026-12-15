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

package com.percussion.rest.adminconsole;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** HTTP mapping for the Admin server console resource (#8175). */
@Tag("UnitTest")
public class ServerConsoleResourceTest {

  private IServerConsoleAdaptor adaptor;
  private ServerConsoleResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IServerConsoleAdaptor.class);
    resource = new ServerConsoleResource(adaptor);
  }

  @Test
  public void executeDelegatesAndReturnsResult() {
    ServerConsoleResult expected = new ServerConsoleResult("show version", "0", "8.2.0");
    when(adaptor.execute(eq("show version"))).thenReturn(expected);

    ServerConsoleResult out = resource.execute(new ServerConsoleRequest("show version"));

    assertEquals("0", out.getResultCode());
    assertEquals("8.2.0", out.getResultText());
    assertTrue(out.isSuccess());
    verify(adaptor).execute("show version");
  }

  @Test
  public void executeBlankCommandDelegatesToAdaptorGate() {
    // Residual nit (#8244): the resource no longer rejects blank commands
    // itself — the adaptor's Admin gate runs first (403), then blank text
    // maps to 400. The mock proves delegation; mapping is pinned below.
    when(adaptor.execute(eq("  ")))
        .thenThrow(new WebApplicationException("Admin required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.execute(new ServerConsoleRequest("  ")));
    assertEquals(403, ex.getResponse().getStatus());
    verify(adaptor).execute("  ");
  }

  @Test
  public void executeBlankCommandIs400() {
    when(adaptor.execute(eq("  ")))
        .thenThrow(new IllegalArgumentException("command is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.execute(new ServerConsoleRequest("  ")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void executeNullRequestIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.execute(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void executeAdaptorIllegalArgumentIs400() {
    when(adaptor.execute(eq("bogus command")))
        .thenThrow(new IllegalArgumentException("Invalid command"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute(new ServerConsoleRequest("bogus command")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void executeAdaptorForbiddenPassesThrough() {
    when(adaptor.execute(eq("show version")))
        .thenThrow(new WebApplicationException("Admin required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute(new ServerConsoleRequest("show version")));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void executeUnexpectedFailureIs500() {
    when(adaptor.execute(eq("show version"))).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute(new ServerConsoleRequest("show version")));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void executeWithoutAdaptorIs503() {
    ServerConsoleResource unconfigured = new ServerConsoleResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.execute(new ServerConsoleRequest("show version")));
    assertEquals(503, ex.getResponse().getStatus());
  }
}
