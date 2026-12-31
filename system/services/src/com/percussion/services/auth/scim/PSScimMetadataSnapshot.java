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

import java.util.Map;

/**
 * Immutable read snapshot of the SCIM resource metadata sidecar (#9705) keyed by normalized
 * (trimmed, lower-cased) user name and role name.
 */
public record PSScimMetadataSnapshot(
    Map<String, PSScimMetadataEntry> users, Map<String, PSScimMetadataEntry> groups) {

  public PSScimMetadataSnapshot {
    users = users == null ? Map.of() : Map.copyOf(users);
    groups = groups == null ? Map.of() : Map.copyOf(groups);
  }
}
