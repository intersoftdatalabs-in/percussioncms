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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.scim;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Authenticated SCIM bearer-token principal (#9366): the non-secret token identifier and name
 * plus the scopes granted to the presented token. Token material is never carried here.
 */
public final class ScimTokenPrincipal {

  private final String tokenId;
  private final String tokenName;
  private final Set<String> scopes;

  public ScimTokenPrincipal(String tokenId, String tokenName, Collection<String> scopes) {
    this.tokenId = tokenId;
    this.tokenName = tokenName;
    Set<String> copy = new LinkedHashSet<>();
    if (scopes != null) {
      for (String scope : scopes) {
        String normalized = ScimScopes.normalize(scope);
        if (normalized != null) {
          copy.add(normalized);
        }
      }
    }
    this.scopes = Set.copyOf(copy);
  }

  public String getTokenId() {
    return tokenId;
  }

  public String getTokenName() {
    return tokenName;
  }

  public Set<String> getScopes() {
    return scopes;
  }

  /** True when this principal was granted {@code scope}. */
  public boolean hasScope(String scope) {
    String normalized = ScimScopes.normalize(scope);
    return normalized != null && scopes.contains(normalized);
  }
}
