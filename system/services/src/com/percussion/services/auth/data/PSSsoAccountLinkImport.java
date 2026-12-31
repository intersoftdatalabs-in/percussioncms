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
 * JPA entity for {@code PSX_SSO_ACCOUNT_LINK_IMPORT} (#9706): a marker row recording that the
 * one-time import of the legacy {@code rxconfig/SsoIdp/account-links.json} registry into the
 * database has run, so the import stays idempotent across restarts and cluster nodes.
 */
@Entity
@Table(name = "PSX_SSO_ACCOUNT_LINK_IMPORT")
public class PSSsoAccountLinkImport implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "IMPORT_KEY", nullable = false, length = 64)
  private String importKey;

  @Column(name = "IMPORTED_AT", nullable = false)
  private Date importedAt;

  public String getImportKey() {
    return importKey;
  }

  public void setImportKey(String importKey) {
    this.importKey = importKey;
  }

  public Date getImportedAt() {
    return importedAt;
  }

  public void setImportedAt(Date importedAt) {
    this.importedAt = importedAt;
  }
}
