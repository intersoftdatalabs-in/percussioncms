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
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Built-in native pipeline lifecycle exits usable without a server extension deployment
 * (parent #1690).
 *
 * <ul>
 *   <li>{@link #REF_SET_REQUEST_PARAM} ({@code pre}): writes each named parameter into the
 *       execute request parameters (Value system bridge for downstream stages).
 *   <li>{@link #REF_MARK_RESULT} ({@code post}): writes each named parameter into result metadata
 *       under {@code hook.<name>}.
 *   <li>{@link #REF_FAIL}: always throws with the {@code message} parameter (or a default), used
 *       to verify FAIL vs CONTINUE error policy.
 * </ul>
 */
public final class PSPipelineBuiltinExits {

  public static final String REF_SET_REQUEST_PARAM = "builtin/pipeline/sys_setRequestParam";
  public static final String REF_MARK_RESULT = "builtin/pipeline/sys_markResult";
  public static final String REF_FAIL = "builtin/pipeline/sys_fail";

  private PSPipelineBuiltinExits() {}

  /** @return immutable map of built-in exit refs to implementations */
  public static Map<String, IPSPipelineLifecycleExit> builtins() {
    Map<String, IPSPipelineLifecycleExit> map = new LinkedHashMap<>();
    map.put(REF_SET_REQUEST_PARAM, PSPipelineBuiltinExits::setRequestParam);
    map.put(REF_MARK_RESULT, PSPipelineBuiltinExits::markResult);
    map.put(REF_FAIL, PSPipelineBuiltinExits::fail);
    return Collections.unmodifiableMap(map);
  }

  private static void setRequestParam(PipelineHookInvocation invocation)
      throws PSPipelineIrException {
    if (!invocation.isPre()) {
      throw new PSPipelineIrException(REF_SET_REQUEST_PARAM + " supports pre hooks only");
    }
    PipelineExecuteRequest request = invocation.getRequest();
    if (request == null || request.getParams() == null) {
      throw new PSPipelineIrException(REF_SET_REQUEST_PARAM + " requires request parameters");
    }
    Map<String, Object> params = request.getParams();
    StringBuilder names = new StringBuilder();
    for (Map.Entry<String, Object> e : invocation.getParameters().entrySet()) {
      params.put(e.getKey(), e.getValue());
      appendName(names, e.getKey());
    }
    if (invocation.getContext() != null) {
      invocation
          .getContext()
          .addTrace("pre:builtin " + REF_SET_REQUEST_PARAM + " set [" + names + "]");
    }
  }

  private static void markResult(PipelineHookInvocation invocation) throws PSPipelineIrException {
    if (!invocation.isPost()) {
      throw new PSPipelineIrException(REF_MARK_RESULT + " supports post hooks only");
    }
    PipelineExecuteResult result = invocation.getResult();
    if (result == null) {
      throw new PSPipelineIrException(REF_MARK_RESULT + " requires an execute result");
    }
    StringBuilder names = new StringBuilder();
    for (Map.Entry<String, Object> e : invocation.getParameters().entrySet()) {
      result.getMeta().put("hook." + e.getKey(), e.getValue());
      appendName(names, e.getKey());
    }
    if (invocation.getContext() != null) {
      invocation
          .getContext()
          .addTrace("post:builtin " + REF_MARK_RESULT + " mark [" + names + "]");
    }
  }

  private static void fail(PipelineHookInvocation invocation) throws PSPipelineIrException {
    Object message = invocation.getParameters().get("message");
    String detail =
        message != null && !String.valueOf(message).isBlank()
            ? String.valueOf(message)
            : "built-in fail exit";
    throw new PSPipelineIrException(REF_FAIL + ": " + detail);
  }

  private static void appendName(StringBuilder names, String name) {
    if (names.length() > 0) {
      names.append(",");
    }
    names.append(name);
  }
}
