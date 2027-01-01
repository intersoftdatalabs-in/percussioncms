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
package com.percussion.services.auth.data;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.Date;

/**
 * JPA entity for {@code PSX_SSO_IDP_CONFIG} (#9798): one SSO identity-provider configuration per
 * row, shared across cluster nodes. {@code CONFIG_JSON} holds the serialized provider document in
 * the same shape as a provider entry in the legacy {@code rxconfig/SsoIdp/idp-configs.json}
 * registry; client secrets and private keys remain encrypted ciphertext produced by the adaptor
 * before serialization, and are never printed by {@link #toString()}.
 */
@Entity
@Table(name = "PSX_SSO_IDP_CONFIG")
public class PSSsoIdpConfig implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "PROVIDER_ID", nullable = false, length = 64)
  private String providerId;

  @Lob
  @Column(name = "CONFIG_JSON", nullable = false)
  private String configJson;

  @Column(name = "UPDATED_AT", nullable = false)
  private Date updatedAt;

  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  public String getConfigJson() {
    return configJson;
  }

  public void setConfigJson(String configJson) {
    this.configJson = configJson;
  }

  public Date getUpdatedAt() {
    return updatedAt;
  }

  public void setUpdatedAt(Date updatedAt) {
    this.updatedAt = updatedAt;
  }

  @Override
  public String toString() {
    return "PSSsoIdpConfig{providerId='" + providerId + "', updatedAt=" + updatedAt + "}";
  }
}
