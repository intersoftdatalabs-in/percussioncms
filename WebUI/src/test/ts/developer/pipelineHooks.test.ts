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

import { describe, expect, it } from "vitest";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  clientHooksError,
  cloneHooksDraft,
  emptyHookDraft,
  emptyHookParamDraft,
  hooksDraftFromWire,
  hooksWireFromDraft,
  moveHookInDraft,
  replaceHookInDraft,
} from "../../../main/ts/developer/pipelineHooks";

describe("pipelineHooks helpers", () => {
  it("normalizes wire hooks into drafts with defaults", () => {
    const draft = hooksDraftFromWire({
      pre: [
        {
          extensionRef: "builtin/pipeline/sys_setRequestParam",
          parameters: [{ name: "flag", value: "yes" }],
        },
      ],
      post: [{ extensionRef: "builtin/pipeline/sys_markResult", onError: "continue" }],
    });
    expect(draft.pre[0].onError).toBe("FAIL");
    expect(draft.pre[0].parameters[0]).toEqual({
      name: "flag",
      value: "yes",
      source: "LITERAL",
      valueType: "STRING",
    });
    expect(draft.post[0].onError).toBe("CONTINUE");
    expect(draft.post[0].parameters).toEqual([]);
  });

  it("serializes drafts to trimmed wire hooks preserving order", () => {
    const wire = hooksWireFromDraft({
      pre: [
        {
          name: "  first ",
          extensionRef: " builtin/pipeline/sys_setRequestParam ",
          condition: " TYPE == locale ",
          onError: "CONTINUE",
          parameters: [
            { name: " mode ", value: " run ", source: "LITERAL", valueType: "STRING" },
            { name: " copy", value: " flag ", source: "REQUEST_PARAM", valueType: "STRING" },
          ],
        },
      ],
      post: [
        {
          name: "  ",
          extensionRef: "builtin/pipeline/sys_markResult",
          condition: " ",
          onError: "FAIL",
          parameters: [],
        },
      ],
    });
    expect(wire).toEqual({
      pre: [
        {
          name: "first",
          extensionRef: "builtin/pipeline/sys_setRequestParam",
          condition: "TYPE == locale",
          onError: "CONTINUE",
          parameters: [
            { name: "mode", value: " run ", source: "LITERAL", valueType: "STRING" },
            { name: "copy", value: "flag", source: "REQUEST_PARAM", valueType: "STRING" },
          ],
        },
      ],
      post: [
        {
          extensionRef: "builtin/pipeline/sys_markResult",
          onError: "FAIL",
          parameters: [],
        },
      ],
    });
  });

  it("client validation fail-closes blank refs, duplicate/invalid params", () => {
    expect(clientHooksError({ pre: [emptyHookDraft()], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_REF_REQUIRED,
    );
    const hook = emptyHookDraft();
    hook.extensionRef = "builtin/pipeline/sys_setRequestParam";
    expect(clientHooksError({ pre: [hook], post: [] })).toBeNull();
    hook.parameters = [emptyHookParamDraft()];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_NAME_REQUIRED,
    );
    hook.parameters = [
      { name: "n", value: "1", source: "LITERAL", valueType: "NUMBER" },
      { name: "n", value: "2", source: "LITERAL", valueType: "NUMBER" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_DUPLICATE,
    );
    hook.parameters = [
      { name: "n", value: "abc", source: "LITERAL", valueType: "NUMBER" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_NUMBER_INVALID,
    );
    hook.parameters = [
      { name: "b", value: "mayb", source: "LITERAL", valueType: "BOOLEAN" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_BOOLEAN_INVALID,
    );
    hook.parameters = [
      { name: "r", value: " ", source: "REQUEST_PARAM", valueType: "STRING" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_VALUE_REQUIRED,
    );
  });

  it("serializes and validates Value-system sources and DATE values (#8552)", () => {
    const wire = hooksWireFromDraft({
      pre: [
        {
          name: "stamp",
          extensionRef: "builtin/pipeline/sys_setRequestParam",
          condition: "user.roles contains Admin",
          onError: "FAIL",
          parameters: [
            { name: "createdBy", value: " name ", source: "USER_CONTEXT", valueType: "STRING" },
            { name: "role", value: " X-QA-Role ", source: "HEADER", valueType: "STRING" },
            { name: "qa", value: " perc_qa ", source: "COOKIE", valueType: "STRING" },
            {
              name: "state",
              value: " CONTENTSTATUS.STATEID ",
              source: "CMS_ITEM_STATUS",
              valueType: "STRING",
            },
            { name: "at", value: "2026-01-15T10:30:00Z", source: "LITERAL", valueType: "DATE" },
          ],
        },
      ],
      post: [],
    });
    expect(wire.pre[0].parameters).toEqual([
      { name: "createdBy", value: "name", source: "USER_CONTEXT", valueType: "STRING" },
      { name: "role", value: "X-QA-Role", source: "HEADER", valueType: "STRING" },
      { name: "qa", value: "perc_qa", source: "COOKIE", valueType: "STRING" },
      { name: "state", value: "CONTENTSTATUS.STATEID", source: "CMS_ITEM_STATUS", valueType: "STRING" },
      { name: "at", value: "2026-01-15T10:30:00Z", source: "LITERAL", valueType: "DATE" },
    ]);

    const hook = emptyHookDraft();
    hook.extensionRef = "builtin/pipeline/sys_markResult";
    hook.parameters = [
      { name: "when", value: "not-a-date", source: "LITERAL", valueType: "DATE" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_DATE_INVALID,
    );
    hook.parameters = [
      { name: "state", value: "BOGUS.COLUMN", source: "CMS_ITEM_STATUS", valueType: "STRING" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_PARAM_CMS_INVALID,
    );
    hook.parameters = [
      { name: "role", value: " ", source: "HEADER", valueType: "STRING" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBe(
      DEV_MSG.PIPE_HOOKS_SOURCE_NAME_REQUIRED,
    );
    hook.parameters = [
      { name: "role", value: "X-QA-Role", source: "HEADER", valueType: "STRING" },
    ];
    expect(clientHooksError({ pre: [hook], post: [] })).toBeNull();
  });

  it("moves, replaces, and clones hook drafts without mutating input", () => {
    const draft = {
      pre: [
        { ...emptyHookDraft(), extensionRef: "one" },
        { ...emptyHookDraft(), extensionRef: "two" },
      ],
      post: [],
    };
    const moved = moveHookInDraft(draft, "pre", 1, -1);
    expect(moved.pre.map((h) => h.extensionRef)).toEqual(["two", "one"]);
    expect(draft.pre.map((h) => h.extensionRef)).toEqual(["one", "two"]);
    expect(moveHookInDraft(draft, "pre", 0, -1)).toBe(draft);
    const replaced = replaceHookInDraft(draft, "pre", 0, {
      ...draft.pre[0],
      extensionRef: "updated",
    });
    expect(replaced.pre[0].extensionRef).toBe("updated");
    const clone = cloneHooksDraft(moved);
    clone.pre[0].extensionRef = "changed";
    expect(moved.pre[0].extensionRef).toBe("two");
  });
});
