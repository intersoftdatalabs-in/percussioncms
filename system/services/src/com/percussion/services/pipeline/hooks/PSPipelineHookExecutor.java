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

package com.percussion.services.pipeline.hooks;

import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineHookIr;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;

/**
 * Executes ordered IR lifecycle hooks for a pipeline resource (parent #1690, HOK-01..HOK-06,
 * CND-03): resolves named parameters, evaluates optional conditions, invokes the configured exit,
 * records ordered hook trace entries, and applies {@code FAIL} vs {@code CONTINUE} error policy.
 */
public final class PSPipelineHookExecutor {

  /** Optional timed-stage sink for request tracing (null when tracing is disabled). */
  @FunctionalInterface
  public interface StageSink {
    void stage(String name, String status, String detail);
  }

  private record HookRunContext(
      String phase, PipelineHookContext context, PipelineExecuteResult result, StageSink sink) {}

  private final IPSPipelineHookInvoker invoker;

  public PSPipelineHookExecutor() {
    this(new PSPipelineDefaultHookInvoker());
  }

  public PSPipelineHookExecutor(IPSPipelineHookInvoker invoker) {
    this.invoker = invoker != null ? invoker : new PSPipelineDefaultHookInvoker();
  }

  /** Execute ordered pre hooks before the backend adapter. */
  public void runPre(List<PipelineHookIr> hooks, PipelineHookContext ctx, StageSink sink)
      throws PSPipelineIrException {
    runPhase(PipelineHookInvocation.PHASE_PRE, hooks, ctx, null, sink);
  }

  /** Execute ordered post hooks after the adapter and result shaping. */
  public void runPost(
      List<PipelineHookIr> hooks,
      PipelineHookContext ctx,
      PipelineExecuteResult result,
      StageSink sink)
      throws PSPipelineIrException {
    runPhase(PipelineHookInvocation.PHASE_POST, hooks, ctx, result, sink);
  }

  void runPhase(
      String phase,
      List<PipelineHookIr> hooks,
      PipelineHookContext ctx,
      PipelineExecuteResult result,
      StageSink sink)
      throws PSPipelineIrException {
    if (hooks == null || hooks.isEmpty()) {
      return;
    }
    HookRunContext run = new HookRunContext(phase, ctx, result, sink);
    for (PipelineHookIr hook : hooks) {
      runOne(run, hook);
    }
  }

  private void runOne(HookRunContext run, PipelineHookIr hook) throws PSPipelineIrException {
    if (hook == null) {
      throw new PSPipelineIrException("Pipeline " + run.phase() + " hook entry must not be null");
    }
    String ref = hook.getExtensionRef() != null ? hook.getExtensionRef().trim() : "";
    String label = hookLabel(hook, ref);
    try {
      executeHook(run, hook, ref, label);
    } catch (Exception e) {
      handleHookFailure(run, hook, label, e);
    }
  }

  private void executeHook(HookRunContext run, PipelineHookIr hook, String ref, String label)
      throws PSPipelineIrException {
    if (ref.isEmpty()) {
      throw new PSPipelineIrException("Pipeline hook extensionRef is required");
    }
    // Evaluate the condition before resolving parameters so a skipped hook never fails on
    // non-coercible request-param values that only apply to the unselected branch.
    if (!conditionMatches(hook, run)) {
      recordOutcome(run, label, "skipped (condition)", "skipped");
      return;
    }
    Map<String, Object> resolved =
        PSPipelineHookParameterResolver.resolve(
            hook.getParameters(), requestParams(run.context()), request(run.context()));
    invoker.invoke(
        new PipelineHookInvocation(run.phase(), hook, resolved, run.context(), run.result()));
    recordOutcome(run, label, "ok", "ok");
  }

  private static boolean conditionMatches(PipelineHookIr hook, HookRunContext run)
      throws PSPipelineIrException {
    try {
      Map<String, Object> meta =
          run.result() != null && run.result().getMeta() != null ? run.result().getMeta() : null;
      return PSPipelineHookCondition.matches(
          hook.getCondition(), requestParams(run.context()), meta, request(run.context()));
    } catch (IllegalArgumentException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Invalid hook condition";
      throw new PSPipelineIrException(msg, e);
    }
  }

  private static void recordOutcome(
      HookRunContext run, String label, String outcome, String stageStatus) {
    if (run.context() != null) {
      run.context().addTrace(run.phase() + ":hook " + label + " " + outcome);
    }
    if (run.sink() != null) {
      run.sink().stage(run.phase() + "Hook", stageStatus, label);
    }
  }

  private void handleHookFailure(HookRunContext run, PipelineHookIr hook, String label, Exception e)
      throws PSPipelineIrException {
    String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
    if (hook.isContinueOnError()) {
      recordOutcome(run, label, "error continued: " + msg, "continued");
      return;
    }
    recordOutcome(run, label, "failed: " + msg, "error");
    String detail = "Pipeline " + run.phase() + " lifecycle hook '" + label + "' failed: " + msg;
    throw new PSPipelineIrException(detail, e);
  }

  private static Map<String, Object> requestParams(PipelineHookContext ctx) {
    if (ctx == null) {
      return Map.of();
    }
    PipelineExecuteRequest request = ctx.getRequest();
    if (request == null || request.getParams() == null) {
      return Map.of();
    }
    return request.getParams();
  }

  private static PipelineExecuteRequest request(PipelineHookContext ctx) {
    return ctx != null ? ctx.getRequest() : null;
  }

  private static String hookLabel(PipelineHookIr hook, String ref) {
    String base = ref.isEmpty() ? "(unnamed)" : ref;
    if (StringUtils.isNotBlank(hook.getName())) {
      return hook.getName().trim() + " (" + base + ")";
    }
    return base;
  }
}
