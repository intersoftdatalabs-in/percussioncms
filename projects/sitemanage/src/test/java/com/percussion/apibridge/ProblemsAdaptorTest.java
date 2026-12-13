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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.problems.DesignProblem;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Live Problems validation: real scan + severity/domain filters + Admin gate. */
@Tag("UnitTest")
class ProblemsAdaptorTest {

  private ProblemsAdaptor adaptor;

  @BeforeEach
  void setUp() {
    adaptor = new ProblemsAdaptor(() -> true, List::of);
  }

  @Test
  void listProblems_emptyLiveScanReturnsEmptyNotFixture() {
    List<DesignProblem> list = adaptor.listProblems(null, null, null);
    assertTrue(list.isEmpty());
  }

  @Test
  void listProblems_invalidSessionQueryMatchesDefaultSession() {
    ProblemsAdaptor withLive =
        new ProblemsAdaptor(
            () -> true,
            () ->
                DesignProblemsScanner.validateTemplate(
                    "t", null, "asm", List.of(), List.of(), List.of()));
    List<DesignProblem> withQuery = withLive.listProblems("invalid-session", null, null);
    List<DesignProblem> session = withLive.listProblems("  ", null, null);
    assertEquals(1, withQuery.size());
    assertEquals(session.get(0).getId(), withQuery.get(0).getId());
  }

  @Test
  void listProblems_severityFilterApplies() {
    ProblemsAdaptor withLive =
        new ProblemsAdaptor(
            () -> true,
            () ->
                List.of(
                    DesignProblemsScanner.problem(
                        "tmpl-a-1", "ERROR", "MISSING_ASSEMBLER", "no asm", "templates",
                        null, "t", "assembler", "templates"),
                    DesignProblemsScanner.problem(
                        "ctype-a-1", "WARNING", "MISSING_LABEL", "no label", "content-types",
                        null, "c", "label", "content-types")));
    List<DesignProblem> errors = withLive.listProblems(null, "ERROR", null);
    assertEquals(1, errors.size());
    assertEquals("ERROR", errors.get(0).getSeverity());
  }

  @Test
  void listProblems_domainFilterApplies() {
    ProblemsAdaptor withLive =
        new ProblemsAdaptor(
            () -> true,
            () ->
                List.of(
                    DesignProblemsScanner.problem(
                        "tmpl-a-1", "WARNING", "MISSING_LABEL", "no label", "templates",
                        null, "t", "label", "templates"),
                    DesignProblemsScanner.problem(
                        "slot-a-1", "WARNING", "MISSING_LABEL", "no label", "slots",
                        null, "s", "label", "slots")));
    List<DesignProblem> templates = withLive.listProblems(null, null, "templates");
    assertEquals(1, templates.size());
    assertEquals("templates", templates.get(0).getObjectType());
  }

  @Test
  void listProblems_invalidSeverityIs400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.listProblems(null, "BOGUS", null));
    assertEquals("Invalid severity", ex.getMessage());
  }

  @Test
  void listProblems_invalidDomainIs400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.listProblems(null, null, "nope"));
    assertEquals("Invalid domain", ex.getMessage());
  }

  @Test
  void listProblems_acceptsEveryDeveloperSectionDomain() {
    ProblemsAdaptor withLive =
        new ProblemsAdaptor(
            () -> true,
            () ->
                List.of(
                    DesignProblemsScanner.problem(
                        "tmpl-a-1", "WARNING", "MISSING_LABEL", "no label", "templates",
                        "t", "t", "label", "templates")));
    for (String domain :
        List.of(
            "templates",
            "slots",
            "content-types",
            "workflows",
            "extensions",
            "action-menus",
            "pipelines",
            "object-sorter",
            "api-keys",
            "problems")) {
      List<DesignProblem> filtered = withLive.listProblems(null, null, domain);
      assertTrue(filtered != null, "domain must be accepted: " + domain);
    }
    assertEquals(1, withLive.listProblems(null, null, "templates").size());
    assertTrue(withLive.listProblems(null, null, "object-sorter").isEmpty());
  }

  @Test
  void listProblems_nonAdminIs403() {
    adaptor = new ProblemsAdaptor(() -> false, List::of);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.listProblems(null, null, null));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(ProblemsAdaptor.ADMIN_REQUIRED, ex.getMessage());
  }

  @Test
  void listProblems_unsafeFixtureIs400WithoutEcho() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.listProblems("../etc", null, null));
    assertEquals(ProblemsAdaptor.INVALID_FIXTURE, ex.getMessage());
    assertFalse(ex.getMessage().contains(".."));
    assertFalse(ex.getMessage().contains("etc"));
  }

  @Test
  void listProblems_unknownSafeFixtureIs400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.listProblems("other-fixture", null, null));
    assertEquals(ProblemsAdaptor.UNKNOWN_FIXTURE, ex.getMessage());
  }

  @Test
  void isSafeFixture_rejectsTraversalAndJdbc() {
    assertTrue(ProblemsAdaptor.isSafeFixture("invalid-session"));
    assertFalse(ProblemsAdaptor.isSafeFixture(null));
    assertFalse(ProblemsAdaptor.isSafeFixture("../etc"));
    assertFalse(ProblemsAdaptor.isSafeFixture("jdbc:h2"));
    assertFalse(ProblemsAdaptor.isSafeFixture("1bad"));
  }
}
