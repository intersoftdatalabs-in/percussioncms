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
import java.util.ArrayList;
import java.util.List;

/**
 * Application security settings (APP-09 / §5.11, parent #1690): ACL entries, data encryptor
 * policy, and notifier configuration.
 *
 * <p>Read/write body for {@code GET/PUT /services/pipelines/{idOrName}/security}. Native IR wins;
 * classic XML Applications are imported read-only for the GET fallback and never rewritten. An
 * absent encryptor means no transport requirement; an absent/empty ACL means no ACL restriction.
 */
@XmlRootElement(name = "PipelineSecuritySettings")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline application security: ACL, data encryptor, and notifier")
public class PipelineSecuritySettings {

  /** ACL entries; empty means unrestricted (legacy/native default). */
  private List<PipelineAclEntry> acl = new ArrayList<>();

  /**
   * Classic multi-membership behavior: {@code useMaximumAccess}, {@code useMinimumAccess}, {@code
   * mergeMaximumAccess}, or {@code mergeMinimumAccess}.
   */
  private String aclMultiMembership;

  /** When true, execute requires a secure (TLS) transport. */
  private Boolean encryptorRequired;

  /** Minimum TLS key size in bits when {@link #encryptorRequired} is true. */
  private Integer encryptorKeyStrength;

  /** Notifier mail provider type (classic SMTP = 1). */
  private Integer notifierProviderType;

  /** Notifier mail server host name. */
  private String notifierServer;

  /** Notifier originator ("from") address/name. */
  private String notifierFrom;

  /** Notifier recipients. */
  private List<PipelineNotifierRecipient> notifierRecipients = new ArrayList<>();

  public List<PipelineAclEntry> getAcl() {
    return acl;
  }

  public void setAcl(List<PipelineAclEntry> acl) {
    this.acl = acl != null ? new ArrayList<>(acl) : new ArrayList<>();
  }

  public String getAclMultiMembership() {
    return aclMultiMembership;
  }

  public void setAclMultiMembership(String aclMultiMembership) {
    this.aclMultiMembership = aclMultiMembership;
  }

  public Boolean getEncryptorRequired() {
    return encryptorRequired;
  }

  public void setEncryptorRequired(Boolean encryptorRequired) {
    this.encryptorRequired = encryptorRequired;
  }

  public Integer getEncryptorKeyStrength() {
    return encryptorKeyStrength;
  }

  public void setEncryptorKeyStrength(Integer encryptorKeyStrength) {
    this.encryptorKeyStrength = encryptorKeyStrength;
  }

  public Integer getNotifierProviderType() {
    return notifierProviderType;
  }

  public void setNotifierProviderType(Integer notifierProviderType) {
    this.notifierProviderType = notifierProviderType;
  }

  public String getNotifierServer() {
    return notifierServer;
  }

  public void setNotifierServer(String notifierServer) {
    this.notifierServer = notifierServer;
  }

  public String getNotifierFrom() {
    return notifierFrom;
  }

  public void setNotifierFrom(String notifierFrom) {
    this.notifierFrom = notifierFrom;
  }

  public List<PipelineNotifierRecipient> getNotifierRecipients() {
    return notifierRecipients;
  }

  public void setNotifierRecipients(List<PipelineNotifierRecipient> notifierRecipients) {
    this.notifierRecipients =
        notifierRecipients != null ? new ArrayList<>(notifierRecipients) : new ArrayList<>();
  }
}
