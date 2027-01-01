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
import { ASSEMBLY_MSG } from "./messages";
import {
  addRichTableColumn,
  addRichTableRow,
  applyRichLink,
  captureRichSelection,
  clearRichFormatting,
  deleteRichTable,
  deleteRichTableColumn,
  deleteRichTableRow,
  insertRichHorizontalRule,
  insertRichTable,
  isSafeRichUrl,
  removeRichLink,
  richInlineState,
  type RichBlockTag,
  type RichInlineState,
  setRichBlockFormat,
  toggleRichBlockquote,
  toggleRichInline,
  toggleRichList,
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

export type ToolbarButtonId =
  | "blockFormat"
  | "blockquote"
  | "bold"
  | "italic"
  | "underline"
  | "strikethrough"
  | "subscript"
  | "superscript"
  | "bullet"
  | "numbered"
  | "hrule"
  | "tableInsert"
  | "tableAddRow"
  | "tableDeleteRow"
  | "tableAddCol"
  | "tableDeleteCol"
  | "tableDelete"
  | "link"
  | "linkBrowse"
  | "imageBrowse"
  | "unlink"
  | "clear";

/**
 * Base order: the block-format group leads (mirroring the Content Editor
 * TipTap style selector), the extended inline toggles (strikethrough,
 * subscript, superscript) follow Underline, the horizontal rule and the
 * table group follow the lists, browse triggers slot in after the link
 * group when present, and Unlink sits before Clear (#9665, #9845).
 */
const BASE_BUTTON_ORDER: ToolbarButtonId[] = [
  "blockFormat",
  "blockquote",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "subscript",
  "superscript",
  "bullet",
  "numbered",
  "hrule",
  "tableInsert",
  "tableAddRow",
  "tableDeleteRow",
  "tableAddCol",
  "tableDeleteCol",
  "tableDelete",
  "link",
];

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
): FormatDescriptor {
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
    case "unlink":
      // Enabled only when the selection/caret is inside a link (#9665);
      // disabled controls drop out of the roving travel order.
      return {
        label: message(ASSEMBLY_MSG.RICH_UNLINK),
        testId: "assembly-rich-unlink",
        disabled: !state.linked,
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
  onRun: (id: ToolbarButtonId) => void;
  onNavigate: (event: React.KeyboardEvent, index: number) => void;
  onFocusButton: (index: number) => void;
  state: RichInlineState;
  linkUrl: string;
  linkInputRef: React.RefObject<HTMLInputElement | null>;
  onLinkUrlChange: (value: string) => void;
  onApplyLink: () => void;
  onBlockFormat: (tag: RichBlockTag) => void;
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
          onClick={() => onRun(id)}
        >
          {message(ASSEMBLY_MSG.RICH_LINK)}
        </button>
      </span>
    );
  }
  const descriptor = describeFormatButton(id, state);
  const pressedProps =
    descriptor.pressed === undefined ? {} : { "aria-pressed": descriptor.pressed };
  const disabledProps =
    descriptor.disabled === undefined ? {} : { disabled: descriptor.disabled };
  return (
    <button
      type="button"
      className={styles.richButton}
      data-testid={descriptor.testId}
      aria-label={descriptor.label}
      {...pressedProps}
      {...disabledProps}
      {...shared}
      onClick={() => onRun(id)}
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
    const doc = target.ownerDocument;
    target.addEventListener("input", refresh);
    doc.addEventListener("selectionchange", refresh);
    return () => {
      target.removeEventListener("input", refresh);
      doc.removeEventListener("selectionchange", refresh);
    };
  }, [target]);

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

  const closeToTarget = useCallback(
    (region: HTMLElement): void => {
      refocusTarget(region);
      onClose?.();
    },
    [onClose],
  );

  const applied = useCallback(
    (region: HTMLElement): void => {
      setAppliedCount((count) => count + 1);
      onApplied?.(region.innerHTML);
    },
    [onApplied],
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

  const runCommand = useCallback(
    (region: HTMLElement, id: ToolbarButtonId): void => {
      setLinkError(null);
      switch (id) {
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
          // focus so confirm/cancel can restore it exactly (#9571).
          onBrowseManagedLink?.(captureRichSelection(region));
          break;
        case "imageBrowse":
          onBrowseManagedImage?.(captureRichSelection(region));
          break;
        case "unlink":
          if (removeRichLink(region)) {
            applied(region);
          }
          break;
        case "clear":
          clearRichFormatting(region);
          applied(region);
          break;
      }
    },
    [applied, applyLink, linkUrl, onBrowseManagedImage, onBrowseManagedLink],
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
    [buttonOrder, closeToTarget],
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
          onRun={(buttonId) => runCommand(region, buttonId)}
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
        />
      ))}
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
  );
}
