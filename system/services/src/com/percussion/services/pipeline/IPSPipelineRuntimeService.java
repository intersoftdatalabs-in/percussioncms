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

import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;

/**
 * Execute a saved (or in-memory) pipeline IR resource against a SQL adapter with JSON-oriented
 * request/response.
 *
 * <p>Clean IR boundary for Slice A runtime — does <strong>not</strong> call classic {@code
 * PSQueryHandler} / {@code PSUpdateHandler}.
 */
public interface IPSPipelineRuntimeService {

  /**
   * Load native IR by application name and execute the named resource.
   *
   * @param appName native IR application name
   * @param resourceName resource within the document
   * @param request JSON request values (params / rows); never {@code null}
   */
  PipelineExecuteResult execute(String appName, String resourceName, PipelineExecuteRequest request)
      throws PSPipelineIrException;

  /**
   * Execute a resource from an already-loaded IR document (tests / in-process callers).
   *
   * @param document never {@code null}
   * @param resource never {@code null}; must belong to {@code document}
   * @param request never {@code null}
   */
  PipelineExecuteResult execute(
      PipelineIrDocument document, PipelineResourceIr resource, PipelineExecuteRequest request)
      throws PSPipelineIrException;

  /**
   * Retrieve fixture bytes for a native BINARY resource. Missing or empty fixtures fail closed
   * (no invented content).
   *
   * @param appName native IR application name
   * @param resourceName resource within the document
   */
  PipelineBinaryPayload retrieveBinary(String appName, String resourceName)
      throws PSPipelineIrException;

  /**
   * Retrieve fixture bytes for a native BINARY resource, enforcing the application activation,
   * ACL, and encryptor gates with the supplied trusted request context (APP-06 / APP-09).
   *
   * <p>Defaults to the 2-arg method for adapters that do not override the security gate.
   *
   * @param appName native IR application name
   * @param resourceName resource within the document
   * @param request trusted execute request context; {@code null} treated as empty
   */
  default PipelineBinaryPayload retrieveBinary(
      String appName, String resourceName, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    return retrieveBinary(appName, resourceName);
  }

  /**
   * Last fail-closed request trace for a native application after execute with tracing enabled.
   *
   * @param appName native IR application name
   * @return last trace, or {@code null} when none
   */
  PipelineRequestTrace getLastTrace(String appName);

  /**
   * Drop the last-trace snapshot for an application (tracing disabled / fail-closed).
   *
   * @param appName native IR application name
   */
  void clearLastTrace(String appName);

  /**
   * Last structured notifier delivery for a native application (parent #1690 §5.11), recorded on
   * execute success/error when the application configures a notifier and a dispatcher is wired.
   *
   * @param appName native IR application name
   * @return last delivery, or {@code null} when none
   */
  default PipelineNotifierDelivery getLastNotifierDelivery(String appName) {
    return null;
  }
}
