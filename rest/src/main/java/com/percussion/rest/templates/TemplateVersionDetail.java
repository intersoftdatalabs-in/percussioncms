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
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlType;

/**
 * Single stored assembly-template version with its full design-XML definition (#7569, parent
 * #7546). Backs the single-revision read; the design XML is the restore source of truth.
 */
@XmlRootElement(name = "TemplateVersionDetail")
@JsonRootName(value = "TemplateVersionDetail")
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonPropertyOrder()
@XmlType(propOrder = {})
@Schema(description = "One stored assembly-template version with its full design-XML definition")
public class TemplateVersionDetail extends TemplateVersion {

  @Schema(description = "Full design-XML definition at capture time (may be empty)")
  private String designXml;

  public String getDesignXml() {
    return designXml;
  }

  public void setDesignXml(String designXml) {
    this.designXml = designXml;
  }
}
