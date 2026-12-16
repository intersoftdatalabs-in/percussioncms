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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Datasource routing (parent #1690, BDT slice): SQL resources whose backend tank carries an
 * allow-listed {@code datasourceId} execute on the resolver-provided adapter; unknown ids fail
 * closed; no resolver keeps the legacy single-adapter behavior.
 */
@DisplayName("Pipeline runtime service datasource routing (BDT slice)")
class PSPipelineRuntimeServiceDatasourceRoutingTest {

  @Test
  void routesDatasourceTankToResolvedAdapter() throws Exception {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("cms");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "routed")));
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "fallback")));
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);

    assertEquals("query", result.getOperation());
    assertEquals(1, result.getRows().size());
    assertEquals("routed", result.getRows().get(0).get("TYPE"));
    assertEquals("cms", result.getMeta().get("datasourceId"));
    assertEquals(0, fallback.queryCalls.get());
    assertEquals(1, routed.queryCalls.get());
  }

  @Test
  void unknownDatasourceIdFailsClosed() {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("nope");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.returnsRows(List.of());
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of());
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), null));
    assertTrue(ex.getMessage().contains("nope"), ex.getMessage());
    assertEquals(0, fallback.queryCalls.get());
    assertEquals(0, routed.queryCalls.get());
  }

  @Test
  void routesMutationToResolvedAdapter() throws Exception {
    PipelineIrDocument doc = singleUpdateDoc("app1", "Upd");
    doc.findResource("Upd").getStages().getBackendTank().setDatasourceId("cms");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.affectingRows(7);
    RecordingAdapter fallback = RecordingAdapter.affectingRows(1);
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Upd"), updateRequest());

    assertEquals("update", result.getOperation());
    assertEquals(7, result.getAffectedRows());
    assertEquals("cms", result.getMeta().get("datasourceId"));
    assertEquals(0, fallback.updateCalls.get());
    assertEquals(1, routed.updateCalls.get());
  }

  @Test
  void unknownDatasourceIdFailsClosedOnMutation() {
    PipelineIrDocument doc = singleUpdateDoc("app1", "Upd");
    doc.findResource("Upd").getStages().getBackendTank().setDatasourceId("nope");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.affectingRows(7);
    RecordingAdapter fallback = RecordingAdapter.affectingRows(1);
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Upd"), updateRequest()));
    assertTrue(ex.getMessage().contains("nope"), ex.getMessage());
    assertEquals(0, fallback.updateCalls.get());
    assertEquals(0, routed.updateCalls.get());
  }

  @Test
  void throwingResolverFailsClosed() {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("cms");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of());
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir,
            fallback,
            null,
            List.of(),
            List.of(),
            id -> {
              throw new IllegalStateException("resolver boom for " + id);
            });

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), null));
    assertTrue(ex.getMessage().contains("cms"), ex.getMessage());
    assertEquals(0, fallback.queryCalls.get());
  }

  @Test
  void underscorePrefixedIdentifiersRouteAndPlan() throws Exception {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    BackendTableRefIr table = doc.findResource("Q").getStages().getBackendTank().getTables().get(0);
    table.setTable("_PRIV_T");
    table.setAlias("_a");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("cms");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "routed")));
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of());
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    // The planner accepts leading underscores; routing must not reject them either.
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);
    assertEquals("query", result.getOperation());
    assertEquals(1, routed.queryCalls.get());
  }

  @Test
  void noResolverKeepsLegacyDefaultAdapter() throws Exception {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("cms");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "legacy")));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(ir, fallback);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);

    assertEquals("query", result.getOperation());
    assertEquals("legacy", result.getRows().get(0).get("TYPE"));
    assertEquals(1, fallback.queryCalls.get());
    assertNull(
        result.getMeta().get("datasourceId"),
        "legacy fallback must not claim datasource routing");
  }

  @Test
  void plainTankUsesDefaultAdapterEvenWithResolver() throws Exception {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    FakeIrService ir = new FakeIrService(doc);
    RecordingAdapter routed = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "routed")));
    RecordingAdapter fallback = RecordingAdapter.returnsRows(List.of(Map.of("TYPE", "fallback")));
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            ir, fallback, null, List.of(), List.of(), id -> "cms".equals(id) ? routed : null);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);

    assertEquals("fallback", result.getRows().get(0).get("TYPE"));
    assertEquals(1, fallback.queryCalls.get());
    assertEquals(0, routed.queryCalls.get());
  }

  private static PipelineIrDocument singleTableDoc(String appName, String resourceName) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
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
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField("Properties/@Type");
    entry.setBackend("PSX_ADMINLOOKUP.TYPE");
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mapper.setMappings(List.of(entry));
    stages.setMapper(mapper);
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  /** Minimal UPDATE IR: single table, COLUMN mappings, updater allowing updates. */
  private static PipelineIrDocument singleUpdateDoc(String appName, String resourceName) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_UPDATE);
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
    MappingEntryIr typeEntry = new MappingEntryIr();
    typeEntry.setDocumentField("Properties/@Type");
    typeEntry.setBackend("PSX_ADMINLOOKUP.TYPE");
    typeEntry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    MappingEntryIr nameEntry = new MappingEntryIr();
    nameEntry.setDocumentField("Properties/@Name");
    nameEntry.setBackend("PSX_ADMINLOOKUP.NAME");
    nameEntry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    MappingEntryIr valueEntry = new MappingEntryIr();
    valueEntry.setDocumentField("Properties/@Value");
    valueEntry.setBackend("PSX_ADMINLOOKUP.LOOKUPVALUE");
    valueEntry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mapper.setMappings(List.of(typeEntry, nameEntry, valueEntry));
    stages.setMapper(mapper);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    stages.setUpdater(updater);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  /** UPDATE request keying one row by TYPE/NAME (mirrors the Slice A update harness). */
  private static PipelineExecuteRequest updateRequest() {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "42");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setKeyColumns(List.of("TYPE", "NAME"));
    req.setRows(List.of(row));
    return req;
  }

  /** Minimal {@link IPSPipelineSqlAdapter} recording calls and returning fixed rows. */
  private static final class RecordingAdapter implements IPSPipelineSqlAdapter {
    final AtomicInteger queryCalls = new AtomicInteger();
    final AtomicInteger updateCalls = new AtomicInteger();
    final List<Map<String, Object>> rows;
    final int affectedRows;

    private RecordingAdapter(List<Map<String, Object>> rows, int affectedRows) {
      this.rows = rows;
      this.affectedRows = affectedRows;
    }

    static RecordingAdapter returnsRows(List<Map<String, Object>> rows) {
      return new RecordingAdapter(rows, 0);
    }

    static RecordingAdapter affectingRows(int affectedRows) {
      return new RecordingAdapter(List.of(), affectedRows);
    }

    @Override
    public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
      queryCalls.incrementAndGet();
      List<Map<String, Object>> copy = new ArrayList<>();
      for (Map<String, Object> row : rows) {
        copy.add(new LinkedHashMap<>(row));
      }
      return copy;
    }

    @Override
    public int update(PSPipelineSqlPlan plan) {
      updateCalls.incrementAndGet();
      return affectedRows;
    }

    @Override
    public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
      updateCalls.incrementAndGet();
      return affectedRows;
    }
  }

  /** Minimal {@link IPSPipelineIrService} serving one in-memory document. */
  private static final class FakeIrService implements IPSPipelineIrService {
    private final PipelineIrDocument doc;

    FakeIrService(PipelineIrDocument doc) {
      this.doc = doc;
    }

    @Override
    public PipelineIrDocument importClassicXml(InputStream classicXml) {
      throw new UnsupportedOperationException("not needed");
    }

    @Override
    public PipelineIrDocument importClassicApplication(PSApplication application) {
      throw new UnsupportedOperationException("not needed");
    }

    @Override
    public String toJson(PipelineIrDocument document) {
      throw new UnsupportedOperationException("not needed");
    }

    @Override
    public PipelineIrDocument fromJson(String json) {
      throw new UnsupportedOperationException("not needed");
    }

    @Override
    public void save(PipelineIrDocument document) {
      throw new UnsupportedOperationException("not needed");
    }

    @Override
    public Optional<PipelineIrDocument> load(String appName) {
      return Optional.of(doc);
    }

    @Override
    public boolean exists(String appName) {
      return true;
    }
  }
}
