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

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Application mail notifier configuration on a pipeline IR document (APP-09 / §5.11, parent
 * #1690). Mirrors classic {@code PSNotifier}: SMTP provider, mail server, originator, and
 * recipients.
 */
public class PipelineNotifierIr {

  /** Classic {@code PSNotifier.MP_TYPE_SMTP}. */
  public static final int PROVIDER_SMTP = 1;

  private int providerType = PROVIDER_SMTP;
  private String server;
  private String from;
  private List<PipelineRecipientIr> recipients = new ArrayList<>();

  public int getProviderType() {
    return providerType;
  }

  public void setProviderType(int providerType) {
    this.providerType = providerType;
  }

  public String getServer() {
    return server;
  }

  public void setServer(String server) {
    this.server = server;
  }

  public String getFrom() {
    return from;
  }

  public void setFrom(String from) {
    this.from = from;
  }

  public List<PipelineRecipientIr> getRecipients() {
    return recipients;
  }

  public void setRecipients(List<PipelineRecipientIr> recipients) {
    this.recipients = recipients != null ? new ArrayList<>(recipients) : new ArrayList<>();
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineNotifierIr that)) {
      return false;
    }
    return providerType == that.providerType
        && Objects.equals(server, that.server)
        && Objects.equals(from, that.from)
        && Objects.equals(recipients, that.recipients);
  }

  @Override
  public int hashCode() {
    return Objects.hash(providerType, server, from, recipients);
  }
}
