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
package com.percussion.rest.admintools;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/** One variant-set selection for conversion (#8176). */
@XmlRootElement(name = "VariantSelection")
@JsonRootName("VariantSelection")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A selected variant set to convert")
public class VariantSelection {

  private String name;
  private String newTemplateName;

  public VariantSelection() {}

  public VariantSelection(String name, String newTemplateName) {
    this.name = name;
    this.newTemplateName = newTemplateName;
  }

  @Schema(description = "Variant set name to convert")
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  @Schema(description = "Optional target template name; blank uses the computed default")
  public String getNewTemplateName() {
    return newTemplateName;
  }

  public void setNewTemplateName(String newTemplateName) {
    this.newTemplateName = newTemplateName;
  }
}
