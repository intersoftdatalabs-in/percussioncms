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
 * Insertion panels for the Active Assembly inline rich-text toolbar (#9846,
 * parent #8960): raw HTML fragment, Percussion global variable, and inline
 * template/variant link. Mirrors the Content Editor TipTap plugin bar's
 * dialogs ({@code rxinserthtml}, {@code percglobalvariables},
 * {@code rxinline}) — reusing its TMX keys and global-variable source —
 * while the DOM mutation itself stays in {@code richTextCommands.ts}.
 *
 * <p>Dialog contract (same as the TipTap bar): each panel is a labelled
 * {@code role="dialog"} whose first field takes focus on open and whose
 * Escape closes back to the invoking toolbar button.</p>
 */

import React, { useEffect, useRef, useState } from "react";
import { message } from "../i18n/message";
import { EDITOR_MSG } from "../editor/messages";
import {
  fetchGlobalVariables,
  type GlobalVariableEntry,
} from "../api/dashboard/gadgetApi";
import { readGlobalVariableData } from "../editor/tiptap/tiptapPercussion";
import { resolveManagedLinkRef } from "../editor/tiptap/tiptapContentPicker";
import {
  collectTemplateChoices,
  type TemplateChoice,
} from "../editor/tiptap/tiptapTemplateChoices";
import {
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import { fetchInlineRenderLink } from "../api/contentExplorer/renderLinkApi";
import { parseExplorerContentId } from "../api/contentExplorer/pathItemId";
import type { SelectionResult } from "../api/contentExplorer/types";
import { ContentBrowser } from "../contentBrowser/ContentBrowser";
import { isSafeRichUrl, sanitizeRichHtml } from "./richTextCommands";
import { ASSEMBLY_MSG } from "./messages";
import styles from "./AssemblyHost.module.css";

interface PanelHandlers {
  /** Fired after the toolbar inserts the value into the edited region. */
  onApplied: () => void;
  /** Cancel (button or Escape); the toolbar restores focus. */
  onCancel: () => void;
}

export interface RichHtmlInsertPanelProps extends PanelHandlers {
  fieldName: string;
  /** Insert the fragment; false leaves the region untouched. */
  onApply: (fragment: string) => boolean;
}

/** Raw HTML fragment insert with strict sanitization on apply. */
export function RichHtmlInsertPanel({
  fieldName,
  onApply,
  onApplied,
  onCancel,
}: RichHtmlInsertPanelProps): React.ReactElement {
  const [fragment, setFragment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const apply = (): void => {
    if (fragment.trim().length === 0) {
      setError(message(EDITOR_MSG.TIPTAP_PERC_REQUIRED));
      return;
    }
    if (!onApply(fragment)) {
      // The region is untouched: name unsafe-only markup with the HTML
      // gate copy, any other refusal (cannot host a block insert / anchor
      // inside a link) with the shared "cannot be inserted here" copy.
      const safeMarkup = sanitizeRichHtml(fragment, document).trim();
      setError(
        message(
          safeMarkup.length === 0
            ? EDITOR_MSG.HTML_UNSAFE
            : ASSEMBLY_MSG.RICH_BROWSE_FAILED,
        ),
      );
      return;
    }
    onApplied();
  };

  return (
    <div
      className={styles.richPanel}
      role="dialog"
      aria-label={message(EDITOR_MSG.TIPTAP_PERC_INSERT_HTML)}
      data-testid="assembly-rich-html-dialog"
      data-field={fieldName}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <span className={styles.richPanelTitle}>
        {message(EDITOR_MSG.TIPTAP_PERC_INSERT_HTML)}
      </span>
      <textarea
        ref={inputRef}
        className={styles.richPanelTextarea}
        data-testid="assembly-rich-html-input"
        aria-label={message(EDITOR_MSG.TIPTAP_PERC_HTML_CONTENT)}
        value={fragment}
        onChange={(event) => {
          setFragment(event.target.value);
          setError(null);
        }}
      />
      {error ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-html-error"
        >
          {error}
        </span>
      ) : null}
      <span className={styles.richPanelActions}>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-html-apply"
          onClick={apply}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_APPLY)}
        </button>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-html-cancel"
          onClick={onCancel}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_CLOSE)}
        </button>
      </span>
    </div>
  );
}

