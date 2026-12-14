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

export interface ContentWizardProps {
  onBack: () => void;
  openCreated?: typeof openEditorHost;
  createItem?: typeof createEditorItem;
  /** Content-type catalog seam (defaults to the Explorer New Item picker). */
  loadTypes?: () => Promise<ContentTypeChoice[]>;
  /** Opens {@code about:blank} on the submit click so async create is not popup-blocked. */
  reservePopup?: () => Window | null;
}

/**
 * Home Create generic content item (gap G-08): any Rhythmyx content type,
 * not only page / asset / blog. Reuses the Explorer New Item content-type
 * picker ({@link loadAllowedContentTypes}) and the itemmanagement REST
 * create flow ({@link createEditorItem}), then opens the React editor host.
 * Does not navigate to a leftover JSP host.
 */
export function ContentWizard({
  onBack,
  openCreated = openEditorHost,
  createItem = createEditorItem,
  loadTypes = loadAllowedContentTypes,
  reservePopup = reserveEditorWindow,
}: ContentWizardProps): React.ReactElement {
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [site, setSite] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  const [folderPath, setFolderPath] = useState("");
  const [types, setTypes] = useState<ContentTypeChoice[]>([]);
  const [typeName, setTypeName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingOpen, setPendingOpen] = useState<OpenEditorHostInput | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchSites(), loadTypes()])
      .then(([siteList, choices]) => {
        if (cancelled) {
          return;
        }
        setSites(siteList);
        if (siteList.length === 1) {
          setSite(siteList[0].name);
        }
        setTypes(choices);
        if (choices.length === 1) {
          setTypeName(choices[0].name);
        }
        if (choices.length === 0) {
          setError(message(MSG.CREATE_NO_CONTENT_TYPES));
        }
      })
      .catch((err: unknown) => {
        if (cancelled || isSessionRedirectError(err)) {
          return;
        }
        setError(formatApiError(err, message(MSG.ERROR_GENERIC)));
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
    setBusy(true);
    // Drop the previous site's folders: a failed fetch must not leave a
    // stale folderPath that submit could post to the wrong site (#8174).
    setFolders([]);
    setFolderPath("");
    setError(null);
    const selected = sites.find((s) => s.name === site);
    resolveSiteRootFolderPath(selected ?? site)
      .then(async (rootHint) => {
        if (cancelled) {
          return;
        }
        const root = normalizeCmsPath(rootHint);
        // Folder listing failure blocks folder choice (PageWizard parity):
        // folders stay cleared so submit cannot post anywhere.
        const rows = await fetchFolderChildren(root);
        if (cancelled) {
          return;
        }
        const children = rows
          .filter(
            (c) =>
              c.folder === true ||
              String(c.type ?? "").toLowerCase().includes("folder"),
          )
          .map((c) =>
            normalizeCmsPath(
              c.path ? String(c.path) : `${root}/${c.name ?? ""}`,
            ),
          )
          .filter((p) => p.length > 0 && p !== root);
        setFolders([root, ...Array.from(new Set(children))]);
        setFolderPath(root);
      })
      .catch((err: unknown) => {
        if (!cancelled && !isSessionRedirectError(err)) {
          setError(formatApiError(err, message(MSG.ERROR_GENERIC)));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [site, sites]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const contentType = typeName.trim();
    const folder = normalizeCmsPath(folderPath);
    if (!contentType || !folder) {
      setError(message(MSG.CREATE_VALIDATION));
      return;
    }
    setBusy(true);
    setPendingOpen(null);
    let reserved: Window | null = null;
    try {
      reserved = reservePopup();
      const created = await createItem({
        contentType,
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
      <p role="status" data-testid="content-wizard-loading">
        {message(MSG.LOADING)}
      </p>
    );
  }

  if (types.length === 0) {
    return (
      <div data-testid="content-wizard-empty">
        <p>
          <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
            {message(MSG.CREATE_BACK)}
          </button>
        </p>
        <p>{error ?? message(MSG.CREATE_NO_CONTENT_TYPES)}</p>
      </div>
    );
  }

  return (
    <form data-testid="content-wizard" onSubmit={onSubmit}>
      <p>
        <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
          {message(MSG.CREATE_BACK)}
        </button>
      </p>
      <h2 style={{ fontSize: "1.1rem" }}>{message(MSG.CREATE_TYPE_CONTENT)}</h2>
      <p style={{ color: "#555", fontSize: "0.9rem" }}>
        {message(MSG.CREATE_CONTENT_HINT)}
      </p>

      {sites.length > 1 && (
        <div style={formRowStyle}>
          <label htmlFor="cw-site">{message(MSG.CREATE_SITE)}</label>
          <select
            id="cw-site"
            data-testid="content-wizard-site"
            value={site}
            onChange={(e) => setSite(e.target.value)}
            required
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
        <label htmlFor="cw-type">{message(MSG.CREATE_CONTENT_TYPE)}</label>
        <select
          id="cw-type"
          data-testid="content-wizard-type"
          value={typeName}
          onChange={(e) => setTypeName(e.target.value)}
          required
        >
          <option value="">{message(MSG.CREATE_SELECT)}</option>
          {types.map((t) => (
            <option key={t.name} value={t.name}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      <div style={formRowStyle}>
        <label htmlFor="cw-folder">{message(MSG.CREATE_FOLDER)}</label>
        <select
          id="cw-folder"
          data-testid="content-wizard-folder"
          value={folderPath}
          onChange={(e) => setFolderPath(e.target.value)}
          required
          disabled={!site}
        >
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" style={errorStyle} data-testid="content-wizard-error">
          {error}
        </p>
      )}

      {pendingOpen && (
        <button
          type="button"
          data-testid="content-wizard-open-editor"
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
        data-testid="content-wizard-submit"
        style={actionButtonStyle("primary")}
        disabled={busy || !site || !folderPath}
      >
        {message(MSG.CREATE_SUBMIT)}
      </button>
    </form>
  );
}
