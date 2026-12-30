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
  applyRichLink,
  captureRichSelection,
  clearRichFormatting,
  isSafeRichUrl,
  richInlineState,
  type RichInlineState,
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
  | "bold"
  | "italic"
  | "underline"
  | "bullet"
  | "numbered"
  | "link"
  | "linkBrowse"
  | "imageBrowse"
  | "clear";

/** Base order; browse triggers slot in after the link group when present. */
const BASE_BUTTON_ORDER: ToolbarButtonId[] = [
  "bold",
  "italic",
  "underline",
  "bullet",
  "numbered",
  "link",
  "clear",
];

interface FormatDescriptor {
  label: string;
  testId: string;
  /** Toggle buttons announce state; action buttons omit the prop. */
  pressed?: boolean;
}

/** Labels, test ids, and pressed states for the toggle buttons. */
function describeFormatButton(
  id: Exclude<ToolbarButtonId, "link">,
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
  registerRef: (index: number, el: HTMLButtonElement | null) => void;
  onRun: (id: ToolbarButtonId) => void;
  onNavigate: (event: React.KeyboardEvent, index: number) => void;
  onFocusButton: (index: number) => void;
  state: RichInlineState;
  linkUrl: string;
  linkInputRef: React.RefObject<HTMLInputElement | null>;
  onLinkUrlChange: (value: string) => void;
  onApplyLink: () => void;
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
  } = props;
  const shared = {
    ref: (el: HTMLButtonElement | null) => registerRef(index, el),
    tabIndex: tabStop ? 0 : -1,
    onKeyDown: (event: React.KeyboardEvent) => onNavigate(event, index),
    onFocus: () => onFocusButton(index),
  };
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
  return (
    <button
      type="button"
      className={styles.richButton}
      data-testid={descriptor.testId}
      aria-label={descriptor.label}
      {...pressedProps}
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
    ...BASE_BUTTON_ORDER.slice(0, 6),
    ...(onBrowseManagedLink ? (["linkBrowse"] as const) : []),
    ...(onBrowseManagedImage ? (["imageBrowse"] as const) : []),
    "clear",
  ];
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  /** Re-render pressed states after each command. */
  const [, setAppliedCount] = useState(0);
  /** Roving Tab stop: arrows move focus and the Tab stop together. */
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const linkInputRef = useRef<HTMLInputElement | null>(null);

  // Direct typing in the contenteditable region does not re-render React, so
  // pressed states would stay stale until the next toolbar interaction.
  // Refresh them on every input event from the region (#8218).
  useEffect(() => {
    if (target == null) {
      return undefined;
    }
    const refresh = (): void => setAppliedCount((count) => count + 1);
    target.addEventListener("input", refresh);
    return () => target.removeEventListener("input", refresh);
  }, [target]);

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

  const runCommand = useCallback(
    (region: HTMLElement, id: ToolbarButtonId): void => {
      setLinkError(null);
      switch (id) {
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
        case "bullet":
          toggleRichList(region, "UL");
          applied(region);
          break;
        case "numbered":
          toggleRichList(region, "OL");
          applied(region);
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
        case "clear":
          clearRichFormatting(region);
          applied(region);
          break;
      }
    },
    [applied, applyLink, linkUrl, onBrowseManagedImage, onBrowseManagedLink],
  );

  const registerRef = useCallback(
    (index: number, el: HTMLButtonElement | null): void => {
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
      if (event.key === "ArrowRight") {
        event.preventDefault();
        moveFocus((index + 1) % buttonOrder.length);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveFocus((index - 1 + buttonOrder.length) % buttonOrder.length);
      } else if (event.key === "Home") {
        event.preventDefault();
        moveFocus(0);
      } else if (event.key === "End") {
        event.preventDefault();
        moveFocus(buttonOrder.length - 1);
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
