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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyRovingTabIndex,
  captureFocusRestorer,
  focusElement,
  focusFirstFocusable,
  getFocusableElements,
  handleFocusTrapKeyDown,
  handleRovingKeyDown,
  isTabbableElement,
  restoreFocus,
  rovingIndexForKey,
} from "../../../main/ts/visualCanvas/focusManagement";

function appendButton(label: string, parent: ParentNode = document.body): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = label;
  parent.appendChild(button as Node);
  return button;
}

function keyEvent(
  key: string,
  shiftKey = false,
): {
  key: string;
  shiftKey: boolean;
  preventDefault: ReturnType<typeof vi.fn<() => void>>;
} {
  return { key, shiftKey, preventDefault: vi.fn<() => void>() };
}

describe("focusManagement — focusable discovery", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("lists tabbable elements in document order and excludes hidden/disabled", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const first = appendButton("first", container);
    const disabled = document.createElement("button");
    disabled.textContent = "disabled";
    disabled.disabled = true;
    container.appendChild(disabled);
    const hidden = appendButton("hidden", container);
    hidden.hidden = true;

    const link = document.createElement("a");
    link.href = "#target";
    link.textContent = "link";
    container.appendChild(link);

    const textInput = document.createElement("input");
    textInput.type = "text";
    container.appendChild(textInput);
    const hiddenInput = document.createElement("input");
    hiddenInput.type = "hidden";
    container.appendChild(hiddenInput);

    const rovingMinus = document.createElement("div");
    rovingMinus.setAttribute("tabindex", "-1");
    container.appendChild(rovingMinus);

    const custom = document.createElement("div");
    custom.setAttribute("tabindex", "0");
    container.appendChild(custom);

    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    container.appendChild(editable);

    const inertWrap = document.createElement("div");
    inertWrap.setAttribute("inert", "");
    container.appendChild(inertWrap);
    appendButton("inert", inertWrap);

    const ariaHiddenWrap = document.createElement("div");
    ariaHiddenWrap.setAttribute("aria-hidden", "true");
    container.appendChild(ariaHiddenWrap);
    const ariaHiddenButton = appendButton("aria", ariaHiddenWrap);

    const wrapper = document.createElement("div");
    wrapper.style.display = "none";
    container.appendChild(wrapper);
    const cssHidden = document.createElement("button");
    cssHidden.textContent = "css-hidden";
    wrapper.appendChild(cssHidden);

    const fieldset = document.createElement("fieldset");
    fieldset.disabled = true;
    container.appendChild(fieldset);
    const legend = document.createElement("legend");
    fieldset.appendChild(legend);
    const legendButton = document.createElement("button");
    legendButton.textContent = "legend-button";
    legend.appendChild(legendButton);
    const fieldsetButton = document.createElement("button");
    fieldsetButton.textContent = "fieldset-button";
    fieldset.appendChild(fieldsetButton);
    const fieldsetLink = document.createElement("a");
    fieldsetLink.href = "#fieldset-link";
    fieldsetLink.textContent = "fieldset-link";
    fieldset.appendChild(fieldsetLink);
    const fieldsetCustom = document.createElement("div");
    fieldsetCustom.setAttribute("tabindex", "0");
    fieldset.appendChild(fieldsetCustom);

    const closedDetails = document.createElement("details");
    container.appendChild(closedDetails);
    const summary = document.createElement("summary");
    closedDetails.appendChild(summary);
    appendButton("collapsed-details", closedDetails);
    const openDetails = document.createElement("details");
    openDetails.open = true;
    container.appendChild(openDetails);
    const openDetailsButton = appendButton("open-details", openDetails);

    const visibilityWrapper = document.createElement("div");
    visibilityWrapper.style.visibility = "hidden";
    container.appendChild(visibilityWrapper);
    appendButton("visibility-hidden", visibilityWrapper);
    const visibilityOverride = appendButton("visibility-visible", visibilityWrapper);
    visibilityOverride.style.visibility = "visible";

    expect(getFocusableElements(container)).toEqual([
      first,
      link,
      textInput,
      custom,
      editable,
      ariaHiddenButton,
      legendButton,
      fieldsetLink,
      fieldsetCustom,
      summary,
      openDetailsButton,
      visibilityOverride,
    ]);
    expect(getFocusableElements(null)).toEqual([]);
  });

  it("orders positive tabindex stops first and keeps one radio-group tab stop", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const a = appendButton("a", container);
    const b = appendButton("b", container);
    b.setAttribute("tabindex", "1");
    const c = appendButton("c", container);

    const form = document.createElement("form");
    container.appendChild(form);
    const r1 = document.createElement("input");
    r1.type = "radio";
    r1.name = "mode";
    r1.value = "one";
    const r2 = document.createElement("input");
    r2.type = "radio";
    r2.name = "mode";
    r2.value = "two";
    r2.checked = true;
    const r3 = document.createElement("input");
    r3.type = "radio";
    r3.name = "mode";
    r3.value = "three";
    const r4 = document.createElement("input");
    r4.type = "radio";
    r4.name = "other";
    r4.value = "x";
    const r5 = document.createElement("input");
    r5.type = "radio";
    r5.name = "other";
    r5.value = "y";
    form.append(r1, r2, r3, r4, r5);

    expect(getFocusableElements(container)).toEqual([b, a, c, r2, r4]);

    const externalContainer = document.createElement("div");
    document.body.appendChild(externalContainer);
    const externalButton = appendButton("external-button", externalContainer);
    const externalForm = document.createElement("form");
    externalForm.id = "external-radio-form";
    externalContainer.appendChild(externalForm);
    const insideUnchecked = document.createElement("input");
    insideUnchecked.type = "radio";
    insideUnchecked.name = "extmode";
    insideUnchecked.value = "inside";
    externalForm.appendChild(insideUnchecked);
    const outsideChecked = document.createElement("input");
    outsideChecked.type = "radio";
    outsideChecked.name = "extmode";
    outsideChecked.value = "outside";
    outsideChecked.checked = true;
    outsideChecked.setAttribute("form", externalForm.id);
    externalContainer.appendChild(outsideChecked);

    expect(getFocusableElements(externalContainer)).toEqual([
      externalButton,
      outsideChecked,
    ]);
  });

  it("excludes nested contenteditable regions without an explicit tabindex", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const outer = document.createElement("div");
    outer.setAttribute("contenteditable", "true");
    container.appendChild(outer);
    const nestedImplicit = document.createElement("div");
    nestedImplicit.setAttribute("contenteditable", "true");
    outer.appendChild(nestedImplicit);
    const nestedExplicit = document.createElement("div");
    nestedExplicit.setAttribute("contenteditable", "true");
    nestedExplicit.setAttribute("tabindex", "0");
    outer.appendChild(nestedExplicit);

    expect(getFocusableElements(container)).toEqual([outer, nestedExplicit]);
  });

  it("checks tabbability of individual elements", () => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    expect(isTabbableElement(button)).toBe(true);

    button.disabled = true;
    expect(isTabbableElement(button)).toBe(false);
    button.disabled = false;

    const div = document.createElement("div");
    document.body.appendChild(div);
    expect(isTabbableElement(div)).toBe(false);

    div.setAttribute("tabindex", "0");
    expect(isTabbableElement(div)).toBe(true);
    div.setAttribute("tabindex", "-1");
    expect(isTabbableElement(div)).toBe(false);

    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    document.body.appendChild(editable);
    expect(isTabbableElement(editable)).toBe(true);
    editable.setAttribute("contenteditable", "false");
    expect(isTabbableElement(editable)).toBe(false);

    const input = document.createElement("input");
    input.type = "hidden";
    document.body.appendChild(input);
    expect(isTabbableElement(input)).toBe(false);

    const ariaHidden = document.createElement("button");
    ariaHidden.setAttribute("aria-hidden", "true");
    document.body.appendChild(ariaHidden);
    expect(isTabbableElement(ariaHidden)).toBe(true);

    const inert = document.createElement("button");
    inert.setAttribute("inert", "");
    document.body.appendChild(inert);
    expect(isTabbableElement(inert)).toBe(false);
  });

  it("focuses elements, first focusables, and restores prior focus", () => {
    const first = appendButton("first");
    const second = appendButton("second");
    const detached = document.createElement("button");

    expect(focusElement(null)).toBe(false);
    expect(focusElement(detached)).toBe(false);
    expect(focusElement(first)).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(focusFirstFocusable(document.body)).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(focusElement(second)).toBe(true);
    expect(document.activeElement).toBe(second);
    expect(restoreFocus(first)).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(restoreFocus(null)).toBe(false);
    expect(restoreFocus(detached)).toBe(false);

    const container = document.createElement("div");
    container.setAttribute("tabindex", "-1");
    document.body.appendChild(container);
    expect(focusFirstFocusable(container)).toBe(true);
    expect(document.activeElement).toBe(container);
    expect(focusFirstFocusable(null)).toBe(false);

    expect(focusElement(second)).toBe(true);
    const restorer = captureFocusRestorer();
    expect(focusElement(first)).toBe(true);
    expect(restorer()).toBe(true);
    expect(document.activeElement).toBe(second);

    expect(captureFocusRestorer(null)()).toBe(false);
  });
});

