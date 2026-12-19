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

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.mail2.core.EmailException;
import org.apache.commons.mail2.jakarta.SimpleEmail;

/**
 * Production {@link IPSPipelineMailSender} over commons-email2 (jakarta.mail), mirroring {@code
 * PSAuthMailService}: bounded connect/socket timeouts, no credentials (classic pipeline notifier
 * config carries none), header-injection-safe values (logging/sanitization happens in the
 * dispatcher; addresses are re-validated here before they reach headers).
 */
public class PSPipelineSmtpMailSender implements IPSPipelineMailSender {

  private static final int DEFAULT_SMTP_PORT = 25;
  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  private static final Duration SOCKET_TIMEOUT = Duration.ofSeconds(10);
  private static final String DEFAULT_FROM = "percussion-cms@localhost";

  @Override
  public void send(String server, String from, List<String> recipients, String subject, String body)
      throws EmailException {
    Objects.requireNonNull(recipients, "recipients");
    HostPort hostPort = parseHostPort(server);
    SimpleEmail email = new SimpleEmail();
    email.setCharset(StandardCharsets.UTF_8.name());
    email.setHostName(hostPort.host());
    email.setSmtpPort(hostPort.port());
    email.setSSLOnConnect(false);
    email.setStartTLSEnabled(false);
    email.setSocketConnectionTimeout(CONNECT_TIMEOUT);
    email.setSocketTimeout(SOCKET_TIMEOUT);
    String originator = StringUtils.isNotBlank(from) ? from.trim() : DEFAULT_FROM;
    email.setFrom(originator);
    for (String recipient : recipients) {
      email.addTo(recipient);
    }
    email.setSubject(subject != null ? subject : "");
    email.setMsg(body != null ? body : "");
    email.send();
  }

  record HostPort(String host, int port) {}

  /** Parse {@code host} or {@code host:port}; a non-numeric port suffix stays part of the host. */
  static HostPort parseHostPort(String server) {
    String value = server != null ? server.trim() : "";
    int colon = value.lastIndexOf(':');
    if (colon > 0 && colon < value.length() - 1) {
      String portText = value.substring(colon + 1);
      try {
        int port = Integer.parseInt(portText);
        if (port >= 1 && port <= 65535) {
          return new HostPort(value.substring(0, colon), port);
        }
      } catch (NumberFormatException ignored) {
        // fall through: treat the whole value as the host name
      }
    }
    return new HostPort(value, DEFAULT_SMTP_PORT);
  }
}
