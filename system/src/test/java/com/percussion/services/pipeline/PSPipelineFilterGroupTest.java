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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("Nested pipeline filter groups")
class PSPipelineFilterGroupTest {

  @Test
  void validate_rejectsEmptyGroupAndMissingColumn() {
    FilterGroupIr empty = new FilterGroupIr();
    empty.setType(FilterGroupIr.TYPE_GROUP);
    empty.setOp(FilterGroupIr.OP_AND);
    PSPipelineIrException noChild =
        assertThrows(PSPipelineIrException.class, () -> PSPipelineFilterGroup.validate(empty));
    assertTrue(noChild.getMessage().toLowerCase().contains("child"), noChild.getMessage());

    FilterGroupIr pred = predicate("sku", "=", "SKU-1");
    pred.setLeft("");
    FilterGroupIr root = group(FilterGroupIr.OP_AND, pred);
    PSPipelineIrException noCol =
        assertThrows(PSPipelineIrException.class, () -> PSPipelineFilterGroup.validate(root));
    assertTrue(noCol.getMessage().toLowerCase().contains("column"), noCol.getMessage());
  }

  @Test
  void filterRows_nestedAndOrMatchesFixtureShape() throws Exception {
    FilterGroupIr nested =
        group(FilterGroupIr.OP_OR, predicate("qty", "=", "3"), predicate("qty", "=", "99"));
    FilterGroupIr root = group(FilterGroupIr.OP_AND, predicate("sku", "=", "SKU-1"), nested);
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "name", "Loopback Widget", "qty", 3),
            Map.of("sku", "SKU-2", "name", "Local Gadget", "qty", 7));
    List<Map<String, Object>> out = PSPipelineFilterGroup.filterRows(root, rows, Map.of());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void filterRows_collectionInAndNotInMatchFixtureRows() throws Exception {
    FilterGroupIr in =
        predicate("sku", "IN", null, WhereClauseIr.KIND_COLLECTION, List.of("SKU-1", "SKU-9"));
    FilterGroupIr rootIn = group(FilterGroupIr.OP_AND, in);
    List<Map<String, Object>> rows = fixtureRows();
    List<Map<String, Object>> inRows =
        PSPipelineFilterGroup.filterRows(rootIn, rows, PipelineExecuteRequest.empty());
    assertEquals(1, inRows.size());
    assertEquals("SKU-1", inRows.get(0).get("sku"));

    FilterGroupIr notIn =
        predicate("sku", "NOT IN", null, WhereClauseIr.KIND_COLLECTION, List.of("SKU-2"));
    List<Map<String, Object>> notInRows =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, notIn), rows, PipelineExecuteRequest.empty());
    assertEquals(1, notInRows.size());
    assertEquals("SKU-1", notInRows.get(0).get("sku"));
  }

  @Test
  void filterRows_trustedContextKindsResolveFromRequestMaps() throws Exception {
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setUserContext(Map.of("name", "Loopback Widget"));
    req.setHeaders(Map.of("x-qa-sku", "SKU-1"));
    req.setCookies(Map.of("qaQty", "3"));
    req.setCmsItemStatus(Map.of("CONTENTSTATUS.STATEID", "3"));

    FilterGroupIr byUser =
        group(
            FilterGroupIr.OP_AND,
            predicate("name", "=", "name", WhereClauseIr.KIND_USER_CONTEXT, null));
    assertEquals(
        1, PSPipelineFilterGroup.filterRows(byUser, fixtureRows(), req).size());

    FilterGroupIr byHeader =
        group(
            FilterGroupIr.OP_AND,
            predicate("sku", "=", "X-QA-Sku", WhereClauseIr.KIND_HEADER, null));
    assertEquals(
        "SKU-1",
        PSPipelineFilterGroup.filterRows(byHeader, fixtureRows(), req).get(0).get("sku"));

    FilterGroupIr byCookie =
        group(
            FilterGroupIr.OP_AND,
            predicate("qty", "=", "qaQty", WhereClauseIr.KIND_COOKIE, null));
    assertEquals(
        "SKU-1",
        PSPipelineFilterGroup.filterRows(byCookie, fixtureRows(), req).get(0).get("sku"));

    FilterGroupIr byStatus =
        group(
            FilterGroupIr.OP_AND,
            predicate(
                "qty", "=", "CONTENTSTATUS.STATEID", WhereClauseIr.KIND_CMS_ITEM_STATUS, null));
    assertEquals(
        "SKU-1",
        PSPipelineFilterGroup.filterRows(byStatus, fixtureRows(), req).get(0).get("sku"));
  }

  @Test
  void filterRows_typedNumberLiteralComparesNumerically() throws Exception {
    FilterGroupIr pred = predicate("qty", "=", "3", WhereClauseIr.KIND_LITERAL, null);
    pred.setValueType(WhereClauseIr.TYPE_NUMBER);
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), fixtureRows(), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void validate_rejectsCollectionWithoutInAndBadCmsTable() {
    FilterGroupIr badCollection =
        predicate("sku", "=", null, WhereClauseIr.KIND_COLLECTION, List.of("SKU-1"));
    PSPipelineIrException collectionError =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, badCollection)));
    assertTrue(
        collectionError.getMessage().contains("COLLECTION"), collectionError.getMessage());

    FilterGroupIr badStatus =
        predicate("qty", "=", "BOGUS.COLUMN", WhereClauseIr.KIND_CMS_ITEM_STATUS, null);
    PSPipelineIrException statusError =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, badStatus)));
    assertTrue(
        statusError.getMessage().contains("CMS_ITEM_STATUS"), statusError.getMessage());
  }

  @Test
  void filterRows_missingHeaderFailsClosedUnlessOmitted() throws Exception {
    FilterGroupIr pred =
        predicate("sku", "=", "x-missing", WhereClauseIr.KIND_HEADER, null);
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineFilterGroup.filterRows(
                    group(FilterGroupIr.OP_AND, pred),
                    fixtureRows(),
                    PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("HEADER"), ex.getMessage());

    pred.setOmitWhenNull(true);
    assertEquals(
        2,
        PSPipelineFilterGroup.filterRows(
                group(FilterGroupIr.OP_AND, pred),
                fixtureRows(),
                PipelineExecuteRequest.empty())
            .size());
  }

  @Test
  void filterRows_dateAndBooleanTypedLiteralsCompareByCoercedType() throws Exception {
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "released", "2026-01-15", "active", true),
            Map.of("sku", "SKU-2", "released", "2026-02-01", "active", false));

    FilterGroupIr datePred = predicate("released", "=", "2026-01-15");
    datePred.setValueType(WhereClauseIr.TYPE_DATE);
    List<Map<String, Object>> byDate =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, datePred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, byDate.size());
    assertEquals("SKU-1", byDate.get(0).get("sku"));

    FilterGroupIr boolPred = predicate("active", "=", "true");
    boolPred.setValueType(WhereClauseIr.TYPE_BOOLEAN);
    List<Map<String, Object>> byBool =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, boolPred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, byBool.size());
    assertEquals("SKU-1", byBool.get(0).get("sku"));
  }

  @Test
  void filterRows_dateTimeLiteralMatchesIsoDateTimeRowValue() throws Exception {
    FilterGroupIr pred = predicate("released", "=", "2026-01-15T10:30:00");
    pred.setValueType(WhereClauseIr.TYPE_DATE);
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "released", "2026-01-15T10:30:00"),
            Map.of("sku", "SKU-2", "released", "2026-01-15T11:00:00"));
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void filterRows_sqlDateRowMatchesDateLiteral() throws Exception {
    // #8440 B1: java.sql.Date.toInstant() throws UnsupportedOperationException; a JDBC
    // DATE row value must still match a DATE-typed literal by its local date.
    FilterGroupIr pred = predicate("released", "=", "2026-01-15");
    pred.setValueType(WhereClauseIr.TYPE_DATE);
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "released", java.sql.Date.valueOf("2026-01-15")),
            Map.of("sku", "SKU-2", "released", java.sql.Date.valueOf("2026-02-01")));
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void filterRows_sqlTimeRowFiltersWithoutThrowing() throws Exception {
    // #8440 B1: java.sql.Time.toInstant() throws UnsupportedOperationException; filtering
    // a JDBC TIME row value must not throw and must still match its time-of-day text.
    FilterGroupIr pred = predicate("starts", "=", "10:30:00");
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "starts", java.sql.Time.valueOf("10:30:00")),
            Map.of("sku", "SKU-2", "starts", java.sql.Time.valueOf("11:00:00")));
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void filterRows_blankLiteralOmittedWhenOmitWhenNull() throws Exception {
    FilterGroupIr pred = predicate("sku", "=", "  ");
    pred.setOmitWhenNull(true);
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), fixtureRows(), PipelineExecuteRequest.empty());
    assertEquals(2, out.size());
  }

  @Test
  void filterRows_cgiStyleHeaderNameResolvesAgainstServletHeader() throws Exception {
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setHeaders(Map.of("X-QA-Type", "workflow"));
    FilterGroupIr pred =
        predicate("sku", "=", "HTTP_X_QA_TYPE", WhereClauseIr.KIND_HEADER, null);
    List<Map<String, Object>> rows =
        List.of(Map.of("sku", "workflow"), Map.of("sku", "locale"));
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(group(FilterGroupIr.OP_AND, pred), rows, req);
    assertEquals(1, out.size());
    assertEquals("workflow", out.get(0).get("sku"));
  }

  @Test
  void filterRows_isNullAndIsNotNullOperators() throws Exception {
    java.util.Map<String, Object> missing = new java.util.HashMap<>();
    missing.put("sku", "SKU-1");
    java.util.Map<String, Object> present = new java.util.HashMap<>();
    present.put("sku", "SKU-2");
    present.put("name", "Local Gadget");
    List<java.util.Map<String, Object>> rows = List.of(missing, present);

    List<java.util.Map<String, Object>> nullRows =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, predicate("name", "IS NULL", null)), rows, Map.of());
    assertEquals(1, nullRows.size());
    assertEquals("SKU-1", nullRows.get(0).get("sku"));

    List<java.util.Map<String, Object>> notNullRows =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, predicate("name", "IS NOT NULL", null)), rows, Map.of());
    assertEquals(1, notNullRows.size());
    assertEquals("SKU-2", notNullRows.get(0).get("sku"));
  }

  @Test
  void filterRows_columnRightOperandComparesRowColumns() throws Exception {
    FilterGroupIr pred = predicate("qty", ">", "threshold", WhereClauseIr.KIND_COLUMN, null);
    List<java.util.Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "qty", 10, "threshold", 3),
            Map.of("sku", "SKU-2", "qty", 1, "threshold", 3));
    List<java.util.Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));
  }

  @Test
  void matches_temporalRowValuesCompareByInstant() throws Exception {
    // Exercises the extracted toInstantFromTemporal / parseInstantString helpers (#8447) for the
    // java.time and Timestamp row forms not covered by the sql.Date/sql.Time tests above.
    FilterGroupIr pred = predicate("released", "=", "2026-01-15T10:30:00Z");
    pred.setValueType(WhereClauseIr.TYPE_DATE);
    List<java.util.Map<String, Object>> rows =
        List.of(
            Map.of(
                "sku", "SKU-1",
                "released", java.time.Instant.parse("2026-01-15T10:30:00Z")),
            Map.of("sku", "SKU-2", "released", java.time.LocalDate.of(2026, 1, 15)));
    List<java.util.Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, pred), rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));

    FilterGroupIr localPred = predicate("released", "=", "2026-01-15");
    localPred.setValueType(WhereClauseIr.TYPE_DATE);
    List<java.util.Map<String, Object>> localRows =
        List.of(
            Map.of("sku", "SKU-1", "released", java.time.LocalDateTime.parse("2026-01-15T00:00:00")),
            Map.of("sku", "SKU-2", "released", java.sql.Timestamp.valueOf("2026-02-01 00:00:00")));
    List<java.util.Map<String, Object>> localOut =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, localPred), localRows, PipelineExecuteRequest.empty());
    assertEquals(1, localOut.size());
    assertEquals("SKU-1", localOut.get(0).get("sku"));
  }

  @Test
  void validate_rejectsUnsupportedOperatorsAtSaveTime_SEL02() {
    // SEL-02 (#8485): the product SQL operator set is enforced by validate() itself, so an
    // authoring save fails closed instead of persisting a predicate that only fails at execute.
    for (String bad : List.of("REGEXP", "===", "CONTAINS", "IS", "~", "NOTLIKE")) {
      FilterGroupIr root = group(FilterGroupIr.OP_AND, predicate("sku", bad, "SKU-1"));
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class, () -> PSPipelineFilterGroup.validate(root), bad);
      assertTrue(ex.getMessage().contains("not supported"), ex.getMessage());
    }
  }

  @Test
  void validate_acceptsFullProductOperatorSet_SEL02() throws Exception {
    for (String op :
        List.of("=", "<>", "!=", "<", "<=", ">", ">=", "LIKE", "NOT LIKE")) {
      PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, predicate("qty", op, "3")));
    }
    // Unary operators need no right operand (SEL-02/SEL-04).
    PSPipelineFilterGroup.validate(
        group(FilterGroupIr.OP_AND, predicate("sku", "IS NULL", null)));
    PSPipelineFilterGroup.validate(
        group(FilterGroupIr.OP_AND, predicate("sku", "IS NOT NULL", null)));
    // Case/whitespace variants normalize to the same product set.
    PSPipelineFilterGroup.validate(
        group(FilterGroupIr.OP_AND, predicate("sku", " not  like ", "SKU%")));
  }

  @Test
  void validate_unaryOperatorIgnoresStaleRightOperand_SEL02() throws Exception {
    // #8485 agy BLOCK: switching a predicate to IS NULL hides the right-operand controls in
    // the UI; stale COLLECTION / CMS_ITEM_STATUS operand state must not trap the save.
    FilterGroupIr collectionOperand =
        predicate("sku", "IS NULL", null, WhereClauseIr.KIND_COLLECTION, List.of("SKU-1"));
    PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, collectionOperand));

    FilterGroupIr cmsOperand =
        predicate("sku", "IS NOT NULL", "BOGUS.COLUMN", WhereClauseIr.KIND_CMS_ITEM_STATUS, null);
    PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, cmsOperand));
  }

  @Test
  void validate_functionLeftKindAcceptsAllowListedExpressionAndFiltersRows_SEL07() throws Exception {
    FilterGroupIr lower =
        functionPredicate("LOWER(name)", "=", "loopback widget");
    FilterGroupIr root = group(FilterGroupIr.OP_AND, lower);
    PSPipelineFilterGroup.validate(root);
    List<Map<String, Object>> rows =
        List.of(
            Map.of("sku", "SKU-1", "name", "Loopback Widget", "qty", 3),
            Map.of("sku", "SKU-2", "name", "Local Gadget", "qty", 7));
    List<Map<String, Object>> out =
        PSPipelineFilterGroup.filterRows(root, rows, PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("SKU-1", out.get(0).get("sku"));

    // COALESCE skips a null column value and compares the literal fallback.
    FilterGroupIr coalesce =
        functionPredicate("COALESCE(sku, 'MISSING')", "=", "MISSING");
    List<Map<String, Object>> withNull = new java.util.ArrayList<>();
    java.util.Map<String, Object> nullRow = new java.util.HashMap<>();
    nullRow.put("name", "No Sku");
    withNull.add(nullRow);
    withNull.add(Map.of("sku", "SKU-9", "name", "Has Sku"));
    List<Map<String, Object>> coalesced =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, coalesce), withNull, PipelineExecuteRequest.empty());
    assertEquals(1, coalesced.size());
    assertEquals("No Sku", coalesced.get(0).get("name"));

    // Function left operand also works with unary operators (applied to the computed value).
    FilterGroupIr isNull = functionPredicate("TRIM(name)", "IS NULL", null);
    List<Map<String, Object>> nullComputed =
        new java.util.ArrayList<>();
    java.util.Map<String, Object> nullName = new java.util.HashMap<>();
    nullName.put("sku", "SKU-3");
    nullComputed.add(nullName);
    nullComputed.add(Map.of("sku", "SKU-4", "name", " "));
    List<Map<String, Object>> matched =
        PSPipelineFilterGroup.filterRows(
            group(FilterGroupIr.OP_AND, isNull), nullComputed, PipelineExecuteRequest.empty());
    assertEquals(1, matched.size());
    assertEquals("SKU-3", matched.get(0).get("sku"));
  }

  @Test
  void validate_functionLeftKindRejectsInjectionAndUnknownLeftKind_SEL07() {
    FilterGroupIr injected = functionPredicate("LOWER(name) OR 1=1", "=", "x");
    PSPipelineIrException bad =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, injected)));
    assertTrue(bad.getMessage().contains("SQL function"), bad.getMessage());

    FilterGroupIr unknownKind = functionPredicate("name", "=", "SKU-1");
    unknownKind.setLeftKind("PARAM");
    PSPipelineIrException kind =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, unknownKind)));
    assertTrue(kind.getMessage().contains("COLUMN or FUNCTION"), kind.getMessage());

    FilterGroupIr blankFunction = functionPredicate("  ", "=", "SKU-1");
    PSPipelineIrException blank =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineFilterGroup.validate(group(FilterGroupIr.OP_AND, blankFunction)));
    assertTrue(blank.getMessage().contains("SQL function expression is required"), blank.getMessage());
  }

  @Test
  void validate_reportsStructuralAndPredicateErrorsForRefactoredBranches() {
    assertValidationMessage(predicate("sku", "=", "SKU-1"), "root must be type GROUP");
    assertValidationMessage(
        group("XOR", predicate("sku", "=", "SKU-1")), "op must be AND or OR");

    FilterGroupIr nullChild = group(FilterGroupIr.OP_AND, predicate("sku", "=", "SKU-1"));
    nullChild.setChildren(java.util.Arrays.asList((FilterGroupIr) null));
    assertValidationMessage(nullChild, "null node");

    FilterGroupIr badNodeType = group(FilterGroupIr.OP_AND, predicate("sku", "=", "SKU-1"));
    badNodeType.getChildren().get(0).setType("OTHER");
    assertValidationMessage(badNodeType, "GROUP or PREDICATE");

    assertValidationMessage(
        group(FilterGroupIr.OP_AND, predicate("sku", "   ", "SKU-1")), "operator is required");

    FilterGroupIr badRightKind = predicate("sku", "=", "SKU-1");
    badRightKind.setRightKind("BOGUS");
    assertValidationMessage(group(FilterGroupIr.OP_AND, badRightKind), "rightKind must be");

    FilterGroupIr badValueType = predicate("sku", "=", "SKU-1");
    badValueType.setValueType("MONEY");
    assertValidationMessage(group(FilterGroupIr.OP_AND, badValueType), "valueType must be");

    FilterGroupIr inColumn =
        predicate("sku", "IN", "OTHER.COLUMN", WhereClauseIr.KIND_COLUMN, null);
    assertValidationMessage(
        group(FilterGroupIr.OP_AND, inColumn), "cannot use a COLUMN right operand");

    FilterGroupIr emptyCollection =
        predicate("sku", "IN", null, WhereClauseIr.KIND_COLLECTION, List.of());
    assertValidationMessage(group(FilterGroupIr.OP_AND, emptyCollection), "requires rightValues");

    FilterGroupIr blankValue = predicate("sku", "=", "  ");
    assertValidationMessage(group(FilterGroupIr.OP_AND, blankValue), "value is required");
  }

  private static void assertValidationMessage(FilterGroupIr candidate, String expected) {
    PSPipelineIrException ex =
        assertThrows(PSPipelineIrException.class, () -> PSPipelineFilterGroup.validate(candidate));
    assertTrue(ex.getMessage().contains(expected), ex.getMessage());
  }

  private static FilterGroupIr functionPredicate(String left, String operator, String right) {
    FilterGroupIr p = new FilterGroupIr();
    p.setType(FilterGroupIr.TYPE_PREDICATE);
    p.setLeftKind(WhereClauseIr.KIND_FUNCTION);
    p.setLeft(left);
    p.setOperator(operator);
    p.setRightKind("LITERAL");
    p.setRight(right);
    p.setOmitWhenNull(false);
    return p;
  }

  private static List<Map<String, Object>> fixtureRows() {
    return List.of(
        Map.of("sku", "SKU-1", "name", "Loopback Widget", "qty", 3),
        Map.of("sku", "SKU-2", "name", "Local Gadget", "qty", 7));
  }

  private static FilterGroupIr predicate(
      String left,
      String operator,
      String right,
      String rightKind,
      List<String> rightValues) {
    FilterGroupIr p = predicate(left, operator, right);
    p.setRightKind(rightKind);
    p.setRightValues(rightValues);
    return p;
  }

  private static FilterGroupIr group(String op, FilterGroupIr... children) {
    FilterGroupIr g = new FilterGroupIr();
    g.setType(FilterGroupIr.TYPE_GROUP);
    g.setOp(op);
    g.setChildren(List.of(children));
    return g;
  }

  private static FilterGroupIr predicate(String left, String operator, String right) {
    FilterGroupIr p = new FilterGroupIr();
    p.setType(FilterGroupIr.TYPE_PREDICATE);
    p.setLeftKind("COLUMN");
    p.setLeft(left);
    p.setOperator(operator);
    p.setRightKind("LITERAL");
    p.setRight(right);
    return p;
  }
}
