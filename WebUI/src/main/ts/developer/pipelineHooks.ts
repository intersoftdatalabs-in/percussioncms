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

import type {
  PipelineHook,
  PipelineHookParam,
  PipelineHooks,
} from "../api/developer/types";
import { DEV_MSG } from "./messages";

export const HOOK_ON_ERROR_FAIL = "FAIL";
export const HOOK_ON_ERROR_CONTINUE = "CONTINUE";
export const HOOK_SOURCE_LITERAL = "LITERAL";
export const HOOK_SOURCE_REQUEST_PARAM = "REQUEST_PARAM";
export const HOOK_SOURCE_USER_CONTEXT = "USER_CONTEXT";
export const HOOK_SOURCE_HEADER = "HEADER";
export const HOOK_SOURCE_COOKIE = "COOKIE";
export const HOOK_SOURCE_CMS_ITEM_STATUS = "CMS_ITEM_STATUS";
export const HOOK_TYPE_STRING = "STRING";
export const HOOK_TYPE_NUMBER = "NUMBER";
export const HOOK_TYPE_BOOLEAN = "BOOLEAN";
export const HOOK_TYPE_DATE = "DATE";

export const HOOK_ON_ERROR_OPTIONS = [
  HOOK_ON_ERROR_FAIL,
  HOOK_ON_ERROR_CONTINUE,
] as const;
export const HOOK_SOURCE_OPTIONS = [
  HOOK_SOURCE_LITERAL,
  HOOK_SOURCE_REQUEST_PARAM,
  HOOK_SOURCE_USER_CONTEXT,
  HOOK_SOURCE_HEADER,
  HOOK_SOURCE_COOKIE,
  HOOK_SOURCE_CMS_ITEM_STATUS,
] as const;
export const HOOK_TYPE_OPTIONS = [
  HOOK_TYPE_STRING,
  HOOK_TYPE_NUMBER,
  HOOK_TYPE_BOOLEAN,
  HOOK_TYPE_DATE,
] as const;

export interface PipelineHookParamDraft {
  name: string;
  value: string;
  source: string;
  valueType: string;
}

export interface PipelineHookDraft {
  name: string;
  extensionRef: string;
  parameters: PipelineHookParamDraft[];
  condition: string;
  onError: string;
}

export interface PipelineHooksDraft {
  pre: PipelineHookDraft[];
  post: PipelineHookDraft[];
}

const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const CMS_ITEM_STATUS_PATTERN = /^(?:CONTENTSTATUS|WORKFLOWAPPS|STATES)\.[A-Za-z_][A-Za-z0-9_.-]*$/i;

export function emptyHookParamDraft(): PipelineHookParamDraft {
  return {
    name: "",
    value: "",
    source: HOOK_SOURCE_LITERAL,
    valueType: HOOK_TYPE_STRING,
  };
}

export function emptyHookDraft(): PipelineHookDraft {
  return {
    name: "",
    extensionRef: "",
    parameters: [],
    condition: "",
    onError: HOOK_ON_ERROR_FAIL,
  };
}

export function cloneHookParamDraft(param: PipelineHookParamDraft): PipelineHookParamDraft {
  return {
    name: param.name || "",
    value: param.value || "",
    source: param.source || HOOK_SOURCE_LITERAL,
    valueType: param.valueType || HOOK_TYPE_STRING,
  };
}

export function cloneHookDraft(hook: PipelineHookDraft): PipelineHookDraft {
  return {
    name: hook.name || "",
    extensionRef: hook.extensionRef || "",
    parameters: (hook.parameters || []).map(cloneHookParamDraft),
    condition: hook.condition || "",
    onError: hook.onError || HOOK_ON_ERROR_FAIL,
  };
}

export function cloneHooksDraft(draft: PipelineHooksDraft): PipelineHooksDraft {
  return {
    pre: (draft.pre || []).map(cloneHookDraft),
    post: (draft.post || []).map(cloneHookDraft),
  };
}

function normalizedOption(
  raw: string | undefined,
  allowed: readonly string[],
  fallback: string,
): string {
  const value = (raw || "").trim().toUpperCase();
  return allowed.includes(value) ? value : fallback;
}

function draftFromWireParam(param: PipelineHookParam | null | undefined): PipelineHookParamDraft {
  return {
    name: typeof param?.name === "string" ? param.name : "",
    value: typeof param?.value === "string" ? param.value : "",
    source: normalizedOption(param?.source, HOOK_SOURCE_OPTIONS, HOOK_SOURCE_LITERAL),
    valueType: normalizedOption(param?.valueType, HOOK_TYPE_OPTIONS, HOOK_TYPE_STRING),
  };
}

function draftFromWireHook(hook: PipelineHook | null | undefined): PipelineHookDraft {
  const parameters = Array.isArray(hook?.parameters)
    ? hook.parameters.map(draftFromWireParam)
    : [];
  return {
    name: typeof hook?.name === "string" ? hook.name : "",
    extensionRef: typeof hook?.extensionRef === "string" ? hook.extensionRef : "",
    parameters,
    condition: typeof hook?.condition === "string" ? hook.condition : "",
    onError: normalizedOption(hook?.onError, HOOK_ON_ERROR_OPTIONS, HOOK_ON_ERROR_FAIL),
  };
}

/** Normalize GET/PUT hooks payload into ordered editable draft rows. */
export function hooksDraftFromWire(
  hooks: PipelineHooks | null | undefined,
): PipelineHooksDraft {
  return {
    pre: Array.isArray(hooks?.pre) ? hooks.pre.map(draftFromWireHook) : [],
    post: Array.isArray(hooks?.post) ? hooks.post.map(draftFromWireHook) : [],
  };
}

