/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  parseHttpTankEditorLines,
  resolveHttpTankSaveInputs,
  resolveSavedHttpTankState,
} from "../../../main/ts/developer/PipelineDetailPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

describe("resolveHttpTankSaveInputs", () => {
  it("rejects a blank resource name", () => {
    expect(resolveHttpTankSaveInputs("   ", "http://127.0.0.1/x", "HTTP")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_HTTP_RESOURCE_REQUIRED,
    });
  });

  it("rejects a blank URL", () => {
    expect(resolveHttpTankSaveInputs("contenteditor", "   ", "HTTP")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_HTTP_URL_REQUIRED,
    });
  });

  it("rejects a non-HTTP/REST adapter", () => {
    expect(resolveHttpTankSaveInputs("contenteditor", "http://127.0.0.1/x", "JDBC")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_HTTP_SAVE_ERROR,
    });
  });

  it("accepts HTTP and REST adapters case-insensitively", () => {
    expect(resolveHttpTankSaveInputs("contenteditor", "http://127.0.0.1/x", "http")).toEqual({
      ok: true,
      resource: "contenteditor",
      url: "http://127.0.0.1/x",
      adapterType: "http",
    });
    expect(resolveHttpTankSaveInputs("contenteditor", "http://127.0.0.1/x", " rest ")).toEqual({
      ok: true,
      resource: "contenteditor",
      url: "http://127.0.0.1/x",
      adapterType: "rest",
    });
  });

  it("trims inputs on the happy path", () => {
    expect(
      resolveHttpTankSaveInputs("  contenteditor ", "  http://127.0.0.1/x  ", "  HTTP  "),
    ).toEqual({
      ok: true,
      resource: "contenteditor",
      url: "http://127.0.0.1/x",
      adapterType: "HTTP",
    });
  });
});

describe("parseHttpTankEditorLines", () => {
  it("parses headers and params on the happy path", () => {
    expect(parseHttpTankEditorLines("X-Pipe-Test: yes", "status=OPEN")).toEqual({
      ok: true,
      httpHeaders: { "X-Pipe-Test": "yes" },
      httpParams: { status: "OPEN" },
    });
  });

  it("surfaces the headers error before parsing params", () => {
    const parsed = parseHttpTankEditorLines("no-separator-here", "also-broken");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toBe(DEV_MSG.PIPE_HTTP_SAVE_ERROR);
    }
  });

  it("surfaces the params error when headers parse", () => {
    const parsed = parseHttpTankEditorLines("X-Pipe-Test: yes", "no-separator-here");
    expect(parsed).toEqual({ ok: false, error: DEV_MSG.PIPE_HTTP_SAVE_ERROR });
  });

  it("treats blank editor text as an empty map", () => {
    expect(parseHttpTankEditorLines("  \n ", "")).toEqual({
      ok: true,
      httpHeaders: {},
      httpParams: {},
    });
  });
});

describe("resolveSavedHttpTankState", () => {
  const current = { httpUrl: "http://127.0.0.1/old", httpAdapter: "HTTP", httpMethod: "GET" };

  it("applies the saved echo and normalizes the method", () => {
    expect(
      resolveSavedHttpTankState(
        {
          adapterType: "REST",
          url: "http://127.0.0.1/new",
          httpMethod: "post",
          httpHeaders: { "X-Pipe-Test": "yes" },
          httpParams: { status: "OPEN" },
          responsePath: "  $.data.items  ",
        },
        current,
      ),
    ).toEqual({
      httpUrl: "http://127.0.0.1/new",
      httpAdapter: "REST",
      httpMethod: "POST",
      httpHeadersText: "X-Pipe-Test: yes",
      httpParamsText: "status= OPEN",
      responsePath: "$.data.items",
    });
  });

  it("keeps the pre-save editor value when the echo is absent", () => {
    expect(resolveSavedHttpTankState({}, current)).toEqual({
      httpUrl: "http://127.0.0.1/old",
      httpAdapter: "HTTP",
      httpMethod: "GET",
      httpHeadersText: "",
      httpParamsText: "",
      responsePath: "",
    });
  });

  it("defaults a blank echoed method to GET", () => {
    expect(resolveSavedHttpTankState({ httpMethod: "  " }, current).httpMethod).toBe("GET");
  });
});
