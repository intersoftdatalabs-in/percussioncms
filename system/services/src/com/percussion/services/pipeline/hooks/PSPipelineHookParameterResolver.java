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
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;

/**
 * Resolves ordered named hook parameters into typed values (parent #1690, HOK-03).
 *
 * <p>Literal sources are coerced by {@code valueType} ({@code STRING}, {@code NUMBER},
 * {@code BOOLEAN}). Request-parameter sources pull the named value from the execute request;
 * existing typed values pass through, while string values coerce by {@code valueType}. Missing
 * request parameters resolve to {@code null} (no invented value).
 */
public final class PSPipelineHookParameterResolver {

  private PSPipelineHookParameterResolver() {}

  /**
   * Resolve hook parameters against request parameters.
   *
   * @param parameters ordered hook parameters, may be null
   * @param requestParams execute request parameters, may be null
   * @return unmodifiable ordered map of resolved values, never null
   * @throws PSPipelineIrException when a name is invalid/duplicate or a value cannot be coerced
   */
  public static Map<String, Object> resolve(
      List<PipelineHookParamIr> parameters, Map<String, Object> requestParams)
      throws PSPipelineIrException {
    if (parameters == null || parameters.isEmpty()) {
      return Collections.emptyMap();
    }
    Map<String, Object> out = new LinkedHashMap<>();
    for (PipelineHookParamIr param : parameters) {
      if (param == null) {
        throw new PSPipelineIrException("Hook parameter entry must not be null");
      }
      String name = param.getName() != null ? param.getName().trim() : "";
      if (name.isEmpty()) {
        throw new PSPipelineIrException("Hook parameter name is required");
      }
      if (out.containsKey(name)) {
        throw new PSPipelineIrException("Duplicate hook parameter name: " + name);
      }
      out.put(name, resolveOne(name, param, requestParams));
    }
    return Collections.unmodifiableMap(out);
  }

  private static Object resolveOne(
      String name, PipelineHookParamIr param, Map<String, Object> requestParams)
      throws PSPipelineIrException {
    String source = param.resolvedSource();
    if (PipelineHookParamIr.SOURCE_REQUEST_PARAM.equals(source)) {
      String requestKey = param.getValue() != null ? param.getValue().trim() : "";
      if (requestKey.isEmpty()) {
        throw new PSPipelineIrException(
            "Hook parameter '" + name + "' request-param source requires a parameter name");
      }
      Object raw = requestParams != null ? requestParams.get(requestKey) : null;
      return coerceValue(raw, param.resolvedValueType(), name);
    }
    if (PipelineHookParamIr.SOURCE_LITERAL.equals(source)) {
      return coerceLiteral(param.getValue(), param.resolvedValueType(), name);
    }
    throw new PSPipelineIrException(
        "Unsupported hook parameter source '" + param.getSource() + "' for '" + name + "'");
  }

  /**
   * Coerce a literal string by declared value type.
   *
   * @param raw literal text, may be null
   * @param valueType normalized value type
   * @param name parameter name for diagnostics
   * @return coerced value
   * @throws PSPipelineIrException when numeric/boolean parsing fails
   */
  public static Object coerceLiteral(String raw, String valueType, String name)
      throws PSPipelineIrException {
    String type =
        StringUtils.isBlank(valueType) ? "STRING" : valueType.trim().toUpperCase(Locale.ROOT);
    if ("STRING".equals(type)) {
      return raw != null ? raw : "";
    }
    // A null literal is treated like blank text so NUMBER/BOOLEAN validation fails closed.
    return coerceValue(raw != null ? raw : "", type, name);
  }

  private static Object coerceValue(Object raw, String valueType, String name)
      throws PSPipelineIrException {
    String type =
        StringUtils.isBlank(valueType) ? "STRING" : valueType.trim().toUpperCase(Locale.ROOT);
    boolean number = "NUMBER".equals(type);
    boolean bool = "BOOLEAN".equals(type);
    if (!"STRING".equals(type) && !number && !bool) {
      throw new PSPipelineIrException(
          "Unsupported hook parameter valueType '"
              + valueType
              + "' for '"
              + Objects.toString(name)
              + "'");
    }
    if (raw == null) {
      return null;
    }
    if ("STRING".equals(type)) {
      return String.valueOf(raw);
    }
    return number ? coerceNumber(raw, name) : coerceBoolean(raw, name);
  }

  private static Object coerceNumber(Object raw, String name) throws PSPipelineIrException {
    if (raw instanceof Number n) {
      return n;
    }
    String s = String.valueOf(raw).trim();
    if (s.isEmpty()) {
      throw new PSPipelineIrException(
          "Hook parameter '" + name + "' NUMBER value must not be blank");
    }
    try {
      return Long.valueOf(s);
    } catch (NumberFormatException ignored) {
      // try decimal below
    }
    try {
      double d = Double.parseDouble(s);
      if (!Double.isFinite(d)) {
        throw new NumberFormatException("non-finite number");
      }
      return d;
    } catch (NumberFormatException e) {
      throw new PSPipelineIrException(
          "Hook parameter '" + name + "' NUMBER value is not numeric: " + s, e);
    }
  }

  private static Object coerceBoolean(Object raw, String name) throws PSPipelineIrException {
    if (raw instanceof Boolean b) {
      return b;
    }
    String s = String.valueOf(raw).trim();
    if ("true".equalsIgnoreCase(s)) {
      return Boolean.TRUE;
    }
    if ("false".equalsIgnoreCase(s)) {
      return Boolean.FALSE;
    }
    throw new PSPipelineIrException(
        "Hook parameter '" + name + "' BOOLEAN value must be true or false: " + s);
  }
}
