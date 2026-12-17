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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.hooks.PSPipelineBuiltinExits;
import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineRequestTraceStage;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Runtime integration tests for ordered lifecycle hooks (parent #1690). */
@DisplayName("Pipeline lifecycle hooks runtime (HOK-01..06, CND-03)")
class PSPipelineLifecycleHooksRuntimeTest {

  @TempDir Path tempDir;

  @Test
  @DisplayName("ordered pre/post hooks run with named params, conditions, and trace stages")
  void execute_runsOrderedHooksWithNamedParamsAndTrace() throws Exception {
    PipelineIrDocument doc = httpDoc("hookRtApp", "items");
    doc.getApp().setTracingEnabled(true);
    PipelineHooksIr hooks = new PipelineHooksIr();

    PipelineHookIr setFlag = hook(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    setFlag.setParameters(List.of(new PipelineHookParamIr("flagFromHook", "yes")));
    PipelineHookIr copyRequestParam = hook(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    PipelineHookParamIr fromRequest = new PipelineHookParamIr("copy", "flagFromHook");
    fromRequest.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    copyRequestParam.setParameters(List.of(fromRequest));
    PipelineHookIr skippedFail = hook(PSPipelineBuiltinExits.REF_FAIL);
    skippedFail.setParameters(List.of(new PipelineHookParamIr("message", "must not run")));
    skippedFail.setCondition("mode == never");
    hooks.setPre(List.of(setFlag, copyRequestParam, skippedFail));

    PipelineHookIr markHttp = hook(PSPipelineBuiltinExits.REF_MARK_RESULT);
    PipelineHookParamIr tag = new PipelineHookParamIr("tag", "post-ok");
    PipelineHookParamIr count = new PipelineHookParamIr("count", "3");
    count.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    PipelineHookParamIr flag = new PipelineHookParamIr("flag", "true");
    flag.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    markHttp.setParameters(List.of(tag, count, flag));
    markHttp.setCondition("meta.adapterType == HTTP");
    PipelineHookIr markSkipped = hook(PSPipelineBuiltinExits.REF_MARK_RESULT);
    markSkipped.setParameters(List.of(new PipelineHookParamIr("wrong", "nope")));
    markSkipped.setCondition("meta.adapterType == SQL");
    hooks.setPost(List.of(markHttp, markSkipped));
    doc.findResource("items").setHooks(hooks);

    PSPipelineRequestTraceStore traceStore = new PSPipelineRequestTraceStore();
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql(),
            new PSPipelineHttpAdapter(),
            List.of(),
            List.of(),
            null,
            traceStore,
            null);

    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals("http-query", result.getOperation());
    assertEquals(2, result.getRowCount());
    assertEquals("post-ok", result.getMeta().get("hook.tag"));
    assertEquals(3L, result.getMeta().get("hook.count"));
    assertEquals(Boolean.TRUE, result.getMeta().get("hook.flag"));
    assertFalse(result.getMeta().containsKey("hook.wrong"));

    List<String> trace = result.getHookTrace();
    assertTrue(
        trace.stream()
            .anyMatch(t -> t.contains("pre:hook builtin/pipeline/sys_setRequestParam ok")),
        String.valueOf(trace));
    assertTrue(
        trace.stream()
            .anyMatch(t -> t.contains("pre:hook builtin/pipeline/sys_fail skipped (condition)")),
        String.valueOf(trace));
    assertTrue(
        trace.stream()
            .anyMatch(t -> t.contains("post:hook builtin/pipeline/sys_markResult ok")),
        String.valueOf(trace));
    assertTrue(
        trace.stream().anyMatch(t -> t.contains("skipped (condition)") && t.contains("markResult")),
        String.valueOf(trace));

    PipelineRequestTrace last = runtime.getLastTrace("hookRtApp");
    assertNotNull(last);
    List<String> stages = new ArrayList<>();
    for (PipelineRequestTraceStage stage : last.getStages()) {
      stages.add(stage.getName() + ":" + stage.getStatus());
    }
    assertTrue(stages.contains("preHook:ok"), String.valueOf(stages));
    assertTrue(stages.contains("preHook:skipped"), String.valueOf(stages));
    assertTrue(stages.contains("postHook:ok"), String.valueOf(stages));
    assertTrue(stages.contains("postHook:skipped"), String.valueOf(stages));
    // The pre hook wrote a request param; later request-param source and trace see it.
    assertEquals("yes", last.getRequestParams().get("flagFromHook"));
    assertEquals("yes", last.getRequestParams().get("copy"));
  }

  @Test
  @DisplayName("skipped hook condition is evaluated before params (non-coercible params ignored)")
  void execute_skippedHookDoesNotCoerceRequestParams() throws Exception {
    PipelineIrDocument doc = httpDoc("skipCoerceApp", "items");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr gated = hook(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    gated.setCondition("mode == run");
    PipelineHookParamIr numeric = new PipelineHookParamIr("count", "rawCount");
    numeric.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    numeric.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    gated.setParameters(List.of(numeric));
    hooks.setPre(List.of(gated));
    doc.findResource("items").setHooks(hooks);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteRequest req =
        PipelineExecuteRequest.ofParams(Map.of("mode", "skip", "rawCount", "not-a-number"));

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("items"), req);
    assertEquals("http-query", result.getOperation());
    assertTrue(
        result.getHookTrace().stream()
            .anyMatch(t -> t.contains("skipped (condition)")),
        String.valueOf(result.getHookTrace()));
  }

  @Test
  @DisplayName("pre hook FAIL policy aborts before adapter; trace records error")
  void execute_preHookFailAbortsBeforeAdapter() throws Exception {
    PipelineIrDocument doc = httpDoc("failPreApp", "items");
    doc.getApp().setTracingEnabled(true);
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr fail = hook(PSPipelineBuiltinExits.REF_FAIL);
    fail.setParameters(List.of(new PipelineHookParamIr("message", "boom")));
    hooks.setPre(List.of(fail));
    doc.findResource("items").setHooks(hooks);

    PSPipelineRequestTraceStore traceStore = new PSPipelineRequestTraceStore();
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql(),
            new PSPipelineHttpAdapter(),
            List.of(),
            List.of(),
            null,
            traceStore,
            null);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                runtime.execute(
                    doc, doc.findResource("items"), PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("pre lifecycle hook"), ex.getMessage());
    assertTrue(ex.getMessage().contains("sys_fail: boom"), ex.getMessage());
    PipelineRequestTrace last = runtime.getLastTrace("failPreApp");
    assertNotNull(last);
    assertTrue(last.getError() != null && last.getError().contains("sys_fail: boom"), last.getError());
  }

  @Test
  @DisplayName("CONTINUE policy records hook failure trace and continues execution")
  void execute_continuePolicyRecordsAndContinues() throws Exception {
    PipelineIrDocument doc = httpDoc("continueApp", "items");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr preFail = hook(PSPipelineBuiltinExits.REF_FAIL);
    preFail.setParameters(List.of(new PipelineHookParamIr("message", "soft-pre")));
    preFail.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    hooks.setPre(List.of(preFail));
    PipelineHookIr postFail = hook(PSPipelineBuiltinExits.REF_FAIL);
    postFail.setParameters(List.of(new PipelineHookParamIr("message", "soft-post")));
    postFail.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    hooks.setPost(List.of(postFail));
    doc.findResource("items").setHooks(hooks);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals("http-query", result.getOperation());
    assertEquals(2, result.getRowCount());
    List<String> trace = result.getHookTrace();
    assertTrue(
        trace.stream().anyMatch(t -> t.contains("pre:hook") && t.contains("error continued:")),
        String.valueOf(trace));
    assertTrue(
        trace.stream().anyMatch(t -> t.contains("post:hook") && t.contains("error continued:")),
        String.valueOf(trace));
  }

  @Test
  @DisplayName("post hook FAIL policy fails execute after adapter")
  void execute_postHookFailFailsPipeline() throws Exception {
    PipelineIrDocument doc = httpDoc("failPostApp", "items");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr postFail = hook(PSPipelineBuiltinExits.REF_FAIL);
    postFail.setParameters(List.of(new PipelineHookParamIr("message", "post-boom")));
    hooks.setPost(List.of(postFail));
    doc.findResource("items").setHooks(hooks);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            throwingSql());
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                runtime.execute(
                    doc, doc.findResource("items"), PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("post lifecycle hook"), ex.getMessage());
    assertTrue(ex.getMessage().contains("sys_fail: post-boom"), ex.getMessage());
  }

  @Test
  @DisplayName("hooks IR round-trips JSON and appears in present stage inventory")
  void ir_roundTripsHooksJsonAndInventory() throws Exception {
    PipelineIrDocument doc = httpDoc("jsonHooksApp", "items");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr hook = hook(PSPipelineBuiltinExits.REF_MARK_RESULT);
    hook.setName("marker");
    hook.setCondition("meta.adapterType == HTTP");
    hook.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    PipelineHookParamIr param = new PipelineHookParamIr("tag", "v");
    param.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    param.setValueType(PipelineHookParamIr.TYPE_STRING);
    hook.setParameters(List.of(param));
    hooks.setPost(List.of(hook));
    doc.findResource("items").setHooks(hooks);

    String json = PSPipelineIrJsonCodec.toJson(doc);
    PipelineIrDocument decoded = PSPipelineIrJsonCodec.fromJson(json);

    assertEquals(doc, decoded);
    PipelineResourceIr res = decoded.findResource("items");
    assertNotNull(res.getHooks());
    assertEquals(1, res.getHooks().getPost().size());
    assertEquals("marker", res.getHooks().getPost().get(0).getName());
    assertEquals("v", res.getHooks().getPost().get(0).getParameters().get(0).getValue());
    assertTrue(res.presentStageInventory().contains("hooks"));
  }

  private static PipelineHookIr hook(String ref) {
    PipelineHookIr hook = new PipelineHookIr();
    hook.setExtensionRef(ref);
    return hook;
  }

  private static PipelineIrDocument httpDoc(String app, String resource) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resource);
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    tank.setHttpMethod("GET");
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr sku = new MappingEntryIr();
    sku.setDocumentField("sku");
    sku.setBackend("sku");
    mapper.setMappings(List.of(sku));
    stages.setMapper(mapper);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static IPSPipelineSqlAdapter throwingSql() {
    return new IPSPipelineSqlAdapter() {
      @Override
      public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP hook tests");
      }

      @Override
      public int update(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP hook tests");
      }

      @Override
      public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
        throw new AssertionError("SQL adapter must not run for HTTP hook tests");
      }
    };
  }
}
