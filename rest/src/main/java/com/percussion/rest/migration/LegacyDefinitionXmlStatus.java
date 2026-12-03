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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.rest.migration;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Operator-facing legacy definition-XML migration readiness status (parent #2626).
 *
 * <p>Report-only: mirrors the fail-open {@code PSLegacyDefinitionXmlDetector} result already
 * logged at startup / repository poll, so operators can query migration readiness without
 * scraping logs or re-running the installer. Nothing is migrated by reading this status.
 *
 * <p>Wire root {@code LegacyDefinitionXmlStatus} matches {@code WRAP_ROOT_VALUE} / {@code
 * UNWRAP_ROOT_VALUE} in {@code JacksonContextResolver}.
 */
@XmlRootElement(name = "LegacyDefinitionXmlStatus")
@JsonRootName("LegacyDefinitionXmlStatus")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Legacy Widget/Page/Gadget definition-XML migration readiness status")
public class LegacyDefinitionXmlStatus {

  private Instant generatedAt;
  private boolean detectionRan;
  private String detectionSource;
  private boolean stale;
  private boolean clean;
  private int legacyFileCount;
  private int malformedFileCount;
  private int widgetCount;
  private int pageCount;
  private int gadgetCount;
  private int otherXmlCount;
  private List<String> guidanceDocIds = new ArrayList<>();
  private String summary;
  private List<LegacyDefinitionXmlFinding> findings = new ArrayList<>();
  private boolean findingsTruncated;

  public LegacyDefinitionXmlStatus() {}

  public Instant getGeneratedAt() {
    return generatedAt;
  }

  public void setGeneratedAt(Instant generatedAt) {
    this.generatedAt = generatedAt;
  }

  @Schema(description = "True when a detector scan produced this status")
  public boolean isDetectionRan() {
    return detectionRan;
  }

  public void setDetectionRan(boolean detectionRan) {
    this.detectionRan = detectionRan;
  }

  @Schema(description = "LAST_POLL, ON_DEMAND, or UNAVAILABLE", allowableValues = {
      "LAST_POLL", "ON_DEMAND", "UNAVAILABLE"
  })
  public String getDetectionSource() {
    return detectionSource;
  }

  public void setDetectionSource(String detectionSource) {
    this.detectionSource = detectionSource;
  }

  @Schema(description = "True when a forced rescan failed and this status falls back to the"
      + " last-known report instead of a fresh scan (fail-open; retry with rescan=true)")
  public boolean isStale() {
    return stale;
  }

  public void setStale(boolean stale) {
    this.stale = stale;
  }

  @Schema(description = "True when no legacy or malformed definition XML was found")
  public boolean isClean() {
    return clean;
  }

  public void setClean(boolean clean) {
    this.clean = clean;
  }

  public int getLegacyFileCount() {
    return legacyFileCount;
  }

  public void setLegacyFileCount(int legacyFileCount) {
    this.legacyFileCount = legacyFileCount;
  }

  public int getMalformedFileCount() {
    return malformedFileCount;
  }

  public void setMalformedFileCount(int malformedFileCount) {
    this.malformedFileCount = malformedFileCount;
  }

  public int getWidgetCount() {
    return widgetCount;
  }

  public void setWidgetCount(int widgetCount) {
    this.widgetCount = widgetCount;
  }

  public int getPageCount() {
    return pageCount;
  }

  public void setPageCount(int pageCount) {
    this.pageCount = pageCount;
  }

  public int getGadgetCount() {
    return gadgetCount;
  }

  public void setGadgetCount(int gadgetCount) {
    this.gadgetCount = gadgetCount;
  }

  @Schema(description = "Well-formed .xml files in legacy locations that are not legacy definitions")
  public int getOtherXmlCount() {
    return otherXmlCount;
  }

  public void setOtherXmlCount(int otherXmlCount) {
    this.otherXmlCount = otherXmlCount;
  }

  @Schema(description = "Product-docs page ids carrying the operator upgrade procedure")
  public List<String> getGuidanceDocIds() {
    return guidanceDocIds;
  }

  public void setGuidanceDocIds(List<String> guidanceDocIds) {
    this.guidanceDocIds = guidanceDocIds != null ? guidanceDocIds : new ArrayList<>();
  }

  @Schema(description = "One-line operator summary (never null)")
  public String getSummary() {
    return summary;
  }

  public void setSummary(String summary) {
    this.summary = summary;
  }

  @Schema(description = "Bounded file listing (cap documented by findingsTruncated)")
  public List<LegacyDefinitionXmlFinding> getFindings() {
    return findings;
  }

  public void setFindings(List<LegacyDefinitionXmlFinding> findings) {
    this.findings = findings != null ? findings : new ArrayList<>();
  }

  @Schema(description = "True when more files were found than findings lists")
  public boolean isFindingsTruncated() {
    return findingsTruncated;
  }

  public void setFindingsTruncated(boolean findingsTruncated) {
    this.findingsTruncated = findingsTruncated;
  }
}
