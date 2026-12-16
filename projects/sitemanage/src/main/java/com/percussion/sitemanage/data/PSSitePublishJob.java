// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.sitemanage.data;

import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;
import net.sf.oval.constraint.NotBlank;
import net.sf.oval.constraint.NotEqual;
import net.sf.oval.constraint.NotNull;

/**
 * Represents a publishing job for a site. Contains job metadata and progress information.
 *
 * <p>Optional details are plain nullable {@code String}/{@code Boolean} properties — never
 * {@code Optional} getters. The CXF/JAXB wire drops {@code Optional}-typed properties, so a
 * previous {@code Optional} form silently stripped status, server name, and failure reason from
 * every Status/Logs/history response (#8353).
 *
 * @author DavidBenua
 */
@XmlRootElement(name = "SitePublishJob")
public class PSSitePublishJob extends PSAbstractDataObject {
  private static final long serialVersionUID = 1L;

  /** Job Id for publishing job. Unique and never null. */
  @NotEqual(value = "0")
  private long jobId;

  /** Site name. */
  @NotBlank @NotNull private String siteName;

  /** Site id. */
  @NotBlank @NotNull private String siteId;

  /** Job status. */
  private String status;

  /** Starting time as formatted string (hh:MM A). */
  private String startTime;

  /** Starting date as formatted string (MM/DD/yyyy). */
  private String startDate;

  /** Id of the server where it is being published. */
  private long pubServerId;

  /** Name of the server where it is being published. */
  private String pubServerName;

  /** Elapsed time in milliseconds. */
  private long elapsedTime;

  /** Total items in this job. */
  private long totalItems;

  /** Completed items in this job. */
  private long completedItems;

  /** Failed items in this job. */
  private long failedItems;

  /** Removed items in this job. */
  private long removedItems;

  /** Indicates if the job is stopping. */
  private Boolean isStopping;

  /** Edition display name when the edition can be loaded. Absent when unknown. */
  private String editionName;

  /** Publisher message for a failed job. Absent when the job did not fail or no message exists. */
  private String errorMessage;

  /**
   * {@code full} or {@code incremental} when the edition name identifies the publish kind. Absent
   * when the edition could not be loaded.
   */
  private String publishKind;

  public long getJobId() {
    return jobId;
  }

  public void setJobId(long jobId) {
    this.jobId = jobId;
  }

  public String getSiteName() {
    return siteName;
  }

  public void setSiteName(String siteName) {
    this.siteName = siteName;
  }

  public String getSiteId() {
    return siteId;
  }

  public void setSiteId(String siteId) {
    this.siteId = siteId;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public String getStartTime() {
    return startTime;
  }

  public void setStartTime(String startTime) {
    this.startTime = startTime;
  }

  public String getStartDate() {
    return startDate;
  }

  public void setStartDate(String startDate) {
    this.startDate = startDate;
  }

  public long getPubServerId() {
    return pubServerId;
  }

  public void setPubServerId(long pubServerId) {
    this.pubServerId = pubServerId;
  }

  public String getPubServerName() {
    return pubServerName;
  }

  public void setPubServerName(String pubServerName) {
    this.pubServerName = pubServerName;
  }

  public long getElapsedTime() {
    return elapsedTime;
  }

  public void setElapsedTime(long elapsedTime) {
    this.elapsedTime = elapsedTime;
  }

  public long getTotalItems() {
    return totalItems;
  }

  public void setTotalItems(long totalItems) {
    this.totalItems = totalItems;
  }

  public long getCompletedItems() {
    return completedItems;
  }

  public void setCompletedItems(long completedItems) {
    this.completedItems = completedItems;
  }

  public long getFailedItems() {
    return failedItems;
  }

  public void setFailedItems(long failedItems) {
    this.failedItems = failedItems;
  }

  public long getRemovedItems() {
    return removedItems;
  }

  public void setRemovedItems(long removedItems) {
    this.removedItems = removedItems;
  }

  public Boolean getIsStopping() {
    return isStopping;
  }

  public void setIsStopping(Boolean isStopping) {
    this.isStopping = isStopping;
  }

  public String getEditionName() {
    return editionName;
  }

  public void setEditionName(String editionName) {
    this.editionName = editionName;
  }

  public String getErrorMessage() {
    return errorMessage;
  }

  public void setErrorMessage(String errorMessage) {
    this.errorMessage = errorMessage;
  }

  public String getPublishKind() {
    return publishKind;
  }

  public void setPublishKind(String publishKind) {
    this.publishKind = publishKind;
  }
}
