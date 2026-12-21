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

import { describe, expect, it, vi } from "vitest";
import type {
  PipelineFilterGroup,
  PipelineMapper,
  PipelineSecuritySettings,
} from "../../../main/ts/api/developer/types";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { defaultNestedFilterGroup } from "../../../main/ts/developer/pipelineFilterGroup";
import type { PipelineHooksDraft } from "../../../main/ts/developer/pipelineHooks";
import {
  applyDatasourceTestOutcome,
  applyIfPresent,
  canStartSectionSave,
  datasourceSavedId,
  guessMapperPayload,
  hooksSnapshotPatch,
  mapperGuessDoneNotice,
  mergeDraftSnapshot,
  orUndefined,
  prepareDatasourceSave,
  prepareFilterGroupSave,
  prepareHooksSave,
  prepareMapperGuess,
  prepareMapperSave,
  prepareResourceSave,
  prepareSecuritySaveBody,
  prepareWebhookHooksSave,
  runHttpTargetCheck,
  runSectionAction,
  runSectionSave,
  savedConnectionNotice,
} from "../../../main/ts/developer/pipelineSectionSave";

/**
 * Characterization tests for the PipelineDetailPanel section-save helpers
 * (#8703): pins the guard/validation/results plus the inflight, stale-selection,
 * conflict, IR-refresh, and draft-snapshot ordering the inline handlers had.
 */

function makeSetters() {
  return {
    setError: vi.fn<(message: string | null) => void>(),
    setNotice: vi.fn<(message: string | null) => void>(),
  };
}

