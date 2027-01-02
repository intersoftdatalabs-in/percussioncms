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

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  createTheme,
  deleteTheme,
  listRichTextCustomStyles,
  listThemes,
  loadThemeCss,
  validateThemeName,
  type ThemeCssDocument,
  type ThemeNameIssue,
  type ThemeRichTextStyle,
  type ThemeSummaryRow,
} from "../api/design/themeManagementApi";
import { ExplorerConfirmDialog } from "../contentExplorer/ExplorerConfirmDialog";
import { catalogColors } from "../developer/catalogStyles";
import { message } from "../i18n/message";
import { DESIGN_MSG } from "./messages";

export interface ThemeManagementPanelProps {
  /** Theme selected on the open template layout (marked as current). */
  selectedTheme?: string;
  disabled?: boolean;
  /**
   * Reports whether a theme mutation is in flight or the delete confirmation
   * dialog is open. Hosts should keep the panel mounted and suspend their own
   * shortcuts while true (a completion notice must not be lost on unmount).
   */
  onBusyChange?: (busy: boolean) => void;
  /** Reports the current theme catalog after every load/refresh. */
  onThemesChanged?: (themes: readonly ThemeSummaryRow[]) => void;
  /** Reports a deleted theme so the host can clear an in-use selection. */
  onThemeDeleted?: (name: string) => void;
  onClose: () => void;
}

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  maxWidth: 320,
  boxSizing: "border-box",
};

const actionButtonStyle: React.CSSProperties = {
  padding: "5px 10px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: "transparent",
  color: catalogColors.text,
  cursor: "pointer",
  font: "inherit",
};

const hintStyle: React.CSSProperties = {
  color: catalogColors.muted,
  fontSize: "0.85rem",
  margin: "0 0 8px",
};

const sectionHeadingStyle: React.CSSProperties = {
  margin: "14px 0 4px",
  fontSize: "0.9rem",
};

function errMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) {
    return message(DESIGN_MSG.SESSION_REDIRECT);
  }
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

function nameIssueMessage(issue: ThemeNameIssue): string {
  if (issue === "required") {
    return message(DESIGN_MSG.THEME_CREATE_NAME_REQUIRED);
  }
  return message(DESIGN_MSG.THEME_CREATE_NAME_INVALID);
}

