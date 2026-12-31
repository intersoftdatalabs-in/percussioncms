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

import java.time.Instant;

/**
 * One SCIM resource's persisted metadata sidecar (#9195, #9365, #9705): the client-supplied
 * {@code externalId}, the {@code meta.lastModified} timestamp, and the optional Enterprise User
 * extension. Any field may be null when unknown.
 */
public record PSScimMetadataEntry(
    String externalId, Instant lastModified, PSScimEnterprise enterprise) {

  public PSScimMetadataEntry(String externalId, Instant lastModified) {
    this(externalId, lastModified, null);
  }
}
