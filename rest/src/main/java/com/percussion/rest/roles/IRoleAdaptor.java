/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.rest.roles;

import com.percussion.rest.errors.BackendException;
import java.net.URI;
import java.util.List;

/** Adaptor interface for Role operations. Sunny Sal: "Role ka adaptor, permissions ka factor!" */
public interface IRoleAdaptor {

  /** Gets a role by name. */
  Role getRole(URI baseUri, String roleName) throws BackendException;

  /**
   * Updates an existing role's description only. Membership, home page, and name are left as
   * stored. Does not create a missing role and does not rename.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the name is blank or the description is
   *     longer than 255 characters, or when the role service rejects the update; 403 when the
   *     caller is not Admin; 404 when no role has that exact name
   */
  Role updateRole(URI baseUri, Role role);

  /**
   * Updates an existing role's home page only. Description, membership, and name are left as
   * stored. A blank home page clears the stored value. Does not create a missing role and does not
   * rename.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the name is blank or the home page is
   *     not a known landing page, or when the role service rejects the update; 403 when the caller
   *     is not Admin; 404 when no role has that exact name
   */
  Role updateRoleHomePage(URI baseUri, Role role);

  /**
   * Adds one existing user to an existing role. Description, home page, name, and the other
   * members stay as stored. Does not remove users, does not create a missing role, and does not
   * create a user.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the role name is blank, the user name
   *     is blank, more than one user is supplied, or the user is not a known user; 403 when the
   *     caller is not Admin; 404 when no role has that exact name; 409 when that user is already a
   *     member
   */
  Role addRoleUser(URI baseUri, Role role);

  /**
   * Removes one existing member from an existing role. Description, home page, name, and the other
   * members stay as stored. Does not add users, does not create a missing role, and does not
   * delete the role.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the role name is blank, the user name
   *     is blank, more than one user is supplied, the user is unknown, or the user is not a
   *     member; 403 when the caller is not Admin; 404 when no role has that exact name; 409 when
   *     removal would leave that user unable to log in, or when the caller would remove themselves
   *     from Admin
   */
  Role removeRoleUser(URI baseUri, Role role);

  /**
   * Creates a role via the role service create path.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the name is blank or rejected by role
   *     validation (including a duplicate name); 403 when the caller is not Admin
   */
  Role createRole(URI baseUri, Role role) throws BackendException;

  /**
   * Whether a role with this exact name is already defined.
   *
   * @param roleName role name; blank is never defined
   * @return {@code true} when the security catalog has that exact name
   * @throws jakarta.ws.rs.WebApplicationException 500 when the catalog lookup fails
   */
  boolean roleExists(URI baseUri, String roleName);

  /**
   * Deletes one CMS role. A directory-backed group loses only the CMS link.
   *
   * @throws jakarta.ws.rs.WebApplicationException 400 when the name is blank or the role is a
   *     system role ({@code System} or {@code Default}); 403 when the caller is not Admin; 404
   *     when no role has that exact name; 409 when delete would strand users or a workflow still
   *     assigns the role
   */
  void deleteRole(URI baseUri, String roleName) throws BackendException;

  /**
   * Finds roles whose names match {@code pattern} (SQL-LIKE: {@code %} any sequence, {@code _} a
   * single character, case-insensitive; {@code *} is an alias for {@code %}). A {@code null},
   * blank, {@code *}, or {@code %} pattern matches every defined role.
   *
   * @param pattern decoded wild-card pattern, or {@code null}/blank for all roles
   * @return matching roles, never {@code null} in the production implementation
   */
  List<Role> findRoles(URI baseUri, String pattern) throws BackendException;

  /**
   * Admin SE-03 browse catalog: roles with community / workflow / unassigned grouping metadata.
   *
   * @param baseUri request base URI (unused today; kept for adaptor parity)
   * @param groupFilter optional {@link RoleBrowseGroup} wire value; blank means all groups
   * @return catalog never null; empty roles when none match
   * @throws jakarta.ws.rs.WebApplicationException 403 when caller is not Admin; 400 when filter is
   *     invalid
   */
  RoleBrowseCatalog browseRoles(URI baseUri, String groupFilter);
}
