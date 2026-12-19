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

/**
 * Structured outcome of sending a test notification through an application's persisted notifier
 * (parent #1690 §5.11, #8550). Transport failures are reported here ({@code status=failed}) —
 * never as a bare 500 — so operators see exactly what happened.
 */
@XmlRootElement(name = "PipelineNotifierTestResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline notifier test-send result")
public class PipelineNotifierTestResult {

  /** {@code sent} | {@code failed} | {@code skipped}. */
  private String status;

  /** Application the test was sent for. */
  private String appName;

  /** Configured mail server (empty when not configured). */
  private String server;

  /** Number of send-enabled valid recipients the test addressed. */
  private Integer recipientCount;

  /** Failure/skip reason (single line); empty when sent. */
  private String reason;

  /** ISO-8601 timestamp of the attempt. */
  private String testedAt;

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public String getAppName() {
    return appName;
  }

  public void setAppName(String appName) {
    this.appName = appName;
  }

  public String getServer() {
    return server;
  }

  public void setServer(String server) {
    this.server = server;
  }

  public Integer getRecipientCount() {
    return recipientCount;
  }

  public void setRecipientCount(Integer recipientCount) {
    this.recipientCount = recipientCount;
  }

  public String getReason() {
    return reason;
  }

  public void setReason(String reason) {
    this.reason = reason;
  }

  public String getTestedAt() {
    return testedAt;
  }

  public void setTestedAt(String testedAt) {
    this.testedAt = testedAt;
  }
}
