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
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Allow-listed SQL function selector predicates (SEL-07, FN-01; parent #1690): the planner emits
 * canonical allow-listed SQL over a quoted column and keeps right operands as JDBC binds.
 */
@DisplayName("Pipeline SQL planner SQL function left operands (#8551)")
class PSPipelineSqlPlannerFunctionLeftTest {

  @Test
  @DisplayName("filter-group predicate leftKind=FUNCTION compiles to allow-listed SQL")
  void filterGroup_functionLeftCompilesCanonicalSql() throws Exception {
    PipelineResourceIr res = queryResource();
    FilterGroupIr pred = functionPredicate("LOWER(NAME)", "=", "loopback widget");
    res.getStages().getSelector().setFilterGroup(group(FilterGroupIr.OP_AND, pred));

    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());

    assertTrue(plan.getSql().contains("LOWER(\"NAME\") = ?"), plan.getSql());
    assertEquals(List.of("loopback widget"), plan.getParameters());
    assertFalse(
        plan.getSql().contains("loopback widget"),
        "right operand must stay a JDBC bind: " + plan.getSql());
  }

  @Test
  @DisplayName("literal function arguments render canonically and never concatenate request data")
  void functionLiteralArgsRenderCanonically() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause =
        functionClause("COALESCE(TYPE, 'o''brien')", "=", WhereClauseIr.KIND_PARAM, "type");
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PipelineExecuteRequest req = PipelineExecuteRequest.ofParams(java.util.Map.of("type", "x"));
    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, req);

    assertTrue(plan.getSql().contains("COALESCE(\"TYPE\", ?) = ?"), plan.getSql());
    assertEquals(List.of("o'brien", "x"), plan.getParameters());
  }

  @Test
  @DisplayName("injection and non-allow-listed expressions fail closed at plan time")
  void functionLeftInjectionFailsClosed() {
    for (String bad :
        List.of(
            "LOWER(NAME) OR 1=1",
            "LOWER(NAME); DROP TABLE X",
            "SLEEP(5)",
            "LOWER((SELECT NAME FROM X))",
            "LOWER(1+1)")) {
      PipelineResourceIr res = queryResource();
      WhereClauseIr clause = functionClause(bad, "=", WhereClauseIr.KIND_LITERAL, "x");
      res.getStages().getSelector().setWhereClauses(List.of(clause));
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class,
              () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()),
              bad);
      assertTrue(ex.getMessage().toLowerCase().contains("sql function"), ex.getMessage());
    }
  }

  @Test
  @DisplayName("leftKind other than COLUMN or FUNCTION is still rejected")
  void unknownLeftKindFailsClosed() {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = functionClause("NAME", "=", WhereClauseIr.KIND_LITERAL, "x");
    clause.setLeftKind("PARAM");
    res.getStages().getSelector().setWhereClauses(List.of(clause));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("COLUMN or FUNCTION"), ex.getMessage());
  }

  @Test
  @DisplayName("transform field: dependencies are projected hidden and stripped from documents (#8551)")
  void transformFieldDependencyProjectedHiddenAndStripped() throws Exception {
    PipelineResourceIr res = queryResource();
    MappingEntryIr total = new MappingEntryIr();
    total.setDocumentField("total");
    total.setBackend("TYPE");
    total.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    total.setTransform("concat");
    total.setTransformArgs(
        List.of(
            "field:PSX_ADMINLOOKUP.LOOKUPVALUE",
            "literal:-",
            "field:PSX_ADMINLOOKUP.TYPE"));
    List<MappingEntryIr> mappings =
        new java.util.ArrayList<>(res.getStages().getMapper().getMappings());
    mappings.add(total);
    res.getStages().getMapper().setMappings(mappings);

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertTrue(
        plan.getSql().contains("\"LOOKUPVALUE\" AS \"__pf_psx_adminlookup_lookupvalue\""),
        "unmapped field: dependency must be projected hidden: " + plan.getSql());

    java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
    row.put("Type", "wf-type");
    row.put("Name", "n1");
    row.put("total", "wf-type");
    row.put("__pf_psx_adminlookup_lookupvalue", 42);
    List<java.util.Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(res, List.of(row), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("42-wf-type", out.get(0).get("total"));
    assertTrue(
        out.get(0).keySet().stream().noneMatch(k -> k.toLowerCase().startsWith("__pf_")),
        "hidden dependency alias must never leak into the document: " + out.get(0));
  }

  @Test
  @DisplayName("field: operand naming an existing mapping alias adds no hidden projection (#8551)")
  void transformFieldOperandMappedAliasNeedsNoHiddenColumn() throws Exception {
    PipelineResourceIr res = queryResource();
    List<MappingEntryIr> mappings =
        new java.util.ArrayList<>(res.getStages().getMapper().getMappings());
    // Rename a backend column: field:unitPrice / field:NAME must resolve through the mapping.
    MappingEntryIr unitPrice = new MappingEntryIr();
    unitPrice.setDocumentField("unitPrice");
    unitPrice.setBackend("PSX_ADMINLOOKUP.NAME");
    unitPrice.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mappings.add(unitPrice);
    MappingEntryIr total = new MappingEntryIr();
    total.setDocumentField("total");
    total.setBackend("TYPE");
    total.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    total.setTransform("concat");
    total.setTransformArgs(List.of("field:unitPrice", "literal:-", "field:NAME"));
    mappings.add(total);
    res.getStages().getMapper().setMappings(mappings);

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertFalse(
        plan.getSql().contains("__pf_"),
        "mapped aliases must not add hidden projections: " + plan.getSql());

    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res,
            List.of(
                Map.of(
                    "Type", "wf",
                    "Name", "Loopback",
                    "unitPrice", "Loopback",
                    "total", "Loopback")),
            PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("Loopback-Loopback", out.get(0).get("total"));
  }

  @Test
  @DisplayName("post-projection preserves authored fields starting with __pf_ (#8551)")
  void postProjectionPreservesAuthoredPrefixFields() throws Exception {
    PipelineResourceIr res = queryResource();
    List<MappingEntryIr> mappings =
        new java.util.ArrayList<>(res.getStages().getMapper().getMappings());
    MappingEntryIr prefixed = new MappingEntryIr();
    prefixed.setDocumentField("__pf_kept");
    prefixed.setBackend("TYPE");
    prefixed.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mappings.add(prefixed);
    MappingEntryIr total = new MappingEntryIr();
    total.setDocumentField("total");
    total.setBackend("TYPE");
    total.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    total.setTransform("concat");
    total.setTransformArgs(List.of("field:__pf_kept"));
    mappings.add(total);
    res.getStages().getMapper().setMappings(mappings);

    java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
    row.put("Type", "v");
    row.put("__pf_kept", "v");
    row.put("total", "v");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res, List.of(row), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("v", out.get(0).get("__pf_kept"), "authored __pf_ field must survive: " + out.get(0));
    assertEquals("v", out.get(0).get("total"));
  }

  @Test
  @DisplayName("omitWhenNull function predicate with missing param is omitted without NPE (#8551)")
  void functionPredicateOmittedWhenParamMissing() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause =
        functionClause("ROUND(AMOUNT, 2)", ">", WhereClauseIr.KIND_PARAM, "threshold");
    clause.setOmitWhenNull(true);
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertFalse(plan.getSql().contains("WHERE"), plan.getSql());
    assertTrue(plan.getParameters().isEmpty(), plan.getSql());

    PSPipelineSqlPlan bound =
        PSPipelineSqlPlanner.planQuery(
            res, PipelineExecuteRequest.ofParams(Map.of("threshold", "10")));
    assertTrue(bound.getSql().contains("ROUND(\"AMOUNT\", ?) > ?"), bound.getSql());
    assertEquals(2, bound.getParameters().size(), bound.getSql());
    assertEquals(2, bound.getParameters().get(0), "ROUND precision binds as Integer");
    assertEquals("10", bound.getParameters().get(1));
  }

  @Test
  @DisplayName("unique selector with hidden field: dependencies dedupes documents in post-projection (#8551)")
  void uniqueSelectorWithHiddenDependencyDedupesAfterTransform() throws Exception {
    PipelineResourceIr res = queryResource();
    res.getStages().getSelector().setUnique(true);
    res.getStages().getMapper().setMappings(
        new java.util.ArrayList<>(
            List.of(
                mapping("name", "PSX_ADMINLOOKUP.TYPE"))));
    MappingEntryIr defaulted = new MappingEntryIr();
    defaulted.setDocumentField("name");
    defaulted.setBackend("PSX_ADMINLOOKUP.TYPE");
    defaulted.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    defaulted.setTransform("default");
    defaulted.setTransformArgs(List.of("field:LOOKUPVALUE"));
    res.getStages().getMapper().setMappings(new java.util.ArrayList<>(List.of(defaulted)));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertFalse(
        plan.getSql().contains("DISTINCT"),
        "hidden dependency must not drive SQL DISTINCT: " + plan.getSql());
    assertTrue(plan.getSql().contains("__pf_lookupvalue"), plan.getSql());

    java.util.Map<String, Object> first = new java.util.LinkedHashMap<>();
    first.put("name", "wf");
    first.put("__pf_lookupvalue", "a");
    java.util.Map<String, Object> second = new java.util.LinkedHashMap<>();
    second.put("name", "wf");
    second.put("__pf_lookupvalue", "b");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res, List.of(first, second), PipelineExecuteRequest.empty());
    assertEquals(1, out.size(), "identical mapped documents collapse under unique selector");
  }

  @Test
  @DisplayName("nativeStatement results never treat legitimate __pf_ columns as synthetic (#8551)")
  void nativeSelectKeepsPrefixedColumnsAndDoesNotAliasThem() throws Exception {
    PipelineResourceIr res = queryResource();
    res.getStages().getSelector().setMethod(SelectorStageIr.METHOD_NATIVE);
    res.getStages().getSelector().setNativeStatement("SELECT \"__pf_tax\" AS \"__pf_tax\", 1 AS \"x\"");
    MappingEntryIr concat = new MappingEntryIr();
    concat.setDocumentField("total");
    concat.setBackend("TYPE");
    concat.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    concat.setTransform("concat");
    concat.setTransformArgs(List.of("field:tax"));
    res.getStages().getMapper().setMappings(new java.util.ArrayList<>(List.of(concat)));

    java.util.Map<String, Object> row = new java.util.LinkedHashMap<>();
    row.put("__pf_tax", "keep");
    row.put("x", 1);
    row.put("total", "v");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res, List.of(row), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("keep", out.get(0).get("__pf_tax"), "native __pf_ column must survive: " + out.get(0));
    assertEquals("", out.get(0).get("total"), "field:tax must not bind the __pf_tax column");
  }

  private static FilterGroupIr functionPredicate(String left, String operator, String right) {
    FilterGroupIr p = new FilterGroupIr();
    p.setType(FilterGroupIr.TYPE_PREDICATE);
    p.setLeftKind(WhereClauseIr.KIND_FUNCTION);
    p.setLeft(left);
    p.setOperator(operator);
    p.setRightKind(WhereClauseIr.KIND_LITERAL);
    p.setRight(right);
    return p;
  }

  private static FilterGroupIr group(String op, FilterGroupIr... children) {
    FilterGroupIr g = new FilterGroupIr();
    g.setType(FilterGroupIr.TYPE_GROUP);
    g.setOp(op);
    g.setChildren(List.of(children));
    return g;
  }

  private static WhereClauseIr functionClause(
      String left, String operator, String rightKind, String right) {
    WhereClauseIr clause = new WhereClauseIr();
    clause.setLeftKind(WhereClauseIr.KIND_FUNCTION);
    clause.setLeft(left);
    clause.setOperator(operator);
    clause.setRightKind(rightKind);
    clause.setRight(right);
    clause.setBooleanOp(WhereClauseIr.BOOL_AND);
    return clause;
  }

  private static PipelineResourceIr queryResource() {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("DatasetQ");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("PSX_ADMINLOOKUP");
    table.setAlias("PSX_ADMINLOOKUP");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@Type", "PSX_ADMINLOOKUP.TYPE"),
            mapping("Properties/@Name", "PSX_ADMINLOOKUP.NAME")));
    stages.setMapper(mapper);

    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);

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
}
