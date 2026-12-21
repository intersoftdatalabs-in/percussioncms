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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionDef } from "../../../main/ts/api/developer/types";
import {
  PipelineHooksEditor,
  catalogExtensionRefs,
  sourceLabel,
  typeLabel,
} from "../../../main/ts/developer/PipelineHooksEditor";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  HOOK_ON_ERROR_CONTINUE,
  HOOK_ON_ERROR_FAIL,
  HOOK_SOURCE_COOKIE,
  HOOK_SOURCE_CMS_ITEM_STATUS,
  HOOK_SOURCE_HEADER,
  HOOK_SOURCE_REQUEST_PARAM,
  HOOK_SOURCE_USER_CONTEXT,
  HOOK_TYPE_BOOLEAN,
  HOOK_TYPE_DATE,
  HOOK_TYPE_NUMBER,
  HOOK_TYPE_STRING,
  type PipelineHookDraft,
  type PipelineHooksDraft,
} from "../../../main/ts/developer/pipelineHooks";

function hook(name: string, extensionRef: string): PipelineHookDraft {
  return {
    name,
    extensionRef,
    parameters: [],
    condition: "",
    onError: HOOK_ON_ERROR_FAIL,
  };
}

interface HarnessProps {
  initial?: PipelineHooksDraft;
  onChangeSpy?: (next: PipelineHooksDraft) => void;
  disabled?: boolean;
  busy?: boolean;
  extensionCatalog?: ExtensionDef[];
  extensionCatalogError?: string | null;
  onSave?: () => void;
  notice?: string | null;
  error?: string | null;
}

function Harness(props: HarnessProps) {
  const [draft, setDraft] = React.useState<PipelineHooksDraft>(
    props.initial ?? { pre: [], post: [] },
  );
  const onChangeSpy = props.onChangeSpy;
  return (
    <PipelineHooksEditor
      draft={draft}
      onChange={(next) => {
        onChangeSpy?.(next);
        setDraft(next);
      }}
      disabled={props.disabled ?? false}
      busy={props.busy ?? false}
      extensionCatalog={props.extensionCatalog ?? []}
      extensionCatalogError={props.extensionCatalogError ?? null}
      onSave={props.onSave ?? (() => undefined)}
      notice={props.notice ?? null}
      error={props.error ?? null}
    />
  );
}

