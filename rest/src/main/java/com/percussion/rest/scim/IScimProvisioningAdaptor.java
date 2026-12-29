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
 *
 * <p>Mutation methods accept an optional raw {@code If-Match} value for optimistic concurrency
 * (#9194, RFC 7644 section 3.14): when present and stale the adaptor throws a 412 {@link
 * ScimException} without mutating state. The two-argument overloads are the unconditional
 * convenience form (no {@code If-Match}).
 *
 * <p>{@code POST /.search} (RFC 7644 section 3.4.3, #9365) reuses the list overloads: the {@link
 * #searchUsers(ScimSearchRequest)} / {@link #searchGroups(ScimSearchRequest)} defaults delegate to
 * the projected list overloads, and production implementations override them to return the
 * unprojected page so the HTTP resources can annotate ETag/meta before projecting (the same reason
 * the resources call the five-argument list overloads, #9275).
 */
public interface IScimProvisioningAdaptor {

  /**
   * Validate the {@code Authorization} header. The header must carry {@code Bearer <token>} for a
   * configured, unexpired named token while SCIM provisioning is enabled.
   *
   * @return the authenticated non-secret token principal (id, name, granted scopes)
   * @throws ScimException 401 when disabled, unconfigured, malformed, expired, revoked, or
   *     mismatched
   */
  ScimTokenPrincipal authenticate(String authorizationHeader);

  /**
   * Enforce that the authenticated principal carries {@code requiredScope} (#9366). Default
   * implementation checks the principal's scopes; production implementations also emit a
   * structured scope-denial audit event before throwing.
   *
   * @throws ScimException 403 when the scope is missing, 401 when no principal is present
   */
  default void requireScope(ScimTokenPrincipal principal, String requiredScope) {
    if (principal == null) {
      throw ScimException.unauthenticated();
    }
    if (!principal.hasScope(requiredScope)) {
      throw ScimException.forbiddenScope(requiredScope);
    }
  }

  /** List users with optional SCIM filter and 1-based pagination. */
  ScimUserListResponse listUsers(String filter, int startIndex, int count);

  /**
   * List users with optional SCIM filter, 1-based pagination, and RFC 7644 sorting (#9242):
   * {@code sortBy} names an allowlisted attribute and {@code sortOrder} is {@code ascending} or
   * {@code descending} (blank means ascending). Sorting is deterministic and applied before
   * pagination. The default delegates to the unsorted overload so existing implementations keep
   * compiling; production implementations override it.
   *
   * @throws ScimException 400 {@code invalidValue} on an unsupported sort attribute or order
   */
  default ScimUserListResponse listUsers(
      String filter, int startIndex, int count, String sortBy, String sortOrder) {
    return listUsers(filter, startIndex, count);
  }

  /**
   * List users with RFC 7644 section 3.9 {@code attributes} / {@code excludedAttributes}
   * projection (#9275) applied to each returned resource. The default delegates to the sorted
   * overload and projects via {@link ScimAttributeProjection}; production implementations
   * override it so projection runs against the filtered/sorted page in the adaptor. The HTTP
   * resources apply the same projection after ETag/meta annotation so {@code meta.version} and
   * the {@code ETag} header stay projection-invariant.
   *
   * @throws ScimException 400 {@code invalidValue} on a malformed projection attribute name
   */
  default ScimUserListResponse listUsers(
      String filter,
      int startIndex,
      int count,
      String sortBy,
      String sortOrder,
      String attributes,
      String excludedAttributes) {
    ScimUserListResponse list = listUsers(filter, startIndex, count, sortBy, sortOrder);
    if (list != null && list.getResources() != null) {
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
      for (ScimUser user : list.getResources()) {
        projection.applyToUser(user);
      }
    }
    return list;
  }

  /**
   * Search users via {@code POST /Users/.search} (#9365, RFC 7644 section 3.4.3). The default
   * delegates to the projected list overload; production implementations override it to return the
   * unprojected page (the resource annotates meta/ETag, then projects).
   *
   * @throws ScimException 400 {@code invalidValue} on an invalid SearchRequest (bad schemas,
   *     out-of-range pagination, malformed projection names), 400 {@code invalidFilter} on a bad
   *     filter
   */
  default ScimUserListResponse searchUsers(ScimSearchRequest request) {
    ScimSearchRequest valid = ScimSearchRequest.requireValid(request);
    return listUsers(
        valid.getFilter(),
        valid.effectiveStartIndex(),
        valid.effectiveCount(),
        valid.getSortBy(),
        valid.getSortOrder(),
        valid.attributesParameter(),
        valid.excludedAttributesParameter());
  }

  /**
   * One user by SCIM id (CMS user name).
   *
   * @throws ScimException 404 unknown id
   */
  ScimUser getUser(String id);

  /**
   * One user by SCIM id with RFC 7644 section 3.9 projection (#9275); see {@link
   * #listUsers(String, int, int, String, String, String, String)}.
   *
   * @throws ScimException 400 {@code invalidValue} on a malformed projection attribute name, 404
   *     unknown id
   */
  default ScimUser getUser(String id, String attributes, String excludedAttributes) {
    return ScimAttributeProjection.projectUser(getUser(id), attributes, excludedAttributes);
  }

  /**
   * Create a user. Groups must already exist as CMS roles.
   *
   * @throws ScimException 400 invalid userName/groups, 409 duplicate userName
   */
  ScimUser createUser(ScimUser user);

  /** Unconditional {@link #replaceUser(String, ScimUser, String)} (no {@code If-Match}). */
  default ScimUser replaceUser(String id, ScimUser user) {
    return replaceUser(id, user, null);
  }

  /**
   * Replace a user's email, groups, and password (when supplied). {@code active=false} revokes
   * the user's CMS sessions immediately (SESSION_VERSION bump).
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 404 unknown id, 400 invalid body/groups, 412 If-Match mismatch
   */
  ScimUser replaceUser(String id, ScimUser user, String ifMatch);

  /** Unconditional {@link #patchUser(String, List, String)} (no {@code If-Match}). */
  default ScimUser patchUser(String id, List<ScimPatchOp> ops) {
    return patchUser(id, ops, null);
  }

  /**
   * Apply PATCH operations (active, displayName, emails, groups, password).
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 400 invalid patch, 404 unknown id, 412 If-Match mismatch
   */
  ScimUser patchUser(String id, List<ScimPatchOp> ops, String ifMatch);

  /** Unconditional {@link #deleteUser(String, String)} (no {@code If-Match}). */
  default void deleteUser(String id) {
    deleteUser(id, null);
  }

  /**
   * Deprovision a user: revoke CMS sessions (SESSION_VERSION bump), then delete the CMS user.
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 404 unknown id, 412 If-Match mismatch
   */
  void deleteUser(String id, String ifMatch);

  /** List groups (CMS roles) with optional SCIM filter and 1-based pagination. */
  ScimGroupListResponse listGroups(String filter, int startIndex, int count);

  /**
   * List groups with optional SCIM filter, 1-based pagination, and RFC 7644 sorting (#9242); see
   * {@link #listUsers(String, int, int, String, String)}.
   *
   * @throws ScimException 400 {@code invalidValue} on an unsupported sort attribute or order
   */
  default ScimGroupListResponse listGroups(
      String filter, int startIndex, int count, String sortBy, String sortOrder) {
    return listGroups(filter, startIndex, count);
  }

  /**
   * List groups with RFC 7644 section 3.9 projection (#9275); see {@link #listUsers(String, int,
   * int, String, String, String, String)}.
   *
   * @throws ScimException 400 {@code invalidValue} on a malformed projection attribute name
   */
  default ScimGroupListResponse listGroups(
      String filter,
      int startIndex,
      int count,
      String sortBy,
      String sortOrder,
      String attributes,
      String excludedAttributes) {
    ScimGroupListResponse list = listGroups(filter, startIndex, count, sortBy, sortOrder);
    if (list != null && list.getResources() != null) {
      ScimAttributeProjection projection =
          ScimAttributeProjection.parse(attributes, excludedAttributes, ScimGroup.SCHEMA);
      for (ScimGroup group : list.getResources()) {
        projection.applyToGroup(group);
      }
    }
    return list;
  }

  /**
   * Search groups via {@code POST /Groups/.search} (#9365, RFC 7644 section 3.4.3); see {@link
   * #searchUsers(ScimSearchRequest)}.
   *
   * @throws ScimException 400 {@code invalidValue} on an invalid SearchRequest, 400 {@code
   *     invalidFilter} on a bad filter
   */
  default ScimGroupListResponse searchGroups(ScimSearchRequest request) {
    ScimSearchRequest valid = ScimSearchRequest.requireValid(request);
    return listGroups(
        valid.getFilter(),
        valid.effectiveStartIndex(),
        valid.effectiveCount(),
        valid.getSortBy(),
        valid.getSortOrder(),
        valid.attributesParameter(),
        valid.excludedAttributesParameter());
  }

  /**
   * One group by SCIM id (CMS role name).
   *
   * @throws ScimException 404 unknown id
   */
  ScimGroup getGroup(String id);

  /**
   * One group by SCIM id with RFC 7644 section 3.9 projection (#9275); see {@link
   * #getUser(String, String, String)}.
   *
   * @throws ScimException 400 {@code invalidValue} on a malformed projection attribute name, 404
   *     unknown id
   */
  default ScimGroup getGroup(String id, String attributes, String excludedAttributes) {
    return ScimAttributeProjection.projectGroup(getGroup(id), attributes, excludedAttributes);
  }

  /**
   * Create a group (CMS role). Members must already exist as CMS users.
   *
   * @throws ScimException 400 invalid displayName/members, 409 duplicate role
   */
  ScimGroup createGroup(ScimGroup group);

  /** Unconditional {@link #replaceGroup(String, ScimGroup, String)} (no {@code If-Match}). */
  default ScimGroup replaceGroup(String id, ScimGroup group) {
    return replaceGroup(id, group, null);
  }

  /**
   * Replace a group's membership. Role names are immutable (displayName must match the id).
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 404 unknown id, 400 displayName mismatch or unknown member, 412
   *     If-Match mismatch
   */
  ScimGroup replaceGroup(String id, ScimGroup group, String ifMatch);

  /** Unconditional {@link #patchGroup(String, List, String)} (no {@code If-Match}). */
  default ScimGroup patchGroup(String id, List<ScimPatchOp> ops) {
    return patchGroup(id, ops, null);
  }

  /**
   * Apply PATCH operations (members).
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 400 invalid patch, 404 unknown id, 412 If-Match mismatch
   */
  ScimGroup patchGroup(String id, List<ScimPatchOp> ops, String ifMatch);

  /** Unconditional {@link #deleteGroup(String, String)} (no {@code If-Match}). */
  default void deleteGroup(String id) {
    deleteGroup(id, null);
  }

  /**
   * Delete a group (CMS role link). System roles cannot be deleted.
   *
   * @param ifMatch optional raw {@code If-Match} header value; stale value fails with 412 without
   *     mutating state
   * @throws ScimException 404 unknown id, 400 system role, 412 If-Match mismatch
   */
  void deleteGroup(String id, String ifMatch);
}
