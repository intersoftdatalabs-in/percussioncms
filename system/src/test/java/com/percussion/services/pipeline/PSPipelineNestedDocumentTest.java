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
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** SQL nested document projection + nested UPDATE extraction (#8405, PDT-02/MAP-02). */
class PSPipelineNestedDocumentTest {

  private static MappingEntryIr mapping(String documentField, String backend) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(documentField);
    entry.setBackend(backend);
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return entry;
  }

  private static PipelineResourceIr resource(List<MappingEntryIr> mappings) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("ITEMS");
    table.setAlias("ITEMS");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(mappings);
    stages.setMapper(mapper);
    res.setStages(stages);
    return res;
  }

  @Test
  void nestedProjection_regroupsLeavesAndKeepsPassthroughAndFlatFields() throws Exception {
    PipelineResourceIr res =
        resource(
            List.of(
                mapping("sku", "ITEMS.SKU"),
                mapping("address/city", "ITEMS.CITY"),
                mapping("$.address.zip", "ITEMS.ZIP")));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("sku", "BK-1");
    row.put("city", "Austin");
    row.put("zip", "78701");
    row.put("native_extra", "keepme");

    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, List.of(row));

    assertEquals(1, out.size());
    Map<String, Object> projected = out.get(0);
    assertEquals("BK-1", projected.get("sku"));
    assertEquals("keepme", projected.get("native_extra"));
    assertEquals(
        Map.of("city", "Austin", "zip", "78701"), projected.get("address"));
  }

  @Test
  void nestedProjection_isIdentityForFlatAndClassicAtFields() throws Exception {
    PipelineResourceIr flat = resource(List.of(mapping("sku", "ITEMS.SKU")));
    List<Map<String, Object>> rows = List.of(Map.of("sku", "BK-1"));
    assertSame(rows, PSPipelineSqlPlanner.applyNestedDocumentProjection(flat, rows));

    PipelineResourceIr classic = resource(List.of(mapping("Properties/@Type", "ITEMS.TYPE")));
    assertSame(rows, PSPipelineSqlPlanner.applyNestedDocumentProjection(classic, rows));
  }

  @Test
  void leafCollisionAliasesStayUniqueSoBothBranchesProject() throws Exception {
    PipelineResourceIr res =
        resource(
            List.of(
                mapping("home/city", "ITEMS.HOME_CITY"),
                mapping("work.city", "ITEMS.WORK_CITY")));
    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(
            res, PipelineExecuteRequest.empty());
    assertTrue(plan.getSql().contains("\"city\""), plan.getSql());
    assertTrue(plan.getSql().contains("\"city_2\""), plan.getSql());

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("city", "Austin");
    row.put("city_2", "Dallas");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, List.of(row));
    assertEquals(Map.of("city", "Austin"), out.get(0).get("home"));
    assertEquals(Map.of("city", "Dallas"), out.get(0).get("work"));
  }

  @Test
  void nestedUpdateExtraction_readsLeafThroughNestedBodyAndKeepsFlatFallback() throws Exception {
    PipelineResourceIr res =
        resource(
            List.of(mapping("sku", "ITEMS.SKU"), mapping("address/city", "ITEMS.CITY")));
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(List.of("SKU"));
    res.getStages().setUpdater(updater);

    Map<String, Object> nestedRow = new LinkedHashMap<>();
    nestedRow.put("sku", "BK-1");
    nestedRow.put("address", Map.of("city", "Austin"));
    PipelineExecuteRequest nestedReq = new PipelineExecuteRequest();
    nestedReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    nestedReq.setRows(List.of(nestedRow));

    List<PSPipelineSqlPlan> plans = PSPipelineSqlPlanner.planUpdates(res, nestedReq);
    assertEquals(1, plans.size());
    assertTrue(plans.get(0).getSql().contains("\"CITY\""), plans.get(0).getSql());
    assertTrue(plans.get(0).getParameters().contains("Austin"), String.valueOf(plans.get(0).getParameters()));
    assertTrue(plans.get(0).getParameters().contains("BK-1"), String.valueOf(plans.get(0).getParameters()));

    // Backward compatibility: the legacy flat leaf key still resolves.
    Map<String, Object> flatRow = new LinkedHashMap<>();
    flatRow.put("sku", "BK-2");
    flatRow.put("city", "Dallas");
    PipelineExecuteRequest flatReq = new PipelineExecuteRequest();
    flatReq.setOperation(PipelineExecuteRequest.OP_UPDATE);
    flatReq.setRows(List.of(flatRow));
    List<PSPipelineSqlPlan> flatPlans = PSPipelineSqlPlanner.planUpdates(res, flatReq);
    assertTrue(flatPlans.get(0).getParameters().contains("Dallas"));
  }

  @Test
  void nestedProjection_earlierNestedKeyNeverStealsLaterLeaf() throws Exception {
    // Regression (#8405 agy BLOCK 2): mapping b/c creates dest["b"]; the later a/b mapping
    // (leaf "b") must read its value from the original row without deleting dest["b"].
    PipelineResourceIr res =
        resource(
            List.of(mapping("b/c", "ITEMS.COL_C"), mapping("a/b", "ITEMS.COL_B")));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("c", "valC");
    row.put("b", "valB");

    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, List.of(row));

    assertEquals(Map.of("c", "valC"), out.get(0).get("b"));
    assertEquals(Map.of("b", "valB"), out.get(0).get("a"));
  }

  @Test
  void nestedProjection_sharedBackendColumnStaysPassthroughAndReadsTwice() throws Exception {
    // Regression (#8405 agy BLOCK 2): two nested mappings over one native-statement column —
    // the passthrough column survives and both leaves read the original value.
    PipelineResourceIr res =
        resource(
            List.of(mapping("a/x", "ITEMS.SHARED"), mapping("b/y", "ITEMS.SHARED")));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("SHARED", "v1");
    row.put("other", "keep");

    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, List.of(row));

    assertEquals("v1", out.get(0).get("SHARED"));
    assertEquals("keep", out.get(0).get("other"));
    assertEquals(Map.of("x", "v1"), out.get(0).get("a"));
    assertEquals(Map.of("y", "v1"), out.get(0).get("b"));
  }

  @Test
  void classicXmlParentSegment_keepsLegacyLeafAlias() throws Exception {
    // Regression (#8405 agy round-2 BLOCK 1): hyphenated/namespaced classic XML parents are
    // not nested-JSON segments, but the legacy leaf alias (title/url/id) must be preserved.
    PipelineResourceIr res =
        resource(
            List.of(
                mapping("content-item/title", "ITEMS.TITLE"),
                mapping("rx:Root/rx:Item/@url", "ITEMS.URL")));
    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertTrue(plan.getSql().contains("AS \"title\""), plan.getSql());
    assertTrue(plan.getSql().contains("AS \"url\""), plan.getSql());
  }

  @Test
  void conditionedNestedMapping_suppressionIsNotResurrectedByProjection() throws Exception {
    // Regression (#8405 agy round-2 BLOCK 2): on a native row the passthrough backend column
    // (HOME_CITY) must not reappear as address.city when the mapping condition is false.
    MappingEntryIr city = mapping("address/city", "ITEMS.HOME_CITY");
    city.setCondition("qty > 5");
    PipelineResourceIr res =
        resource(List.of(mapping("sku", "ITEMS.SKU"), city));

    Map<String, Object> suppressedRow = new LinkedHashMap<>();
    suppressedRow.put("sku", "BK-1");
    suppressedRow.put("HOME_CITY", "Austin");
    suppressedRow.put("QTY", 3);
    List<Map<String, Object>> afterPost =
        PSPipelineSqlPlanner.applyMapperPostProjection(res, List.of(suppressedRow));
    List<Map<String, Object>> projected =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, afterPost);
    assertEquals("Austin", projected.get(0).get("HOME_CITY"));
    assertTrue(
        !projected.get(0).containsKey("address"), String.valueOf(projected.get(0)));

    Map<String, Object> appliedRow = new LinkedHashMap<>(suppressedRow);
    appliedRow.put("QTY", 9);
    List<Map<String, Object>> appliedPost =
        PSPipelineSqlPlanner.applyMapperPostProjection(res, List.of(appliedRow));
    List<Map<String, Object>> appliedProjected =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, appliedPost);
    assertEquals(Map.of("city", "Austin"), appliedProjected.get(0).get("address"));
  }

  @Test
  void nestedLeafNeverRenamesLaterFlatFieldWithSameLeaf() throws Exception {
    // Regression (#8405 agy round-3 BLOCK 1): author/id declared before flat id — the flat
    // field keeps alias "id"; the nested mapping's temporary alias disambiguates to id_2.
    PipelineResourceIr res =
        resource(
            List.of(mapping("author/id", "ITEMS.AUTHOR_ID"), mapping("id", "ITEMS.ID")));
    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    assertTrue(plan.getSql().contains("AS \"id\""), plan.getSql());
    assertTrue(plan.getSql().contains("AS \"id_2\""), plan.getSql());

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("id_2", "A-1");
    row.put("id", "I-1");
    List<Map<String, Object>> out =
        PSPipelineSqlPlanner.applyNestedDocumentProjection(res, List.of(row));
    assertEquals("I-1", out.get(0).get("id"));
    assertEquals(Map.of("id", "A-1"), out.get(0).get("author"));

    Map<String, Object> forced = PSPipelineSqlPlanner.forcedEmptyRow(res);
    assertTrue(forced.containsKey("id"));
    assertTrue(forced.get("author") instanceof Map<?, ?>);
  }

  @Test
  void forcedEmptyRow_nestsDocumentFields() throws Exception {
    PipelineResourceIr res =
        resource(
            List.of(
                mapping("sku", "ITEMS.SKU"),
                mapping("address/city", "ITEMS.CITY")));
    Map<String, Object> forced = PSPipelineSqlPlanner.forcedEmptyRow(res);
    assertTrue(forced.containsKey("sku"));
    assertTrue(forced.get("address") instanceof Map<?, ?>);
    @SuppressWarnings("unchecked")
    Map<String, Object> address = (Map<String, Object>) forced.get("address");
    assertTrue(address.containsKey("city"));
    assertEquals(null, address.get("city"));
  }
}
