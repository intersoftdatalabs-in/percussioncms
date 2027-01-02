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
package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Active SSO session inspection payload for one configured identity provider (#9911, parent
 * #8977): the provider id, the live session count, and metadata-only per-session summaries.
 * Secrets, tokens, raw IdP subjects/session keys, and full registration hashes never cross the
 * wire.
 */
@XmlRootElement(name = "SsoIdpActiveSessions")
@JsonRootName("SsoIdpActiveSessions")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Active SSO sessions for one identity provider (count plus metadata summaries)")
public class SsoIdpActiveSessions {

  private String id;
  private int count;
  private List<SsoIdpSessionSummary> sessions = new ArrayList<>();

  public SsoIdpActiveSessions() {}

  public SsoIdpActiveSessions(
      String id, int count, List<SsoIdpSessionSummary> sessions) {
    this.id = id;
    this.count = count;
    this.sessions = sessions != null ? new ArrayList<>(sessions) : new ArrayList<>();
  }

  @Schema(description = "Configured identity provider id")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "Number of live SSO session registrations for this provider")
  public int getCount() {
    return count;
  }

  public void setCount(int count) {
    this.count = count;
  }

  @Schema(description = "Metadata-only summaries, oldest registration first")
  public List<SsoIdpSessionSummary> getSessions() {
    return sessions;
  }

  public void setSessions(List<SsoIdpSessionSummary> sessions) {
    this.sessions = sessions;
  }
}
