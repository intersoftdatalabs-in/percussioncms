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

import React, { useEffect, useMemo, useState } from "react";
import { isSessionRedirectError } from "../../api/client";
import {
  fetchAssetTypes,
  fetchFolderChildren,
  fetchRecentAssetFolderPaths,
  fetchRecentAssetTypes,
  formatApiError,
} from "../../api/home/homeApi";
import type { AssetTypeSummary } from "../../api/home/types";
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
import {
  filterAssetTypesByRecent,
  filterFoldersByRecent,
  type CreateScope,
} from "./recentFilter";
import { RecentScopeToggle } from "./RecentScopeToggle";

export interface AssetWizardProps {
  onBack: () => void;
  openCreated?: typeof openEditorHost;
  createItem?: typeof createEditorItem;
  /** Opens {@code about:blank} on the submit click so async create is not popup-blocked. */
  reservePopup?: () => Window | null;
  /** Recent asset-type seam (#8543); defaults to the recent REST endpoint. */
  loadRecentTypes?: () => Promise<AssetTypeSummary[]>;
  /** Recent asset-folder seam (#8543); defaults to the recent REST endpoint. */
  loadRecentFolders?: () => Promise<string[]>;
}

/**
 * CMS content type name for itemmanagement create. Prefer the widget's
 * bound type ({@code percImageAsset}); fall back to the widget id.
 */
export function resolveAssetCreateContentType(type: AssetTypeSummary): string {
  const named = type.contentTypeName?.trim();
  if (named) {
    return named;
  }
  return type.id.trim();
}

/**
 * Home Create asset: POST itemmanagement create, then open the React
 * editor host. Does not navigate to leftover {@code editAsset.jsp}.
 */
export function AssetWizard({
  onBack,
  openCreated = openEditorHost,
  createItem = createEditorItem,
  reservePopup = reserveEditorWindow,
  loadRecentTypes = fetchRecentAssetTypes,
  loadRecentFolders = fetchRecentAssetFolderPaths,
}: AssetWizardProps): React.ReactElement {
  const [types, setTypes] = useState<AssetTypeSummary[]>([]);
  const [typeId, setTypeId] = useState("");
  const [scope, setScope] = useState<CreateScope>("all");
  const [recentTypes, setRecentTypes] = useState<AssetTypeSummary[]>([]);
  const [recentFolders, setRecentFolders] = useState<string[]>([]);
  const [folderPath, setFolderPath] = useState("/Assets");
  const [folders, setFolders] = useState<string[]>(["/Assets"]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingOpen, setPendingOpen] = useState<OpenEditorHostInput | null>(
    null,
  );

  useEffect(() => {
    Promise.all([
      fetchAssetTypes(true),
      fetchFolderChildren("/Assets").catch(() => []),
      // Recent-vs-All toggle backing (#8543); failure never blocks create.
      loadRecentTypes().catch(() => [] as AssetTypeSummary[]),
      loadRecentFolders().catch(() => [] as string[]),
    ])
      .then(([assetTypes, children, recentT, recentF]) => {
        setRecentTypes(recentT);
        setRecentFolders(recentF);
        setTypes(assetTypes);
        if (assetTypes.length === 1) {
          setTypeId(assetTypes[0].id);
        }
        const extra = children
          .filter(
            (c) =>
              c.folder === true ||
              String(c.type ?? "").toLowerCase().includes("folder") ||
              String((c as { category?: string }).category ?? "")
                .toLowerCase()
                .includes("folder"),
          )
          .map((c) =>
            normalizeCmsPath(
              c.path ? String(c.path) : `/Assets/${c.name ?? ""}`,
            ),
          )
          .filter(Boolean);
        const uniq = Array.from(new Set(["/Assets", ...extra]));
        setFolders(uniq);
      })
      .catch((err: unknown) => {
        if (isSessionRedirectError(err)) {
          return;
        }
        setError(formatApiError(err, message(MSG.ERROR_GENERIC)));
      })
      .finally(() => setLoading(false));
  }, []);

  const visibleTypes = useMemo(
    () => filterAssetTypesByRecent(types, recentTypes, scope),
    [types, recentTypes, scope],
  );
  const visibleFolders = useMemo(
    () => filterFoldersByRecent(folders, recentFolders, scope),
    [folders, recentFolders, scope],
  );

  useEffect(() => {
    if (typeId && !visibleTypes.some((t) => t.id === typeId)) {
      setTypeId(visibleTypes[0]?.id ?? "");
    }
  }, [visibleTypes, typeId]);
  useEffect(() => {
    if (folderPath && !visibleFolders.includes(folderPath)) {
      setFolderPath(visibleFolders[0] ?? "/Assets");
    }
  }, [visibleFolders, folderPath]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const selected = types.find((t) => t.id === typeId);
    if (!selected || !folderPath) {
      setError(message(MSG.CREATE_VALIDATION));
      return;
    }
    const contentType = resolveAssetCreateContentType(selected);
    if (!contentType) {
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
      <p role="status" data-testid="asset-wizard-loading">
        {message(MSG.LOADING)}
      </p>
    );
  }

  if (types.length === 0) {
    return (
      <div data-testid="asset-wizard-empty">
        <p>
          <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
            {message(MSG.CREATE_BACK)}
          </button>
        </p>
        <p>{message(MSG.CREATE_NO_ASSET_TYPES)}</p>
      </div>
    );
  }

  return (
    <form data-testid="asset-wizard" onSubmit={onSubmit}>
      <p>
        <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
          {message(MSG.CREATE_BACK)}
        </button>
      </p>
      <h2 style={{ fontSize: "1.1rem" }}>{message(MSG.CREATE_TYPE_ASSET)}</h2>
      <p style={{ color: "#555", fontSize: "0.9rem" }}>
        {message(MSG.CREATE_ASSET_HINT)}
      </p>

      <RecentScopeToggle
        value={scope}
        onChange={setScope}
        testIdPrefix="asset-wizard"
      />

      <div style={formRowStyle}>
        <label htmlFor="aw-type">{message(MSG.CREATE_ASSET_TYPE)}</label>
        <select
          id="aw-type"
          data-testid="asset-wizard-type"
          value={typeId}
          onChange={(e) => setTypeId(e.target.value)}
          required
        >
          <option value="">{message(MSG.CREATE_SELECT)}</option>
          {visibleTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label ?? t.name}
            </option>
          ))}
        </select>
      </div>

      <div style={formRowStyle}>
        <label htmlFor="aw-folder">{message(MSG.CREATE_FOLDER)}</label>
        <select
          id="aw-folder"
          data-testid="asset-wizard-folder"
          value={folderPath}
          onChange={(e) => setFolderPath(e.target.value)}
          required
        >
          {visibleFolders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" style={errorStyle} data-testid="asset-wizard-error">
          {error}
        </p>
      )}

      {pendingOpen && (
        <button
          type="button"
          data-testid="asset-wizard-open-editor"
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
        data-testid="asset-wizard-submit"
        style={actionButtonStyle("primary")}
        disabled={busy}
      >
        {message(MSG.CREATE_SUBMIT)}
      </button>
    </form>
  );
}
