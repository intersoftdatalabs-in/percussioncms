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

package com.percussion.services.auth.scim;

import java.util.List;

/**
 * One named SCIM bearer token as persisted (#9705): {@code hashHex} is the SHA-256 hex digest of
 * the token plaintext; timestamps are ISO-8601 strings (legacy persisted shape) where {@code
 * null} expiry means the token never expires. Never log {@code hashHex}.
 */
public record PSScimTokenRecord(
    String id,
    String name,
    List<String> scopes,
    String hashHex,
    String createdAt,
    String expiresAt,
    String lastUsedAt) {

  public PSScimTokenRecord {
    scopes = scopes == null ? List.of() : List.copyOf(scopes);
  }

  @Override
  public String toString() {
    return "PSScimTokenRecord[id="
        + id
        + ", name="
        + name
        + ", scopes="
        + scopes
        + ", hasHash="
        + (hashHex != null && !hashHex.isBlank())
        + ", createdAt="
        + createdAt
        + ", expiresAt="
        + expiresAt
        + ", lastUsedAt="
        + lastUsedAt
        + "]";
  }
}
