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

package com.percussion.services.pipeline.sql;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Equivalence pins for the issue-8453 behavior-preserving complexity refactor of {@code
 * PSPipelineSqlPlanner} (helper extraction in resolveMutationOperation, planInserts,
 * validateNativeSelectStatement, appendMultiTableFrom, normalizeJoinType, and
 * stripSqlStringLiterals). These branches had no direct unit coverage before the refactor; SQL
 * text, bind values, and error messages must remain byte-identical.
 */
@DisplayName("PSPipelineSqlPlanner refactor equivalence (#8453)")
class PSPipelineSqlPlannerRefactorEquivalenceTest {

  // ---- resolveMutationOperation -----------------------------------------------------------

  @Test
  void resolveRequestedOperation_allowedEach() throws Exception {
    assertEquals(
        PipelineExecuteRequest.OP_INSERT,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(true, true, true), requestWithOperation(" Insert ")));
    assertEquals(
        PipelineExecuteRequest.OP_UPDATE,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(true, true, true), requestWithOperation("UPDATE")));
    assertEquals(
        PipelineExecuteRequest.OP_DELETE,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(true, true, true), requestWithOperation("delete")));
  }

  @Test
  void resolveRequestedOperation_disallowedEach() {
    assertThrowsMessage(
        "does not allow insert (updater.allowInsert=false)",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(false, true, false), requestWithOperation("insert")));
    assertThrowsMessage(
        "does not allow update (updater.allowUpdate=false)",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(true, false, true), requestWithOperation("update")));
    assertThrowsMessage(
        "does not allow delete (updater.allowDelete=false)",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(true, true, false), requestWithOperation("delete")));
  }

  @Test
  void resolveRequestedOperation_unknown() {
    assertThrowsMessage(
        "Unknown mutation operation 'merge' (expected insert, update, or delete)",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(true, true, true), requestWithOperation("merge")));
  }

  @Test
  void resolveSoleAllowedOperation_eachSingleFlagAndBlankOp() throws Exception {
    assertEquals(
        PipelineExecuteRequest.OP_INSERT,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(true, false, false), PipelineExecuteRequest.empty()));
    assertEquals(
        PipelineExecuteRequest.OP_UPDATE,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(false, true, false), PipelineExecuteRequest.empty()));
    assertEquals(
        PipelineExecuteRequest.OP_DELETE,
        PSPipelineSqlPlanner.resolveMutationOperation(
            updateResource(false, false, true), requestWithOperation("  ")));
  }

  @Test
  void resolveOmittedOperation_multipleAndNoneAllowed() {
    assertThrowsMessage(
        "allows multiple mutations; request.operation is required",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(true, true, false), PipelineExecuteRequest.empty()));
    assertThrowsMessage(
        "allows none of insert/update/delete",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                updateResource(false, false, false), PipelineExecuteRequest.empty()));
  }

  @Test
  void resolveMutationOperation_wrongKindAndMissingUpdater() {
    PipelineResourceIr queryKind = updateResource(true, false, false);
    queryKind.setKind(PipelineResourceIr.KIND_QUERY);
    assertThrowsMessage(
        "Resource kind is not UPDATE: QUERY",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                queryKind, requestWithOperation("insert")));

    PipelineResourceIr noUpdater = updateResource(true, false, false);
    noUpdater.getStages().getUpdater().setPresent(false);
    assertThrowsMessage(
        "UPDATE resource has no updater stage: Upd",
        () ->
            PSPipelineSqlPlanner.resolveMutationOperation(
                noUpdater, requestWithOperation("insert")));
  }

  // ---- planInserts --------------------------------------------------------------------------

  @Test
  void planInserts_buildsExactSqlAndBindsSkippingNulls() throws Exception {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", null);
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planInserts(updateResource(true, false, false), req);

    assertEquals(1, plans.size());
    assertEquals(
        "INSERT INTO \"PSX_ADMINLOOKUP\" (\"TYPE\", \"NAME\") VALUES (?, ?)",
        plans.get(0).getSql());
    assertEquals(List.of("workflow", "wf1"), plans.get(0).getParameters());
    assertEquals(PSPipelineSqlPlan.Kind.UPDATE, plans.get(0).getKind());
    assertEquals("insert:PSX_ADMINLOOKUP", plans.get(0).getDescription());
  }

  @Test
  void planInserts_multipleRowsAndParamsFallback() throws Exception {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(
        List.of(
            Map.of("TYPE", "workflow", "NAME", "wf1"),
            Map.of("NAME", "only-name")));
    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planInserts(updateResource(true, false, false), req);
    assertEquals(2, plans.size());
    assertEquals(
        "INSERT INTO \"PSX_ADMINLOOKUP\" (\"NAME\") VALUES (?)", plans.get(1).getSql());
    assertEquals(List.of("only-name"), plans.get(1).getParameters());

    List<PSPipelineSqlPlan> fromParams =
        PSPipelineSqlPlanner.planInserts(
            updateResource(true, false, false),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "from-params")));
    assertEquals(1, fromParams.size());
    assertEquals(List.of("from-params"), fromParams.get(0).getParameters());
  }

  @Test
  void planInserts_rowWithoutMappedValuesRejected() {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(Map.of("OTHER", "x")));
    assertThrowsMessage(
        "Insert row has no values matching mapped columns",
        () -> PSPipelineSqlPlanner.planInserts(updateResource(true, false, false), req));
  }

  @Test
  void planInserts_guardAndMappingFailuresKeepExactMessages() {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(Map.of("TYPE", "workflow")));
    assertThrowsMessage(
        "does not allow insert (updater.allowInsert=false)",
        () -> PSPipelineSqlPlanner.planInserts(updateResource(false, true, false), req));

    PipelineResourceIr noMappings = updateResource(true, false, false);
    noMappings.getStages().getMapper().setMappings(List.of());
    assertThrowsMessage(
        "UPDATE resource has no COLUMN mappings for insert: Upd",
        () -> PSPipelineSqlPlanner.planInserts(noMappings, req));
  }

  // ---- validateNativeSelectStatement --------------------------------------------------------

  @Test
  void validateNative_everyUnsafeKeywordRejectedOutsideLiteralAcceptedInside() throws Exception {
    List<String> keywords =
        List.of(
            "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE", "MERGE", "EXEC", "EXECUTE",
            "CALL", "INTO");
    for (String keyword : keywords) {
      String outside = "SELECT x FROM t WHERE 1 = 1 " + keyword + " y";
      assertThrowsMessage(
          "unsafe keyword",
          () -> PSPipelineSqlPlanner.validateNativeSelectStatement(outside));
      String inside = "SELECT x FROM t WHERE note = '" + keyword + " stuff'";
      assertEquals(inside, PSPipelineSqlPlanner.validateNativeSelectStatement(inside));
    }
  }

  // ---- stripSqlStringLiterals ---------------------------------------------------------------

  @Test
  void stripSqlStringLiterals_pinsEscapedAndUnterminatedLiterals() {
    assertEquals("", PSPipelineSqlPlanner.stripSqlStringLiterals(null));
    assertEquals("", PSPipelineSqlPlanner.stripSqlStringLiterals(""));
    assertEquals("SELECT 1", PSPipelineSqlPlanner.stripSqlStringLiterals("SELECT 1"));
    assertEquals(
        "SELECT  FROM t WHERE x=",
        PSPipelineSqlPlanner.stripSqlStringLiterals("SELECT 'a=b' FROM t WHERE x='EXEC'"));
    // Doubled quote stays inside the literal, so DELETE never leaks out.
    assertEquals(
        "SELECT  FROM t",
        PSPipelineSqlPlanner.stripSqlStringLiterals("SELECT 'it''s DELETE' FROM t"));
    assertEquals("ab", PSPipelineSqlPlanner.stripSqlStringLiterals("a''b"));
    assertEquals("SELECT ", PSPipelineSqlPlanner.stripSqlStringLiterals("SELECT 'abc"));
    assertEquals("", PSPipelineSqlPlanner.stripSqlStringLiterals("'a''"));
    assertFalse(PSPipelineSqlPlanner.stripSqlStringLiterals("SELECT 'it''s DELETE' FROM t")
        .contains("DELETE"));
  }

  // ---- normalizeJoinType (via planQuery) ----------------------------------------------------

  @Test
  void normalizeJoinType_classicSpellingsMapToAnsiKeywords() throws Exception {
    assertJoinSql("innerjoin", "INNER JOIN");
    assertJoinSql("Left_Outer", "LEFT OUTER JOIN");
    assertJoinSql("Right Outer", "RIGHT OUTER JOIN");
    assertJoinSql("FULLOUTER", "FULL OUTER JOIN");
    assertJoinSql("", "INNER JOIN");
  }

  @Test
  void normalizeJoinType_unsupportedRejected() {
    PipelineResourceIr res =
        joinResource(
            "BadJoin",
            List.of(table("TA", "A"), table("TB", "B")),
            List.of(join("CROSS", "A", "B")));
    assertThrowsMessage(
        "Unsupported join type: CROSS",
        () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
  }

  // ---- appendMultiTableFrom (via planQuery) -------------------------------------------------

  @Test
  void multiTable_flipIntroducesLeftTableWithFlippedOuterType() throws Exception {
    // Root A; edge B->A with LEFT: B is introduced from the right endpoint, type flips to RIGHT.
    PipelineResourceIr res =
        joinResource(
            "Flip",
            List.of(table("TA", "A"), table("TB", "B")),
            List.of(join(BackendJoinIr.TYPE_LEFT, "B", "A")));
    String sql = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()).getSql();
    assertTrue(sql.contains("RIGHT OUTER JOIN \"TB\" \"B\""), sql);
    assertTrue(sql.contains("ON \"A\".\"ACOL\" = \"B\".\"BCOL\""), sql);
  }

  @Test
  void multiTable_secondPassAttachesChainInLaterPass() throws Exception {
    // Edges listed back-to-front: B-C edge cannot attach until A-B attaches B (next pass).
    PipelineResourceIr res =
        joinResource(
            "Chain",
            List.of(table("TA", "A"), table("TB", "B"), table("TC", "C")),
            List.of(
                join(BackendJoinIr.TYPE_INNER, "B", "C"),
                join(BackendJoinIr.TYPE_INNER, "A", "B")));
    String sql = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()).getSql();
    assertTrue(sql.contains("INNER JOIN \"TB\" \"B\""), sql);
    assertTrue(sql.contains("INNER JOIN \"TC\" \"C\""), sql);
    assertTrue(sql.indexOf("\"TB\" \"B\"") < sql.indexOf("\"TC\" \"C\""), sql);
  }

  @Test
  void multiTable_cycleEdgeDeferredToWhere() throws Exception {
    PipelineResourceIr res =
        joinResource(
            "Cycle",
            List.of(table("TA", "A"), table("TB", "B")),
            List.of(
                join(BackendJoinIr.TYPE_INNER, "A", "B"),
                join(BackendJoinIr.TYPE_INNER, "B", "A")));
    // Second edge reuses same columns; give it distinct column names via left/right builder below.
    res.getStages().getBackendTank().getJoins().get(1).setLeft("B.BYCOL");
    res.getStages().getBackendTank().getJoins().get(1).setRight("A.AYCOL");
    String sql = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()).getSql();
    assertTrue(sql.contains("WHERE \"B\".\"BYCOL\" = \"A\".\"AYCOL\""), sql);
  }

  @Test
  void multiTable_disconnectedComponentRejected() {
    PipelineResourceIr res =
        joinResource(
            "Disc",
            List.of(table("TA", "A"), table("TB", "B"), table("TC", "C"), table("TD", "D")),
            List.of(
                join(BackendJoinIr.TYPE_INNER, "A", "B"),
                join(BackendJoinIr.TYPE_INNER, "C", "D")));
    assertThrowsMessage(
        "Disconnected join graph: cannot attach remaining join edges from root table 'A'",
        () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
  }

  @Test
  void multiTable_duplicateAliasRejectedCaseInsensitively() {
    PipelineResourceIr res =
        joinResource(
            "Dup",
            List.of(table("TA", "X"), table("TB", "x")),
            List.of(join(BackendJoinIr.TYPE_INNER, "X", "x")));
    assertThrowsMessage(
        "Duplicate backend table alias 'x'",
        () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
  }

  @Test
  void multiTable_nullTablesAndEdgesSkipped() throws Exception {
    PipelineResourceIr res =
        joinResource(
            "Nulls",
            Arrays.asList(null, table("TA", "A"), table("TB", "B")),
            Arrays.asList(null, join(BackendJoinIr.TYPE_INNER, "A", "B")));
    String sql = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()).getSql();
    assertTrue(sql.contains("INNER JOIN \"TB\" \"B\" ON \"A\".\"ACOL\" = \"B\".\"BCOL\""), sql);
  }

  // ---- builders -------------------------------------------------------------------------------

  private static void assertJoinSql(String joinType, String expectedKeyword) throws Exception {
    PipelineResourceIr res =
        joinResource(
            "JoinSpell",
            List.of(table("TA", "A"), table("TB", "B")),
            List.of(join(joinType, "A", "B")));
    String sql = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()).getSql();
    assertTrue(sql.contains(expectedKeyword + " \"TB\" \"B\""), sql);
  }

  private static PipelineExecuteRequest requestWithOperation(String op) {
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setOperation(op);
    return req;
  }

  private static PipelineResourceIr updateResource(boolean ins, boolean upd, boolean del) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("Upd");
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setTables(List.of(table("PSX_ADMINLOOKUP", "PSX_ADMINLOOKUP")));
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@Type", "PSX_ADMINLOOKUP.TYPE"),
            mapping("Properties/@Name", "PSX_ADMINLOOKUP.NAME"),
            mapping("Properties/@Value", "PSX_ADMINLOOKUP.LOOKUPVALUE")));
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(ins);
    updater.setAllowUpdate(upd);
    updater.setAllowDelete(del);
    stages.setUpdater(updater);

    res.setStages(stages);
    return res;
  }

  private static PipelineResourceIr joinResource(
      String name, List<BackendTableRefIr> tables, List<BackendJoinIr> joins) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(name);
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setTables(tables);
    tank.setJoins(joins);
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(mapping("Col/@A", "A.ACOL"), mapping("Col/@B", "B.BCOL")));
    stages.setMapper(mapper);

    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);

    res.setStages(stages);
    return res;
  }

  private static BackendTableRefIr table(String tableName, String alias) {
    BackendTableRefIr t = new BackendTableRefIr();
    t.setTable(tableName);
    t.setAlias(alias);
    return t;
  }

  /**
   * Join edge with left column {@code <leftAlias>COL} and right column {@code <rightAlias>COL}.
   */
  private static BackendJoinIr join(String joinType, String leftAlias, String rightAlias) {
    BackendJoinIr j = new BackendJoinIr();
    j.setJoinType(joinType);
    j.setLeft(leftAlias + "." + leftAlias + "COL");
    j.setRight(rightAlias + "." + rightAlias + "COL");
    return j;
  }

  private static MappingEntryIr mapping(String docField, String backend) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(docField);
    m.setBackend(backend);
    m.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return m;
  }

  private interface ThrowingCall {
    void run() throws Exception;
  }

  private static void assertThrowsMessage(String expectedFragment, ThrowingCall call) {
    PSPipelineIrException ex = assertThrows(PSPipelineIrException.class, call::run);
    assertTrue(
        ex.getMessage() != null && ex.getMessage().contains(expectedFragment),
        "expected message containing <" + expectedFragment + "> but was <" + ex.getMessage() + ">");
  }
}
