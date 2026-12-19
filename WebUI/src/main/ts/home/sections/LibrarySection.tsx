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

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  contentItemId,
  fetchFolderChildren,
  fetchSites,
  formatApiError,
  isBookmarkableItem,
} from "../../api/home/homeApi";
import type { ContentListItem, SiteSummary } from "../../api/home/types";
import {
  cmsPathSegments,
  normalizeCmsPath,
  parentCmsPath,
} from "../create/filenameUtils";
import { message, MSG } from "../../i18n/message";
import { ContentListRow } from "../components/ContentListRow";
import { useBookmarks, type UseBookmarksResult } from "../hooks/useBookmarks";
import {
  useHomeRowActions,
  type UseHomeRowActionsResult,
} from "../hooks/useHomeRowActions";
import {
  actionButtonStyle,
  emptyStateStyle,
  errorStyle,
  itemActionsStyle,
  listItemStyle,
  listStyle,
  sectionHintStyle,
} from "../home.styles";

export interface LibrarySectionProps {
  isAdmin?: boolean;
  onOpenItem?: (item: ContentListItem) => void;
  onPreviewItem?: (item: ContentListItem) => Promise<void>;
  onCopyItem?: (item: ContentListItem) => Promise<void>;
  onDeleteItem?: (item: ContentListItem) => Promise<void>;
}

type PathSetter = React.Dispatch<React.SetStateAction<string | null>>;
type ChildListSetter = React.Dispatch<React.SetStateAction<ContentListItem[]>>;

function resetLibraryRoot(
  setPath: PathSetter,
  setChildren: ChildListSetter,
  setError: React.Dispatch<React.SetStateAction<string | null>>,
): void {
  setPath(null);
  setChildren([]);
  setError(null);
}

/**
 * Resolve a breadcrumb click to the folder path to load, or null when the
 * target is the site-list root.
 */
function breadcrumbPathFor(segments: string[], index: number): string | null {
  if (index < 0) {
    return null;
  }
  // index 0 is "Sites" — not a browsable folder alone; require site name
  if (index === 0 && segments[0]?.toLowerCase() === "sites") {
    return null;
  }
  const next = `/${segments.slice(0, index + 1).join("/")}`;
  // /Sites alone → site list
  if (/^\/Sites$/i.test(next)) {
    return null;
  }
  return next;
}

interface ResolvedChild {
  childPath: string;
  isFolder: boolean;
  id: string | null;
  rowItem: ContentListItem;
}

function resolveChild(
  child: ContentListItem,
  path: string,
  index: number,
): ResolvedChild {
  const name = child.name || child.title || `item-${index}`;
  const childPath =
    (child.path as string) || `${path}/${name}`.replace(/\/+/g, "/");
  const isFolder =
    child.folder === true ||
    child.type === "Folder" ||
    String(child.type).toLowerCase() === "folder";
  const id = contentItemId(child);
  const rowItem: ContentListItem = {
    ...child,
    path: child.path ?? childPath,
  };
  return { childPath, isFolder, id, rowItem };
}

function childRowKey(
  child: ContentListItem,
  path: string,
  index: number,
): string {
  const { childPath, id } = resolveChild(child, path, index);
  return String(id ?? childPath);
}

function siteRowKey(site: SiteSummary): string {
  return String(site.id ?? site.siteId ?? site.name);
}

function refreshIfOpen(
  pathRef: { current: string | null },
  loadFolder: (folderPath: string) => Promise<void>,
): () => Promise<void> {
  return async () => {
    if (pathRef.current) {
      await loadFolder(pathRef.current);
    }
  };
}

interface LibraryStatusBannersProps {
  bookmarksError: string | null;
  rowActionError: string | null;
  rowActionNotice: string | null;
}

function LibraryStatusBanners({
  bookmarksError,
  rowActionError,
  rowActionNotice,
}: LibraryStatusBannersProps): React.ReactElement {
  return (
    <>
      {bookmarksError && (
        <p role="alert" style={errorStyle} data-testid="home-library-bookmark-error">
          {bookmarksError}
        </p>
      )}
      {rowActionError && (
        <p role="alert" style={errorStyle} data-testid="home-library-row-action-error">
          {rowActionError}
        </p>
      )}
      {rowActionNotice && (
        <p role="status" data-testid="home-library-row-action-notice">
          {rowActionNotice}
        </p>
      )}
    </>
  );
}

interface LibrarySitesListProps {
  sites: SiteSummary[];
  isAdmin: boolean;
  onOpenSite: (siteName: string) => void;
}

