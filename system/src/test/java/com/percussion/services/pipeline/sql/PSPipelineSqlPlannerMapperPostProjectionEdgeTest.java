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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Characterization pins for the issue-8616 behavior-preserving extraction of {@code
 * PSPipelineSqlPlanner.collectTransformFieldDependencies} and {@code applyMapperPostProjection}:
 * dependency dedupe/alias collision suffixes, short-circuit returns, and suppressed-row drop
 * semantics must stay byte-identical.
 */
@DisplayName("Pipeline SQL planner mapper post-projection edge cases (#8616)")
class PSPipelineSqlPlannerMapperPostProjectionEdgeTest {

  @Test
  @DisplayName("hidden field dependencies dedupe by column and suffix around taken aliases")
  void hiddenDependenciesDedupeAndDisambiguateAliasCollisions() throws Exception {
    PipelineResourceIr res = queryResource();
    MappingEntryIr taken = mapping("__pf_secret", "TYPE", null, List.of());
    MappingEntryIr total =
        mapping(
            "total",
            "TYPE",
            "concat",
            List.of("field:SECRET", "literal:-", "field:SECRET"));
    res.getStages().getMapper().setMappings(new ArrayList<>(List.of(taken, total)));

    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertTrue(plan.getSql().contains("\"TYPE\" AS \"__pf_secret\""), plan.getSql());
    assertEquals(
        1,
        countOccurrences(plan.getSql(), "\"SECRET\" AS \"__pf_secret_2\""),
        "duplicate field: references must emit one hidden projection: " + plan.getSql());
    assertFalse(plan.getSql().contains("\"SECRET\" AS \"__pf_secret\""), plan.getSql());

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("__pf_secret", "kept");
    row.put("total", "x");
    row.put("__pf_secret_2", "dep");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res, List.of(row), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals("kept", out.get(0).get("__pf_secret"));
    assertEquals("dep-dep", out.get(0).get("total"));
    assertFalse(out.get(0).containsKey("__pf_secret_2"), out.get(0).toString());
  }

  @Test
  @DisplayName("post-projection returns the same list when rows are empty or mappings are passive")
  void postProjectionShortCircuitsWithoutChanges() throws Exception {
    PipelineResourceIr res = queryResource();
    res.getStages().getMapper()
        .setMappings(new ArrayList<>(List.of(mapping("name", "TYPE", null, List.of()))));
    List<Map<String, Object>> rows = List.of(Map.of("name", "unchanged"));
    assertSame(rows, PSPipelineSqlPlanner.applyMapperPostProjection(res, rows));
    assertSame(
        rows, PSPipelineSqlPlanner.applyMapperPostProjection(res, rows, PipelineExecuteRequest.empty()));

    List<Map<String, Object>> empty = new ArrayList<>();
    assertSame(empty, PSPipelineSqlPlanner.applyMapperPostProjection(res, empty));
    assertNull(PSPipelineSqlPlanner.applyMapperPostProjection(res, null));

    MappingEntryIr conditioned = mapping("name", "TYPE", null, List.of());
    conditioned.setCondition("qty > 5");
    res.getStages().getMapper().setMappings(new ArrayList<>(List.of(conditioned)));
    assertSame(empty, PSPipelineSqlPlanner.applyMapperPostProjection(res, empty));
  }

  @Test
  @DisplayName("post-projection drops fully suppressed rows and keeps unmapped passthrough columns")
  void postProjectionDropsSuppressedRowsButKeepsPassthrough() throws Exception {
    PipelineResourceIr res = queryResource();
    MappingEntryIr itemSku = mapping("itemSku", "SKU", null, List.of());
    itemSku.setCondition("qty > 99");
    MappingEntryIr qty = mapping("qty", "QTY", null, List.of());
    qty.setCondition("qty > 99");
    res.getStages().getMapper().setMappings(new ArrayList<>(List.of(itemSku, qty)));

    Map<String, Object> suppressed = new LinkedHashMap<>();
    suppressed.put("itemSku", "s");
    suppressed.put("qty", 3);
    Map<String, Object> passthrough = new LinkedHashMap<>();
    passthrough.put("itemSku", "s");
    passthrough.put("qty", 3);
    passthrough.put("native", "keep");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyMapperPostProjection(
            res, List.of(suppressed, passthrough), PipelineExecuteRequest.empty());
    assertEquals(1, out.size());
    assertEquals(Map.of("native", "keep"), out.get(0));
  }

  private static int countOccurrences(String text, String needle) {
    int count = 0;
    int from = 0;
    while (true) {
      int at = text.indexOf(needle, from);
      if (at < 0) {
        return count;
      }
      count++;
      from = at + needle.length();
    }
  }

  private static MappingEntryIr mapping(
      String docField, String backend, String transform, List<String> transformArgs) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(docField);
    m.setBackend(backend);
    m.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    if (transform != null) {
      m.setTransform(transform);
    }
    if (!transformArgs.isEmpty()) {
      m.setTransformArgs(transformArgs);
    }
    return m;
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
    stages.setMapper(mapper);

    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);

    res.setStages(stages);
    return res;
  }
}
