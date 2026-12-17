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

package com.percussion.services.pipeline.hooks;

import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineHookIr;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * One resolved pipeline hook invocation passed to {@link IPSPipelineLifecycleExit} (parent #1690).
 */
public class PipelineHookInvocation {

  public static final String PHASE_PRE = "pre";
  public static final String PHASE_POST = "post";

  private final String phase;
  private final PipelineHookIr hook;
  private final Map<String, Object> parameters;
  private final PipelineHookContext context;
  private final PipelineExecuteResult result;

  public PipelineHookInvocation(
      String phase,
      PipelineHookIr hook,
      Map<String, Object> parameters,
      PipelineHookContext context,
      PipelineExecuteResult result) {
    this.phase = phase;
    this.hook = hook;
    this.parameters =
        parameters != null
            ? Collections.unmodifiableMap(new LinkedHashMap<>(parameters))
            : Collections.emptyMap();
    this.context = context;
    this.result = result;
  }

  public String getPhase() {
    return phase;
  }

  public PipelineHookIr getHook() {
    return hook;
  }

  public Map<String, Object> getParameters() {
    return parameters;
  }

  public PipelineHookContext getContext() {
    return context;
  }

  /** Post-execute result, or {@code null} for pre hooks. */
  public PipelineExecuteResult getResult() {
    return result;
  }

  public boolean isPre() {
    return PHASE_PRE.equals(phase);
  }

  public boolean isPost() {
    return PHASE_POST.equals(phase);
  }

  /** Execute request parameters (Value system surface) when context is present. */
  public PipelineExecuteRequest getRequest() {
    return context != null ? context.getRequest() : null;
  }
}
