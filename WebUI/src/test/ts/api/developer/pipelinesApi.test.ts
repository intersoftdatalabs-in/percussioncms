/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import {
  wrapPipelineSqlBackendTankForWire,
  unwrapPipelineSqlBackendTank,
  putSqlBackendTank,
  wrapPipelineSelectorForWire,
  unwrapPipelineSelector,
  putSelector,
  wrapPipelinePageDataTankForWire,
  unwrapPipelinePageDataTank,
  putPageTank,
  listPipelineSchemas,
  unwrapPipelineSchemaCatalog,
  executeResource,
  getApplicationDetail,
  getApplicationValidation,
  startApplication,
  stopApplication,
  getPipelineIr,
  getPipelineOpenApi,
  openApiDownloadFilename,
  publishPipelineOpenApi,
  unwrapApplicationDetail,
  jacksonSingularAsList,
  unwrapPipelineIrDocument,
  unwrapApplicationValidationResult,
  unwrapPipelineExecuteResult,
  withoutStalePipelineLifecycleGap,
  wrapPipelineExecuteRequestForWire,
  wrapPipelineHttpBackendTankForWire,
  unwrapPipelineHttpBackendTank,
  putHttpBackendTank,
  wrapPipelineTestInvokeRequestForWire,
  unwrapPipelineTestInvokeResult,
  testInvokeResource,
  wrapPipelineDatasourceBackendForWire,
  unwrapPipelineDatasourceBackend,
  putDatasourceBackend,
  deleteDatasourceBackend,
  testDatasourceBackendConnection,
  wrapPipelineWebhookHooksForWire,
  unwrapPipelineWebhookHooks,
  putWebhookHooks,
  wrapPipelineHooksForWire,
  unwrapPipelineHooks,
  getHooks,
  putHooks,
  wrapPipelineFilterGroupForWire,
  unwrapPipelineFilterGroup,
  putFilterGroup,
  wrapPipelineMapperForWire,
  unwrapPipelineMapper,
  putMapper,
  wrapPipelineUpdaterForWire,
  unwrapPipelineUpdater,
  putUpdater,
  guessPipelineMapper,
  copyPipelineResource,
  createPipelineResourceFromTable,
  wrapPipelineTransactionModeForWire,
  unwrapPipelineTransactionMode,
  putTransactionMode,
  wrapPipelineBinaryResourceForWire,
  unwrapPipelineBinaryResource,
  putBinaryResource,
  retrieveBinaryResource,
  wrapPipelineResultPageForWire,
  unwrapPipelineResultPage,
  putResultPage,
  normalizeStylesheetUriInput,
  wrapPipelineTracingSettingsForWire,
  unwrapPipelineTracingSettings,
  unwrapPipelineRequestTrace,
  unwrapPipelinePager,
  getPager,
  putTracing,
  getSecurity,
  putSecurity,
  wrapPipelineSecuritySettingsForWire,
  unwrapPipelineSecuritySettings,
  getLastTrace,
  deletePipelineApplication,
  setApplicationEnabled,
  withoutStalePipelineEnabledGap,
  withoutStalePipelineBundleGap,
  wrapPipelineEnabledStateForWire,
} from "../../../../main/ts/api/developer/pipelinesApi";
import { PATHS } from "../../../../main/ts/api/paths";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pipelinesApi Slice B lifecycle", () => {
  it("withoutStalePipelineLifecycleGap drops start/stop unsupported strings", () => {
    expect(
      withoutStalePipelineLifecycleGap([
        "Start / stop / enable application not supported via this API",
        "Pipe IR / SQL mapper / resource tanks not exposed (Pipelines Slice A+)",
        "Enable / disable application not supported via this API",
      ]),
    ).toEqual([
      "Pipe IR / SQL mapper / resource tanks not exposed (Pipelines Slice A+)",
      "Enable / disable application not supported via this API",
    ]);
  });

  it("jacksonSingularAsList promotes a single Jackson child object (#4384)", () => {
    expect(jacksonSingularAsList(null)).toEqual([]);
    expect(jacksonSingularAsList([{ name: "a" }, { name: "b" }])).toEqual([
      { name: "a" },
      { name: "b" },
    ]);
    expect(jacksonSingularAsList({ name: "Dataset3850", kind: "DATASET" })).toEqual([
      { name: "Dataset3850", kind: "DATASET" },
    ]);
  });

  it("unwrapApplicationDetail flattens ApplicationDetail root and strips stale gaps", () => {
    const detail = unwrapApplicationDetail({
      ApplicationDetail: {
        name: "sys_cmpDocuments",
        active: true,
        designGaps: ["Start / stop / enable application not supported via this API"],
      },
    });
    expect(detail.name).toBe("sys_cmpDocuments");
    expect(detail.active).toBe(true);
    expect(detail.designGaps).toEqual([]);
    expect(detail.dataSets).toEqual([]);
  });

  it("unwrapApplicationDetail promotes a singular dataSets object (#4384)", () => {
    const detail = unwrapApplicationDetail({
      ApplicationDetail: {
        name: "sys_cmpCaLeftnav",
        dataSets: { name: "Dataset3850", kind: "DATASET", requestPage: "leftnav" },
      },
    });
    expect(detail.dataSets).toEqual([
      { name: "Dataset3850", kind: "DATASET", requestPage: "leftnav" },
    ]);
  });

  it("unwrapPipelineIrDocument promotes a singular resources object (#4384)", () => {
    const ir = unwrapPipelineIrDocument({
      PipelineIrDocument: {
        source: "CLASSIC_IMPORT",
        resources: { name: "Dataset3850", kind: "QUERY" },
      },
    });
    expect(ir.resources).toEqual([{ name: "Dataset3850", kind: "QUERY" }]);
  });

  it("getApplicationDetail GETs encoded path and unwraps", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      name: "sys_cmpDocuments",
      active: false,
      designGaps: ["Pipe IR not exposed"],
    });
    const detail = await getApplicationDetail("sys_cmpDocuments");
    expect(String(spy.mock.calls[0][0])).toContain("/pipelines/sys_cmpDocuments");
    expect(detail.name).toBe("sys_cmpDocuments");
    expect(detail.active).toBe(false);
    expect(detail.designGaps).toEqual(["Pipe IR not exposed"]);
  });

  it("startApplication POSTs /start and returns refreshed detail", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      name: "sys_cmpDocuments",
      active: true,
    });
    const detail = await startApplication("sys_cmpDocuments");
    expect(String(spy.mock.calls[0][0])).toMatch(/\/pipelines\/sys_cmpDocuments\/start$/);
    expect(detail.active).toBe(true);
  });

  it("stopApplication POSTs /stop and returns refreshed detail", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      name: "sys_cmpDocuments",
      active: false,
    });
    const detail = await stopApplication("app with spaces");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/stop`,
    );
    expect(detail.active).toBe(false);
  });

  it("withoutStalePipelineEnabledGap drops enable/disable unsupported strings", () => {
    expect(
      withoutStalePipelineEnabledGap([
        "Enable / disable application not supported via this API",
        "Classic application auxiliary-file transfer not supported via this API",
      ]),
    ).toEqual(["Classic application auxiliary-file transfer not supported via this API"]);
    expect(withoutStalePipelineEnabledGap([])).toEqual([]);
    expect(withoutStalePipelineEnabledGap(null)).toEqual([]);
  });

  it("withoutStalePipelineBundleGap drops the shipped auxiliary-file string", () => {
    expect(
      withoutStalePipelineBundleGap([
        "Classic application auxiliary-file transfer not supported via this API",
        "Pipe IR graph editor / classic XML write not supported (native HTTP backend tank persist is PUT …/backendTank; webhook hooks are PUT …/webhookHooks; nested filter groups are PUT …/filterGroup; mapper mappings are PUT …/mapper)",
      ]),
    ).toEqual([
      "Pipe IR graph editor / classic XML write not supported (native HTTP backend tank persist is PUT …/backendTank; webhook hooks are PUT …/webhookHooks; nested filter groups are PUT …/filterGroup; mapper mappings are PUT …/mapper)",
    ]);
    expect(withoutStalePipelineBundleGap([])).toEqual([]);
    expect(withoutStalePipelineBundleGap(null)).toEqual([]);
  });

  it("stale gap strips coerce a JAXB-singular string gap (single-gap unwrap)", () => {
    // One-element wire lists unwrap to a bare string; the strips must not crash.
    expect(withoutStalePipelineBundleGap("Pipe IR not exposed")).toEqual([
      "Pipe IR not exposed",
    ]);
    expect(
      withoutStalePipelineBundleGap(
        "Classic application auxiliary-file transfer not supported via this API",
      ),
    ).toEqual([]);
    expect(withoutStalePipelineEnabledGap("Enable / disable Foo not supported")).toEqual([]);
    expect(withoutStalePipelineLifecycleGap("Start / stop Foo not supported")).toEqual([]);
  });

  it("unwrapApplicationDetail strips the shipped enable/disable and bundle gaps", () => {
    const detail = unwrapApplicationDetail({
      name: "sys_cmpDocuments",
      enabled: true,
      designGaps: [
        "Enable / disable application not supported via this API",
        "Classic application auxiliary-file transfer not supported via this API",
      ],
    });
    expect(detail.designGaps).toEqual([]);
  });

  it("setApplicationEnabled PUTs /enabled with the wrapped flag and returns refreshed detail", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      name: "sys_cmpDocuments",
      enabled: false,
      active: false,
    });
    const detail = await setApplicationEnabled("app with spaces", false);
    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/${encodeURIComponent("app with spaces")}/enabled`,
      { PipelineEnabledState: { enabled: false } },
    );
    expect(detail.enabled).toBe(false);
  });

  it("wrapPipelineEnabledStateForWire wraps the JAXB root", () => {
    expect(wrapPipelineEnabledStateForWire({ enabled: true })).toEqual({
      PipelineEnabledState: { enabled: true },
    });
  });

  it("deletePipelineApplication DELETEs the encoded application path", async () => {
    const spy = vi.spyOn(client, "del").mockResolvedValue(undefined);
    await deletePipelineApplication("app with spaces");
    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/${encodeURIComponent("app with spaces")}`,
    );
  });
  it("getPipelineIr GETs /ir with encoded idOrName", async () => {
    const doc = {
      irVersion: "1.0",
      source: "NATIVE",
      resources: [{ name: "Dataset34", kind: "QUERY" }],
    };
    const spy = vi.spyOn(client, "get").mockResolvedValue(doc);
    const result = await getPipelineIr("app/with space");
    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/${encodeURIComponent("app/with space")}/ir`,
    );
    expect(result).toEqual(doc);
  });

  it("getPipelineOpenApi GETs /openapi with format and Accept", async () => {
    const yaml = 'openapi: "3.0.3"\npaths:\n  /pipelines/a/resources/r/execute:\n';
    const spy = vi.spyOn(client, "get").mockResolvedValue(yaml);
    const result = await getPipelineOpenApi("app with spaces", "yaml");
    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/${encodeURIComponent("app with spaces")}/openapi?format=yaml`,
      { Accept: "application/yaml, text/yaml, */*" },
    );
    expect(result).toContain("openapi:");
  });

  it("getPipelineOpenApi stringifies JSON objects", async () => {
    vi.spyOn(client, "get").mockResolvedValue({
      openapi: "3.0.3",
      paths: { "/pipelines/a/resources/r/execute": {} },
    });
    const result = await getPipelineOpenApi("a", "json");
    expect(result).toContain('"openapi": "3.0.3"');
    expect(result).toContain("/pipelines/a/resources/r/execute");
  });

  it("publishPipelineOpenApi POSTs /openapi/publish and returns the summary", async () => {
    const summary = {
      appName: "sys_cmpDocuments",
      fileName: "openapi.yaml",
      format: "yaml",
      resourceCount: 2,
      sizeBytes: 512,
    };
    const spy = vi.spyOn(client, "post").mockResolvedValue(summary);
    const result = await publishPipelineOpenApi("app with spaces", "yaml");
    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/${encodeURIComponent("app with spaces")}/openapi/publish?format=yaml`,
    );
    expect(result.fileName).toBe("openapi.yaml");
    expect(result.resourceCount).toBe(2);
  });

  it("publishPipelineOpenApi rejects empty payloads", async () => {
    vi.spyOn(client, "post").mockResolvedValue(null);
    await expect(publishPipelineOpenApi("a", "json")).rejects.toThrow(
      "OpenAPI publish returned no snapshot summary",
    );
  });

  it("publishPipelineOpenApi unwraps the WRAP_ROOT_VALUE envelope", async () => {
    const summary = {
      appName: "sys_cmpDocuments",
      fileName: "openapi.json",
      format: "json",
      resourceCount: 3,
      sizeBytes: 1024,
    };
    vi.spyOn(client, "post").mockResolvedValue({
      PipelineOpenApiPublishResult: summary,
    });
    const result = await publishPipelineOpenApi("a", "json");
    expect(result.fileName).toBe("openapi.json");
    expect(result.resourceCount).toBe(3);
  });

  it("openApiDownloadFilename strips separators", () => {
    expect(openApiDownloadFilename("sys_cmpDocuments", "yaml")).toBe(
      "sys_cmpDocuments.openapi.yaml",
    );
    expect(openApiDownloadFilename("a/../b", "json")).toBe("a_b.openapi.json");
  });

});

