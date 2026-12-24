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
 * Shared keyboard focus-management helpers for the visual editor surfaces
 * (Spec 998 T004 / #8962): tabbable element discovery, focus trapping for
 * drawers and dialogs, focus capture/restoration, and roving tabindex
 * navigation for toolbars, palettes, and region trees.
 *
 * <p>Works with a {@link Document}, {@link Element}, or iframe document
 * because containers are typed as {@link ParentNode} and element detection
 * uses node-type checks rather than a single-realm {@code instanceof}.</p>
 */

/** Elements that can receive keyboard focus in document tab order. */
export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "audio[controls]",
  "video[controls]",
  "summary",
  "[contenteditable]:not([contenteditable=\"false\"])",
  "[tabindex]",
].join(",");

function isHtmlElementNode(node: Element | ParentNode): node is HTMLElement {
  return (
    node.nodeType === 1 &&
    typeof (node as HTMLElement).focus === "function"
  );
}

const FIELDSET_DISABLEABLE_TAGS: ReadonlySet<string> = new Set([
  "button",
  "fieldset",
  "input",
  "object",
  "output",
  "select",
  "textarea",
]);

function isFieldsetDisableable(element: HTMLElement): boolean {
  return FIELDSET_DISABLEABLE_TAGS.has(element.tagName.toLowerCase());
}

function isDisabledByFieldset(element: HTMLElement): boolean {
  let current: Element | null = element.parentElement;
  while (current != null) {
    if (
      current.tagName.toLowerCase() === "fieldset" &&
      (current as HTMLFieldSetElement).disabled === true
    ) {
      const firstLegend = Array.from(current.children).find(
        (child) => child.tagName.toLowerCase() === "legend",
      );
      if (firstLegend == null || !firstLegend.contains(element)) {
        return true;
      }
    }
    current = current.parentElement;
  }
  return false;
}

function isElementDisabled(element: HTMLElement): boolean {
  if (!isFieldsetDisableable(element)) {
    return false;
  }
  if (element.hasAttribute("disabled")) {
    return true;
  }
  if ((element as { disabled?: unknown }).disabled === true) {
    return true;
  }
  return isDisabledByFieldset(element);
}

function isHiddenByClosedDetails(element: HTMLElement): boolean {
  let current: Element | null = element.parentElement;
  while (current != null) {
    if (
      current.tagName.toLowerCase() === "details" &&
      (current as HTMLDetailsElement).open !== true
    ) {
      const firstSummary = Array.from(current.children).find(
        (child) => child.tagName.toLowerCase() === "summary",
      );
      if (firstSummary == null || !firstSummary.contains(element)) {
        return true;
      }
    }
    current = current.parentElement;
  }
  return false;
}

function isElementHidden(element: HTMLElement): boolean {
  if (element.hidden === true || element.hasAttribute("hidden")) {
    return true;
  }
  if (
    element.closest(
      "[hidden], [aria-hidden=\"true\"], [inert]",
    ) != null
  ) {
    return true;
  }
  if (isHiddenByClosedDetails(element)) {
    return true;
  }
  const view = element.ownerDocument?.defaultView;
  if (view != null) {
    const visibility = view.getComputedStyle(element).visibility;
    if (visibility === "hidden" || visibility === "collapse") {
      return true;
    }
    let current: Element | null = element;
    while (current != null) {
      if (view.getComputedStyle(current).display === "none") {
        return true;
      }
      current = current.parentElement;
    }
  }
  return false;
}

function isInsideEditableAncestor(element: HTMLElement): boolean {
  let current: Element | null = element.parentElement;
  while (current != null) {
    const editable = current.getAttribute("contenteditable");
    if (editable !== null) {
      return editable.toLowerCase() !== "false";
    }
    current = current.parentElement;
  }
  return false;
}

/**
 * True when {@code element} is enabled, visible enough to receive focus,
 * and part of the document tab order (not {@code tabindex="-1"}).
 */
export function isTabbableElement(element: HTMLElement): boolean {
  if (!isHtmlElementNode(element)) {
    return false;
  }
  if (isElementDisabled(element)) {
    return false;
  }
  if (isElementHidden(element)) {
    return false;
  }
  const tag = element.tagName.toLowerCase();
  if (
    tag === "input" &&
    element.getAttribute("type")?.toLowerCase() === "hidden"
  ) {
    return false;
  }
  const contentEditable = element.getAttribute("contenteditable");
  if (
    contentEditable !== null &&
    contentEditable.toLowerCase() !== "false"
  ) {
    if (element.hasAttribute("tabindex")) {
      return element.tabIndex >= 0;
    }
    return !isInsideEditableAncestor(element);
  }
  return element.tabIndex >= 0;
}

