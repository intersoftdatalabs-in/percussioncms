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
package com.percussion.publishingdesign.data;

import com.fasterxml.jackson.annotation.JsonRootName;
import jakarta.xml.bind.annotation.XmlRootElement;

/** JSON/XML view of a publishing edition for the design façade. */
@XmlRootElement(name = "edition")
@JsonRootName("edition")
public class PSEditionSummary {
  private String editionId;
  private String name;
  private String siteId;
  private String comment;
  private Integer priority;
  private String startDate;
  private String endDate;

  /**
   * Edition type enum name ({@code NORMAL}, {@code AUTOMATIC}, {@code MANUAL},
   * {@code RECOVERY}, or {@code MIRROR} — see {@code PSEditionType}). Omitted
   * (null) on update leaves the stored type unchanged. Any other non-blank
   * value that is not an enum name is rejected.
   */
  private String editionType;

  /**
   * Publish server id, or null/blank for the site's default server. Omitted
   * (null) on update leaves the stored server unchanged; blank clears it.
   */
  private String pubServerId;

  public String getEditionId() {
    return editionId;
  }

  public void setEditionId(String editionId) {
    this.editionId = editionId;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getSiteId() {
    return siteId;
  }

  public void setSiteId(String siteId) {
    this.siteId = siteId;
  }

  public String getComment() {
    return comment;
  }

  public void setComment(String comment) {
    this.comment = comment;
  }

  public Integer getPriority() {
    return priority;
  }

  public void setPriority(Integer priority) {
    this.priority = priority;
  }

  /**
   * Embargo (scheduled publish) date on the wire in
   * {@code MM/dd/yyyy hh:mm a} wall time (classic item schedule-dates
   * convention). Empty string clears the stored date. Omitted (null) on
   * update leaves the stored date unchanged.
   */
  public String getStartDate() {
    return startDate;
  }

  public void setStartDate(String startDate) {
    this.startDate = startDate;
  }

  /**
   * Expiry (scheduled takedown) date on the wire in
   * {@code MM/dd/yyyy hh:mm a} wall time. Empty string clears the stored
   * date. Omitted (null) on update leaves the stored date unchanged.
   */
  public String getEndDate() {
    return endDate;
  }

  public void setEndDate(String endDate) {
    this.endDate = endDate;
  }

  public String getEditionType() {
    return editionType;
  }

  public void setEditionType(String editionType) {
    this.editionType = editionType;
  }

  public String getPubServerId() {
    return pubServerId;
  }

  public void setPubServerId(String pubServerId) {
    this.pubServerId = pubServerId;
  }
}