export interface RichVariableInsertPanelProps extends PanelHandlers {
  fieldName: string;
  /** Insert the marker for a resolved variable name/value. */
  onApply: (name: string, value: string) => boolean;
}

/** Percussion global-variable picker (hosted table, REST table, or manual). */
export function RichVariableInsertPanel({
  fieldName,
  onApply,
  onApplied,
  onCancel,
}: RichVariableInsertPanelProps): React.ReactElement {
  const hosted = readGlobalVariableData();
  const hostedNames = hosted ? Object.keys(hosted).sort() : [];
  const [remote, setRemote] = useState<Record<string, string> | null>(null);
  const [loading, setLoading] = useState(hosted == null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState(hostedNames[0] ?? "");
  const [manual, setManual] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [loading, loadFailed]);

  useEffect(() => {
    if (hosted != null) {
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    fetchGlobalVariables()
      .then((entries: GlobalVariableEntry[]) => {
        if (cancelled) {
          return;
        }
        const table: Record<string, string> = {};
        for (const entry of entries) {
          if (entry.name) {
            table[entry.name] = entry.value;
          }
        }
        setRemote(table);
        setSelected(Object.keys(table).sort()[0] ?? "");
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setRemote(null);
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const table = hosted ?? remote;
  const names = table ? Object.keys(table).sort() : [];
  const variableName = names.length > 0 ? selected || names[0] : manual.trim();

  const apply = (): void => {
    if (variableName.length === 0) {
      setError(message(EDITOR_MSG.TIPTAP_PERC_REQUIRED));
      return;
    }
    // Guard the lookup against prototype keys when REST returns an object
    // table (a manually entered `toString` must resolve to "", not the
    // inherited function).
    const value =
      table && Object.prototype.hasOwnProperty.call(table, variableName)
        ? table[variableName]
        : "";
    if (!onApply(variableName, value)) {
      setError(message(EDITOR_MSG.TIPTAP_PERC_REQUIRED));
      return;
    }
    onApplied();
  };

  return (
    <div
      className={styles.richPanel}
      role="dialog"
      aria-label={message(EDITOR_MSG.TIPTAP_PERC_GLOBAL_VARIABLE)}
      data-testid="assembly-rich-variable-dialog"
      data-field={fieldName}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <span className={styles.richPanelTitle}>
        {message(EDITOR_MSG.TIPTAP_PERC_GLOBAL_VARIABLE)}
      </span>
      {loading ? (
        <span
          className={styles.status}
          data-testid="assembly-rich-variable-loading"
        >
          {message(EDITOR_MSG.TIPTAP_PERC_VARIABLE_LOADING)}
        </span>
      ) : null}
      {loadFailed ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-variable-load-failed"
        >
          {message(EDITOR_MSG.TIPTAP_PERC_VARIABLE_FAILED)}
        </span>
      ) : null}
      {names.length > 0 ? (
        <select
          ref={inputRef as React.RefObject<HTMLSelectElement | null>}
          className={styles.richPanelSelect}
          data-testid="assembly-rich-variable-input"
          aria-label={message(EDITOR_MSG.TIPTAP_PERC_VARIABLE_NAME)}
          value={selected || names[0]}
          onChange={(event) => {
            setSelected(event.target.value);
            setError(null);
          }}
        >
          {names.map((variable) => (
            <option key={variable} value={variable}>
              {variable}
            </option>
          ))}
        </select>
      ) : (
        <input
          ref={inputRef as React.RefObject<HTMLInputElement | null>}
          className={styles.richPanelInput}
          data-testid="assembly-rich-variable-input"
          aria-label={message(EDITOR_MSG.TIPTAP_PERC_VARIABLE_NAME)}
          value={manual}
          onChange={(event) => {
            setManual(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              apply();
            }
          }}
        />
      )}
      {error ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-variable-error"
        >
          {error}
        </span>
      ) : null}
      <span className={styles.richPanelActions}>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-variable-apply"
          onClick={apply}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_APPLY)}
        </button>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-variable-cancel"
          onClick={onCancel}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_CLOSE)}
        </button>
      </span>
    </div>
  );
}

export interface RichTemplateInsertRef {
  path: string;
  text?: string;
  dependentId?: string;
  dependentVariantId?: string;
  jcrPath?: string;
}

