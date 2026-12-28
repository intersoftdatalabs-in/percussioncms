/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.rest.views;

import java.util.List;

/**
 * Adaptor for CX view design catalog (UI-07 read/write) and view execute façade.
 *
 * <p>Write methods persist through {@code IPSUiDesignWs} create/save/delete views. Execute is
 * unchanged and is not invoked from write.
 */
public interface IViewAdaptor {

  List<ViewDef> listViews();

  /** Resolve by name or GUID string. Returns null if missing/unsafe. */
  ViewDef findViewByKey(String idOrName);

  /**
   * Execute a design view by name, GUID string, or numeric id with optional scope/paging
   * overrides. Loads the view via the views design catalog ({@code IPSUiDesignWs} find/load
   * views) — not the search catalog.
   *
   * <p>Standard (field-criteria) views run through the design search engine. Custom-URL views
   * invoke a path-safe classic application resource and map rows to Explorer items.
   * Inbox-family {@code sys_cxViews} catalog keys stay executable for any operator. User
   * custom URL views require Admin.
   *
   * @param idOrName view key (same rules as {@link #findViewByKey})
   * @param request optional overrides; {@code null} treated as empty defaults by implementations
   * @return paged results, or {@code null} when the view is missing/unsafe
   * @throws IllegalArgumentException when the body is invalid or the custom URL is unsafe
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when a non-Admin executes a user
   *     custom URL view
   */
  ViewExecuteResult executeView(String idOrName, ViewExecuteRequest request);

  /**
   * Admin. Create and persist a CX view ({@code createViews} then {@code saveViews}). Standard
   * (field-criteria) views omit {@code url}. User custom URL views require {@code url} (type
   * {@code CustomView} or {@code customView=true}). Packaged Inbox-family names and {@code
   * sys_cxViews} page URLs are conflict (not created).
   *
   * @param body required; {@code name} is the unique catalog key
   * @return the persisted view
   */
  ViewDef createView(ViewDef body);

  /**
   * Admin. Update and persist a CX view by name or GUID ({@code loadViews} lock, {@code
   * saveViews} release). Does not steal another user's lock. Inbox-family and packaged {@code
   * sys_cxViews} catalog keys and packaged Inbox-family URLs are not mutated. User custom URL
   * views may update a non-packaged {@code url}.
   *
   * @param idOrName catalog key (same rules as {@link #findViewByKey})
   * @param body required writable fields (label, description, type, displayFormat, parentCategory,
   *     maximumResultSize, caseSensitive, userCustomizable, useExternalSearch, url). Omitted
   *     fields preserve stored values; an explicit non-zero {@code parentCategory} outside 1–4 or
   *     a {@code maximumResultSize} below -1 is 400.
   * @return the persisted view, or {@code null} when missing/unsafe
   */
  ViewDef saveView(String idOrName, ViewDef body);

  /**
   * Admin. Rename a custom CX view by name or GUID ({@code loadViews} lock, rename, {@code
   * saveViews} release). Does not steal another user's lock. Label, description, type,
   * display format, url, and field criteria are unchanged. Inbox-family and packaged {@code
   * sys_cxViews} views cannot be renamed.
   *
   * @param idOrName catalog key (same rules as {@link #findViewByKey})
   * @param newName required new unique name (no whitespace or wildcards)
   * @return the renamed view, or {@code null} when missing/unsafe
   * @throws IllegalArgumentException when the new name is invalid
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not an Admin
   *     (or has no session/user) or the view is packaged/system, {@code 409} when the new
   *     name is already used or the design lock is held by another user
   */
  ViewDef renameView(String idOrName, String newName);

  /**
   * Admin. Copy a CX view by name or GUID into a new unique editable view ({@code createViews}
   * then {@code saveViews}). Clones type, label, description, display format, custom URL,
   * FTS/folder-scope options, and field criteria. Packaged/system standard views can be cloned
   * into editable user copies; protected Inbox-family custom URL views cannot. The source is not
   * locked or modified.
   *
   * @param idOrName catalog key (same rules as {@link #findViewByKey})
   * @param newName required new unique name (no whitespace or wildcards)
   * @return the persisted copy, or {@code null} when the source is missing/unsafe
   * @throws IllegalArgumentException when the new name is invalid
   * @throws jakarta.ws.rs.WebApplicationException {@code 403} when the caller is not an Admin or
   *     has no session/user; {@code 409} when the target name is already used, the target/source
   *     is a packaged/protected view, or the design lock is held by another user
   */
  ViewDef copyView(String idOrName, String newName);

  /**
   * Admin. Delete a CX view by name or GUID ({@code deleteViews}, {@code
   * ignoreDependencies=false}). Does not steal another user's lock. Inbox-family and packaged
   * {@code sys_cxViews} catalog keys return conflict (not deleted).
   *
   * @param idOrName catalog key (same rules as {@link #findViewByKey})
   * @return {@code true} when deleted, {@code false} when missing/unsafe
   */
  boolean deleteView(String idOrName);
}
