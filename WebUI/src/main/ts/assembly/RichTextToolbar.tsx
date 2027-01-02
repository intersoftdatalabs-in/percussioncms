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
 * Floating rich-text toolbar for the Active Assembly inline HTML overlay
 * (spec 996, R15 / #8118). Rendered in the host chrome when an inline
 * rich-text region has focus; commands mutate that region in place so the
 * existing item-field save persists the formatted HTML across reload. One Tab
 * stop with arrow-key travel (matching the Content Editor TipTap toolbar):
 * the Tab stop roves with focus, and activating Apply link with an empty
 * address focuses the (off-Tab-order) address field instead. Pressed states
 * on toggle buttons; Escape returns focus to the region. Mount with
 * {@code key={fieldName}} so switching fields resets the typed address.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { message } from "../i18n/message";
import { EDITOR_MSG } from "../editor/messages";
import { ASSEMBLY_MSG } from "./messages";
import {
  RichHtmlInsertPanel,
  RichTemplateInsertPanel,
  RichVariableInsertPanel,
} from "./RichTextPercussionPanels";
import {
  canRedoRichTextHistory,
  canUndoRichTextHistory,
  captureRichTextOffset,
  createRichTextHistory,
  pushRichTextCommandHistory,
  pushRichTextTypingHistory,
  redoRichTextHistory,
  richTextHistoryShortcutAction,
  restoreRichHtmlSnapshot,
  undoRichTextHistory,
  type RichTextHistory,
} from "./richTextHistory";
import {
  addRichTableColumn,
  addRichTableRow,
  applyRichLink,
  captureRichSelection,
  clearRichFormatting,
  deleteRichTable,
  deleteRichTableColumn,
  deleteRichTableRow,
  insertRichGlobalVariable,
  insertRichHorizontalRule,
  insertRichHtmlFragment,
  insertRichInlineTemplate,
  indentRichBlock,
  insertRichTable,
  isSafeRichUrl,
  outdentRichBlock,
  removeRichLink,
  restoreRichSelection,
  isValidRichImageDimension,
  RICH_LINK_TARGETS,
  richAttributeState,
  richInlineState,
  type RichBlockTag,
  type RichInlineState,
  type RichTextAlign,
  selectLoneRichAttributeElement,
  setRichBlockFormat,
  setRichTextAlign,
  setRichImageAlt,
  setRichImageDimension,
  setRichImageTitle,
  setRichLinkTarget,
  setRichLinkTitle,
  toggleRichBlockquote,
  toggleRichCodeBlock,
  toggleRichInline,
  toggleRichInlineCode,
  toggleRichList,
  type RichAttributeState,
} from "./richTextCommands";
import styles from "./AssemblyHost.module.css";

export interface RichTextToolbarProps {
  /** Inline HTML region the toolbar edits. Null hides the toolbar. */
  target: HTMLElement | null;
  fieldName: string;
  fieldLabel: string;
  /** Focus leaves the toolbar (Escape closes back to the region). */
  onClose?: () => void;
  /** Fired after a command rewrites the region markup. */
  onApplied?: (html: string) => void;
  /**
   * Managed-link browse trigger (#9571): invoked with a snapshot of the
   * editor selection so the host picker can restore it on confirm/cancel.
   * The button renders only when this callback is supplied.
   */
  onBrowseManagedLink?: (selection: Range | null) => void;
  /** Managed-image browse trigger; see {@link onBrowseManagedLink}. */
  onBrowseManagedImage?: (selection: Range | null) => void;
}

/** Percussion insertion panels hosted by the toolbar (#9846). */
type PanelKind = "html" | "variable" | "template";

export type ToolbarButtonId =
  | "undo"
  | "redo"
  | "blockFormat"
  | "blockquote"
  | "bold"
  | "italic"
  | "underline"
  | "strikethrough"
  | "subscript"
  | "superscript"
  | "alignLeft"
  | "alignCenter"
  | "alignRight"
  | "alignJustify"
  | "codeInline"
  | "codeBlock"
  | "bullet"
  | "numbered"
  | "indent"
  | "outdent"
  | "hrule"
  | "tableInsert"
  | "tableAddRow"
  | "tableDeleteRow"
  | "tableAddCol"
  | "tableDeleteCol"
  | "tableDelete"
  | "insertHtml"
  | "variable"
  | "inlineTemplate"
  | "link"
  | "linkBrowse"
  | "imageBrowse"
  | "attributes"
  | "unlink"
  | "clear";

/**
 * Base order: the history group leads (mirroring the Content Editor
 * TipTap toolbar's undo/redo group, #9915), then the block-format group
 * (mirroring the TipTap style selector), the extended inline toggles
 * (strikethrough, subscript, superscript) follow Underline, the
 * horizontal rule and the table group follow the lists, browse triggers
 * slot in after the link group when present, and Unlink sits before
 * Clear (#9665, #9845). The alignment group, inline/block code toggles,
 * and indent/outdent actions follow Superscript / the lists respectively
 * (#9914, mirroring the TipTap toolbar grouping); align and code reuse
 * the cataloged editor labels.
 */
const BASE_BUTTON_ORDER: ToolbarButtonId[] = [
  "undo",
  "redo",
  "blockFormat",
  "blockquote",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "subscript",
  "superscript",
  "alignLeft",
  "alignCenter",
  "alignRight",
  "alignJustify",
  "codeInline",
  "codeBlock",
  "bullet",
  "numbered",
  "indent",
  "outdent",
  "hrule",
  "tableInsert",
  "tableAddRow",
  "tableDeleteRow",
  "tableAddCol",
  "tableDeleteCol",
  "tableDelete",
  "insertHtml",
  "variable",
  "inlineTemplate",
  "link",
  "attributes",
];

/**
 * Roving index of the Attributes button (#9823). It lives in the fixed base
 * order (browse triggers and Unlink slot after it), so dialog close can
 * return focus to it without re-deriving the rendered order.
 */
const ATTRIBUTES_BUTTON_INDEX = BASE_BUTTON_ORDER.indexOf("attributes");

/** Dialog id of the attribute inspector panel (#9823). */
const ATTRIBUTE_INSPECTOR_ID = "assembly-rich-attr-inspector-panel";

/** Select value for a stored link target (#9823): _self means same window. */
function targetSelectValue(stored: string): string {
  const value = (stored ?? "").trim();
  return value === "_self" ? "" : value;
}

/** True when a stored link target is outside the offered select options. */
function isCustomLinkTarget(stored: string): boolean {
  const value = (stored ?? "").trim();
  return (
    value !== "_self" &&
    !RICH_LINK_TARGETS.includes(value as (typeof RICH_LINK_TARGETS)[number])
  );
}

interface FormatDescriptor {
  label: string;
  testId: string;
  /** Toggle buttons announce state; action buttons omit the prop. */
  pressed?: boolean;
  /** Disabled controls leave the roving travel order (Unlink #9665, table edits #9845). */
  disabled?: boolean;
}

/** Labels, test ids, and pressed states for the toggle buttons. */
function describeFormatButton(
  id: Exclude<ToolbarButtonId, "link" | "blockFormat">,
  state: RichInlineState,
  history: { canUndo: boolean; canRedo: boolean },
): FormatDescriptor {
  if (id === "undo") {
    // Labels reuse the Content Editor TipTap undo/redo keys (#9915): the
    // visible text is the accessible name (WCAG 2.5.3 label-in-name) and
    // the perc.ui.editor segment already ships every locale.
    return {
      label: message(EDITOR_MSG.TIPTAP_UNDO),
      testId: "assembly-rich-undo",
      disabled: !history.canUndo,
    };
  }
  if (id === "redo") {
    return {
      label: message(EDITOR_MSG.TIPTAP_REDO),
      testId: "assembly-rich-redo",
      disabled: !history.canRedo,
    };
  }
  if (id === "linkBrowse") {
    return {
      label: message(ASSEMBLY_MSG.RICH_LINK_BROWSE),
      testId: "assembly-rich-link-browse",
    };
  }
  if (id === "imageBrowse") {
    return {
      label: message(ASSEMBLY_MSG.RICH_IMAGE_BROWSE),
      testId: "assembly-rich-image-browse",
    };
  }
  switch (id) {
    case "blockquote":
      return {
        label: message(ASSEMBLY_MSG.RICH_BLOCKQUOTE),
        testId: "assembly-rich-blockquote",
        pressed: state.blockquote,
      };
    case "bold":
      return {
        label: message(ASSEMBLY_MSG.RICH_BOLD),
        testId: "assembly-rich-bold",
        pressed: state.bold,
      };
    case "italic":
      return {
        label: message(ASSEMBLY_MSG.RICH_ITALIC),
        testId: "assembly-rich-italic",
        pressed: state.italic,
      };
    case "underline":
      return {
        label: message(ASSEMBLY_MSG.RICH_UNDERLINE),
        testId: "assembly-rich-underline",
        pressed: state.underline,
      };
    case "strikethrough":
      return {
        label: message(ASSEMBLY_MSG.RICH_STRIKETHROUGH),
        testId: "assembly-rich-strikethrough",
        pressed: state.strikethrough,
      };
    case "subscript":
      return {
        label: message(ASSEMBLY_MSG.RICH_SUBSCRIPT),
        testId: "assembly-rich-subscript",
        pressed: state.subscript,
      };
    case "superscript":
      return {
        label: message(ASSEMBLY_MSG.RICH_SUPERSCRIPT),
        testId: "assembly-rich-superscript",
        pressed: state.superscript,
      };
    case "alignLeft":
      return {
        label: message(EDITOR_MSG.TIPTAP_ALIGN_LEFT),
        testId: "assembly-rich-align-left",
        pressed: state.align === "left",
      };
    case "alignCenter":
      return {
        label: message(EDITOR_MSG.TIPTAP_ALIGN_CENTER),
        testId: "assembly-rich-align-center",
        pressed: state.align === "center",
      };
    case "alignRight":
      return {
        label: message(EDITOR_MSG.TIPTAP_ALIGN_RIGHT),
        testId: "assembly-rich-align-right",
        pressed: state.align === "right",
      };
    case "alignJustify":
      return {
        label: message(EDITOR_MSG.TIPTAP_ALIGN_JUSTIFY),
        testId: "assembly-rich-align-justify",
        pressed: state.align === "justify",
      };
    case "codeInline":
      return {
        label: message(EDITOR_MSG.TIPTAP_CODE_INLINE),
        testId: "assembly-rich-code-inline",
        pressed: state.inlineCode,
      };
    case "codeBlock":
      return {
        label: message(EDITOR_MSG.TIPTAP_CODE_BLOCK),
        testId: "assembly-rich-code-block",
        pressed: state.codeBlock,
      };
    case "indent":
      return {
        label: message(ASSEMBLY_MSG.RICH_INDENT),
        testId: "assembly-rich-indent",
      };
    case "outdent":
      return {
        label: message(ASSEMBLY_MSG.RICH_OUTDENT),
        testId: "assembly-rich-outdent",
      };
    case "hrule":
      return {
        label: message(ASSEMBLY_MSG.RICH_HRULE),
        testId: "assembly-rich-hrule",
      };
    case "tableInsert":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_INSERT),
        testId: "assembly-rich-table-insert",
      };
    case "tableAddRow":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_ADD_ROW),
        testId: "assembly-rich-table-add-row",
        disabled: !state.inTable,
      };
    case "tableDeleteRow":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_DELETE_ROW),
        testId: "assembly-rich-table-delete-row",
        disabled: !state.inTable,
      };
    case "tableAddCol":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_ADD_COL),
        testId: "assembly-rich-table-add-col",
        disabled: !state.inTable,
      };
    case "tableDeleteCol":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_DELETE_COL),
        testId: "assembly-rich-table-delete-col",
        disabled: !state.inTable,
      };
    case "tableDelete":
      return {
        label: message(ASSEMBLY_MSG.RICH_TABLE_DELETE),
        testId: "assembly-rich-table-delete",
        disabled: !state.inTable,
      };
    case "bullet":
      return {
        label: message(ASSEMBLY_MSG.RICH_BULLET),
        testId: "assembly-rich-bullet",
        pressed: state.bullet,
      };
    case "numbered":
      return {
        label: message(ASSEMBLY_MSG.RICH_NUMBERED),
        testId: "assembly-rich-numbered",
        pressed: state.numbered,
      };
    case "insertHtml":
      return {
        label: message(EDITOR_MSG.TIPTAP_PERC_INSERT_HTML),
        testId: "assembly-rich-insert-html",
      };
    case "variable":
      return {
        label: message(EDITOR_MSG.TIPTAP_PERC_GLOBAL_VARIABLE),
        testId: "assembly-rich-variable",
      };
    case "inlineTemplate":
      return {
        label: message(EDITOR_MSG.TIPTAP_PERC_INLINE_TEMPLATE),
        testId: "assembly-rich-inline-template",
      };
    case "unlink":
      // Enabled only when the selection/caret is inside a link (#9665);
      // disabled controls drop out of the roving travel order.
      return {
        label: message(ASSEMBLY_MSG.RICH_UNLINK),
        testId: "assembly-rich-unlink",
        disabled: !state.linked,
      };
    case "attributes":
      // Enabled only when the selection/caret addresses a link or an image
      // (#9823); disabled controls drop out of the roving travel order.
      return {
        label: message(ASSEMBLY_MSG.RICH_ATTR_INSPECTOR),
        testId: "assembly-rich-attr-inspector",
        disabled: state.attributes === "none",
      };
    case "clear":
      return {
        label: message(ASSEMBLY_MSG.RICH_CLEAR),
        testId: "assembly-rich-clear",
      };
  }
}

