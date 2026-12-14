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

/** One result row emitted by an RxFix module (wire DTO for the Admin RxFix tool, #8176). */
@XmlRootElement(name = "RxFixResult")
@JsonRootName("RxFixResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A single result row from an RxFix module run")
public class RxFixResult {

  private String status;
  private String itemId;
  private String message;

  public RxFixResult() {}

  public RxFixResult(String status, String itemId, String message) {
    this.status = status;
    this.itemId = itemId;
    this.message = message;
  }

  @Schema(description = "Result status (PREVIEW, SUCCESS, WARNING, FAILURE, INFO, DEBUG)")
  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  @Schema(description = "Identifier of the affected row/item, when applicable")
  public String getItemId() {
    return itemId;
  }

  public void setItemId(String itemId) {
    this.itemId = itemId;
  }

  @Schema(description = "Human readable result message")
  public String getMessage() {
    return message;
  }

  public void setMessage(String message) {
    this.message = message;
  }
}
