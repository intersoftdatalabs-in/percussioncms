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
 * JPA entity for {@code PSX_SSO_IDP_CONFIG_STATE} (#9798): the single-row version counter for the
 * SSO IdP configuration registry. Every provider mutation bumps the version; registry writes
 * compare the version captured when the snapshot was read so a stale cluster-node write fails
 * instead of reverting another node's change. Writers serialize on this row with a pessimistic
 * lock ({@code PSSsoIdpConfigDao}), which makes that check-and-set atomic across nodes; the
 * version column itself is a plain application counter, not a JPA {@code @Version}.
 */
@Entity
@Table(name = "PSX_SSO_IDP_CONFIG_STATE")
public class PSSsoIdpConfigState implements Serializable {

  private static final long serialVersionUID = 1L;

  /** Fixed primary key of the single version row. */
  public static final long SINGLETON_ID = 1L;

  @Id
  @Column(name = "STATE_ID", nullable = false)
  private Long stateId;

  @Column(name = "VERSION", nullable = false)
  private long version = 1L;

  public Long getStateId() {
    return stateId;
  }

  public void setStateId(Long stateId) {
    this.stateId = stateId;
  }

  public long getVersion() {
    return version;
  }

  public void setVersion(long version) {
    this.version = version;
  }
}