interface ToolbarButtonProps {
  id: ToolbarButtonId;
  index: number;
  tabStop: boolean;
  registerRef: (index: number, el: HTMLElement | null) => void;
  onRun: (id: ToolbarButtonId, trigger: HTMLElement | null) => void;
  onNavigate: (event: React.KeyboardEvent, index: number) => void;
  onFocusButton: (index: number) => void;
  state: RichInlineState;
  linkUrl: string;
  linkInputRef: React.RefObject<HTMLInputElement | null>;
  onLinkUrlChange: (value: string) => void;
  onApplyLink: () => void;
  onBlockFormat: (tag: RichBlockTag) => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Attributes button popup state (#9823). */
  inspectorOpen: boolean;
}

/** One toolbar control: a toggle button, or the inline link field + apply. */
function ToolbarButton(props: ToolbarButtonProps): React.ReactElement {
  const {
    id,
    index,
    tabStop,
    registerRef,
    onRun,
    onNavigate,
    onFocusButton,
    state,
    linkUrl,
    linkInputRef,
    onLinkUrlChange,
    onApplyLink,
    onBlockFormat,
    canUndo,
    canRedo,
    inspectorOpen,
  } = props;
  const shared = {
    ref: (el: HTMLElement | null) => registerRef(index, el),
    tabIndex: tabStop ? 0 : -1,
    onKeyDown: (event: React.KeyboardEvent) => onNavigate(event, index),
    onFocus: () => onFocusButton(index),
  };
  if (id === "blockFormat") {
    // Semantic block-format selector (#9665), mirroring the TipTap style
    // select: a native select in the roving order. Arrow keys travel
    // between controls (native select arrows yield); the dropdown opens
    // with the keyboard (Alt+Down/Enter) or the mouse.
    return (
      <select
        className={styles.richBlockSelect}
        data-testid="assembly-rich-block-format"
        aria-label={message(ASSEMBLY_MSG.RICH_BLOCK_FORMAT)}
        value={state.blockFormat}
        {...shared}
        onChange={(event) => onBlockFormat(event.target.value as RichBlockTag)}
      >
        <option value="P">{message(ASSEMBLY_MSG.RICH_BLOCK_PARAGRAPH)}</option>
        <option value="H2">H2</option>
        <option value="H3">H3</option>
        <option value="H4">H4</option>
      </select>
    );
  }
  if (id === "link") {
    return (
      <span className={styles.richLinkGroup}>
        <input
          ref={linkInputRef}
          className={styles.richLinkInput}
          type="url"
          value={linkUrl}
          placeholder={message(ASSEMBLY_MSG.RICH_LINK_PLACEHOLDER)}
          aria-label={message(ASSEMBLY_MSG.RICH_LINK_URL)}
          data-testid="assembly-rich-link-url"
          // The address field stays off the Tab order so the toolbar keeps
          // one Tab stop; activating Apply link focuses it when empty.
          tabIndex={-1}
          onChange={(event) => onLinkUrlChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onApplyLink();
            } else if (event.key === "Escape") {
              // Arrows/Home/End stay caret movement inside the address field.
              onNavigate(event, index);
            }
          }}
        />
        <button
          type="button"
          className={styles.richButton}
          data-testid="assembly-rich-link"
          aria-label={message(ASSEMBLY_MSG.RICH_LINK)}
          {...shared}
          onClick={(event) => onRun(id, event.currentTarget)}
        >
          {message(ASSEMBLY_MSG.RICH_LINK)}
        </button>
      </span>
    );
  }
  const descriptor = describeFormatButton(id, state, { canUndo, canRedo });
  const pressedProps =
    descriptor.pressed === undefined ? {} : { "aria-pressed": descriptor.pressed };
  const disabledProps =
    descriptor.disabled === undefined ? {} : { disabled: descriptor.disabled };
  // The Attributes button opens the inspector dialog (#9823); announce its
  // popup state on top of the shared button props.
  const inspectorProps =
    id === "attributes"
      ? {
          "aria-expanded": inspectorOpen,
          "aria-controls": ATTRIBUTE_INSPECTOR_ID,
        }
      : {};
  return (
    <button
      type="button"
      className={styles.richButton}
      data-testid={descriptor.testId}
      aria-label={descriptor.label}
      {...pressedProps}
      {...disabledProps}
      {...inspectorProps}
      {...shared}
      onClick={(event) => onRun(id, event.currentTarget)}
    >
      {descriptor.label}
    </button>
  );
}

