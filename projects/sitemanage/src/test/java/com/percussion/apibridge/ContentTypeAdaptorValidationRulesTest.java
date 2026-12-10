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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSFieldValidationRules;
import com.percussion.design.objectstore.PSRule;
import com.percussion.rest.contenttypes.ContentTypeFieldRule;
import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.rest.contenttypes.ContentTypeItemExitParam;
import com.percussion.util.PSCollection;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the {@code toFieldValidationRules} decomposition (issue #7890):
 * validation-item partitioning, rules assembly, max-errors handling, and error-message handling.
 */
@Tag("UnitTest")
class ContentTypeAdaptorValidationRulesTest {

  private static ContentTypeFieldRuleExpressions bodyWith(List<ContentTypeFieldRule> validation) {
    ContentTypeFieldRuleExpressions body = new ContentTypeFieldRuleExpressions();
    body.setValidation(validation);
    return body;
  }

  private static ContentTypeFieldRule referenceRule(String reference) {
    ContentTypeFieldRule rule = new ContentTypeFieldRule();
    rule.setType(ContentTypeFieldRule.TYPE_REFERENCE);
    rule.setReference(reference);
    return rule;
  }

  private static ContentTypeFieldRule extensionRule() {
    ContentTypeFieldRule rule = new ContentTypeFieldRule();
    rule.setType(ContentTypeFieldRule.TYPE_EXTENSION);
    rule.setExtension("Java/global/percussion/generic/sys_ToUpperCase");
    rule.setParameters(List.of(new ContentTypeItemExitParam(null, "sys_title")));
    return rule;
  }

  private static List<String> toList(Iterator<?> it) {
    List<String> out = new ArrayList<>();
    while (it.hasNext()) {
      out.add(String.valueOf(it.next()));
    }
    return out;
  }

  private static int count(Iterator<?> it) {
    int n = 0;
    while (it.hasNext()) {
      it.next();
      n++;
    }
    return n;
  }

  @Test
  void emptyValidationWithNoOptions_returnsNull() {
    assertNull(ContentTypeAdaptor.toFieldValidationRules(bodyWith(List.of()), null));
  }

  @Test
  void referenceItem_populatesTrimmedReferences() {
    PSFieldValidationRules out =
        ContentTypeAdaptor.toFieldValidationRules(
            bodyWith(List.of(referenceRule("  sharedRequired  "))), null);
    assertEquals(List.of("sharedRequired"), toList(out.getRuleReferences()));
    assertEquals(0, count(out.getRules()));
  }

  @Test
  void blankReference_rejected() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ContentTypeAdaptor.toFieldValidationRules(
                    bodyWith(List.of(referenceRule("  "))), null));
    assertTrue(ex.getMessage().contains("validation[0].reference"), ex.getMessage());
  }

  @Test
  void extensionItem_populatesRules() {
    PSFieldValidationRules out =
        ContentTypeAdaptor.toFieldValidationRules(bodyWith(List.of(extensionRule())), null);
    assertEquals(1, count(out.getRules()));
    assertEquals(0, count(out.getRuleReferences()));
  }

  @Test
  void maxErrorsToStop_nonPositive_rejected() {
    ContentTypeFieldRuleExpressions body = bodyWith(List.of(referenceRule("sharedRequired")));
    body.setMaxErrorsToStop(0);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> ContentTypeAdaptor.toFieldValidationRules(body, null));
    assertTrue(ex.getMessage().contains("maxErrorsToStop"), ex.getMessage());

    body.setMaxErrorsToStop(-2);
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.toFieldValidationRules(body, null));
  }

  @Test
  void maxErrorsToStop_positive_applied() {
    ContentTypeFieldRuleExpressions body = bodyWith(List.of(referenceRule("sharedRequired")));
    body.setMaxErrorsToStop(3);
    PSFieldValidationRules out = ContentTypeAdaptor.toFieldValidationRules(body, null);
    assertEquals(3, out.getMaxErrorsToStop());
  }

  @Test
  void errorMessage_blank_clearsMessage() {
    ContentTypeFieldRuleExpressions body = bodyWith(List.of(referenceRule("sharedRequired")));
    body.setErrorMessage("   ");
    PSFieldValidationRules out = ContentTypeAdaptor.toFieldValidationRules(body, null);
    assertNull(out.getErrorMessage());
  }

  @Test
  void errorMessage_value_trimmed() {
    ContentTypeFieldRuleExpressions body = bodyWith(List.of(referenceRule("sharedRequired")));
    body.setErrorMessage("  Required value  ");
    PSFieldValidationRules out = ContentTypeAdaptor.toFieldValidationRules(body, null);
    assertEquals("Required value", out.getErrorMessage().getText());
  }

  @Test
  void partitionValidationItems_splitsRulesAndRefs() {
    PSCollection<PSRule> rules = new PSCollection<>(PSRule.class);
    PSCollection<String> refs = new PSCollection<>(String.class);
    ContentTypeAdaptor.partitionValidationItems(
        List.of(extensionRule(), referenceRule(" sharedRequired ")), rules, refs);
    assertEquals(1, rules.size());
    assertEquals(List.of("sharedRequired"), new ArrayList<>(refs));
  }

  @Test
  void newValidationRules_assemblesParts() {
    PSCollection<PSRule> rules = new PSCollection<>(PSRule.class);
    rules.add(ContentTypeAdaptor.toPsRule(extensionRule(), "validation[0]"));
    PSCollection<String> refs = new PSCollection<>(String.class);
    refs.add("sharedRequired");
    PSFieldValidationRules out = ContentTypeAdaptor.newValidationRules(rules, refs, null);
    assertEquals(1, count(out.getRules()));
    assertEquals(List.of("sharedRequired"), toList(out.getRuleReferences()));
    assertNull(out.getApplyWhen());
  }

  @Test
  void applyValidationMaxErrors_null_isNoOp() {
    PSFieldValidationRules out =
        ContentTypeAdaptor.newValidationRules(
            new PSCollection<>(PSRule.class), new PSCollection<>(String.class), null);
    ContentTypeAdaptor.applyValidationMaxErrors(out, null);
    ContentTypeAdaptor.applyValidationErrorMessage(out, null);
    assertNull(out.getErrorMessage());
  }

  @Test
  void applyValidationErrorMessage_blank_setsNull() {
    PSFieldValidationRules out =
        ContentTypeAdaptor.newValidationRules(
            new PSCollection<>(PSRule.class), new PSCollection<>(String.class), null);
    ContentTypeAdaptor.applyValidationErrorMessage(out, "   ");
    assertNull(out.getErrorMessage());
    ContentTypeAdaptor.applyValidationErrorMessage(out, "  boom  ");
    assertEquals("boom", out.getErrorMessage().getText());
  }
}
