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
import com.percussion.services.pipeline.model.UpdaterStageIr;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Update-direction mapping conditions and transforms (MAP-03..05, #8552): INSERT and UPDATE
 * planning evaluates mapping conditions and transforms consistently with QUERY projection.
 */
@DisplayName("Pipeline SQL write-direction mapping conditions/transforms (#8552)")
class PSPipelineWriteMappingDirectionTest {

  @Test
  @DisplayName("INSERT evaluates conditions and transforms including Value-system operands")
  void planInserts_evaluatesConditionsAndTransforms() throws Exception {
    PipelineResourceIr res = updateResource(true, false, false, List.of());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setParams(Map.of("suffix", "X"));
    Map<String, Object> low = new LinkedHashMap<>();
    low.put("id", 1);
    low.put("name", "alice");
    low.put("qty", 3);
    low.put("note", "ignored");
    Map<String, Object> high = new LinkedHashMap<>();
    high.put("id", 2);
    high.put("name", "bob");
    high.put("qty", 9);
    high.put("note", "ignored");
    req.setRows(List.of(low, high));

    List<PSPipelineSqlPlan> plans = PSPipelineSqlPlanner.planInserts(res, req);
    assertEquals(2, plans.size());

    // qty=3: condition `qty > 5` suppresses NOTE; upper transform applies to NAME.
    assertEquals(
        "INSERT INTO \"ORDERS\" (\"ID\", \"NAME\", \"QTY\") VALUES (?, ?, ?)",
        plans.get(0).getSql());
    assertEquals(List.of(1, "ALICE", 3), plans.get(0).getParameters());

    // qty=9: condition true; concat transform writes field:name + literal:- + param:suffix.
    assertEquals(
        "INSERT INTO \"ORDERS\" (\"ID\", \"NAME\", \"QTY\", \"NOTE\") VALUES (?, ?, ?, ?)",
        plans.get(1).getSql());
    assertEquals(List.of(2, "BOB", 9, "bob-X"), plans.get(1).getParameters());
  }

  @Test
  @DisplayName("UPDATE evaluates conditions and transforms on SET columns (keys untouched)")
  void planUpdates_evaluatesConditionsAndTransforms() throws Exception {
    PipelineResourceIr res = updateResource(false, true, false, List.of("ID"));
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setParams(Map.of("suffix", "Z"));
    Map<String, Object> suppressed = new LinkedHashMap<>();
    suppressed.put("ID", 1);
    suppressed.put("name", "bob");
    suppressed.put("qty", 1);
    suppressed.put("note", "keep");
    Map<String, Object> applied = new LinkedHashMap<>();
    applied.put("ID", 2);
    applied.put("name", "carol");
    applied.put("qty", 9);
    applied.put("note", "keep");
    req.setRows(List.of(suppressed, applied));

    List<PSPipelineSqlPlan> plans = PSPipelineSqlPlanner.planUpdates(res, req);
    assertEquals(2, plans.size());

    assertEquals(
        "UPDATE \"ORDERS\" SET \"NAME\" = ?, \"QTY\" = ? WHERE \"ID\" = ?",
        plans.get(0).getSql());
    assertEquals(List.of("BOB", 1, 1), plans.get(0).getParameters());

    assertEquals(
        "UPDATE \"ORDERS\" SET \"NAME\" = ?, \"QTY\" = ?, \"NOTE\" = ? WHERE \"ID\" = ?",
        plans.get(1).getSql());
    assertEquals(List.of("CAROL", 9, "carol-Z", 2), plans.get(1).getParameters());
  }

  @Test
  @DisplayName("write direction fails closed on malformed conditions and unknown transforms")
  void writeDirection_failsClosedOnInvalidMapping() throws Exception {
    PipelineResourceIr insertBadCondition = updateResource(true, false, false, List.of());
    insertBadCondition.getStages().getMapper().getMappings().get(3).setCondition("qty ~= 1");
    PipelineExecuteRequest insReq = new PipelineExecuteRequest();
    insReq.setRows(List.of(new LinkedHashMap<>(Map.of("id", 1, "name", "a", "qty", 9, "note", "n"))));
    PSPipelineIrException condEx =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planInserts(insertBadCondition, insReq));
    assertTrue(condEx.getMessage().contains("Invalid mapper condition/transform"), condEx.getMessage());

    PipelineResourceIr updateBadTransform = updateResource(false, true, false, List.of("ID"));
    updateBadTransform.getStages().getMapper().getMappings().get(2).setTransform("no_such_fn");
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setRows(List.of(new LinkedHashMap<>(Map.of("ID", 2, "name", "c", "qty", 9, "note", "n"))));
    PSPipelineIrException transformEx =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planUpdates(updateBadTransform, updReq));
    assertTrue(
        transformEx.getMessage().contains("Invalid mapper condition/transform"),
        transformEx.getMessage());
    assertFalse(transformEx.getMessage().isBlank());
  }

  private static PipelineResourceIr updateResource(
      boolean allowInsert,
      boolean allowUpdate,
      boolean allowDelete,
      List<String> keyColumns) {
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("ordersWrite");
    resource.setKind(PipelineResourceIr.KIND_UPDATE);

    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setAlias("o");
    table.setTable("ORDERS");
    tank.setTables(new ArrayList<>(List.of(table)));
    tank.setJoins(new ArrayList<>());
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setAllowEmptyDocReturn(false);
    List<MappingEntryIr> mappings = new ArrayList<>();
    mappings.add(column("id", "o.ID"));
    MappingEntryIr name = column("name", "o.NAME");
    name.setTransform("upper");
    mappings.add(name);
    mappings.add(column("qty", "o.QTY"));
    MappingEntryIr note = column("note", "o.NOTE");
    note.setCondition("qty > 5");
    note.setTransform("concat");
    note.setTransformArgs(new ArrayList<>(List.of("field:name", "literal:-", "param:suffix")));
    mappings.add(note);
    mapper.setMappings(mappings);
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(allowInsert);
    updater.setAllowUpdate(allowUpdate);
    updater.setAllowDelete(allowDelete);
    updater.setKeyColumns(new ArrayList<>(keyColumns));
    stages.setUpdater(updater);
    resource.setStages(stages);
    return resource;
  }

  private static MappingEntryIr column(String documentField, String backend) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(documentField);
    entry.setBackend(backend);
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return entry;
  }
}