describe("focusManagement — focus trap", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("wraps Tab and Shift+Tab at the container boundaries", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const first = appendButton("first", container);
    const middle = appendButton("middle", container);
    const last = appendButton("last", container);

    focusElement(last);
    const forward = keyEvent("Tab");
    const forwardOutcome = handleFocusTrapKeyDown(forward, container);
    expect(forwardOutcome).toEqual({ handled: true, focusTarget: first });
    expect(forward.preventDefault).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(first);

    focusElement(first);
    const backward = keyEvent("Tab", true);
    const backwardOutcome = handleFocusTrapKeyDown(backward, container);
    expect(backwardOutcome).toEqual({ handled: true, focusTarget: last });
    expect(backward.preventDefault).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(last);

    focusElement(middle);
    const interior = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(interior, container)).toEqual({
      handled: false,
      focusTarget: null,
    });
    expect(interior.preventDefault).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(middle);

    const escape = keyEvent("Escape");
    expect(handleFocusTrapKeyDown(escape, container)).toEqual({
      handled: false,
      focusTarget: null,
    });
    expect(escape.preventDefault).not.toHaveBeenCalled();
  });

  it("pulls focus back when it is outside the container", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const first = appendButton("first", container);
    appendButton("last", container);

    const outside = appendButton("outside");
    focusElement(outside);

    const forward = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(forward, container)).toEqual({
      handled: true,
      focusTarget: first,
    });
    expect(document.activeElement).toBe(first);

    focusElement(outside);
    const backward = keyEvent("Tab", true);
    const last = container.querySelectorAll("button")[1] as HTMLButtonElement;
    expect(handleFocusTrapKeyDown(backward, container)).toEqual({
      handled: true,
      focusTarget: last,
    });
    expect(document.activeElement).toBe(last);
  });

  it("wraps using sequential tab order and radio-group tab stops", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const a = appendButton("a", container);
    const b = appendButton("b", container);
    b.setAttribute("tabindex", "1");
    const c = appendButton("c", container);

    focusElement(b);
    const backward = keyEvent("Tab", true);
    expect(handleFocusTrapKeyDown(backward, container)).toEqual({
      handled: true,
      focusTarget: c,
    });
    expect(backward.preventDefault).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(c);

    focusElement(c);
    const forward = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(forward, container)).toEqual({
      handled: true,
      focusTarget: b,
    });
    expect(document.activeElement).toBe(b);

    focusElement(a);
    const interior = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(interior, container)).toEqual({
      handled: false,
      focusTarget: null,
    });
    expect(interior.preventDefault).not.toHaveBeenCalled();

    const radioContainer = document.createElement("div");
    document.body.appendChild(radioContainer);
    const first = appendButton("first", radioContainer);
    const checked = document.createElement("input");
    checked.type = "radio";
    checked.name = "group";
    checked.checked = true;
    const unchecked = document.createElement("input");
    unchecked.type = "radio";
    unchecked.name = "group";
    radioContainer.append(checked, unchecked);

    focusElement(checked);
    const radioForward = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(radioForward, radioContainer)).toEqual({
      handled: true,
      focusTarget: first,
    });
    expect(radioForward.preventDefault).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(first);

    const externalRadioContainer = document.createElement("div");
    document.body.appendChild(externalRadioContainer);
    const externalButton = appendButton("ext-btn", externalRadioContainer);
    const extForm = document.createElement("form");
    extForm.id = "trap-external-form";
    externalRadioContainer.appendChild(extForm);
    const insideUnchecked = document.createElement("input");
    insideUnchecked.type = "radio";
    insideUnchecked.name = "trapmode";
    extForm.appendChild(insideUnchecked);
    const externalChecked = document.createElement("input");
    externalChecked.type = "radio";
    externalChecked.name = "trapmode";
    externalChecked.checked = true;
    externalChecked.setAttribute("form", extForm.id);
    externalRadioContainer.appendChild(externalChecked);

    focusElement(externalButton);
    const externalTab = keyEvent("Tab");
    expect(handleFocusTrapKeyDown(externalTab, externalRadioContainer)).toEqual(
      { handled: false, focusTarget: null },
    );
    expect(externalTab.preventDefault).not.toHaveBeenCalled();

    const closedDetailsContainer = document.createElement("div");
    document.body.appendChild(closedDetailsContainer);
    const closedDetailsButton = appendButton("closed-btn", closedDetailsContainer);
    const closedDetails = document.createElement("details");
    closedDetailsContainer.appendChild(closedDetails);
    const closedSummary = document.createElement("summary");
    closedDetails.appendChild(closedSummary);
    appendButton("hidden-details-stop", closedDetails);

    expect(getFocusableElements(closedDetailsContainer)).toEqual([
      closedDetailsButton,
      closedSummary,
    ]);
  });

  it("handles null containers and containers with no focusable children", () => {
    const nullOutcome = handleFocusTrapKeyDown(keyEvent("Tab"), null);
    expect(nullOutcome).toEqual({ handled: false, focusTarget: null });

    const empty = document.createElement("div");
    empty.setAttribute("tabindex", "-1");
    document.body.appendChild(empty);
    const event = keyEvent("Tab");
    const outcome = handleFocusTrapKeyDown(event, empty);
    expect(outcome.handled).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(outcome.focusTarget).toBe(empty);
    expect(document.activeElement).toBe(empty);

    const plain = document.createElement("div");
    document.body.appendChild(plain);
    const plainEvent = keyEvent("Tab");
    const plainOutcome = handleFocusTrapKeyDown(plainEvent, plain);
    expect(plainOutcome).toEqual({ handled: true, focusTarget: null });
    expect(plainEvent.preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe("focusManagement — roving tabindex navigation", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("computes next indices for orientation, wrap, and Home/End", () => {
    expect(rovingIndexForKey("ArrowDown", 0, 0)).toBeNull();
    expect(rovingIndexForKey("ArrowDown", 0, -1)).toBeNull();
    expect(rovingIndexForKey("Home", 2, 3)).toBe(0);
    expect(rovingIndexForKey("End", 0, 3)).toBe(2);
    expect(rovingIndexForKey("Enter", 0, 3)).toBeNull();

    expect(rovingIndexForKey("ArrowDown", 0, 3)).toBe(1);
    expect(rovingIndexForKey("ArrowRight", 0, 3)).toBe(1);
    expect(rovingIndexForKey("ArrowUp", 0, 3)).toBe(2);
    expect(rovingIndexForKey("ArrowLeft", 0, 3)).toBe(2);
    expect(rovingIndexForKey("ArrowDown", 2, 3)).toBe(0);
    expect(rovingIndexForKey("ArrowDown", 2, 3, { wrap: false })).toBeNull();
    expect(rovingIndexForKey("ArrowUp", 0, 3, { wrap: false })).toBeNull();

    expect(
      rovingIndexForKey("ArrowDown", 0, 3, { orientation: "vertical" }),
    ).toBe(1);
    expect(
      rovingIndexForKey("ArrowRight", 0, 3, { orientation: "vertical" }),
    ).toBeNull();
    expect(
      rovingIndexForKey("ArrowRight", 0, 3, { orientation: "horizontal" }),
    ).toBe(1);
    expect(
      rovingIndexForKey("ArrowDown", 0, 3, { orientation: "horizontal" }),
    ).toBeNull();

    expect(rovingIndexForKey("ArrowDown", -1, 3)).toBe(0);
    expect(rovingIndexForKey("ArrowDown", 9, 3)).toBe(0);
    expect(rovingIndexForKey("ArrowUp", 9, 3)).toBe(2);
  });

  it("applies roving tabindex and moves focus on navigation keys", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const items = [
      appendButton("one", container),
      appendButton("two", container),
      appendButton("three", container),
    ];

    applyRovingTabIndex([...items, null], 1);
    expect(items.map((item) => item.getAttribute("tabindex"))).toEqual([
      "-1",
      "0",
      "-1",
    ]);

    focusElement(items[1]);
    const down = keyEvent("ArrowDown");
    expect(handleRovingKeyDown(down, items, 1)).toBe(2);
    expect(down.preventDefault).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(items[2]);
    expect(items.map((item) => item.getAttribute("tabindex"))).toEqual([
      "-1",
      "-1",
      "0",
    ]);

    const noWrap = keyEvent("ArrowDown");
    expect(handleRovingKeyDown(noWrap, items, 2, { wrap: false })).toBeNull();
    expect(noWrap.preventDefault).not.toHaveBeenCalled();

    const ignored = keyEvent("Tab");
    expect(handleRovingKeyDown(ignored, items, 0)).toBeNull();
    expect(ignored.preventDefault).not.toHaveBeenCalled();

    const end = keyEvent("End");
    expect(handleRovingKeyDown(end, items, 0)).toBe(2);
    expect(document.activeElement).toBe(items[2]);

    const home = keyEvent("Home");
    expect(handleRovingKeyDown(home, items, 2)).toBe(0);
    expect(document.activeElement).toBe(items[0]);

    const disconnected = document.createElement("button");
    const mixed = [items[0], disconnected, items[2]];
    applyRovingTabIndex(mixed, 0);
    focusElement(mixed[0]);
    const blocked = keyEvent("ArrowRight");
    expect(handleRovingKeyDown(blocked, mixed, 0)).toBeNull();
    expect(blocked.preventDefault).not.toHaveBeenCalled();
    expect(mixed.map((item) => item.getAttribute("tabindex"))).toEqual([
      "0",
      "-1",
      "-1",
    ]);
    expect(document.activeElement).toBe(mixed[0]);
  });
});