function ThemeListSection({
  themes,
  loading,
  error,
  disabled,
  deleting,
  selectedTheme,
  onRetry,
  onViewCss,
  onRequestDelete,
}: {
  themes: readonly ThemeSummaryRow[];
  loading: boolean;
  error: string | null;
  disabled: boolean;
  deleting: boolean;
  selectedTheme?: string;
  onRetry: () => void;
  onViewCss: (name: string) => void;
  onRequestDelete: (name: string) => void;
}): React.ReactElement {
  return (
    <div data-testid="design-theme-list-section">
      {loading ? (
        <div
          role="status"
          data-testid="design-theme-panel-loading"
          style={{ fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.THEME_PANEL_LOADING)}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          data-testid="design-theme-panel-error"
          style={{ color: catalogColors.error, fontSize: "0.9rem" }}
        >
          {error}{" "}
          <button
            type="button"
            data-testid="design-theme-panel-retry"
            onClick={onRetry}
            style={actionButtonStyle}
          >
            {message(DESIGN_MSG.THEME_PANEL_RETRY)}
          </button>
        </div>
      ) : null}
      {!loading && !error && themes.length === 0 ? (
        <div
          data-testid="design-theme-panel-empty"
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.THEME_PANEL_EMPTY)}
        </div>
      ) : null}
      {themes.length > 0 ? (
        <table
          data-testid="design-theme-table"
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "0.9rem",
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  textAlign: "left",
                  borderBottom: `1px solid ${catalogColors.headerBorder}`,
                  padding: "4px 6px",
                }}
              >
                {message(DESIGN_MSG.THEME_COL_NAME)}
              </th>
              <th
                style={{
                  textAlign: "left",
                  borderBottom: `1px solid ${catalogColors.headerBorder}`,
                  padding: "4px 6px",
                }}
              >
                {message(DESIGN_MSG.THEME_COL_ACTIONS)}
              </th>
            </tr>
          </thead>
          <tbody>
            {themes.map((theme, index) => (
              <tr
                key={theme.name}
                data-testid={`design-theme-row-${index}`}
                data-theme-name={theme.name}
              >
                <td
                  style={{
                    borderBottom: `1px solid ${catalogColors.rowBorder}`,
                    padding: "4px 6px",
                  }}
                >
                  <span data-testid={`design-theme-name-${index}`}>
                    {theme.name}
                  </span>
                  {selectedTheme === theme.name ? (
                    <span
                      data-testid={`design-theme-current-${index}`}
                      style={{
                        marginLeft: 6,
                        padding: "1px 6px",
                        borderRadius: 8,
                        background: "#ebf8ff",
                        color: catalogColors.accent,
                        fontSize: "0.75rem",
                      }}
                    >
                      {message(DESIGN_MSG.THEME_CURRENT_BADGE)}
                    </span>
                  ) : null}
                  {theme.cssFilePath ? (
                    <div
                      style={{
                        color: catalogColors.muted,
                        fontSize: "0.78rem",
                        fontFamily: "monospace",
                      }}
                    >
                      {theme.cssFilePath}
                    </div>
                  ) : null}
                </td>
                <td
                  style={{
                    borderBottom: `1px solid ${catalogColors.rowBorder}`,
                    padding: "4px 6px",
                    whiteSpace: "nowrap",
                  }}
                >
                  <button
                    type="button"
                    data-testid={`design-theme-view-css-${index}`}
                    aria-label={message(
                      DESIGN_MSG.THEME_VIEW_CSS_ARIA,
                    ).replace("{0}", theme.name)}
                    disabled={disabled}
                    onClick={() => onViewCss(theme.name)}
                    style={actionButtonStyle}
                  >
                    {message(DESIGN_MSG.THEME_VIEW_CSS)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid={`design-theme-delete-${index}`}
                    aria-label={message(
                      DESIGN_MSG.THEME_DELETE_ARIA,
                    ).replace("{0}", theme.name)}
                    disabled={disabled || deleting}
                    onClick={() => onRequestDelete(theme.name)}
                    style={actionButtonStyle}
                  >
                    {message(DESIGN_MSG.THEME_DELETE)}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

function ThemeCssViewSection({
  theme,
  loading,
  error,
  doc,
  onClose,
}: {
  theme: string | null;
  loading: boolean;
  error: string | null;
  doc: ThemeCssDocument | null;
  onClose: () => void;
}): React.ReactElement | null {
  if (theme == null) return null;
  return (
    <div
      data-testid="design-theme-css-view-section"
      style={{
        marginTop: 12,
        padding: 10,
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: 4,
        background: "#fff",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <h5
          data-testid="design-theme-css-view-title"
          style={{ margin: 0, fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.THEME_CSS_VIEW_TITLE).replace("{0}", theme)}
        </h5>
        <button
          type="button"
          data-testid="design-theme-css-close"
          aria-label={message(DESIGN_MSG.THEME_CSS_CLOSE)}
          onClick={onClose}
          style={{ ...actionButtonStyle, marginLeft: "auto" }}
        >
          {message(DESIGN_MSG.THEME_CSS_CLOSE)}
        </button>
      </div>
      {loading ? (
        <div
          role="status"
          data-testid="design-theme-css-loading"
          style={{ fontSize: "0.85rem", marginTop: 6 }}
        >
          {message(DESIGN_MSG.THEME_CSS_LOADING)}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          data-testid="design-theme-css-error"
          style={{ color: catalogColors.error, fontSize: "0.85rem", marginTop: 6 }}
        >
          {error}
        </div>
      ) : null}
      {doc ? (
        doc.css.length > 0 ? (
          <pre
            data-testid="design-theme-css-view"
            style={{
              margin: "8px 0 0",
              padding: 8,
              maxHeight: 240,
              overflow: "auto",
              whiteSpace: "pre-wrap",
              fontFamily:
                "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              fontSize: "0.8rem",
              background: "#f7fafc",
              border: `1px solid ${catalogColors.rowBorder}`,
              borderRadius: 4,
            }}
          >
            {doc.css}
          </pre>
        ) : (
          <div
            data-testid="design-theme-css-empty"
            style={{ color: catalogColors.muted, fontSize: "0.85rem", marginTop: 6 }}
          >
            {message(DESIGN_MSG.THEME_CSS_EMPTY)}
          </div>
        )
      ) : null}
    </div>
  );
}

function ThemeCreateForm({
  themes,
  name,
  source,
  error,
  busy,
  disabled,
  onNameChange,
  onSourceChange,
  onSubmit,
}: {
  themes: readonly ThemeSummaryRow[];
  name: string;
  source: string;
  error: string | null;
  busy: boolean;
  disabled: boolean;
  onNameChange: (value: string) => void;
  onSourceChange: (value: string) => void;
  onSubmit: () => void;
}): React.ReactElement {
  return (
    <div data-testid="design-theme-create-section">
      <h4 style={sectionHeadingStyle}>{message(DESIGN_MSG.THEME_CREATE_TITLE)}</h4>
      <p style={hintStyle}>{message(DESIGN_MSG.THEME_CREATE_HINT)}</p>
      <label
        htmlFor="design-theme-create-name"
        style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
      >
        {message(DESIGN_MSG.THEME_CREATE_NAME)}
      </label>
      <input
        id="design-theme-create-name"
        data-testid="design-theme-create-name"
        style={inputStyle}
        value={name}
        disabled={disabled || busy}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onNameChange(event.target.value)}
      />
      <label
        htmlFor="design-theme-create-source"
        style={{
          display: "block",
          marginTop: 8,
          marginBottom: 4,
          fontSize: "0.85rem",
        }}
      >
        {message(DESIGN_MSG.THEME_CREATE_SOURCE)}
      </label>
      <select
        id="design-theme-create-source"
        data-testid="design-theme-create-source"
        style={inputStyle}
        value={source}
        disabled={disabled || busy}
        onChange={(event) => onSourceChange(event.target.value)}
      >
        <option value="">
          {message(DESIGN_MSG.THEME_CREATE_SOURCE_DEFAULT)}
        </option>
        {themes.length > 0 ? (
          <optgroup label={message(DESIGN_MSG.THEME_CREATE_SOURCE_EXISTING)}>
            {themes.map((theme) => (
              <option key={theme.name} value={theme.name}>
                {theme.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      {error ? (
        <div
          role="alert"
          data-testid="design-theme-create-error"
          style={{
            color: catalogColors.error,
            fontSize: "0.85rem",
            marginTop: 6,
          }}
        >
          {error}
        </div>
      ) : null}
      <div style={{ marginTop: 8 }}>
        <button
          type="button"
          data-testid="design-theme-create-submit"
          disabled={disabled || busy}
          onClick={onSubmit}
          style={actionButtonStyle}
        >
          {busy
            ? message(DESIGN_MSG.THEME_CREATE_BUSY)
            : message(DESIGN_MSG.THEME_CREATE_SUBMIT)}
        </button>
      </div>
    </div>
  );
}

function CustomStylesSection({
  styles,
  loading,
  error,
  onRetry,
}: {
  styles: readonly ThemeRichTextStyle[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}): React.ReactElement {
  return (
    <div data-testid="design-theme-custom-styles-section">
      <h4 style={sectionHeadingStyle}>
        {message(DESIGN_MSG.THEME_CUSTOM_STYLES_TITLE)}
      </h4>
      <p style={hintStyle}>
        {message(DESIGN_MSG.THEME_CUSTOM_STYLES_HINT)}
      </p>
      {loading ? (
        <div
          role="status"
          data-testid="design-theme-custom-styles-loading"
          style={{ fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.THEME_CUSTOM_STYLES_LOADING)}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          data-testid="design-theme-custom-styles-error"
          style={{ color: catalogColors.error, fontSize: "0.85rem" }}
        >
          {error}{" "}
          <button
            type="button"
            data-testid="design-theme-custom-styles-retry"
            onClick={onRetry}
            style={actionButtonStyle}
          >
            {message(DESIGN_MSG.THEME_PANEL_RETRY)}
          </button>
        </div>
      ) : null}
      {!loading && !error && styles.length === 0 ? (
        <div
          data-testid="design-theme-custom-styles-empty"
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
        >
          {message(DESIGN_MSG.THEME_CUSTOM_STYLES_EMPTY)}
        </div>
      ) : null}
      {styles.length > 0 ? (
        <table
          data-testid="design-theme-custom-styles"
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "0.85rem",
          }}
        >
          <thead>
            <tr>
              <th
                style={{
                  textAlign: "left",
                  borderBottom: `1px solid ${catalogColors.headerBorder}`,
                  padding: "4px 6px",
                }}
              >
                {message(DESIGN_MSG.THEME_CUSTOM_STYLES_LABEL)}
              </th>
              <th
                style={{
                  textAlign: "left",
                  borderBottom: `1px solid ${catalogColors.headerBorder}`,
                  padding: "4px 6px",
                }}
              >
                {message(DESIGN_MSG.THEME_CUSTOM_STYLES_CLASS)}
              </th>
            </tr>
          </thead>
          <tbody>
            {styles.map((style, index) => (
              <tr
                key={`${style.className}-${index}`}
                data-testid={`design-theme-custom-style-${index}`}
              >
                <td
                  style={{
                    borderBottom: `1px solid ${catalogColors.rowBorder}`,
                    padding: "4px 6px",
                  }}
                >
                  {style.classLabel || style.className}
                </td>
                <td
                  style={{
                    borderBottom: `1px solid ${catalogColors.rowBorder}`,
                    padding: "4px 6px",
                    fontFamily: "monospace",
                  }}
                >
                  {style.className}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

/**
 * Theme management panel (#9822, parent #8960): lists installed themes,
 * shows a theme's CSS read-only, creates a theme from the default or an
 * existing theme with client-side name validation mirroring the server path
 * guard, deletes a theme behind an in-app confirmation (never
 * {@code window.confirm}), and displays the custom rich-text styles served
 * by {@code /theme/customstyles}.
 */
export function ThemeManagementPanel({
  selectedTheme,
  disabled = false,
  onBusyChange,
  onThemesChanged,
  onThemeDeleted,
  onClose,
}: ThemeManagementPanelProps): React.ReactElement {
  const [themes, setThemes] = useState<ThemeSummaryRow[]>([]);
  const [themesLoading, setThemesLoading] = useState(false);
  const [themesError, setThemesError] = useState<string | null>(null);
  const [styles, setStyles] = useState<ThemeRichTextStyle[]>([]);
  const [stylesLoading, setStylesLoading] = useState(false);
  const [stylesError, setStylesError] = useState<string | null>(null);
  const [cssTheme, setCssTheme] = useState<string | null>(null);
  const [cssLoading, setCssLoading] = useState(false);
  const [cssError, setCssError] = useState<string | null>(null);
  const [cssDoc, setCssDoc] = useState<ThemeCssDocument | null>(null);
  const [newName, setNewName] = useState("");
  const [source, setSource] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const cssSeqRef = useRef(0);
  const themesSeqRef = useRef(0);
  const themesRef = useRef<ThemeSummaryRow[]>([]);
  themesRef.current = themes;
  // Latest creation source, readable from the stable loadThemes callback
  // (which closes over no component state) and from confirmDelete after an
  // await, so a deleted/removed source is reconciled instead of sent hidden.
  const sourceRef = useRef("");
  sourceRef.current = source;
  const onThemesChangedRef = useRef(onThemesChanged);
  onThemesChangedRef.current = onThemesChanged;
  const onThemeDeletedRef = useRef(onThemeDeleted);
  onThemeDeletedRef.current = onThemeDeleted;
  const onBusyChangeRef = useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;
  // The confirmation dialog counts as busy so the host keeps the panel
  // mounted and suspends its keyboard shortcuts while the modal owns focus.
  const mutating = creating || deleting != null || pendingDelete != null;

  useEffect(() => {
    onBusyChangeRef.current?.(mutating);
  }, [mutating]);

  useEffect(() => {
    return () => {
      onBusyChangeRef.current?.(false);
    };
  }, []);

  const loadThemes = useCallback(async (): Promise<void> => {
    // Sequence guard (mirrors cssSeqRef in handleViewCss): a slow earlier
    // catalog response must never overwrite a newer refresh (e.g. the
    // post-create/post-delete reload finishing first) or clear its loading
    // state. Erlang BLOCK #9895 (1).
    themesSeqRef.current += 1;
    const seq = themesSeqRef.current;
    setThemesLoading(true);
    setThemesError(null);
    try {
      const rows = await listThemes();
      if (!mountedRef.current || seq !== themesSeqRef.current) return;
      setThemes(rows);
      // Reconcile the creation source against the refreshed catalog: if the
      // selected source theme no longer exists, reset the selector instead
      // of keeping a hidden stale value that handleCreate would send.
      // Erlang BLOCK #9895 (2).
      if (
        sourceRef.current &&
        !rows.some(
          (theme) =>
            theme.name.toLowerCase() === sourceRef.current.toLowerCase(),
        )
      ) {
        sourceRef.current = "";
        setSource("");
      }
      onThemesChangedRef.current?.(rows);
    } catch (err) {
      if (!mountedRef.current || seq !== themesSeqRef.current) return;
      setThemesError(errMsg(err, message(DESIGN_MSG.THEME_PANEL_LOAD_ERROR)));
    } finally {
      if (mountedRef.current && seq === themesSeqRef.current) {
        setThemesLoading(false);
      }
    }
  }, []);

  const loadStyles = useCallback(async (): Promise<void> => {
    setStylesLoading(true);
    setStylesError(null);
    try {
      const rows = await listRichTextCustomStyles();
      if (!mountedRef.current) return;
      setStyles(rows);
    } catch (err) {
      if (mountedRef.current) {
        setStylesError(
          errMsg(err, message(DESIGN_MSG.THEME_CUSTOM_STYLES_LOAD_ERROR)),
        );
      }
    } finally {
      if (mountedRef.current) setStylesLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadThemes();
    void loadStyles();
    return () => {
      mountedRef.current = false;
    };
  }, [loadThemes, loadStyles]);

  async function handleViewCss(themeName: string): Promise<void> {
    if (disabled || deleting != null) return;
    cssSeqRef.current += 1;
    const seq = cssSeqRef.current;
    setCssTheme(themeName);
    setCssDoc(null);
    setCssError(null);
    setCssLoading(true);
    try {
      const doc = await loadThemeCss(themeName);
      if (!mountedRef.current || seq !== cssSeqRef.current) return;
      setCssDoc(doc);
    } catch (err) {
      if (!mountedRef.current || seq !== cssSeqRef.current) return;
      setCssError(errMsg(err, message(DESIGN_MSG.THEME_CSS_LOAD_ERROR)));
    } finally {
      if (mountedRef.current && seq === cssSeqRef.current) {
        setCssLoading(false);
      }
    }
  }

  function closeCssView(): void {
    cssSeqRef.current += 1;
    setCssTheme(null);
    setCssDoc(null);
    setCssError(null);
    setCssLoading(false);
  }

  async function handleCreate(): Promise<void> {
    // Blocked while the catalog is loading: creating from a not-yet-loaded
    // catalog raced the initial load (stale response hid the new theme).
    // Erlang BLOCK #9895 (1).
    if (disabled || creating || deleting != null || themesLoading) return;
    setNotice(null);
    setDeleteError(null);
    const cleanName = newName.trim();
    const issue = validateThemeName(cleanName);
    if (issue != null) {
      setCreateError(nameIssueMessage(issue));
      return;
    }
    // Compare case-insensitively: Windows and default macOS volumes treat
    // `Brand` and `brand` as the same folder, so an exact-match check would
    // let the server copy over an existing theme there (#9822 review).
    const lowerName = cleanName.toLowerCase();
    if (
      themesRef.current.some(
        (theme) => theme.name.toLowerCase() === lowerName,
      )
    ) {
      setCreateError(message(DESIGN_MSG.THEME_CREATE_NAME_DUPLICATE));
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      // Defense in depth: never send a source that is absent from the
      // current catalog (deleted/removed themes are also cleared in
      // confirmDelete and reconciled in loadThemes). Erlang BLOCK #9895 (2).
      const sourceStillExists =
        source !== "" &&
        themesRef.current.some(
          (theme) => theme.name.toLowerCase() === source.toLowerCase(),
        );
      const created = await createTheme(
        cleanName,
        sourceStillExists ? source : undefined,
      );
      if (!mountedRef.current) return;
      setNewName("");
      setSource("");
      setNotice(
        message(DESIGN_MSG.THEME_CREATED).replace(
          "{0}",
          created.name || cleanName,
        ),
      );
      await loadThemes();
    } catch (err) {
      if (mountedRef.current) {
        setCreateError(errMsg(err, message(DESIGN_MSG.THEME_CREATE_ERROR)));
      }
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  }

  async function confirmDelete(themeName: string): Promise<void> {
    if (disabled || deleting != null || creating) return;
    setNotice(null);
    setDeleteError(null);
    setDeleting(themeName);
    try {
      await deleteTheme(themeName);
      if (!mountedRef.current) return;
      if (cssTheme === themeName) {
        closeCssView();
      }
      // Clear a creation source pointing at the deleted theme (case-
      // insensitive, like the duplicate-name check) so the selector resets
      // to the default and handleCreate never sends the deleted name.
      // Erlang BLOCK #9895 (2).
      if (
        sourceRef.current &&
        sourceRef.current.toLowerCase() === themeName.toLowerCase()
      ) {
        sourceRef.current = "";
        setSource("");
      }
      setNotice(
        message(DESIGN_MSG.THEME_DELETED).replace("{0}", themeName),
      );
      onThemeDeletedRef.current?.(themeName);
      await loadThemes();
    } catch (err) {
      if (mountedRef.current) {
        setDeleteError(errMsg(err, message(DESIGN_MSG.THEME_DELETE_ERROR)));
      }
    } finally {
      if (mountedRef.current) setDeleting(null);
    }
  }

  return (
    <section
      data-testid="design-theme-panel"
      aria-label={message(DESIGN_MSG.THEME_PANEL_TITLE)}
      style={{
        marginTop: 10,
        padding: 12,
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: 6,
        background: "#f7fafc",
        maxWidth: 720,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <h4 style={{ margin: 0, fontSize: "0.95rem" }}>
          {message(DESIGN_MSG.THEME_PANEL_TITLE)}
        </h4>
        <button
          type="button"
          data-testid="design-theme-panel-close"
          disabled={mutating}
          onClick={onClose}
          style={{ ...actionButtonStyle, marginLeft: "auto" }}
        >
          {message(DESIGN_MSG.THEME_PANEL_CLOSE)}
        </button>
      </div>
      <p style={hintStyle}>{message(DESIGN_MSG.THEME_PANEL_HINT)}</p>
      {notice ? (
        <div
          role="status"
          data-testid="design-theme-panel-notice"
          style={{ color: "#276749", fontSize: "0.9rem", marginBottom: 6 }}
        >
          {notice}
        </div>
      ) : null}
      {deleteError ? (
        <div
          role="alert"
          data-testid="design-theme-delete-error"
          style={{ color: catalogColors.error, fontSize: "0.9rem", marginBottom: 6 }}
        >
          {deleteError}
        </div>
      ) : null}
      <ThemeListSection
        themes={themes}
        loading={themesLoading}
        error={themesError}
        disabled={disabled}
        deleting={deleting != null || creating}
        selectedTheme={selectedTheme}
        onRetry={() => void loadThemes()}
        onViewCss={(name) => void handleViewCss(name)}
        onRequestDelete={(name) => {
          if (disabled || mutating) return;
          setPendingDelete(name);
        }}
      />
      <ThemeCssViewSection
        theme={cssTheme}
        loading={cssLoading}
        error={cssError}
        doc={cssDoc}
        onClose={closeCssView}
      />
      <ThemeCreateForm
        themes={themes}
        name={newName}
        source={source}
        error={createError}
        busy={creating}
        disabled={disabled || deleting != null || themesLoading}
        onNameChange={(value) => {
          setNewName(value);
          setCreateError(null);
        }}
        onSourceChange={setSource}
        onSubmit={() => void handleCreate()}
      />
      <CustomStylesSection
        styles={styles}
        loading={stylesLoading}
        error={stylesError}
        onRetry={() => void loadStyles()}
      />
      {pendingDelete != null ? (
        <ExplorerConfirmDialog
          title={message(DESIGN_MSG.THEME_DELETE_TITLE)}
          body={message(DESIGN_MSG.THEME_DELETE_CONFIRM).replace(
            "{0}",
            pendingDelete,
          )}
          testIdPrefix="design-theme-delete"
          confirmLabel={message(DESIGN_MSG.THEME_DELETE)}
          cancelLabel={message(DESIGN_MSG.REGION_CSS_CANCEL)}
          onConfirm={() => {
            const name = pendingDelete;
            setPendingDelete(null);
            void confirmDelete(name);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}
    </section>
  );
}
