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

package com.percussion.rest.templates;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Copy body for one assembly template (#8547, parent #1690).
 *
 * <p>{@code name} is the new template name. The copy carries the source template's design fields
 * (including legacy variant {@code assemblyUrl} / {@code styleSheet}), source, bindings, slots,
 * and content-type associations; associated sites are not copied. Jackson root wrap is {@code
 * TemplateCopy}.
 */
@XmlRootElement(name = "TemplateCopy")
@JsonRootName("TemplateCopy")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Template copy body (new template name only)")
public class TemplateCopyRequest {

  @Schema(
      required = true,
      description =
          "New template name (unique; starts with a letter; letters, digits, '.', '_' or '-'"
              + " only; no spaces; blank is rejected)")
  private String name;

  public TemplateCopyRequest() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }
}