/** Return focus to the preview region; the node may be gone after a repaint. */
function refocusTarget(target: HTMLElement): void {
  try {
    target.focus();
  } catch {
    // Closing the toolbar is enough when the node is gone.
  }
}

export function RichTextToolbar({
  target,
  fieldName,
  fieldLabel,
  onClose,
  onApplied,
  onBrowseManagedLink,
  onBrowseManagedImage,
}: RichTextToolbarProps): React.ReactElement | null {
  const buttonOrder: ToolbarButtonId[] = [
    ...BASE_BUTTON_ORDER,
    ...(onBrowseManagedLink ? (["linkBrowse"] as const) : []),
    ...(onBrowseManagedImage ? (["imageBrowse"] as const) : []),
    "unlink",
    "clear",
  ];
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  /** Re-render pressed states after each command. */
  const [appliedCount, setAppliedCount] = useState(0);
  /** Roving Tab stop: arrows move focus and the Tab stop together. */
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonRefs = useRef<Array<HTMLElement | null>>([]);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  /**
   * Open Percussion insertion panel (#9846) and the selection snapshot taken
   * when it opened, so the insert lands at the author's original caret.
   */
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const panelSnapshotRef = useRef<Range | null>(null);
  const panelTriggerRef = useRef<HTMLElement | null>(null);
  /**
   * Bounded per-field HTML snapshot history (#9915). The host mounts this
   * toolbar keyed by field name, and the stack also resets when the
   * target element is replaced (save/reload repaint), so snapshots never
   * leak across fields. The ref mirror lets region listeners and
   * keyboard handlers read the latest stack without re-binding.
   */
  const [history, setHistory] = useState<RichTextHistory>(() =>
    createRichTextHistory(target?.innerHTML ?? ""),
  );
  const historyRef = useRef(history);
  historyRef.current = history;
  const targetRef = useRef(target);
  targetRef.current = target;
  const onAppliedRef = useRef(onApplied);
  onAppliedRef.current = onApplied;
  const lastTargetRef = useRef<HTMLElement | null>(target);
  /**
   * Set when a managed-link/image browse opens: the host applies the
   * pick to the region outside this toolbar, so the next selection
   * change syncs that external edit as one discrete history step.
   * Cleared on consumption and on every recorded command.
   */
  const expectExternalEditRef = useRef(false);

  const recordHistory = useCallback(
    (next: RichTextHistory): void => {
      if (next === historyRef.current) {
        return;
      }
      historyRef.current = next;
      setHistory(next);
    },
    [],
  );

  /** Record the region's current markup as one discrete command step. */
  const recordCommandSnapshot = useCallback(
    (region: HTMLElement): void => {
      expectExternalEditRef.current = false;
      recordHistory(pushRichTextCommandHistory(historyRef.current, region.innerHTML));
    },
    [recordHistory],
  );

  /**
   * Walk the history stack one step and restore the snapshot into the
   * live region (sanitized, caret offset preserved), then report the
   * restored markup like a command so the host draft stays in sync and
   * an undo-then-Save round-trips. Returns false when no step exists.
   */
  const applyHistoryStep = useCallback(
    (direction: "undo" | "redo"): boolean => {
      const region = targetRef.current;
      if (region == null) {
        return false;
      }
      const current = historyRef.current;
      const next =
        direction === "undo"
          ? undoRichTextHistory(current)
          : redoRichTextHistory(current);
      if (next === current) {
        return false;
      }
      const offset = captureRichTextOffset(region);
      recordHistory(next);
      restoreRichHtmlSnapshot(region, next.present, offset);
      setAppliedCount((count) => count + 1);
      onAppliedRef.current?.(region.innerHTML);
      return true;
    },
    [recordHistory],
  );
  const applyHistoryStepRef = useRef(applyHistoryStep);
  applyHistoryStepRef.current = applyHistoryStep;
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [attrTarget, setAttrTarget] = useState("");
  const [attrTitle, setAttrTitle] = useState("");
  const [attrAlt, setAttrAlt] = useState("");
  const [attrWidth, setAttrWidth] = useState("");
  const [attrHeight, setAttrHeight] = useState("");
  const [attrError, setAttrError] = useState<string | null>(null);
  /**
   * Region selection captured when the inspector opens (#9823): typing in
   * the dialog fields steals the document selection, so Apply replays the
   * snapshot before resolving the link/image element.
   */
  const attrSelectionRef = useRef<Range | null>(null);
  const inspectorRef = useRef<HTMLSpanElement | null>(null);
  // Inspector snapshot for this render (needed by the dialog fields and by
  // the validation path of Apply before the region selection is replayed).
  const attributeState: RichAttributeState =
    target == null ? { kind: "none" } : richAttributeState(target);

  // Direct typing in the contenteditable region does not re-render React, so
  // pressed states would stay stale until the next toolbar interaction.
  // Refresh them on every input event from the region (#8218) and on
  // selection changes in the preview document, so the block-format value,
  // blockquote pressed state, and Unlink enablement follow the caret (#9665).
  useEffect(() => {
    if (target == null) {
      return undefined;
    }
    const refresh = (): void => setAppliedCount((count) => count + 1);
    // Direct typing/caret edits and pastes surface as input events:
    // record them as coalesced typing steps so a burst undoes as one.
    const syncTyping = (): void => {
      recordHistory(pushRichTextTypingHistory(historyRef.current, target.innerHTML));
    };
    // A managed-link/image pick lands from the host picker outside this
    // toolbar; when a browse was opened from here, the selection change
    // that follows the insertion records it as one discrete step.
    const syncSelection = (): void => {
      refresh();
      // Consume the armed external-edit flag only once the markup has
      // actually changed: opening the picker itself fires selection
      // changes (focus steal, selection restore on cancel) that must
      // not disarm the sync before a confirmed pick lands. A canceled
      // pick leaves the flag armed until the next recorded command or
      // target replacement clears it.
      if (
        expectExternalEditRef.current &&
        target.innerHTML !== historyRef.current.present
      ) {
        expectExternalEditRef.current = false;
        recordHistory(
          pushRichTextCommandHistory(historyRef.current, target.innerHTML),
        );
      }
    };
    // Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z / Ctrl/Cmd+Y while focused in the
    // region (#9915): toolbar commands bypass native undo, so the stack
    // owns these chords here. Always preventDefault a recognized chord
    // in the region — even on an exhausted stack, where no step applies
    // — so the browser's native undo can never run inside the editor,
    // mix native history with the custom stack, or bypass the epoch
    // reset on target replacement. The link-address input keeps native
    // undo because it never routes through this listener.
    const onRegionKeyDown = (event: KeyboardEvent): void => {
      const action = richTextHistoryShortcutAction(event);
      if (action != null) {
        event.preventDefault();
        applyHistoryStepRef.current(action);
      }
    };
    const doc = target.ownerDocument;
    target.addEventListener("input", refresh);
    target.addEventListener("input", syncTyping);
    target.addEventListener("keydown", onRegionKeyDown);
    doc.addEventListener("selectionchange", syncSelection);
    return () => {
      target.removeEventListener("input", refresh);
      target.removeEventListener("input", syncTyping);
      target.removeEventListener("keydown", onRegionKeyDown);
      doc.removeEventListener("selectionchange", syncSelection);
    };
  }, [target, recordHistory]);

  // A replaced target element (save/reload repaint, or a new region for
  // the same field) starts a fresh history epoch at its current markup
  // so undo can never resurrect a superseded baseline (#9915).
  useEffect(() => {
    if (target != null && target !== lastTargetRef.current) {
      lastTargetRef.current = target;
      expectExternalEditRef.current = false;
      recordHistory(createRichTextHistory(target.innerHTML));
    }
  }, [target, recordHistory]);

  // Keep the single Tab stop on an enabled control: activating Unlink
  // disables it under the roving index, and a selection change can disarm
  // it while it holds the stop — either way the stop moves to the next
  // enabled control (#9665 review). Focus itself is not stolen.
  useEffect(() => {
    const current = buttonRefs.current[activeIndex] as HTMLButtonElement | null | undefined;
    if (current == null || !current.disabled) {
      return;
    }
    const count = buttonOrder.length;
    for (let hops = 1; hops < count; hops += 1) {
      const next = (activeIndex + hops) % count;
      const candidate = buttonRefs.current[next] as HTMLButtonElement | null | undefined;
      if (candidate != null && !candidate.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  }, [activeIndex, appliedCount, buttonOrder.length]);

  // Opening the attribute inspector moves focus into its first field (dialog
  // focus contract, mirroring the caption editor).
  useEffect(() => {
    if (!inspectorOpen) {
      return;
    }
    const first = inspectorRef.current?.querySelector<HTMLElement>(
      "input, select",
    );
    first?.focus();
  }, [inspectorOpen]);

  const closeToTarget = useCallback(
    (region: HTMLElement): void => {
      refocusTarget(region);
      onClose?.();
    },
    [onClose],
  );

  const applied = useCallback(
    (region: HTMLElement): void => {
      // Every toolbar command funnels through here: snapshot the
      // post-command markup as one discrete (non-coalescing) step before
      // reporting it (#9915). No-op commands record nothing.
      recordCommandSnapshot(region);
      setAppliedCount((count) => count + 1);
      onApplied?.(region.innerHTML);
    },
    [onApplied, recordCommandSnapshot],
  );

  const openInsertPanel = useCallback(
    (region: HTMLElement, kind: PanelKind, trigger: EventTarget | null): void => {
      panelSnapshotRef.current = captureRichSelection(region);
      panelTriggerRef.current =
        trigger instanceof HTMLElement ? trigger : null;
      setLinkError(null);
      setPanel(kind);
    },
    [],
  );

  const closeInsertPanel = useCallback((): void => {
    setPanel(null);
    panelSnapshotRef.current = null;
    panelTriggerRef.current?.focus();
  }, []);

  /** Restore the opening selection, run the insert, and report markup. */
  const applyInsert = useCallback(
    (region: HTMLElement, edit: () => boolean): boolean => {
      restoreRichSelection(region, panelSnapshotRef.current);
      return edit();
    },
    [],
  );

  const finishInsert = useCallback(
    (region: HTMLElement): void => {
      setPanel(null);
      panelSnapshotRef.current = null;
      // Panel inserts are discrete commands: one history step (#9915).
      recordCommandSnapshot(region);
      setAppliedCount((count) => count + 1);
      onApplied?.(region.innerHTML);
      // Keep focus in the edited region (applyInsert restored the selection
      // there): the preview's canvas inline-commit fires on region blur, so
      // moving focus back to the trigger would auto-save the insertion
      // before the author asks to Save. Cancel/Escape still returns focus
      // to the trigger via closeInsertPanel.
      panelTriggerRef.current = null;
    },
    [onApplied, recordCommandSnapshot],
  );

  const applyLink = useCallback(
    (region: HTMLElement): void => {
      if (!isSafeRichUrl(linkUrl)) {
        setLinkError(message(ASSEMBLY_MSG.RICH_LINK_INVALID));
        return;
      }
      setLinkError(null);
      if (applyRichLink(region, linkUrl)) {
        setLinkUrl("");
        applied(region);
      } else {
        setLinkError(message(ASSEMBLY_MSG.RICH_LINK_INVALID));
      }
    },
    [applied, linkUrl],
  );

  const applyBlockFormat = useCallback(
    (region: HTMLElement, tag: RichBlockTag): void => {
      setLinkError(null);
      if (setRichBlockFormat(region, tag)) {
        applied(region);
      }
    },
    [applied],
  );

  // Focus return target for the attribute dialog: the Attributes button sits
  // in the fixed base order, so its roving index never shifts (#9823).
  const focusAttributesButton = useCallback((): void => {
    buttonRefs.current[ATTRIBUTES_BUTTON_INDEX]?.focus();
  }, []);

  const openInspector = useCallback((region: HTMLElement): void => {
    const current = richAttributeState(region);
    if (current.kind === "none") {
      return;
    }
    // With no live region selection the inspector resolves the region's lone
    // link/image; materialize that selection first so Apply replays a real
    // range instead of collapsing the caret to the region end (Codex
    // round-1 P2, #9823). Then snapshot before the dialog field takes focus.
    if (captureRichSelection(region) == null) {
      selectLoneRichAttributeElement(region);
    }
    attrSelectionRef.current = captureRichSelection(region);
    if (current.kind === "link") {
      setAttrTarget(current.link.target);
      setAttrTitle(current.link.title);
      setAttrAlt("");
      setAttrWidth("");
      setAttrHeight("");
    } else {
      setAttrAlt(current.image.alt);
      setAttrTitle(current.image.title);
      setAttrWidth(current.image.width);
      setAttrHeight(current.image.height);
      setAttrTarget("");
    }
    setAttrError(null);
    setInspectorOpen(true);
  }, []);

  const closeInspector = useCallback((): void => {
    setAttrError(null);
    setInspectorOpen(false);
    focusAttributesButton();
  }, [focusAttributesButton]);

  const applyInspector = useCallback(
    (region: HTMLElement): void => {
      const widthText = attrWidth.trim();
      const heightText = attrHeight.trim();
      const imageMode = attributeState.kind === "image";
      const widthInvalid =
        imageMode &&
        widthText.length > 0 &&
        !isValidRichImageDimension(widthText);
      const heightInvalid =
        imageMode &&
        heightText.length > 0 &&
        !isValidRichImageDimension(heightText);
      if (widthInvalid || heightInvalid) {
        // Reject the dimensions with the localized notice BEFORE replaying
        // the region selection: the DOM stays untouched, focus stays in the
        // dialog on the offending field, and the editor region never takes
        // focus (so correcting the value cannot type into or delete the
        // selected image — Codex round-2 P2, #9823).
        setAttrError(message(ASSEMBLY_MSG.RICH_ATTR_DIMENSION_INVALID));
        const fieldTestId = widthInvalid
          ? "assembly-rich-attr-width"
          : "assembly-rich-attr-height";
        inspectorRef.current
          ?.querySelector<HTMLElement>(`[data-testid="${fieldTestId}"]`)
          ?.focus();
        return;
      }
      // Replay the captured region selection (the dialog fields stole it) so
      // the commands resolve the opener link/image, and keep focus in the
      // edited region (the preview canvas must not auto-commit before Save).
      restoreRichSelection(region, attrSelectionRef.current);
      const current = richAttributeState(region);
      if (current.kind === "none") {
        setInspectorOpen(false);
        return;
      }
      if (current.kind === "link") {
        let changed = setRichLinkTarget(region, attrTarget);
        if (setRichLinkTitle(region, attrTitle)) {
          changed = true;
        }
        if (changed) {
          applied(region);
        }
        setAttrError(null);
        setInspectorOpen(false);
        return;
      }
      let changed = setRichImageAlt(region, attrAlt);
      if (setRichImageTitle(region, attrTitle)) {
        changed = true;
      }
      if (setRichImageDimension(region, "width", widthText)) {
        changed = true;
      }
      if (setRichImageDimension(region, "height", heightText)) {
        changed = true;
      }
      if (changed) {
        applied(region);
      }
      setAttrError(null);
      setInspectorOpen(false);
    },
    [
      applied,
      attrAlt,
      attrHeight,
      attrTarget,
      attrTitle,
      attrWidth,
      attributeState.kind,
    ],
  );

  const runCommand = useCallback(
    (
      region: HTMLElement,
      id: ToolbarButtonId,
      trigger: HTMLElement | null,
    ): void => {
      setLinkError(null);
      switch (id) {
        case "undo":
          applyHistoryStep("undo");
          break;
        case "redo":
          applyHistoryStep("redo");
          break;
        case "blockFormat":
          // The select drives this through onBlockFormat; a button-form
          // activation (synthetic) has no tag to apply.
          break;
        case "blockquote":
          if (toggleRichBlockquote(region)) {
            applied(region);
          }
          break;
        case "bold":
          toggleRichInline(region, "STRONG");
          applied(region);
          break;
        case "italic":
          toggleRichInline(region, "EM");
          applied(region);
          break;
        case "underline":
          toggleRichInline(region, "U");
          applied(region);
          break;
        case "strikethrough":
          toggleRichInline(region, "S");
          applied(region);
          break;
        case "subscript":
          toggleRichInline(region, "SUB");
          applied(region);
          break;
        case "superscript":
          toggleRichInline(region, "SUP");
          applied(region);
          break;
        case "alignLeft":
        case "alignCenter":
        case "alignRight":
        case "alignJustify": {
          const align: Record<string, RichTextAlign> = {
            alignLeft: "left",
            alignCenter: "center",
            alignRight: "right",
            alignJustify: "justify",
          };
          if (setRichTextAlign(region, align[id])) {
            applied(region);
          }
          break;
        }
        case "codeInline":
          if (toggleRichInlineCode(region)) {
            applied(region);
          }
          break;
        case "codeBlock":
          if (toggleRichCodeBlock(region)) {
            applied(region);
          }
          break;
        case "indent":
          if (indentRichBlock(region)) {
            applied(region);
          }
          break;
        case "outdent":
          if (outdentRichBlock(region)) {
            applied(region);
          }
          break;
        case "bullet":
          toggleRichList(region, "UL");
          applied(region);
          break;
        case "numbered":
          toggleRichList(region, "OL");
          applied(region);
          break;
        case "hrule":
          if (insertRichHorizontalRule(region)) {
            applied(region);
          }
          break;
        case "tableInsert":
          if (insertRichTable(region)) {
            applied(region);
          }
          break;
        case "tableAddRow":
          if (addRichTableRow(region)) {
            applied(region);
          }
          break;
        case "tableDeleteRow":
          if (deleteRichTableRow(region)) {
            applied(region);
          }
          break;
        case "tableAddCol":
          if (addRichTableColumn(region)) {
            applied(region);
          }
          break;
        case "tableDeleteCol":
          if (deleteRichTableColumn(region)) {
            applied(region);
          }
          break;
        case "tableDelete":
          if (deleteRichTable(region)) {
            applied(region);
          }
          break;
        case "insertHtml":
          openInsertPanel(region, "html", trigger);
          break;
        case "variable":
          openInsertPanel(region, "variable", trigger);
          break;
        case "inlineTemplate":
          openInsertPanel(region, "template", trigger);
          break;
        case "link":
          // First activation focuses the address field; a second activation
          // (or Enter in the field) applies the typed address as the link.
          if (linkUrl.trim().length === 0) {
            linkInputRef.current?.focus();
          } else {
            applyLink(region);
          }
          break;
        case "linkBrowse":
          // Snapshot the editor selection before the host picker steals
          // focus so confirm/cancel can restore it exactly (#9571). The
          // host applies the pick outside this toolbar: arm the
          // external-edit sync so the insertion records one step (#9915).
          expectExternalEditRef.current = true;
          onBrowseManagedLink?.(captureRichSelection(region));
          break;
        case "imageBrowse":
          expectExternalEditRef.current = true;
          onBrowseManagedImage?.(captureRichSelection(region));
          break;
        case "unlink":
          if (removeRichLink(region)) {
            applied(region);
          }
          break;
        case "attributes":
          openInspector(region);
          break;
        case "clear":
          clearRichFormatting(region);
          applied(region);
          break;
      }
    },
    [
      applied,
      applyHistoryStep,
      applyLink,
      linkUrl,
      onBrowseManagedImage,
      onBrowseManagedLink,
      openInsertPanel,
      openInspector,
    ],
  );

  const registerRef = useCallback(
    (index: number, el: HTMLElement | null): void => {
      buttonRefs.current[index] = el;
    },
    [],
  );

  const navigate = useCallback(
    (region: HTMLElement, event: React.KeyboardEvent, index: number): void => {
      const moveFocus = (next: number): void => {
        setActiveIndex(next);
        buttonRefs.current[next]?.focus();
      };
      // Disabled controls (Unlink without a linked selection, #9665) leave
      // the travel order, mirroring the TipTap toolbar's enabled filter.
      const isEnabled = (candidate: number): boolean => {
        const el = buttonRefs.current[candidate];
        return el != null && !(el as HTMLButtonElement).disabled;
      };
      const step = (from: number, direction: 1 | -1): number => {
        const count = buttonOrder.length;
        let next = from;
        for (let hops = 0; hops < count; hops += 1) {
          next = (next + direction + count) % count;
          if (isEnabled(next)) {
            return next;
          }
        }
        return from;
      };
      const edge = (fromEnd: boolean): number => {
        for (let i = 0; i < buttonOrder.length; i += 1) {
          const candidate = fromEnd ? buttonOrder.length - 1 - i : i;
          if (isEnabled(candidate)) {
            return candidate;
          }
        }
        return 0;
      };
      // Undo/redo chords work from the toolbar too (focus on a button or
      // the block-format select), not only inside the region (#9915).
      // The link-address input never routes here except on Escape, so
      // its native text undo is untouched.
      const historyAction = richTextHistoryShortcutAction(event);
      if (historyAction != null && applyHistoryStep(historyAction)) {
        event.preventDefault();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        moveFocus(step(index, 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveFocus(step(index, -1));
      } else if (event.key === "Home") {
        event.preventDefault();
        moveFocus(edge(false));
      } else if (event.key === "End") {
        event.preventDefault();
        moveFocus(edge(true));
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeToTarget(region);
      }
    },
    [applyHistoryStep, buttonOrder, closeToTarget],
  );

  const focusButton = useCallback((index: number): void => {
    setActiveIndex(index);
  }, []);

  if (target == null) {
    return null;
  }
  const region = target;
  const state = richInlineState(region);

  return (
    <>
      <div
        className={styles.richToolbar}
        role="toolbar"
      aria-label={message(ASSEMBLY_MSG.RICH_TOOLBAR, [fieldLabel])}
      data-testid="assembly-rich-toolbar"
      data-field={fieldName}
    >
      <span className={styles.richToolbarLabel} data-testid="assembly-rich-toolbar-field">
        {fieldLabel}
      </span>
      {buttonOrder.map((id, index) => (
        <ToolbarButton
          key={id}
          id={id}
          index={index}
          tabStop={index === activeIndex}
          registerRef={registerRef}
          onRun={(buttonId, trigger) => runCommand(region, buttonId, trigger)}
          onNavigate={(event, buttonIndex) => navigate(region, event, buttonIndex)}
          onFocusButton={focusButton}
          state={state}
          linkUrl={linkUrl}
          linkInputRef={linkInputRef}
          onLinkUrlChange={(value) => {
            setLinkUrl(value);
            setLinkError(null);
          }}
          onApplyLink={() => applyLink(region)}
          onBlockFormat={(tag) => applyBlockFormat(region, tag)}
          canUndo={canUndoRichTextHistory(history)}
          canRedo={canRedoRichTextHistory(history)}
          inspectorOpen={inspectorOpen}
        />
      ))}
      {state.attributes === "none" ? (
        <span
          className={styles.richError}
          data-testid="assembly-rich-attr-hint"
        >
          {message(ASSEMBLY_MSG.RICH_ATTR_DISABLED_HINT)}
        </span>
      ) : null}
      {inspectorOpen ? (
        <span
          ref={inspectorRef}
          role="dialog"
          aria-label={message(ASSEMBLY_MSG.RICH_ATTR_INSPECTOR)}
          id={ATTRIBUTE_INSPECTOR_ID}
          className={styles.richLinkGroup}
          data-testid="assembly-rich-attr-dialog"
          // Escape anywhere in the dialog closes it and returns focus to the
          // invoking Attributes button (dialog contract, caption parity).
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              closeInspector();
            }
          }}
        >
          {attributeState.kind === "link" ? (
            <>
              <select
                className={styles.richBlockSelect}
                data-testid="assembly-rich-attr-target"
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_TARGET)}
                value={targetSelectValue(attrTarget)}
                onChange={(event) => {
                  setAttrTarget(event.target.value);
                  setAttrError(null);
                }}
              >
                <option value="">
                  {message(ASSEMBLY_MSG.RICH_ATTR_TARGET_SELF)}
                </option>
                <option value="_blank">
                  {message(ASSEMBLY_MSG.RICH_ATTR_TARGET_BLANK)}
                </option>
                <option value="_parent">
                  {message(ASSEMBLY_MSG.RICH_ATTR_TARGET_PARENT)}
                </option>
                <option value="_top">
                  {message(ASSEMBLY_MSG.RICH_ATTR_TARGET_TOP)}
                </option>
                {isCustomLinkTarget(attrTarget) ? (
                  <option value={attrTarget}>{attrTarget}</option>
                ) : null}
              </select>
              <input
                className={styles.richLinkInput}
                type="text"
                value={attrTitle}
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_TITLE)}
                data-testid="assembly-rich-attr-title"
                onChange={(event) => {
                  setAttrTitle(event.target.value);
                  setAttrError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyInspector(region);
                  }
                }}
              />
            </>
          ) : null}
          {attributeState.kind === "image" ? (
            <>
              <input
                className={styles.richLinkInput}
                type="text"
                value={attrAlt}
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_ALT)}
                data-testid="assembly-rich-attr-alt"
                onChange={(event) => setAttrAlt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyInspector(region);
                  }
                }}
              />
              <input
                className={styles.richLinkInput}
                type="text"
                value={attrTitle}
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_TITLE)}
                data-testid="assembly-rich-attr-title"
                onChange={(event) => setAttrTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyInspector(region);
                  }
                }}
              />
              <input
                className={styles.richLinkInput}
                type="text"
                inputMode="numeric"
                value={attrWidth}
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_WIDTH)}
                data-testid="assembly-rich-attr-width"
                onChange={(event) => {
                  setAttrWidth(event.target.value);
                  setAttrError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyInspector(region);
                  }
                }}
              />
              <input
                className={styles.richLinkInput}
                type="text"
                inputMode="numeric"
                value={attrHeight}
                aria-label={message(ASSEMBLY_MSG.RICH_ATTR_HEIGHT)}
                data-testid="assembly-rich-attr-height"
                onChange={(event) => {
                  setAttrHeight(event.target.value);
                  setAttrError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyInspector(region);
                  }
                }}
              />
            </>
          ) : null}
          {attributeState.kind === "none" ? (
            <span
              className={styles.richError}
              data-testid="assembly-rich-attr-dialog-hint"
            >
              {message(ASSEMBLY_MSG.RICH_ATTR_DISABLED_HINT)}
            </span>
          ) : null}
          {attrError ? (
            <span
              className={styles.richError}
              role="alert"
              data-testid="assembly-rich-attr-error"
            >
              {attrError}
            </span>
          ) : null}
          {attributeState.kind !== "none" ? (
            <button
              type="button"
              className={styles.richButton}
              data-testid="assembly-rich-attr-apply"
              onClick={() => applyInspector(region)}
            >
              {message(ASSEMBLY_MSG.RICH_ATTR_APPLY)}
            </button>
          ) : null}
          <button
            type="button"
            className={styles.richButton}
            data-testid="assembly-rich-attr-close"
            aria-label={message(ASSEMBLY_MSG.RICH_ATTR_CLOSE)}
            onClick={closeInspector}
          >
            ✕
          </button>
        </span>
      ) : null}
      {linkError ? (
        <span
          className={styles.richError}
          role="alert"
          data-testid="assembly-rich-link-error"
        >
          {linkError}
        </span>
      ) : null}
      </div>
      {panel === "html" ? (
        <RichHtmlInsertPanel
          fieldName={fieldName}
          onCancel={closeInsertPanel}
          onApplied={() => finishInsert(region)}
          onApply={(fragment) =>
            applyInsert(region, () => insertRichHtmlFragment(region, fragment))
          }
        />
      ) : null}
      {panel === "variable" ? (
        <RichVariableInsertPanel
          fieldName={fieldName}
          onCancel={closeInsertPanel}
          onApplied={() => finishInsert(region)}
          onApply={(variableName, value) =>
            applyInsert(region, () =>
              insertRichGlobalVariable(region, variableName, value),
            )
          }
        />
      ) : null}
      {panel === "template" ? (
        <RichTemplateInsertPanel
          fieldName={fieldName}
          onCancel={closeInsertPanel}
          onApplied={() => finishInsert(region)}
          onApply={(ref) =>
            applyInsert(region, () => insertRichInlineTemplate(region, ref))
          }
        />
      ) : null}
    </>
  );
}