export interface RichTemplateInsertPanelProps extends PanelHandlers {
  fieldName: string;
  /** Insert the managed inline template anchor; false refuses. */
  onApply: (ref: RichTemplateInsertRef) => boolean;
}

/**
 * Inline template/variant link insert. A template anchor carries an inline
 * relationship the server keys on ({@code rxinlineslot}/{@code inlinetype}
 * plus {@code sys_dependentid} and {@code sys_dependentvariantid}), so the
 * link is resolved from a picked CMS item plus its allowed snippet-template
 * variant — the same browse + render-link + template-list flow the Content
 * Editor inline-template dialog uses. The path/text stay editable after the
 * pick; Apply requires a resolved item and variant and refuses unsafe
 * addresses.
 */
export function RichTemplateInsertPanel({
  fieldName,
  onApply,
  onApplied,
  onCancel,
}: RichTemplateInsertPanelProps): React.ReactElement {
  const [path, setPath] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolveFailed, setResolveFailed] = useState(false);
  const [managed, setManaged] = useState<{
    dependentId: string;
    jcrPath: string;
  } | null>(null);
  const [templates, setTemplates] = useState<TemplateChoice[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesFailed, setTemplatesFailed] = useState(false);
  /**
   * Monotonic pick generation: a stale preview/template completion must not
   * overwrite a newer pick or commit a variant id from a superseded item.
   */
  const pickGen = useRef(0);
  const pathRef = useRef<HTMLInputElement | null>(null);
  const browseRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    pathRef.current?.focus();
  }, []);

  const closePickerAndRefocus = (): void => {
    setPickerOpen(false);
    browseRef.current?.focus();
  };

  async function loadTemplates(contentId: number, gen: number): Promise<void> {
    setTemplatesLoading(true);
    setTemplatesFailed(false);
    try {
      const menus = await findAllowedTemplateMenus(contentId, false);
      if (pickGen.current !== gen) {
        return;
      }
      const choices = collectTemplateChoices(
        mapActionMenusToMenuActions(menus),
      );
      setTemplates(choices);
      setTemplateId(choices.length > 0 ? choices[0].id : "");
    } catch {
      if (pickGen.current !== gen) {
        return;
      }
      setTemplates([]);
      setTemplateId("");
      setTemplatesFailed(true);
    } finally {
      if (pickGen.current === gen) {
        setTemplatesLoading(false);
      }
    }
  }

  async function pickContent(selection: SelectionResult): Promise<void> {
    setPickerOpen(false);
    const picked = selection.items[0];
    const contentId = picked ? parseExplorerContentId(picked.id) : null;
    if (!picked || contentId == null) {
      setResolveFailed(true);
      return;
    }
    const gen = ++pickGen.current;
    setResolving(true);
    setResolveFailed(false);
    setError(null);
    try {
      const preview = await fetchInlineRenderLink(contentId);
      if (pickGen.current !== gen) {
        return;
      }
      const ref = resolveManagedLinkRef(preview, picked.path);
      if (!ref) {
        setResolveFailed(true);
        return;
      }
      setPath(picked.path);
      setManaged({
        dependentId: ref.dependentId ?? String(contentId),
        jcrPath: ref.jcrPath ?? picked.path,
      });
      if (picked.name) {
        // Preserve link text the author typed while the preview resolved.
        setText((current) => (current.trim().length > 0 ? current : picked.name ?? ""));
      }
      await loadTemplates(contentId, gen);
    } catch {
      if (pickGen.current !== gen) {
        return;
      }
      setResolveFailed(true);
    } finally {
      if (pickGen.current === gen) {
        setResolving(false);
      }
    }
  }

  const canApply =
    path.trim().length > 0 &&
    managed != null &&
    templateId.length > 0 &&
    !resolving &&
    !templatesLoading;

  const apply = (): void => {
    if (!canApply || managed == null) {
      setError(message(EDITOR_MSG.TIPTAP_PERC_REQUIRED));
      return;
    }
    const address = path.trim();
    if (!isSafeRichUrl(address)) {
      setError(message(EDITOR_MSG.TIPTAP_LINK_UNSAFE));
      return;
    }
    if (
      !onApply({
        path: address,
        text: text.trim(),
        dependentId: managed.dependentId,
        dependentVariantId: templateId,
        jcrPath: managed.jcrPath,
      })
    ) {
      setError(message(ASSEMBLY_MSG.RICH_BROWSE_FAILED));
      return;
    }
    onApplied();
  };

  return (
    <div
      className={styles.richPanel}
      role="dialog"
      aria-label={message(EDITOR_MSG.TIPTAP_PERC_INLINE_TEMPLATE)}
      data-testid="assembly-rich-template-dialog"
      data-field={fieldName}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <span className={styles.richPanelTitle}>
        {message(EDITOR_MSG.TIPTAP_PERC_INLINE_TEMPLATE)}
      </span>
      <span className={styles.richPanelRow}>
        <input
          ref={pathRef}
          className={styles.richPanelInput}
          data-testid="assembly-rich-template-path"
          aria-label={message(EDITOR_MSG.TIPTAP_PERC_TEMPLATE_PATH)}
          placeholder={message(EDITOR_MSG.TIPTAP_PERC_SITE_PATH_PLACEHOLDER)}
          value={path}
          onChange={(event) => {
            // Manual path edits invalidate the picked item and its variant:
            // the relationship ids belong to the picked item, never to a
            // different address the author typed over.
            setPath(event.target.value);
            setError(null);
            pickGen.current += 1;
            setResolving(false);
            setTemplatesLoading(false);
            setManaged(null);
            setTemplates([]);
            setTemplateId("");
            setTemplatesFailed(false);
            setResolveFailed(false);
          }}
        />
        <button
          type="button"
          ref={browseRef}
          className={styles.richButton}
          data-testid="assembly-rich-template-browse"
          disabled={resolving || templatesLoading}
          onClick={() => setPickerOpen((open) => !open)}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_BROWSE)}
        </button>
      </span>
      <input
        className={styles.richPanelInput}
        data-testid="assembly-rich-template-text"
        aria-label={message(EDITOR_MSG.TIPTAP_PERC_TEMPLATE_TEXT)}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
      />
      {resolving || templatesLoading ? (
        <span
          className={styles.status}
          data-testid="assembly-rich-template-loading"
        >
          {message(
            templatesLoading
              ? EDITOR_MSG.TIPTAP_PERC_TEMPLATE_LOADING
              : EDITOR_MSG.TIPTAP_PERC_PICK_LOADING,
          )}
        </span>
      ) : null}
      {resolveFailed ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-template-resolve-error"
        >
          {message(EDITOR_MSG.TIPTAP_PERC_PICK_RESOLVE_FAILED)}
        </span>
      ) : null}
      {templatesFailed ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-template-list-error"
        >
          {message(EDITOR_MSG.TIPTAP_PERC_TEMPLATE_FAILED)}
        </span>
      ) : null}
      {managed && !templatesLoading && templates.length > 0 ? (
        <select
          className={styles.richPanelSelect}
          data-testid="assembly-rich-template-select"
          aria-label={message(EDITOR_MSG.TIPTAP_PERC_TEMPLATE_SELECT)}
          value={templateId}
          onChange={(event) => {
            setTemplateId(event.target.value);
            setError(null);
          }}
        >
          {templates.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : null}
      {managed && !templatesLoading && !templatesFailed && templates.length === 0 ? (
        <span
          className={styles.status}
          data-testid="assembly-rich-template-empty"
        >
          {message(EDITOR_MSG.TIPTAP_PERC_TEMPLATE_EMPTY)}
        </span>
      ) : null}
      {error ? (
        <span
          role="alert"
          className={styles.richError}
          data-testid="assembly-rich-template-error"
        >
          {error}
        </span>
      ) : null}
      <span className={styles.richPanelActions}>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-template-apply"
          disabled={!canApply}
          onClick={apply}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_APPLY)}
        </button>
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-template-cancel"
          onClick={onCancel}
        >
          {message(EDITOR_MSG.TIPTAP_PERC_CLOSE)}
        </button>
      </span>
      {pickerOpen ? (
        <div
          className={styles.richPanelPicker}
          data-testid="assembly-rich-template-picker"
        >
          <ContentBrowser
            mode="select"
            allowItemSelect
            allowFolderSelect={false}
            enableSearch
            allowedTypes={null}
            title={message(EDITOR_MSG.TIPTAP_PERC_PICK_TITLE)}
            onCancel={closePickerAndRefocus}
            onConfirm={(selection: SelectionResult) => {
              void pickContent(selection);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