describe("pipelinesApi wave 3 execute + validation", () => {
  it("unwrapPipelineExecuteResult flattens root wrap", () => {
    const result = unwrapPipelineExecuteResult({
      PipelineExecuteResult: {
        appName: "lookupApp",
        resourceName: "DatasetQ",
        rowCount: 2,
      },
    });
    expect(result.appName).toBe("lookupApp");
    expect(result.resourceName).toBe("DatasetQ");
    expect(result.rowCount).toBe(2);
  });

  it("wrapPipelineExecuteRequestForWire nests under PipelineExecuteRequest", () => {
    expect(wrapPipelineExecuteRequestForWire({ params: { TYPE: "workflow" } })).toEqual({
      PipelineExecuteRequest: { params: { TYPE: "workflow" } },
    });
  });

  it("executeResource POSTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      appName: "lookupApp",
      resourceName: "DatasetQ",
      rows: [{ TYPE: "workflow" }],
      rowCount: 1,
    });
    const out = await executeResource("app with spaces", "res/one", {
      params: { TYPE: "workflow" },
      page: 2,
      pageSize: 1,
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/execute`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineExecuteRequest: { params: { TYPE: "workflow" }, page: 2, pageSize: 1 },
    });
    expect(out.rowCount).toBe(1);
    expect(out.rows?.[0]).toEqual({ TYPE: "workflow" });
  });

  it("unwrapApplicationValidationResult normalizes problems array", () => {
    const result = unwrapApplicationValidationResult({
      ApplicationValidationResult: {
        name: "sys_cmpDocuments",
        valid: true,
        problems: { severity: "WARNING", code: "1", message: "one" },
      },
    });
    expect(result.name).toBe("sys_cmpDocuments");
    expect(result.problems).toHaveLength(1);
    expect(result.problems?.[0].code).toBe("1");
  });

  it("getApplicationValidation GETs /validation", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      name: "sys_cmpDocuments",
      valid: true,
      problems: [],
    });
    const result = await getApplicationValidation("sys_cmpDocuments");
    expect(String(spy.mock.calls[0][0])).toMatch(
      /\/pipelines\/sys_cmpDocuments\/validation$/,
    );
    expect(result.valid).toBe(true);
    expect(result.problems).toEqual([]);
  });
});

describe("pipelinesApi Slice C HTTP backend tank", () => {
  it("wraps and unwraps PipelineHttpBackendTank", () => {
    expect(
      wrapPipelineHttpBackendTankForWire({
        adapterType: "HTTP",
        url: "http://127.0.0.1/pipeline-http-fixture",
      }),
    ).toEqual({
      PipelineHttpBackendTank: {
        adapterType: "HTTP",
        url: "http://127.0.0.1/pipeline-http-fixture",
      },
    });
    expect(
      unwrapPipelineHttpBackendTank({
        PipelineHttpBackendTank: { adapterType: "HTTP", url: "http://127.0.0.1/x" },
      }).url,
    ).toBe("http://127.0.0.1/x");
  });

  it("putHttpBackendTank PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
    });
    const out = await putHttpBackendTank("app with spaces", "res/one", {
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/backendTank`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineHttpBackendTank: {
        adapterType: "HTTP",
        url: "http://127.0.0.1/pipeline-http-fixture",
      },
    });
    expect(out.adapterType).toBe("HTTP");
  });
});

