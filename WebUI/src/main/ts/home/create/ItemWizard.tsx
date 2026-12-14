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

import React, { useEffect, useState } from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  fetchFolderChildren,
  fetchSites,
  formatApiError,
  resolveSiteRootFolderPath,
} from "../../api/home/homeApi";
import type { SiteSummary } from "../../api/home/types";
import {
  loadAllowedContentTypes,
  type ContentTypeChoice,
} from "../../contentExplorer/contentTypeChoices";
import { createEditorItem } from "../../editor/itemCreateApi";
import { isExplorerPageType } from "../../editor/pageTemplates";
import {
  closeReservedWindow,
  openEditorHost,
  reserveEditorWindow,
  type OpenEditorHostInput,
} from "../../editor/openEditorHost";
import { message, MSG } from "../../i18n/message";
import {
  actionButtonStyle,
  errorStyle,
  formRowStyle,
} from "../home.styles";
import { joinFolderAndName, normalizeCmsPath } from "./filenameUtils";

export interface ItemWizardProps {
  onBack: () => void;
  openCreated?: typeof openEditorHost;
  createItem?: typeof createEditorItem;
  loadTypes?: typeof loadAllowedContentTypes;
  /** Opens {@code about:blank} on the submit click so async create is not popup-blocked. */
  reservePopup?: () => Window | null;
}

/**
 * Home Create generic content item: content-type picker (same allowed-type
 * catalog as Explorer New Item) + site folder, then itemmanagement create,
 * then the React editor host. Does not navigate to leftover
 * {@code ?view=editor} or {@code editAsset.jsp}.
 */
