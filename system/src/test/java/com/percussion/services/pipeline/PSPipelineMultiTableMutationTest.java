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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.sql.PSJdbcPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * H2-backed tests for TXN-02 multi-table SQL mutations and atomic transactional fan-out: ordered
 * per-table plans, table-qualified updater keys, reverse-order DELETE, and {@code
 * transactionMode=all} rollback across tables.
 */
@DisplayName("Pipeline runtime multi-table mutations (TXN-02)")
class PSPipelineMultiTableMutationTest {

  @TempDir Path tempDir;

  private String jdbcUrl;
  private IPSPipelineIrService irService;
  private PSJdbcPipelineSqlAdapter sqlAdapter;

  @BeforeEach
  void setUp() throws Exception {
    jdbcUrl = "jdbc:h2:mem:pipeline_mt_" + System.nanoTime() + ";DB_CLOSE_DELAY=-1";
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      st.execute(
          "CREATE TABLE \"MT_PARENT\" ("
              // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
              // backslash chars here are Java string escapes quoting SQL identifiers, not a path join.
              + "\"P_ID\" INT PRIMARY KEY, \"P_NAME\" VARCHAR(64), \"P_NOTE\" VARCHAR(64))");
      st.execute(
          "CREATE TABLE \"MT_CHILD\" ("
              // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
              // backslash chars here are Java string escapes quoting SQL identifiers, not a path join.
              + "\"C_ID\" INT PRIMARY KEY, \"C_PID\" INT, \"C_NAME\" VARCHAR(64),"
              + " \"C_CODE\" VARCHAR(16) UNIQUE)");
      st.execute(
          "INSERT INTO \"MT_PARENT\" (\"P_ID\", \"P_NAME\", \"P_NOTE\") VALUES "
              + "(1, 'parent-one', 'n1'), (2, 'parent-two', 'n2')");
      st.execute(
          "INSERT INTO \"MT_CHILD\" (\"C_ID\", \"C_PID\", \"C_NAME\", \"C_CODE\") VALUES "
              + "(10, 1, 'child-ten', 'A'), (20, 2, 'child-twenty', 'B')");
    }
    irService = new PSPipelineIrService(tempDir);
    sqlAdapter =
        new PSJdbcPipelineSqlAdapter(
            () -> {
              try {
                return DriverManager.getConnection(jdbcUrl);
              } catch (java.sql.SQLException e) {
                throw new IllegalStateException("H2 connection failed", e);
              }
            });
  }

  @AfterEach
  void tearDown() throws Exception {
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      st.execute("SHUTDOWN");
    } catch (Exception ignored) {
      // mem DB may already be gone
    }
  }

  @Test
  @DisplayName("planner: multi-table INSERT fans out in join order")
  void planInserts_multiTableFansOutInJoinOrder() throws Exception {
    PipelineResourceIr res =
        multiTableResource("mtIns", true, false, false, "all", List.of());

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 3);
    row.put("P_NAME", "parent-three");
    row.put("P_NOTE", "n3");
    row.put("C_ID", 30);
    row.put("C_PID", 3);
    row.put("C_NAME", "child-thirty");
    row.put("C_CODE", "C");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans = PSPipelineSqlPlanner.planInserts(res, req);
    assertEquals(2, plans.size());
    assertTrue(plans.get(0).getSql().startsWith("INSERT INTO \"MT_PARENT\""), plans.get(0).getSql());
    assertFalse(
        plans.get(0).getSql().contains("\"C_ID\""),
        "child columns belong to child plan: " + plans.get(0).getSql());
    assertTrue(plans.get(1).getSql().startsWith("INSERT INTO \"MT_CHILD\""), plans.get(1).getSql());
    assertTrue(plans.get(1).getSql().contains("\"C_PID\""), plans.get(1).getSql());
  }

  @Test
  @DisplayName("planner: multi-table UPDATE per-table keys, DELETE reverse join order")
  void planUpdatesAndDeletes_multiTableOrderedPlans() throws Exception {
    PipelineResourceIr res =
        multiTableResource(
            "mtUpd", false, true, true, "all", List.of("P.P_ID", "C.C_ID"));

    Map<String, Object> updateRow = new LinkedHashMap<>();
    updateRow.put("P_ID", 1);
    updateRow.put("P_NAME", "renamed");
    updateRow.put("C_ID", 10);
    updateRow.put("C_NAME", "child-renamed");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updReq.setRows(List.of(updateRow));

    List<PSPipelineSqlPlan> updatePlans = PSPipelineSqlPlanner.planUpdates(res, updReq);
    assertEquals(2, updatePlans.size());
    assertEquals(
        "UPDATE \"MT_PARENT\" SET \"P_NAME\" = ? WHERE \"P_ID\" = ?",
        updatePlans.get(0).getSql());
    assertEquals(List.of("renamed", 1), updatePlans.get(0).getParameters());
    assertEquals(
        "UPDATE \"MT_CHILD\" SET \"C_NAME\" = ? WHERE \"C_ID\" = ?",
        updatePlans.get(1).getSql());
    assertEquals(List.of("child-renamed", 10), updatePlans.get(1).getParameters());

    Map<String, Object> deleteRow = new LinkedHashMap<>();
    deleteRow.put("P_ID", 1);
    deleteRow.put("C_ID", 10);
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setRows(List.of(deleteRow));

    List<PSPipelineSqlPlan> deletePlans = PSPipelineSqlPlanner.planDeletes(res, delReq);
    assertEquals(2, deletePlans.size());
    assertTrue(
        deletePlans.get(0).getSql().startsWith("DELETE FROM \"MT_CHILD\""),
        "DELETE must run children before parents: " + deletePlans.get(0).getSql());
    assertTrue(
        deletePlans.get(1).getSql().startsWith("DELETE FROM \"MT_PARENT\""),
        "DELETE must run parents last: " + deletePlans.get(1).getSql());
    assertEquals(List.of(10), deletePlans.get(0).getParameters());
    assertEquals(List.of(1), deletePlans.get(1).getParameters());
  }

  @Test
  @DisplayName(
      "planner: row key wins over differing shared qualified param (alias and physical forms)")
  void planMutations_rowKeyWinsOverSharedQualifiedParam() throws Exception {
    // Alias-qualified keys (P.P_ID) with bare row keys: a shared param under the qualified
    // ref must not override the row's own key value (pre-PR row-over-shared precedence).
    PipelineResourceIr res =
        multiTableResource(
            "mtRowWins", false, true, true, "all", List.of("P.P_ID", "C.C_ID"));
    Map<String, Object> updateRow = new LinkedHashMap<>();
    updateRow.put("P_ID", 1);
    updateRow.put("P_NAME", "renamed");
    updateRow.put("C_ID", 10);
    updateRow.put("C_NAME", "child-renamed");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updReq.setParams(new LinkedHashMap<>(Map.of("P.P_ID", 2, "C.C_ID", 20)));
    updReq.setRows(List.of(updateRow));

    List<PSPipelineSqlPlan> updatePlans = PSPipelineSqlPlanner.planUpdates(res, updReq);
    assertEquals(2, updatePlans.size());
    assertEquals(List.of("renamed", 1), updatePlans.get(0).getParameters());
    assertEquals(List.of("child-renamed", 10), updatePlans.get(1).getParameters());

    // Physical-table-qualified keys (MT_PARENT.P_ID) with alias-form row keys: the row's
    // P.P_ID / C.C_ID values win over shared params under the physical qualified refs.
    PipelineResourceIr physRes =
        multiTableResource(
            "mtPhysRowWins",
            false,
            false,
            true,
            "all",
            List.of("MT_PARENT.P_ID", "MT_CHILD.C_ID"));
    Map<String, Object> deleteRow = new LinkedHashMap<>();
    deleteRow.put("P.P_ID", 1);
    deleteRow.put("C.C_ID", 10);
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setParams(
        new LinkedHashMap<>(Map.of("MT_PARENT.P_ID", 2, "MT_CHILD.C_ID", 20)));
    delReq.setRows(List.of(deleteRow));

    List<PSPipelineSqlPlan> deletePlans = PSPipelineSqlPlanner.planDeletes(physRes, delReq);
    assertEquals(2, deletePlans.size());
    assertTrue(
        deletePlans.get(0).getSql().startsWith("DELETE FROM \"MT_CHILD\""),
        deletePlans.get(0).getSql());
    assertEquals(List.of(10), deletePlans.get(0).getParameters());
    assertEquals(List.of(1), deletePlans.get(1).getParameters());

    // Shared fallback preserved: a row carrying no key values still resolves its WHERE
    // binds from the shared qualified params.
    Map<String, Object> noKeyRow = new LinkedHashMap<>();
    noKeyRow.put("P_NAME", "renamed-shared");
    noKeyRow.put("C_NAME", "child-renamed-shared");
    PipelineExecuteRequest sharedReq = new PipelineExecuteRequest();
    sharedReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    sharedReq.setParams(new LinkedHashMap<>(Map.of("P.P_ID", 2, "C.C_ID", 20)));
    sharedReq.setRows(List.of(noKeyRow));

    List<PSPipelineSqlPlan> sharedPlans = PSPipelineSqlPlanner.planUpdates(res, sharedReq);
    assertEquals(2, sharedPlans.size());
    assertEquals(List.of("renamed-shared", 2), sharedPlans.get(0).getParameters());
    assertEquals(List.of("child-renamed-shared", 20), sharedPlans.get(1).getParameters());
  }

  @Test
  @DisplayName(
      "planner: physical-table keys resolve shared params supplied under table aliases (#8500)")
  void planMutations_physicalKeysResolveAliasSharedParams() throws Exception {
    // Keys declared by physical table name (MT_PARENT.P_ID / MT_CHILD.C_ID) with values supplied
    // in shared params under the table-alias forms (P.P_ID / C.C_ID): the alias.column lookup
    // parity must resolve both WHERE binds instead of failing closed as missing keys.
    PipelineResourceIr physRes =
        multiTableResource(
            "mtPhysAliasShared",
            false,
            true,
            true,
            "all",
            List.of("MT_PARENT.P_ID", "MT_CHILD.C_ID"));

    Map<String, Object> deleteRow = new LinkedHashMap<>();
    deleteRow.put("P.P_NAME", "gone-parent");
    deleteRow.put("C.C_NAME", "gone-child");
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setParams(new LinkedHashMap<>(Map.of("P.P_ID", 2, "C.C_ID", 20)));
    delReq.setRows(List.of(deleteRow));

    List<PSPipelineSqlPlan> deletePlans = PSPipelineSqlPlanner.planDeletes(physRes, delReq);
    assertEquals(2, deletePlans.size());
    assertTrue(
        deletePlans.get(0).getSql().startsWith("DELETE FROM \"MT_CHILD\""),
        deletePlans.get(0).getSql());
    assertEquals(List.of(20), deletePlans.get(0).getParameters());
    assertEquals(List.of(2), deletePlans.get(1).getParameters());

    Map<String, Object> updateRow = new LinkedHashMap<>();
    updateRow.put("P_NAME", "renamed-alias-shared");
    updateRow.put("C_NAME", "child-alias-shared");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updReq.setParams(new LinkedHashMap<>(Map.of("P.P_ID", 3, "C.C_ID", 30)));
    updReq.setRows(List.of(updateRow));

    List<PSPipelineSqlPlan> updatePlans = PSPipelineSqlPlanner.planUpdates(physRes, updReq);
    assertEquals(2, updatePlans.size());
    assertEquals(List.of("renamed-alias-shared", 3), updatePlans.get(0).getParameters());
    assertEquals(List.of("child-alias-shared", 30), updatePlans.get(1).getParameters());

    // Present-null alias shared params count as present (presence twin parity): the WHERE binds
    // null instead of failing closed as a missing key.
    Map<String, Object> nullSharedParams = new LinkedHashMap<>();
    nullSharedParams.put("P.P_ID", null);
    nullSharedParams.put("C.C_ID", null);
    PipelineExecuteRequest nullReq = new PipelineExecuteRequest();
    nullReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    nullReq.setParams(nullSharedParams);
    nullReq.setRows(List.of(deleteRow));

    List<PSPipelineSqlPlan> nullPlans = PSPipelineSqlPlanner.planDeletes(physRes, nullReq);
    assertEquals(2, nullPlans.size());
    assertEquals(1, nullPlans.get(0).getParameters().size());
    assertEquals(null, nullPlans.get(0).getParameters().get(0));
    assertEquals(1, nullPlans.get(1).getParameters().size());
    assertEquals(null, nullPlans.get(1).getParameters().get(0));
  }

  @Test
  @DisplayName("planner: multi-table UPDATE rejects bare and missing per-table keys")
  void planUpdates_multiTableKeyValidationFailsClosed() {
    PipelineResourceIr bareKeyRes =
        multiTableResource("mtBare", false, true, false, "all", List.of("P_ID"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 1);
    row.put("P_NAME", "renamed");
    row.put("C_ID", 10);
    row.put("C_NAME", "child-renamed");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setRows(List.of(row));

    PSPipelineIrException bare =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planUpdates(bareKeyRes, req));
    assertTrue(
        bare.getMessage().contains("table-qualified"),
        () -> "bare multi-table key must fail closed: " + bare.getMessage());

    PipelineResourceIr missingTableKeyRes =
        multiTableResource("mtMissing", false, true, false, "all", List.of("P.P_ID"));
    PSPipelineIrException missing =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planUpdates(missingTableKeyRes, req));
    assertTrue(
        missing.getMessage().contains("MT_CHILD"),
        () -> "missing table key must fail closed: " + missing.getMessage());
  }

  @Test
  @DisplayName("planner: multi-table mutation rejects isolated table not covered by join graph")
  void planInserts_multiTableDisconnectedTableRejected() {
    PipelineResourceIr res =
        multiTableResource("mtDisc", true, false, false, "all", List.of());
    BackendTableRefIr isolated = new BackendTableRefIr();
    isolated.setTable("MT_ISOLATED");
    isolated.setAlias("Z");
    List<BackendTableRefIr> tables =
        new ArrayList<>(res.getStages().getBackendTank().getTables());
    tables.add(isolated);
    res.getStages().getBackendTank().setTables(tables);
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 3);
    row.put("P_NAME", "parent-three");
    row.put("C_ID", 30);
    row.put("C_PID", 3);
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> PSPipelineSqlPlanner.planInserts(res, req));
    assertTrue(
        ex.getMessage().contains("Join graph does not include all backend tables"),
        () -> "isolated table must fail closed: " + ex.getMessage());
  }

  @Test
  @DisplayName("planner: shared column names resolve alias.column row keys for INSERT/UPDATE/DELETE")
  void planMutations_sharedColumnNamesUseQualifiedRowKeys() throws Exception {
    PipelineResourceIr res =
        sharedColumnResource("shMut", true, true, true, List.of("P.ID", "C.ID"));

    Map<String, Object> insertRow = new LinkedHashMap<>();
    insertRow.put("P.ID", 1);
    insertRow.put("P.NAME", "parent-one");
    insertRow.put("C.PID", 1);
    insertRow.put("C.ID", 10);
    insertRow.put("C.NAME", "child-ten");
    PipelineExecuteRequest insReq = new PipelineExecuteRequest();
    insReq.setOperation(PipelineExecuteRequest.OP_INSERT);
    insReq.setRows(List.of(insertRow));
    List<PSPipelineSqlPlan> insPlans = PSPipelineSqlPlanner.planInserts(res, insReq);
    assertEquals(2, insPlans.size());
    assertEquals(
        "INSERT INTO \"SH_PARENT\" (\"ID\", \"NAME\") VALUES (?, ?)",
        insPlans.get(0).getSql());
    assertEquals(List.of(1, "parent-one"), insPlans.get(0).getParameters());
    assertEquals(
        "INSERT INTO \"SH_CHILD\" (\"PID\", \"ID\", \"NAME\") VALUES (?, ?, ?)",
        insPlans.get(1).getSql());
    assertEquals(List.of(1, 10, "child-ten"), insPlans.get(1).getParameters());

    Map<String, Object> updateRow = new LinkedHashMap<>();
    updateRow.put("P.ID", 1);
    updateRow.put("P.NAME", "parent-updated");
    updateRow.put("C.ID", 10);
    updateRow.put("C.NAME", "child-updated");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updReq.setRows(List.of(updateRow));
    List<PSPipelineSqlPlan> updPlans = PSPipelineSqlPlanner.planUpdates(res, updReq);
    assertEquals(2, updPlans.size());
    assertEquals(
        "UPDATE \"SH_PARENT\" SET \"NAME\" = ? WHERE \"ID\" = ?", updPlans.get(0).getSql());
    assertEquals(List.of("parent-updated", 1), updPlans.get(0).getParameters());
    assertEquals(
        "UPDATE \"SH_CHILD\" SET \"NAME\" = ? WHERE \"ID\" = ?", updPlans.get(1).getSql());
    assertEquals(List.of("child-updated", 10), updPlans.get(1).getParameters());

    Map<String, Object> deleteRow = new LinkedHashMap<>();
    deleteRow.put("P.ID", 1);
    deleteRow.put("C.ID", 10);
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setRows(List.of(deleteRow));
    List<PSPipelineSqlPlan> delPlans = PSPipelineSqlPlanner.planDeletes(res, delReq);
    assertEquals(2, delPlans.size());
    assertTrue(delPlans.get(0).getSql().startsWith("DELETE FROM \"SH_CHILD\""), delPlans.get(0).getSql());
    assertTrue(delPlans.get(1).getSql().startsWith("DELETE FROM \"SH_PARENT\""), delPlans.get(1).getSql());
    assertEquals(List.of(10), delPlans.get(0).getParameters());
    assertEquals(List.of(1), delPlans.get(1).getParameters());
  }

  @Test
  @DisplayName("planner: no-key DELETE uses alias.column row values and partial keys fail closed")
  void planDeletes_sharedColumnsRowPresentAndPartialKeyFailsClosed() throws Exception {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P.ID", 1);
    row.put("P.NAME", "parent");
    row.put("C.ID", 10);
    row.put("C.NAME", "child");
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setRows(List.of(row));

    PipelineResourceIr noKeys = sharedColumnResource("shNoKeys", true, true, true, List.of());
    List<PSPipelineSqlPlan> plans = PSPipelineSqlPlanner.planDeletes(noKeys, delReq);
    assertEquals(2, plans.size());
    assertEquals(
        "DELETE FROM \"SH_CHILD\" WHERE \"ID\" = ? AND \"NAME\" = ?",
        plans.get(0).getSql());
    assertEquals(List.of(10, "child"), plans.get(0).getParameters());
    assertEquals(
        "DELETE FROM \"SH_PARENT\" WHERE \"ID\" = ? AND \"NAME\" = ?",
        plans.get(1).getSql());
    assertEquals(List.of(1, "parent"), plans.get(1).getParameters());

    PipelineResourceIr partialKeys =
        sharedColumnResource("shPartial", true, true, true, List.of("P.ID"));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planDeletes(partialKeys, delReq));
    assertTrue(
        ex.getMessage().contains("SH_CHILD"),
        () -> "partial key must fail closed naming child table: " + ex.getMessage());
  }

  @Test
  @DisplayName("planner: bare shared param key is ambiguous across multi-table mappings")
  void planUpdates_sharedParamKeyAmbiguousFailsClosed() {
    PipelineResourceIr res = sharedColumnResource("shParam", true, true, true, List.of());
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P.ID", 1);
    row.put("P.NAME", "parent");
    row.put("C.ID", 10);
    row.put("C.NAME", "child");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setParams(new LinkedHashMap<>(Map.of("NAME", "shared")));
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> PSPipelineSqlPlanner.planUpdates(res, req));
    assertTrue(
        ex.getMessage().contains("ambiguous"),
        () -> "bare shared param key must fail closed: " + ex.getMessage());
  }

  @Test
  @DisplayName("multi-table INSERT/UPDATE/DELETE commit on success under transactionMode=all")
  void multiTableMutations_commitOnSuccess() throws Exception {
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    // INSERT both tables.
    PipelineResourceIr insRes =
        multiTableResource("mtIns", true, true, true, "all", List.of("P.P_ID", "C.C_ID"));
    Map<String, Object> insertRow = new LinkedHashMap<>();
    insertRow.put("P_ID", 3);
    insertRow.put("P_NAME", "parent-three");
    insertRow.put("P_NOTE", "n3");
    insertRow.put("C_ID", 30);
    insertRow.put("C_PID", 3);
    insertRow.put("C_NAME", "child-thirty");
    insertRow.put("C_CODE", "C");
    PipelineExecuteRequest insReq = new PipelineExecuteRequest();
    insReq.setOperation(PipelineExecuteRequest.OP_INSERT);
    insReq.setRows(List.of(insertRow));
    PipelineExecuteResult insResult = runtime.execute(insDoc("appIns", insRes), insRes, insReq);
    assertEquals("insert", insResult.getOperation());
    assertEquals(2, insResult.getAffectedRows());
    assertEquals(2, insResult.getMeta().get("planCount"));
    assertEquals(1, count("MT_PARENT", "P_ID = 3"));
    assertEquals(1, count("MT_CHILD", "C_ID = 30"));

    // UPDATE both tables.
    PipelineResourceIr updRes =
        multiTableResource("mtUpd", true, true, true, "all", List.of("P.P_ID", "C.C_ID"));
    Map<String, Object> updateRow = new LinkedHashMap<>();
    updateRow.put("P_ID", 1);
    updateRow.put("P_NAME", "parent-one-updated");
    updateRow.put("C_ID", 10);
    updateRow.put("C_NAME", "child-ten-updated");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updReq.setRows(List.of(updateRow));
    PipelineExecuteResult updResult = runtime.execute(updDoc("appUpd", updRes), updRes, updReq);
    assertEquals("update", updResult.getOperation());
    assertEquals(2, updResult.getAffectedRows());
    assertEquals("parent-one-updated", single("MT_PARENT", "P_NAME", "P_ID = 1"));
    assertEquals("child-ten-updated", single("MT_CHILD", "C_NAME", "C_ID = 10"));

    // DELETE both tables (reverse order plans, both rows removed).
    Map<String, Object> deleteRow = new LinkedHashMap<>();
    deleteRow.put("P_ID", 1);
    deleteRow.put("C_ID", 10);
    PipelineExecuteRequest delReq = new PipelineExecuteRequest();
    delReq.setOperation(PipelineExecuteRequest.OP_DELETE);
    delReq.setRows(List.of(deleteRow));
    PipelineExecuteResult delResult = runtime.execute(updDoc("appUpd", updRes), updRes, delReq);
    assertEquals("delete", delResult.getOperation());
    assertEquals(2, delResult.getAffectedRows());
    assertEquals(0, count("MT_PARENT", "P_ID = 1"));
    assertEquals(0, count("MT_CHILD", "C_ID = 10"));
  }

  @Test
  @DisplayName("transactionMode=all rolls back first table write when second table fails")
  void multiTableUpdate_transactionAll_rollsBackFirstTable() throws Exception {
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res =
        multiTableResource("mtAll", false, true, false, "all", List.of("P.P_ID", "C.C_ID"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 1);
    row.put("P_NAME", "must-roll-back");
    row.put("C_ID", 10);
    row.put("C_CODE", "B"); // duplicate of child 20 -> second-table unique violation
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setRows(List.of(row));

    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute(updDoc("appAll", res), res, req));

    assertEquals("parent-one", single("MT_PARENT", "P_NAME", "P_ID = 1"));
  }

  @Test
  @DisplayName("transactionMode=row commits first table before second table failure (TXN-01)")
  void multiTableUpdate_transactionRow_keepsFirstTableCommit() throws Exception {
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res =
        multiTableResource("mtRow", false, true, false, "row", List.of("P.P_ID", "C.C_ID"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 1);
    row.put("P_NAME", "row-mode-committed");
    row.put("C_ID", 10);
    row.put("C_CODE", "B"); // duplicate of child 20 -> second plan fails
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setRows(List.of(row));

    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute(updDoc("appRow", res), res, req));

    assertEquals("row-mode-committed", single("MT_PARENT", "P_NAME", "P_ID = 1"));
  }

  @Test
  @DisplayName("transactionMode=all rolls back parent INSERT when child INSERT fails")
  void multiTableInsert_transactionAll_rollsBackParent() throws Exception {
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res =
        multiTableResource("mtInsAll", true, false, false, "all", List.of());
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("P_ID", 3);
    row.put("P_NAME", "parent-three");
    row.put("C_ID", 30);
    row.put("C_PID", 3);
    row.put("C_CODE", "A"); // duplicate child code -> child INSERT fails
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_INSERT);
    req.setRows(List.of(row));

    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute(insDoc("appInsAll", res), res, req));

    assertEquals(0, count("MT_PARENT", "P_ID = 3"));
  }

  private PipelineIrDocument insDoc(String app, PipelineResourceIr res) {
    return docWith(app, res);
  }

  private PipelineIrDocument updDoc(String app, PipelineResourceIr res) {
    return docWith(app, res);
  }

  private static PipelineIrDocument docWith(String app, PipelineResourceIr res) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    doc.getResources().add(res);
    return doc;
  }

  private int count(String table, String where) throws Exception {
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement();
        // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
        // escaped double quotes are SQL identifier quoting, not an OS path join.
        ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM \"" + table + "\" WHERE " + where)) {
      assertTrue(rs.next());
      return rs.getInt(1);
    }
  }

  private String single(String table, String column, String where) throws Exception {
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement();
        ResultSet rs =
            st.executeQuery(
                // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
                // escaped double quotes are SQL identifier quoting, not an OS path join.
                "SELECT \"" + column + "\" FROM \"" + table + "\" WHERE " + where)) {
      assertTrue(rs.next());
      return rs.getString(1);
    }
  }

  /** Two-table UPDATE IR: P = MT_PARENT, C = MT_CHILD, join P.P_ID = C.C_PID. */
  private static PipelineResourceIr multiTableResource(
      String name,
      boolean allowInsert,
      boolean allowUpdate,
      boolean allowDelete,
      String transactionMode,
      List<String> keyColumns) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(name);
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    res.setTransactionMode(transactionMode);
    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr parent = new BackendTableRefIr();
    parent.setTable("MT_PARENT");
    parent.setAlias("P");
    BackendTableRefIr child = new BackendTableRefIr();
    child.setTable("MT_CHILD");
    child.setAlias("C");
    tank.setTables(List.of(parent, child));
    BackendJoinIr join = new BackendJoinIr();
    join.setJoinType(BackendJoinIr.TYPE_INNER);
    join.setLeft("P.P_ID");
    join.setRight("C.C_PID");
    tank.setJoins(List.of(join));
    tank.setJoinCount(1);
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@PId", "P.P_ID"),
            mapping("Properties/@PName", "P.P_NAME"),
            mapping("Properties/@PNote", "P.P_NOTE"),
            mapping("Properties/@CId", "C.C_ID"),
            mapping("Properties/@CPid", "C.C_PID"),
            mapping("Properties/@CName", "C.C_NAME"),
            mapping("Properties/@CCode", "C.C_CODE")));
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(allowInsert);
    updater.setAllowUpdate(allowUpdate);
    updater.setAllowDelete(allowDelete);
    updater.setKeyColumns(new ArrayList<>(keyColumns));
    stages.setUpdater(updater);

    res.setStages(stages);
    return res;
  }

  private static MappingEntryIr mapping(String docField, String backend) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(docField);
    m.setBackend(backend);
    m.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return m;
  }

  /**
   * Two-table UPDATE IR with shared column names: P = SH_PARENT (ID, NAME), C = SH_CHILD (ID,
   * PID, NAME), join P.ID = C.PID. Used to prove alias.column row-key resolution disambiguates
   * same-named columns across tables.
   */
  private static PipelineResourceIr sharedColumnResource(
      String name,
      boolean allowInsert,
      boolean allowUpdate,
      boolean allowDelete,
      List<String> keyColumns) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(name);
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr parent = new BackendTableRefIr();
    parent.setTable("SH_PARENT");
    parent.setAlias("P");
    BackendTableRefIr child = new BackendTableRefIr();
    child.setTable("SH_CHILD");
    child.setAlias("C");
    tank.setTables(List.of(parent, child));
    BackendJoinIr join = new BackendJoinIr();
    join.setJoinType(BackendJoinIr.TYPE_INNER);
    join.setLeft("P.ID");
    join.setRight("C.PID");
    tank.setJoins(List.of(join));
    tank.setJoinCount(1);
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@PId", "P.ID"),
            mapping("Properties/@PName", "P.NAME"),
            mapping("Properties/@CPid", "C.PID"),
            mapping("Properties/@CId", "C.ID"),
            mapping("Properties/@CName", "C.NAME")));
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(allowInsert);
    updater.setAllowUpdate(allowUpdate);
    updater.setAllowDelete(allowDelete);
    updater.setKeyColumns(new ArrayList<>(keyColumns));
    stages.setUpdater(updater);

    res.setStages(stages);
    return res;
  }
}
