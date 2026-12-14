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

/** One row (clean entry, check, or permission item) in a doctor command report. */
@XmlRootElement(name = "DoctorCommandEntry")
@JsonRootName("DoctorCommandEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A single doctor report row")
public class DoctorCommandEntry {

  private String status;
  private String id;
  private String message;
  private String path;
  private String detail;
  private long sizeBytes;

  public DoctorCommandEntry() {}

  public DoctorCommandEntry(
      String status, String id, String message, String path, String detail, long sizeBytes) {
    this.status = status;
    this.id = id;
    this.message = message;
    this.path = path;
    this.detail = detail;
    this.sizeBytes = sizeBytes;
  }

  @Schema(description = "Row status (e.g. PASS, WARN, FAIL, WOULD_DELETE, DELETED)")
  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  @Schema(description = "Check identifier, when applicable")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "Human-readable message")
  public String getMessage() {
    return message;
  }

  public void setMessage(String message) {
    this.message = message;
  }

  @Schema(description = "Affected path, when applicable")
  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

  @Schema(description = "Additional detail, when applicable")
  public String getDetail() {
    return detail;
  }

  public void setDetail(String detail) {
    this.detail = detail;
  }

  @Schema(description = "Candidate size in bytes, when applicable")
  public long getSizeBytes() {
    return sizeBytes;
  }

  public void setSizeBytes(long sizeBytes) {
    this.sizeBytes = sizeBytes;
  }
}
