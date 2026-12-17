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

/**
 * Native pipeline Java exit / lifecycle hook contract (parent #1690, HOK-01..HOK-06, FN-02).
 *
 * <p>Implementations are invoked by {@link IPSPipelineHookInvoker} with resolved named parameters
 * and may inspect/mutate the request parameters (pre hooks) or the execute result (post hooks).
 * Exits are referenced from pipeline IR by extension reference (class name or registered extension
 * definition) and run in configured order.
 */
@FunctionalInterface
public interface IPSPipelineLifecycleExit {

  /**
   * Execute this Java exit.
   *
   * @param invocation hook invocation context (phase, parameters, request/result), never null
   * @throws PSPipelineIrException when the exit fails; the hook's {@code onError} policy decides
   *     whether the pipeline fails or continues
   */
  void execute(PipelineHookInvocation invocation) throws PSPipelineIrException;
}