function wireParamFromDraft(param: PipelineHookParamDraft): PipelineHookParam {
  const source = normalizedOption(param.source, HOOK_SOURCE_OPTIONS, HOOK_SOURCE_LITERAL);
  const rawValue = param.value ?? "";
  return {
    name: (param.name || "").trim(),
    value: source === HOOK_SOURCE_LITERAL ? rawValue : rawValue.trim(),
    source,
    valueType: normalizedOption(param.valueType, HOOK_TYPE_OPTIONS, HOOK_TYPE_STRING),
  };
}

function wireHookFromDraft(hook: PipelineHookDraft): PipelineHook {
  const name = (hook.name || "").trim();
  const condition = (hook.condition || "").trim();
  return {
    ...(name ? { name } : {}),
    extensionRef: (hook.extensionRef || "").trim(),
    parameters: (hook.parameters || []).map(wireParamFromDraft),
    ...(condition ? { condition } : {}),
    onError: normalizedOption(hook.onError, HOOK_ON_ERROR_OPTIONS, HOOK_ON_ERROR_FAIL),
  };
}

/** Build the PUT /hooks body from editable draft rows. */
export function hooksWireFromDraft(draft: PipelineHooksDraft): PipelineHooks {
  return {
    pre: (draft.pre || []).map(wireHookFromDraft),
    post: (draft.post || []).map(wireHookFromDraft),
  };
}

function hookParamError(param: PipelineHookParamDraft, seenNames: Set<string>): string | null {
  const name = (param.name || "").trim();
  if (!name) {
    return DEV_MSG.PIPE_HOOKS_PARAM_NAME_REQUIRED;
  }
  if (seenNames.has(name)) {
    return DEV_MSG.PIPE_HOOKS_PARAM_DUPLICATE;
  }
  seenNames.add(name);
  const type = normalizedOption(param.valueType, HOOK_TYPE_OPTIONS, HOOK_TYPE_STRING);
  const source = normalizedOption(param.source, HOOK_SOURCE_OPTIONS, HOOK_SOURCE_LITERAL);
  const raw = param.value ?? "";
  if (source === HOOK_SOURCE_REQUEST_PARAM) {
    if (!raw.trim()) {
      return DEV_MSG.PIPE_HOOKS_PARAM_VALUE_REQUIRED;
    }
    return null;
  }
  if (source === HOOK_SOURCE_CMS_ITEM_STATUS) {
    if (!raw.trim()) {
      return DEV_MSG.PIPE_HOOKS_PARAM_VALUE_REQUIRED;
    }
    if (!CMS_ITEM_STATUS_PATTERN.test(raw.trim())) {
      return DEV_MSG.PIPE_HOOKS_PARAM_CMS_INVALID;
    }
    return null;
  }
  if (source !== HOOK_SOURCE_LITERAL) {
    if (!raw.trim()) {
      return DEV_MSG.PIPE_HOOKS_SOURCE_NAME_REQUIRED;
    }
    return null;
  }
  const trimmed = raw.trim();
  if (type === HOOK_TYPE_NUMBER && !NUMBER_PATTERN.test(trimmed)) {
    return DEV_MSG.PIPE_HOOKS_PARAM_NUMBER_INVALID;
  }
  if (
    type === HOOK_TYPE_BOOLEAN &&
    !["true", "false"].includes(trimmed.toLowerCase())
  ) {
    return DEV_MSG.PIPE_HOOKS_PARAM_BOOLEAN_INVALID;
  }
  if (type === HOOK_TYPE_DATE && !DATE_PATTERN.test(trimmed)) {
    return DEV_MSG.PIPE_HOOKS_PARAM_DATE_INVALID;
  }
  return null;
}

function hookListError(hooks: PipelineHookDraft[]): string | null {
  for (const hook of hooks || []) {
    if (!(hook.extensionRef || "").trim()) {
      return DEV_MSG.PIPE_HOOKS_REF_REQUIRED;
    }
    const seenNames = new Set<string>();
    for (const param of hook.parameters || []) {
      const err = hookParamError(param, seenNames);
      if (err) {
        return err;
      }
    }
  }
  return null;
}

/** Client validation mirroring server fail-closed rules; returns named error or null. */
export function clientHooksError(draft: PipelineHooksDraft): string | null {
  return hookListError(draft.pre) || hookListError(draft.post);
}

/** Return a new hooks draft with one hook replaced. */
export function replaceHookInDraft(
  draft: PipelineHooksDraft,
  phase: "pre" | "post",
  index: number,
  updated: PipelineHookDraft,
): PipelineHooksDraft {
  const list = phase === "pre" ? [...draft.pre] : [...draft.post];
  list[index] = updated;
  return phase === "pre"
    ? { ...draft, pre: list }
    : { ...draft, post: list };
}

/** Move one hook up or down in its phase list (ordered hooks). */
export function moveHookInDraft(
  draft: PipelineHooksDraft,
  phase: "pre" | "post",
  index: number,
  delta: -1 | 1,
): PipelineHooksDraft {
  const source = phase === "pre" ? [...draft.pre] : [...draft.post];
  const target = index + delta;
  if (target < 0 || target >= source.length) {
    return draft;
  }
  const [row] = source.splice(index, 1);
  source.splice(target, 0, row);
  return phase === "pre"
    ? { ...draft, pre: source }
    : { ...draft, post: source };
}
