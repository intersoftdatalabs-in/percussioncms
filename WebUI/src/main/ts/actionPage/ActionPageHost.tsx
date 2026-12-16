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

/**
 * React Action Page (#8206). Replaces {@code sys_ActionPage/Entries.html} and
 * {@code ui/actionpage/{panel,choose,noaccess}.jsp}: item actions (Open in
 * Editor, Active Assembly, Preview, Workflow transitions), the multi-folder /
 * site chooser, and the accessible No-Access state. Reached from
 * {@code /ui/actionpage/panel} through the SPA query contract
 * {@code spa.jsp?entry=actionpage}.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import { fetchPreviewLocation } from "../api/contentExplorer/assemblyApi";
import {
  getItemWorkflowTransitions,
  transitionItem,
  type ItemStateTransition,
} from "../api/contentExplorer/itemWorkflowApi";
import type { MenuAction } from "../api/contentExplorer/types";
import { withCmsContextPrefix } from "../api/paths";
import { buildAssemblyHostUrl } from "../assembly/assemblyHostUrl";
import { firstPositiveTemplateId, parseTemplateIdFromAction } from "../contentExplorer/actionDispatch";
import { buildEditorHostUrl } from "../editor/editorHostUrl";
import { ACTION_PAGE_MSG } from "./messages";
import {
  fetchActionPageInfo,
  type ActionPageInfo,
  type ActionPagePlacement,
} from "./actionPageApi";
import { buildActionPagePath, parseActionPageParams } from "./actionPageParams";
import styles from "./ActionPageHost.module.css";

function openInSameWindow(url: string): void {
  window.open(url, "_self");
}

function resolvePreviewHref(previewUrl: string): string {
  const trimmed = previewUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return withCmsContextPrefix(trimmed.startsWith("/") ? trimmed : `/${trimmed}`);
}

function placementLabel(placement: ActionPagePlacement): string {
  const site =
    placement.siteName && placement.siteName !== "*"
      ? placement.siteName
      : ACTION_PAGE_MSG.NO_SITE;
  const folder = placement.folderPath ?? "";
  return folder ? `${site} — ${folder}` : site;
}

function NoAccess({ title }: { title?: string }): React.ReactElement {
  return (
    <main className={styles.page} data-testid="action-page-no-access">
      <h1>{ACTION_PAGE_MSG.TITLE}</h1>
      {title ? <p className={styles.title}>{title}</p> : null}
      <p role="status">{ACTION_PAGE_MSG.NO_ACCESS}</p>
    </main>
  );
}

function Chooser({
  contentId,
  placements,
}: {
  contentId: number;
  placements: ActionPagePlacement[];
}): React.ReactElement {
  return (
    <main className={styles.page} data-testid="action-page-chooser">
      <h1>{ACTION_PAGE_MSG.CHOOSE_LOCATION}</h1>
      {placements.length === 0 ? (
        <Link to={buildActionPagePath(contentId)} data-testid="action-page-chooser-empty">
          {ACTION_PAGE_MSG.TITLE}
        </Link>
      ) : (
        <ul className={styles.placementList}>
          {placements.map((placement) => (
            <li key={`${placement.siteName}:${placement.folderPath}`}>
              <Link
                to={buildActionPagePath(
                  contentId,
                  placement.folderId,
                  placement.siteId,
                )}
                data-testid="action-page-placement">
                {placementLabel(placement)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

/** Resolve the first template id offered by a template menu list. */
function firstTemplateId(actions: MenuAction[]): number | null {
  const direct = firstPositiveTemplateId(actions);
  if (direct != null) {
    return direct;
  }
  for (const action of actions) {
    const id = parseTemplateIdFromAction(action);
    if (id != null) {
      return id;
    }
  }
  return null;
}

