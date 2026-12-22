/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * TipTap formatting toolbar for HTML fields (#5622 slice #5651).
 *
 * <p>Ports the {@code rx_default_config.json} toolbar to the bundled TipTap
 * editor: undo/redo, bold/italic/underline/strikethrough, text/highlight
 * color pickers with clear-styling and a bookmark dialog (#8397), text style
 * (paragraph/headings H1–H6), blockquote, alignment, bullet/numbered lists
 * with indent/outdent, link/unlink with an inline address editor, inline
 * code/code block, and table editing (insert, row/column add/remove,
 * merge/split cells, delete, caption and table-properties dialogs),
 * reporting through the widget {@code onChange} HTML contract. Every
 * control drives a StarterKit, table-caption, table-properties, or configured extension command — no custom plugins
 * (slice #5652) — and reports through the same contract, so the existing
 * {@code PUT /services/itemmanagement/item/fields/{id}} persist path is
 * reused unchanged.</p>
 *
 * <p>Buttons keep editor focus (and the selection) with a mousedown guard:
 * without it the click would move focus to the button and list/link/table
 * commands would apply to a collapsed caret instead of the selection.</p>
 *
 * <p>Keyboard contract (#6588, WAI-APG toolbar pattern): the toolbar keeps
 * a single tab stop via roving tabindex — Left/Right/Home/End move across
 * enabled controls, Enter/Space activate natively. The link, table
 * caption, and table-properties editors are labelled dialogs: opening moves
 * focus to the first field and Escape closes it returning focus to the
 * invoking button.</p>
 */

import type { ChainedCommands, Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { message } from "../../i18n/message";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";
import { getTableCaptionText } from "./tiptapTableCaption";
import {
  getTablePos,
  getTablePropertiesState,
  mapPinnedTablePos,
} from "./tiptapTableProperties";
import { sanitizeAnchorName } from "./tiptapPercussionNodes";
import { isPastedLinkHrefSafe } from "./tiptapWordPaste";

export interface TipTapToolbarProps {
  /** Mounted editor. Null (pre-mount) renders disabled controls. */
  editor: Editor | null;
  /** Field name, used to scope test ids. */
  name: string;
}

type HeadingValue = "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

function headingValue(editor: Editor | null): HeadingValue {
  if (!editor) {
    return "p";
  }
  for (const level of [1, 2, 3, 4, 5, 6] as const) {
    if (editor.isActive("heading", { level })) {
      return `h${level}` as HeadingValue;
    }
  }
  return "p";
}

/** Probe a command without running it (no focus steal, headless-safe). */
function canRun(
  editor: Editor | null,
  check: (chain: ChainedCommands) => boolean,
): boolean {
  if (!editor) {
    return false;
  }
  try {
    return check(editor.can().chain());
  } catch {
    return false;
  }
}

function runCommand(
  editor: Editor | null,
  apply: (chain: ChainedCommands) => unknown,
): void {
  if (!editor) {
    return;
  }
  apply(editor.chain().focus());
}

/**
 * Collapse the selection to a caret at its trailing edge (#5932).
 *
 * <p>Dialog apply paths (link address entry) restore the pre-dialog range
 * through {@code focus()} and then close the popover. Leaving that range in
 * place lets a fast follow-up Enter run against a stale ProseMirror
 * selection: {@code splitListItem} deletes the range before splitting, so
 * the list item loses its text. Collapsing here dispatches a transaction,
 * so editor state and the DOM caret reconcile synchronously and later
 * keystrokes can never observe the closed dialog's range. TinyMCE's link
 * dialog likewise leaves a caret, not a selection.</p>
 */
function collapseSelectionToCaret(editor: Editor): void {
  const { empty, to } = editor.state.selection;
  if (!empty) {
    editor.commands.setTextSelection(to);
  }
}

/**
 * Roving-tabindex slot shared by the toolbar root and its buttons (#6588).
 * {@code null} outside a toolbar provider (e.g. standalone
 * {@code TipTapToolButton} use), where every button keeps the legacy
 * always-tabbable behavior.
 *
 * <p>Exported so the Percussion plugin bar (#6589) joins the same APG
 * contract with its own slot: each toolbar keeps exactly one tab stop, so
 * Tab enters each editor toolbar exactly once.</p>
 */
interface RovingSlot {
  roving: string;
  adopt: (action: string) => void;
}

export const TipTapRovingContext = createContext<RovingSlot | null>(null);
const RovingContext = TipTapRovingContext;

interface ToolButtonProps {
  action: string;
  name: string;
  label: string;
  visible: React.ReactNode;
  pressed?: boolean;
  disabled?: boolean;
  onPress: () => void;
  /**
   * Explicit tab order override. Ignored inside a roving provider, where
   * the slot decides ({@code 0} for the active control, {@code -1} for the
   * rest). Defaults to 0 so non-provider callers are unaffected.
   */
  tabIndex?: number;
  /** Reports focus so the toolbar can move the roving slot (provider only). */
  onFocusControl?: () => void;
  /** Forwarded to the underlying button (focus return, dialog triggers). */
  buttonRef?: React.Ref<HTMLButtonElement>;
  /** Dialog-trigger wiring (link editor): expanded state + controlled id. */
  ariaExpanded?: boolean;
  ariaControls?: string;
  /**
   * Keyboard shortcut advertised to assistive technology (#7862, WCAG 2.2 AA
   * evidence pass). Rendered as {@code aria-keyshortcuts} so screen readers
   * announce the editor-surface shortcut (e.g. {@code Control+Shift+L});
   * the shortcut itself is scoped to the ProseMirror surface.
   */
  keyShortcuts?: string;
}

function ToolButton({
  action,
  name,
  label,
  visible,
  pressed = false,
  disabled = false,
  onPress,
  tabIndex = 0,
  onFocusControl,
  buttonRef,
  ariaExpanded,
  ariaControls,
  keyShortcuts,
}: ToolButtonProps): React.ReactElement {
  const roving = useContext(RovingContext);
  const resolvedTabIndex = roving ? (roving.roving === action ? 0 : -1) : tabIndex;
  const resolvedOnFocus = roving
    ? () => roving.adopt(action)
    : onFocusControl;
  return (
    <button
      type="button"
      ref={buttonRef}
      className={`${styles.tiptapTool} ${pressed ? styles.tiptapToolActive : ""}`}
      data-testid={`tiptap-${action}-${name}`}
      aria-pressed={pressed}
      tabIndex={resolvedTabIndex}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      aria-keyshortcuts={keyShortcuts}
      disabled={disabled}
      // Keep the editor selection: focusing the button would collapse it.
      onMouseDown={(e) => e.preventDefault()}
      onFocus={resolvedOnFocus}
      onClick={onPress}
    >
      {/* Glyph is visual only; the accessible name comes from the
          screen-reader text so axe label-in-name always passes. */}
      <span aria-hidden="true">{visible}</span>
      <span className={styles.tiptapSrOnly}>{label}</span>
    </button>
  );
}

/**
 * Toolbar control order for roving tabindex (#6588, WAI-APG toolbar
 * pattern). The style {@code select} participates as the {@code "style"}
 * slot between underline and align-left; every entry maps to the
 * {@code tiptap-<action>-<name>} test id.
 */
const CONTROL_ORDER = [
  "undo",
  "redo",
  "bold",
  "italic",
  "underline",
  "strike",
  "text-color",
  "highlight-color",
  "text-style-clear",
  "bookmark",
  "style",
  "quote",
  "align-left",
  "align-center",
  "align-right",
  "align-justify",
  "bullist",
  "numlist",
  "outdent",
  "indent",
  "link",
  "unlink",
  "code-inline",
  "code-block",
  "table-insert",
  "table-add-row",
  "table-remove-row",
  "table-add-col",
  "table-remove-col",
  "table-merge-cells",
  "table-split-cell",
  "table-delete",
  "table-caption",
  "table-properties",
] as const;

type ControlAction = (typeof CONTROL_ORDER)[number];

export function TipTapToolbar({ editor, name }: TipTapToolbarProps): React.ReactElement {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [anchorOpen, setAnchorOpen] = useState(false);
  const [anchorName, setAnchorName] = useState("");
  const [anchorError, setAnchorError] = useState(false);
  const [captionOpen, setCaptionOpen] = useState(false);
  const [captionText, setCaptionText] = useState("");
  const [captionExisting, setCaptionExisting] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [propsHeaderRow, setPropsHeaderRow] = useState(false);
  const [propsHeaderCol, setPropsHeaderCol] = useState(false);
  const [propsSummary, setPropsSummary] = useState("");
  const [propsSummaryExisting, setPropsSummaryExisting] = useState(false);
  /**
   * Prefill snapshot for delta Apply: only toggles the author changed are
   * written, so a summary-only Apply leaves mixed headers untouched. The
   * opener table position pins the Apply to the dialog's table (#7479), so
   * a caret that wandered into another table while the dialog was open
   * cannot redirect the write. The pin is mapped through every transaction
   * while the dialog is open and invalidated when the opener is deleted
   * (#7490), so edits before the opener cannot stale it and a deleted
   * opener refuses instead of aliasing a neighbor.
   */
  const propsSnapshot = useRef<{
    headerRow: boolean;
    headerColumn: boolean;
    tablePos: number | null;
    openerDeleted: boolean;
  } | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const linkButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const anchorButtonRef = useRef<HTMLButtonElement | null>(null);
  const anchorInputRef = useRef<HTMLInputElement | null>(null);
  const captionButtonRef = useRef<HTMLButtonElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);
  const propsButtonRef = useRef<HTMLButtonElement | null>(null);
  /**
   * Roving-tabindex slot (#6588): exactly one toolbar control is in the Tab
   * order at a time (WAI-APG toolbar pattern — ~29 tab stops collapse to
   * one). Arrow keys move focus and the slot together; focusing any
   * control directly (mouse, test, programmatic) adopts it as the slot.
   */
  const [rovingAction, setRovingAction] = useState<string>("undo");
  const linkEditorId = `tiptap-link-editor-${name}`;
  const linkHintId = `tiptap-link-hint-${name}`;
  const anchorEditorId = `tiptap-anchor-editor-${name}`;
  const anchorHintId = `tiptap-anchor-hint-${name}`;
  const captionEditorId = `tiptap-caption-editor-${name}`;
  const captionHintId = `tiptap-caption-hint-${name}`;
  const propsEditorId = `tiptap-table-props-editor-${name}`;
  const propsSummaryHintId = `tiptap-table-props-summary-hint-${name}`;
  const propsHeaderRowId = `tiptap-table-props-header-row-${name}`;
  const propsHeaderColId = `tiptap-table-props-header-col-${name}`;
  const propsSummaryId = `tiptap-table-props-summary-${name}`;

  // Opening the link editor moves focus into the address field (dialog
  // contract); the input mounts with the dialog so an effect covers it.
  // When editing an existing link the address is selected, so typing
  // replaces it instead of appending (#7047 focus polish).
  useEffect(() => {
    if (linkOpen) {
      const input = linkInputRef.current;
      input?.focus();
      if (input && input.value) {
        input.select();
      }
    }
  }, [linkOpen]);

  // Opening the bookmark editor moves focus into the name field (dialog
  // contract); an existing bookmark name is selected for replacement.
  useEffect(() => {
    if (anchorOpen) {
      const input = anchorInputRef.current;
      input?.focus();
      if (input && input.value) {
        input.select();
      }
    }
  }, [anchorOpen]);

  // Opening the caption editor moves focus into the caption field (dialog
  // contract); the input mounts with the dialog so an effect covers it.
  // When editing an existing caption the text is selected, so typing
  // replaces it instead of appending.
  useEffect(() => {
    if (captionOpen) {
      const input = captionInputRef.current;
      input?.focus();
      if (input && input.value) {
        input.select();
      }
    }
  }, [captionOpen]);

  // Opening the properties editor moves focus to the first control
  // (dialog contract): the header-row checkbox leads so keyboard authors
  // land on the toggles before the summary field.
  useEffect(() => {
    if (propsOpen) {
      document.getElementById(propsHeaderRowId)?.focus();
    }
  }, [propsOpen, propsHeaderRowId]);

  // Keep the opener-table pin on the opener while the properties dialog is
  // open (#7490): every dispatched transaction shifts document positions,
  // so the captured offset is mapped forward through each mapping —
  // including plugin-appended transactions (table-repair fixups) the root
  // mapping never sees. An attribute-only replacement of the opener (the
  // caption path) re-anchors through the first inner position; only a step
  // that deletes both anchors means the opener node is gone — then
  // invalidate instead of letting a neighboring table slide onto the old
  // offset. The ref mutates without re-rendering: dialog inputs are
  // separate state.
  useEffect(() => {
    if (!editor || !propsOpen) {
      return undefined;
    }
    const trackOpenerPin = ({
      transaction,
      appendedTransactions,
    }: {
      transaction: Transaction;
      appendedTransactions?: Transaction[];
    }): void => {
      const snapshot = propsSnapshot.current;
      if (snapshot === null || snapshot.openerDeleted) {
        return;
      }
      const pinned = snapshot.tablePos;
      if (pinned === null) {
        return;
      }
      // Map through the root transaction plus every plugin-appended one
      // in order: table-repair fixups (a ragged insert above the opener)
      // shift positions in mappings the root transaction never sees.
      let pin: number | null = pinned;
      const transactions = [
        transaction,
        ...(appendedTransactions ?? []),
      ];
      for (const applied of transactions) {
        if (pin === null) {
          break;
        }
        pin = mapPinnedTablePos(pin, applied.mapping);
      }
      if (pin === null) {
        snapshot.openerDeleted = true;
        snapshot.tablePos = null;
      } else {
        snapshot.tablePos = pin;
      }
    };
    editor.on("transaction", trackOpenerPin);
    return () => {
      editor.off("transaction", trackOpenerPin);
    };
  }, [editor, propsOpen]);

  const closeLinkEditorAndRefocus = (): void => {
    setLinkOpen(false);
    // Escape returns focus to the invoking Link button (dialog contract).
    linkButtonRef.current?.focus();
  };

  const closeAnchorEditorAndRefocus = (): void => {
    setAnchorOpen(false);
    // Escape returns focus to the invoking Bookmark button (dialog contract).
    anchorButtonRef.current?.focus();
  };

  const openAnchorEditor = (): void => {
    if (!editor) {
      return;
    }
    // Prefill with the bookmark under the caret (empty for a new one); the
    // dialog's empty-name removal hint only shows when editing existing.
    const attrs = editor.getAttributes("percAnchor") as {
      name?: string | null;
      id?: string | null;
    };
    setAnchorName(attrs.name ?? attrs.id ?? "");
    setAnchorError(false);
    setAnchorOpen(true);
  };

  const applyAnchor = (): void => {
    if (!editor) {
      return;
    }
    const rawName = anchorName.trim();
    if (!rawName) {
      // Empty name removes the bookmark under the caret, like the link
      // dialog's empty address; with no bookmark to remove it is an error.
      if (editor.isActive("percAnchor")) {
        const removed = editor.chain().focus().removePercAnchor().run();
        if (!removed) {
          setAnchorError(true);
          return;
        }
        collapseSelectionToCaret(editor);
        setAnchorOpen(false);
        return;
      }
      setAnchorError(true);
      return;
    }
    if (!sanitizeAnchorName(rawName)) {
      setAnchorError(true);
      return;
    }
    // Loud refusal: the schema can still reject the anchor (a caret
    // inside a link takes no nested <a>). Keep the dialog open on the
    // error instead of a silent no-op Apply, like applyLink.
    const applied = editor.chain().focus().insertPercAnchor(rawName).run();
    if (!applied) {
      setAnchorError(true);
      return;
    }
    collapseSelectionToCaret(editor);
    setAnchorOpen(false);
  };

  const openCaptionEditor = (): void => {
    if (!editor) {
      return;
    }
    // Prefill with the selected table's caption (empty when the table has
    // none); the button stays disabled outside tables so null never opens.
    const current = getTableCaptionText(editor);
    if (current === null) {
      return;
    }
    setCaptionText(current);
    setCaptionExisting(current.length > 0);
    setCaptionOpen(true);
  };

  const applyCaption = (): void => {
    if (!editor) {
      return;
    }
    editor.chain().focus().setTableCaption(captionText).run();
    collapseSelectionToCaret(editor);
    setCaptionOpen(false);
  };

  const closeCaptionEditorAndRefocus = (): void => {
    setCaptionOpen(false);
    // Escape returns focus to the invoking caption button (dialog contract).
    captionButtonRef.current?.focus();
  };

  const openPropsEditor = (): void => {
    if (!editor) {
      return;
    }
    // Prefill with the selected table's live properties (header toggles
    // plus summary); the button stays disabled outside tables so null
    // never opens.
    const current = getTablePropertiesState(editor);
    if (current === null) {
      return;
    }
    setPropsHeaderRow(current.headerRow);
    setPropsHeaderCol(current.headerColumn);
    setPropsSummary(current.summary);
    setPropsSummaryExisting(current.summary.length > 0);
    propsSnapshot.current = {
      headerRow: current.headerRow,
      headerColumn: current.headerColumn,
      // Pin the opener table: Apply resolves against this position, not
      // the live selection (#7479). Non-null here — the button only arms
      // inside a table — but read live so a stale dialog can never pin
      // a phantom position. The tracking effect maps the pin forward and
      // flips openerDeleted when the opener is deleted (#7490).
      tablePos: getTablePos(editor),
      openerDeleted: false,
    };
    setPropsOpen(true);
  };

  const applyProps = (): void => {
    if (!editor) {
      return;
    }
    const snapshot = propsSnapshot.current;
    if (snapshot?.openerDeleted === true) {
      // The opener table was deleted while the dialog was open: the pin
      // is invalid, so refuse without writing (#7490). Closing matches the
      // stale-pin refusal contract — no neighbor is touched.
      setPropsOpen(false);
      propsSnapshot.current = null;
      return;
    }
    editor
      .chain()
      .focus()
      .applyTableProperties({
        headerRow:
          snapshot !== null && propsHeaderRow !== snapshot.headerRow
            ? propsHeaderRow
            : null,
        headerColumn:
          snapshot !== null && propsHeaderCol !== snapshot.headerColumn
            ? propsHeaderCol
            : null,
        summary: propsSummary,
        // Opener-table pin (#7479): the dialog writes to the table it
        // opened on even when the selection has since moved; the pin is
        // mapped through mid-dialog edits and invalidated when the opener
        // is deleted (#7490), so a stale pin refuses instead of hitting
        // another table.
        tablePos: snapshot?.tablePos ?? null,
      })
      .run();
    collapseSelectionToCaret(editor);
    setPropsOpen(false);
    propsSnapshot.current = null;
  };

  const closePropsEditorAndRefocus = (): void => {
    setPropsOpen(false);
    // Drop the opener pin with the dialog: a reopened dialog snapshots
    // fresh, and no stale table position survives an Escape (#7479).
    propsSnapshot.current = null;
    // Escape returns focus to the invoking properties button (dialog contract).
    propsButtonRef.current?.focus();
  };

  const focusControl = (action: ControlAction): void => {
    const root = toolbarRef.current;
    if (!root) {
      return;
    }
    const el = root.querySelector<HTMLElement>(
      `[data-testid="tiptap-${action}-${CSS.escape(name)}"]`,
    );
    el?.focus();
  };

  /**
   * WAI-APG toolbar keys: Left/Right move across enabled controls (disabled
   * controls are skipped), Home/End jump to the first/last enabled control.
   * Up/Down are deliberately untouched so the style select keeps its native
   * option navigation. The roving slot follows focus so the next Tab lands
   * back on the last-used control.
   */
  const onToolbarKeyDown = (e: React.KeyboardEvent): void => {
    if (
      e.key !== "ArrowRight" &&
      e.key !== "ArrowLeft" &&
      e.key !== "Home" &&
      e.key !== "End"
    ) {
      return;
    }
    const root = toolbarRef.current;
    if (!root) {
      return;
    }
    // The link editor dialog lives inside the toolbar root: text caret keys
    // (Left/Right/Home/End in the address field) must keep their native
    // behavior and never move toolbar focus. Escape there is handled by the
    // dialog itself.
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[role="dialog"]') !== null) {
      return;
    }
    const enabled = CONTROL_ORDER.filter((action) => {
      const el = root.querySelector<
        HTMLButtonElement | HTMLSelectElement | HTMLInputElement
      >(`[data-testid="tiptap-${action}-${CSS.escape(name)}"]`);
      return el !== null && !el.disabled;
    });
    if (enabled.length === 0) {
      return;
    }
    const active = document.activeElement;
    let index = enabled.findIndex((action) => {
      const el = root.querySelector<HTMLElement>(
        `[data-testid="tiptap-${action}-${CSS.escape(name)}"]`,
      );
      return el === active;
    });
    if (e.key === "Home") {
      index = 0;
    } else if (e.key === "End") {
      index = enabled.length - 1;
    } else if (index === -1) {
      // Focus is outside the toolbar (e.g. the editor): arrows enter at
      // the nearer end instead of hijacking editor caret keys.
      index = e.key === "ArrowLeft" ? enabled.length - 1 : 0;
    } else {
      index =
        (index + (e.key === "ArrowRight" ? 1 : -1) + enabled.length) %
        enabled.length;
    }
    e.preventDefault();
    const next = enabled[index];
    setRovingAction(next);
    focusControl(next);
  };

  const openLinkEditor = (): void => {
    const current =
      (editor?.getAttributes("link").href as string | undefined) ?? "";
    setLinkUrl(current);
    setLinkError(false);
    setLinkOpen(true);
  };

  const applyLink = (): void => {
    if (!editor) {
      return;
    }
    const href = linkUrl.trim();
    if (!href) {
      // Empty address removes the link, like the TinyMCE link dialog.
      editor.chain().focus().unsetLink().run();
      collapseSelectionToCaret(editor);
      setLinkOpen(false);
      return;
    }
    if (!isPastedLinkHrefSafe(href)) {
      setLinkError(true);
      return;
    }
    // Loud refusal (#7681): the schema can still reject a mark the dialog
    // accepts (a code-block range takes no marks, for example). A falsy
    // run used to close the dialog with no change and no message — the
    // same silent drop the code exclusion caused before the stacked-marks
    // port. Keep the dialog open on the address error so the author sees
    // the refusal instead of a no-op Apply.
    const applied = editor.chain().focus().setLink({ href }).run();
    if (!applied) {
      setLinkError(true);
      return;
    }
    collapseSelectionToCaret(editor);
    setLinkOpen(false);
  };

  const applyStyle = (value: HeadingValue): void => {
    if (!editor || value === headingValue(editor)) {
      return;
    }
    if (value === "p") {
      editor.chain().focus().setParagraph().run();
      return;
    }
    editor
      .chain()
      .focus()
      .toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 })
      .run();
  };

  const applyAlign = (align: "left" | "center" | "right" | "justify"): void => {
    runCommand(editor, (c) => c.setTextAlign(align).run());
  };

  const insertParityTable = (): void => {
    runCommand(editor, (c) =>
      c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    );
  };

  const styleValue = headingValue(editor);
  const linkActive = editor?.isActive("link") ?? false;
  const anchorActive = editor?.isActive("percAnchor") ?? false;
  const textStyleActive = editor?.isActive("textStyle") ?? false;
  // Enablement fast path (#7480): the button only needs to know the
  // selection sits inside a table, so a shallow ancestor walk
  // (getTablePos) is enough. Do NOT read getTablePropertiesState here:
  // it collects every direct-child cell and runs TableMap.findCell per
  // cell (quadratic — ~100 ms on a 1000x20 table) on every render, even
  // with the dialog closed. The full read stays deferred until the
  // dialog opens (openPropsEditor).
  const propsArmed = editor !== null && getTablePos(editor) !== null;

  return (
    <RovingContext.Provider
      value={{ roving: rovingAction, adopt: setRovingAction }}
    >
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={message(EDITOR_MSG.TIPTAP_TOOLBAR)}
      data-testid={`editor-tiptap-toolbar-${name}`}
      className={styles.tiptapToolbar}
      onKeyDown={onToolbarKeyDown}
    >
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_HISTORY)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="undo"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_UNDO)}
          visible="↶"
          disabled={!canRun(editor, (c) => c.undo().run())}
          onPress={() => runCommand(editor, (c) => c.undo().run())}
        />
        <ToolButton
          action="redo"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_REDO)}
          visible="↷"
          disabled={!canRun(editor, (c) => c.redo().run())}
          onPress={() => runCommand(editor, (c) => c.redo().run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_FORMATTING)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="bold"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_BOLD)}
          visible={<strong>B</strong>}
          pressed={editor?.isActive("bold") ?? false}
          disabled={!canRun(editor, (c) => c.toggleBold().run())}
          onPress={() => runCommand(editor, (c) => c.toggleBold().run())}
        />
        <ToolButton
          action="italic"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_ITALIC)}
          visible={<em>I</em>}
          pressed={editor?.isActive("italic") ?? false}
          disabled={!canRun(editor, (c) => c.toggleItalic().run())}
          onPress={() => runCommand(editor, (c) => c.toggleItalic().run())}
        />
        <ToolButton
          action="underline"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_UNDERLINE)}
          visible={<u>U</u>}
          pressed={editor?.isActive("underline") ?? false}
          disabled={!canRun(editor, (c) => c.toggleUnderline().run())}
          onPress={() => runCommand(editor, (c) => c.toggleUnderline().run())}
        />
        <ToolButton
          action="strike"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_STRIKETHROUGH)}
          visible={<s>S</s>}
          pressed={editor?.isActive("strike") ?? false}
          disabled={!canRun(editor, (c) => c.toggleStrike().run())}
          onPress={() => runCommand(editor, (c) => c.toggleStrike().run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_COLOR)} className={styles.tiptapToolGroup}>
        <input
          type="color"
          data-testid={`tiptap-text-color-${name}`}
          aria-label={message(EDITOR_MSG.TIPTAP_TEXT_COLOR)}
          className={styles.tiptapColorInput}
          defaultValue="#ff0000"
          disabled={!canRun(editor, (c) => c.setTextColor("#ff0000").run())}
          tabIndex={rovingAction === "text-color" ? 0 : -1}
          onFocus={() => setRovingAction("text-color")}
          onChange={(e) =>
            runCommand(editor, (c) => c.setTextColor(e.target.value).run())
          }
        />
        <input
          type="color"
          data-testid={`tiptap-highlight-color-${name}`}
          aria-label={message(EDITOR_MSG.TIPTAP_HIGHLIGHT_COLOR)}
          className={styles.tiptapColorInput}
          defaultValue="#ffff00"
          disabled={!canRun(editor, (c) => c.setHighlightColor("#ffff00").run())}
          tabIndex={rovingAction === "highlight-color" ? 0 : -1}
          onFocus={() => setRovingAction("highlight-color")}
          onChange={(e) =>
            runCommand(editor, (c) => c.setHighlightColor(e.target.value).run())
          }
        />
        <ToolButton
          action="text-style-clear"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TEXT_STYLE_CLEAR)}
          visible="A✕"
          disabled={!textStyleActive}
          onPress={() => runCommand(editor, (c) => c.unsetTextStyle().run())}
        />
        <ToolButton
          action="bookmark"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_BOOKMARK)}
          visible="⚓"
          pressed={anchorActive}
          disabled={!editor}
          buttonRef={anchorButtonRef}
          ariaExpanded={anchorOpen}
          ariaControls={anchorEditorId}
          onPress={openAnchorEditor}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_STYLE)} className={styles.tiptapToolGroup}>
        <select
          data-testid={`tiptap-style-${name}`}
          aria-label={message(EDITOR_MSG.TIPTAP_STYLE)}
          className={styles.tiptapStyleSelect}
          value={styleValue}
          disabled={!editor}
          tabIndex={rovingAction === "style" ? 0 : -1}
          onMouseDown={(e) => e.preventDefault()}
          onFocus={() => setRovingAction("style")}
          onChange={(e) => applyStyle(e.target.value as HeadingValue)}
        >
          <option value="p">{message(EDITOR_MSG.TIPTAP_STYLE_PARAGRAPH)}</option>
          <option value="h1">H1</option>
          <option value="h2">H2</option>
          <option value="h3">H3</option>
          <option value="h4">H4</option>
          <option value="h5">H5</option>
          <option value="h6">H6</option>
        </select>
        <ToolButton
          action="quote"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_BLOCKQUOTE)}
          visible="❝"
          pressed={editor?.isActive("blockquote") ?? false}
          disabled={!canRun(editor, (c) => c.toggleBlockquote().run())}
          onPress={() => runCommand(editor, (c) => c.toggleBlockquote().run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_ALIGNMENT)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="align-left"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_ALIGN_LEFT)}
          visible="≡‹"
          pressed={editor?.isActive({ textAlign: "left" }) ?? false}
          disabled={!canRun(editor, (c) => c.setTextAlign("left").run())}
          onPress={() => applyAlign("left")}
        />
        <ToolButton
          action="align-center"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_ALIGN_CENTER)}
          visible="≡"
          pressed={editor?.isActive({ textAlign: "center" }) ?? false}
          disabled={!canRun(editor, (c) => c.setTextAlign("center").run())}
          onPress={() => applyAlign("center")}
        />
        <ToolButton
          action="align-right"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_ALIGN_RIGHT)}
          visible="≡›"
          pressed={editor?.isActive({ textAlign: "right" }) ?? false}
          disabled={!canRun(editor, (c) => c.setTextAlign("right").run())}
          onPress={() => applyAlign("right")}
        />
        <ToolButton
          action="align-justify"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_ALIGN_JUSTIFY)}
          visible="≣"
          pressed={editor?.isActive({ textAlign: "justify" }) ?? false}
          disabled={!canRun(editor, (c) => c.setTextAlign("justify").run())}
          onPress={() => applyAlign("justify")}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_LISTS)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="bullist"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_BULLET_LIST)}
          visible="•☰"
          pressed={editor?.isActive("bulletList") ?? false}
          disabled={!canRun(editor, (c) => c.toggleBulletList().run())}
          onPress={() => runCommand(editor, (c) => c.toggleBulletList().run())}
        />
        <ToolButton
          action="numlist"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_NUMBERED_LIST)}
          visible="1.☰"
          pressed={editor?.isActive("orderedList") ?? false}
          disabled={!canRun(editor, (c) => c.toggleOrderedList().run())}
          onPress={() => runCommand(editor, (c) => c.toggleOrderedList().run())}
        />
        <ToolButton
          action="outdent"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_OUTDENT)}
          visible="⇤"
          disabled={!canRun(editor, (c) => c.liftListItem("listItem").run())}
          onPress={() => runCommand(editor, (c) => c.liftListItem("listItem").run())}
        />
        <ToolButton
          action="indent"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_INDENT)}
          visible="⇥"
          disabled={!canRun(editor, (c) => c.sinkListItem("listItem").run())}
          onPress={() => runCommand(editor, (c) => c.sinkListItem("listItem").run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_LINKS)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="link"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_LINK)}
          visible="🔗"
          pressed={linkActive}
          disabled={!editor}
          buttonRef={linkButtonRef}
          ariaExpanded={linkOpen}
          ariaControls={linkEditorId}
          onPress={openLinkEditor}
        />
        <ToolButton
          action="unlink"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_UNLINK)}
          visible="⛓✕"
          disabled={!linkActive}
          onPress={() => runCommand(editor, (c) => c.unsetLink().run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_CODE)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="code-inline"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_CODE_INLINE)}
          visible="‹›"
          pressed={editor?.isActive("code") ?? false}
          disabled={!canRun(editor, (c) => c.toggleCode().run())}
          onPress={() => runCommand(editor, (c) => c.toggleCode().run())}
        />
        <ToolButton
          action="code-block"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_CODE_BLOCK)}
          visible="{;}"
          pressed={editor?.isActive("codeBlock") ?? false}
          disabled={!canRun(editor, (c) => c.toggleCodeBlock().run())}
          onPress={() => runCommand(editor, (c) => c.toggleCodeBlock().run())}
        />
      </span>
      <span role="group" aria-label={message(EDITOR_MSG.TIPTAP_GROUP_TABLES)} className={styles.tiptapToolGroup}>
        <ToolButton
          action="table-insert"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_INSERT)}
          visible="⊞"
          disabled={!canRun(editor, (c) =>
            c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          )}
          onPress={insertParityTable}
        />
        <ToolButton
          action="table-add-row"
          name={name}
          label={message(EDITOR_MSG.TABLE_ADD_ROW)}
          visible="⊞+R"
          disabled={!canRun(editor, (c) => c.addRowAfter().run())}
          onPress={() => runCommand(editor, (c) => c.addRowAfter().run())}
        />
        <ToolButton
          action="table-remove-row"
          name={name}
          label={message(EDITOR_MSG.TABLE_REMOVE_ROW)}
          visible="⊞−R"
          disabled={!canRun(editor, (c) => c.deleteRow().run())}
          onPress={() => runCommand(editor, (c) => c.deleteRow().run())}
        />
        <ToolButton
          action="table-add-col"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_ADD_COLUMN)}
          visible="⊞+C"
          disabled={!canRun(editor, (c) => c.addColumnAfter().run())}
          onPress={() => runCommand(editor, (c) => c.addColumnAfter().run())}
        />
        <ToolButton
          action="table-remove-col"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_REMOVE_COLUMN)}
          visible="⊞−C"
          disabled={!canRun(editor, (c) => c.deleteColumn().run())}
          onPress={() => runCommand(editor, (c) => c.deleteColumn().run())}
        />
        <ToolButton
          action="table-merge-cells"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_MERGE_CELLS)}
          visible="⊞⫼"
          disabled={!canRun(editor, (c) => c.mergeCells().run())}
          onPress={() => runCommand(editor, (c) => c.mergeCells().run())}
        />
        <ToolButton
          action="table-split-cell"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_SPLIT_CELL)}
          visible="⊞⫽"
          disabled={!canRun(editor, (c) => c.splitCell().run())}
          onPress={() => runCommand(editor, (c) => c.splitCell().run())}
        />
        <ToolButton
          action="table-delete"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_DELETE)}
          visible="⊞✕"
          disabled={!canRun(editor, (c) => c.deleteTable().run())}
          onPress={() => runCommand(editor, (c) => c.deleteTable().run())}
        />
        <ToolButton
          action="table-caption"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_CAPTION)}
          visible="⊟☰"
          disabled={
            !canRun(editor, (c) => c.setTableCaption("caption").run())
          }
          buttonRef={captionButtonRef}
          ariaExpanded={captionOpen}
          ariaControls={captionEditorId}
          onPress={openCaptionEditor}
        />
        <ToolButton
          action="table-properties"
          name={name}
          label={message(EDITOR_MSG.TIPTAP_TABLE_PROPERTIES)}
          visible="⊞⚙"
          disabled={!propsArmed}
          buttonRef={propsButtonRef}
          ariaExpanded={propsOpen}
          ariaControls={propsEditorId}
          onPress={openPropsEditor}
        />
      </span>
      {linkOpen ? (
        <span
          role="dialog"
          aria-label={message(EDITOR_MSG.TIPTAP_LINK)}
          id={linkEditorId}
          className={styles.tiptapLinkEditor}
          // Escape anywhere in the dialog closes it and returns focus to
          // the invoking Link button (#6588 dialog contract).
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closeLinkEditorAndRefocus();
            }
          }}
        >
          <input
            ref={linkInputRef}
            data-testid={`tiptap-link-url-${name}`}
            aria-label={message(EDITOR_MSG.TIPTAP_LINK_URL)}
            aria-describedby={linkActive ? linkHintId : undefined}
            className={styles.tiptapLinkInput}
            value={linkUrl}
            placeholder={message(EDITOR_MSG.TIPTAP_LINK_URL_PLACEHOLDER)}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              setLinkError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              }
            }}
          />
          {linkActive ? (
            <span id={linkHintId} className={styles.tiptapLinkHint}>
              {message(EDITOR_MSG.TIPTAP_LINK_EMPTY_HINT)}
            </span>
          ) : null}
          <button
            type="button"
            data-testid={`tiptap-link-apply-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={applyLink}
          >
            {message(EDITOR_MSG.TIPTAP_LINK_APPLY)}
          </button>
          <button
            type="button"
            data-testid={`tiptap-link-close-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={closeLinkEditorAndRefocus}
          >
            <span aria-hidden="true">✕</span>
            <span className={styles.tiptapSrOnly}>
              {message(EDITOR_MSG.TIPTAP_LINK_CLOSE)}
            </span>
          </button>
          {linkError ? (
            <span role="alert" className={styles.tiptapLinkError}>
              {message(EDITOR_MSG.TIPTAP_LINK_UNSAFE)}
            </span>
          ) : null}
        </span>
      ) : null}
      {anchorOpen ? (
        <span
          role="dialog"
          aria-label={message(EDITOR_MSG.TIPTAP_BOOKMARK)}
          id={anchorEditorId}
          className={styles.tiptapLinkEditor}
          // Escape anywhere in the dialog closes it and returns focus to
          // the invoking Bookmark button (dialog contract).
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closeAnchorEditorAndRefocus();
            }
          }}
        >
          <input
            ref={anchorInputRef}
            data-testid={`tiptap-anchor-name-${name}`}
            aria-label={message(EDITOR_MSG.TIPTAP_BOOKMARK_NAME)}
            aria-describedby={anchorActive ? anchorHintId : undefined}
            className={styles.tiptapLinkInput}
            value={anchorName}
            placeholder={message(EDITOR_MSG.TIPTAP_BOOKMARK_NAME_PLACEHOLDER)}
            onChange={(e) => {
              setAnchorName(e.target.value);
              setAnchorError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyAnchor();
              }
            }}
          />
          {anchorActive ? (
            <span id={anchorHintId} className={styles.tiptapLinkHint}>
              {message(EDITOR_MSG.TIPTAP_BOOKMARK_EMPTY_HINT)}
            </span>
          ) : null}
          <button
            type="button"
            data-testid={`tiptap-anchor-apply-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={applyAnchor}
          >
            {message(EDITOR_MSG.TIPTAP_BOOKMARK_APPLY)}
          </button>
          <button
            type="button"
            data-testid={`tiptap-anchor-close-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={closeAnchorEditorAndRefocus}
          >
            <span aria-hidden="true">✕</span>
            <span className={styles.tiptapSrOnly}>
              {message(EDITOR_MSG.TIPTAP_BOOKMARK_CLOSE)}
            </span>
          </button>
          {anchorError ? (
            <span role="alert" className={styles.tiptapLinkError}>
              {message(EDITOR_MSG.TIPTAP_BOOKMARK_UNSAFE)}
            </span>
          ) : null}
        </span>
      ) : null}
      {captionOpen ? (
        <span
          role="dialog"
          aria-label={message(EDITOR_MSG.TIPTAP_TABLE_CAPTION)}
          id={captionEditorId}
          className={styles.tiptapLinkEditor}
          // Escape anywhere in the dialog closes it and returns focus to
          // the invoking caption button (dialog contract).
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closeCaptionEditorAndRefocus();
            }
          }}
        >
          <input
            ref={captionInputRef}
            data-testid={`tiptap-caption-input-${name}`}
            aria-label={message(EDITOR_MSG.TIPTAP_TABLE_CAPTION_TEXT)}
            aria-describedby={captionExisting ? captionHintId : undefined}
            className={styles.tiptapLinkInput}
            value={captionText}
            onChange={(e) => {
              setCaptionText(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCaption();
              }
            }}
          />
          {captionExisting ? (
            <span id={captionHintId} className={styles.tiptapLinkHint}>
              {message(EDITOR_MSG.TIPTAP_TABLE_CAPTION_EMPTY_HINT)}
            </span>
          ) : null}
          <button
            type="button"
            data-testid={`tiptap-caption-apply-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={applyCaption}
          >
            {message(EDITOR_MSG.TIPTAP_TABLE_CAPTION_APPLY)}
          </button>
          <button
            type="button"
            data-testid={`tiptap-caption-close-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={closeCaptionEditorAndRefocus}
          >
            <span aria-hidden="true">✕</span>
            <span className={styles.tiptapSrOnly}>
              {message(EDITOR_MSG.TIPTAP_TABLE_CAPTION_CLOSE)}
            </span>
          </button>
        </span>
      ) : null}
      {propsOpen ? (
        <span
          role="dialog"
          aria-label={message(EDITOR_MSG.TIPTAP_TABLE_PROPERTIES)}
          id={propsEditorId}
          className={styles.tiptapLinkEditor}
          // Escape anywhere in the dialog closes it and returns focus to
          // the invoking properties button (dialog contract).
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              closePropsEditorAndRefocus();
            }
          }}
        >
          {/*
            * Label-forwarding guard (#5650): the editable host cancels click
            * defaults so row clicks never forward to the Clear button.
            * Checkboxes toggle on the click default, so the row stops
            * propagation here — the forwarding the guard blocks is
            * meaningless inside the dialog.
            */}
          <span
            className={styles.tiptapLinkHint}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              id={propsHeaderRowId}
              data-testid={`tiptap-table-props-header-row-${name}`}
              type="checkbox"
              checked={propsHeaderRow}
              onChange={(e) => {
                setPropsHeaderRow(e.target.checked);
              }}
            />{" "}
            <label htmlFor={propsHeaderRowId}>
              {message(EDITOR_MSG.TIPTAP_TABLE_HEADER_ROW)}
            </label>
          </span>
          <span
            className={styles.tiptapLinkHint}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              id={propsHeaderColId}
              data-testid={`tiptap-table-props-header-col-${name}`}
              type="checkbox"
              checked={propsHeaderCol}
              onChange={(e) => {
                setPropsHeaderCol(e.target.checked);
              }}
            />{" "}
            <label htmlFor={propsHeaderColId}>
              {message(EDITOR_MSG.TIPTAP_TABLE_HEADER_COL)}
            </label>
          </span>
          <input
            id={propsSummaryId}
            data-testid={`tiptap-table-props-summary-${name}`}
            aria-label={message(EDITOR_MSG.TIPTAP_TABLE_SUMMARY)}
            aria-describedby={
              propsSummaryExisting ? propsSummaryHintId : undefined
            }
            className={styles.tiptapLinkInput}
            value={propsSummary}
            placeholder={message(EDITOR_MSG.TIPTAP_TABLE_SUMMARY)}
            onChange={(e) => {
              setPropsSummary(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyProps();
              }
            }}
          />
          {propsSummaryExisting ? (
            <span id={propsSummaryHintId} className={styles.tiptapLinkHint}>
              {message(EDITOR_MSG.TIPTAP_TABLE_SUMMARY_EMPTY_HINT)}
            </span>
          ) : null}
          <button
            type="button"
            data-testid={`tiptap-table-props-apply-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={applyProps}
          >
            {message(EDITOR_MSG.TIPTAP_TABLE_PROPERTIES_APPLY)}
          </button>
          <button
            type="button"
            data-testid={`tiptap-table-props-close-${name}`}
            className={styles.tiptapLinkApply}
            onMouseDown={(e) => e.preventDefault()}
            onClick={closePropsEditorAndRefocus}
          >
            <span aria-hidden="true">✕</span>
            <span className={styles.tiptapSrOnly}>
              {message(EDITOR_MSG.TIPTAP_TABLE_PROPERTIES_CLOSE)}
            </span>
          </button>
        </span>
      ) : null}
    </div>
    </RovingContext.Provider>
  );
}

/**
 * Shared toolbar button for the Percussion plugin bar (#5652): the same
 * mousedown selection guard, test-id shape, and screen-reader naming as the
 * parity toolbar.
 */
export { ToolButton as TipTapToolButton };
export type { ToolButtonProps as TipTapToolButtonProps };
