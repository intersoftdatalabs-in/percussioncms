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
package com.percussion.rest.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Response DTO for the signed-in user's active SSO sessions (#9909). Metadata-only summaries
 * plus whether the user has an enrolled passkey (so the inline step-up prompt can offer the
 * passkey path when a revocation answers HTTP {@code 428}).
 */
@XmlRootElement(name = "MySsoSessionListResponse")
@JsonRootName("MySsoSessionListResponse")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Active SSO sessions for the signed-in user with step-up capability hint")
public class MySsoSessionListResponse {

  private List<MySsoSessionSummary> sessions = new ArrayList<>();
  private boolean passkeyAvailable;

  public MySsoSessionListResponse() {}

  public MySsoSessionListResponse(
      List<MySsoSessionSummary> sessions, boolean passkeyAvailable) {
    this.sessions = sessions != null ? new ArrayList<>(sessions) : new ArrayList<>();
    this.passkeyAvailable = passkeyAvailable;
  }

  public List<MySsoSessionSummary> getSessions() {
    return sessions;
  }

  public void setSessions(List<MySsoSessionSummary> sessions) {
    this.sessions = sessions;
  }

  @Schema(description = "True when the signed-in user has at least one enrolled passkey")
  public boolean isPasskeyAvailable() {
    return passkeyAvailable;
  }

  public void setPasskeyAvailable(boolean passkeyAvailable) {
    this.passkeyAvailable = passkeyAvailable;
  }
}