describe("PipelineHooksEditor", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("dedupes extension catalog refs and labels sources and types", () => {
    expect(
      catalogExtensionRefs([
        { fqn: "ext.A" },
        { fqn: "ext.A" },
        { fqn: "  ext.B  " },
        { fqn: "" },
        { handlerName: "ignored" },
      ]),
    ).toEqual(["ext.A", "ext.B"]);
    expect(catalogExtensionRefs([])).toEqual([]);

    expect(sourceLabel(HOOK_SOURCE_REQUEST_PARAM)).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_REQUEST);
    expect(sourceLabel(HOOK_SOURCE_USER_CONTEXT)).toBe(
      DEV_MSG.PIPE_HOOKS_SOURCE_USER_CONTEXT,
    );
    expect(sourceLabel(HOOK_SOURCE_HEADER)).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_HEADER);
    expect(sourceLabel(HOOK_SOURCE_COOKIE)).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_COOKIE);
    expect(sourceLabel(HOOK_SOURCE_CMS_ITEM_STATUS)).toBe(
      DEV_MSG.PIPE_HOOKS_SOURCE_CMS_ITEM_STATUS,
    );
    expect(sourceLabel("LITERAL")).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_LITERAL);
    expect(sourceLabel("UNKNOWN")).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_LITERAL);

    expect(typeLabel(HOOK_TYPE_NUMBER)).toBe(DEV_MSG.PIPE_HOOKS_PARAM_TYPE_NUMBER);
    expect(typeLabel(HOOK_TYPE_BOOLEAN)).toBe(DEV_MSG.PIPE_HOOKS_PARAM_TYPE_BOOLEAN);
    expect(typeLabel(HOOK_TYPE_DATE)).toBe(DEV_MSG.PIPE_HOOKS_PARAM_TYPE_DATE);
    expect(typeLabel(HOOK_TYPE_STRING)).toBe(DEV_MSG.PIPE_HOOKS_PARAM_TYPE_STRING);
    expect(typeLabel("UNKNOWN")).toBe(DEV_MSG.PIPE_HOOKS_PARAM_TYPE_STRING);
  });

  it("renders empty phases, deduped datalist options, catalog error, notice, error, and add buttons", () => {
    const onSave = vi.fn();
    render(
      <Harness
        extensionCatalog={[{ fqn: "ext.A" }, { fqn: "ext.A" }, { fqn: "ext.B" }]}
        extensionCatalogError="Catalog warning"
        onSave={onSave}
        notice="Saved!"
        error="Save failed"
      />,
    );
    expect(screen.getByTestId("developer-pipe-hooks-pre-empty").textContent).toBe(
      DEV_MSG.PIPE_HOOKS_EMPTY,
    );
    expect(screen.getByTestId("developer-pipe-hooks-post-empty").textContent).toBe(
      DEV_MSG.PIPE_HOOKS_EMPTY,
    );
    const options = Array.from(
      document.querySelectorAll("#developer-pipe-hooks-extensions option"),
    ).map((o) => (o as HTMLOptionElement).value);
    expect(options).toEqual(["ext.A", "ext.B"]);
    expect(screen.getByTestId("developer-pipe-hooks-catalog-error").textContent).toBe(
      "Catalog warning",
    );
    expect(screen.getByTestId("developer-pipe-hooks-notice").textContent).toBe("Saved!");
    expect(screen.getByTestId("developer-pipe-hooks-error").textContent).toContain(
      "Save failed",
    );
    expect(screen.getByTestId("developer-pipe-hooks-pre-add").textContent).toBe(
      DEV_MSG.PIPE_HOOKS_ADD_PRE,
    );
    expect(screen.getByTestId("developer-pipe-hooks-post-add").textContent).toBe(
      DEV_MSG.PIPE_HOOKS_ADD_POST,
    );
    const save = screen.getByTestId("developer-pipe-hooks-save");
    expect(save.textContent).toBe(DEV_MSG.PIPE_HOOKS_SAVE);
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("adds a hook, edits its fields, and adds/updates/removes named parameters", () => {
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);
    const last = () =>
      onChangeSpy.mock.calls[onChangeSpy.mock.calls.length - 1]?.[0] as
        | PipelineHooksDraft
        | undefined;

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-add"));
    expect(last()?.pre).toHaveLength(1);
    expect(last()?.pre[0]).toEqual({
      name: "",
      extensionRef: "",
      parameters: [],
      condition: "",
      onError: HOOK_ON_ERROR_FAIL,
    });
    expect(screen.queryByTestId("developer-pipe-hooks-pre-empty")).toBeNull();
    expect(screen.getByTestId("developer-pipe-hooks-post-empty")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-extension"), {
      target: { value: "Java/ext/A" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-name"), {
      target: { value: "Hook A" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-condition"), {
      target: { value: "TYPE == page" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-on-error"), {
      target: { value: HOOK_ON_ERROR_CONTINUE },
    });
    expect(last()?.pre[0]).toEqual({
      name: "Hook A",
      extensionRef: "Java/ext/A",
      parameters: [],
      condition: "TYPE == page",
      onError: HOOK_ON_ERROR_CONTINUE,
    });

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-param-add"));
    expect(screen.getByTestId("developer-pipe-hooks-pre-0-param-0")).toBeTruthy();
    expect(last()?.pre[0].parameters).toEqual([
      { name: "", value: "", source: "LITERAL", valueType: HOOK_TYPE_STRING },
    ]);
    const valueLabel = document.querySelector(
      'label[for="developer-pipe-hooks-pre-0-param-0-value"]',
    );
    expect(valueLabel?.textContent).toBe(DEV_MSG.PIPE_HOOKS_PARAM_VALUE);

    fireEvent.change(
      screen.getByTestId("developer-pipe-hooks-pre-0-param-0-name"),
      { target: { value: "p1" } },
    );
    fireEvent.change(
      screen.getByTestId("developer-pipe-hooks-pre-0-param-0-value"),
      { target: { value: "abc" } },
    );
    fireEvent.change(
      screen.getByTestId("developer-pipe-hooks-pre-0-param-0-source"),
      { target: { value: "REQUEST_PARAM" } },
    );
    expect(
      document.querySelector('label[for="developer-pipe-hooks-pre-0-param-0-value"]')
        ?.textContent,
    ).toBe(DEV_MSG.PIPE_HOOKS_SOURCE_NAME);
    fireEvent.change(
      screen.getByTestId("developer-pipe-hooks-pre-0-param-0-type"),
      { target: { value: HOOK_TYPE_NUMBER } },
    );
    expect(last()?.pre[0].parameters[0]).toEqual({
      name: "p1",
      value: "abc",
      source: "REQUEST_PARAM",
      valueType: HOOK_TYPE_NUMBER,
    });

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-param-0-remove"));
    expect(screen.queryByTestId("developer-pipe-hooks-pre-0-param-0")).toBeNull();
    expect(last()?.pre[0].parameters).toEqual([]);

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-add"));
    expect(last()?.post).toHaveLength(1);
    expect(last()?.pre).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-hooks-post-0")).toBeTruthy();
  });

  it("reorders hooks within a phase and removes hooks", () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        onChangeSpy={onChangeSpy}
        initial={{
          pre: [hook("A", "Java/a"), hook("B", "Java/b")],
          post: [hook("P", "Java/p")],
        }}
      />,
    );
    const last = () =>
      onChangeSpy.mock.calls[onChangeSpy.mock.calls.length - 1]?.[0] as
        | PipelineHooksDraft
        | undefined;

    expect(screen.getByTestId("developer-pipe-hooks-pre-0-up")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-hooks-pre-0-down")).not.toBeDisabled();
    expect(screen.getByTestId("developer-pipe-hooks-pre-1-down")).toBeDisabled();
    expect(
      (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
    ).toBe("Java/a");

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-down"));
    expect(last()?.pre.map((h) => h.name)).toEqual(["B", "A"]);
    expect(
      (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
    ).toBe("Java/b");

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-1-up"));
    expect(last()?.pre.map((h) => h.name)).toEqual(["A", "B"]);

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-1-remove"));
    expect(last()?.pre.map((h) => h.name)).toEqual(["A"]);
    expect(screen.queryByTestId("developer-pipe-hooks-pre-1")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-remove"));
    expect(last()?.pre).toEqual([]);
    expect(screen.getByTestId("developer-pipe-hooks-pre-empty")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-0-remove"));
    expect(last()?.post).toEqual([]);
    expect(screen.getByTestId("developer-pipe-hooks-post-empty")).toBeTruthy();
  });

  it("disables all controls and ignores actions when disabled", () => {
    const onSave = vi.fn();
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ pre: [hook("A", "Java/a")], post: [] }}
        disabled
        onSave={onSave}
        onChangeSpy={onChangeSpy}
      />,
    );
    for (const id of [
      "developer-pipe-hooks-pre-0-extension",
      "developer-pipe-hooks-pre-0-name",
      "developer-pipe-hooks-pre-0-condition",
      "developer-pipe-hooks-pre-0-on-error",
      "developer-pipe-hooks-pre-0-up",
      "developer-pipe-hooks-pre-0-down",
      "developer-pipe-hooks-pre-0-remove",
      "developer-pipe-hooks-pre-0-param-add",
      "developer-pipe-hooks-pre-add",
      "developer-pipe-hooks-post-add",
      "developer-pipe-hooks-save",
    ]) {
      expect(screen.getByTestId(id), id).toBeDisabled();
    }
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-param-add"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-add"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-remove"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the saving label and disables controls while busy", () => {
    const onSave = vi.fn();
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ pre: [hook("A", "Java/a")], post: [] }}
        busy
        onSave={onSave}
        onChangeSpy={onChangeSpy}
      />,
    );
    const save = screen.getByTestId("developer-pipe-hooks-save");
    expect(save.textContent).toBe(DEV_MSG.PIPE_HOOKS_SAVING);
    expect(save).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-hooks-pre-add")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-hooks-pre-0-extension")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-hooks-pre-0-remove")).toBeDisabled();
    fireEvent.click(save);
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-add"));
    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
