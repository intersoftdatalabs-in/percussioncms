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

import java.util.List;

/**
 * Testable mail transport for pipeline notifier deliveries (parent #1690, §5.11). Production
 * wiring uses {@link PSPipelineSmtpMailSender}; unit tests inject a recording fake so runtime
 * notification behavior is verified without any network.
 */
public interface IPSPipelineMailSender {

  /**
   * Send one plain-text notification.
   *
   * @param server SMTP host (optionally {@code host:port})
   * @param from originator address, may be blank (sender supplies a default)
   * @param recipients validated recipient addresses, never empty
   * @param subject single-line subject (CR/LF already stripped by the dispatcher)
   * @param body plain-text body
   * @throws Exception when the transport cannot deliver; the dispatcher converts the failure
   *     into a structured {@code failed} delivery and never propagates it into execute
   */
  void send(String server, String from, List<String> recipients, String subject, String body)
      throws Exception;
}
