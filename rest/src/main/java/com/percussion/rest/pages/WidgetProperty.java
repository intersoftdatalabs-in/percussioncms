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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.pages;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.Objects;

/**
 * One key/value widget property row for the page layout/style override
 * wire (#9488). Mirrors the template layout editor's {@code
 * LayoutPropertyRow} shape: {@code valueJson} is the JSON encoding of the
 * property value, which the server stores through the same {@code
 * PSWidgetItem} property maps the template editor round-trips.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "WidgetProperty")
@Schema(name = "WidgetProperty", description = "One key/value widget property row.")
public class WidgetProperty {

  @Schema(name = "name", description = "Property name.")
  private String name;

  @Schema(
      name = "valueJson",
      description = "JSON-encoded property value (e.g. \"\\\"wide\\\"\" or \"42\").")
  private String valueJson;

  public WidgetProperty() {
    // Required for JSON
  }

  public WidgetProperty(String name, String valueJson) {
    this.name = name;
    this.valueJson = valueJson;
  }

  /** Gets the property name. */
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  /** Gets the JSON-encoded property value. */
  public String getValueJson() {
    return valueJson;
  }

  public void setValueJson(String valueJson) {
    this.valueJson = valueJson;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof WidgetProperty other)) {
      return false;
    }
    return Objects.equals(name, other.name) && Objects.equals(valueJson, other.valueJson);
  }

  @Override
  public int hashCode() {
    return Objects.hash(name, valueJson);
  }
}
