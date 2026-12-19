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
import {
  createPageAndItem,
  fetchFolderChildren,
  fetchRecentSiteFolderPaths,
  fetchRecentTemplates,
  fetchSites,
  fetchTemplatesForSite,
  formatApiError,
  resolveSiteRootFolderPath,
} from "../../api/home/homeApi";
import type { SiteSummary, TemplateSummary } from "../../api/home/types";
import { loadPageTemplates } from "../../editor/pageTemplates";
import { openEditorHost } from "../../editor/openEditorHost";
import { message, MSG } from "../../i18n/message";
import {
  actionButtonStyle,
  errorStyle,
  formRowStyle,
} from "../home.styles";
import {
  sanitizeFileNameInput,
  titleToPageFileName,
} from "./filenameUtils";
import {
  filterFoldersByRecent,
  filterTemplatesByRecent,
  type CreateScope,
} from "./recentFilter";
import { RecentScopeToggle } from "./RecentScopeToggle";
import { isSessionRedirectError } from "../../api/client";

export interface PageWizardProps {
  onBack: () => void;
  openCreated?: typeof openEditorHost;
  /** Recent-template seam (#8543); defaults to the recent REST endpoint. */
  loadRecentTemplates?: (site: string) => Promise<TemplateSummary[]>;
  /** Recent-folder seam (#8543); defaults to the recent REST endpoint. */
  loadRecentFolders?: (site: string) => Promise<string[]>;
}

