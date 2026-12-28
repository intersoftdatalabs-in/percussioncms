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

import com.percussion.rest.scim.ScimException;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Bounded RFC 7644 filter parser/evaluator for SCIM provisioning (#9195, parent #8977). */
@Tag("UnitTest")
class ScimFilterTest {

  private static final Map<String, ScimFilter.Kind> SCHEMA = schema();

  private static Map<String, ScimFilter.Kind> schema() {
    Map<String, ScimFilter.Kind> schema = new HashMap<>();
    schema.put("username", ScimFilter.Kind.STRING);
    schema.put("displayname", ScimFilter.Kind.STRING);
    schema.put("externalid", ScimFilter.Kind.STRING);
    schema.put("active", ScimFilter.Kind.BOOLEAN);
    schema.put("meta.lastmodified", ScimFilter.Kind.TIMESTAMP);
    schema.put("emails", ScimFilter.Kind.MULTI);
    schema.put("emails.type", ScimFilter.Kind.STRING);
    schema.put("emails.value", ScimFilter.Kind.STRING);
    schema.put("emails.primary", ScimFilter.Kind.BOOLEAN);
    schema.put("groups", ScimFilter.Kind.MULTI);
    schema.put("groups.value", ScimFilter.Kind.STRING);
    schema.put("groups.display", ScimFilter.Kind.STRING);
    schema.put("members", ScimFilter.Kind.MULTI);
    schema.put("members.value", ScimFilter.Kind.STRING);
    schema.put("members.display", ScimFilter.Kind.STRING);
    schema.put("department", ScimFilter.Kind.STRING);
    schema.put("manager", ScimFilter.Kind.MULTI);
    schema.put("manager.value", ScimFilter.Kind.STRING);
    return Map.copyOf(schema);
  }

  private static ScimFilter parse(String filter) {
    return ScimFilter.parse(filter, SCHEMA::get);
  }

  private static Map<String, Object> alice() {
    Map<String, Object> values = new HashMap<>();
    values.put("username", "alice");
    values.put("displayname", "Alice Smith");
    values.put("externalid", "ext-1");
    values.put("active", Boolean.TRUE);
    values.put("meta.lastmodified", Instant.parse("2026-06-01T12:00:00Z"));
    values.put(
        "emails",
        java.util.List.of(
            Map.of("type", "work", "value", "alice@example.com", "primary", Boolean.TRUE),
            Map.of("type", "home", "value", "alice@home.example", "primary", Boolean.FALSE)));
    values.put("groups", java.util.List.of(Map.of("value", "Editors"), Map.of("value", "Authors")));
    // Scalar member entries (plain ids) exercise the {"value": item} wrapping of entriesOf.
    values.put("members", java.util.List.of("alice", "bob"));
    // Literal dotted sub-attributes for plain (non-value-path) multi-valued filters.
    values.put("emails.type", java.util.List.of("work", "home"));
    values.put("emails.primary", java.util.List.of(Boolean.TRUE, Boolean.FALSE));
    values.put("groups.value", java.util.List.of("Editors", "Authors"));
    values.put("members.value", java.util.List.of("alice", "bob"));
    return values;
  }

  // -------------------------------------------------------------------------------------------
  // Precedence, logic, grouping
  // -------------------------------------------------------------------------------------------

  @Test
  void andBindsTighterThanOrAndNotBindsTightest() {
    Map<String, Object> values = alice();

    // true or (false and false) == true; left-associative ((true or false) and false) would be false.
    assertTrue(parse("userName eq \"alice\" or active eq false and externalId eq \"nope\"").matches(values));
    assertFalse(
        parse("(userName eq \"alice\" or active eq false) and externalId eq \"nope\"")
            .matches(values));

    assertTrue(parse("not (userName eq \"bob\") and displayName sw \"alice\"").matches(values));
    assertFalse(parse("not (userName eq \"alice\") or active eq false").matches(values));
    assertTrue(parse("not (not (active eq true))").matches(values));
    assertFalse(parse("NOT(displayName sw \"alice\")").matches(values));
  }

  @Test
  void parenthesizedGroupingOverridesDefaultPrecedence() {
    Map<String, Object> values = alice();

    assertTrue(
        parse("((userName eq \"alice\") and (active pr)) or displayName eq \"nobody\"")
            .matches(values));
    assertTrue(parse("userName eq \"alice\" and (active eq true or active eq false)").matches(values));
    assertFalse(
        parse("(userName eq \"alice\" or displayName eq \"nobody\") and active eq false")
            .matches(values));
  }

  @Test
  void keywordsAttributesAndOperatorsAreCaseInsensitive() {
    Map<String, Object> values = alice();

    assertTrue(parse("USERNAME EQ \"ALICE\"").matches(values));
    assertTrue(parse("userName eq \"alice\" AnD ACTIVE pR").matches(values));
    assertTrue(parse("DisplayName SW \"alice\" OR externalId PR").matches(values));
    assertTrue(parse("userName eq \"alice\" oR active eq false").matches(values));
  }

  @Test
  void whitespaceAndLineBreaksAreAccepted() {
    assertTrue(parse("  userName\teq\n\"alice\"  and\n\tactive  eq  true  ").matches(alice()));
  }

  // -------------------------------------------------------------------------------------------
  // Operators
  // -------------------------------------------------------------------------------------------

  @Test
  void stringEqualityAndSubstringOperatorsAreCaseInsensitive() {
    Map<String, Object> values = alice();

    assertTrue(parse("userName eq \"ALICE\"").matches(values));
    assertFalse(parse("userName eq \"bob\"").matches(values));
    assertTrue(parse("userName ne \"bob\"").matches(values));
    assertFalse(parse("userName ne \"ALICE\"").matches(values));

    assertTrue(parse("displayName co \"SMI\"").matches(values));
    assertTrue(parse("displayName sw \"alice\"").matches(values));
    assertTrue(parse("displayName ew \"SMITH\"").matches(values));
    assertFalse(parse("displayName co \"bob\"").matches(values));
    assertFalse(parse("displayName sw \"smith\"").matches(values));
    assertFalse(parse("displayName ew \"alice\"").matches(values));
  }

  @Test
  void stringOrderingOperatorsCompareLexically() {
    Map<String, Object> values = alice();

    assertTrue(parse("userName gt \"aaa\"").matches(values));
    assertTrue(parse("userName ge \"alice\"").matches(values));
    assertTrue(parse("userName ge \"ALICE\"").matches(values));
    assertTrue(parse("userName lt \"bob\"").matches(values));
    assertTrue(parse("userName le \"ALICE\"").matches(values));
    assertFalse(parse("userName gt \"alice\"").matches(values));
    assertFalse(parse("userName lt \"alice\"").matches(values));
  }

  @Test
  void presentMatchesNonNullNonBlankValues() {
    Map<String, Object> values = alice();
    assertTrue(parse("externalId pr").matches(values));
    assertTrue(parse("active pr").matches(values));
    assertTrue(parse("meta.lastModified pr").matches(values));

    values.put("externalid", "  ");
    assertFalse(parse("externalId pr").matches(values));
    values.remove("externalid");
    assertFalse(parse("externalId pr").matches(values));
  }

  @Test
  void booleanOperatorsSupportBooleanLiteralsAndQuotedBooleans() {
    Map<String, Object> values = alice();

    assertTrue(parse("active eq true").matches(values));
    assertTrue(parse("active eq \"TRUE\"").matches(values));
    assertFalse(parse("active eq false").matches(values));
    assertTrue(parse("active ne false").matches(values));
    assertFalse(parse("active ne true").matches(values));

    values.put("active", Boolean.FALSE);
    assertTrue(parse("active eq false").matches(values));
    assertTrue(parse("active eq \"false\"").matches(values));
    assertTrue(parse("active pr").matches(values));
  }

  @Test
  void timestampComparisonsParseIso8601WithOffsets() {
    Map<String, Object> values = alice();

    assertTrue(parse("meta.lastModified eq \"2026-06-01T12:00:00Z\"").matches(values));
    assertTrue(parse("meta.lastModified eq \"2026-06-01T14:00:00+02:00\"").matches(values));
    assertTrue(parse("meta.lastModified gt \"2026-01-01T00:00:00Z\"").matches(values));
    assertTrue(parse("meta.lastModified ge \"2026-06-01T12:00:00Z\"").matches(values));
    assertTrue(parse("meta.lastModified lt \"2027-01-01T00:00:00Z\"").matches(values));
    assertTrue(parse("meta.lastModified le \"2026-06-01T12:00:00Z\"").matches(values));
    assertFalse(parse("meta.lastModified gt \"2026-06-01T12:00:00Z\"").matches(values));
    assertTrue(parse("meta.lastModified ne \"2025-01-01T00:00:00Z\"").matches(values));
  }

  @Test
  void absentAttributesDoNotSatisfyComparisonsUnlessNegated() {
    Map<String, Object> values = new HashMap<>();
    values.put("username", null);
    values.put("active", null);

    assertFalse(parse("userName eq \"alice\"").matches(values));
    assertFalse(parse("userName ne \"alice\"").matches(values));
    assertFalse(parse("userName pr").matches(values));
    assertFalse(parse("active eq true").matches(values));
    assertFalse(parse("active ne false").matches(values));
    assertTrue(parse("not (userName eq \"alice\")").matches(values));
    assertTrue(parse("not (userName pr)").matches(values));
  }

  @Test
  void quotedStringsSupportJsonEscapes() {
    Map<String, Object> values = alice();
    values.put("displayname", "O\"Brien\\A");

    assertTrue(parse("displayName eq \"O\\\"Brien\\\\A\"").matches(values));
    assertTrue(parse("displayName eq \"\\u0041lice Smith\"").matches(alice()));
  }

  // -------------------------------------------------------------------------------------------
  // Malformed / unsupported filters
  // -------------------------------------------------------------------------------------------

  private static void assertInvalid(String filter) {
    ScimException error = assertThrows(ScimException.class, () -> parse(filter), filter);
    assertEquals(400, error.getHttpStatus(), filter);
    assertEquals("invalidFilter", error.getScimType(), filter);
  }

  @Test
  void malformedAndUnsupportedExpressionsReturnInvalidFilter() {
    assertInvalid(null);
    assertInvalid("");
    assertInvalid("   ");
    assertInvalid("userName");
    assertInvalid("userName eq");
    assertInvalid("userName eq \"alice\" extra");
    assertInvalid("(userName eq \"alice\"");
    assertInvalid("userName eq \"alice\")");
    assertInvalid("()");
    assertInvalid("userName eq \"alice\" and");
    assertInvalid("and userName eq \"alice\"");
    assertInvalid("or userName eq \"alice\"");
    assertInvalid("not userName eq \"alice\"");
    assertInvalid("not ()");
    assertInvalid("userName xx \"alice\"");
    assertInvalid("userName eq alice");
    assertInvalid("userName eq \"alice");
    assertInvalid("userName eq \"bad\\qescape\"");
    assertInvalid("userName eq \"\\u12\"");
    assertInvalid("userName eq 5");
    assertInvalid("userName eq null");
    assertInvalid("userName eq true");
    assertInvalid("active eq \"maybe\"");
    assertInvalid("active eq 1");
    assertInvalid("active gt true");
    assertInvalid("active co \"tru\"");
    assertInvalid("meta.lastModified co \"2026\"");
    assertInvalid("meta.lastModified sw \"2026\"");
    assertInvalid("meta.lastModified gt \"not-a-date\"");
    assertInvalid("unknown eq \"value\"");
    assertInvalid("userName eq \"alice\" xor active eq true");
    assertInvalid("notable eq \"x\"");
  }

  @Test
  void nestingDepthIsBounded() {
    StringBuilder ok = new StringBuilder();
    for (int i = 0; i < ScimFilter.MAX_NESTING_DEPTH; i++) {
      ok.append('(');
    }
    ok.append("userName eq \"alice\"");
    for (int i = 0; i < ScimFilter.MAX_NESTING_DEPTH; i++) {
      ok.append(')');
    }
    assertTrue(parse(ok.toString()).matches(alice()));

    StringBuilder deep = new StringBuilder();
    for (int i = 0; i <= ScimFilter.MAX_NESTING_DEPTH; i++) {
      deep.append('(');
    }
    deep.append("userName eq \"alice\"");
    for (int i = 0; i <= ScimFilter.MAX_NESTING_DEPTH; i++) {
      deep.append(')');
    }
    assertInvalid(deep.toString());
  }

  @Test
  void clauseCountIsBounded() {
    StringBuilder atLimit = new StringBuilder("userName eq \"alice\"");
    for (int i = 1; i < ScimFilter.MAX_CLAUSES; i++) {
      atLimit.append(" and active pr");
    }
    assertTrue(parse(atLimit.toString()).matches(alice()));

    StringBuilder overLimit = new StringBuilder("userName eq \"alice\"");
    for (int i = 0; i <= ScimFilter.MAX_CLAUSES; i++) {
      overLimit.append(" and active pr");
    }
    assertInvalid(overLimit.toString());
  }

  @Test
  void filterLengthIsBounded() {
    String padded =
        "userName eq \"" + "a".repeat(ScimFilter.MAX_FILTER_LENGTH) + "\"";
    assertInvalid(padded);
  }

  // -------------------------------------------------------------------------------------------
  // Value-path filters (#9315: Entra/Okta `emails[type eq "work"].value`, `groups[value eq ...]`)
  // -------------------------------------------------------------------------------------------

  @Test
  void valuePathComparisonMatchesAnyQualifyingEntry() {
    Map<String, Object> values = alice();

    assertTrue(parse("emails[type eq \"work\"].value eq \"alice@example.com\"").matches(values));
    assertTrue(parse("emails[type eq \"WORK\"].value eq \"ALICE@EXAMPLE.COM\"").matches(values));
    assertFalse(parse("emails[type eq \"work\"].value eq \"alice@home.example\"").matches(values));
    assertTrue(parse("emails[type eq \"home\"].value eq \"alice@home.example\"").matches(values));
    assertTrue(
        parse("emails[type eq \"work\" and primary eq true].value sw \"alice@\"").matches(values));
    assertFalse(
        parse("emails[type eq \"home\" and primary eq true].value pr").matches(values));
  }

  @Test
  void dottedMultiValuedSubAttributesMatchAnyEntry() {
    Map<String, Object> values = alice();

    assertTrue(parse("groups.value eq \"Authors\"").matches(values));
    assertTrue(parse("members.value eq \"bob\"").matches(values));
    assertTrue(parse("emails.type eq \"home\"").matches(values));
    assertTrue(parse("emails.primary eq true").matches(values));
    assertTrue(parse("groups.value pr").matches(values));
    assertFalse(parse("groups.value eq \"Admins\"").matches(values));
    assertFalse(parse("members.value eq \"carol\"").matches(values));
    assertFalse(parse("emails.type eq \"pager\"").matches(values));
  }

  @Test
  void bareValuePathIsPresenceOfMatchingEntry() {
    Map<String, Object> values = alice();

    assertTrue(parse("groups[value eq \"Editors\"]").matches(values));
    assertTrue(parse("groups[value eq \"editors\"]").matches(values));
    assertFalse(parse("groups[value eq \"Admins\"]").matches(values));
    assertTrue(parse("members[value eq \"bob\"]").matches(values));
    assertTrue(parse("groups[value eq \"Editors\"] pr").matches(values));
    assertTrue(parse("emails[type eq \"work\"] pr").matches(values));
    assertTrue(parse("emails[type eq \"work\"].value pr").matches(values));
    assertFalse(parse("emails[type eq \"pager\"].value pr").matches(values));
    assertTrue(parse("emails pr").matches(values));
    assertTrue(parse("not (groups[value eq \"Admins\"]) and userName eq \"alice\"").matches(values));
    assertTrue(parse("userName eq \"bob\" or groups[value eq \"Authors\"]").matches(values));
    assertTrue(parse("userName eq \"alice\" and members[value eq \"alice\"]").matches(values));

    values.put("emails", java.util.List.of());
    values.put("groups", java.util.List.of());
    assertFalse(parse("emails pr").matches(values));
    assertFalse(parse("groups[value eq \"Editors\"]").matches(values));
    assertFalse(parse("emails[type eq \"work\"].value eq \"alice@example.com\"").matches(values));
  }

  @Test
  void malformedValuePathFiltersReturnInvalidFilter() {
    assertInvalid("emails[type eq \"work\"");
    assertInvalid("emails[]");
    assertInvalid("emails[type eq \"work\"] eq \"alice@example.com\"");
    assertInvalid("emails[bogus eq \"work\"].value eq \"x\"");
    assertInvalid("emails[type eq \"work\"].bogus eq \"x\"");
    assertInvalid("emails[type eq \"work\"]. eq \"x\"");
    assertInvalid("userName[value eq \"alice\"]");
    assertInvalid("bogus[value eq \"x\"]");
    assertInvalid("groups[value xx \"Editors\"]");
    assertInvalid("emails eq \"alice@example.com\"");
    assertInvalid("emails[type eq \"work\"].value eq \"alice@example.com\" extra");
    // Nested value-paths inside a value filter are rejected (bounded bracket depth).
    assertInvalid("emails[groups[value eq \"Editors\"]]");
  }

  @Test
  void schemaUrnQualifiedAttributeNamesAreStrippedAndValidated() {
    Map<String, Object> values = alice();
    values.put("department", "Engineering");
    values.put("manager", Map.of("value", "bob", "displayname", "Bob Boss"));
    values.put("manager.value", "bob");

    // Enterprise-qualified and core-qualified forms resolve to the bare attribute path (#9365).
    assertTrue(
        parse(
                "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq \"Engineering\"")
            .matches(values));
    assertFalse(
        parse(
                "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq \"Sales\"")
            .matches(values));
    assertTrue(
        parse("urn:ietf:params:scim:schemas:core:2.0:User:userName eq \"alice\"").matches(values));
    assertTrue(
        parse(
                "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:manager.value eq \"bob\"")
            .matches(values));
    assertTrue(parse("manager pr").matches(values));
    assertTrue(parse("department pr").matches(values));

    // Unknown attributes stay unsupported even when URN-qualified; a dangling colon is rejected.
    assertInvalid("urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:nickname eq \"al\"");
    assertInvalid("urn:ietf:params:scim:schemas:core:2.0:User: eq \"alice\"");
  }
}