describe("pipelinesApi Slice C part 2 test-invoke + REST adapter fields", () => {
  it("wraps and unwraps PipelineTestInvokeRequest/Result", () => {
    expect(
      wrapPipelineTestInvokeRequestForWire({ params: { TYPE: "w" }, confirm: false }),
    ).toEqual({
      PipelineTestInvokeRequest: { params: { TYPE: "w" }, confirm: false },
    });
    expect(
      unwrapPipelineTestInvokeResult({
        PipelineTestInvokeResult: {
          result: { operation: "http-query", rowCount: 1 },
          traceUri: "pipelines/app/lastTrace",
        },
      }).traceUri,
    ).toBe("pipelines/app/lastTrace");
  });

  it("testInvokeResource POSTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      result: { operation: "http-query", rowCount: 1 },
      traceUri: "pipelines/app/lastTrace",
    });
    const out = await testInvokeResource("app with spaces", "res/one", {
      params: { TYPE: "workflow" },
      confirm: false,
      page: 2,
      pageSize: 1,
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/testInvoke`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineTestInvokeRequest: {
        params: { TYPE: "workflow" },
        confirm: false,
        page: 2,
        pageSize: 1,
      },
    });
    expect(out.result?.operation).toBe("http-query");
    expect(out.traceUri).toBe("pipelines/app/lastTrace");
  });

  it("putHttpBackendTank carries headers, params, and responsePath", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpHeaders: { "X-Pipe-Test": "yes" },
      httpParams: { status: "OPEN" },
      responsePath: "$.data.items",
    });
    const out = await putHttpBackendTank("app", "res", {
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
      httpHeaders: { "X-Pipe-Test": "yes" },
      httpParams: { status: "OPEN" },
      responsePath: "$.data.items",
    });
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineHttpBackendTank: {
        adapterType: "HTTP",
        url: "http://127.0.0.1/pipeline-http-fixture",
        httpMethod: "GET",
        httpHeaders: { "X-Pipe-Test": "yes" },
        httpParams: { status: "OPEN" },
        responsePath: "$.data.items",
      },
    });
    expect(out.httpHeaders).toEqual({ "X-Pipe-Test": "yes" });
    expect(out.responsePath).toBe("$.data.items");
  });
});

describe("pipelinesApi datasource backend", () => {
  it("wraps and unwraps PipelineDatasourceBackend", () => {
    expect(
      wrapPipelineDatasourceBackendForWire({
        adapterType: "JDBC",
        datasourceId: "cms",
      }),
    ).toEqual({
      PipelineDatasourceBackend: {
        adapterType: "JDBC",
        datasourceId: "cms",
      },
    });
    expect(
      unwrapPipelineDatasourceBackend({
        PipelineDatasourceBackend: { datasourceId: "cms", connectionOk: true },
      }).datasourceId,
    ).toBe("cms");
    expect(() => unwrapPipelineDatasourceBackend(null)).toThrow();
  });

  it("putDatasourceBackend PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
      connectionOk: true,
    });
    const out = await putDatasourceBackend("app with spaces", "res/one", {
      adapterType: "JDBC",
      datasourceId: "cms",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/datasourceBackend`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineDatasourceBackend: {
        adapterType: "JDBC",
        datasourceId: "cms",
      },
    });
    expect(out.connectionOk).toBe(true);
  });

  it("deleteDatasourceBackend DELETEs encoded path", async () => {
    const spy = vi.spyOn(client, "del").mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
    });
    const out = await deleteDatasourceBackend("app with spaces", "res/one");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/datasourceBackend`,
    );
    expect(out.datasourceId).toBe("cms");
  });

  it("putSqlBackendTank PUTs encoded path with WRAP_ROOT body and array defaults", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      adapterType: "SQL",
      tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
      joins: [],
    });
    const out = await putSqlBackendTank("app with spaces", "res/one", {
      tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/sqlBackendTank`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineSqlBackendTank: {
        tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
        joins: [],
      },
    });
    expect(out.tables).toHaveLength(1);
    expect(out.joins).toEqual([]);
  });

  it("wrapPipelineSqlBackendTankForWire defaults missing lists to []", () => {
    expect(
      wrapPipelineSqlBackendTankForWire({ tables: [{ alias: "L", table: "T1" }] }),
    ).toEqual({
      PipelineSqlBackendTank: { tables: [{ alias: "L", table: "T1" }], joins: [] },
    });
  });

  it("unwrapPipelineSqlBackendTank expands singular collapsed tables and joins", () => {
    const out = unwrapPipelineSqlBackendTank({
      PipelineSqlBackendTank: {
        adapterType: "SQL",
        tables: { alias: "L", table: "PSX_ADMINLOOKUP" },
        joins: { joinType: "LEFT", left: "L.NAME", right: "X.LOOKUP_NAME" },
      },
    });
    expect(out.adapterType).toBe("SQL");
    expect(out.tables).toEqual([{ alias: "L", table: "PSX_ADMINLOOKUP" }]);
    expect(out.joins).toEqual([
      { joinType: "LEFT", left: "L.NAME", right: "X.LOOKUP_NAME" },
    ]);
  });

  it("unwrapPipelineSqlBackendTank unwraps camelCase root and rejects bad payloads", () => {
    const flat = unwrapPipelineSqlBackendTank({
      pipelineSqlBackendTank: { adapterType: "SQL", tables: [], joins: [] },
    });
    expect(flat.adapterType).toBe("SQL");
    expect(flat.tables).toEqual([]);
    expect(() => unwrapPipelineSqlBackendTank(null)).toThrow();
    expect(() => unwrapPipelineSqlBackendTank([])).toThrow();
    expect(() => unwrapPipelineSqlBackendTank("nope")).toThrow();
  });

  it("putSelector PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
      unique: true,
    });
    const out = await putSelector("app with spaces", "res/one", {
      nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
      unique: true,
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/selector`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineSelector: {
        nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
        unique: true,
      },
    });
    expect(out.unique).toBe(true);
    expect(out.nativeStatement).toBe("SELECT contentid FROM CONTENTSTATUS");
  });

  it("unwrapPipelineSelector unwraps camelCase root and rejects bad payloads", () => {
    expect(unwrapPipelineSelector({ pipelineSelector: { unique: false } })).toEqual({
      unique: false,
    });
    expect(wrapPipelineSelectorForWire({ nativeStatement: "SELECT 1" })).toEqual({
      PipelineSelector: { nativeStatement: "SELECT 1" },
    });
    expect(() => unwrapPipelineSelector(null)).toThrow();
    expect(() => unwrapPipelineSelector([])).toThrow();
  });

  it("putPageTank PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      schemaSource: "http://localhost/schema/content.dtd",
      actionTypeXmlField: "action",
    });
    const out = await putPageTank("app with spaces", "res/one", {
      schemaSource: "http://localhost/schema/content.dtd",
      actionTypeXmlField: "action",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/pageTank`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelinePageDataTank: {
        schemaSource: "http://localhost/schema/content.dtd",
        actionTypeXmlField: "action",
      },
    });
    expect(out.actionTypeXmlField).toBe("action");
  });

  it("unwrapPipelinePageDataTank unwraps camelCase root and rejects bad payloads", () => {
    expect(
      unwrapPipelinePageDataTank({ pipelinePageDataTank: { schemaSource: "file:///tmp/a.dtd" } }),
    ).toEqual({ schemaSource: "file:///tmp/a.dtd" });
    expect(wrapPipelinePageDataTankForWire({ actionTypeXmlField: "action" })).toEqual({
      PipelinePageDataTank: { actionTypeXmlField: "action" },
    });
    expect(() => unwrapPipelinePageDataTank(null)).toThrow();
    expect(() => unwrapPipelinePageDataTank("nope")).toThrow();
  });

  it("listPipelineSchemas GETs encoded app path and unwraps bare/wrapped catalogs", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue([
      { path: "schemas/orders.json", kind: "JSON", origin: "APP", schemaSource: "file:///schemas/orders.json" },
    ]);
    const out = await listPipelineSchemas("app with spaces");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/schemas`,
    );
    expect(out).toEqual([
      { path: "schemas/orders.json", kind: "JSON", origin: "APP", schemaSource: "file:///schemas/orders.json" },
    ]);
    expect(
      unwrapPipelineSchemaCatalog({
        PipelineSchemaCatalogEntry: [{ path: "DTD/sys_Lookup.dtd", schemaSource: "file:///DTD/sys_Lookup.dtd" }],
      }),
    ).toEqual([{ path: "DTD/sys_Lookup.dtd", schemaSource: "file:///DTD/sys_Lookup.dtd" }]);
    expect(unwrapPipelineSchemaCatalog(null)).toEqual([]);
    expect(() => unwrapPipelineSchemaCatalog("nope")).toThrow();
  });

  it("testDatasourceBackendConnection POSTs encoded test path", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      datasourceId: "cms",
      connectionOk: false,
      connectionMessage: "Datasource connection test failed for 'cms'",
    });
    const out = await testDatasourceBackendConnection("app", "res", {
      adapterType: "JDBC",
      datasourceId: "cms",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/app/resources/res/datasourceBackend/test`,
    );
    expect(out.connectionOk).toBe(false);
    expect(out.connectionMessage).toContain("cms");
  });
});