export function PageWizard({
  onBack,
  openCreated = openEditorHost,
  loadRecentTemplates = fetchRecentTemplates,
  loadRecentFolders = fetchRecentSiteFolderPaths,
}: PageWizardProps): React.ReactElement {
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [site, setSite] = useState("");
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [scope, setScope] = useState<CreateScope>("all");
  const [recentTemplates, setRecentTemplates] = useState<TemplateSummary[]>([]);
  const [recentFolders, setRecentFolders] = useState<string[]>([]);
  const [folderPath, setFolderPath] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [fileName, setFileName] = useState("");
  const [autofill, setAutofill] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSites()
      .then((list) => {
        setSites(list);
        if (list.length === 1) {
          setSite(list[0].name);
        }
      })
      .catch(() => setError(message(MSG.ERROR_GENERIC)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!site) {
      setTemplates([]);
      setFolders([]);
      setFolderPath("");
      setTemplateId("");
      setRecentTemplates([]);
      setRecentFolders([]);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setTemplateId("");
    const selected = sites.find((s) => s.name === site);
    resolveSiteRootFolderPath(selected ?? site)
      .then(async (rootHint) => {
        if (cancelled) {
          return;
        }
        const [tmpls, children, recentTmpls, recentFlds] = await Promise.all([
          fetchTemplatesForSite(site),
          fetchFolderChildren(rootHint),
          // Recent-vs-All toggle backing (#8543); failure never blocks create.
          loadRecentTemplates(site).catch(() => [] as TemplateSummary[]),
          loadRecentFolders(site).catch(() => [] as string[]),
        ]);
        if (!cancelled) {
          setRecentTemplates(recentTmpls);
          setRecentFolders(recentFlds);
        }
        let resolved = tmpls;
        if (resolved.length === 0) {
          try {
            const fallback = await loadPageTemplates(rootHint, "percPage");
            resolved = fallback
              .filter((t) => t.id)
              .map((t) => ({ id: t.id, name: t.name || t.id }));
          } catch (err) {
            console.warn(
              "[PageWizard] content-type template fallback failed",
              site,
              err,
            );
          }
        }
        if (cancelled) {
          return;
        }
        setTemplates(resolved);
        const folderPaths = children
          .filter(
            (c) =>
              c.folder === true ||
              String(c.type ?? "").toLowerCase().includes("folder"),
          )
          .map((c) => {
            if (c.path) {
              return String(c.path);
            }
            return `${rootHint}/${c.name ?? ""}`;
          });
        // Site repository root (not /Sites/${SITENAME} for FastForward).
        setFolders([rootHint, ...folderPaths.filter((p) => p !== rootHint)]);
        setFolderPath(rootHint);
      })
      .catch(() => {
        if (!cancelled) {
          setError(message(MSG.ERROR_GENERIC));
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

  const visibleTemplates = useMemo(
    () => filterTemplatesByRecent(templates, recentTemplates, scope),
    [templates, recentTemplates, scope],
  );
  const visibleFolders = useMemo(
    () => filterFoldersByRecent(folders, recentFolders, scope),
    [folders, recentFolders, scope],
  );

  // Keep selections inside the visible (Recent/All) lists when scope changes.
  useEffect(() => {
    if (templateId && !visibleTemplates.some((t) => t.id === templateId)) {
      setTemplateId(visibleTemplates[0]?.id ?? "");
    }
  }, [visibleTemplates, templateId]);
  useEffect(() => {
    if (folderPath && !visibleFolders.includes(folderPath)) {
      setFolderPath(visibleFolders[0] ?? "");
    }
  }, [visibleFolders, folderPath]);

  const onTitleChange = (v: string) => {
    setTitle(v);
    if (autofill) {
      setFileName(titleToPageFileName(v));
    }
  };

  const onFileChange = (v: string) => {
    setAutofill(false);
    setFileName(sanitizeFileNameInput(v));
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!site || !templateId || !folderPath || !title.trim() || !fileName.trim()) {
      setError(message(MSG.CREATE_VALIDATION));
      return;
    }
    if (fileName.length > 255) {
      setError(message(MSG.CREATE_FILE_TOO_LONG));
      return;
    }
    setBusy(true);
    try {
      const created = await createPageAndItem({
        name: fileName,
        title,
        linkTitle: title,
        templateId,
        folderPath,
      });
      const opened = await openCreated({
        id: created.itemId,
        path: created.path,
      });
      if (!opened) {
        setError(message(MSG.CREATE_OPEN_EDITOR_FAILED));
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setError(
        formatApiError(err, message(MSG.CREATE_NOT_AUTHORIZED)),
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <p role="status">{message(MSG.LOADING)}</p>;
  }

  return (
    <form data-testid="page-wizard" onSubmit={onSubmit}>
      <p>
        <button type="button" style={actionButtonStyle("ghost")} onClick={onBack}>
          {message(MSG.CREATE_BACK)}
        </button>
      </p>
      <h2 style={{ fontSize: "1.1rem" }}>{message(MSG.CREATE_TYPE_PAGE)}</h2>

      {sites.length > 1 && (
        <div style={formRowStyle}>
          <label htmlFor="pw-site">{message(MSG.CREATE_SITE)}</label>
          <select
            id="pw-site"
            data-testid="page-wizard-site"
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

      <RecentScopeToggle
        value={scope}
        onChange={setScope}
        testIdPrefix="page-wizard"
      />

      <div style={formRowStyle}>
        <label htmlFor="pw-template">{message(MSG.CREATE_TEMPLATE)}</label>
        <select
          id="pw-template"
          data-testid="page-wizard-template"
          value={templateId}
          onChange={(e) => setTemplateId(e.target.value)}
          required
          disabled={!site}
        >
          <option value="">{message(MSG.CREATE_SELECT)}</option>
          {visibleTemplates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div style={formRowStyle}>
        <label htmlFor="pw-folder">{message(MSG.CREATE_FOLDER)}</label>
        <select
          id="pw-folder"
          data-testid="page-wizard-folder"
          value={folderPath}
          onChange={(e) => setFolderPath(e.target.value)}
          required
          disabled={!site}
        >
          {visibleFolders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      <div style={formRowStyle}>
        <label htmlFor="pw-title">{message(MSG.CREATE_TITLE)}</label>
        <input
          id="pw-title"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          required
        />
      </div>

      <div style={formRowStyle}>
        <label htmlFor="pw-file">{message(MSG.CREATE_FILENAME)}</label>
        <input
          id="pw-file"
          value={fileName}
          onChange={(e) => onFileChange(e.target.value)}
          required
        />
      </div>

      {error && (
        <p role="alert" style={errorStyle}>
          {error}
        </p>
      )}

      <button
        type="submit"
        data-testid="page-wizard-submit"
        style={actionButtonStyle("primary")}
        disabled={busy}
      >
        {message(MSG.CREATE_SUBMIT)}
      </button>
    </form>
  );
}