export function ActionPageHost(): React.ReactElement {
  const [searchParams] = useSearchParams();
  const params = useMemo(() => parseActionPageParams(searchParams), [searchParams]);
  const contentId = params.contentId;

  const [info, setInfo] = useState<ActionPageInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templateActions, setTemplateActions] = useState<MenuAction[]>([]);
  const [transitions, setTransitions] = useState<ItemStateTransition | null>(null);
  const [busy, setBusy] = useState(false);
  const loadSequence = useRef(0);

  const loadInfo = useCallback(async () => {
    if (contentId == null) {
      return;
    }
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchActionPageInfo(contentId, params.siteId, params.folderId);
      if (sequence === loadSequence.current) {
        setInfo(next);
      }
    } catch {
      if (sequence === loadSequence.current) {
        setInfo(null);
        setError(ACTION_PAGE_MSG.LOAD_FAILED);
      }
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
      }
    }
  }, [contentId, params.siteId, params.folderId]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const panelVisible =
    contentId != null && info != null && !params.choose && !params.noAccess && info.accessible;

  useEffect(() => {
    if (!panelVisible || contentId == null) {
      return;
    }
    let cancelled = false;
    findAllowedTemplateMenus(contentId, true)
      .then((menus) => {
        if (!cancelled) {
          setTemplateActions(mapActionMenusToMenuActions(menus));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTemplateActions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [panelVisible, contentId]);

  useEffect(() => {
    if (!panelVisible) {
      return;
    }
    let cancelled = false;
    getItemWorkflowTransitions(String(contentId))
      .then((state) => {
        if (!cancelled) {
          setTransitions(state);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTransitions(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [panelVisible, contentId]);

  const openAssembly = useCallback(
    (templateId: number | null) => {
      if (contentId == null || templateId == null) {
        setError(ACTION_PAGE_MSG.NO_TEMPLATES);
        return;
      }
      openInSameWindow(buildAssemblyHostUrl(contentId, templateId));
    },
    [contentId],
  );

  const handlePreview = useCallback(async () => {
    if (contentId == null) {
      return;
    }
    const templateId = info?.defaultTemplateId ?? firstTemplateId(templateActions);
    if (templateId == null) {
      setError(ACTION_PAGE_MSG.NO_TEMPLATES);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const location = await fetchPreviewLocation(contentId, templateId);
      window.open(resolvePreviewHref(location.previewUrl), `percActionPagePreview_${contentId}`);
    } catch {
      setError(ACTION_PAGE_MSG.ACTION_FAILED);
    } finally {
      setBusy(false);
    }
  }, [contentId, info?.defaultTemplateId, templateActions]);

  const handleTransition = useCallback(
    async (trigger: string) => {
      if (contentId == null) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        await transitionItem(String(contentId), trigger);
        await loadInfo();
        setTransitions(await getItemWorkflowTransitions(String(contentId)));
      } catch {
        setError(ACTION_PAGE_MSG.ACTION_FAILED);
      } finally {
        setBusy(false);
      }
    },
    [contentId, loadInfo],
  );

  if (contentId == null) {
    return (
      <main className={styles.page} data-testid="action-page-missing-item">
        <h1>{ACTION_PAGE_MSG.TITLE}</h1>
        <p role="alert">{ACTION_PAGE_MSG.MISSING_ITEM}</p>
      </main>
    );
  }

  if (loading && info == null) {
    return (
      <main className={styles.page} data-testid="action-page-loading">
        <h1>{ACTION_PAGE_MSG.TITLE}</h1>
      </main>
    );
  }

  if (params.noAccess || (info != null && !info.accessible)) {
    return <NoAccess title={params.title ?? info?.title} />;
  }

  if (error != null && info == null) {
    return (
      <main className={styles.page} data-testid="action-page-error">
        <h1>{ACTION_PAGE_MSG.TITLE}</h1>
        <p role="alert">{error}</p>
        <button type="button" onClick={() => void loadInfo()}>
          {ACTION_PAGE_MSG.RETRY}
        </button>
      </main>
    );
  }

  if (info == null) {
    return (
      <main className={styles.page} data-testid="action-page-loading">
        <h1>{ACTION_PAGE_MSG.TITLE}</h1>
      </main>
    );
  }

  if (params.choose) {
    return <Chooser contentId={contentId} placements={info.placements} />;
  }

  const aaTemplateId = info.defaultTemplateId ?? firstTemplateId(templateActions);
  const triggers = transitions?.transitionTriggers ?? [];

  return (
    <main className={styles.page} data-testid="action-page-panel">
      <h1>{ACTION_PAGE_MSG.TITLE}</h1>
      <p className={styles.title} data-testid="action-page-item-title">
        {info.title ?? params.title ?? `#${contentId}`}
      </p>

      {error != null ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}

      <div className={styles.actions}>
        <button
          type="button"
          data-testid="action-page-open-editor"
          onClick={() => openInSameWindow(buildEditorHostUrl(contentId))}>
          {ACTION_PAGE_MSG.OPEN_EDITOR}
        </button>
        <button
          type="button"
          data-testid="action-page-active-assembly"
          disabled={busy || aaTemplateId == null}
          onClick={() => openAssembly(aaTemplateId)}>
          {ACTION_PAGE_MSG.ACTIVE_ASSEMBLY}
        </button>
        <button
          type="button"
          data-testid="action-page-preview"
          disabled={busy}
          onClick={() => void handlePreview()}>
          {ACTION_PAGE_MSG.PREVIEW}
        </button>
      </div>

      {templateActions.length > 0 ? (
        <section className={styles.section} aria-label={ACTION_PAGE_MSG.ACTIVE_ASSEMBLY}>
          <h2>{ACTION_PAGE_MSG.ACTIVE_ASSEMBLY}</h2>
          <ul className={styles.actionList}>
            {templateActions.map((action) => (
              <li key={action.name}>
                <button
                  type="button"
                  data-testid="action-page-aa-template"
                  onClick={() => openAssembly(parseTemplateIdFromAction(action))}>
                  {action.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={styles.section} aria-label={ACTION_PAGE_MSG.WORKFLOW}>
        <h2>{ACTION_PAGE_MSG.WORKFLOW}</h2>
        {triggers.length === 0 ? (
          <p>{ACTION_PAGE_MSG.NO_TRANSITIONS}</p>
        ) : (
          <ul className={styles.actionList}>
            {triggers.map((trigger) => (
              <li key={trigger}>
                <button
                  type="button"
                  data-testid="action-page-transition"
                  disabled={busy}
                  onClick={() => void handleTransition(trigger)}>
                  {trigger}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {info.placements.length > 1 ? (
        <Link
          className={styles.chooserLink}
          to={buildActionPagePath(contentId, null, null, { choose: true })}
          data-testid="action-page-change-location">
          {ACTION_PAGE_MSG.CHOOSE_LOCATION}
        </Link>
      ) : null}
    </main>
  );
}
