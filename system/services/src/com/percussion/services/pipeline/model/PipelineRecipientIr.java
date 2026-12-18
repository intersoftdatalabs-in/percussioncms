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

import java.util.Objects;

/**
 * One notifier recipient on a pipeline IR document (APP-09 / §5.11, parent #1690). Mirrors the
 * identity and send-enabled subset of classic {@code PSRecipient}.
 */
public class PipelineRecipientIr {

  private String name;
  private boolean sendEnabled = true;

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public boolean isSendEnabled() {
    return sendEnabled;
  }

  public void setSendEnabled(boolean sendEnabled) {
    this.sendEnabled = sendEnabled;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineRecipientIr that)) {
      return false;
    }
    return sendEnabled == that.sendEnabled && Objects.equals(name, that.name);
  }

  @Override
  public int hashCode() {
    return Objects.hash(name, sendEnabled);
  }
}
