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

import com.percussion.design.objectstore.PSApplication;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * Runtime JSON Schema contract + nested projection end-to-end (#8405, PDT-02/03).
 */
class PSPipelineJsonSchemaContractRuntimeTest {

  // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON Schema text
  // assembled by concatenation in a test fixture; no filesystem path is built from it.
  private static final String SCHEMA =
      "{\"type\":\"object\",\"required\":[\"sku\",\"address\"],\"properties\":{"
          // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
          // concatenation in a test fixture, not an OS path join.
          + "\"sku\":{\"type\":\"string\"},"
          // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
          // concatenation in a test fixture, not an OS path join.
          + "\"address\":{\"type\":\"object\",\"required\":[\"city\"],"
          // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
          // concatenation in a test fixture, not an OS path join.
          + "\"properties\":{\"city\":{\"type\":\"string\"}}}}}";

  private static MappingEntryIr mapping(String documentField, String backend) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(documentField);
    entry.setBackend(backend);
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return entry;
  }

  private static PipelineIrDocument queryDoc(boolean contractEnabled) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("app1");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("Q");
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
    mapper.setMappings(
        List.of(mapping("sku", "ITEMS.SKU"), mapping("address/city", "ITEMS.CITY")));
    stages.setMapper(mapper);
    PageTankStageIr pageTank = new PageTankStageIr();
    pageTank.setPresent(true);
    pageTank.setJsonSchema(SCHEMA);
    pageTank.setJsonSchemaEnabled(contractEnabled);
    stages.setPageTank(pageTank);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static Map<String, Object> jdbcRow(Object city) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("sku", "BK-1");
    row.put("city", city);
    return row;
  }

  @Test
  void enabledContract_validatesProjectedNestedRows() throws Exception {
    PipelineIrDocument doc = queryDoc(true);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow("Austin")));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);

    assertEquals("query", result.getOperation());
    assertEquals(Map.of("city", "Austin"), result.getRows().get(0).get("address"));
    assertEquals(1, adapter.queryCalls.get());
  }

  @Test
  void enabledContract_rejectsResponseRowsThatViolateSchema() throws Exception {
    PipelineIrDocument doc = queryDoc(true);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow(42)));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), null));
    assertTrue(ex.getMessage().contains("JSON Schema"), ex.getMessage());
    assertTrue(ex.getMessage().contains("$.address.city"), ex.getMessage());
  }

  @Test
  void enabledContract_rejectsBadRequestRowsBeforeAdapterRuns() throws Exception {
    // Request documents exist on UPDATE resources; validation must fire before any adapter work.
    PipelineIrDocument doc = queryDoc(true);
    PipelineResourceIr res = doc.findResource("Q");
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    com.percussion.services.pipeline.model.UpdaterStageIr updater =
        new com.percussion.services.pipeline.model.UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    res.getStages().setUpdater(updater);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow("Austin")));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(Map.of("sku", 42)));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, res, req));
    assertTrue(ex.getMessage().contains("request"), ex.getMessage());
    assertEquals(0, adapter.queryCalls.get());
  }

  @Test
  void enabledContract_queryParamsAreFiltersNotDocuments() throws Exception {
    // Regression (#8405 agy BLOCK 1): QUERY params carry WHERE values ({"sku":…} has no
    // "address"), so they must never be validated as document rows.
    PipelineIrDocument doc = queryDoc(true);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow("Austin")));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setParams(Map.of("sku", "BK-1"));
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), req);

    assertEquals(1, adapter.queryCalls.get());
    assertEquals(Map.of("city", "Austin"), result.getRows().get(0).get("address"));
  }

  @Test
  void enabledContract_resolvesStoreFileReferenceAndFailsClosedOnBadRefs(
      @org.junit.jupiter.api.io.TempDir java.nio.file.Path store) throws Exception {
    java.nio.file.Path schemas = java.nio.file.Files.createDirectories(store.resolve("schemas"));
    java.nio.file.Files.writeString(schemas.resolve("item.json"), SCHEMA);

    // Referenced schema drives the same response validation as inline.
    PipelineIrDocument refDoc = queryDoc(true);
    PageTankStageIr refTank = refDoc.findResource("Q").getStages().getPageTank();
    refTank.setJsonSchema(null);
    refTank.setJsonSchemaRef("schemas/item.json");
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow("Austin")));
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new FakeIrService(refDoc, store), adapter);
    PipelineExecuteResult ok = runtime.execute(refDoc, refDoc.findResource("Q"), null);
    assertEquals(1, ok.getRows().size());

    // Inline wins over a dangling reference.
    refTank.setJsonSchema(SCHEMA);
    refTank.setJsonSchemaRef("schemas/missing.json");
    PipelineExecuteResult inlineWins = runtime.execute(refDoc, refDoc.findResource("Q"), null);
    assertEquals(1, inlineWins.getRows().size());

    // Traversal outside the store and missing files fail closed.
    refTank.setJsonSchema(null);
    refTank.setJsonSchemaRef("../escape.json");
    PSPipelineIrException traversal =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(refDoc, refDoc.findResource("Q"), null));
    assertTrue(traversal.getMessage().contains("escapes"), traversal.getMessage());

    refTank.setJsonSchemaRef("schemas/missing.json");
    PSPipelineIrException missing =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(refDoc, refDoc.findResource("Q"), null));
    assertTrue(missing.getMessage().contains("not found"), missing.getMessage());
  }

  @Test
  void enabledContract_schemaViolationDoesNotPoisonQueryCache() throws Exception {
    // Regression (#8405 agy round-3 BLOCK 2): a violating result must not be cached; after the
    // underlying data is fixed the next execute succeeds instead of serving poisoned rows.
    PipelineIrDocument doc = queryDoc(true);
    com.percussion.services.pipeline.model.CacheStageIr cache =
        new com.percussion.services.pipeline.model.CacheStageIr();
    cache.setPresent(true);
    cache.setEnabled(true);
    doc.findResource("Q").getStages().setCache(cache);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow(42)));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute(doc, doc.findResource("Q"), null));
    adapter.rows.set(0, jdbcRow("Austin"));
    PipelineExecuteResult recovered = runtime.execute(doc, doc.findResource("Q"), null);
    assertEquals(2, adapter.queryCalls.get());
    assertEquals(Map.of("city", "Austin"), recovered.getRows().get(0).get("address"));
  }

  @Test
  void disabledContract_isInert() throws Exception {
    PipelineIrDocument doc = queryDoc(false);
    RecordingAdapter adapter = RecordingAdapter.returning(List.of(jdbcRow(42)));
    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(new FakeIrService(doc), adapter);

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);
    assertEquals(1, adapter.queryCalls.get());
    assertEquals(Map.of("city", 42), result.getRows().get(0).get("address"));
  }

  /** Minimal recording SQL adapter. */
  private static final class RecordingAdapter implements IPSPipelineSqlAdapter {
    final AtomicInteger queryCalls = new AtomicInteger();
    private final List<Map<String, Object>> rows;

    private RecordingAdapter(List<Map<String, Object>> rows) {
      this.rows = new ArrayList<>(rows);
    }

    static RecordingAdapter returning(List<Map<String, Object>> rows) {
      return new RecordingAdapter(rows);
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
      return 0;
    }

    @Override
    public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
      return 0;
    }
  }

  /** Minimal IR service serving one in-memory document. */
  private static final class FakeIrService implements IPSPipelineIrService {
    private final PipelineIrDocument doc;
    private final java.nio.file.Path storeBase;

    FakeIrService(PipelineIrDocument doc) {
      this(doc, null);
    }

    FakeIrService(PipelineIrDocument doc, java.nio.file.Path storeBase) {
      this.doc = doc;
      this.storeBase = storeBase;
    }

    @Override
    public java.nio.file.Path getStoreBaseDir() {
      return storeBase;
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
