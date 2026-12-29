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

import java.util.List;
import java.util.Locale;

/**
 * Allowlisted SCIM 2.0 bearer-token scopes (#9366, parent #8977). Each named token carries a
 * subset so operators can run least-privilege integrations (for example a read-only directory
 * auditor vs a full provisioning connector). Scope values are wire identifiers and are never
 * localized.
 */
public final class ScimScopes {

  /** Read users / groups: GET list/single and POST /.search endpoints. */
  public static final String USERS_READ = "users:read";

  /** Create, replace, patch, and deprovision users. */
  public static final String USERS_WRITE = "users:write";

  /** Read groups (CMS roles). */
  public static final String GROUPS_READ = "groups:read";

  /** Create, replace, patch, and delete groups. */
  public static final String GROUPS_WRITE = "groups:write";

  /** Execute {@code POST /scim/v2/Bulk} (in addition to each operation's resource scope). */
  public static final String BULK = "bulk";

  /** Canonical order used for validation, storage, and display. */
  public static final List<String> ALL =
      List.of(USERS_READ, USERS_WRITE, GROUPS_READ, GROUPS_WRITE, BULK);

  private ScimScopes() {}

  /** Trimmed, lower-cased scope token, or {@code null} when the input is blank. */
  public static String normalize(String raw) {
    if (raw == null) {
      return null;
    }
    String trimmed = raw.trim().toLowerCase(Locale.ROOT);
    return trimmed.isEmpty() ? null : trimmed;
  }

  /** True when {@code scope} (after trimming/lower-casing) is one of {@link #ALL}. */
  public static boolean isSupported(String scope) {
    String normalized = normalize(scope);
    return normalized != null && ALL.contains(normalized);
  }
}
