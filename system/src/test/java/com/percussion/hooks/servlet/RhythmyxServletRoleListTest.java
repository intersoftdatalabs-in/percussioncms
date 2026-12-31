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
package com.percussion.hooks.servlet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.hooks.PSConnectionFactory;
import com.percussion.tools.PSInputStreamReader;
import jakarta.servlet.http.HttpServletRequest;
import java.io.ByteArrayInputStream;
import java.io.StringReader;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.xml.sax.InputSource;

/**
 * Behavioral tests for the role-list helpers extracted from
 * {@link RhythmyxServlet#loadRhythmyxRoles(HttpServletRequest)} when its
 * cognitive complexity was reduced.
 */
class RhythmyxServletRoleListTest {

  private static final String ROLE_LIST =
      "<RoleList><Role name=\"Admin\"/><Role name=\"My Role\"/><Role name=\"Editor\"/></RoleList>";

  private static Document parseRoleList() throws Exception {
    return RhythmyxServlet.createRoleListDocumentBuilder()
        .parse(new InputSource(new StringReader(ROLE_LIST)));
  }

  private static RhythmyxServlet servletWithConnectionFactory(PSConnectionFactory factory)
      throws Exception {
    RhythmyxServlet servlet = new RhythmyxServlet();
    Field field = RhythmyxServlet.class.getDeclaredField("m_connFactory");
    field.setAccessible(true);
    field.set(servlet, factory);
    return servlet;
  }

  @Test
  void collectUserRolesMatchesExactRoleNamesInDocumentOrder() throws Exception {
    HttpServletRequest req = mock(HttpServletRequest.class);
    when(req.isUserInRole("Admin")).thenReturn(true);
    when(req.isUserInRole("Editor")).thenReturn(true);

    List<String> roles = new RhythmyxServlet().collectUserRoles(req, parseRoleList());

    assertEquals(List.of("Admin", "Editor"), roles);
  }

  @Test
  void collectUserRolesFallsBackToUnderscoreSubstitutedRoleName() throws Exception {
    HttpServletRequest req = mock(HttpServletRequest.class);
    when(req.isUserInRole("My Role")).thenReturn(false);
    when(req.isUserInRole("My_Role")).thenReturn(true);

    List<String> roles = new RhythmyxServlet().collectUserRoles(req, parseRoleList());

    // The original role name (with the space), not the substituted one, is kept.
    assertEquals(List.of("My Role"), roles);
  }

  @Test
  void collectUserRolesReturnsEmptyWhenNothingMatches() throws Exception {
    HttpServletRequest req = mock(HttpServletRequest.class);

    List<String> roles = new RhythmyxServlet().collectUserRoles(req, parseRoleList());

    assertTrue(roles.isEmpty());
  }

  @Test
  void isUserInRoleAcceptsExactAndUnderscoreSubstitutedNames() {
    RhythmyxServlet servlet = new RhythmyxServlet();
    HttpServletRequest exact = mock(HttpServletRequest.class);
    when(exact.isUserInRole("Admin")).thenReturn(true);

    HttpServletRequest substituted = mock(HttpServletRequest.class);
    when(substituted.isUserInRole("My Role")).thenReturn(false);
    when(substituted.isUserInRole("My_Role")).thenReturn(true);

    assertTrue(servlet.isUserInRole(exact, "Admin"));
    assertTrue(servlet.isUserInRole(substituted, "My Role"));
    assertFalse(servlet.isUserInRole(mock(HttpServletRequest.class), "Admin"));
  }

  @Test
  void joinRolesDelimitsRoleNamesAndHandlesEmptyInput() {
    assertEquals("Admin;Editor", RhythmyxServlet.joinRoles(List.of("Admin", "Editor")));
    assertEquals("Admin", RhythmyxServlet.joinRoles(List.of("Admin")));
    assertEquals("", RhythmyxServlet.joinRoles(List.of()));
  }

  @Test
  void readRhythmyxRolesReturnsEmptyForNonOkStatus() throws Exception {
    PSConnectionFactory factory = mock(PSConnectionFactory.class);
    RhythmyxServlet servlet = servletWithConnectionFactory(factory);
    HttpServletRequest req = mock(HttpServletRequest.class);

    try (PSInputStreamReader in = reader("HTTP/1.0 404 Not Found\r\n\r\n")) {
      assertEquals("", servlet.readRhythmyxRoles(req, in));
    }
  }

  @Test
  void readRhythmyxRolesParsesResponseAndFiltersUserRoles() throws Exception {
    PSConnectionFactory factory = mock(PSConnectionFactory.class);
    when(factory.isSingleSignOn()).thenReturn(false);
    RhythmyxServlet servlet = servletWithConnectionFactory(factory);

    HttpServletRequest req = mock(HttpServletRequest.class);
    when(req.isUserInRole("Admin")).thenReturn(true);
    when(req.isUserInRole("My Role")).thenReturn(false);
    when(req.isUserInRole("My_Role")).thenReturn(true);

    String response =
        "HTTP/1.0 200 OK\r\n"
            + "Content-Type: text/xml\r\n"
            + "\r\n"
            + ROLE_LIST;

    try (PSInputStreamReader in = reader(response)) {
      assertEquals("Admin;My Role", servlet.readRhythmyxRoles(req, in));
    }
  }

  private static PSInputStreamReader reader(String content) {
    return new PSInputStreamReader(
        new ByteArrayInputStream(content.getBytes(StandardCharsets.ISO_8859_1)));
  }
}
