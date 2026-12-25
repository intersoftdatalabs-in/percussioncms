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

import java.util.List;

/**
 * Adaptor for SCIM 2.0 user/group provisioning (#9124, parent #8977). Every method is called only
 * after {@link #authenticate(String)} succeeds; authentication uses the bearer token issued from
 * Admin SCIM configuration (stored hashed, constant-time compared), never a CMS session.
 * Failures are {@link ScimException}s so resources can emit the SCIM error schema.
 */
public interface IScimProvisioningAdaptor {

  /**
   * Validate the {@code Authorization} header. The header must carry {@code Bearer <token>} for a
   * token that is currently configured while SCIM provisioning is enabled.
   *
   * @throws ScimException 401 when disabled, unconfigured, malformed, or mismatched
   */
  void authenticate(String authorizationHeader);

  /** List users with optional SCIM filter and 1-based pagination. */
  ScimUserListResponse listUsers(String filter, int startIndex, int count);

  /**
   * One user by SCIM id (CMS user name).
   *
   * @throws ScimException 404 unknown id
   */
  ScimUser getUser(String id);

  /**
   * Create a user. Groups must already exist as CMS roles.
   *
   * @throws ScimException 400 invalid userName/groups, 409 duplicate userName
   */
  ScimUser createUser(ScimUser user);

  /**
   * Replace a user's email, groups, and password (when supplied). {@code active=false} revokes
   * the user's CMS sessions immediately (SESSION_VERSION bump).
   *
   * @throws ScimException 404 unknown id, 400 invalid body/groups
   */
  ScimUser replaceUser(String id, ScimUser user);

  /** Apply PATCH operations (active, displayName, emails, groups, password). */
  ScimUser patchUser(String id, List<ScimPatchOp> ops);

  /**
   * Deprovision a user: revoke CMS sessions (SESSION_VERSION bump), then delete the CMS user.
   *
   * @throws ScimException 404 unknown id
   */
  void deleteUser(String id);

  /** List groups (CMS roles) with optional SCIM filter and 1-based pagination. */
  ScimGroupListResponse listGroups(String filter, int startIndex, int count);

  /**
   * One group by SCIM id (CMS role name).
   *
   * @throws ScimException 404 unknown id
   */
  ScimGroup getGroup(String id);

  /**
   * Create a group (CMS role). Members must already exist as CMS users.
   *
   * @throws ScimException 400 invalid displayName/members, 409 duplicate role
   */
  ScimGroup createGroup(ScimGroup group);

  /**
   * Replace a group's membership. Role names are immutable (displayName must match the id).
   *
   * @throws ScimException 404 unknown id, 400 displayName mismatch or unknown member
   */
  ScimGroup replaceGroup(String id, ScimGroup group);

  /** Apply PATCH operations (members). */
  ScimGroup patchGroup(String id, List<ScimPatchOp> ops);

  /**
   * Delete a group (CMS role link). System roles cannot be deleted.
   *
   * @throws ScimException 404 unknown id, 400 system role
   */
  void deleteGroup(String id);
}
