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

package com.percussion.services.pipeline.notify;

import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Runtime delivery of persisted pipeline notifier configuration (parent #1690, §5.11 / Scenario
 * P4). {@code PSPipelineRuntimeService} previously never read {@code PipelineAppMeta.getNotifier()};
 * it now dispatches success/error events through this dispatcher.
 *
 * <p>Fail-safe contract: dispatch <strong>never throws</strong> — a missing/invalid notifier or a
 * transport failure becomes a structured {@link PipelineNotifierDelivery} ({@code skipped} /
 * {@code failed}) plus one audit log line, so notifications can never mask or break pipeline
 * execute. Recipients are the send-enabled entries whose names validate as single email addresses
 * (same strict check as {@code PSAuthMailService}); invalid names are reported in the reason.
 */
public class PSPipelineNotifierDispatcher {

  private static final Logger log = LogManager.getLogger(PSPipelineNotifierDispatcher.class);

  private static final int MAX_REASON_CHARS = 500;

  private final IPSPipelineMailSender mailSender;

  public PSPipelineNotifierDispatcher() {
    this(new PSPipelineSmtpMailSender());
  }

  public PSPipelineNotifierDispatcher(IPSPipelineMailSender mailSender) {
    this.mailSender = Objects.requireNonNull(mailSender, "mailSender");
  }

  /**
   * Dispatch one execute event (success or error). Never throws.
   *
   * @param event short event label, e.g. {@code execute succeeded} / {@code execute failed}
   * @param detail optional single-line detail (error message snippet), never credentials
   */
  public PipelineNotifierDelivery dispatch(
      PipelineNotifierIr notifier,
      String appName,
      String resourceName,
      String operation,
      String event,
      String detail) {
    String app = blankToEmpty(appName);
    String resource = blankToEmpty(resourceName);
    String op = blankToEmpty(operation);
    List<String> recipients = enabledRecipients(notifier);
    if (notifier == null || StringUtils.isBlank(notifier.getServer())) {
      return audit(
          PipelineNotifierDelivery.skipped(app, resource, op, "notifier not configured"));
    }
    if (recipients.isEmpty()) {
      return audit(
          PipelineNotifierDelivery.skipped(
              app, resource, op, "no send-enabled notifier recipients"));
    }
    String subject = buildSubject(app, resource, event);
    String body = buildBody(app, resource, op, event, detail, notifier.getServer(), recipients.size());
    try {
      mailSender.send(notifier.getServer().trim(), notifier.getFrom(), recipients, subject, body);
      return audit(
          new PipelineNotifierDelivery(
              PipelineNotifierDelivery.STATUS_SENT,
              app,
              resource,
              op,
              notifier.getServer().trim(),
              recipients.size(),
              "",
              Instant.now().toString()));
    } catch (Exception e) {
      String reason = sanitize(e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
      return audit(
          new PipelineNotifierDelivery(
              PipelineNotifierDelivery.STATUS_FAILED,
              app,
              resource,
              op,
              notifier.getServer().trim(),
              recipients.size(),
              reason,
              Instant.now().toString()));
    }
  }

  /** Admin "send test notification" dispatch. Never throws; same structured outcome. */
  public PipelineNotifierDelivery dispatchTest(PipelineNotifierIr notifier, String appName) {
    return dispatch(notifier, appName, "", "test", "notifier test", "Pipeline notifier test");
  }

  /** Send-enabled recipients whose names are valid single email addresses. */
  public static List<String> enabledRecipients(PipelineNotifierIr notifier) {
    List<String> out = new ArrayList<>();
    if (notifier == null || notifier.getRecipients() == null) {
      return out;
    }
    for (PipelineRecipientIr recipient : notifier.getRecipients()) {
      if (recipient == null || !recipient.isSendEnabled()) {
        continue;
      }
      String name = recipient.getName() != null ? recipient.getName().trim() : "";
      if (!name.isEmpty() && isValidRecipient(name)) {
        out.add(name);
      }
    }
    return out;
  }

  /**
   * Strict single-address check (delegates to the auth mail validator so pipeline and auth mail
   * agree on what a deliverable address is). Package-visible seam for tests.
   */
  static boolean isValidRecipient(String name) {
    return com.percussion.services.auth.mail.impl.PSAuthMailService.isValidSingleEmail(name);
  }

  static String buildSubject(String app, String resource, String event) {
    return sanitize("Pipeline " + blankToEmpty(app) + " " + blankToEmpty(event))
        + (StringUtils.isBlank(resource) ? "" : " (" + sanitize(resource) + ")");
  }

  static String buildBody(
      String app,
      String resource,
      String operation,
      String event,
      String detail,
      String server,
      int recipientCount) {
    StringBuilder body = new StringBuilder();
    body.append("Pipeline application: ").append(blankToEmpty(app)).append('\n');
    body.append("Resource: ").append(blankToEmpty(resource)).append('\n');
    body.append("Operation: ").append(blankToEmpty(operation)).append('\n');
    body.append("Event: ").append(blankToEmpty(event)).append('\n');
    if (StringUtils.isNotBlank(detail)) {
      body.append("Detail: ").append(sanitize(detail)).append('\n');
    }
    body.append("Mail server: ").append(server != null ? server.trim() : "").append('\n');
    body.append("Recipients: ").append(recipientCount).append('\n');
    return body.toString();
  }

  private PipelineNotifierDelivery audit(PipelineNotifierDelivery delivery) {
    log.info(
        "Pipeline notifier app={} resource={} operation={} status={} server={} recipients={} reason={}",
        delivery.appName(),
        delivery.resourceName(),
        delivery.operation(),
        delivery.status(),
        delivery.server(),
        delivery.recipientCount(),
        delivery.reason());
    return delivery;
  }

  static String sanitize(String value) {
    if (value == null) {
      return "";
    }
    String singleLine = value.replace('\r', ' ').replace('\n', ' ').trim();
    return singleLine.length() <= MAX_REASON_CHARS
        ? singleLine
        : singleLine.substring(0, MAX_REASON_CHARS);
  }

  private static String blankToEmpty(String value) {
    return value != null ? value.trim() : "";
  }
}
