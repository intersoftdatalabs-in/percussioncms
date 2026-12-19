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

package com.percussion.services.pipeline.model;

import java.time.Instant;
import java.util.Objects;

/**
 * Structured outcome of one runtime notifier dispatch (parent #1690, §5.11 / Scenario P4).
 * Recorded on the execute result metadata, the last-delivery snapshot, and the audit log; mail
 * bodies and credentials are never carried here.
 */
public record PipelineNotifierDelivery(
    String status,
    String appName,
    String resourceName,
    String operation,
    String server,
    int recipientCount,
    String reason,
    String deliveredAt) {

  /** {@code sent} — the mail sender accepted the notification. */
  public static final String STATUS_SENT = "sent";

  /** {@code failed} — a configured notification could not be delivered. */
  public static final String STATUS_FAILED = "failed";

  /** {@code skipped} — no notifier (or no send-enabled recipient) is configured. */
  public static final String STATUS_SKIPPED = "skipped";

  public static PipelineNotifierDelivery skipped(
      String appName, String resourceName, String operation, String reason) {
    return new PipelineNotifierDelivery(
        STATUS_SKIPPED, appName, resourceName, operation, null, 0, reason, Instant.now().toString());
  }

  public PipelineNotifierDelivery {
    status = status != null && !status.isBlank() ? status : STATUS_SKIPPED;
    appName = appName != null ? appName : "";
    resourceName = resourceName != null ? resourceName : "";
    operation = operation != null ? operation : "";
    server = server != null ? server : "";
    recipientCount = Math.max(0, recipientCount);
    reason = reason != null ? reason : "";
    deliveredAt = deliveredAt != null && !deliveredAt.isBlank() ? deliveredAt : Instant.now().toString();
    Objects.requireNonNull(status, "status");
  }
}