function isRadioTabStop(radio: HTMLElement): boolean {
  if (radio.tagName.toLowerCase() !== "input") {
    return true;
  }
  const input = radio as HTMLInputElement;
  if (input.type !== "radio" || !input.name) {
    return true;
  }
  const root = input.getRootNode();
  const scope: ParentNode | null =
    root != null && "querySelectorAll" in root
      ? (root as ParentNode)
      : (input.ownerDocument ?? null);
  if (scope == null) {
    return true;
  }
  let checked: HTMLInputElement | null = null;
  let firstEnabled: HTMLInputElement | null = null;
  const inputs = scope.querySelectorAll('input[type="radio"]');
  for (const node of Array.from(inputs)) {
    const candidate = node as HTMLInputElement;
    if (candidate.name !== input.name || candidate.form !== input.form) {
      continue;
    }
    if (isElementDisabled(candidate) || isElementHidden(candidate)) {
      continue;
    }
    if (firstEnabled == null) {
      firstEnabled = candidate;
    }
    if (candidate.checked) {
      checked = candidate;
      break;
    }
  }
  return checked != null ? checked === input : firstEnabled === input;
}

function compareSequentialFocusOrder(a: HTMLElement, b: HTMLElement): number {
  const aPositive = a.tabIndex > 0;
  const bPositive = b.tabIndex > 0;
  if (aPositive && bPositive) {
    return a.tabIndex - b.tabIndex;
  }
  if (aPositive) {
    return -1;
  }
  if (bPositive) {
    return 1;
  }
  return 0;
}

/**
 * Tabbable elements under {@code container}, in sequential keyboard focus
 * order: positive tabindex values first (ascending), then default tab order
 * in document order. Radio groups contribute only their current tab stop
 * (the checked radio, or the first enabled radio when none is checked).
 */
export function getFocusableElements(
  container: ParentNode | null,
): HTMLElement[] {
  if (container == null) {
    return [];
  }
  const nodes = container.querySelectorAll(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];
  for (const node of Array.from(nodes)) {
    if (
      isHtmlElementNode(node) &&
      isTabbableElement(node) &&
      isRadioTabStop(node)
    ) {
      result.push(node);
    }
  }
  result.sort(compareSequentialFocusOrder);
  return result;
}

/**
 * Focus an element and report whether it became the document active
 * element. Disconnected or non-focusable elements return {@code false}.
 */
export function focusElement(
  element: HTMLElement | null | undefined,
  options?: FocusOptions,
): boolean {
  if (element == null || typeof element.focus !== "function") {
    return false;
  }
  if (element.isConnected === false) {
    return false;
  }
  try {
    if (options !== undefined) {
      element.focus(options);
    } else {
      element.focus();
    }
  } catch {
    return false;
  }
  const doc = element.ownerDocument;
  return doc == null || doc.activeElement === element;
}

/** Focus the first tabbable descendant, or the container itself if focusable. */
export function focusFirstFocusable(
  container: ParentNode | null,
  options?: FocusOptions,
): boolean {
  if (container == null) {
    return false;
  }
  const focusables = getFocusableElements(container);
  if (focusables.length > 0) {
    return focusElement(focusables[0], options);
  }
  if (container.nodeType === 1 && isHtmlElementNode(container as Element)) {
    return focusElement(container as HTMLElement, options);
  }
  return false;
}

/** Restore focus to a previously focused element if it is still connected. */
export function restoreFocus(
  previous: HTMLElement | null | undefined,
): boolean {
  if (previous == null || previous.isConnected === false) {
    return false;
  }
  return focusElement(previous);
}

/**
 * Capture the document's current active element and return a restorer for
 * dialogs and drawers that need to return focus to their opener.
 */
export function captureFocusRestorer(
  doc?: Document | null,
): () => boolean {
  const targetDoc =
    doc === undefined
      ? (typeof document !== "undefined" ? document : null)
      : doc;
  const active = targetDoc?.activeElement ?? null;
  const previous =
    active != null &&
    active.nodeType === 1 &&
    typeof (active as HTMLElement).focus === "function"
      ? (active as HTMLElement)
      : null;
  return () => restoreFocus(previous);
}

export interface FocusTrapKeyEvent {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly target?: EventTarget | null;
  preventDefault(): void;
}

export interface FocusTrapOutcome {
  readonly handled: boolean;
  readonly focusTarget: HTMLElement | null;
}

/**
 * Handle a Tab / Shift+Tab keydown for a focus-trapped container. Wraps at
 * the first and last tabbable elements and pulls focus back when it is
 * outside the container. Non-Tab keys and in-bounds moves return
 * {@code handled: false} so the browser's native behavior continues.
 */