describe("pipelinesApi Slice C webhook hooks", () => {
  it("wraps and unwraps PipelineWebhookHooks", () => {
    expect(
      wrapPipelineWebhookHooksForWire({
        preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
        postUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      }),
    ).toEqual({
      PipelineWebhookHooks: {
        preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
        postUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      },
    });
    expect(
      unwrapPipelineWebhookHooks({
        PipelineWebhookHooks: { preUrl: "http://127.0.0.1/x" },
      }).preUrl,
    ).toBe("http://127.0.0.1/x");
  });

  it("putWebhookHooks PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      httpMethod: "POST",
    });
    const out = await putWebhookHooks("app with spaces", "res/one", {
      preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/webhookHooks`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineWebhookHooks: {
        preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      },
    });
    expect(out.httpMethod).toBe("POST");
  });
});

describe("pipelinesApi nested filter groups", () => {
  it("wraps and unwraps PipelineFilterGroup", () => {
    expect(
      wrapPipelineFilterGroupForWire({
        type: "GROUP",
        op: "AND",
      }),
    ).toEqual({
      PipelineFilterGroup: {
        type: "GROUP",
        op: "AND",
      },
    });
    expect(
      unwrapPipelineFilterGroup({
        PipelineFilterGroup: { type: "GROUP", op: "OR" },
      }).op,
    ).toBe("OR");
  });

  it("unwrap coerces numeric wire literals to strings (#8424)", () => {
    const out = unwrapPipelineFilterGroup({
      PipelineFilterGroup: {
        type: "GROUP",
        op: "AND",
        children: [
          { type: "PREDICATE", left: "qty", operator: "=", right: 99 },
          {
            type: "GROUP",
            op: "OR",
            children: [{ type: "PREDICATE", left: "qty", operator: "=", right: 3 }],
          },
        ],
      },
    });
    expect(out.children?.[0]?.right).toBe("99");
    expect((out.children?.[1]?.children?.[0] as { right?: unknown })?.right).toBe("3");
  });

  it("putFilterGroup PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      type: "GROUP",
      op: "AND",
    });
    const out = await putFilterGroup("app with spaces", "res/one", {
      type: "GROUP",
      op: "AND",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/filterGroup`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineFilterGroup: {
        type: "GROUP",
        op: "AND",
      },
    });
    expect(out.op).toBe("AND");
  });
});

