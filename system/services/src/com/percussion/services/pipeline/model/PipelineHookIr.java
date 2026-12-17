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

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;

/**
 * One ordered pipeline lifecycle hook / Java exit entry (parent #1690, HOK-01..HOK-06, CND-03,
 * FN-02).
 *
 * <p>Pre hooks fire before the backend adapter; post hooks fire after the adapter and result
 * shaping. Each hook names an extension reference, carries ordered named parameters, may declare
 * a condition expression ({@link #getCondition()}), and declares an error policy: {@link
 * #ON_ERROR_FAIL} (default, fail the pipeline) or {@link #ON_ERROR_CONTINUE} (record the failure
 * in the hook trace and continue).
 */
public class PipelineHookIr {

  public static final String ON_ERROR_FAIL = "FAIL";
  public static final String ON_ERROR_CONTINUE = "CONTINUE";

  /** Optional display label; the extension reference is authoritative when blank. */
  private String name;

  /** Extension reference (classic FQN, native Java exit class, or built-in exit id). */
  private String extensionRef;

  private List<PipelineHookParamIr> parameters = new ArrayList<>();
  private String condition;
  private String onError = ON_ERROR_FAIL;

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getExtensionRef() {
    return extensionRef;
  }

  public void setExtensionRef(String extensionRef) {
    this.extensionRef = extensionRef;
  }

  public List<PipelineHookParamIr> getParameters() {
    return parameters;
  }

  public void setParameters(List<PipelineHookParamIr> parameters) {
    this.parameters = parameters != null ? parameters : new ArrayList<>();
  }

  public String getCondition() {
    return condition;
  }

  public void setCondition(String condition) {
    this.condition = condition;
  }

  public String getOnError() {
    return onError;
  }

  public void setOnError(String onError) {
    this.onError = onError;
  }

  /** Normalized error policy; blank defaults to {@link #ON_ERROR_FAIL}. */
  public String resolvedOnError() {
    if (StringUtils.isBlank(onError)) {
      return ON_ERROR_FAIL;
    }
    return onError.trim().toUpperCase(Locale.ROOT);
  }

  /** True when hook failures are recorded and execution continues. */
  public boolean isContinueOnError() {
    return ON_ERROR_CONTINUE.equals(resolvedOnError());
  }

  /** True when the hook carries an extension reference. */
  public boolean isPresent() {
    return StringUtils.isNotBlank(extensionRef);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineHookIr that)) {
      return false;
    }
    return Objects.equals(name, that.name)
        && Objects.equals(extensionRef, that.extensionRef)
        && Objects.equals(parameters, that.parameters)
        && Objects.equals(condition, that.condition)
        && Objects.equals(onError, that.onError);
  }

  @Override
  public int hashCode() {
    return Objects.hash(name, extensionRef, parameters, condition, onError);
  }
}
