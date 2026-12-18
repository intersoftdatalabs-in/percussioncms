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

package com.percussion.rest.slots;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Copy body for one slot (#8402, parent #1690).
 *
 * <p>{@code name} is the new slot name. The copy carries the source slot's label, description,
 * slot type, finder, relationship, finder arguments, layout/styles, and associations. Jackson
 * root wrap is {@code SlotCopy}.
 */
@XmlRootElement(name = "SlotCopy")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Slot copy body (new slot name only)")
public class SlotCopyRequest {

  @Schema(
      required = true,
      description =
          "New slot name (unique case-insensitive; no whitespace or wildcards; blank is rejected)")
  private String name;

  public SlotCopyRequest() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }
}
