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
import jakarta.persistence.Table;
import java.io.Serializable;

/**
 * JPA entity for {@code PSX_SCIM_CONFIG} (#9705): the single-row SCIM provisioning configuration
 * document shared across cluster nodes. {@code CONFIG_ID} is always {@link #SINGLETON_ID} and
 * {@code VERSION} drives optimistic concurrency for token create/revoke/last-used updates.
 */
@Entity
@Table(name = "PSX_SCIM_CONFIG")
public class PSScimConfig implements Serializable {

  private static final long serialVersionUID = 1L;

  /** Fixed primary key of the single configuration row. */
  public static final long SINGLETON_ID = 1L;

  @Id
  @Column(name = "CONFIG_ID", nullable = false)
  private Long configId;

  /** {@code Y} when SCIM provisioning is enabled, {@code N} otherwise. */
  @Column(name = "ENABLED", nullable = false, length = 1)
  private String enabled = "N";

  @Column(name = "VERSION", nullable = false)
  private long version = 1L;

  public Long getConfigId() {
    return configId;
  }

  public void setConfigId(Long configId) {
    this.configId = configId;
  }

  public String getEnabled() {
    return enabled;
  }

  public void setEnabled(String enabled) {
    this.enabled = enabled;
  }

  public boolean isEnabledFlag() {
    return "Y".equalsIgnoreCase(enabled);
  }

  public void setEnabledFlag(boolean value) {
    this.enabled = value ? "Y" : "N";
  }

  public long getVersion() {
    return version;
  }

  public void setVersion(long version) {
    this.version = version;
  }
}
