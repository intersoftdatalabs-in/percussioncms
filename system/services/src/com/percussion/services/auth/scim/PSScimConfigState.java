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
 * The SCIM configuration document as stored in the database (#9705): the enabled flag, the ordered
 * named tokens, and the optimistic-locking version ({@code 0} means no row stored yet).
 */
public record PSScimConfigState(boolean enabled, List<PSScimTokenRecord> tokens, long version) {

  public PSScimConfigState {
    tokens = tokens == null ? List.of() : List.copyOf(tokens);
  }
}