describe("pipelinesApi mapper mappings persist (#6714)", () => {
  it("wraps and unwraps PipelineMapper", () => {
    expect(
      wrapPipelineMapperForWire({
        mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
        allowEmptyDocReturn: true,
      }),
    ).toEqual({
      PipelineMapper: {
        mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
        allowEmptyDocReturn: true,
      },
    });
    expect(
      unwrapPipelineMapper({
        PipelineMapper: { mappings: [{ documentField: "itemSku", backend: "sku" }] },
      }).mappings,
    ).toEqual([{ documentField: "itemSku", backend: "sku" }]);
  });

  it("unwraps singular mapper mappings object into a one-row list", () => {
    expect(
      unwrapPipelineMapper({
        PipelineMapper: {
          mappings: { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
        },
      }).mappings,
    ).toEqual([{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }]);
  });

  it("putMapper PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
      allowEmptyDocReturn: false,
    });
    const out = await putMapper("app with spaces", "res/one", {
      mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/mapper`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineMapper: {
        mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
      },
    });
    expect(out.mappings).toEqual([
      { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
    ]);
  });

  it("wraps and unwraps PipelineUpdater", () => {
    expect(
      wrapPipelineUpdaterForWire({
        allowInsert: true,
        allowUpdate: false,
        allowDelete: true,
        keyColumns: ["TYPE", "NAME"],
      }),
    ).toEqual({
      PipelineUpdater: {
        allowInsert: true,
        allowUpdate: false,
        allowDelete: true,
        keyColumns: ["TYPE", "NAME"],
      },
    });
    expect(
      unwrapPipelineUpdater({
        PipelineUpdater: { allowInsert: true, allowUpdate: true },
      }),
    ).toEqual({ allowInsert: true, allowUpdate: true });
  });

  it("unwrapPipelineUpdater normalizes a singular keyColumns scalar (#8352)", () => {
    expect(
      unwrapPipelineUpdater({
        PipelineUpdater: { allowUpdate: true, keyColumns: "CONTENTID" },
      }).keyColumns,
    ).toEqual(["CONTENTID"]);
    expect(
      unwrapPipelineUpdater({ allowUpdate: true, keyColumns: ["A", "B"] }).keyColumns,
    ).toEqual(["A", "B"]);
  });

  it("guessPipelineMapper POSTs wrapped candidate fields and unwraps mappings", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      PipelineMapper: {
        mappings: { documentField: "orderId", backend: "o.ORDER_ID", backendKind: "COLUMN" },
        allowEmptyDocReturn: false,
      },
    });
    const out = await guessPipelineMapper("app x", "res/one", {
      documentFields: ["orderId"],
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app x")}/resources/${encodeURIComponent(
        "res/one",
      )}/mapper/guess`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineMapperGuessRequest: { documentFields: ["orderId"] },
    });
    expect(out.mappings).toEqual([
      { documentField: "orderId", backend: "o.ORDER_ID", backendKind: "COLUMN" },
    ]);
  });

  it("copyPipelineResource POSTs wrapped copy request and unwraps resource", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      PipelineResourceIr: { name: "itemsCopy", kind: "QUERY" },
    });
    const out = await copyPipelineResource("app x", "items/one", {
      name: "itemsCopy",
      description: "copy desc",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app x")}/resources/${encodeURIComponent("items/one")}/copy`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineResourceCopyRequest: { name: "itemsCopy", description: "copy desc" },
    });
    expect(out.name).toBe("itemsCopy");
  });

  it("createPipelineResourceFromTable POSTs wrapped request and unwraps resource", async () => {
    const spy = vi.spyOn(client, "post").mockResolvedValue({
      PipelineResourceIr: { name: "ordersFromTable", kind: "QUERY" },
    });
    const out = await createPipelineResourceFromTable("app x", {
      name: "ordersFromTable",
      datasourceId: "cms",
      table: "ORDERS",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app x")}/resources/fromTable`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineResourceFromTableRequest: {
        name: "ordersFromTable",
        datasourceId: "cms",
        table: "ORDERS",
      },
    });
    expect(out.name).toBe("ordersFromTable");
  });

  it("putUpdater PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      allowInsert: true,
      allowUpdate: false,
      allowDelete: false,
    });
    const out = await putUpdater("app with spaces", "res/one", {
      allowInsert: true,
      allowUpdate: false,
      allowDelete: false,
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/updater`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineUpdater: { allowInsert: true, allowUpdate: false, allowDelete: false },
    });
    expect(out.allowInsert).toBe(true);
    expect(out.allowDelete).toBe(false);
  });

  it("wraps and unwraps PipelineTransactionMode", () => {
    expect(wrapPipelineTransactionModeForWire({ mode: "all" })).toEqual({
      PipelineTransactionMode: { mode: "all" },
    });
    expect(
      unwrapPipelineTransactionMode({
        PipelineTransactionMode: { mode: "row" },
      }),
    ).toEqual({ mode: "row" });
    expect(() => unwrapPipelineTransactionMode(null)).toThrow(
      "Transaction scope not found or empty response",
    );
  });

  it("putTransactionMode PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({ mode: "all" });
    const out = await putTransactionMode("app with spaces", "res/one", {
      mode: "all",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/transactionMode`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineTransactionMode: { mode: "all" },
    });
    expect(out.mode).toBe("all");
  });
});