describe("section save guards and input preparation", () => {
  it("canStartSectionSave requires a loaded detail and no inflight request", () => {
    expect(canStartSectionSave({}, { current: false })).toBe(true);
    expect(canStartSectionSave(null, { current: false })).toBe(false);
    expect(canStartSectionSave(undefined, { current: false })).toBe(false);
    expect(canStartSectionSave({}, { current: true })).toBe(false);
  });

  it("prepareResourceSave silently skips when busy and reports a blank resource", () => {
    const setters = makeSetters();
    const detail = { name: "app" };
    expect(
      prepareResourceSave({
        detail,
        inflight: { current: true },
        resourceInput: "res",
        requiredMessage: "resource required",
        ...setters,
      }),
    ).toBeNull();
    expect(setters.setError).not.toHaveBeenCalled();
    expect(setters.setNotice).not.toHaveBeenCalled();

    expect(
      prepareResourceSave({
        detail,
        inflight: { current: false },
        resourceInput: "  ",
        requiredMessage: "resource required",
        ...setters,
      }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenCalledWith("resource required");
    expect(setters.setNotice).toHaveBeenCalledWith(null);

    expect(
      prepareResourceSave({
        detail,
        inflight: { current: false },
        resourceInput: " contenteditor ",
        requiredMessage: "resource required",
        ...setters,
      }),
    ).toBe("contenteditor");
  });

  it("prepareDatasourceSave validates resource then datasource id", () => {
    const setters = makeSetters();
    const detail = {};
    expect(
      prepareDatasourceSave({
        detail,
        inflight: { current: false },
        resourceInput: "",
        dsIdInput: "cms",
        requiredMessage: "resource msg",
        idMessage: "id msg",
        ...setters,
      }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("resource msg");
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(
      prepareDatasourceSave({
        detail,
        inflight: { current: false },
        resourceInput: "res",
        dsIdInput: "  ",
        requiredMessage: "resource msg",
        idMessage: "id msg",
        ...setters,
      }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("id msg");
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(
      prepareDatasourceSave({
        detail,
        inflight: { current: false },
        resourceInput: " res ",
        dsIdInput: " cms ",
        requiredMessage: "resource msg",
        idMessage: "id msg",
        ...setters,
      }),
    ).toEqual({ resource: "res", id: "cms" });

    expect(
      prepareDatasourceSave({
        detail: null,
        inflight: { current: false },
        resourceInput: "",
        dsIdInput: "",
        requiredMessage: "resource msg",
        idMessage: "id msg",
        ...setters,
      }),
    ).toBeNull();
  });

  it("prepareWebhookHooksSave requires resource and at least one URL", () => {
    const setters = makeSetters();
    const base = {
      detail: {},
      inflight: { current: false },
      resourceInput: "res",
      requiredMessage: "resource msg",
      urlMessage: "url msg",
      ...setters,
    };
    expect(
      prepareWebhookHooksSave({ ...base, preUrlInput: "  ", postUrlInput: " " }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("url msg");
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(
      prepareWebhookHooksSave({
        ...base,
        preUrlInput: " http://pre ",
        postUrlInput: " ",
      }),
    ).toEqual({ resource: "res", preUrl: "http://pre", postUrl: "" });

    expect(
      prepareWebhookHooksSave({
        ...base,
        preUrlInput: "",
        postUrlInput: " http://post ",
      }),
    ).toEqual({ resource: "res", preUrl: "", postUrl: "http://post" });
  });

  it("prepareHooksSave validates hooks content and returns the trimmed resource", () => {
    const setters = makeSetters();
    const invalidDraft: PipelineHooksDraft = {
      pre: [
        {
          name: "hook",
          extensionRef: "",
          parameters: [],
          condition: "",
          onError: "",
        },
      ],
      post: [],
    };
    expect(
      prepareHooksSave({
        detail: {},
        inflight: { current: false },
        resourceInput: "res",
        draft: invalidDraft,
        requiredMessage: "resource msg",
        ...setters,
      }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith(DEV_MSG.PIPE_HOOKS_REF_REQUIRED);
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(
      prepareHooksSave({
        detail: {},
        inflight: { current: false },
        resourceInput: " res ",
        draft: { pre: [], post: [] },
        requiredMessage: "resource msg",
        ...setters,
      }),
    ).toBe("res");
  });

  it("prepareFilterGroupSave reports client errors and thrown validators via the save error", () => {
    const setters = makeSetters();
    const base = {
      detail: {},
      inflight: { current: false },
      resourceInput: "res",
      requiredMessage: "resource msg",
      saveErrorMessage: "save error",
      ...setters,
    };
    const invalidGroup = {
      type: "GROUP",
      op: "AND",
      children: [],
    } as unknown as PipelineFilterGroup;
    expect(prepareFilterGroupSave({ ...base, group: invalidGroup })).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith(
      "Filter group must have at least one child",
    );
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    const throwingGroup = {
      get type(): string {
        throw new Error("malformed");
      },
    } as unknown as PipelineFilterGroup;
    expect(prepareFilterGroupSave({ ...base, group: throwingGroup })).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("save error");
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(prepareFilterGroupSave({ ...base, group: defaultNestedFilterGroup() })).toBe("res");
  });

  it("prepareMapperSave validates mapper rows and returns the resource", () => {
    const setters = makeSetters();
    const base = {
      detail: {},
      inflight: { current: false },
      resourceInput: " res ",
      requiredMessage: "resource msg",
      ...setters,
    };
    expect(
      prepareMapperSave({ ...base, rows: [{ documentField: "", backend: "sku" }] }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith(DEV_MSG.PIPE_MAPPER_ROW_REQUIRED);
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);
    expect(prepareMapperSave({ ...base, rows: [] })).toBe("res");
  });

  it("prepareMapperGuess resolves the app name fallback", () => {
    const setters = makeSetters();
    const base = {
      inflight: { current: false },
      resourceInput: "res",
      appNameFallback: "fallback",
      requiredMessage: "resource msg",
      ...setters,
    };
    expect(prepareMapperGuess({ ...base, detail: null })).toBeNull();
    expect(
      prepareMapperGuess({ ...base, detail: {}, resourceInput: " " }),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("resource msg");
    expect(prepareMapperGuess({ ...base, detail: { name: "named" } })).toEqual({
      appName: "named",
      resource: "res",
    });
    expect(prepareMapperGuess({ ...base, detail: { name: "  " } })).toEqual({
      appName: "  ",
      resource: "res",
    });
    expect(prepareMapperGuess({ ...base, detail: {} })).toEqual({
      appName: "fallback",
      resource: "res",
    });
  });

  it("guessMapperPayload omits blank fields and mapperGuessDoneNotice counts mappings", () => {
    expect(guessMapperPayload([])).toEqual({});
    expect(guessMapperPayload(["sku", "name"])).toEqual({
      documentFields: ["sku", "name"],
    });
    expect(mapperGuessDoneNotice(null)).toBe(`${DEV_MSG.PIPE_MAPPER_GUESS_DONE} (0)`);
    const mapped = {
      mappings: [{ documentField: "a", backend: "b" }, { documentField: "c", backend: "d" }],
    } as PipelineMapper;
    expect(mapperGuessDoneNotice(mapped)).toBe(`${DEV_MSG.PIPE_MAPPER_GUESS_DONE} (2)`);
  });

  it("prepareSecuritySaveBody gates detail/busy then surfaces validation errors", () => {
    const setters = makeSetters();
    const body = { acl: [], notifierRecipients: [] } as PipelineSecuritySettings;
    expect(
      prepareSecuritySaveBody({}, { current: true }, { body }, setters.setError, setters.setNotice),
    ).toBeNull();
    expect(setters.setError).not.toHaveBeenCalled();
    expect(
      prepareSecuritySaveBody(null, { current: false }, { body }, setters.setError, setters.setNotice),
    ).toBeNull();

    expect(
      prepareSecuritySaveBody(
        {},
        { current: false },
        { error: "bad security" },
        setters.setError,
        setters.setNotice,
      ),
    ).toBeNull();
    expect(setters.setError).toHaveBeenLastCalledWith("bad security");
    expect(setters.setNotice).toHaveBeenLastCalledWith(null);

    expect(
      prepareSecuritySaveBody({}, { current: false }, { body }, setters.setError, setters.setNotice),
    ).toBe(body);
  });
});

describe("section save result helpers", () => {
  it("savedConnectionNotice keeps nonblank messages and falls back otherwise", () => {
    expect(savedConnectionNotice(" connected ", "fallback")).toBe(" connected ");
    expect(savedConnectionNotice("", "fallback")).toBe("fallback");
    expect(savedConnectionNotice("   ", "fallback")).toBe("fallback");
    expect(savedConnectionNotice(null, "fallback")).toBe("fallback");
    expect(savedConnectionNotice(undefined, "fallback")).toBe("fallback");
  });

  it("datasourceSavedId, orUndefined, and applyIfPresent mirror truthiness", () => {
    expect(datasourceSavedId("saved", "current")).toBe("saved");
    expect(datasourceSavedId("", "current")).toBe("current");
    expect(datasourceSavedId(undefined, "current")).toBe("current");
    expect(orUndefined("http://x")).toBe("http://x");
    expect(orUndefined("")).toBeUndefined();
    const apply = vi.fn();
    applyIfPresent("value", apply);
    applyIfPresent("", apply);
    applyIfPresent(undefined, apply);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith("value");
  });

  it("applyDatasourceTestOutcome routes notice or error with the saved message precedence", () => {
    const setNotice = vi.fn();
    const setError = vi.fn();
    const messages = { ok: "test ok", failed: "test failed" };

    applyDatasourceTestOutcome(
      { connectionOk: true, connectionMessage: "  live message  " },
      setNotice,
      setError,
      messages,
    );
    expect(setNotice).toHaveBeenLastCalledWith("  live message  ");
    expect(setError).not.toHaveBeenCalled();

    applyDatasourceTestOutcome({ connectionOk: true, connectionMessage: " " }, setNotice, setError, messages);
    expect(setNotice).toHaveBeenLastCalledWith("test ok");

    applyDatasourceTestOutcome(
      { connectionOk: false, connectionMessage: "" },
      setNotice,
      setError,
      messages,
    );
    expect(setError).toHaveBeenLastCalledWith("test failed");

    applyDatasourceTestOutcome(
      { connectionOk: false, connectionMessage: " refused " },
      setNotice,
      setError,
      messages,
    );
    expect(setError).toHaveBeenLastCalledWith(" refused ");
  });

  it("hooksSnapshotPatch deep-clones hooks so snapshot edits do not mutate live state", () => {
    const draft: PipelineHooksDraft = {
      pre: [
        {
          name: "pre",
          extensionRef: "ext",
          parameters: [{ name: "p", value: "v", source: "LITERAL", valueType: "STRING" }],
          condition: "",
          onError: "FAIL",
        },
      ],
      post: [],
    };
    const patch = hooksSnapshotPatch(draft);
    expect(patch).toEqual({ hooksPre: draft.pre, hooksPost: draft.post });
    expect(patch.hooksPre).not.toBe(draft.pre);
    expect(patch.hooksPre[0]).not.toBe(draft.pre[0]);
    expect(patch.hooksPre[0].parameters).not.toBe(draft.pre[0].parameters);
  });

  it("mergeDraftSnapshot skips missing refs and only runs patch factories when present", () => {
    const nullRef: { current: { value: string } | null } = { current: null };
    const factory = vi.fn(() => ({ value: "new" }));
    mergeDraftSnapshot(nullRef, factory);
    expect(nullRef.current).toBeNull();
    expect(factory).not.toHaveBeenCalled();

    const ref = { current: { value: "old", other: "keep" } };
    mergeDraftSnapshot(ref, { value: "patched" });
    expect(ref.current).toEqual({ value: "patched", other: "keep" });

    mergeDraftSnapshot(ref, factory);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(ref.current).toEqual({ value: "new", other: "keep" });
  });
});

describe("runSectionSave", () => {
  function baseContext(overrides: Record<string, unknown> = {}) {
    const log: string[] = [];
    const inflight = { current: false };
    let currentGen = 1;
    const setters = {
      setBusy: vi.fn((busy: boolean) => log.push(`busy:${busy}`)),
      setError: vi.fn((message: string | null) => log.push(`error:${message}`)),
      setNotice: vi.fn((message: string | null) => log.push(`notice:${message}`)),
    };
    const ctx = {
      gen: 1,
      isCurrent: (gen: number) => gen === currentGen,
      inflight,
      ...setters,
      persist: vi.fn(async () => {
        log.push("persist");
        return { id: "saved" };
      }),
      onSaved: vi.fn(async (saved: { id: string }) => {
        log.push(`saved:${saved.id}`);
      }),
      errorMessage: vi.fn((err: unknown) => `err:${String(err)}`),
      conflict: vi.fn(() => log.push("conflict")),
      refreshIr: vi.fn(async () => {
        log.push(`refresh:inflight=${inflight.current}`);
      }),
      ...overrides,
    };
    return {
      ctx,
      log,
      inflight,
      setters,
      setCurrentGen: (gen: number) => {
        currentGen = gen;
      },
    };
  }

  it("resets busy/error/notice, persists, applies, refreshes, then settles", async () => {
    const { ctx, log, inflight } = baseContext();
    const ok = await runSectionSave(ctx);
    expect(ok).toBe(true);
    expect(log).toEqual([
      "busy:true",
      "error:null",
      "notice:null",
      "persist",
      "saved:saved",
      "refresh:inflight=true",
      "busy:false",
    ]);
    expect(inflight.current).toBe(false);
  });

  it("returns false without applying saved state or refreshing when selection moved", async () => {
    const { ctx, inflight, setCurrentGen } = baseContext();
    ctx.persist.mockImplementation(async () => {
      setCurrentGen(2);
      return { id: "stale" };
    });
    const ok = await runSectionSave(ctx);
    expect(ok).toBe(false);
    expect(ctx.onSaved).not.toHaveBeenCalled();
    expect(ctx.refreshIr).not.toHaveBeenCalled();
    expect(inflight.current).toBe(true);
  });

  it("maps failures through conflict and errorMessage, skips suppressed conflicts", async () => {
    const failure = new Error("boom");
    const { ctx, log, inflight } = baseContext({
      persist: vi.fn(async () => {
        throw failure;
      }),
    });
    const ok = await runSectionSave(ctx);
    expect(ok).toBe(false);
    expect(ctx.conflict).toHaveBeenCalledWith(failure);
    expect(ctx.setError).toHaveBeenLastCalledWith("err:Error: boom");
    expect(log).toContain("conflict");
    expect(inflight.current).toBe(false);

    const skipped = baseContext({
      persist: vi.fn(async () => {
        throw failure;
      }),
      skipConflictWhen: (err: unknown) => err === failure,
    });
    expect(await runSectionSave(skipped.ctx)).toBe(false);
    expect(skipped.ctx.conflict).not.toHaveBeenCalled();
    expect(skipped.ctx.setError).toHaveBeenLastCalledWith("err:Error: boom");
  });

  it("skips errors and state updates when selection moved before the catch", async () => {
    const { ctx, setCurrentGen, inflight } = baseContext({
      persist: vi.fn(async () => {
        setCurrentGen(2);
        throw new Error("late failure");
      }),
    });
    expect(await runSectionSave(ctx)).toBe(false);
    expect(ctx.conflict).not.toHaveBeenCalled();
    expect(ctx.setError).not.toHaveBeenCalledWith("err:Error: late failure");
    expect(inflight.current).toBe(true);
  });

  it("honors skipIrRefresh and refreshAfterSettle ordering", async () => {
    const skipped = baseContext({ skipIrRefresh: true });
    expect(await runSectionSave(skipped.ctx)).toBe(true);
    expect(skipped.ctx.refreshIr).not.toHaveBeenCalled();

    const settled = baseContext({ refreshAfterSettle: true });
    const ok = await runSectionSave(settled.ctx);
    expect(ok).toBe(true);
    expect(settled.log.slice(-2)).toEqual(["busy:false", "refresh:inflight=false"]);

    const failed = baseContext({
      refreshAfterSettle: true,
      persist: vi.fn(async () => {
        throw new Error("nope");
      }),
    });
    expect(await runSectionSave(failed.ctx)).toBe(false);
    expect(failed.ctx.refreshIr).not.toHaveBeenCalled();
  });
});

describe("runSectionAction", () => {
  it("runs void actions with inflight, success, refresh, and settle handling", async () => {
    const inflight = { current: false };
    const setBusy = vi.fn();
    const setError = vi.fn();
    const setNotice = vi.fn();
    const onSuccess = vi.fn();
    const refreshIr = vi.fn(async () => undefined);
    await runSectionAction({
      gen: 3,
      isCurrent: (gen) => gen === 3,
      inflight,
      setBusy,
      setError,
      setNotice,
      perform: async () => "result",
      onSuccess,
      refreshIr,
      errorMessage: () => "err",
    });
    expect(onSuccess).toHaveBeenCalledWith("result");
    expect(refreshIr).toHaveBeenCalledTimes(1);
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
    expect(inflight.current).toBe(false);
  });

  it("reports failures and skips success/refresh on stale selection", async () => {
    const inflight = { current: false };
    const setBusy = vi.fn();
    const setError = vi.fn();
    const setNotice = vi.fn();
    const conflict = vi.fn();
    await runSectionAction({
      gen: 1,
      isCurrent: () => true,
      inflight,
      setBusy,
      setError,
      setNotice,
      perform: async () => {
        throw new Error("fail");
      },
      onSuccess: vi.fn(),
      conflict,
      errorMessage: () => "mapped",
    });
    expect(conflict).toHaveBeenCalledTimes(1);
    expect(setError).toHaveBeenLastCalledWith("mapped");
    expect(inflight.current).toBe(false);

    const staleInflight = { current: false };
    const staleSuccess = vi.fn();
    const staleRefresh = vi.fn(async () => undefined);
    await runSectionAction({
      gen: 1,
      isCurrent: () => false,
      inflight: staleInflight,
      setBusy: vi.fn(),
      setError: vi.fn(),
      setNotice: vi.fn(),
      perform: async () => "x",
      onSuccess: staleSuccess,
      refreshIr: staleRefresh,
      errorMessage: () => "err",
    });
    expect(staleSuccess).not.toHaveBeenCalled();
    expect(staleRefresh).not.toHaveBeenCalled();
    expect(staleInflight.current).toBe(true);
  });
});

describe("runHttpTargetCheck", () => {
  it("skips while busy or with a blank target", async () => {
    const fetchDiagnostics = vi.fn();
    const ctx = {
      gen: 1,
      isCurrent: () => true,
      busy: true,
      target: "http://target",
      seqRef: { current: 4 },
      setBusy: vi.fn(),
      setError: vi.fn(),
      setDiagnostics: vi.fn(),
      fetchDiagnostics,
      errorMessage: () => "err",
    };
    await runHttpTargetCheck(ctx);
    expect(fetchDiagnostics).not.toHaveBeenCalled();
    expect(ctx.seqRef.current).toBe(4);

    await runHttpTargetCheck({ ...ctx, busy: false, target: "  " });
    expect(fetchDiagnostics).not.toHaveBeenCalled();
    expect(ctx.seqRef.current).toBe(4);
  });

  it("applies diagnostics and toggles busy for the current request", async () => {
    const seqRef = { current: 0 };
    const setBusy = vi.fn();
    const setError = vi.fn();
    const setDiagnostics = vi.fn();
    const result = { configured: true };
    await runHttpTargetCheck({
      gen: 2,
      isCurrent: (gen) => gen === 2,
      busy: false,
      target: " http://target ",
      seqRef,
      setBusy,
      setError,
      setDiagnostics,
      fetchDiagnostics: vi.fn(async () => result),
      errorMessage: () => "err",
    });
    expect(seqRef.current).toBe(1);
    expect(setError).toHaveBeenCalledWith(null);
    expect(setDiagnostics).toHaveBeenCalledWith(result);
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("drops stale responses by sequence and reports current failures", async () => {
    const seqRef = { current: 0 };
    const setBusy = vi.fn();
    const setDiagnostics = vi.fn();
    const setError = vi.fn();
    await runHttpTargetCheck({
      gen: 1,
      isCurrent: () => true,
      busy: false,
      target: "http://old",
      seqRef,
      setBusy,
      setError,
      setDiagnostics,
      fetchDiagnostics: vi.fn(async () => {
        seqRef.current += 1;
        return { stale: true };
      }),
      errorMessage: () => "err",
    });
    expect(setDiagnostics).not.toHaveBeenCalled();
    expect(setBusy.mock.calls).toEqual([[true]]);

    const errorSeq = { current: 0 };
    const errorBusy = vi.fn();
    await runHttpTargetCheck({
      gen: 1,
      isCurrent: () => true,
      busy: false,
      target: "http://target",
      seqRef: errorSeq,
      setBusy: errorBusy,
      setError,
      setDiagnostics: vi.fn(),
      fetchDiagnostics: vi.fn(async () => {
        throw new Error("offline");
      }),
      errorMessage: () => "mapped error",
    });
    expect(setError).toHaveBeenLastCalledWith("mapped error");
    expect(errorBusy.mock.calls).toEqual([[true], [false]]);
  });
});
