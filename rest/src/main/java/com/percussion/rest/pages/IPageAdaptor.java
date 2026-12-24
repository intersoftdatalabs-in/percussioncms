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

package com.percussion.rest.pages;

import com.percussion.rest.errors.BackendException;
import com.percussion.share.service.exception.PSDataServiceException;
import java.net.URI;
import java.util.List;

/** Adaptor interface for Page operations. Sunny Sal: "Page adaptor, content ka doctor!" */
public interface IPageAdaptor {

  /** Gets a page by site, path, and page name. */
  Page getPage(URI baseUri, String siteName, String path, String pageName)
      throws BackendException, PSDataServiceException;

  /** Updates or creates a page. */
  Page updatePage(URI baseUri, Page page) throws BackendException, PSDataServiceException;

  /** Deletes a page. */
  void deletePage(URI baseUri, String siteName, String path, String pageName)
      throws BackendException;

  /** Gets a page by id. */
  Page getPage(URI baseUri, String id) throws BackendException;

  /** Renames a page. */
  Page renamePage(URI baseUri, String siteName, String path, String pageName, String newName)
      throws BackendException, PSDataServiceException;

  /** Approves all pages in a folder. */
  int approveAllPages(URI baseUri, String folderPath) throws BackendException;

  /** Archives all pages in a folder. */
  int archiveAllPages(URI baseUri, String folderPath) throws BackendException;

  /** Submits all pages in a folder for review. */
  int submitForReviewAllPages(URI baseUri, String folderPath) throws BackendException;

  /** Changes the template for a page. */
  Page changePageTemplate(URI baseUri, Page page) throws BackendException;

  /** Returns a report of all pages in a site folder. */
  List<String> allPagesReport(URI baseUri, String siteFolderPath) throws BackendException;

  /**
   * Gets the page's layout (body regions) and style (head) overrides for an author who can edit
   * the page. Unlike {@link #getPage(URI, String)}, authorization is page edit assignment
   * (assignee/admin, mirroring itemmanagement field-save semantics) rather than the admin-wide
   * Pages REST gate.
   *
   * @param baseUri the REST base URI, not {@code null}.
   * @param pageId the page id, not blank.
   * @return the scoped layout/style override document, never {@code null}.
   * @throws BackendException when the page or its template cannot be loaded.
   */
  PageLayoutStyleOverrides getPageLayoutStyleOverrides(URI baseUri, String pageId)
      throws BackendException;

  /**
   * Saves page-level layout (body regions) and style (head) overrides for an author who can edit
   * the page, merging only the supplied {@code body} / {@code head} into the current page
   * document.
   *
   * <p>Authorization mirrors itemmanagement field-save semantics: the caller must be an assignee
   * or admin on the page (else HTTP 403), and another user's checkout is a conflict (HTTP 409).
   * A page checked out to the caller stays checked out; if the save had to check it out, it is
   * checked back in afterwards. The server re-enforces the locked template region gate through
   * {@code PageAdaptor.updateRegionInfo} semantics, so locked template regions are never
   * modified. Other page fields are preserved from the current page document.
   *
   * @param baseUri the REST base URI, not {@code null}.
   * @param pageId the page id, not blank.
   * @param overrides the scoped override payload; at least one of {@code body} or {@code head}
   *     must be non-null.
   * @return the persisted scoped override document, never {@code null}.
   * @throws BackendException when the page or its template cannot be loaded or saved.
   */
  PageLayoutStyleOverrides updatePageLayoutStyleOverrides(
      URI baseUri, String pageId, PageLayoutStyleOverrides overrides) throws BackendException;
}
