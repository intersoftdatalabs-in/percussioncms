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

package com.percussion.rest.roles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.errors.BackendException;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * #9867: {@code GET /roles/list/{pattern}} must honor the pattern segment instead of always
 * returning the full catalog. {@code *} (and blank) is the all-match alias (#9848).
 */
@Tag("UnitTest")
public class RolesResourceFindRolesTest {

  private IRoleAdaptor adaptor;
  private RolesResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IRoleAdaptor.class);
    resource = new RolesResource();
    resource.setRoleAdaptor(adaptor);
  }

  private static Role role(String name) {
    Role role = new Role();
    role.setName(name);
    return role;
  }

  @Test
  public void containerDecodedPatternPassesThroughVerbatim() throws Exception {
    // JAX-RS delivers @PathParam values already decoded (no @Encoded): the wire form
    // %25thor%25 arrives here as "%thor%". The resource must pass it to the adaptor unchanged
    // and must not URL-decode a second time (#9867 review).
    when(adaptor.findRoles(isNull(), eq("%thor%"))).thenReturn(List.of(role("Author")));

    RoleList out = resource.findRoles("%thor%");

    assertEquals(1, out.size());
    assertEquals("Author", out.get(0).getName());
    verify(adaptor).findRoles(isNull(), eq("%thor%"));
  }

  @Test
  public void percentWildcardFollowedByHexLettersIsNotDoubleDecoded() throws Exception {
    // Regression (#9894 Erlang BLOCK): wire /roles/list/%25Ad* arrives container-decoded as
    // "%Ad*", which should match Admin. A second %XX decode would treat "%Ad" as a percent
    // escape and corrupt the pattern (U+FFFD), returning no matches.
    when(adaptor.findRoles(isNull(), eq("%Ad*"))).thenReturn(List.of(role("Admin")));

    RoleList out = resource.findRoles("%Ad*");

    assertEquals(1, out.size());
    assertEquals("Admin", out.get(0).getName());
    verify(adaptor).findRoles(isNull(), eq("%Ad*"));
  }

  @Test
  public void literalPlusIsNotFormDecodedToSpace() throws Exception {
    // Path-segment semantics: a literal + stays +, never a space (URLDecoder form semantics).
    when(adaptor.findRoles(isNull(), eq("a+b%"))).thenReturn(List.of(role("Author")));

    RoleList out = resource.findRoles("a+b%");

    assertEquals(1, out.size());
    verify(adaptor).findRoles(isNull(), eq("a+b%"));
  }

  @Test
  public void exactNamePatternPassesThrough() throws Exception {
    when(adaptor.findRoles(isNull(), eq("Author"))).thenReturn(List.of(role("Author")));

    RoleList out = resource.findRoles("Author");

    assertEquals(1, out.size());
    verify(adaptor).findRoles(isNull(), eq("Author"));
  }

  @Test
  public void starIsAllMatch() throws Exception {
    when(adaptor.findRoles(isNull(), eq("%"))).thenReturn(List.of(role("Author"), role("Editor")));

    RoleList out = resource.findRoles("*");

    assertEquals(2, out.size());
    verify(adaptor).findRoles(isNull(), eq("%"));
  }

  @Test
  public void blankAndNullPatternsAreAllMatch() throws Exception {
    when(adaptor.findRoles(isNull(), eq("%"))).thenReturn(List.of());

    assertTrue(resource.findRoles("  ").isEmpty());
    assertTrue(resource.findRoles(null).isEmpty());
    assertEquals("%", RolesResource.normalizeFindRolesPattern(null));
    assertEquals("%", RolesResource.normalizeFindRolesPattern(""));
    assertEquals("%", RolesResource.normalizeFindRolesPattern("*"));
    assertEquals("A%", RolesResource.normalizeFindRolesPattern("A%"));
  }

  @Test
  public void backendExceptionIs500() throws Exception {
    when(adaptor.findRoles(isNull(), eq("Author")))
        .thenThrow(new BackendException("catalog down"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.findRoles("Author"));
    assertEquals(500, ex.getResponse().getStatus());
  }
}