describe("pipelinesApi Slice D binary resource", () => {
  it("wraps and unwraps PipelineBinaryResource", () => {
    expect(
      wrapPipelineBinaryResourceForWire({
        path: "pipeline-binary-fixture",
        contentType: "text/plain",
      }),
    ).toEqual({
      PipelineBinaryResource: {
        path: "pipeline-binary-fixture",
        contentType: "text/plain",
      },
    });
    expect(
      unwrapPipelineBinaryResource({
        PipelineBinaryResource: { path: "pipeline-binary-fixture" },
      }).path,
    ).toBe("pipeline-binary-fixture");
  });

  it("putBinaryResource PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      path: "pipeline-binary-fixture",
      contentType: "text/plain",
    });
    const out = await putBinaryResource("app with spaces", "res/one", {
      path: "pipeline-binary-fixture",
      contentType: "text/plain",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/binaryResource`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineBinaryResource: {
        path: "pipeline-binary-fixture",
        contentType: "text/plain",
      },
    });
    expect(out.path).toBe("pipeline-binary-fixture");
  });

  it("retrieveBinaryResource GETs encoded path as bytes", async () => {
    const bytes = new TextEncoder().encode("PIPE-BIN-FIXTURE\n");
    const spy = vi.spyOn(client, "getBinary").mockResolvedValue({
      bytes,
      contentType: "text/plain",
      status: 200,
    });
    const out = await retrieveBinaryResource("app with spaces", "res/one");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/binary`,
    );
    expect(new TextDecoder().decode(out.bytes)).toBe("PIPE-BIN-FIXTURE\n");
    expect(out.contentType).toBe("text/plain");
  });
});

