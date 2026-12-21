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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Explorer P-Trans panel (#2430 / #2411 slice C).
 *
 * <p>Shows the selected content item's current locale and related translation
 * variants (GET public REST), and lets an authorized user create new locale
 * variants (POST). In-flight queue / session content-locale are not exposed
 * by the REST façade — the panel states that explicitly rather than inventing
 * status UI.</p>
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listLocales } from "../api/developer/localesApi";
import type { LocaleSummary } from "../api/developer/types";
import {
  availableTargetLocales,
  createTranslations,
  listItemTranslationVariants,
  TranslationAuthError,
  TranslationConflictError,
  TranslationNotFoundError,
  type CreateTranslationsResult,
  type ItemTranslationVariants,
  type TranslationLocaleOption,
  type TranslationVariant,
} from "../api/contentExplorer/translationsApi";
import { formatApiError } from "../api/client";
import { message } from "../i18n/message";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { parseExplorerContentId } from "./menuCatalogLoad";
import { EXPLORER_MSG } from "./messages";

export interface TranslationsPanelProps {
  /** Legacy content id of the selected item (string form from path DTOs). */
  itemId: string;
  /** Optional display name for chrome (not required for REST). */
  itemLabel?: string;
  /** Test seam: override GET variants. */
  loadVariants?: (itemId: string) => Promise<ItemTranslationVariants>;
  /** Test seam: override locale catalog for create-variant targets. */
  loadLocaleCatalog?: () => Promise<LocaleSummary[]>;
  /** Test seam: override POST create-variant. */
  createVariants?: (body: {
    itemIds: number[];
    locales?: string[];
  }) => Promise<CreateTranslationsResult>;
  /** Fired after a successful create so the host can refresh lists. */
  onCreated?: (result: CreateTranslationsResult) => void;
  /** Open an existing locale copy (numeric content id) in the editor. */
  onOpenVariant?: (contentId: number, locale?: string | null) => void;
  ariaLabel?: string;
  className?: string;
}

type PanelState =
  | { kind: "loading" }
  | { kind: "ok"; data: ItemTranslationVariants }
  | { kind: "auth" }
  | { kind: "error"; message: string };

async function defaultLoadVariants(
  itemId: string,
): Promise<ItemTranslationVariants> {
  return listItemTranslationVariants(itemId);
}

async function defaultLoadLocaleCatalog(): Promise<LocaleSummary[]> {
  // Translation targets only: system-only locales are excluded server-side;
  // availableTargetLocales additionally skips contentUsable === false rows.
  return listLocales({ contentUsableOnly: true });
}

async function defaultCreateVariants(body: {
  itemIds: number[];
  locales?: string[];
}): Promise<CreateTranslationsResult> {
  return createTranslations(body);
}

/**
 * Resolve Explorer row id to a legacy content id for create-variant POST
 * ({@code itemIds: number[]}).
 *
 * <p>List rows are usually Percussion GUIDs ({@code 16777215-101-551}); {@link
 * Number}({@code itemId}) is NaN for those and must not be used (#3545 /
 * parent #2649). Folders/sites with no content id still return null.
 *
 * <p>Do <strong>not</strong> use this stripped id for variants GET (#3703):
 * {@code GET …/translations/551} 404s while the full GUID succeeds.
 */
function resolveTranslationsContentId(itemId: string): number | null {
  return parseExplorerContentId(itemId);
}

/**
 * Path key for {@code GET /rest/content-explorer/translations/{itemId}}.
 *
 * <p>REST accepts a hyphenated GUID or a bare numeric content id. Prefer the
 * raw Explorer row id so GUID selections are not reduced to the last
 * segment (#3703 / parent #2649).
 */
export function translationsVariantsItemKey(itemId: string): string {
  return itemId.trim();
}

/**
 * Case-insensitive substring filter for the variants table (#6414, parent
 * #4532). Matches locale code, role (code and display label), and content
 * id. NUL-safe: NUL characters are stripped from the query, so a pasted
 * NUL can never match or throw — an empty query returns every row.
 */
