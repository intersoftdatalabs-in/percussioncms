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

package com.percussion.services.pipeline.model;

import java.util.Locale;
import java.util.Objects;

/**
 * One named parameter passed into a pipeline lifecycle hook (parent #1690, HOK-03, #8552).
 *
 * <p>{@code source} selects where the value comes from: {@link #SOURCE_LITERAL} uses {@code
 * value} as a typed literal, {@link #SOURCE_REQUEST_PARAM} resolves the request parameter named
 * by {@code value} at execution time, and the server-trusted Value-system sources resolve from
 * the execute request's trusted context maps — {@link #SOURCE_USER_CONTEXT} ({@code name},
 * {@code email}, {@code roles}, …), {@link #SOURCE_HEADER} (request headers, CGI {@code HTTP_*}
 * names accepted), {@link #SOURCE_COOKIE} (request cookies), and {@link #SOURCE_CMS_ITEM_STATUS}
 * ({@code TABLE.COLUMN} over {@code CONTENTSTATUS}/{@code WORKFLOWAPPS}/{@code STATES}). {@code
 * valueType} coerces the resolved value: {@code STRING} (default), {@code NUMBER}, {@code
 * BOOLEAN}, or {@code DATE} (ISO date/date-time to {@code java.sql.Timestamp}).
 */
public class PipelineHookParamIr {

  public static final String SOURCE_LITERAL = "LITERAL";
  public static final String SOURCE_REQUEST_PARAM = "REQUEST_PARAM";
  public static final String SOURCE_USER_CONTEXT = "USER_CONTEXT";
  public static final String SOURCE_HEADER = "HEADER";
  public static final String SOURCE_COOKIE = "COOKIE";
  public static final String SOURCE_CMS_ITEM_STATUS = "CMS_ITEM_STATUS";

  public static final String TYPE_STRING = "STRING";
  public static final String TYPE_NUMBER = "NUMBER";
  public static final String TYPE_BOOLEAN = "BOOLEAN";
  public static final String TYPE_DATE = "DATE";

  private String name;
  private String value;
  private String source = SOURCE_LITERAL;
  private String valueType = TYPE_STRING;

  public PipelineHookParamIr() {}

  public PipelineHookParamIr(String name, String value) {
    this.name = name;
    this.value = value;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getValue() {
    return value;
  }

  public void setValue(String value) {
    this.value = value;
  }

  public String getSource() {
    return source;
  }

  public void setSource(String source) {
    this.source = source;
  }

  public String getValueType() {
    return valueType;
  }

  public void setValueType(String valueType) {
    this.valueType = valueType;
  }

  /** Normalized source; blank defaults to {@link #SOURCE_LITERAL}. */
  public String resolvedSource() {
    if (source == null || source.isBlank()) {
      return SOURCE_LITERAL;
    }
    return source.trim().toUpperCase(Locale.ROOT);
  }

  /** Normalized value type; blank defaults to {@link #TYPE_STRING}. */
  public String resolvedValueType() {
    if (valueType == null || valueType.isBlank()) {
      return TYPE_STRING;
    }
    return valueType.trim().toUpperCase(Locale.ROOT);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineHookParamIr that)) {
      return false;
    }
    return Objects.equals(name, that.name)
        && Objects.equals(value, that.value)
        && Objects.equals(source, that.source)
        && Objects.equals(valueType, that.valueType);
  }

  @Override
  public int hashCode() {
    return Objects.hash(name, value, source, valueType);
  }
}
