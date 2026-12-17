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

package com.percussion.rest.contenttypes;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One URL query parameter ({@code PSParam}) on a choice lookup or choice-filter request
 * (CD-07, #8348). The name is required on PUT; the value is literal text (empty string when
 * unset).
 */
@XmlRootElement(name = "ContentTypeChoiceLookupParam")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Choice lookup URL query parameter (name and value)")
public class ContentTypeChoiceLookupParam {

  @Schema(required = true, description = "URL query parameter name")
  private String name;

  @Schema(description = "URL query parameter value as text (empty string when unset)")
  private String value;

  public ContentTypeChoiceLookupParam() {}

  public ContentTypeChoiceLookupParam(String name, String value) {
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
}
