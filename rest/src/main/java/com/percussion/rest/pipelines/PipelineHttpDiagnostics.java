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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Effective pipeline HTTP host allow-list diagnostics (parent #1690 §5.2, #8550): the {@code
 * server.properties} {@code pipeline.http.allowedHosts} entries actually in force plus an
 * optional candidate-host evaluation. Unconfigured means fail-closed loopback only.
 */
@XmlRootElement(name = "PipelineHttpDiagnostics")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline HTTP host allow-list diagnostics (server.properties)")
public class PipelineHttpDiagnostics {

  /** True when at least one valid {@code pipeline.http.allowedHosts} entry is configured. */
  private Boolean configured;

  /** True when no valid entry is configured (loopback only). */
  private Boolean loopbackOnly;

  /** Valid allow-list entries in declaration order (display forms). */
  private List<String> allowedHosts = new ArrayList<>();

  /** Raw entries rejected as invalid (never matched). */
  private List<String> invalidEntries = new ArrayList<>();

  /** Candidate host/URL evaluated by this request, when supplied. */
  private String evaluatedTarget;

  /** Whether the candidate target is allowed under the effective list. */
  private Boolean evaluatedAllowed;

  /** Human-readable evaluation reason (loopback / allow-listed / rejected reason). */
  private String evaluatedReason;

  public Boolean getConfigured() {
    return configured;
  }

  public void setConfigured(Boolean configured) {
    this.configured = configured;
  }

  public Boolean getLoopbackOnly() {
    return loopbackOnly;
  }

  public void setLoopbackOnly(Boolean loopbackOnly) {
    this.loopbackOnly = loopbackOnly;
  }

  public List<String> getAllowedHosts() {
    return allowedHosts;
  }

  public void setAllowedHosts(List<String> allowedHosts) {
    this.allowedHosts = allowedHosts != null ? new ArrayList<>(allowedHosts) : new ArrayList<>();
  }

  public List<String> getInvalidEntries() {
    return invalidEntries;
  }

  public void setInvalidEntries(List<String> invalidEntries) {
    this.invalidEntries =
        invalidEntries != null ? new ArrayList<>(invalidEntries) : new ArrayList<>();
  }

  public String getEvaluatedTarget() {
    return evaluatedTarget;
  }

  public void setEvaluatedTarget(String evaluatedTarget) {
    this.evaluatedTarget = evaluatedTarget;
  }

  public Boolean getEvaluatedAllowed() {
    return evaluatedAllowed;
  }

  public void setEvaluatedAllowed(Boolean evaluatedAllowed) {
    this.evaluatedAllowed = evaluatedAllowed;
  }

  public String getEvaluatedReason() {
    return evaluatedReason;
  }

  public void setEvaluatedReason(String evaluatedReason) {
    this.evaluatedReason = evaluatedReason;
  }
}
