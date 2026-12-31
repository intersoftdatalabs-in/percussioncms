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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoClaimMappingOutcome;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Shared SAML claim/attribute resolution used by sign-in and the dry-run preview (#9564). */
@Tag("UnitTest")
class SsoSamlClaimResolutionTest {

  private static final List<String> ROLES = List.of("Admin", "Editor", "Contributor");

  @Test
  void accountSelectorFallsBackToNameIdWithoutStableAttribute() {
    SsoSamlClaimResolution.AccountSelection selection =
        SsoSamlClaimResolution.resolveAccountSelector(null, "jdoe", Map.of("uid", List.of("x")));
    assertNull(selection.problem());
    assertEquals("jdoe", selection.selector());
    assertEquals(SsoSamlClaimResolution.SOURCE_NAME_ID, selection.source());

    SsoSamlClaimResolution.AccountSelection absent =
        SsoSamlClaimResolution.resolveAccountSelector("  ", null, Map.of());
    assertNull(absent.problem());
    assertNull(absent.selector());
    assertNull(absent.source());
  }

  @Test
  void accountSelectorUsesExactStableAttributeNameOnly() {
    Map<String, List<String>> attributes = Map.of("UID", List.of("case-mismatch"));

    SsoSamlClaimResolution.AccountSelection exactCaseOnly =
        SsoSamlClaimResolution.resolveAccountSelector("uid", "fallback", attributes);
    assertEquals(
        SsoSamlClaimResolution.AccountSelectorProblem.MISSING_OR_AMBIGUOUS,
        exactCaseOnly.problem());
    assertNull(exactCaseOnly.selector());

    SsoSamlClaimResolution.AccountSelection selected =
        SsoSamlClaimResolution.resolveAccountSelector(
            "uid", "fallback", Map.of("uid", List.of(" jdoe ")));
    assertNull(selected.problem());
    assertEquals("jdoe", selected.selector());
    assertEquals(SsoSamlClaimResolution.SOURCE_STABLE_ATTRIBUTE, selected.source());
  }

  @Test
  void accountSelectorRejectsEmailAmbiguousAndUnusableStableValues() {
    SsoSamlClaimResolution.AccountSelection email =
        SsoSamlClaimResolution.resolveAccountSelector(
            "mail", "fallback", Map.of("mail", List.of("jdoe@example.com")));
    assertEquals(SsoSamlClaimResolution.AccountSelectorProblem.EMAIL_ATTRIBUTE, email.problem());

    SsoSamlClaimResolution.AccountSelection missing =
        SsoSamlClaimResolution.resolveAccountSelector("uid", "fallback", Map.of());
    assertEquals(SsoSamlClaimResolution.AccountSelectorProblem.MISSING_OR_AMBIGUOUS, missing.problem());

    SsoSamlClaimResolution.AccountSelection ambiguous =
        SsoSamlClaimResolution.resolveAccountSelector(
            "uid", "fallback", Map.of("uid", List.of("one", "two")));
    assertEquals(
        SsoSamlClaimResolution.AccountSelectorProblem.MISSING_OR_AMBIGUOUS, ambiguous.problem());

    SsoSamlClaimResolution.AccountSelection duplicateSame =
        SsoSamlClaimResolution.resolveAccountSelector(
            "uid", "fallback", Map.of("uid", List.of("one", " one ")));
    assertNull(duplicateSame.problem());
    assertEquals("one", duplicateSame.selector());

    SsoSamlClaimResolution.AccountSelection control =
        SsoSamlClaimResolution.resolveAccountSelector(
            "uid", "fallback", Map.of("uid", List.of("bad" + (char) 7 + "value")));
    assertEquals(SsoSamlClaimResolution.AccountSelectorProblem.UNUSABLE, control.problem());
  }

  @Test
  void valuesForAttributeMatchesExactThenCaseInsensitive() {
    Map<String, List<String>> attributes =
        Map.of("groups", List.of("a", "b"), "Role", List.of("admin"));
    assertEquals(List.of("a", "b"), SsoSamlClaimResolution.valuesForAttribute(attributes, "groups"));
    assertEquals(List.of("admin"), SsoSamlClaimResolution.valuesForAttribute(attributes, "role"));
    assertTrue(SsoSamlClaimResolution.valuesForAttribute(attributes, "missing").isEmpty());
    assertTrue(SsoSamlClaimResolution.valuesForAttribute(null, "groups").isEmpty());
  }

  @Test
  void evaluateMappingsHandlesMultiValuedAttributesAndOutcomes() {
    List<ClaimRoleMapping> mappings =
        List.of(
            new ClaimRoleMapping("groups", "cms-editors", "editor"),
            new ClaimRoleMapping("groups", "cms-admins", "Admin"),
            new ClaimRoleMapping("roles", null, "Contributor"),
            new ClaimRoleMapping("missing", null, "Editor"),
            new ClaimRoleMapping("groups", "others", "GhostRole"),
            new ClaimRoleMapping("groups", "cms-editors", null));
    Map<String, List<String>> attributes =
        Map.of("groups", List.of("cms-editors", "others"), "roles", List.of("contributor"));

    List<SsoClaimMappingOutcome> outcomes =
        SsoSamlClaimResolution.evaluateMappings(mappings, attributes, ROLES);

    assertEquals(6, outcomes.size());
    assertTrue(outcomes.get(0).getMatched());
    assertEquals("Editor", outcomes.get(0).getRoleName());
    assertEquals(List.of("cms-editors", "others"), outcomes.get(0).getClaimValues());
    assertFalse(outcomes.get(1).getMatched());
    assertEquals(SsoOidcClaimResolution.REASON_VALUE_MISMATCH, outcomes.get(1).getReasonCode());
    assertTrue(outcomes.get(2).getMatched());
    assertEquals("Contributor", outcomes.get(2).getRoleName());
    assertFalse(outcomes.get(3).getMatched());
    assertEquals(SsoOidcClaimResolution.REASON_CLAIM_ABSENT, outcomes.get(3).getReasonCode());
    assertFalse(outcomes.get(4).getMatched());
    assertEquals(SsoOidcClaimResolution.REASON_UNKNOWN_ROLE, outcomes.get(4).getReasonCode());
    assertFalse(outcomes.get(5).getMatched());
    assertEquals(SsoOidcClaimResolution.REASON_INCOMPLETE_MAPPING, outcomes.get(5).getReasonCode());
    assertEquals(List.of("Editor", "Contributor"), SsoSamlClaimResolution.matchedRoles(outcomes));
    assertEquals(List.of("Admin", "Editor", "GhostRole"), SsoSamlClaimResolution.unmatchedRoles(outcomes));
  }

  @Test
  void evaluateMappingsWithoutRoleDirectoryReportsConfiguredNames() {
    List<ClaimRoleMapping> mappings =
        List.of(new ClaimRoleMapping("groups", "cms-editors", "editor"));
    List<SsoClaimMappingOutcome> outcomes =
        SsoSamlClaimResolution.evaluateMappings(
            mappings, Map.of("groups", List.of("cms-editors")), null);
    assertTrue(outcomes.get(0).getMatched());
    assertEquals("editor", outcomes.get(0).getRoleName());
  }

  @Test
  void resolvesEmailAndDisplayNameLikeSignIn() {
    Map<String, List<String>> attributes =
        Map.of(
            "mail", List.of("jdoe@example.com"),
            "displayName", List.of("Jane Doe"));
    assertEquals("jdoe@example.com", SsoSamlClaimResolution.resolveEmail(attributes));
    assertEquals("Jane Doe", SsoSamlClaimResolution.resolveDisplayName(attributes));

    assertNull(
        SsoSamlClaimResolution.resolveEmail(Map.of("mail", List.of("not-an-email"))));
    assertEquals(
        "cn-value",
        SsoSamlClaimResolution.resolveDisplayName(Map.of("cn", List.of("cn-value"))));
    assertNull(SsoSamlClaimResolution.resolveDisplayName(Map.of()));
  }

  @Test
  void userNamePatternMatchesSignInContract() {
    assertTrue(SsoSamlClaimResolution.isUsableUserName("jdoe"));
    assertTrue(SsoSamlClaimResolution.isUsableUserName("jdoe@example.com"));
    assertFalse(SsoSamlClaimResolution.isUsableUserName("opaque=name/id"));
    assertFalse(SsoSamlClaimResolution.isUsableUserName(" "));
    assertFalse(SsoSamlClaimResolution.isUsableUserName(null));
  }
}