describe("pipelinesApi Slice D result page", () => {
  it("wraps and unwraps PipelineResultPage", () => {
    expect(
      wrapPipelineResultPageForWire({
        stylesheetUri: "pipeline-xsl-result-fixture",
        requestExtension: ".html",
        mimeType: "text/html",
      }),
    ).toEqual({
      PipelineResultPage: {
        stylesheetUri: "pipeline-xsl-result-fixture",
        requestExtension: ".html",
        mimeType: "text/html",
      },
    });
    expect(
      unwrapPipelineResultPage({
        PipelineResultPage: { stylesheetUri: "pipeline-xsl-result-fixture" },
      }).stylesheetUri,
    ).toBe("pipeline-xsl-result-fixture");
  });

  it("putResultPage PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      stylesheetUri: "pipeline-xsl-result-fixture",
      requestExtension: ".html",
      mimeType: "text/html",
    });
    const out = await putResultPage("app with spaces", "res/one", {
      stylesheetUri: "pipeline-xsl-result-fixture",
      requestExtension: ".html",
      mimeType: "text/html",
      presentation: "none",
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/resultPage`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineResultPage: {
        stylesheetUri: "pipeline-xsl-result-fixture",
        requestExtension: ".html",
        mimeType: "text/html",
        presentation: "none",
      },
    });
    expect(out.stylesheetUri).toBe("pipeline-xsl-result-fixture");
  });

  it("normalizeStylesheetUriInput strips legacy file: but keeps server authority", () => {
    expect(normalizeStylesheetUriInput("file:pages/result.xsl")).toBe("pages/result.xsl");
    expect(normalizeStylesheetUriInput("FILE:login.xsl")).toBe("login.xsl");
    expect(normalizeStylesheetUriInput("  pipeline-xsl-result-fixture  ")).toBe(
      "pipeline-xsl-result-fixture",
    );
    // Absolute / cloud values pass through trimmed; the server rejects them with HTTP 400.
    expect(normalizeStylesheetUriInput("file:/tmp/secret.xsl")).toBe("file:/tmp/secret.xsl");
    expect(normalizeStylesheetUriInput("https://cdn.example/result.xsl")).toBe(
      "https://cdn.example/result.xsl",
    );
    expect(normalizeStylesheetUriInput(null)).toBe("");
  });
});

describe("pipelinesApi application security (APP-09)", () => {
  it("wraps and unwraps PipelineSecuritySettings with list promotion", () => {
    expect(wrapPipelineSecuritySettingsForWire({ encryptorRequired: true })).toEqual({
      PipelineSecuritySettings: { encryptorRequired: true },
    });
    const unwrapped = unwrapPipelineSecuritySettings({
      PipelineSecuritySettings: {
        acl: { name: "Admin", type: "ROLE", accessLevel: 255 },
        notifierRecipients: { name: "ops@example.test", sendEnabled: true },
        notifierServer: "smtp.example.test",
      },
    });
    expect(unwrapped.acl).toEqual([{ name: "Admin", type: "ROLE", accessLevel: 255 }]);
    expect(unwrapped.notifierRecipients).toEqual([
      { name: "ops@example.test", sendEnabled: true },
    ]);
    expect(unwrapped.notifierServer).toBe("smtp.example.test");
    expect(unwrapPipelineSecuritySettings({ acl: [] }).acl).toEqual([]);
  });

  it("putSecurity PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      PipelineSecuritySettings: {
        acl: [{ name: "Admin", type: "ROLE", accessLevel: 255 }],
        encryptorRequired: true,
        encryptorKeyStrength: 128,
        notifierRecipients: [],
      },
    });
    const out = await putSecurity("app with spaces", {
      acl: [{ name: "Admin", type: "ROLE", accessLevel: 255 }],
      encryptorRequired: true,
      encryptorKeyStrength: 128,
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/security`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineSecuritySettings: {
        acl: [{ name: "Admin", type: "ROLE", accessLevel: 255 }],
        encryptorRequired: true,
        encryptorKeyStrength: 128,
      },
    });
    expect(out.encryptorRequired).toBe(true);
  });

  it("getSecurity GETs encoded security path", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      PipelineSecuritySettings: {
        acl: [],
        notifierServer: "smtp.example.test",
        notifierRecipients: [],
      },
    });
    const out = await getSecurity("app with spaces");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/security`,
    );
    expect(out.notifierServer).toBe("smtp.example.test");
  });
});

describe("pipelinesApi Slice D request tracing", () => {
  it("wraps and unwraps PipelineTracingSettings", () => {
    expect(wrapPipelineTracingSettingsForWire({ enabled: true })).toEqual({
      PipelineTracingSettings: { enabled: true },
    });
    expect(
      unwrapPipelineTracingSettings({
        PipelineTracingSettings: { enabled: true },
      }).enabled,
    ).toBe(true);
  });

  it("putTracing PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({ enabled: true });
    const out = await putTracing("app with spaces", { enabled: true });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/tracing`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineTracingSettings: { enabled: true },
    });
    expect(out.enabled).toBe(true);
  });

  it("getLastTrace GETs encoded lastTrace path", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      PipelineRequestTrace: {
        appName: "lookupApp",
        resourceName: "DatasetQ",
        stages: [{ name: "adapter", durationMs: 2, status: "ok" }],
        requestParams: { password: "[REDACTED]" },
      },
    });
    const out = await getLastTrace("app with spaces");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/lastTrace`,
    );
    expect(unwrapPipelineRequestTrace({ appName: "x" }).appName).toBe("x");
    expect(out.resourceName).toBe("DatasetQ");
    expect(out.requestParams?.password).toBe("[REDACTED]");
  });

  it("unwrapPipelinePager flattens WRAP_ROOT_VALUE and tolerates bare payloads", () => {
    expect(
      unwrapPipelinePager({
        PipelinePager: {
          present: true,
          maxRowsPerPage: 50,
          maxPages: -1,
          maxPageLinks: 10,
          sort: [{ column: "ORDERS.ORDER_DATE", ascending: false }],
        },
      }),
    ).toEqual({
      present: true,
      maxRowsPerPage: 50,
      maxPages: -1,
      maxPageLinks: 10,
      sort: [{ column: "ORDERS.ORDER_DATE", ascending: false }],
    });
    expect(unwrapPipelinePager({ present: false, sort: [] }).present).toBe(false);
    expect(() => unwrapPipelinePager(null)).toThrow(/empty response/);
    expect(() => unwrapPipelinePager([])).toThrow(/empty response/);
  });

  it("getPager GETs the encoded pager path", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      PipelinePager: {
        present: true,
        maxRowsPerPage: 50,
        maxPages: -1,
        maxPageLinks: 10,
        sort: [{ column: "ORDERS.ORDER_DATE", ascending: false }],
      },
    });
    const out = await getPager("app with spaces", "res/1");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/1")}/pager`,
    );
    expect(out.present).toBe(true);
    expect(out.maxRowsPerPage).toBe(50);
    expect(out.sort?.[0]?.column).toBe("ORDERS.ORDER_DATE");
  });
});

