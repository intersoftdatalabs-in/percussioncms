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

package com.percussion.services.auth.sso;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Consistent snapshot of the stored SSO IdP provider configurations and their registry version
 * (#9798), read in one database transaction. The version drives optimistic concurrency on
 * registry writes so a stale cluster-node snapshot cannot overwrite a concurrent modification.
 *
 * @param version registry version ({@code 0} when no provider state has been recorded yet)
 * @param providers provider id to serialized provider configuration JSON (encrypted secrets only)
 */
public record PSSsoIdpConfigSnapshot(long version, Map<String, String> providers) {

  public PSSsoIdpConfigSnapshot {
    providers =
        providers == null ? Map.of() : java.util.Collections.unmodifiableMap(new LinkedHashMap<>(providers));
  }
}