export function handleFocusTrapKeyDown(
  event: FocusTrapKeyEvent,
  container: ParentNode | null,
): FocusTrapOutcome {
  if (event.key !== "Tab" || container == null) {
    return { handled: false, focusTarget: null };
  }
  const doc =
    container.nodeType === 9
      ? (container as Document)
      : (container as Node).ownerDocument ?? null;
  const active = doc?.activeElement ?? null;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    event.preventDefault();
    let focusTarget: HTMLElement | null = null;
    if (
      container.nodeType === 1 &&
      isHtmlElementNode(container as Element)
    ) {
      const element = container as HTMLElement;
      if (element.hasAttribute("tabindex") || element.tabIndex >= 0) {
        focusTarget = element;
        focusElement(focusTarget);
      }
    }
    return { handled: true, focusTarget };
  }
  const activeIndex =
    active == null ? -1 : focusables.indexOf(active as HTMLElement);
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey === true) {
    if (activeIndex <= 0) {
      event.preventDefault();
      focusElement(last);
      return { handled: true, focusTarget: last };
    }
    return { handled: false, focusTarget: null };
  }
  if (activeIndex === -1 || activeIndex === focusables.length - 1) {
    event.preventDefault();
    focusElement(first);
    return { handled: true, focusTarget: first };
  }
  return { handled: false, focusTarget: null };
}

export type RovingOrientation = "vertical" | "horizontal" | "both";

export interface RovingNavigationOptions {
  /** Wrap at the ends (default {@code true}). */
  readonly wrap?: boolean;
  /** Arrow-key axis (default {@code both}). */
  readonly orientation?: RovingOrientation;
}

/**
 * Compute the next index for roving-tabindex keyboard navigation. Supports
 * Home/End and the arrow keys for the chosen orientation. Returns
 * {@code null} when the key is not a navigation key or movement is blocked
 * at a boundary with {@code wrap: false}.
 */
export function rovingIndexForKey(
  key: string,
  currentIndex: number,
  count: number,
  options?: RovingNavigationOptions,
): number | null {
  if (!Number.isInteger(count) || count <= 0) {
    return null;
  }
  if (key === "Home") {
    return 0;
  }
  if (key === "End") {
    return count - 1;
  }
  const orientation = options?.orientation ?? "both";
  const nextKeys =
    orientation === "vertical"
      ? ["ArrowDown"]
      : orientation === "horizontal"
        ? ["ArrowRight"]
        : ["ArrowDown", "ArrowRight"];
  const prevKeys =
    orientation === "vertical"
      ? ["ArrowUp"]
      : orientation === "horizontal"
        ? ["ArrowLeft"]
        : ["ArrowUp", "ArrowLeft"];
  const step = nextKeys.includes(key) ? 1 : prevKeys.includes(key) ? -1 : 0;
  if (step === 0) {
    return null;
  }
  if (
    !Number.isInteger(currentIndex) ||
    currentIndex < 0 ||
    currentIndex >= count
  ) {
    return step > 0 ? 0 : count - 1;
  }
  const next = currentIndex + step;
  if (next < 0 || next >= count) {
    if (options?.wrap === false) {
      return null;
    }
    return next < 0 ? count - 1 : 0;
  }
  return next;
}

/**
 * Apply a single-tabbable roving tabindex to an ordered group: the active
 * item gets {@code tabindex="0"} and all others {@code tabindex="-1"}.
 */
export function applyRovingTabIndex(
  elements: readonly (HTMLElement | null | undefined)[],
  activeIndex: number,
): void {
  elements.forEach((element, index) => {
    if (element == null || typeof element.setAttribute !== "function") {
      return;
    }
    element.setAttribute("tabindex", index === activeIndex ? "0" : "-1");
  });
}

export interface RovingKeyEvent {
  readonly key: string;
  preventDefault(): void;
}

/**
 * Move roving focus for a navigation key. Updates tabindex, focuses the
 * newly active item, and prevents default only when the index changes.
 */
export function handleRovingKeyDown(
  event: RovingKeyEvent,
  elements: readonly (HTMLElement | null | undefined)[],
  currentIndex: number,
  options?: RovingNavigationOptions,
): number | null {
  const next = rovingIndexForKey(
    event.key,
    currentIndex,
    elements.length,
    options,
  );
  if (next == null) {
    return null;
  }
  const target = elements[next];
  if (target == null) {
    return null;
  }
  if (!focusElement(target)) {
    return null;
  }
  event.preventDefault();
  applyRovingTabIndex(elements, next);
  return next;
}
