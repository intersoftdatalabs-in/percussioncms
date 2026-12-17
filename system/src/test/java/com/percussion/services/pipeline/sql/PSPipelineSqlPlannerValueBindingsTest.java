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
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Expanded value bindings (#8351, VAL-01..VAL-08): COLLECTION IN/NOT IN expansion, trusted
 * USER_CONTEXT/HEADER/CMS_ITEM_STATUS binds, and typed-literal coercion — always as JDBC
 * parameters, never concatenated into SQL.
 */
@DisplayName("Pipeline SQL planner expanded value bindings (#8351)")
class PSPipelineSqlPlannerValueBindingsTest {

  @Test
  void planQuery_collectionInExpandsOneBindPerElement() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = collectionClause("NAME", "IN", List.of("wf1", "wf2"));
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());

    assertTrue(plan.getSql().contains("\"NAME\" IN (?, ?)"), plan.getSql());
    assertEquals(List.of("wf1", "wf2"), plan.getParameters());
    assertFalse(plan.getSql().contains("wf1"), "values must never be concatenated: " + plan.getSql());
  }

  @Test
  void planQuery_collectionNotInAndTypedNumberElements() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = collectionClause("LOOKUPVALUE", "NOT IN", List.of("99", "100"));
    clause.setValueType(WhereClauseIr.TYPE_NUMBER);
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());

    assertTrue(plan.getSql().contains("\"LOOKUPVALUE\" NOT IN (?, ?)"), plan.getSql());
    assertEquals(
        List.of(new BigDecimal("99"), new BigDecimal("100")), plan.getParameters());
  }

  @Test
  void planQuery_userContextAndHeaderBindFromTrustedMaps() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr userClause = valueClause("NAME", "=", WhereClauseIr.KIND_USER_CONTEXT, "name");
    WhereClauseIr headerClause =
        valueClause("TYPE", "=", WhereClauseIr.KIND_HEADER, "x-qa-type");
    res.getStages().getSelector().setWhereClauses(List.of(userClause, headerClause));

    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setUserContext(Map.of("name", "nate"));
    req.setHeaders(Map.of("X-QA-Type", "workflow"));

    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, req);

    assertTrue(plan.getSql().contains("\"NAME\" = ?"), plan.getSql());
    assertTrue(plan.getSql().contains("\"TYPE\" = ?"), plan.getSql());
    assertEquals(List.of("nate", "workflow"), plan.getParameters());
  }

  @Test
  void planQuery_cmsItemStatusBindsAndMissingContextFailsClosed() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause =
        valueClause("NAME", "=", WhereClauseIr.KIND_CMS_ITEM_STATUS, "CONTENTSTATUS.STATEID");
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setCmsItemStatus(Map.of("CONTENTSTATUS.STATEID", "3"));
    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, req);
    assertEquals(List.of("3"), plan.getParameters());

    PSPipelineIrException missing =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(missing.getMessage().contains("CMS_ITEM_STATUS"), missing.getMessage());
  }

  @Test
  void planQuery_typedNumberLiteralCoercesAndInvalidFailsClosed() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = valueClause("LOOKUPVALUE", "=", WhereClauseIr.KIND_LITERAL, "99");
    clause.setValueType(WhereClauseIr.TYPE_NUMBER);
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertEquals(List.of(new BigDecimal("99")), plan.getParameters());

    clause.setRight("not-a-number");
    PSPipelineIrException bad =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(bad.getMessage().contains("NUMBER"), bad.getMessage());
  }

  @Test
  void planQuery_collectionRequiresInOperator() {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = collectionClause("NAME", "=", List.of("wf1"));
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("COLLECTION"), ex.getMessage());
  }

  @Test
  void planQuery_paramCollectionSourceFlattensCommaStringForIn() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = valueClause("NAME", "IN", WhereClauseIr.KIND_PARAM, "names");
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(
            res, PipelineExecuteRequest.ofParams(Map.of("names", "wf1,wf2")));

    assertTrue(plan.getSql().contains("\"NAME\" IN (?, ?)"), plan.getSql());
    assertEquals(List.of("wf1", "wf2"), plan.getParameters());
  }

  @Test
  void planQuery_booleanAndDateTypedLiteralsBindCoerced() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr boolClause =
        valueClause("TYPE", "=", WhereClauseIr.KIND_LITERAL, "true");
    boolClause.setValueType(WhereClauseIr.TYPE_BOOLEAN);
    WhereClauseIr dateClause =
        valueClause("NAME", "=", WhereClauseIr.KIND_LITERAL, "2026-01-15");
    dateClause.setValueType(WhereClauseIr.TYPE_DATE);
    res.getStages().getSelector().setWhereClauses(List.of(boolClause, dateClause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());

    assertEquals(Boolean.TRUE, plan.getParameters().get(0));
    assertTrue(
        plan.getParameters().get(1) instanceof java.sql.Timestamp,
        "DATE literal must bind as Timestamp: " + plan.getParameters().get(1));
  }

  @Test
  void planQuery_blankTypedLiteralOmittedWhenOmitWhenNull() throws Exception {
    PipelineResourceIr res = queryResource();
    WhereClauseIr clause = valueClause("LOOKUPVALUE", "=", WhereClauseIr.KIND_LITERAL, "  ");
    clause.setValueType(WhereClauseIr.TYPE_NUMBER);
    clause.setOmitWhenNull(true);
    res.getStages().getSelector().setWhereClauses(List.of(clause));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());

    assertFalse(plan.getSql().contains("WHERE"), plan.getSql());
    assertTrue(plan.getParameters().isEmpty(), plan.getSql());
  }

  private static WhereClauseIr collectionClause(
      String left, String operator, List<String> values) {
    WhereClauseIr clause = valueClause(left, operator, WhereClauseIr.KIND_COLLECTION, null);
    clause.setRightValues(values);
    return clause;
  }

  private static WhereClauseIr valueClause(
      String left, String operator, String rightKind, String right) {
    WhereClauseIr clause = new WhereClauseIr();
    clause.setLeftKind(WhereClauseIr.KIND_COLUMN);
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
            mapping("Properties/@Name", "PSX_ADMINLOOKUP.NAME"),
            mapping("Properties/@Value", "PSX_ADMINLOOKUP.LOOKUPVALUE")));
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
