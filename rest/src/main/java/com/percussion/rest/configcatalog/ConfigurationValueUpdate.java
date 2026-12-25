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

package com.percussion.rest.configcatalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Typed write request for one configuration catalog entry (#9062). The {@code value} is validated
 * against the catalog data type/rules server-side before any file write (invalid → 400).
 *
 * <p>Secret guardrail: for a secret entry, a blank value, {@code null}, or the mask {@code
 * ********} means "keep the stored secret" — the server never persists the mask as a real secret
 * and never echoes a secret back.
 */
@XmlRootElement(name = "ConfigurationValueUpdate")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Typed configuration value update (secret blank/mask keeps the stored secret)")
public class ConfigurationValueUpdate {

  private String value;

  public ConfigurationValueUpdate() {}

  public ConfigurationValueUpdate(String value) {
    this.value = value;
  }

  @Schema(
      description =
          "New typed value. For secret entries, blank or ******** keeps the stored secret.")
  public String getValue() {
    return value;
  }

  public void setValue(String value) {
    this.value = value;
  }
}
