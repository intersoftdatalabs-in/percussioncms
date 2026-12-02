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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Test-invoke response for one native pipeline resource (Slice C part 2, parent #1690): the
 * execute result (response viewer), the last request trace when tracing is enabled, and the trace
 * link ({@code traceUri}) the UI renders next to the result.
 *
 * <p>{@code @JsonRootName} (not {@code @XmlRootElement}) keeps the response with the Jackson
 * provider: JAXB cannot bind the nested {@code List<Map>} rows shape.
 */
@JsonRootName("PipelineTestInvokeResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Test-invoke execute result with trace link")
public class PipelineTestInvokeResult {

  private PipelineExecuteResult result;
  private PipelineRequestTrace trace;
  /** Relative trace link (GET …/lastTrace) the UI renders next to the response. */
  private String traceUri;

  public PipelineExecuteResult getResult() {
    return result;
  }

  public void setResult(PipelineExecuteResult result) {
    this.result = result;
  }

  public PipelineRequestTrace getTrace() {
    return trace;
  }

  public void setTrace(PipelineRequestTrace trace) {
    this.trace = trace;
  }

  public String getTraceUri() {
    return traceUri;
  }

  public void setTraceUri(String traceUri) {
    this.traceUri = traceUri;
  }
}