function LibrarySitesList({
  sites,
  isAdmin,
  onOpenSite,
}: LibrarySitesListProps): React.ReactElement {
  if (sites.length === 0) {
    return (
      <p style={emptyStateStyle} data-testid="home-library-empty">
        {isAdmin ? message(MSG.NO_SITES_ADMIN) : message(MSG.LIBRARY_EMPTY)}
      </p>
    );
  }
  return (
    <div data-testid="home-library-sites">
      <p style={sectionHintStyle}>{message(MSG.LIBRARY_HELP)}</p>
      <ul
        style={listStyle}
        aria-label={message(MSG.SECTION_LIBRARY)}
        data-testid="home-library-site-list"
      >
        {sites.map((site) => (
          <li key={siteRowKey(site)} style={listItemStyle}>
            <span style={{ fontWeight: 600 }}>{site.name}</span>
            <div style={itemActionsStyle}>
              <button
                type="button"
                style={actionButtonStyle("primary")}
                data-testid="home-library-open-site"
                onClick={() => onOpenSite(site.name)}
              >
                {message(MSG.OPEN_ITEM)}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface LibraryBreadcrumbProps {
  path: string;
  segments: string[];
  onUp: () => void;
  onBack: () => void;
  onSegment: (index: number) => void;
}

function LibraryBreadcrumb({
  path,
  segments,
  onUp,
  onBack,
  onSegment,
}: LibraryBreadcrumbProps): React.ReactElement {
  return (
    <>
      <nav
        style={{
          ...sectionHintStyle,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
        }}
        aria-label={message(MSG.LIBRARY_BREADCRUMB)}
        data-testid="home-library-breadcrumb"
      >
        <button
          type="button"
          style={actionButtonStyle("ghost")}
          data-testid="home-library-up"
          onClick={onUp}
        >
          ← {message(MSG.LIBRARY_UP)}
        </button>
        <button
          type="button"
          style={actionButtonStyle("ghost")}
          data-testid="home-library-back"
          onClick={onBack}
        >
          {message(MSG.SECTION_LIBRARY)}
        </button>
        {segments.map((seg, i) => (
          <React.Fragment key={`${seg}-${i}`}>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              style={{
                ...actionButtonStyle("ghost"),
                fontWeight: i === segments.length - 1 ? 600 : 400,
              }}
              data-testid={`home-library-crumb-${i}`}
              onClick={() => onSegment(i)}
            >
              {seg}
            </button>
          </React.Fragment>
        ))}
      </nav>
      <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: "#666" }}>
        <code data-testid="home-library-path">{path}</code>
      </p>
    </>
  );
}

interface LibraryChildRowProps {
  child: ContentListItem;
  path: string;
  index: number;
  onOpenItem?: (item: ContentListItem) => void;
  bookmarks: UseBookmarksResult;
  rowActions: UseHomeRowActionsResult;
  openFolder: (folderPath: string) => void;
}

function LibraryChildRow({
  child,
  path,
  index,
  onOpenItem,
  bookmarks,
  rowActions,
  openFolder,
}: LibraryChildRowProps): React.ReactElement {
  const { childPath, isFolder, id, rowItem } = resolveChild(
    child,
    path,
    index,
  );
  if (isFolder) {
    return (
      <ContentListRow
        item={{ ...rowItem, folder: true }}
        index={index}
        testIdPrefix="home-library"
        primaryAction={
          <button
            type="button"
            style={actionButtonStyle("primary")}
            data-testid="home-library-open-folder"
            onClick={() => openFolder(childPath)}
          >
            {message(MSG.OPEN_ITEM)}
          </button>
        }
      />
    );
  }
  return (
    <ContentListRow
      item={rowItem}
      index={index}
      onOpenItem={onOpenItem}
      bookmarkMode={isBookmarkableItem(rowItem) ? "toggle" : "none"}
      isBookmarked={bookmarks.isBookmarked(rowItem)}
      bookmarkPending={id != null && bookmarks.pendingIds.has(id)}
      onBookmark={(row) => {
        void bookmarks.toggleBookmark(row);
      }}
      onPreview={(row) => {
        void rowActions.previewItem(row);
      }}
      onCopy={(row) => {
        void rowActions.copyItem(row);
      }}
      onDelete={(row) => {
        void rowActions.deleteItemByRow(row);
      }}
      rowActionPending={rowActions.pendingFor(rowItem)}
      testIdPrefix="home-library"
    />
  );
}

interface LibraryChildrenListProps {
  loading: boolean;
  items: ContentListItem[];
  path: string;
  onOpenItem?: (item: ContentListItem) => void;
  bookmarks: UseBookmarksResult;
  rowActions: UseHomeRowActionsResult;
  openFolder: (folderPath: string) => void;
}

function LibraryChildrenList({
  loading,
  items,
  path,
  onOpenItem,
  bookmarks,
  rowActions,
  openFolder,
}: LibraryChildrenListProps): React.ReactElement {
  if (loading) {
    return <p role="status">{message(MSG.LOADING)}</p>;
  }
  if (items.length === 0) {
    return (
      <p style={emptyStateStyle} data-testid="home-library-folder-empty">
        {message(MSG.LIBRARY_FOLDER_EMPTY)}
      </p>
    );
  }
  return (
    <ul style={listStyle} data-testid="home-library-children">
      {items.map((child, index) => (
        <LibraryChildRow
          key={childRowKey(child, path, index)}
          child={child}
          path={path}
          index={index}
          onOpenItem={onOpenItem}
          bookmarks={bookmarks}
          rowActions={rowActions}
          openFolder={openFolder}
        />
      ))}
    </ul>
  );
}

export function LibrarySection({
  isAdmin = false,
  onOpenItem,
  onPreviewItem,
  onCopyItem,
  onDeleteItem,
}: LibrarySectionProps): React.ReactElement {
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [path, setPath] = useState<string | null>(null);
  const [children, setChildren] = useState<ContentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bookmarks = useBookmarks(true);

  const onApiError = useCallback((err: unknown): void => {
    if (isSessionRedirectError(err)) {
      return;
    }
    setError(formatApiError(err, message(MSG.ERROR_GENERIC)));
  }, []);

  const loadSites = useCallback(() => {
    setLoading(true);
    fetchSites()
      .then((list) => {
        setSites(list);
        setError(null);
      })
      .catch(onApiError)
      .finally(() => setLoading(false));
  }, [onApiError]);

  useEffect(() => {
    loadSites();
  }, [loadSites]);

  const loadFolder = useCallback(
    (folderPath: string): Promise<void> => {
      const normalized = normalizeCmsPath(folderPath);
      setPath(normalized);
      setLoading(true);
      return fetchFolderChildren(normalized)
        .then((list) => {
          setChildren(list);
          setError(null);
        })
        .catch(onApiError)
        .finally(() => setLoading(false));
    },
    [onApiError],
  );

  // Refresh the folder current at completion time, not the folder the
  // row action started from (navigation may have moved on meanwhile).
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  const rowActions = useHomeRowActions({
    onRefresh: refreshIfOpen(pathRef, loadFolder),
    preview: onPreviewItem,
    copy: onCopyItem,
    remove: onDeleteItem,
  });

  const openSite = (siteName: string) => {
    loadFolder(`/Sites/${siteName}`);
  };

  const openFolder = (folderPath: string) => {
    loadFolder(folderPath);
  };

  const resetToRoot = () => {
    resetLibraryRoot(setPath, setChildren, setError);
  };

  const goUp = () => {
    if (!path) {
      return;
    }
    const parent = parentCmsPath(path);
    if (parent == null) {
      resetToRoot();
      return;
    }
    loadFolder(parent);
  };

  const segments = useMemo(
    () => (path ? cmsPathSegments(path) : []),
    [path],
  );

  /** Navigate to breadcrumb index (0 = Sites root → site list). */
  const goToSegment = (index: number) => {
    const next = breadcrumbPathFor(segments, index);
    if (next == null) {
      resetToRoot();
      return;
    }
    loadFolder(next);
  };

  if (loading && !path && sites.length === 0) {
    return (
      <p role="status" data-testid="home-library-loading">
        {message(MSG.LOADING)}
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" style={errorStyle} data-testid="home-library-error">
        {error}
      </p>
    );
  }

  if (!path) {
    return (
      <LibrarySitesList
        sites={sites}
        isAdmin={isAdmin}
        onOpenSite={openSite}
      />
    );
  }

  return (
    <div data-testid="home-library-folder">
      <LibraryBreadcrumb
        path={path}
        segments={segments}
        onUp={goUp}
        onBack={resetToRoot}
        onSegment={goToSegment}
      />
      <LibraryStatusBanners
        bookmarksError={bookmarks.error}
        rowActionError={rowActions.error}
        rowActionNotice={rowActions.notice}
      />
      <LibraryChildrenList
        loading={loading}
        items={children}
        path={path}
        onOpenItem={onOpenItem}
        bookmarks={bookmarks}
        rowActions={rowActions}
        openFolder={openFolder}
      />
    </div>
  );
}
