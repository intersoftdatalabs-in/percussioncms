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
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Fail-closed validation for persisted/native pipeline lifecycle hooks (parent #1690).
 *
 * <p>Rejects blank or unsafe extension references, unknown error policies, malformed condition
 * expressions, duplicate parameter names, unknown parameter sources/types, and invalid
 * numeric/boolean literals before anything is persisted or executed.
 */
public final class PSPipelineHooksValidator {

  public static final int MAX_HOOKS_PER_PHASE = 100;
  public static final int MAX_PARAMS_PER_HOOK = 100;

  private static final int MAX_REF_LEN = 255;
  private static final int MAX_NAME_LEN = 120;
  private static final int MAX_CONDITION_LEN = 500;
  private static final int MAX_PARAM_VALUE_LEN = 4000;

  private static final Pattern EXTENSION_REF =
      Pattern.compile("[A-Za-z_][A-Za-z0-9_$.-]*(?:/[A-Za-z_][A-Za-z0-9_$.-]*)*");
  private static final Pattern PARAM_NAME = Pattern.compile("[A-Za-z_][A-Za-z0-9_.-]*");

  private PSPipelineHooksValidator() {}

  /**
   * Validate the whole hook configuration.
   *
   * @param hooks hooks model, may be null (treated as empty)
   * @throws PSPipelineIrException when any hook is invalid
   */
  public static void validate(PipelineHooksIr hooks) throws PSPipelineIrException {
    if (hooks == null) {
      return;
    }
    validatePhase("pre", hooks.getPre());
    validatePhase("post", hooks.getPost());
  }

  private static void validatePhase(String phase, List<PipelineHookIr> hooks)
      throws PSPipelineIrException {
    if (hooks == null) {
      return;
    }
    if (hooks.size() > MAX_HOOKS_PER_PHASE) {
      throw new PSPipelineIrException(
          "Pipeline " + phase + " hooks exceed maximum of " + MAX_HOOKS_PER_PHASE);
    }
    for (int i = 0; i < hooks.size(); i++) {
      validateHook(phase + "[" + i + "]", hooks.get(i));
    }
  }

  /**
   * Validate one hook entry.
   *
   * @param path diagnostic label (e.g. {@code pre[0]})
   * @param hook hook, must not be null
   * @throws PSPipelineIrException when invalid
   */
  public static void validateHook(String path, PipelineHookIr hook) throws PSPipelineIrException {
    if (hook == null) {
      throw new PSPipelineIrException("Pipeline hook " + path + " must not be null");
    }
    if (StringUtils.isBlank(hook.getExtensionRef())) {
      throw new PSPipelineIrException("Pipeline hook " + path + " requires an extensionRef");
    }
    String ref = hook.getExtensionRef().trim();
    if (ref.length() > MAX_REF_LEN || !EXTENSION_REF.matcher(ref).matches() || ref.contains("..")) {
      throw new PSPipelineIrException(
          "Pipeline hook " + path + " has an invalid extensionRef: " + ref);
    }
    if (hook.getName() != null && hook.getName().trim().length() > MAX_NAME_LEN) {
      throw new PSPipelineIrException(
          "Pipeline hook " + path + " name exceeds " + MAX_NAME_LEN + " characters");
    }
    String policy = hook.resolvedOnError();
    if (!PipelineHookIr.ON_ERROR_FAIL.equals(policy)
        && !PipelineHookIr.ON_ERROR_CONTINUE.equals(policy)) {
      throw new PSPipelineIrException(
          "Pipeline hook " + path + " has unsupported onError '" + hook.getOnError()
              + "' (expected FAIL or CONTINUE)");
    }
    String condition = hook.getCondition();
    if (condition != null) {
      if (condition.trim().length() > MAX_CONDITION_LEN) {
        throw new PSPipelineIrException(
            "Pipeline hook " + path + " condition exceeds " + MAX_CONDITION_LEN + " characters");
      }
      try {
        PSPipelineHookCondition.validate(condition);
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Pipeline hook " + path + " condition invalid: " + e.getMessage(), e);
      }
    }
    validateParameters(path, hook.getParameters());
  }

  private static void validateParameters(String path, List<PipelineHookParamIr> params)
      throws PSPipelineIrException {
    if (params == null) {
      return;
    }
    if (params.size() > MAX_PARAMS_PER_HOOK) {
      throw new PSPipelineIrException(
          "Pipeline hook " + path + " parameters exceed " + MAX_PARAMS_PER_HOOK);
    }
    Set<String> names = new HashSet<>();
    for (int i = 0; i < params.size(); i++) {
      validateParameter(path, i, params.get(i), names);
    }
  }

  private static void validateParameter(
      String path, int index, PipelineHookParamIr param, Set<String> names)
      throws PSPipelineIrException {
    String pPath = path + ".parameters[" + index + "]";
    if (param == null) {
      throw new PSPipelineIrException("Pipeline hook " + pPath + " must not be null");
    }
    String name = param.getName() != null ? param.getName().trim() : "";
    validateParameterName(pPath, path, param, name, names);
    String source = param.resolvedSource();
    validateSource(pPath, param, source);
    String type = param.resolvedValueType();
    validateValueType(pPath, param, type);
    String value = param.getValue();
    if (value != null && value.length() > MAX_PARAM_VALUE_LEN) {
      throw new PSPipelineIrException(
          "Pipeline hook " + pPath + " value exceeds " + MAX_PARAM_VALUE_LEN + " characters");
    }
    validateParameterValue(pPath, name, source, type, value);
  }

  private static void validateParameterName(
      String pPath, String path, PipelineHookParamIr param, String name, Set<String> names)
      throws PSPipelineIrException {
    if (name.isEmpty() || name.length() > MAX_NAME_LEN || !PARAM_NAME.matcher(name).matches()) {
      throw new PSPipelineIrException(
          "Pipeline hook " + pPath + " has an invalid parameter name: '" + param.getName() + "'");
    }
    if (!names.add(name)) {
      throw new PSPipelineIrException(
          "Pipeline hook " + path + " has duplicate parameter name: " + name);
    }
  }

  private static void validateSource(String pPath, PipelineHookParamIr param, String source)
      throws PSPipelineIrException {
    if (!PipelineHookParamIr.SOURCE_LITERAL.equals(source)
        && !PipelineHookParamIr.SOURCE_REQUEST_PARAM.equals(source)
        && !PipelineHookParamIr.SOURCE_USER_CONTEXT.equals(source)
        && !PipelineHookParamIr.SOURCE_HEADER.equals(source)
        && !PipelineHookParamIr.SOURCE_COOKIE.equals(source)
        && !PipelineHookParamIr.SOURCE_CMS_ITEM_STATUS.equals(source)) {
      throw new PSPipelineIrException(
          "Pipeline hook " + pPath + " has unsupported source: " + param.getSource());
    }
  }

  private static void validateValueType(String pPath, PipelineHookParamIr param, String type)
      throws PSPipelineIrException {
    if (!PipelineHookParamIr.TYPE_STRING.equals(type)
        && !PipelineHookParamIr.TYPE_NUMBER.equals(type)
        && !PipelineHookParamIr.TYPE_BOOLEAN.equals(type)
        && !PipelineHookParamIr.TYPE_DATE.equals(type)) {
      throw new PSPipelineIrException(
          "Pipeline hook " + pPath + " has unsupported valueType: " + param.getValueType());
    }
  }

  private static void validateParameterValue(
      String pPath, String name, String source, String type, String value)
      throws PSPipelineIrException {
    if (PipelineHookParamIr.SOURCE_REQUEST_PARAM.equals(source)) {
      if (StringUtils.isBlank(value)) {
        throw new PSPipelineIrException(
            "Pipeline hook " + pPath + " request-param source requires a parameter name");
      }
      return;
    }
    if (PipelineHookParamIr.SOURCE_USER_CONTEXT.equals(source)
        || PipelineHookParamIr.SOURCE_HEADER.equals(source)
        || PipelineHookParamIr.SOURCE_COOKIE.equals(source)
        || PipelineHookParamIr.SOURCE_CMS_ITEM_STATUS.equals(source)) {
      if (StringUtils.isBlank(value)) {
        throw new PSPipelineIrException(
            "Pipeline hook " + pPath + " " + source + " source requires a parameter name");
      }
      if (PipelineHookParamIr.SOURCE_CMS_ITEM_STATUS.equals(source)
          && !com.percussion.services.pipeline.PSPipelineValueCoercion
              .isSupportedCmsItemStatus(value.trim())) {
        throw new PSPipelineIrException(
            "Pipeline hook " + pPath
                + " CMS_ITEM_STATUS source requires TABLE.COLUMN over CONTENTSTATUS,"
                + " WORKFLOWAPPS, or STATES");
      }
      return;
    }
    try {
      PSPipelineHookParameterResolver.coerceLiteral(value, type, name);
    } catch (PSPipelineIrException e) {
      throw new PSPipelineIrException("Pipeline hook " + pPath + ": " + e.getMessage(), e);
    }
  }
}
