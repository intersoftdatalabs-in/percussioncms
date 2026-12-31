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
import java.util.Date;

/**
 * JPA entity for {@code PSX_SCIM_DEACTIVATED_USER} (#9705): one CMS user name deprovisioned by a
 * SCIM IdP ({@code active=false}). Names are stored lowercased because CMS user names match
 * case-insensitively.
 */
@Entity
@Table(name = "PSX_SCIM_DEACTIVATED_USER")
public class PSScimDeactivatedUser implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "USER_NAME", nullable = false, length = 255)
  private String userName;

  @Column(name = "DEACTIVATED_AT")
  private Date deactivatedAt;

  public String getUserName() {
    return userName;
  }

  public void setUserName(String userName) {
    this.userName = userName;
  }

  public Date getDeactivatedAt() {
    return deactivatedAt;
  }

  public void setDeactivatedAt(Date deactivatedAt) {
    this.deactivatedAt = deactivatedAt;
  }
}
