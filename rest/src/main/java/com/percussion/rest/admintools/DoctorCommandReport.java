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

/**
 * Result of one Admin Doctor command run (wire DTO, #8197).
 *
 * <p>Checklist diagnostics map each check to an entry ({@code status = check status}); cleanups
 * map each candidate file to an entry. {@code failedCount} is the single health gate.
 */
@XmlRootElement(name = "DoctorCommandReport")
@JsonRootName("DoctorCommandReport")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Result of one Admin Doctor command run")
public class DoctorCommandReport {

  /** One result row (checklist check or candidate file). */
  @XmlRootElement(name = "DoctorCommandEntry")
  @JsonRootName("DoctorCommandEntry")
  @JsonInclude(JsonInclude.Include.NON_NULL)
  @Schema(description = "One result row of a Doctor command run")
  public static class DoctorCommandEntry {

    private String path;
    private long sizeBytes;
    private String status;
    private String detail;

    public DoctorCommandEntry() {}

    public DoctorCommandEntry(String path, long sizeBytes, String status, String detail) {
      this.path = path;
      this.sizeBytes = sizeBytes;
      this.status = status;
      this.detail = detail;
    }

    @Schema(description = "Related path, or empty when not applicable")
    public String getPath() {
      return path;
    }

    public void setPath(String path) {
      this.path = path;
    }

    @Schema(description = "Candidate size in bytes (cleanups); 0 for checklist rows")
    public long getSizeBytes() {
      return sizeBytes;
    }

    public void setSizeBytes(long sizeBytes) {
      this.sizeBytes = sizeBytes;
    }

    @Schema(description = "Row status (check or action status name)")
    public String getStatus() {
      return status;
    }

    public void setStatus(String status) {
      this.status = status;
    }

    @Schema(description = "Human readable detail")
    public String getDetail() {
      return detail;
    }

    public void setDetail(String detail) {
      this.detail = detail;
    }
  }

  private String command;
  private boolean dryRun;
  private int candidateCount;
  private int deletedCount;
  private int failedCount;
  private List<DoctorCommandEntry> entries = new ArrayList<>();

  public DoctorCommandReport() {}

  @Schema(description = "Command token that produced this report")
  public String getCommand() {
    return command;
  }

  public void setCommand(String command) {
    this.command = command;
  }

  @Schema(description = "True when this run was a preview (nothing applied)")
  public boolean isDryRun() {
    return dryRun;
  }

  public void setDryRun(boolean dryRun) {
    this.dryRun = dryRun;
  }

  @Schema(description = "Checks run or candidates inventoried")
  public int getCandidateCount() {
    return candidateCount;
  }

  public void setCandidateCount(int candidateCount) {
    this.candidateCount = candidateCount;
  }

  @Schema(description = "Files deleted or fixes applied (0 on dry-run)")
  public int getDeletedCount() {
    return deletedCount;
  }

  public void setDeletedCount(int deletedCount) {
    this.deletedCount = deletedCount;
  }

  @Schema(description = "Failed checks or actions; 0 means healthy")
  public int getFailedCount() {
    return failedCount;
  }

  public void setFailedCount(int failedCount) {
    this.failedCount = failedCount;
  }

  @Schema(description = "Per-check / per-file rows")
  public List<DoctorCommandEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<DoctorCommandEntry> entries) {
    this.entries = entries == null ? new ArrayList<>() : new ArrayList<>(entries);
  }
}
