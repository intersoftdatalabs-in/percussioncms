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

package com.percussion.rest.scim;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;

/**
 * Strong ETag / {@code meta.version} computation for SCIM resources (#9194, RFC 7644 section
 * 3.14).
 *
 * <p>The tag is derived from the canonical, order-independent state of the resource: any change to
 * a user's email, active flag, groups, externalId, Enterprise User extension, meta.lastModified,
 * or a group's membership, externalId, meta.lastModified produces a new version, and repeated
 * reads of the same state produce the same version. User/group collections are sorted before
 * hashing so re-ordered memberships do not spuriously invalidate a client's ETag.
 */
public final class ScimEtag {

  private static final String USER_TYPE = "User";
  private static final String GROUP_TYPE = "Group";
  private static final int HASH_HEX_CHARS = 32;

  private ScimEtag() {}

  /** Strong quoted ETag for a user resource; {@code null} only when {@code user} is null. */
  public static String forUser(ScimUser user) {
    if (user == null) {
      return null;
    }
    List<String> emails = new ArrayList<>();
    if (user.getEmails() != null) {
      for (ScimEmail email : user.getEmails()) {
        if (email != null && email.getValue() != null && !email.getValue().isBlank()) {
          emails.add(
              normalize(email.getValue().trim())
                  + "|"
                  + normalize(email.getType())
                  + "|"
                  + Boolean.TRUE.equals(email.getPrimary()));
        }
      }
    }
    Collections.sort(emails);
    String canonical =
        String.join(
            "\n",
            USER_TYPE,
            normalize(user.getId()),
            normalize(user.getUserName()),
            normalize(user.getDisplayName()),
            normalize(user.getExternalId()),
            normalize(user.getMeta() == null ? null : user.getMeta().getLastModified()),
            String.valueOf(Boolean.TRUE.equals(user.getActive())),
            String.join(",", emails),
            String.join(",", sortedValues(user.getGroups())),
            enterpriseCanonical(user.getEnterpriseUser()));
    return strong(canonical);
  }

  /** Strong quoted ETag for a group resource; {@code null} only when {@code group} is null. */
  public static String forGroup(ScimGroup group) {
    if (group == null) {
      return null;
    }
    String canonical =
        String.join(
            "\n",
            GROUP_TYPE,
            normalize(group.getId()),
            normalize(group.getDisplayName()),
            normalize(group.getExternalId()),
            normalize(group.getMeta() == null ? null : group.getMeta().getLastModified()),
            String.join(",", sortedValues(group.getMembers())));
    return strong(canonical);
  }

  /** Canonical Enterprise User extension state (#9365); empty when the extension is absent/blank. */
  private static String enterpriseCanonical(ScimEnterpriseUser enterprise) {
    if (enterprise == null || enterprise.isEmpty()) {
      return "";
    }
    ScimEnterpriseManager manager = enterprise.getManager();
    return String.join(
        "|",
        normalize(enterprise.getEmployeeNumber()),
        normalize(enterprise.getCostCenter()),
        normalize(enterprise.getOrganization()),
        normalize(enterprise.getDivision()),
        normalize(enterprise.getDepartment()),
        normalize(manager == null ? null : manager.getValue()),
        normalize(manager == null ? null : manager.getRef()),
        normalize(manager == null ? null : manager.getDisplayName()));
  }

  private static List<String> sortedValues(List<ScimGroupRef> refs) {
    List<String> values = new ArrayList<>();
    if (refs != null) {
      for (ScimGroupRef ref : refs) {
        if (ref != null && ref.getValue() != null && !ref.getValue().isBlank()) {
          values.add(ref.getValue().trim());
        }
      }
    }
    Collections.sort(values);
    return values;
  }

  private static String normalize(String value) {
    return value == null ? "" : value;
  }

  private static String strong(String canonical) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      byte[] hash = digest.digest(canonical.getBytes(StandardCharsets.UTF_8));
      String hex = HexFormat.of().formatHex(hash);
      return "\"" + hex.substring(0, HASH_HEX_CHARS) + "\"";
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 digest unavailable", e);
    }
  }
}