describe("pipelinesApi lifecycle hooks", () => {
  it("wraps and unwraps PipelineHooks with singular-list tolerance", () => {
    expect(
      wrapPipelineHooksForWire({
        pre: [
          {
            extensionRef: "builtin/pipeline/sys_setRequestParam",
            parameters: [{ name: "flag", value: "yes" }],
            onError: "FAIL",
          },
        ],
        post: [],
      }),
    ).toEqual({
      PipelineHooks: {
        pre: [
          {
            extensionRef: "builtin/pipeline/sys_setRequestParam",
            parameters: [{ name: "flag", value: "yes" }],
            onError: "FAIL",
          },
        ],
        post: [],
      },
    });
    expect(
      unwrapPipelineHooks({
        PipelineHooks: {
          pre: {
            extensionRef: "builtin/pipeline/sys_setRequestParam",
            parameters: { name: "flag", value: "yes" },
          },
          post: [],
        },
      }),
    ).toEqual({
      pre: [
        {
          extensionRef: "builtin/pipeline/sys_setRequestParam",
          parameters: [{ name: "flag", value: "yes" }],
        },
      ],
      post: [],
    });
  });

  it("getHooks GETs the hooks path and normalizes response", async () => {
    const spy = vi.spyOn(client, "get").mockResolvedValue({
      PipelineHooks: {
        pre: [
          {
            extensionRef: "builtin/pipeline/sys_setRequestParam",
            onError: "CONTINUE",
            parameters: [],
          },
        ],
        post: [],
      },
    });
    const out = await getHooks("app with spaces", "res/one");
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/hooks`,
    );
    expect(out.pre).toHaveLength(1);
    expect(out.pre?.[0].onError).toBe("CONTINUE");
  });

  it("putHooks PUTs encoded path with WRAP_ROOT body", async () => {
    const spy = vi.spyOn(client, "put").mockResolvedValue({
      PipelineHooks: {
        pre: [
          {
            extensionRef: "builtin/pipeline/sys_markResult",
            parameters: [{ name: "tag", value: "post-ok" }],
            onError: "FAIL",
          },
        ],
        post: [],
      },
    });
    const out = await putHooks("app with spaces", "res/one", {
      pre: [
        {
          extensionRef: "builtin/pipeline/sys_markResult",
          parameters: [{ name: "tag", value: "post-ok" }],
          onError: "FAIL",
        },
      ],
      post: [],
    });
    expect(String(spy.mock.calls[0][0])).toContain(
      `/pipelines/${encodeURIComponent("app with spaces")}/resources/${encodeURIComponent("res/one")}/hooks`,
    );
    expect(spy.mock.calls[0][1]).toEqual({
      PipelineHooks: {
        pre: [
          {
            extensionRef: "builtin/pipeline/sys_markResult",
            parameters: [{ name: "tag", value: "post-ok" }],
            onError: "FAIL",
          },
        ],
        post: [],
      },
    });
    expect(out.pre?.[0].extensionRef).toBe("builtin/pipeline/sys_markResult");
  });
});
