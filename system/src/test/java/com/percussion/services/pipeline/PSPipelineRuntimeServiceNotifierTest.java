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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.notify.IPSPipelineMailSender;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Runtime notifier wiring (#8550, parent #1690 §5.11): execute dispatches through the injected
 * dispatcher only when the persisted IR configures a notifier; failures never mask execute.
 */
@DisplayName("Pipeline runtime notifier dispatch")
class PSPipelineRuntimeServiceNotifierTest {

  @TempDir Path tempDir;

  private static final class RecordingSender implements IPSPipelineMailSender {
    final List<String> subjects = new ArrayList<>();

    @Override
    public void send(String server, String from, List<String> recipients, String subject, String body) {
      subjects.add(subject);
    }
  }

  private PipelineNotifierIr notifier() {
    PipelineNotifierIr ir = new PipelineNotifierIr();
    ir.setServer("smtp.example.test");
    ir.setFrom("pipe@example.test");
    PipelineRecipientIr recipient = new PipelineRecipientIr();
    recipient.setName("ops@example.test");
    ir.setRecipients(List.of(recipient));
    return ir;
  }

  private PipelineIrDocument httpDocWithNotifier() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("notifyHttpApp");
    doc.getApp().setNotifier(notifier());
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    tank.setHttpMethod("GET");
    stages.setBackendTank(tank);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private PipelineIrDocument sqlDocWithNotifier() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("notifySqlApp");
    doc.getApp().setNotifier(notifier());
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("Q");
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

  @Test
  @DisplayName("successful execute dispatches and records meta + last delivery")
  void executeSuccess_dispatchesNotifier() throws Exception {
    RecordingSender sender = new RecordingSender();
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql(),
            new PSPipelineHttpAdapter(),
            null,
            new PSPipelineNotifierDispatcher(sender));
    PipelineIrDocument doc = httpDocWithNotifier();

    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(PipelineNotifierDelivery.STATUS_SENT, result.getMeta().get("notifierStatus"));
    assertEquals(1, sender.subjects.size());
    assertTrue(sender.subjects.get(0).contains("execute succeeded"), sender.subjects.get(0));
    PipelineNotifierDelivery last = runtime.getLastNotifierDelivery("notifyHttpApp");
    assertNotNull(last);
    assertEquals(PipelineNotifierDelivery.STATUS_SENT, last.status());
    assertEquals("items", last.resourceName());
  }

  @Test
  @DisplayName("failed execute dispatches error event and preserves the original exception")
  void executeFailure_dispatchesAndPreservesException() {
    RecordingSender sender = new RecordingSender();
    IPSPipelineSqlAdapter failing =
        new IPSPipelineSqlAdapter() {
          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) throws PSPipelineIrException {
            throw new PSPipelineIrException("db down");
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 0;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
            return 0;
          }
        };
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            failing,
            new PSPipelineHttpAdapter(),
            null,
            new PSPipelineNotifierDispatcher(sender));
    PipelineIrDocument doc = sqlDocWithNotifier();

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty()));
    assertEquals("db down", ex.getMessage());
    assertEquals(1, sender.subjects.size());
    assertTrue(sender.subjects.get(0).contains("execute failed"), sender.subjects.get(0));
    PipelineNotifierDelivery last = runtime.getLastNotifierDelivery("notifySqlApp");
    assertNotNull(last);
    assertEquals(PipelineNotifierDelivery.STATUS_SENT, last.status());
  }

  @Test
  @DisplayName("no notifier configured: execute records nothing and sends nothing")
  void executeWithoutNotifier_noDispatch() throws Exception {
    RecordingSender sender = new RecordingSender();
    PSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql(),
            new PSPipelineHttpAdapter(),
            null,
            new PSPipelineNotifierDispatcher(sender));
    PipelineIrDocument doc = httpDocWithNotifier();
    doc.getApp().setNotifier(null);

    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertNull(result.getMeta().get("notifierStatus"));
    assertTrue(sender.subjects.isEmpty());
    assertNull(runtime.getLastNotifierDelivery("notifyHttpApp"));
  }

  private IPSPipelineSqlAdapter throwingSql() {
    return new IPSPipelineSqlAdapter() {
      @Override
      public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }

      @Override
      public int update(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }

      @Override
      public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }
    };
  }
}