export function ItemWizard({
  onBack,
  openCreated = openEditorHost,
  createItem = createEditorItem,
  loadTypes = loadAllowedContentTypes,
  reservePopup = reserveEditorWindow,
}: ItemWizardProps): React.ReactElement {
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [site, setSite] = useState("");
  const [types, setTypes] = useState<ContentTypeChoice[]>([]);
  const [typeName, setTypeName] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  const [initError, setInitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingOpen, setPendingOpen] = useState<OpenEditorHostInput | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchSites(), loadTypes()])
      .then(([siteList, typeList]) => {
        if (cancelled) {
          return;
        }
        setSites(siteList);
        if (siteList.length === 1) {
          setSite(siteList[0].name);
        }
        // Page types need a template and belong to the Page wizard
        // (server rejects template-less page creates) — offer only the
        // types this wizard can create (same exclusion as Explorer
        // New Asset, {@code isExplorerPageType} mirrors the server).
        const creatable = typeList.filter((t) => !isExplorerPageType(t.name));
        setTypes(creatable);
        if (creatable.length === 1) {
          setTypeName(creatable[0].name);
        }
      })
      .catch((err: unknown) => {
        if (cancelled || isSessionRedirectError(err)) {
          return;
        }
        setInitError(formatApiError(err, message(MSG.ERROR_GENERIC)));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadTypes]);

  useEffect(() => {
    if (!site) {
      setFolders([]);
      setFolderPath("");
      return;
    }
    let cancelled = false;
    setFoldersLoading(true);
    const selected = sites.find((s) => s.name === site);
    resolveSiteRootFolderPath(selected ?? site)
      .then(async (rootHint) => {
        if (cancelled) {
          return;
        }
        const children = await fetchFolderChildren(rootHint).catch(() => []);
        if (cancelled) {
          return;
        }
        const folderPaths = children
          .filter(
            (c) =>
              c.folder === true ||
              String(c.type ?? "").toLowerCase().includes("folder"),
          )
          .map((c) => {
            if (c.path) {
              return normalizeCmsPath(String(c.path));
            }
            return normalizeCmsPath(`${rootHint}/${c.name ?? ""}`);
          })
          .filter(Boolean);
        const uniq = Array.from(new Set([rootHint, ...folderPaths]));
        setFolders(uniq);
        setFolderPath(rootHint);
      })
      .catch(() => {
        if (!cancelled) {
          setError(message(MSG.ERROR_GENERIC));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFoldersLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [site, sites]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!typeName.trim() || !folderPath.trim()) {
      setError(message(MSG.CREATE_VALIDATION));
      return;
    }
    const folder = normalizeCmsPath(folderPath);
    setBusy(true);
    setPendingOpen(null);
    let reserved: Window | null = null;
    try {
      reserved = reservePopup();
      const created = await createItem({
        contentType: typeName.trim(),
        folderPath: folder,
      });
      const input: OpenEditorHostInput = {
        id: created.itemId,
        path:
          created.folderPath && created.name
            ? joinFolderAndName(created.folderPath, created.name)
            : undefined,
      };
      const opened = await openCreated(input, {
        reservedWindow: reserved ?? undefined,
      });
      if (!opened) {
        closeReservedWindow(reserved);
        setPendingOpen(input);
        setError(message(MSG.CREATE_OPEN_EDITOR_FAILED));
      }
    } catch (err) {
      closeReservedWindow(reserved);
      if (isSessionRedirectError(err)) {
        return;
      }
      setError(formatApiError(err, message(MSG.CREATE_NOT_AUTHORIZED)));
    } finally {
      setBusy(false);
    }
  };

  const onOpenEditor = async () => {
    if (!pendingOpen) {
      return;
    }
    setBusy(true);
    let reserved: Window | null = null;
    try {
      reserved = reservePopup();
      const opened = await openCreated(pendingOpen, {
        reservedWindow: reserved ?? undefined,
      });
      if (opened) {
        setPendingOpen(null);
        setError(null);
      } else {
        closeReservedWindow(reserved);
      }
    } catch (err) {
      closeReservedWindow(reserved);
      if (isSessionRedirectError(err)) {
        return;
      }
      setError(formatApiError(err, message(MSG.CREATE_NOT_AUTHORIZED)));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <p role="status" data-testid="item-wizard-loading">
        {message(MSG.LOADING)}
      </p>
    );
  }

  if (initError) {
    return (
      <div data-testid="item-wizard-init-error">
        <p>
          <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
            {message(MSG.CREATE_BACK)}
          </button>
        </p>
        <p role="alert" style={errorStyle}>
          {initError}
        </p>
      </div>
    );
  }

  if (sites.length === 0) {
    return (
      <div data-testid="item-wizard-no-sites">
        <p>
          <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
            {message(MSG.CREATE_BACK)}
          </button>
        </p>
        <p>{message(MSG.NO_SITES_ADMIN)}</p>
      </div>
    );
  }

  if (types.length === 0) {
    return (
      <div data-testid="item-wizard-empty">
        <p>
          <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
            {message(MSG.CREATE_BACK)}
          </button>
        </p>
        <p>{message(MSG.CREATE_NO_CONTENT_TYPES)}</p>
      </div>
    );
  }

  return (
    <form data-testid="item-wizard" onSubmit={onSubmit}>
      <p>
        <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
          {message(MSG.CREATE_BACK)}
        </button>
      </p>
      <h2 style={{ fontSize: "1.1rem" }}>{message(MSG.CREATE_TYPE_ITEM)}</h2>
      <p style={{ color: "#555", fontSize: "0.9rem" }}>
        {message(MSG.CREATE_ITEM_HINT)}
      </p>

      <div style={formRowStyle}>
        <label htmlFor="iw-type">{message(MSG.CREATE_CONTENT_TYPE)}</label>
        <select
          id="iw-type"
          data-testid="item-wizard-type"
          value={typeName}
          onChange={(e) => setTypeName(e.target.value)}
          required
          disabled={busy}
        >
          <option value="">{message(MSG.CREATE_SELECT)}</option>
          {types.map((t) => (
            <option key={t.name} value={t.name}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {sites.length > 1 && (
        <div style={formRowStyle}>
          <label htmlFor="iw-site">{message(MSG.CREATE_SITE)}</label>
          <select
            id="iw-site"
            data-testid="item-wizard-site"
            value={site}
            onChange={(e) => setSite(e.target.value)}
            required
            disabled={busy}
          >
            <option value="">{message(MSG.CREATE_SELECT)}</option>
            {sites.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div style={formRowStyle}>
        <label htmlFor="iw-folder">{message(MSG.CREATE_FOLDER)}</label>
        <select
          id="iw-folder"
          data-testid="item-wizard-folder"
          value={folderPath}
          onChange={(e) => setFolderPath(e.target.value)}
          required
          disabled={!site || foldersLoading || busy}
        >
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" style={errorStyle} data-testid="item-wizard-error">
          {error}
        </p>
      )}

      {pendingOpen && (
        <button
          type="button"
          data-testid="item-wizard-open-editor"
          style={actionButtonStyle("primary")}
          disabled={busy}
          onClick={() => {
            void onOpenEditor();
          }}
        >
          {message(MSG.OPEN_ITEM)}
        </button>
      )}

      <button
        type="submit"
        data-testid="item-wizard-submit"
        style={actionButtonStyle("primary")}
        disabled={busy || foldersLoading}
      >
        {message(MSG.CREATE_SUBMIT)}
      </button>
    </form>
  );
}
