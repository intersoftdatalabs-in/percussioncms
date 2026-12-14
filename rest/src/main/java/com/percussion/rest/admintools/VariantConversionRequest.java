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
import java.util.ArrayList;
import java.util.List;

/** Request body selecting variant sets to convert (#8176). */
@XmlRootElement(name = "VariantConversionRequest")
@JsonRootName("VariantConversionRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Variant sets to convert into shared templates")
public class VariantConversionRequest {

  private List<VariantSelection> variants = new ArrayList<>();

  public VariantConversionRequest() {}

  public VariantConversionRequest(List<VariantSelection> variants) {
    setVariants(variants);
  }

  @Schema(description = "Selected variant sets (required, at least one)")
  public List<VariantSelection> getVariants() {
    return variants;
  }

  public void setVariants(List<VariantSelection> variants) {
    this.variants = variants == null ? new ArrayList<>() : new ArrayList<>(variants);
  }
}
