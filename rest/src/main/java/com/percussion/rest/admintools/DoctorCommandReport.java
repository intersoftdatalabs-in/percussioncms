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

/** Unified report for a doctor command (diagnostics, cleanups, fix-permissions). */
@XmlRootElement(name = "DoctorCommandReport")
@JsonRootName("DoctorCommandReport")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Result of a doctor diagnostic or cleanup command")
public class DoctorCommandReport {

  private String command;
  private String installRoot;
  private boolean dryRun;
  private Boolean healthy;
  private String phase;
  private int checkCount;
  private int passCount;
  private int warnCount;
  private int failCount;
  private int skipCount;
  private int infoCount;
  private int candidateCount;
  private int changedCount;
  private int wouldChangeCount;
  private int failedCount;
  private long totalBytes;
  private List<DoctorCommandEntry> entries = new ArrayList<>();

  public DoctorCommandReport() {}

  public String getCommand() {
    return command;
  }

  public void setCommand(String command) {
    this.command = command;
  }

  public String getInstallRoot() {
    return installRoot;
  }

  public void setInstallRoot(String installRoot) {
    this.installRoot = installRoot;
  }

  public boolean isDryRun() {
    return dryRun;
  }

  public void setDryRun(boolean dryRun) {
    this.dryRun = dryRun;
  }

  public Boolean getHealthy() {
    return healthy;
  }

  public void setHealthy(Boolean healthy) {
    this.healthy = healthy;
  }

  public String getPhase() {
    return phase;
  }

  public void setPhase(String phase) {
    this.phase = phase;
  }

  public int getCheckCount() {
    return checkCount;
  }

  public void setCheckCount(int checkCount) {
    this.checkCount = checkCount;
  }

  public int getPassCount() {
    return passCount;
  }

  public void setPassCount(int passCount) {
    this.passCount = passCount;
  }

  public int getWarnCount() {
    return warnCount;
  }

  public void setWarnCount(int warnCount) {
    this.warnCount = warnCount;
  }

  public int getFailCount() {
    return failCount;
  }

  public void setFailCount(int failCount) {
    this.failCount = failCount;
  }

  public int getSkipCount() {
    return skipCount;
  }

  public void setSkipCount(int skipCount) {
    this.skipCount = skipCount;
  }

  public int getInfoCount() {
    return infoCount;
  }

  public void setInfoCount(int infoCount) {
    this.infoCount = infoCount;
  }

  public int getCandidateCount() {
    return candidateCount;
  }

  public void setCandidateCount(int candidateCount) {
    this.candidateCount = candidateCount;
  }

  public int getChangedCount() {
    return changedCount;
  }

  public void setChangedCount(int changedCount) {
    this.changedCount = changedCount;
  }

  public int getWouldChangeCount() {
    return wouldChangeCount;
  }

  public void setWouldChangeCount(int wouldChangeCount) {
    this.wouldChangeCount = wouldChangeCount;
  }

  public int getFailedCount() {
    return failedCount;
  }

  public void setFailedCount(int failedCount) {
    this.failedCount = failedCount;
  }

  public long getTotalBytes() {
    return totalBytes;
  }

  public void setTotalBytes(long totalBytes) {
    this.totalBytes = totalBytes;
  }

  public List<DoctorCommandEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<DoctorCommandEntry> entries) {
    this.entries = entries == null ? new ArrayList<>() : new ArrayList<>(entries);
  }
}
