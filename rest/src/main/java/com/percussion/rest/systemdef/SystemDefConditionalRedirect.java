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

package com.percussion.rest.systemdef;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Conditional application-flow redirect on a command handler (CD-16). GET returns {@code href}
 * and the condition rule clauses. PUT replaces a handler's conditionals when its {@code
 * conditionals} list is present (order preserved); omitting {@code conditionals} on a handler
 * preserves stored conditionals unchanged.
 */
@XmlRootElement(name = "SystemDefConditionalRedirect")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Conditional system-def application-flow redirect")
public class SystemDefConditionalRedirect {

  @Schema(
      description =
          "Redirect href: relative CMS app path (../sys_*|rx_* /….html|xml|jsp) or empty")
  private String href;

  @Schema(description = "Condition rule clauses joined by AND/OR. Required on PUT.")
  private List<SystemDefCondition> conditions;

  public SystemDefConditionalRedirect() {}

  public String getHref() {
    return href;
  }

  public void setHref(String href) {
    this.href = href;
  }

  public List<SystemDefCondition> getConditions() {
    return conditions;
  }

  public void setConditions(List<SystemDefCondition> conditions) {
    this.conditions = conditions != null ? conditions : new ArrayList<>();
  }
}