export function filterTranslationVariants(
  variants: ReadonlyArray<TranslationVariant>,
  query: string,
  roleDisplay: (role: string | null | undefined) => string = (role) =>
    role ?? "",
): TranslationVariant[] {
  const needle = String(query ?? "")
    .split(String.fromCharCode(0)).join("")
    .trim()
    .toLowerCase();
  if (!needle) {
    return [...variants];
  }
  return variants.filter((variant) => {
    const haystack = [
      variant.locale ?? "",
      variant.role ?? "",
      roleDisplay(variant.role),
      variant.contentId != null ? String(variant.contentId) : "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Case-insensitive substring filter for the create-variant target-locale
 * checkboxes (#6415, parent #4532). Matches the locale code and the display
 * label. NUL-safe: NUL characters are stripped from the query, so a pasted
 * NUL can never match or throw — an empty query returns every target.
 * Selection lives outside the filter, so narrowing, clearing, or
 * no-matching never drops already-checked locales.
 */
export function filterTargetLocales(
  targets: ReadonlyArray<TranslationLocaleOption>,
  query: string,
): TranslationLocaleOption[] {
  const needle = String(query ?? "")
    .split(String.fromCharCode(0)).join("")
    .trim()
    .toLowerCase();
  if (!needle) {
    return [...targets];
  }
  return targets.filter((target) => {
    const haystack = [target.languageString ?? "", target.label ?? ""]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

function roleLabel(role: string | null | undefined): string {
  if (role === "source") {
    return message(EXPLORER_MSG.TRANSLATIONS_ROLE_SOURCE);
  }
  if (role === "translation") {
    return message(EXPLORER_MSG.TRANSLATIONS_ROLE_TRANSLATION);
  }
  return role ?? "—";
}

export function TranslationsPanel(
  props: TranslationsPanelProps,
): React.JSX.Element {
  const {
    itemId,
    itemLabel,
    loadVariants = defaultLoadVariants,
    loadLocaleCatalog = defaultLoadLocaleCatalog,
    createVariants = defaultCreateVariants,
    onCreated,
    onOpenVariant,
    ariaLabel,
    className,
  } = props;

  const [state, setState] = useState<PanelState>({ kind: "loading" });
  const [catalog, setCatalog] = useState<LocaleSummary[]>([]);
  const [selectedLocales, setSelectedLocales] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createForbidden, setCreateForbidden] = useState(false);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [variantFilter, setVariantFilter] = useState("");
  /**
   * Create-form target-locale search (#6415, parent #4532). Narrowing the
   * list never drops the selection (checked codes live in
   * {@code selectedLocales}); clearing restores every target. Reset on item
   * change and after a successful create for the same reason the variant
   * filter resets — a stale query could hide the new copy's locale or
   * confuse the next item's empty create form.
   */
  const [targetLocaleFilter, setTargetLocaleFilter] = useState("");
  /**
   * Item the create notices belong to (#6414, parent #4532). The load effect
   * refreshes the list after a successful create (reload token bump); that
   * refresh must not wipe the just-set success notice before it is read.
   * Clearing on a new create attempt lives in {@code handleCreate} (it
   * resets both notices when a submit starts); this guard only handles the
   * load side, and only wipes on an actual item change. The variant filter
   * resets here too (and after a successful create) so a carried-over
   * query cannot hide the new item's rows behind a no-match state.
   */
  const createNoticeItemRef = useRef(itemId);

  useEffect(() => {
    let alive = true;
    if (!itemId) {
      setState({ kind: "auth" });
      return;
    }
    // GET uses the raw row id (full GUID or numeric). Do not strip the last
    // GUID segment — that 404s (#3703). Parse-null still GETs the raw id
    // (unit tests / direct mounts). Create-variant POST uses numeric ids.
    const variantsKey = translationsVariantsItemKey(itemId);
    setState({ kind: "loading" });
    if (createNoticeItemRef.current !== itemId) {
      createNoticeItemRef.current = itemId;
      setCreateError(null);
      setCreateSuccess(null);
      // A carried-over filter could hide every variant of the new item
      // behind a confusing no-match state (#6414). The target-locale
      // search resets for the same reason (#6415).
      setVariantFilter("");
      setTargetLocaleFilter("");
    }
    loadVariants(variantsKey)
      .then((data) => {
        if (!alive) return;
        setState({ kind: "ok", data });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (
          err instanceof TranslationAuthError ||
          (err &&
            typeof err === "object" &&
            "status" in err &&
            (err as { status: number }).status === 403)
        ) {
          setState({ kind: "auth" });
          return;
        }
        if (
          err instanceof TranslationNotFoundError ||
          (err &&
            typeof err === "object" &&
            "status" in err &&
            (err as { status: number }).status === 404)
        ) {
          setState({
            kind: "error",
            message: message(EXPLORER_MSG.TRANSLATIONS_NOT_FOUND),
          });
          return;
        }
        setState({
          kind: "error",
          message: formatApiError(err, message(EXPLORER_MSG.TRANSLATIONS_ERROR)),
        });
      });
    return () => {
      alive = false;
    };
  }, [itemId, loadVariants, reloadToken]);

  useEffect(() => {
    let alive = true;
    loadLocaleCatalog()
      .then((rows) => {
        if (!alive) return;
        setCatalog(rows ?? []);
      })
      .catch(() => {
        if (!alive) return;
        // Non-fatal: create form can still POST without a catalog (all auto).
        setCatalog([]);
      });
    return () => {
      alive = false;
    };
  }, [loadLocaleCatalog]);

  const variants: TranslationVariant[] =
    state.kind === "ok" ? (state.data.variants ?? []) : [];
  const currentLocale =
    state.kind === "ok" ? (state.data.locale ?? null) : null;

  const visibleVariants = useMemo(
    () => filterTranslationVariants(variants, variantFilter, roleLabel),
    [variants, variantFilter],
  );

  const targets: TranslationLocaleOption[] = useMemo(
    () => availableTargetLocales(catalog, variants, currentLocale),
    [catalog, variants, currentLocale],
  );

  const visibleTargets = useMemo(
    () => filterTargetLocales(targets, targetLocaleFilter),
    [targets, targetLocaleFilter],
  );
  /** Trimmed query for the zero-match state so it names the filter (#6415). */
  const targetLocaleNeedle = targetLocaleFilter
    .split(String.fromCharCode(0))
    .join("")
    .trim();

  const toggleLocale = useCallback((lang: string, next: boolean) => {
    setSelectedLocales((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(lang);
      else copy.delete(lang);
      return copy;
    });
  }, []);

  const handleCreate = useCallback(async () => {
    const numericId = resolveTranslationsContentId(itemId);
    if (numericId == null) {
      setCreateError(message(EXPLORER_MSG.TRANSLATIONS_INVALID_ITEM));
      return;
    }
    if (selectedLocales.size === 0) {
      setCreateError(message(EXPLORER_MSG.TRANSLATIONS_SELECT_LOCALE));
      return;
    }
    setCreating(true);
    setCreateError(null);
    setCreateSuccess(null);
    setCreateForbidden(false);
    try {
      const result = await createVariants({
        itemIds: [numericId],
        locales: Array.from(selectedLocales),
      });
      const count = result.created?.length ?? 0;
      setCreateSuccess(
        count === 1
          ? message(EXPLORER_MSG.TRANSLATIONS_CREATE_SUCCESS_SINGULAR)
          : message(EXPLORER_MSG.TRANSLATIONS_CREATE_SUCCESS_PLURAL).replace(
              "{count}",
              String(count),
            ),
      );
      setSelectedLocales(new Set());
      // Show the refreshed list (including the new copy) instead of keeping
      // a filter that could hide it behind a no-match state (#6414). The
      // target-locale search clears too so the next create starts unfiltered
      // (#6415).
      setVariantFilter("");
      setTargetLocaleFilter("");
      setReloadToken((n) => n + 1);
      onCreated?.(result);
    } catch (err: unknown) {
      if (
        err instanceof TranslationAuthError ||
        (err &&
          typeof err === "object" &&
          "status" in err &&
          (err as { status: number }).status === 403)
      ) {
        setCreateForbidden(true);
        setCreateError(message(EXPLORER_MSG.PERMISSION_DENIED));
        return;
      }
      if (
        err instanceof TranslationNotFoundError ||
        (err &&
          typeof err === "object" &&
          "status" in err &&
          (err as { status: number }).status === 404)
      ) {
        setCreateError(message(EXPLORER_MSG.TRANSLATIONS_NOT_FOUND));
        return;
      }
      if (
        err instanceof TranslationConflictError ||
        (err &&
          typeof err === "object" &&
          "status" in err &&
          (err as { status: number }).status === 409)
      ) {
        setCreateError(message(EXPLORER_MSG.TRANSLATIONS_CONFLICT));
        return;
      }
      setCreateError(
        formatApiError(err, message(EXPLORER_MSG.TRANSLATIONS_CREATE_ERROR)),
      );
    } finally {
      setCreating(false);
    }
  }, [itemId, selectedLocales, createVariants, onCreated]);

  // Panel sections carry an explicit light-surface text color: the editor
  // host mounts this panel under its dark root (inherited #e2e8f0), which
  // fails WCAG 2.2 AA contrast on the panel's own white background (#5657).
  const PANEL_TEXT = "#0f172a";
  const PANEL_SECONDARY_TEXT = "#334155";
  const PANEL_TERTIARY_TEXT = "#475569";

  const regionLabel = ariaLabel ?? message(EXPLORER_MSG.TRANSLATIONS_TITLE);

  if (state.kind === "loading") {
    return (
      <section
        role="region"
        aria-label={regionLabel}
        data-testid="translations-panel"
        data-testid-state="loading"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff", color: PANEL_TEXT }}
      >
        <p aria-live="polite">{message(EXPLORER_MSG.TRANSLATIONS_LOADING)}</p>
      </section>
    );
  }

  if (state.kind === "auth") {
    return (
      <section
        role="region"
        aria-label={regionLabel}
        data-testid="translations-panel"
        data-testid-state="auth"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff", color: PANEL_TEXT }}
      >
        <p role="status">{message(EXPLORER_MSG.PERMISSION_DENIED)}</p>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section
        role="region"
        aria-label={regionLabel}
        data-testid="translations-panel"
        data-testid-state="error"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff", color: PANEL_TEXT }}
      >
        <p role="alert">{state.message}</p>
      </section>
    );
  }

  return (
    <section
      role="region"
      aria-label={regionLabel}
      data-testid="translations-panel"
      data-testid-state="ok"
      className={className}
      style={{ border: "1px solid #ccc", padding: 12, background: "#fff", color: PANEL_TEXT }}
    >
      <header style={{ marginBottom: 8 }}>
        <h2
          style={{ margin: 0, fontSize: "1rem" }}
          data-testid="translations-panel-title"
        >
          {message(EXPLORER_MSG.TRANSLATIONS_TITLE)}
          {itemLabel ? (
            <span style={{ fontWeight: 400, marginLeft: 8, color: PANEL_SECONDARY_TEXT }}>
              — {itemLabel}
            </span>
          ) : null}
        </h2>
      </header>

      <div
        data-testid="translations-current-locale"
        style={{
          marginBottom: 12,
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <strong>{message(EXPLORER_MSG.TRANSLATIONS_CURRENT_LOCALE)}: </strong>
        <span
          data-testid="translations-current-locale-value"
          style={{
            display: "inline-block",
            padding: "2px 10px",
            borderRadius: 999,
            border: "1px solid #cbd5e1",
            background: "#f1f5f9",
            color: PANEL_TEXT,
            fontSize: 13,
            fontWeight: 600,
            letterSpacing: "0.02em",
          }}
        >
          {currentLocale && currentLocale.trim()
            ? currentLocale
            : message(EXPLORER_MSG.TRANSLATIONS_LOCALE_UNKNOWN)}
        </span>
      </div>

      <div data-testid="translations-variants" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
          {message(EXPLORER_MSG.TRANSLATIONS_VARIANTS_HEADING)}
        </h3>
        {variants.length === 0 ? (
          <p data-testid="translations-variants-empty" role="status">
            {message(EXPLORER_MSG.TRANSLATIONS_VARIANTS_EMPTY)}
          </p>
        ) : (
          <>
            <div style={{ marginBottom: 8 }}>
              <label
                htmlFor="translations-variants-search"
                style={{
                  display: "block",
                  fontSize: 13,
                  marginBottom: 4,
                  color: PANEL_SECONDARY_TEXT,
                }}
              >
                {message(EXPLORER_MSG.TRANSLATIONS_VARIANTS_SEARCH_LABEL)}
              </label>
              <input
                id="translations-variants-search"
                data-testid="translations-variants-search"
                type="search"
                value={variantFilter}
                placeholder={message(
                  EXPLORER_MSG.TRANSLATIONS_VARIANTS_SEARCH_PLACEHOLDER,
                )}
                onChange={(e) => setVariantFilter(e.target.value)}
                style={{
                  width: "100%",
                  maxWidth: 320,
                  fontSize: 13,
                  padding: "4px 8px",
                }}
              />
            </div>
            {visibleVariants.length === 0 ? (
              <p data-testid="translations-variants-no-match" role="status">
                {message(EXPLORER_MSG.TRANSLATIONS_VARIANTS_NO_MATCH)}
              </p>
            ) : (
              <SimpleCatalogTable
                tableTestId="translations-variants-table"
                tableStyle={{ fontSize: 13 }}
                rowTestId="translations-variant-row"
                columns={[
                  {
                    label: message(EXPLORER_MSG.TRANSLATIONS_COL_LOCALE),
                    scope: "col",
                    style: { textAlign: "left", padding: 4 },
                  },
                  {
                    label: message(EXPLORER_MSG.TRANSLATIONS_COL_ROLE),
                    scope: "col",
                    style: { textAlign: "left", padding: 4 },
                  },
                  {
                    label: message(EXPLORER_MSG.TRANSLATIONS_COL_CONTENT_ID),
                    scope: "col",
                    style: { textAlign: "left", padding: 4 },
                  },
                  {
                    label: message(EXPLORER_MSG.TRANSLATIONS_COL_OPEN),
                    scope: "col",
                    style: { textAlign: "left", padding: 4 },
                  },
                ]}
                rows={visibleVariants.map((v) => ({
                  key: `${v.contentId}-${v.locale ?? ""}-${v.role ?? ""}`,
                  testId: `translations-variant-row-${v.contentId}`,
                  cells: [
                    { content: v.locale ?? "—", style: { padding: 4 } },
                    { content: roleLabel(v.role), style: { padding: 4 } },
                    { content: v.contentId, style: { padding: 4 } },
                    {
                      content: (
                        <button
                          type="button"
                          data-testid={`translations-open-variant-${v.contentId}`}
                          disabled={!onOpenVariant || !v.contentId}
                          onClick={() => {
                            if (v.contentId) {
                              onOpenVariant?.(v.contentId, v.locale);
                            }
                          }}
                        >
                          {message(EXPLORER_MSG.TRANSLATIONS_OPEN_VARIANT)}
                        </button>
                      ),
                      style: { padding: 4 },
                    },
                  ],
                }))}
              />
            )}
          </>
        )}
      </div>

      <div
        data-testid="translations-create"
        style={{
          borderTop: "1px solid #eee",
          paddingTop: 12,
          marginBottom: 12,
        }}
      >
        <h3 style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
          {message(EXPLORER_MSG.TRANSLATIONS_CREATE_HEADING)}
        </h3>
        {createForbidden ? (
          <p role="status" data-testid="translations-create-forbidden">
            {message(EXPLORER_MSG.PERMISSION_DENIED)}
          </p>
        ) : targets.length === 0 ? (
          <p data-testid="translations-create-no-targets" role="status">
            {message(EXPLORER_MSG.TRANSLATIONS_NO_TARGET_LOCALES)}
          </p>
        ) : (
          <>
            <div style={{ marginBottom: 8 }}>
              <label
                htmlFor="translations-target-locales-search"
                style={{
                  display: "block",
                  fontSize: 13,
                  marginBottom: 4,
                  color: PANEL_SECONDARY_TEXT,
                }}
              >
                {message(EXPLORER_MSG.TRANSLATIONS_TARGET_LOCALES_SEARCH_LABEL)}
              </label>
              <input
                id="translations-target-locales-search"
                data-testid="translations-target-locales-search"
                type="search"
                value={targetLocaleFilter}
                placeholder={message(
                  EXPLORER_MSG.TRANSLATIONS_TARGET_LOCALES_SEARCH_PLACEHOLDER,
                )}
                onChange={(e) => setTargetLocaleFilter(e.target.value)}
                style={{
                  width: "100%",
                  maxWidth: 320,
                  fontSize: 13,
                  padding: "4px 8px",
                }}
              />
            </div>
            {visibleTargets.length === 0 ? (
              <p data-testid="translations-target-locales-no-match" role="status">
                {message(
                  EXPLORER_MSG.TRANSLATIONS_TARGET_LOCALES_NO_MATCH,
                ).replace("{filter}", targetLocaleNeedle)}
              </p>
            ) : (
            <fieldset
              data-testid="translations-locale-options"
              style={{ border: "none", margin: 0, padding: 0 }}
            >
              <legend style={{ fontSize: 13, marginBottom: 6 }}>
                {message(EXPLORER_MSG.TRANSLATIONS_TARGET_LOCALES)}
              </legend>
              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                {visibleTargets.map((t) => {
                  const checked = selectedLocales.has(t.languageString);
                  return (
                    <li key={t.languageString}>
                      <label
                        style={{
                          display: "inline-flex",
                          gap: 4,
                          alignItems: "center",
                          fontSize: 13,
                        }}
                      >
                        <input
                          type="checkbox"
                          data-testid={`translations-locale-option-${t.languageString}`}
                          checked={checked}
                          disabled={creating}
                          onChange={(e) =>
                            toggleLocale(t.languageString, e.target.checked)
                          }
                        />
                        <span>
                          {t.label}
                          {t.label !== t.languageString
                            ? ` (${t.languageString})`
                            : ""}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            )}
            <button
              type="button"
              data-testid="translations-create-submit"
              disabled={creating || selectedLocales.size === 0}
              onClick={() => {
                void handleCreate();
              }}
              style={{ marginTop: 10 }}
            >
              {creating
                ? message(EXPLORER_MSG.TRANSLATIONS_CREATING)
                : message(EXPLORER_MSG.TRANSLATIONS_CREATE_ACTION)}
            </button>
          </>
        )}
        {createError ? (
          <p role="alert" data-testid="translations-create-error">
            {createError}
          </p>
        ) : null}
        {createSuccess ? (
          <p role="status" data-testid="translations-create-success">
            {createSuccess}
          </p>
        ) : null}
      </div>

      <p
        data-testid="translations-inflight-note"
        style={{ fontSize: 12, color: PANEL_TERTIARY_TEXT, margin: 0 }}
      >
        {message(EXPLORER_MSG.TRANSLATIONS_INFLIGHT_OUT)}
      </p>
    </section>
  );
}

export default TranslationsPanel;
