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

/**
 * Outcome of the provider-scoped emergency kill switch ({@code POST
 * /sso/idp-configs/{id}/sessions/revoke-all}, #9911, parent #8977). Counts only — never provider
 * secrets, session ids, subjects, or user names.
 */
@XmlRootElement(name = "SsoIdpSessionRevocationResult")
@JsonRootName("SsoIdpSessionRevocationResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Provider-scoped SSO session revocation outcome (counts only)")
public class SsoIdpSessionRevocationResult {

  private boolean success;
  private String id;
  private int registrationsRemoved;
  private int affectedUsers;
  private int localSessionsTerminated;
  private int pendingLoginTxCancelled;
  private String message;

  public SsoIdpSessionRevocationResult() {}

  public SsoIdpSessionRevocationResult(
      boolean success,
      String id,
      int registrationsRemoved,
      int affectedUsers,
      int localSessionsTerminated,
      int pendingLoginTxCancelled,
      String message) {
    this.success = success;
    this.id = id;
    this.registrationsRemoved = registrationsRemoved;
    this.affectedUsers = affectedUsers;
    this.localSessionsTerminated = localSessionsTerminated;
    this.pendingLoginTxCancelled = pendingLoginTxCancelled;
    this.message = message;
  }

  @Schema(description = "True when every affected account was signed out")
  public boolean isSuccess() {
    return success;
  }

  public void setSuccess(boolean success) {
    this.success = success;
  }

  @Schema(description = "Configured identity provider id")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "Shared session registration rows removed for the provider")
  public int getRegistrationsRemoved() {
    return registrationsRemoved;
  }

  public void setRegistrationsRemoved(int registrationsRemoved) {
    this.registrationsRemoved = registrationsRemoved;
  }

  @Schema(description = "Distinct CMS accounts whose remaining sessions were ended")
  public int getAffectedUsers() {
    return affectedUsers;
  }

  public void setAffectedUsers(int affectedUsers) {
    this.affectedUsers = affectedUsers;
  }

  @Schema(description = "This node's local SSO sessions terminated immediately")
  public int getLocalSessionsTerminated() {
    return localSessionsTerminated;
  }

  public void setLocalSessionsTerminated(int localSessionsTerminated) {
    this.localSessionsTerminated = localSessionsTerminated;
  }

  @Schema(description = "Pending MFA/passkey login transactions cancelled across the cluster")
  public int getPendingLoginTxCancelled() {
    return pendingLoginTxCancelled;
  }

  public void setPendingLoginTxCancelled(int pendingLoginTxCancelled) {
    this.pendingLoginTxCancelled = pendingLoginTxCancelled;
  }

  public String getMessage() {
    return message;
  }

  public void setMessage(String message) {
    this.message = message;
  }
}
