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

// REFACTORED: CP-JAVA11

package com.percussion.rest.displayformat;

import com.percussion.cms.PSCmsException;
import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSErrorResultsException;
import java.util.List;

/** Adaptor interface for DisplayFormat operations. */
public interface IDisplayFormatAdaptor {

  List<DisplayFormat> createDisplayFormats(List<String> names, String session, String user);

  /**
   * Admin create: persist a new display format (Workbench Finish, not an unsaved stub) via {@code
   * IPSUiDesignWs.createDisplayFormats} then {@code saveDisplayFormats}.
   *
   * @param body JSON body; {@code name} (or {@code internalName}) required, unique, no whitespace
   *     or wildcards
   * @return persisted display format
   */
  DisplayFormat createDisplayFormat(DisplayFormat body);

  /**
   * Admin update by internal name or GUID. Name is not renamed on PUT. Loads with a design lock
   * ({@code overrideLock=false}) and releases on save.
   *
   * @param idOrName catalog key
   * @param body fields to apply ({@code label}/{@code displayName}, {@code description})
   * @return updated format, or {@code null} when missing
   */
  DisplayFormat updateDisplayFormat(String idOrName, DisplayFormat body);

  /**
   * Admin copy by internal name or GUID into a new unique editable display format. Clones label,
   * description, columns (with per-column properties and default sort), allowed communities, and
   * usage flags. The source is not locked or modified and may be a packaged/system format.
   *
   * @param idOrName source catalog key
   * @param targetName new unique display format name
   * @return the persisted copy, or {@code null} when the source is missing/unsafe
   * @throws IllegalArgumentException when the target name is blank, invalid, or has whitespace/
   *     wildcards/path characters
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not an Admin or
   *     has no session/user; {@code 409} when the target name is already used or the design lock
   *     cannot be persisted
   */
  DisplayFormat copyDisplayFormat(String idOrName, String targetName);

  /**
   * Admin rename by internal name or GUID through design-WS lock/load/save. Label, description,
   * columns, default sort, allowed communities, and usage flags are unchanged. Packaged/system
   * display formats cannot be renamed.
   *
   * @param idOrName source catalog key
   * @param newName new unique display format name
   * @return the renamed format, or {@code null} when the source is missing/unsafe
   * @throws IllegalArgumentException when the new name is blank or invalid
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not an Admin,
   *     has no session/user, or the source/target is a packaged/system format; {@code 409} when
   *     the new name is already used or the design lock is held by another user
   */
  DisplayFormat renameDisplayFormat(String idOrName, String newName);

  /**
   * Admin delete by internal name or GUID. Resolves a persisted DISPLAYID before
   * calling design-WS delete (never an empty id list). Does not steal another
   * user's lock.
   *
   * @param idOrName catalog key
   * @return {@code true} when deleted, {@code false} when not found
   */
  boolean deleteDisplayFormat(String idOrName);

  void deleteDisplayFormats(
      List<IPSGuid> ids, boolean ignoreDependencies, String session, String user);

  List<DisplayFormat> findAllDisplayFormats()
      throws PSCmsException, PSErrorResultsException, PSUnknownNodeTypeException;

  DisplayFormat findDisplayFormat(IPSGuid id) throws PSCmsException, PSUnknownNodeTypeException;

  DisplayFormat findDisplayFormat(String name) throws PSCmsException, PSUnknownNodeTypeException;

  /**
   * Resolve by internal name or GUID string. Returns {@code null} if missing or unsafe key. Does
   * not throw for not-found (resource maps null → generic 404).
   */
  DisplayFormat findDisplayFormatByKey(String idOrName);

  void saveDisplayFormats(
      List<DisplayFormat> displayFormats, boolean release, String session, String user);
}
