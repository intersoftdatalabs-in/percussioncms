/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as pipelinesApi from "../../../main/ts/api/developer/pipelinesApi";
import { downloadXmlFile } from "../../../main/ts/api/developer/contentTypeImportExport";
import { listExtensions } from "../../../main/ts/api/developer/extensionsApi";
import * as databaseExplorerApi from "../../../main/ts/api/developer/databaseExplorerApi";
import * as applicationFilesApi from "../../../main/ts/api/developer/applicationFilesApi";
import {
  downloadBundleFile,
  exportPipelineApplication,
  exportPipelineBundle,
} from "../../../main/ts/api/developer/pipelineImportExport";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { PipelineDetailPanel } from "../../../main/ts/developer/PipelineDetailPanel";
import {
  buildDocumentFieldTree,
  buildMapperSaveBody,
  buildSqlBackendTankSavePayload,
  clientMapperRowError,
  parseDocumentFieldPath,
  emptyMapperRow,
  isSqlHttpTankConflict,
  formatNameValueLines,
  mapperRowToWire,
  normalizePipelineHttpMethod,
  parseNameValueLines,
  resolveUpdaterKeyColumns,
  savedMapperRows,
} from "../../../main/ts/developer/PipelineDetailPanel";

vi.mock("../../../main/ts/api/developer/contentTypeImportExport", () => ({
  downloadXmlFile: vi.fn(),
}));
vi.mock("../../../main/ts/api/developer/extensionsApi", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  listExtensions: vi.fn().mockResolvedValue([]),
}));
vi.mock("../../../main/ts/api/developer/pipelineImportExport", () => ({
  exportPipelineApplication: vi.fn(),
  exportPipelineBundle: vi.fn(),
  downloadBundleFile: vi.fn(),
}));
vi.mock("../../../main/ts/api/developer/databaseExplorerApi", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  listDatabaseExplorerDatasources: vi.fn().mockResolvedValue([]),
  listDatabaseExplorerTables: vi.fn().mockResolvedValue([]),
  listDatabaseExplorerColumns: vi.fn().mockResolvedValue([]),
}));
vi.mock("../../../main/ts/api/developer/applicationFilesApi", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  listApplicationFiles: vi.fn().mockResolvedValue([]),
}));

vi.mock("../../../main/ts/api/developer/pipelinesApi", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  getApplicationDetail: vi.fn(),
  listApplications: vi.fn(),
  setApplicationEnabled: vi.fn(),
  startApplication: vi.fn(),
  stopApplication: vi.fn(),
  executeResource: vi.fn(),
  testInvokeResource: vi.fn(),
  getApplicationValidation: vi.fn(),
  getPipelineIr: vi.fn(),
  listPipelineSchemas: vi.fn().mockResolvedValue([]),
  getPipelineOpenApi: vi.fn(),
  publishPipelineOpenApi: vi.fn(),
  openApiDownloadFilename: (app: string, format = "yaml") =>
    `${app}.openapi.${format === "json" ? "json" : "yaml"}`,
  putHttpBackendTank: vi.fn(),
  putSqlBackendTank: vi.fn(),
  putSelector: vi.fn(),
  putPageTank: vi.fn(),
  putDatasourceBackend: vi.fn(),
  deleteDatasourceBackend: vi.fn(),
  testDatasourceBackendConnection: vi.fn(),
  putWebhookHooks: vi.fn(),
  getHooks: vi.fn().mockResolvedValue({ pre: [], post: [] }),
  putHooks: vi.fn(),
  putFilterGroup: vi.fn(),
  putMapper: vi.fn(),
  guessPipelineMapper: vi.fn(),
  putUpdater: vi.fn(),
  putTransactionMode: vi.fn(),
  putBinaryResource: vi.fn(),
  retrieveBinaryResource: vi.fn(),
  updatePipelineApplicationMetadata: vi.fn(),
  promotePipelineToNativeIr: vi.fn(),
  putResultPage: vi.fn(),
  putTracing: vi.fn(),
  getTracing: vi.fn(),
  getSecurity: vi.fn(),
  putSecurity: vi.fn(),
  getHttpDiagnostics: vi.fn(),
  testNotifier: vi.fn(),
  getPager: vi.fn(),
  putPager: vi.fn(),
  getCacheConfig: vi.fn().mockResolvedValue({ present: false, enabled: false, additionalKeys: [], dependencies: [] }),
  putCacheConfig: vi.fn(),
  createPipelineResource: vi.fn(),
  copyPipelineResource: vi.fn(),
  createPipelineResourceFromTable: vi.fn(),
  updatePipelineResource: vi.fn(),
  deletePipelineResource: vi.fn(),
  getLastTrace: vi.fn(),
  deletePipelineApplication: vi.fn(),
}));

const getApplicationDetail = pipelinesApi.getApplicationDetail as ReturnType<typeof vi.fn>;
const setApplicationEnabled = pipelinesApi.setApplicationEnabled as ReturnType<typeof vi.fn>;
const startApplication = pipelinesApi.startApplication as ReturnType<typeof vi.fn>;
const stopApplication = pipelinesApi.stopApplication as ReturnType<typeof vi.fn>;
const executeResource = pipelinesApi.executeResource as ReturnType<typeof vi.fn>;
const testInvokeResource = pipelinesApi.testInvokeResource as ReturnType<typeof vi.fn>;
const getApplicationValidation = pipelinesApi.getApplicationValidation as ReturnType<
  typeof vi.fn
>;
const getPipelineIr = pipelinesApi.getPipelineIr as ReturnType<typeof vi.fn>;
const listPipelineSchemas = pipelinesApi.listPipelineSchemas as ReturnType<typeof vi.fn>;
const getPipelineOpenApi = pipelinesApi.getPipelineOpenApi as ReturnType<typeof vi.fn>;
const publishPipelineOpenApi = pipelinesApi.publishPipelineOpenApi as ReturnType<
  typeof vi.fn
>;
const putHttpBackendTank = pipelinesApi.putHttpBackendTank as ReturnType<typeof vi.fn>;
const putSqlBackendTank = pipelinesApi.putSqlBackendTank as ReturnType<typeof vi.fn>;
const putSelector = pipelinesApi.putSelector as ReturnType<typeof vi.fn>;
const putPageTank = pipelinesApi.putPageTank as ReturnType<typeof vi.fn>;
const putDatasourceBackend = pipelinesApi.putDatasourceBackend as ReturnType<typeof vi.fn>;
const deleteDatasourceBackend = pipelinesApi.deleteDatasourceBackend as ReturnType<
  typeof vi.fn
>;
const testDatasourceBackendConnection =
  pipelinesApi.testDatasourceBackendConnection as ReturnType<typeof vi.fn>;
const putWebhookHooks = pipelinesApi.putWebhookHooks as ReturnType<typeof vi.fn>;
const getHooks = pipelinesApi.getHooks as ReturnType<typeof vi.fn>;
const putHooks = pipelinesApi.putHooks as ReturnType<typeof vi.fn>;
const listExtensionsMock = listExtensions as ReturnType<typeof vi.fn>;
const putFilterGroup = pipelinesApi.putFilterGroup as ReturnType<typeof vi.fn>;
const putMapper = pipelinesApi.putMapper as ReturnType<typeof vi.fn>;
const guessPipelineMapper = pipelinesApi.guessPipelineMapper as ReturnType<typeof vi.fn>;
const putUpdater = pipelinesApi.putUpdater as ReturnType<typeof vi.fn>;
const createPipelineResource = pipelinesApi.createPipelineResource as ReturnType<typeof vi.fn>;
const copyPipelineResource = pipelinesApi.copyPipelineResource as ReturnType<typeof vi.fn>;
const createPipelineResourceFromTable = pipelinesApi.createPipelineResourceFromTable as ReturnType<
  typeof vi.fn
>;
const listDatabaseExplorerDatasources =
  databaseExplorerApi.listDatabaseExplorerDatasources as ReturnType<typeof vi.fn>;
const listDatabaseExplorerTables =
  databaseExplorerApi.listDatabaseExplorerTables as ReturnType<typeof vi.fn>;
const listDatabaseExplorerColumns =
  databaseExplorerApi.listDatabaseExplorerColumns as ReturnType<typeof vi.fn>;
const listApplicationFiles = applicationFilesApi.listApplicationFiles as ReturnType<typeof vi.fn>;
const putTransactionMode = pipelinesApi.putTransactionMode as ReturnType<typeof vi.fn>;
const putBinaryResource = pipelinesApi.putBinaryResource as ReturnType<typeof vi.fn>;
const retrieveBinaryResource = pipelinesApi.retrieveBinaryResource as ReturnType<
  typeof vi.fn
>;
const updatePipelineApplicationMetadata =
  pipelinesApi.updatePipelineApplicationMetadata as ReturnType<typeof vi.fn>;
const promotePipelineToNativeIr = pipelinesApi.promotePipelineToNativeIr as ReturnType<
  typeof vi.fn
>;
const putResultPage = pipelinesApi.putResultPage as ReturnType<typeof vi.fn>;
const putTracing = pipelinesApi.putTracing as ReturnType<typeof vi.fn>;
const getSecurity = pipelinesApi.getSecurity as ReturnType<typeof vi.fn>;
const putSecurity = pipelinesApi.putSecurity as ReturnType<typeof vi.fn>;
const getHttpDiagnostics = pipelinesApi.getHttpDiagnostics as ReturnType<typeof vi.fn>;
const testNotifier = pipelinesApi.testNotifier as ReturnType<typeof vi.fn>;
const getPager = pipelinesApi.getPager as ReturnType<typeof vi.fn>;
const putPager = pipelinesApi.putPager as ReturnType<typeof vi.fn>;
const getLastTrace = pipelinesApi.getLastTrace as ReturnType<typeof vi.fn>;
const deletePipelineApplication = pipelinesApi.deletePipelineApplication as ReturnType<
  typeof vi.fn
>;

const sampleDetail = {
  id: 1,
  name: "sys_cmpDocuments",
  description: "System content editor app",
  enabled: true,
  active: false,
  hidden: false,
  appType: "CONTENT_EDITOR",
  appRoot: "sys_cmpDocuments",
  version: "8.2",
  dataSets: [
    {
      name: "contenteditor",
      kind: "DATASET",
      requestPage: "contenteditor.html",
      description: "CE",
    },
  ],
  designGaps: [
    {
      code: "PIPE_IR_GRAPH_WRITE_UNSUPPORTED",
      message: "Pipe IR graph editor / classic XML write not supported",
    },
  ],
};

function renderDetail(isAdmin = true) {
  return render(
    <BootstrapProvider
      value={{
        userName: isAdmin ? "admin" : "editor",
        locale: "en-us",
        entry: "developer",
        isAdmin,
        isDesigner: true,
        isWidgetBuilderActive: false,
        allowExternalAvatarFetch: true,
      }}
    >
      <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={() => undefined} />
    </BootstrapProvider>,
  );
}

function renderDetailWithDeleted(isAdmin = true, onDeleted?: (name: string) => void) {
  return render(
    <BootstrapProvider
      value={{
        userName: isAdmin ? "admin" : "editor",
        locale: "en-us",
        entry: "developer",
        isAdmin,
        isDesigner: true,
        isWidgetBuilderActive: false,
        allowExternalAvatarFetch: true,
      }}
    >
      <PipelineDetailPanel
        idOrName="sys_cmpDocuments"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />
    </BootstrapProvider>,
  );
}

function renderDetailById(idOrName: string) {
  return render(
    <BootstrapProvider
      value={{
        userName: "admin",
        locale: "en-us",
        entry: "developer",
        isAdmin: true,
        isDesigner: true,
        isWidgetBuilderActive: false,
        allowExternalAvatarFetch: true,
      }}
    >
      <PipelineDetailPanel idOrName={idOrName} onBack={() => undefined} />
    </BootstrapProvider>,
  );
}

describe("PipelineDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getApplicationDetail.mockReset();
    setApplicationEnabled.mockReset();
    startApplication.mockReset();
    stopApplication.mockReset();
    executeResource.mockReset();
    testInvokeResource.mockReset();
    getApplicationValidation.mockReset();
    getPipelineIr.mockReset();
    getPipelineOpenApi.mockReset();
    publishPipelineOpenApi.mockReset();
    putHttpBackendTank.mockReset();
    putSqlBackendTank.mockReset();
    putSelector.mockReset();
    putPageTank.mockReset();
    putDatasourceBackend.mockReset();
    deleteDatasourceBackend.mockReset();
    testDatasourceBackendConnection.mockReset();
    putWebhookHooks.mockReset();
    getHooks.mockReset();
    getHooks.mockResolvedValue({ pre: [], post: [] });
    putHooks.mockReset();
    listExtensionsMock.mockReset();
    listExtensionsMock.mockResolvedValue([]);
    putFilterGroup.mockReset();
    putMapper.mockReset();
    guessPipelineMapper.mockReset();
    createPipelineResource.mockReset();
    copyPipelineResource.mockReset();
    createPipelineResourceFromTable.mockReset();
    listDatabaseExplorerDatasources.mockReset();
    listDatabaseExplorerDatasources.mockResolvedValue([]);
    listDatabaseExplorerTables.mockReset();
    listDatabaseExplorerTables.mockResolvedValue([]);
    listDatabaseExplorerColumns.mockReset();
    listDatabaseExplorerColumns.mockResolvedValue([]);
    listApplicationFiles.mockReset();
    listApplicationFiles.mockResolvedValue([]);
    listPipelineSchemas.mockReset();
    listPipelineSchemas.mockResolvedValue([]);
    putUpdater.mockReset();
    putTransactionMode.mockReset();
    putBinaryResource.mockReset();
    retrieveBinaryResource.mockReset();
    updatePipelineApplicationMetadata.mockReset();
    updatePipelineApplicationMetadata.mockResolvedValue({
      ...sampleDetail,
      description: "Edited description",
    });
    promotePipelineToNativeIr.mockReset();
    promotePipelineToNativeIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      app: { name: "sys_cmpDocuments" },
      resources: [],
    });
    putResultPage.mockReset();
    putTracing.mockReset();
    getSecurity.mockReset();
    getSecurity.mockResolvedValue({ acl: [], notifierRecipients: [] });
    getHttpDiagnostics.mockReset();
    getHttpDiagnostics.mockResolvedValue({
      configured: false,
      loopbackOnly: true,
      allowedHosts: [],
      invalidEntries: [],
    });
    testNotifier.mockReset();
    testNotifier.mockResolvedValue({
      status: "skipped",
      appName: "sys_cmpDocuments",
      server: "",
      recipientCount: 0,
      reason: "notifier not configured",
    });
    putSecurity.mockReset();
    putSecurity.mockResolvedValue({ acl: [], notifierRecipients: [] });
    getPager.mockReset();
    putPager.mockReset();
    getLastTrace.mockReset();
    deletePipelineApplication.mockReset();
    getPipelineIr.mockResolvedValue({ irVersion: "1.0", source: "NATIVE", resources: [] });
    getPipelineOpenApi.mockResolvedValue(
      'openapi: "3.0.3"\npaths:\n  /pipelines/sys_cmpDocuments/resources/contenteditor/execute:\n',
    );
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
    });
    putSqlBackendTank.mockImplementation(async (_app: string, _resource: string, body: unknown) => body);
    putSelector.mockImplementation(async (_app: string, _resource: string, body: unknown) => body);
    putPageTank.mockImplementation(async (_app: string, _resource: string, body: unknown) => body);
    putDatasourceBackend.mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
      connectionOk: true,
      connectionMessage: "Datasource connection test succeeded for 'cms'",
    });
    testDatasourceBackendConnection.mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
      connectionOk: true,
      connectionMessage: "Datasource connection test succeeded for 'cms'",
    });
    deleteDatasourceBackend.mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
      connectionMessage: "Datasource backend removed for 'cms'",
    });
    putWebhookHooks.mockResolvedValue({
      preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      postUrl: "http://127.0.0.1/pipeline-webhook-fixture",
      httpMethod: "POST",
    });
    putBinaryResource.mockResolvedValue({
      path: "pipeline-binary-fixture",
      contentType: "text/plain",
    });
    retrieveBinaryResource.mockResolvedValue({
      bytes: new TextEncoder().encode("PIPE-BIN-FIXTURE\n"),
      contentType: "text/plain",
    });
    putResultPage.mockResolvedValue({
      stylesheetUri: "pipeline-xsl-result-fixture",
      requestExtension: ".html",
      mimeType: "text/html",
    });
    putTracing.mockResolvedValue({ enabled: true });
    getPager.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    deletePipelineApplication.mockResolvedValue(undefined);
    getLastTrace.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    putFilterGroup.mockResolvedValue({
      type: "GROUP",
      op: "AND",
      children: [
        {
          type: "PREDICATE",
          leftKind: "COLUMN",
          left: "sku",
          operator: "=",
          rightKind: "LITERAL",
          right: "SKU-1",
        },
        {
          type: "GROUP",
          op: "OR",
          children: [
            {
              type: "PREDICATE",
              leftKind: "COLUMN",
              left: "qty",
              operator: "=",
              rightKind: "LITERAL",
              right: "3",
            },
            {
              type: "PREDICATE",
              leftKind: "COLUMN",
              left: "qty",
              operator: "=",
              rightKind: "LITERAL",
              right: "99",
            },
          ],
        },
      ],
    });
    // Soft-empty when validation tip is not merged (default for most tests).
    getApplicationValidation.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    putMapper.mockResolvedValue({
      mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
      allowEmptyDocReturn: false,
    });
    putUpdater.mockResolvedValue({
      allowInsert: true,
      allowUpdate: false,
      allowDelete: false,
    });
    putTransactionMode.mockResolvedValue({ mode: "row" });
  });

  afterEach(() => {
    cleanup();
  });

  it("loads detail on success and supports back", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={onBack} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe(
      "sys_cmpDocuments",
    );
    const datasetsTable = screen.getByTestId("developer-pipe-datasets-table");
    expect(datasetsTable.tagName).toBe("TABLE");
    expect(datasetsTable.querySelectorAll("thead th")).toHaveLength(4);
    expect(datasetsTable.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-ds-row-0").tagName).toBe("TR");
    expect(screen.getByText("contenteditor.html")).toBeTruthy();
    const pipeGaps = screen.getByTestId("developer-pipe-gaps");
    expect(pipeGaps.textContent).toContain("Pipe IR graph editor / classic XML write not supported");
    expect(
      pipeGaps.querySelector(
        'li[data-gap-code="PIPE_IR_GRAPH_WRITE_UNSUPPORTED"]',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-meta-running").textContent).toBe(
      DEV_MSG.NO,
    );
    expect(getApplicationDetail).toHaveBeenCalledWith("sys_cmpDocuments");
    fireEvent.click(screen.getByTestId("developer-pipe-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows Admin Start/Stop chrome and starts when stopped", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    startApplication.mockResolvedValue({
      ...sampleDetail,
      active: true,
      designGaps: sampleDetail.designGaps,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-lifecycle").getAttribute("aria-label")).toBe(
      DEV_MSG.PIPE_LIFECYCLE_TOOLBAR_ARIA,
    );
    const startBtn = screen.getByTestId("developer-pipe-start") as HTMLButtonElement;
    const stopBtn = screen.getByTestId("developer-pipe-stop") as HTMLButtonElement;
    expect(startBtn.disabled).toBe(false);
    expect(stopBtn.disabled).toBe(true);
    fireEvent.click(startBtn);
    await waitFor(() => {
      expect(startApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-running").textContent).toBe(
        DEV_MSG.YES,
      );
    });
    expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
      DEV_MSG.PIPE_STARTED,
    );
    expect((screen.getByTestId("developer-pipe-start") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-pipe-stop") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("stops a running application and refreshes active", async () => {
    getApplicationDetail.mockResolvedValue({ ...sampleDetail, active: true });
    stopApplication.mockResolvedValue({ ...sampleDetail, active: false });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-stop")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-stop"));
    await waitFor(() => {
      expect(stopApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-running").textContent).toBe(
        DEV_MSG.NO,
      );
    });
    expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
      DEV_MSG.PIPE_STOPPED,
    );
  });

  it("hides Start/Stop, Test invoke, and Problems chrome for non-Admin", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-lifecycle")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-start")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-stop")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-invoke")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-http")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-webhook")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-hooks")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-mapper")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-binary")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-problems")).toBeNull();
    expect(getApplicationValidation).not.toHaveBeenCalled();
  });

  it("disables Start when application is disabled", async () => {
    getApplicationDetail.mockResolvedValue({
      ...sampleDetail,
      enabled: false,
      active: false,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-start")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-pipe-start") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-pipe-stop") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("disables an enabled application and refreshes the Enabled meta", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    setApplicationEnabled.mockResolvedValue({ ...sampleDetail, enabled: false });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-disable")).toBeTruthy();
    });
    const enableBtn = screen.getByTestId("developer-pipe-enable") as HTMLButtonElement;
    const disableBtn = screen.getByTestId("developer-pipe-disable") as HTMLButtonElement;
    expect(enableBtn.disabled).toBe(true);
    expect(disableBtn.disabled).toBe(false);
    fireEvent.click(disableBtn);
    await waitFor(() => {
      expect(setApplicationEnabled).toHaveBeenCalledWith("sys_cmpDocuments", false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-enabled").textContent).toBe(
        DEV_MSG.NO,
      );
    });
    expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
      DEV_MSG.PIPE_DISABLED,
    );
    expect((screen.getByTestId("developer-pipe-enable") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("developer-pipe-disable") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("enables a disabled application and refreshes the Enabled meta", async () => {
    getApplicationDetail.mockResolvedValue({ ...sampleDetail, enabled: false });
    setApplicationEnabled.mockResolvedValue({ ...sampleDetail, enabled: true });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-enable")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-pipe-enable") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("developer-pipe-disable") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-pipe-enable"));
    await waitFor(() => {
      expect(setApplicationEnabled).toHaveBeenCalledWith("sys_cmpDocuments", true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-enabled").textContent).toBe(
        DEV_MSG.YES,
      );
    });
    expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
      DEV_MSG.PIPE_ENABLED,
    );
  });

  it("hides Enable/Disable chrome for non-Admin", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-enable")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-disable")).toBeNull();
  });

  it("shows PIPE_ENABLE_FORBIDDEN on 403 disable", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    setApplicationEnabled.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-disable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-disable"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-error").textContent).toBe(
        DEV_MSG.PIPE_ENABLE_FORBIDDEN,
      );
    });
  });

  it("shows PIPE_FORBIDDEN on 403 start", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    startApplication.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-start")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-start"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-error").textContent).toBe(
        DEV_MSG.PIPE_FORBIDDEN,
      );
    });
  });

  it("clears busy when idOrName changes during an in-flight start", async () => {
    let resolveStart: ((value: typeof sampleDetail) => void) | undefined;
    getApplicationDetail.mockImplementation(async (id: string) => ({
      ...sampleDetail,
      name: id,
      active: false,
    }));
    startApplication.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );

    const { rerender } = render(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={() => undefined} />
      </BootstrapProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-start")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-start"));
    await waitFor(() => {
      expect(startApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    expect((screen.getByTestId("developer-pipe-start") as HTMLButtonElement).disabled).toBe(
      true,
    );

    rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="sys_otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
    });
    expect((screen.getByTestId("developer-pipe-start") as HTMLButtonElement).disabled).toBe(
      false,
    );

    // The stale start now settles after the switch (#8568): its generation is
    // no longer current, so it must not replace the new application's detail,
    // running state, or lifecycle notice.
    await act(async () => {
      resolveStart?.({ ...sampleDetail, name: "sys_cmpDocuments", active: true });
    });
    expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
    expect(screen.getByTestId("developer-pipe-meta-running").textContent).toBe(DEV_MSG.NO);
    expect(screen.queryByTestId("developer-pipe-lifecycle-notice")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-lifecycle-error")).toBeNull();
  });

  it("drops a stale invoke settle after a switch without clearing the new inflight guard (#8568)", async () => {
    getApplicationDetail.mockImplementation(async (id: string) => ({
      ...sampleDetail,
      name: id,
      active: false,
    }));
    let resolveStale: ((value: unknown) => void) | undefined;
    let resolveFresh: ((value: unknown) => void) | undefined;
    executeResource
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
      )
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveFresh = resolve;
          }),
      );

    const bootstrap = {
      userName: "admin",
      locale: "en-us",
      entry: "developer",
      isAdmin: true,
      isDesigner: true,
      isWidgetBuilderActive: false,
      allowExternalAvatarFetch: true,
    };
    const { rerender } = render(
      <BootstrapProvider value={bootstrap}>
        <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-run")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledTimes(1);
    });
    expect(executeResource).toHaveBeenLastCalledWith("sys_cmpDocuments", "contenteditor", {
      params: {},
    });

    rerender(
      <BootstrapProvider value={bootstrap}>
        <PipelineDetailPanel idOrName="sys_otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-run")).toBeTruthy();
    });
    // The new selection starts its own invoke; its inflight guard is now set.
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledTimes(2);
    });
    expect(executeResource).toHaveBeenLastCalledWith("sys_otherApp", "contenteditor", {
      params: {},
    });

    // The previous application's invoke settles late. It must neither render
    // its result under the new application nor clear the new invoke's
    // inflight guard (#8568).
    await act(async () => {
      resolveStale?.({
        appName: "sys_cmpDocuments",
        resourceName: "contenteditor",
        kind: "query",
        rowCount: 1,
        rows: [{ marker: "STALE-A" }],
      });
    });
    expect(screen.queryByTestId("developer-pipe-invoke-result")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    expect(executeResource).toHaveBeenCalledTimes(2);

    // The current selection's invoke still completes normally.
    await act(async () => {
      resolveFresh?.({
        appName: "sys_otherApp",
        resourceName: "contenteditor",
        kind: "query",
        rowCount: 1,
        rows: [{ marker: "FRESH-B" }],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-result").textContent).toContain("FRESH-B");
    });
    expect(screen.getByTestId("developer-pipe-invoke-result").textContent).not.toContain(
      "STALE-A",
    );
  });

  it("drops a stale start rejection after a switch (#8568)", async () => {
    getApplicationDetail.mockImplementation(async (id: string) => ({
      ...sampleDetail,
      name: id,
      active: false,
    }));
    let rejectStart: ((err: unknown) => void) | undefined;
    startApplication.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectStart = reject;
        }),
    );

    const bootstrap = {
      userName: "admin",
      locale: "en-us",
      entry: "developer",
      isAdmin: true,
      isDesigner: true,
      isWidgetBuilderActive: false,
      allowExternalAvatarFetch: true,
    };
    const { rerender } = render(
      <BootstrapProvider value={bootstrap}>
        <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-start")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-start"));
    await waitFor(() => {
      expect(startApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });

    rerender(
      <BootstrapProvider value={bootstrap}>
        <PipelineDetailPanel idOrName="sys_otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
    });

    await act(async () => {
      rejectStart?.({ status: 500, statusText: "Internal Server Error", body: null });
    });
    expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
    expect(screen.getByTestId("developer-pipe-meta-running").textContent).toBe(DEV_MSG.NO);
    expect(screen.queryByTestId("developer-pipe-lifecycle-error")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-lifecycle-notice")).toBeNull();
  });

  it("shows empty datasets section when detail has none", async () => {
    getApplicationDetail.mockResolvedValue({
      ...sampleDetail,
      dataSets: [],
      designGaps: undefined,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasets-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-datasets-empty").textContent).toBe(
      DEV_MSG.PIPE_NONE,
    );
    expect(screen.queryByTestId("developer-pipe-datasets-table")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-gaps")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getApplicationDetail.mockRejectedValue(new SessionRedirectError());
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-pipe-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getApplicationDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-detail-error").textContent).toBe(
      `${DEV_MSG.PIPE_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getApplicationDetail.mockRejectedValue(new Error("network down"));
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-detail-error").textContent).toBe(
      `${DEV_MSG.PIPE_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-pipe-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getApplicationDetail.mockRejectedValue("boom");
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-detail-error").textContent).toBe(
      DEV_MSG.PIPE_DETAIL_ERROR,
    );
  });

  it("Admin Test invoke POSTs sample JSON and shows execute result", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      kind: "query",
      rowCount: 1,
      rows: [{ TYPE: "workflow" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke")).toBeTruthy();
    });
    const resourceInput = screen.getByTestId(
      "developer-pipe-invoke-resource",
    ) as HTMLInputElement;
    expect(resourceInput.value).toBe("contenteditor");
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-body"), {
      target: { value: '{"params":{"TYPE":"workflow"}}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        { params: { TYPE: "workflow" } },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-result").textContent).toContain(
        "contenteditor",
      );
    });
    expect(screen.getByTestId("developer-pipe-invoke-result").textContent).toContain(
      "workflow",
    );
  });

  it("shows the paging summary when invoke returns paging metadata (PAG-03)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      kind: "query",
      rowCount: 1,
      rows: [{ TYPE: "workflow" }],
      paging: {
        page: 2,
        pageSize: 1,
        totalCount: 3,
        totalPages: 3,
        first: 1,
        prev: 1,
        next: 3,
        last: 3,
        pages: [1, 2, 3],
      },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-body"), {
      target: { value: '{"params":{},"page":2,"pageSize":1}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        { params: {}, page: 2, pageSize: 1 },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-paging")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-invoke-paging").textContent).toContain("2");
    expect(screen.getByTestId("developer-pipe-invoke-paging").textContent).toContain("3");
  });

  it("hides the paging summary for unpaged invoke results", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      kind: "query",
      rowCount: 1,
      rows: [{ TYPE: "workflow" }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-result")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-invoke-paging")).toBeNull();
  });

  it("shows clear error for invalid invoke JSON and missing resource", async () => {
    getApplicationDetail.mockResolvedValue({ ...sampleDetail, dataSets: [] });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-error").textContent).toBe(
        DEV_MSG.PIPE_INVOKE_RESOURCE_REQUIRED,
      );
    });
    expect(executeResource).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "DatasetQ" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-body"), {
      target: { value: "not-json" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-error").textContent).toBe(
        DEV_MSG.PIPE_INVOKE_BODY_INVALID,
      );
    });
    expect(executeResource).not.toHaveBeenCalled();
  });

  it("Admin saves HTTP backend tank for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const url = screen.getByTestId("developer-pipe-http-url") as HTMLInputElement;
    expect(url.value).toContain("pipeline-http-fixture");
    fireEvent.click(screen.getByTestId("developer-pipe-http-save"));
    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        {
          adapterType: "HTTP",
          url: "http://127.0.0.1/pipeline-http-fixture",
          httpMethod: "GET",
          httpHeaders: {},
          httpParams: {},
          responsePath: "",
        },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-notice").textContent).toBe(
        DEV_MSG.PIPE_HTTP_SAVED,
      );
    });
  });

  it("HTTP save fail-closes on blank URL and cloud 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-url")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-error").textContent).toBe(
        DEV_MSG.PIPE_HTTP_URL_REQUIRED,
      );
    });
    expect(putHttpBackendTank).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "https://erp.example/api/items" },
    });
    putHttpBackendTank.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "HTTP datasource URL must be loopback" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-error").textContent).toMatch(
        /loopback/i,
      );
    });
  });

  it("Admin saves an HTTP write method (POST) for an UPDATE resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "POST",
      httpHeaders: {},
      httpParams: {},
      responsePath: "",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-method")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const method = screen.getByTestId("developer-pipe-http-method") as HTMLSelectElement;
    expect(method.value).toBe("GET");
    fireEvent.change(method, { target: { value: "POST" } });
    fireEvent.click(screen.getByTestId("developer-pipe-http-save"));
    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({
          adapterType: "HTTP",
          url: "http://127.0.0.1/pipeline-http-fixture",
          httpMethod: "POST",
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-notice").textContent).toBe(
        DEV_MSG.PIPE_HTTP_SAVED,
      );
    });
    expect(
      (screen.getByTestId("developer-pipe-http-method") as HTMLSelectElement).value,
    ).toBe("POST");
  });

  it("Pipe IR summary shows the saved HTTP method next to the URL", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            backendTank: {
              present: true,
              adapterType: "HTTP",
              url: "http://127.0.0.1/pipeline-http-fixture",
              httpMethod: "POST",
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-adapter-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-ir-adapter-0").textContent).toContain(
      "POST http://127.0.0.1/pipeline-http-fixture",
    );
  });

  it("normalizePipelineHttpMethod defaults blank to GET and keeps write methods", () => {
    expect(normalizePipelineHttpMethod(null)).toBe("GET");
    expect(normalizePipelineHttpMethod("  ")).toBe("GET");
    expect(normalizePipelineHttpMethod("post")).toBe("POST");
    expect(normalizePipelineHttpMethod("DELETE")).toBe("DELETE");
    expect(normalizePipelineHttpMethod("TRACE")).toBe("GET");
  });

  it("formatNameValueLines/parseNameValueLines round-trip editor lines", () => {
    expect(formatNameValueLines({ "X-Pipe-Test": "yes" }, ":")).toBe("X-Pipe-Test: yes");
    expect(formatNameValueLines({}, "=")).toBe("");
    expect(parseNameValueLines("X-Pipe-Test: yes\n\nX-Status: OPEN", ":")).toEqual({
      ok: true,
      entries: { "X-Pipe-Test": "yes", "X-Status": "OPEN" },
    });
    expect(parseNameValueLines("status=OPEN", "=")).toEqual({
      ok: true,
      entries: { status: "OPEN" },
    });
    expect(parseNameValueLines("no-separator-here", ":").ok).toBe(false);
  });

  it("Admin saves HTTP headers, params, and response path with the tank", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
      httpHeaders: { "X-Pipe-Test": "yes" },
      httpParams: { status: "OPEN" },
      responsePath: "$.data.items",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-headers")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-headers"), {
      target: { value: "X-Pipe-Test: yes" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-http-params"), {
      target: { value: "status=OPEN" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-http-response-path"), {
      target: { value: "$.data.items" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-save"));
    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        {
          adapterType: "HTTP",
          url: "http://127.0.0.1/pipeline-http-fixture",
          httpMethod: "GET",
          httpHeaders: { "X-Pipe-Test": "yes" },
          httpParams: { status: "OPEN" },
          responsePath: "$.data.items",
        },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-notice").textContent).toBe(
        DEV_MSG.PIPE_HTTP_SAVED,
      );
    });
  });

  it("Admin Test invoke POSTs sample JSON with confirm and shows the trace link", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    testInvokeResource.mockResolvedValue({
      result: {
        appName: "sys_cmpDocuments",
        resourceName: "contenteditor",
        kind: "query",
        operation: "http-query",
        rowCount: 1,
        rows: [{ sku: "SKU-1" }],
      },
      traceUri: "http://localhost/Rhythmyx/services/pipelines/sys_cmpDocuments/lastTrace",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-test")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-body"), {
      target: { value: '{"params":{"TYPE":"workflow"}}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-test"));
    await waitFor(() => {
      expect(testInvokeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        { params: { TYPE: "workflow" }, confirm: false },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-result").textContent).toContain(
        "http-query",
      );
    });
    expect(
      screen.getByTestId("developer-pipe-invoke-trace-link").getAttribute("href"),
    ).toContain("lastTrace");

    fireEvent.click(screen.getByTestId("developer-pipe-invoke-confirm"));
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-test"));
    await waitFor(() => {
      expect(testInvokeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        { params: { TYPE: "workflow" }, confirm: true },
      );
    });
  });

  it("Test invoke surfaces the confirm-required 400 without executing", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    testInvokeResource.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Test invoke on an update-kind resource requires explicit confirm" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-test")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-body"), {
      target: { value: '{"rows":[{"TYPE":"workflow"}]}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-test"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-error").textContent).toMatch(
        /confirm/i,
      );
    });
    expect(screen.queryByTestId("developer-pipe-invoke-result")).toBeNull();
  });

  it("Admin saves JDBC datasource backend for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "cms" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-datasource-save"));
    await waitFor(() => {
      expect(putDatasourceBackend).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        adapterType: "JDBC",
        datasourceId: "cms",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-notice").textContent).toContain(
        "cms",
      );
    });
  });

  it("datasource save fail-closes on blank id and named 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-id")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-datasource-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-error").textContent).toBe(
        DEV_MSG.PIPE_DATASOURCE_ID_REQUIRED,
      );
    });
    expect(putDatasourceBackend).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "shadow" },
    });
    putDatasourceBackend.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Datasource 'shadow' is not allow-listed" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-datasource-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-error").textContent).toMatch(
        /allow-listed/i,
      );
    });
  });

  it("datasource connection-test surfaces named failure without saving", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-test")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "cms" },
    });
    testDatasourceBackendConnection.mockResolvedValue({
      adapterType: "JDBC",
      datasourceId: "cms",
      connectionOk: false,
      connectionMessage: "Datasource connection test failed for 'cms'",
    });
    fireEvent.click(screen.getByTestId("developer-pipe-datasource-test"));
    await waitFor(() => {
      expect(testDatasourceBackendConnection).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        { adapterType: "JDBC", datasourceId: "cms" },
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-error").textContent).toContain(
        "cms",
      );
    });
    expect(putDatasourceBackend).not.toHaveBeenCalled();
  });

  it("datasource delete removes the binding and clears the input", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-datasource-delete"));
    await waitFor(() => {
      expect(deleteDatasourceBackend).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-notice").textContent).toContain(
        "cms",
      );
    });
    expect(
      (screen.getByTestId("developer-pipe-datasource-id") as HTMLInputElement).value,
    ).toBe("");
  });

  it("datasource id input derives from the selected resource IR binding", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        { name: "other", kind: "QUERY", stages: {} },
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            backendTank: { present: true, adapterType: "JDBC", datasourceId: "cms" },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-datasource-id")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-datasource-id") as HTMLInputElement).value,
      ).toBe("cms");
    });
  });

  it("Admin saves SQL backend tables and joins for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-alias-0"), {
      target: { value: "L" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-name-0"), {
      target: { value: "PSX_ADMINLOOKUP" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-sql-table-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-alias-1"), {
      target: { value: "X" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-name-1"), {
      target: { value: "PSX_LOOKUP_EXTRA" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-sql-join-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-sql-join-type-0"), {
      target: { value: "LEFT" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-sql-join-left-0"), {
      target: { value: "L.NAME" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-sql-join-right-0"), {
      target: { value: "X.LOOKUP_NAME" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-sql-tank-save"));
    await waitFor(() => {
      expect(putSqlBackendTank).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        tables: [
          { alias: "L", table: "PSX_ADMINLOOKUP", datasource: "" },
          { alias: "X", table: "PSX_LOOKUP_EXTRA", datasource: "" },
        ],
        joins: [{ joinType: "LEFT", left: "L.NAME", right: "X.LOOKUP_NAME" }],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank-notice")).toBeTruthy();
    });
  });

  it("sql tank save fail-closes with no named table", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-sql-tank-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank-error").textContent).toBe(
        DEV_MSG.PIPE_SQL_TANK_TABLE_REQUIRED,
      );
    });
    expect(putSqlBackendTank).not.toHaveBeenCalled();
  });

  it("clears a lingering SQL tank error banner when switching between existing resources (#8321)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: { backendTank: { present: true, adapterType: "SQL" } },
        },
        {
          name: "other-resource",
          kind: "QUERY",
          stages: { backendTank: { present: true, adapterType: "SQL" } },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-sql-tank-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank-error").textContent).toBe(
        DEV_MSG.PIPE_SQL_TANK_TABLE_REQUIRED,
      );
    });

    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "other-resource" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-pipe-sql-tank-error")).toBeNull();
    });
  });

  it("keeps the SQL tank success notice on IR refresh but clears it when switching between existing resources (#8321)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockImplementation(async () => ({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: { backendTank: { present: true, adapterType: "SQL" } },
        },
        {
          name: "other-resource",
          kind: "QUERY",
          stages: { backendTank: { present: true, adapterType: "SQL" } },
        },
      ],
    }));
    putSqlBackendTank.mockResolvedValue({
      tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
      joins: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank")).toBeTruthy();
    });
    const irCallsBeforeSave = getPipelineIr.mock.calls.length;
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-alias-0"), {
      target: { value: "L" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-sql-table-name-0"), {
      target: { value: "PSX_ADMINLOOKUP" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-sql-tank-save"));
    await waitFor(() => {
      expect(putSqlBackendTank).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(getPipelineIr.mock.calls.length).toBeGreaterThan(irCallsBeforeSave);
    });
    // IR refresh for the same resource must not clear the success notice.
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-tank-notice").textContent).toBe(
        DEV_MSG.PIPE_SQL_TANK_SAVED,
      );
    });

    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "other-resource" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-pipe-sql-tank-notice")).toBeNull();
    });
  });

  it("sql tank hydrates tables and joins from the IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            backendTank: {
              present: true,
              adapterType: "SQL",
              tables: [
                { alias: "L", table: "PSX_ADMINLOOKUP" },
                { alias: "X", table: "PSX_LOOKUP_EXTRA" },
              ],
              joins: [{ joinType: "LEFT", left: "L.NAME", right: "X.LOOKUP_NAME" }],
              joinCount: 1,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-table-name-0")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("PSX_ADMINLOOKUP");
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-1") as HTMLInputElement).value,
      ).toBe("PSX_LOOKUP_EXTRA");
      expect(
        (screen.getByTestId("developer-pipe-sql-join-left-0") as HTMLInputElement).value,
      ).toBe("L.NAME");
      expect(
        (screen.getByTestId("developer-pipe-sql-join-right-0") as HTMLInputElement).value,
      ).toBe("X.LOOKUP_NAME");
    });
  });

  it("isSqlHttpTankConflict only matches the HTTP tank validation 409", () => {
    expect(
      isSqlHttpTankConflict({
        status: 409,
        body: { message: "Resource already has an HTTP backend tank" },
      }),
    ).toBe(true);
    expect(
      isSqlHttpTankConflict({
        status: 409,
        body: { message: "Application locked by admin2" },
      }),
    ).toBe(false);
    expect(isSqlHttpTankConflict({ status: 400, body: { message: "x" } })).toBe(false);
    expect(isSqlHttpTankConflict(null)).toBe(false);
  });

  it("buildSqlBackendTankSavePayload round-trips table datasource and drops cleared rows", () => {
    const kept = buildSqlBackendTankSavePayload(
      [{ alias: "L", table: "PSX_ADMINLOOKUP", datasource: "jdbc/RhythmyxData" }],
      [],
    );
    expect(kept).toEqual({
      ok: true,
      tables: [{ alias: "L", table: "PSX_ADMINLOOKUP", datasource: "jdbc/RhythmyxData" }],
      joins: [],
    });
    const dropped = buildSqlBackendTankSavePayload(
      [{ alias: "", table: "", datasource: "jdbc/RhythmyxData" }],
      [],
    );
    expect(dropped.ok).toBe(false);
  });

  it("Admin saves selector native statement and DISTINCT", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-selector")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-selector-native"), {
      target: { value: "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-selector-distinct"));
    fireEvent.click(screen.getByTestId("developer-pipe-selector-save"));
    await waitFor(() => {
      expect(putSelector).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        nativeStatement: "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id",
        unique: true,
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-selector-notice")).toBeTruthy();
    });
  });

  it("selector save surfaces server validation errors", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putSelector.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Native SQL escape hatch rejects multi-statement / semicolon SQL" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-selector")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-selector-native"), {
      target: { value: "SELECT 1; DELETE FROM CONTENTSTATUS" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-selector-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-selector-error").textContent).toMatch(
        /multi-statement/i,
      );
    });
  });

  it("selector hydrates native statement and DISTINCT from the IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            selector: {
              present: true,
              method: "nativeStatement",
              nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
              unique: true,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-selector-native") as HTMLTextAreaElement).value,
      ).toBe("SELECT contentid FROM CONTENTSTATUS");
      expect(
        (screen.getByTestId("developer-pipe-selector-distinct") as HTMLInputElement).checked,
      ).toBe(true);
    });
  });

  it("Admin saves Page Data Tank schema and action field", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-page-tank")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-page-tank-schema"), {
      target: { value: "http://localhost/schema/content.dtd" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-page-tank-action-field"), {
      target: { value: "action" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-page-tank-save"));
    await waitFor(() => {
      expect(putPageTank).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        schemaSource: "http://localhost/schema/content.dtd",
        actionTypeXmlField: "action",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-page-tank-notice")).toBeTruthy();
    });
  });

  it("page tank hydrates schema source and action field from the IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            pageTank: {
              present: true,
              schemaSource: "http://localhost/schema/content.dtd",
              actionTypeXmlField: "action",
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-page-tank-schema") as HTMLInputElement).value,
      ).toBe("http://localhost/schema/content.dtd");
      expect(
        (screen.getByTestId("developer-pipe-page-tank-action-field") as HTMLInputElement).value,
      ).toBe("action");
    });
  });

  it("document field paths parse slash, JSONPath, and dotted spellings alike (#8405)", () => {
    expect(parseDocumentFieldPath("address/city")).toEqual(["address", "city"]);
    expect(parseDocumentFieldPath("$.address.city")).toEqual(["address", "city"]);
    expect(parseDocumentFieldPath("link/@url")).toEqual(["link", "url"]);
    expect(parseDocumentFieldPath("not a path!")).toEqual([]);
    const tree = buildDocumentFieldTree([
      "sku",
      "address/city",
      "$.address.zip",
      "link/@url",
    ]);
    const byName = Object.fromEntries(tree.map((n) => [n.name, n]));
    expect(byName.sku.children).toEqual([]);
    expect(byName.url).toBeDefined();
    expect(byName.address.children.map((c) => c.name).sort()).toEqual(["city", "zip"]);
    expect(byName.address.children.find((c) => c.name === "city")?.path).toBe("address.city");
  });

  it("page tank JSON Schema contract hydrates and saves only changed fields (#8405)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            pageTank: {
              present: true,
              schemaSource: "http://localhost/schema/content.dtd",
              actionTypeXmlField: "action",
              jsonSchema: '{"type":"object"}',
              jsonSchemaRef: "schemas/item.json",
              jsonSchemaEnabled: true,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-page-tank-json-schema") as HTMLTextAreaElement)
          .value,
      ).toBe('{"type":"object"}');
      expect(
        (screen.getByTestId("developer-pipe-page-tank-json-schema-ref") as HTMLInputElement)
          .value,
      ).toBe("schemas/item.json");
      expect(
        (screen.getByTestId("developer-pipe-page-tank-json-schema-enabled") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-page-tank-json-schema"), {
      target: { value: '{"type":"object","required":["address"]}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-page-tank-save"));
    await waitFor(() => {
      expect(putPageTank).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        jsonSchema: '{"type":"object","required":["address"]}',
      });
    });
    const sent = putPageTank.mock.calls[0][2] as Record<string, unknown>;
    expect("jsonSchemaEnabled" in sent).toBe(false);
    expect("schemaSource" in sent).toBe(false);
  });

  it("selector saves only the changed field so an untouched native statement is preserved", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            selector: {
              present: true,
              method: "nativeStatement",
              nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
              unique: true,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-selector-native") as HTMLTextAreaElement).value,
      ).toBe("SELECT contentid FROM CONTENTSTATUS");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-selector-distinct"));
    fireEvent.click(screen.getByTestId("developer-pipe-selector-save"));
    await waitFor(() => {
      expect(putSelector).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        unique: false,
      });
    });
    const sent = putSelector.mock.calls[0][2] as Record<string, unknown>;
    expect("nativeStatement" in sent).toBe(false);
  });

  it("page tank saves only the changed field so a classic schema source is preserved", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            pageTank: {
              present: true,
              schemaSource: "file:sys_Lookup.dtd",
              actionTypeXmlField: "action",
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-page-tank-schema") as HTMLInputElement).value,
      ).toBe("file:sys_Lookup.dtd");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-page-tank-action-field"), {
      target: { value: "newAction" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-page-tank-save"));
    await waitFor(() => {
      expect(putPageTank).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        actionTypeXmlField: "newAction",
      });
    });
    const sent = putPageTank.mock.calls[0][2] as Record<string, unknown>;
    expect("schemaSource" in sent).toBe(false);
  });

  it("sql tank resets to blank for a resource with no stored tank", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            backendTank: {
              present: true,
              adapterType: "SQL",
              tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
              joins: [],
              joinCount: 0,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("PSX_ADMINLOOKUP");
    });
    // A brand-new resource name with no stored tank resets the editor instead
    // of leaking the previously viewed resource's tables.
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "brandnew" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("");
    });
  });

  it("cancel after switching to a new resource keeps the blank sql tank", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            backendTank: {
              present: true,
              adapterType: "SQL",
              tables: [{ alias: "L", table: "PSX_ADMINLOOKUP" }],
              joins: [],
              joinCount: 0,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("PSX_ADMINLOOKUP");
    });
    // Hold the edit lock, then switch to a brand-new resource with no stored
    // tank: the editor resets to blank and the snapshot follows, so cancel
    // must not restore the previous resource's tables.
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "brandnew" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-sql-table-name-0") as HTMLInputElement).value,
      ).toBe("");
    });
    expect(screen.queryByTestId("developer-pipe-sql-join-type-0")).toBeNull();
  });

  it("cancel after switching to a new resource keeps the blank selector and page tank", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "QUERY",
          stages: {
            selector: {
              present: true,
              method: "nativeStatement",
              nativeStatement: "SELECT contentid FROM CONTENTSTATUS",
              unique: true,
            },
            pageTank: {
              present: true,
              schemaSource: "http://localhost/schema/content.dtd",
              actionTypeXmlField: "action",
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-selector-native") as HTMLTextAreaElement).value,
      ).toBe("SELECT contentid FROM CONTENTSTATUS");
    });
    // Hold the edit lock, then switch to a brand-new resource: the editor and
    // the draft snapshot reset together, so cancel must not restore the
    // previous resource's selector or page tank.
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "brandnew" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-selector-native") as HTMLTextAreaElement).value,
      ).toBe("");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-selector-native") as HTMLTextAreaElement).value,
      ).toBe("");
      expect(
        (screen.getByTestId("developer-pipe-page-tank-schema") as HTMLInputElement).value,
      ).toBe("");
      expect(
        (screen.getByTestId("developer-pipe-page-tank-action-field") as HTMLInputElement).value,
      ).toBe("");
    });
  });

  it("loads lifecycle hooks from GET and saves ordered authored hooks", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getHooks.mockResolvedValue({
      pre: [
        {
          name: "first",
          extensionRef: "Java/global/percussion/system/sys_emptyDoc",
          condition: "TYPE == locale",
          onError: "CONTINUE",
          parameters: [
            { name: "mode", value: "run", source: "LITERAL", valueType: "STRING" },
          ],
        },
      ],
      post: [],
    });
    listExtensionsMock.mockResolvedValue([
      { fqn: "Java/global/percussion/system/sys_emptyDoc" },
      { fqn: "builtin/pipeline/sys_markResult" },
    ]);
    putHooks.mockImplementation(async (_app: string, _resource: string, body: unknown) => body);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
      ).toBe("Java/global/percussion/system/sys_emptyDoc");
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-condition") as HTMLInputElement).value,
      ).toBe("TYPE == locale");
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-on-error") as HTMLSelectElement).value,
      ).toBe("CONTINUE");
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-param-0-name") as HTMLInputElement).value,
      ).toBe("mode");
    });
    await waitFor(() => {
      const datalist = document.getElementById("developer-pipe-hooks-extensions");
      expect(
        datalist?.querySelector(
          'option[value="Java/global/percussion/system/sys_emptyDoc"]',
        ),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-1-extension"), {
      target: { value: " builtin/pipeline/sys_setRequestParam " },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-1-name"), {
      target: { value: " second " },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-1-on-error"), {
      target: { value: "CONTINUE" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-1-param-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-1-param-0-name"), {
      target: { value: "flag" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-1-param-0-value"), {
      target: { value: "yes" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-1-up"));

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-extension"), {
      target: { value: "builtin/pipeline/sys_markResult" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-0-param-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-param-0-name"), {
      target: { value: "tag" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-param-0-value"), {
      target: { value: "post-ok" },
    });

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    await waitFor(() => {
      expect(putHooks).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        pre: [
          {
            name: "second",
            extensionRef: "builtin/pipeline/sys_setRequestParam",
            parameters: [
              { name: "flag", value: "yes", source: "LITERAL", valueType: "STRING" },
            ],
            onError: "CONTINUE",
          },
          {
            name: "first",
            extensionRef: "Java/global/percussion/system/sys_emptyDoc",
            parameters: [
              { name: "mode", value: "run", source: "LITERAL", valueType: "STRING" },
            ],
            condition: "TYPE == locale",
            onError: "CONTINUE",
          },
        ],
        post: [
          {
            extensionRef: "builtin/pipeline/sys_markResult",
            parameters: [
              { name: "tag", value: "post-ok", source: "LITERAL", valueType: "STRING" },
            ],
            onError: "FAIL",
          },
        ],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks-notice").textContent).toBe(
        DEV_MSG.PIPE_HOOKS_SAVED,
      );
    });
  });

  it("lifecycle hooks save fail-closes blank refs and invalid param values", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getHooks.mockResolvedValue({
      pre: [
        {
          extensionRef: "builtin/pipeline/sys_setRequestParam",
          onError: "FAIL",
          parameters: [],
        },
      ],
      post: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
      ).toBe("builtin/pipeline/sys_setRequestParam");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-extension"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks-error").textContent).toBe(
        DEV_MSG.PIPE_HOOKS_REF_REQUIRED,
      );
    });
    expect(putHooks).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-extension"), {
      target: { value: "builtin/pipeline/sys_setRequestParam" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-pre-0-param-add"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks-error").textContent).toBe(
        DEV_MSG.PIPE_HOOKS_PARAM_NAME_REQUIRED,
      );
    });
    expect(putHooks).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-param-0-name"), {
      target: { value: "count" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-param-0-type"), {
      target: { value: "NUMBER" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-param-0-value"), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks-error").textContent).toBe(
        DEV_MSG.PIPE_HOOKS_PARAM_NUMBER_INVALID,
      );
    });
    expect(putHooks).not.toHaveBeenCalled();
  });

  it("cancels lifecycle hook edits back to the loaded snapshot", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getHooks.mockResolvedValue({
      pre: [
        {
          extensionRef: "Java/global/percussion/system/sys_emptyDoc",
          onError: "FAIL",
          parameters: [],
        },
      ],
      post: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
      ).toBe("Java/global/percussion/system/sys_emptyDoc");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-pre-0-extension"), {
      target: { value: "builtin/pipeline/sys_fail" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-hooks-pre-0-extension") as HTMLInputElement).value,
      ).toBe("Java/global/percussion/system/sys_emptyDoc");
    });
    expect(putHooks).not.toHaveBeenCalled();
  });

  it("Admin saves webhook hooks for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-webhook")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const pre = screen.getByTestId("developer-pipe-webhook-pre") as HTMLInputElement;
    expect(pre.value).toContain("pipeline-webhook-fixture");
    fireEvent.click(screen.getByTestId("developer-pipe-webhook-save"));
    await waitFor(() => {
      expect(putWebhookHooks).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        preUrl: "http://127.0.0.1/pipeline-webhook-fixture",
        postUrl: "http://127.0.0.1/pipeline-webhook-fixture",
        httpMethod: "POST",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-webhook-notice").textContent).toBe(
        DEV_MSG.PIPE_WEBHOOK_SAVED,
      );
    });
  });

  it("webhook save fail-closes on blank URLs and cloud 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-webhook-pre")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-webhook-pre"), {
      target: { value: "   " },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-webhook-post"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-webhook-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-webhook-error").textContent).toBe(
        DEV_MSG.PIPE_WEBHOOK_URL_REQUIRED,
      );
    });
    expect(putWebhookHooks).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-webhook-pre"), {
      target: { value: "https://hooks.example/catch" },
    });
    putWebhookHooks.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "HTTP webhook URL must be loopback" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-webhook-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-webhook-error").textContent).toMatch(
        /loopback/i,
      );
    });
  });

  it("clientMapperRowError fail-closes on blank row fields, passes clean rows", () => {
    expect(clientMapperRowError([])).toBeNull();
    expect(
      clientMapperRowError([{ documentField: "itemSku", backend: "sku" }]),
    ).toBeNull();
    expect(
      clientMapperRowError([{ documentField: "  ", backend: "sku" }]),
    ).toBe(DEV_MSG.PIPE_MAPPER_ROW_REQUIRED);
    expect(
      clientMapperRowError([{ documentField: "itemSku", backend: "  " }]),
    ).toBe(DEV_MSG.PIPE_MAPPER_ROW_REQUIRED);
  });

  it("savedMapperRows falls back to a single empty row on clear", () => {
    expect(savedMapperRows({ mappings: [] })).toEqual([emptyMapperRow()]);
    expect(savedMapperRows(null)).toEqual([emptyMapperRow()]);
    expect(
      savedMapperRows({
        mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }],
      }),
    ).toEqual([{ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" }]);
  });

  // Characterization for the #8459 onSaveMapper complexity extraction: pins the
  // exact wire shaping the inline save mapping produced before extraction.
  it("mapperRowToWire trims fields, defaults blank backendKind to OTHER, omits blank optionals", () => {
    expect(
      mapperRowToWire({ documentField: " itemSku ", backend: " sku ", backendKind: " COLUMN " }),
    ).toEqual({ documentField: "itemSku", backend: "sku", backendKind: "COLUMN" });
    expect(mapperRowToWire({})).toEqual({
      documentField: "",
      backend: "",
      backendKind: "OTHER",
    });
    expect(mapperRowToWire({ documentField: "a", backend: "b", backendKind: "   " })).toEqual({
      documentField: "a",
      backend: "b",
      backendKind: "OTHER",
    });
    const blankOptionals = mapperRowToWire({
      documentField: "a",
      backend: "b",
      condition: "   ",
      transform: "  ",
      transformArgs: [],
    });
    expect(blankOptionals).toEqual({ documentField: "a", backend: "b", backendKind: "OTHER" });
    expect("condition" in blankOptionals).toBe(false);
    expect("transform" in blankOptionals).toBe(false);
    expect("transformArgs" in blankOptionals).toBe(false);
  });

  it("mapperRowToWire keeps trimmed condition/transform/args when present", () => {
    expect(
      mapperRowToWire({
        documentField: "premiumSku",
        backend: "sku",
        backendKind: "COLUMN",
        condition: " qty > 5 ",
        transform: " prefix ",
        transformArgs: [" PRE- ", "x"],
      }),
    ).toEqual({
      documentField: "premiumSku",
      backend: "sku",
      backendKind: "COLUMN",
      condition: "qty > 5",
      transform: "prefix",
      transformArgs: ["PRE-", "x"],
    });
  });

  it("buildMapperSaveBody preserves row order, clear-stage empty list, and allowEmpty flag", () => {
    expect(buildMapperSaveBody([], true)).toEqual({
      mappings: [],
      allowEmptyDocReturn: true,
    });
    expect(
      buildMapperSaveBody(
        [
          { documentField: " itemName ", backend: "name" },
          { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
        ],
        false,
      ),
    ).toEqual({
      mappings: [
        { documentField: "itemName", backend: "name", backendKind: "OTHER" },
        { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
      ],
      allowEmptyDocReturn: false,
    });
  });

  it("Admin saves mapper rows for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-doc-0"), {
      target: { value: "itemSku" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-backend-0"), {
      target: { value: "sku" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-save"));
    await waitFor(() => {
      expect(putMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        mappings: [{ documentField: "itemSku", backend: "sku", backendKind: "OTHER" }],
        allowEmptyDocReturn: false,
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper-notice").textContent).toBe(
        DEV_MSG.PIPE_MAPPER_SAVED,
      );
    });
  });

  it("Admin mapper rows prefill from stored IR and reorder", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "query",
          stages: {
            mapper: {
              present: true,
              allowEmptyDocReturn: true,
              mappings: [
                { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
                { documentField: "itemName", backend: "name", backendKind: "OTHER" },
              ],
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-mapper-doc-0") as HTMLInputElement).value,
      ).toBe("itemSku");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    expect(
      (screen.getByTestId("developer-pipe-mapper-backend-1") as HTMLInputElement).value,
    ).toBe("name");
    expect(
      (screen.getByTestId("developer-pipe-mapper-allow-empty") as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-down-0"));
    expect(
      (screen.getByTestId("developer-pipe-mapper-doc-0") as HTMLInputElement).value,
    ).toBe("itemName");
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-save"));
    await waitFor(() => {
      expect(putMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        mappings: [
          { documentField: "itemName", backend: "name", backendKind: "OTHER" },
          { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
        ],
        allowEmptyDocReturn: true,
      });
    });
  });

  it("Admin clears all mapper rows and empty save clears the stage", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "query",
          stages: {
            mapper: {
              present: true,
              allowEmptyDocReturn: true,
              mappings: [
                { documentField: "itemSku", backend: "sku", backendKind: "COLUMN" },
                { documentField: "itemName", backend: "name", backendKind: "OTHER" },
              ],
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-mapper-doc-0") as HTMLInputElement).value,
      ).toBe("itemSku");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const clear = screen.getByTestId("developer-pipe-mapper-clear") as HTMLButtonElement;
    expect(clear.disabled).toBe(false);
    fireEvent.click(clear);
    expect(screen.queryByTestId("developer-pipe-mapper-doc-0")).toBeNull();
    expect(clear.disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-save"));
    await waitFor(() => {
      expect(putMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        mappings: [],
        allowEmptyDocReturn: true,
      });
    });
  });

  it("mapper save fail-closes on blank row fields", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper-doc-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper-error").textContent).toBe(
        DEV_MSG.PIPE_MAPPER_ROW_REQUIRED,
      );
    });
    expect(putMapper).not.toHaveBeenCalled();
  });

  it("clientMapperRowError mirrors server transform argument shapes", () => {
    expect(
      clientMapperRowError([
        { documentField: "premiumSku", backend: "sku", transform: "prefix", transformArgs: ["PRE-"] },
      ]),
    ).toBeNull();
    expect(
      clientMapperRowError([
        { documentField: "premiumSku", backend: "sku", transform: "prefix" },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED);
    expect(
      clientMapperRowError([
        { documentField: "itemSku", backend: "sku", transform: "replace", transformArgs: ["a"] },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED);
    expect(
      clientMapperRowError([
        { documentField: "itemSku", backend: "sku", transform: "upper", transformArgs: ["x"] },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED);
    expect(
      clientMapperRowError([
        { documentField: "itemSku", backend: "sku", transform: "upper", condition: "qty > 5" },
      ]),
    ).toBeNull();
  });

  it("clientMapperRowError mirrors argument-driven transforms and passes registered UDF names (#8551)", () => {
    expect(
      clientMapperRowError([
        {
          documentField: "total",
          backend: "qty",
          transform: "multiply",
          transformArgs: ["field:qty", "field:price"],
        },
      ]),
    ).toBeNull();
    expect(
      clientMapperRowError([
        { documentField: "total", backend: "qty", transform: "multiply", transformArgs: ["field:qty"] },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED);
    expect(
      clientMapperRowError([
        { documentField: "sku", backend: "sku", transform: "concat", transformArgs: [] },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED);
    expect(
      clientMapperRowError([
        {
          documentField: "sku",
          backend: "sku",
          transform: "concat",
          transformArgs: ["field:sku", "literal:-", "param:code"],
        },
      ]),
    ).toBeNull();
    // UDF names are validated against the server registry, not the built-in arity table.
    expect(
      clientMapperRowError([
        {
          documentField: "sku",
          backend: "sku",
          transform: "dateadjust",
          transformArgs: ["param:offset"],
        },
      ]),
    ).toBeNull();
  });

  it("savedMapperRows preserves condition/transform/args incl. singular collapse", () => {
    expect(
      savedMapperRows({
        mappings: [
          {
            documentField: "premiumSku",
            backend: "sku",
            backendKind: "COLUMN",
            condition: "qty > 5",
            transform: "prefix",
            transformArgs: "PRE-",
          },
        ],
      }),
    ).toEqual([
      {
        documentField: "premiumSku",
        backend: "sku",
        backendKind: "COLUMN",
        condition: "qty > 5",
        transform: "prefix",
        transformArgs: ["PRE-"],
      },
    ]);
  });

  it("Admin authors condition + transform/args and saves them", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putMapper.mockResolvedValue({
      mappings: [
        {
          documentField: "premiumSku",
          backend: "sku",
          backendKind: "COLUMN",
          condition: "qty > 5",
          transform: "prefix",
          transformArgs: ["PRE-"],
        },
      ],
      allowEmptyDocReturn: false,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-doc-0"), {
      target: { value: "premiumSku" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-backend-0"), {
      target: { value: "sku" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-kind-0"), {
      target: { value: "COLUMN" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-transform-0"), {
      target: { value: "prefix" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-args-0"), {
      target: { value: "PRE-" },
    });
    expect(
      screen.getByTestId("developer-pipe-mapper-condition-0").getAttribute("placeholder"),
    ).toBe(DEV_MSG.PIPE_MAPPER_CONDITION_PLACEHOLDER);
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-condition-0"), {
      target: { value: "qty > 5" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-save"));
    await waitFor(() => {
      expect(putMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        mappings: [
          {
            documentField: "premiumSku",
            backend: "sku",
            backendKind: "COLUMN",
            condition: "qty > 5",
            transform: "prefix",
            transformArgs: ["PRE-"],
          },
        ],
        allowEmptyDocReturn: false,
      });
    });
  });

  it("renders native IR validation diagnostics flagged in Problems", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockResolvedValue({
      id: 1,
      name: "sys_cmpDocuments",
      valid: false,
      errorCount: 1,
      warningCount: 0,
      problems: [
        {
          severity: "ERROR",
          code: "NATIVE_IR_JOIN",
          message: "Backend tank has 2 tables but no join edges on resource DatasetQ",
          resource: "DatasetQ",
          path: "resources/DatasetQ/backendTank/joins",
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problem-row-0")).toBeTruthy();
    });
    const row = screen.getByTestId("developer-pipe-problem-row-0");
    expect(row.getAttribute("data-native-ir")).toBe("true");
    expect(row.textContent).toContain("NATIVE_IR_JOIN");
  });

  it("Admin saves updater policy for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // IR-settle gate (#7580): the updater flags reset when the pipeline IR
    // arrives after detail, so toggling before the IR sync flushes risks a
    // late sync wiping the toggles under full-suite load (the cycle-verify
    // failure saw allowInsert: false at save — the allow-insert click did
    // not take effect). The IR meta only renders once the IR promise
    // settles, and awaiting it flushes the derived sync effect before
    // interacting.
    await screen.findByTestId("developer-pipe-ir-meta");
    fireEvent.click(screen.getByTestId("developer-pipe-updater-allow-insert"));
    fireEvent.click(screen.getByTestId("developer-pipe-updater-allow-delete"));
    // Read-back before save: fail here (not at the PUT assertion) if a late
    // sync ever wipes the toggles again.
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-insert") as HTMLInputElement)
          .checked,
      ).toBe(true);
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-delete") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(putUpdater).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        allowInsert: true,
        allowUpdate: false,
        allowDelete: true,
        keyColumns: [],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-notice").textContent).toBe(
        DEV_MSG.PIPE_UPDATER_SAVED,
      );
    });
  });

  it("Admin updater flags prefill from stored IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "update",
          stages: {
            updater: {
              present: true,
              allowInsert: false,
              allowUpdate: true,
              allowDelete: false,
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-update") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    expect(
      (screen.getByTestId("developer-pipe-updater-allow-insert") as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("developer-pipe-updater-allow-delete") as HTMLInputElement)
        .checked,
    ).toBe(false);
  });

  it("Admin updater flags reset when switching to a nonexistent resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "update",
          stages: {
            updater: {
              present: true,
              allowInsert: true,
              allowUpdate: true,
              allowDelete: true,
              keyColumns: ["TYPE"],
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-insert") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    expect(
      (screen.getByTestId("developer-pipe-updater-key-columns") as HTMLInputElement)
        .value,
    ).toBe("TYPE");
    // Switch to a name with no matching resource: the form must fall back to
    // the default locked policy instead of inheriting flags (issue #7465).
    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "brand-new-resource" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-insert") as HTMLInputElement)
          .checked,
      ).toBe(false);
    });
    expect(
      (screen.getByTestId("developer-pipe-updater-allow-update") as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("developer-pipe-updater-allow-delete") as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("developer-pipe-updater-key-columns") as HTMLInputElement)
        .value,
    ).toBe("");
    // Saving the new resource persists the locked policy, not the old flags.
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(putUpdater).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "brand-new-resource",
        {
          allowInsert: false,
          allowUpdate: false,
          allowDelete: false,
          keyColumns: [],
        },
      );
    });
  });

  it("Admin saves updater key columns with the policy", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putUpdater.mockResolvedValue({
      allowInsert: false,
      allowUpdate: true,
      allowDelete: false,
      keyColumns: ["TYPE", "NAME"],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // IR-settle gate (#7580): same late-sync wipe risk as the updater-policy
    // save above — the flags reset when the pipeline IR arrives, so gate on
    // the IR meta before toggling and read back before saving.
    await screen.findByTestId("developer-pipe-ir-meta");
    fireEvent.change(screen.getByTestId("developer-pipe-updater-key-columns"), {
      target: { value: "TYPE,  NAME" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-allow-update"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-allow-update") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(putUpdater).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        allowInsert: false,
        allowUpdate: true,
        allowDelete: false,
        keyColumns: ["TYPE", "NAME"],
      });
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-key-columns") as HTMLInputElement)
          .value,
      ).toBe("TYPE, NAME");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-notice").textContent).toBe(
        DEV_MSG.PIPE_UPDATER_SAVED,
      );
    });
  });

  it("Admin updater key columns prefill from stored IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "update",
          stages: {
            updater: {
              present: true,
              allowInsert: false,
              allowUpdate: true,
              allowDelete: false,
              keyColumns: ["TYPE", "NAME"],
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-updater-key-columns") as HTMLInputElement)
          .value,
      ).toBe("TYPE, NAME");
    });
  });

  it("Admin sees updater key validation errors inline", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putUpdater.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "Updater keyColumns do not match mapped backend columns: nope_col",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-updater-key-columns"), {
      target: { value: "nope_col" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-error").textContent).toContain(
        "nope_col",
      );
    });
  });

  it("resolveUpdaterKeyColumns clears on empty input, rejects blank entries", () => {
    expect(resolveUpdaterKeyColumns("")).toEqual({ ok: true, keyColumns: [] });
    expect(resolveUpdaterKeyColumns("   ")).toEqual({ ok: true, keyColumns: [] });
    expect(resolveUpdaterKeyColumns("TYPE,  NAME ")).toEqual({
      ok: true,
      keyColumns: ["TYPE", "NAME"],
    });
    expect(resolveUpdaterKeyColumns("sku,,name")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK,
    });
    expect(resolveUpdaterKeyColumns(",")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK,
    });
    expect(resolveUpdaterKeyColumns("sku, ")).toEqual({
      ok: false,
      error: DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK,
    });
  });

  it("Admin blank key entry blocks the updater PUT with a named error (#7481)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-updater-key-columns"), {
      target: { value: "sku,,name" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-error").textContent).toBe(
        DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK,
      );
    });
    expect(putUpdater).not.toHaveBeenCalled();
  });

  it("Admin lone-comma key entry blocks the updater PUT (#7481)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-updater-key-columns"), {
      target: { value: "," },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-error").textContent).toBe(
        DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK,
      );
    });
    expect(putUpdater).not.toHaveBeenCalled();
  });

  it("Admin whitespace-only key field still clears persisted keys (#7481)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putUpdater.mockResolvedValue({
      allowInsert: false,
      allowUpdate: true,
      allowDelete: false,
      keyColumns: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-updater-key-columns"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-updater-save"));
    await waitFor(() => {
      expect(putUpdater).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        allowInsert: false,
        allowUpdate: false,
        allowDelete: false,
        keyColumns: [],
      });
    });
  });

  it("Admin saves transaction scope for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putTransactionMode.mockResolvedValue({ mode: "all" });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tx-scope")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-tx-scope-mode"), {
      target: { value: "all" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-tx-scope-save"));
    await waitFor(() => {
      expect(putTransactionMode).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        mode: "all",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tx-scope-notice").textContent).toBe(
        DEV_MSG.PIPE_TX_SCOPE_SAVED,
      );
    });
  });

  it("Admin transaction scope prefills from stored IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "update",
          transactionMode: "all",
          stages: {},
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-tx-scope-mode") as HTMLSelectElement)
          .value,
      ).toBe("all");
    });
  });

  it("Admin sees transaction scope errors inline", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putTransactionMode.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "Transaction mode applies to update-kind resources only",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tx-scope")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tx-scope-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tx-scope-error").textContent).toContain(
        "update-kind",
      );
    });
  });

  it("Admin multi-table UPDATE shows qualified key guidance and filters key picker (#8404)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "update",
          transactionMode: "all",
          stages: {
            backendTank: {
              present: true,
              adapterType: "SQL",
              datasourceId: "cms",
              tables: [
                { alias: "L", table: "MT_PARENT" },
                { alias: "X", table: "MT_CHILD" },
              ],
              joins: [{ joinType: "INNER", left: "L.P_ID", right: "X.C_PID" }],
              joinCount: 1,
            },
            mapper: {
              present: true,
              mappings: [
                { documentField: "Properties/@PId", backend: "L.P_ID", backendKind: "COLUMN" },
                { documentField: "Properties/@CId", backend: "X.C_ID", backendKind: "COLUMN" },
              ],
            },
            updater: {
              present: true,
              allowUpdate: true,
              keyColumns: ["L.P_ID", "X.C_ID"],
            },
          },
        },
      ],
    });
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "CMS repository", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "MT_PARENT", type: "TABLE", schema: "PUBLIC" },
      { name: "MT_CHILD", type: "TABLE", schema: "PUBLIC" },
    ]);
    listDatabaseExplorerColumns.mockImplementation((_ds: string, table: string) =>
      Promise.resolve(
        table === "MT_PARENT"
          ? [
              { name: "P_ID", typeName: "INTEGER", nullable: false, primaryKey: true },
              { name: "P_NAME", typeName: "VARCHAR", nullable: true, primaryKey: false },
            ]
          : [
              { name: "C_ID", typeName: "INTEGER", nullable: false, primaryKey: true },
              { name: "C_NAME", typeName: "VARCHAR", nullable: true, primaryKey: false },
            ],
      ),
    );

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-updater-key-multi-hint").textContent).toContain(
        "alias.column",
      );
    });
    expect(screen.getByTestId("developer-pipe-tx-scope-multi-hint").textContent).toContain(
      "roll back every table",
    );
    expect(
      screen.getByTestId("developer-pipe-updater-key-columns").getAttribute("placeholder"),
    ).toBe("L.ID, X.ID");
    const keyPick = screen.getByTestId(
      "developer-pipe-updater-key-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      const values = Array.from(keyPick.options).map((o) => o.value);
      expect(values).toContain("L.P_ID");
      expect(values).toContain("X.C_ID");
      expect(values).not.toContain("P_ID");
      expect(values).not.toContain("C_ID");
    });
  });

  it("Admin saves binary resource and retrieves fixture bytes", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const path = screen.getByTestId("developer-pipe-binary-path") as HTMLInputElement;
    expect(path.value).toBe("pipeline-binary-fixture");
    fireEvent.click(screen.getByTestId("developer-pipe-binary-save"));
    await waitFor(() => {
      expect(putBinaryResource).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        path: "pipeline-binary-fixture",
        contentType: "text/plain",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-notice").textContent).toBe(
        DEV_MSG.PIPE_BINARY_SAVED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-retrieve"));
    await waitFor(() => {
      expect(retrieveBinaryResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-preview").textContent).toMatch(
        /PIPE-BIN-FIXTURE/,
      );
    });
  });

  it("binary save fail-closes on blank path and cloud 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-path")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-binary-path"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-error").textContent).toBe(
        DEV_MSG.PIPE_BINARY_PATH_REQUIRED,
      );
    });
    expect(putBinaryResource).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-binary-path"), {
      target: { value: "https://cdn.example/blob.bin" },
    });
    putBinaryResource.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Binary resource path must be a local fixture (no cloud URLs)" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-error").textContent).toMatch(
        /cloud/i,
      );
    });
  });

  it("Admin saves SQL BLOB binding with disposition and filename (#8406)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putBinaryResource.mockResolvedValue({
      contentType: "application/pdf",
      sqlTable: "docs",
      sqlBlobColumn: "data",
      sqlKeyColumn: "id",
      sqlKeyParam: "docId",
      contentDisposition: "attachment",
      filename: "doc.pdf",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-sql-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-binary-path"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-sql-table"), {
      target: { value: "docs" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-sql-column"), {
      target: { value: "data" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-sql-key-column"), {
      target: { value: "id" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-sql-key-param"), {
      target: { value: "docId" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-disposition"), {
      target: { value: "attachment" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-binary-filename"), {
      target: { value: "doc.pdf" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-save"));
    await waitFor(() => {
      expect(putBinaryResource).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        path: undefined,
        contentType: "text/plain",
        sqlTable: "docs",
        sqlBlobColumn: "data",
        sqlKeyColumn: "id",
        sqlKeyParam: "docId",
        contentDisposition: "attachment",
        filename: "doc.pdf",
      });
    });
  });

  it("hydrates SQL-only binary fields from IR on open (#8406)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          kind: "BINARY",
          binary: {
            contentType: "application/pdf",
            sqlTable: "docs",
            sqlBlobColumn: "data",
            sqlKeyColumn: "id",
            sqlKeyParam: "docId",
            contentDisposition: "attachment",
            filename: "doc.pdf",
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-binary-sql-table") as HTMLInputElement).value,
      ).toBe("docs");
    });
    expect(
      (screen.getByTestId("developer-pipe-binary-sql-column") as HTMLInputElement).value,
    ).toBe("data");
    expect(
      (screen.getByTestId("developer-pipe-binary-disposition") as HTMLSelectElement).value,
    ).toBe("attachment");
    expect(
      (screen.getByTestId("developer-pipe-binary-filename") as HTMLInputElement).value,
    ).toBe("doc.pdf");
    // SQL-only binding: fixture path clears instead of leaving the bundled default.
    expect((screen.getByTestId("developer-pipe-binary-path") as HTMLInputElement).value).toBe("");
  });

  it("resets retrieved binary bytes and filename when switching resources (#8525)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        { name: "contenteditor", kind: "BINARY" },
        { name: "other-resource", kind: "QUERY" },
      ],
    });
    retrieveBinaryResource.mockResolvedValueOnce({
      bytes: new TextEncoder().encode("PIPE-BIN-FIXTURE\n"),
      contentType: "text/plain",
      filename: "contenteditor-old.bin",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-binary-retrieve"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-preview").textContent).toMatch(
        /PIPE-BIN-FIXTURE/,
      );
    });
    expect(screen.getByTestId("developer-pipe-binary-download")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-pipe-invoke-resource"), {
      target: { value: "other-resource" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-pipe-binary-download")).toBeNull();
    });
    expect(screen.queryByTestId("developer-pipe-binary-preview")).toBeNull();

    retrieveBinaryResource.mockResolvedValueOnce({
      bytes: new TextEncoder().encode("SECOND-RESOURCE\n"),
      contentType: "text/plain",
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-retrieve"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-preview").textContent).toMatch(
        /SECOND-RESOURCE/,
      );
    });
    const createObjectURL = vi.fn(() => "blob:binary");
    const revoke = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revoke;
    const clickedDownloads: string[] = [];
    const realCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = realCreate(tag);
      if (tag === "a") {
        el.click = vi.fn(() => {
          clickedDownloads.push((el as HTMLAnchorElement).download);
        });
      }
      return el;
    });
    try {
      fireEvent.click(screen.getByTestId("developer-pipe-binary-download"));
      expect(createObjectURL).toHaveBeenCalled();
      expect(clickedDownloads).toEqual(["pipeline-binary-fixture.bin"]);
    } finally {
      createSpy.mockRestore();
    }
  });

  it("binary save fail-closes on partial SQL binding (#8406)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-sql-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-binary-sql-table"), {
      target: { value: "docs" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-binary-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-binary-error").textContent).toBe(
        DEV_MSG.PIPE_BINARY_SQL_REQUIRED,
      );
    });
    expect(putBinaryResource).not.toHaveBeenCalled();
  });

  it("Admin edits app metadata and promotes to Native IR (#8406)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-description")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-meta-description"), {
      target: { value: "Edited description" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-meta-request-root"), {
      target: { value: "newRoot" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-meta-save"));
    await waitFor(() => {
      expect(updatePipelineApplicationMetadata).toHaveBeenCalledWith("sys_cmpDocuments", {
        description: "Edited description",
        requestRoot: "newRoot",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-meta-notice").textContent).toBe(
        DEV_MSG.PIPE_META_SAVED,
      );
    });

    fireEvent.click(screen.getByTestId("developer-pipe-ir-promote"));
    await waitFor(() => {
      expect(promotePipelineToNativeIr).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-promote-notice").textContent).toBe(
        DEV_MSG.PIPE_IR_PROMOTED,
      );
    });
  });

  it("Admin legacy file: URI is normalized before result page PUT", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putResultPage.mockResolvedValue({
      stylesheetUri: "pages/result.xsl",
      requestExtension: ".html",
      mimeType: "text/html",
      presentation: "html",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const uri = screen.getByTestId("developer-pipe-result-page-uri") as HTMLInputElement;
    fireEvent.change(uri, { target: { value: "file:pages/result.xsl" } });
    fireEvent.click(screen.getByTestId("developer-pipe-result-page-save"));
    await waitFor(() => {
      expect(putResultPage).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        stylesheetUri: "pages/result.xsl",
        requestExtension: ".html",
        mimeType: "text/html",
        presentation: "html",
      });
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-result-page-uri") as HTMLInputElement).value,
      ).toBe("pages/result.xsl");
    });
  });

  it("Admin saves HTML result page and Test HTML shows transformed markup", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      operation: "http-query",
      rowCount: 1,
      html: "<html><body><h1>PIPE-XSL-HTML</h1><li>SKU-1 Loopback Widget</li></body></html>",
      meta: { resultPageApplied: true, contentType: "text/html" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const uri = screen.getByTestId("developer-pipe-result-page-uri") as HTMLInputElement;
    expect(uri.value).toBe("pipeline-xsl-result-fixture");
    fireEvent.click(screen.getByTestId("developer-pipe-result-page-save"));
    await waitFor(() => {
      expect(putResultPage).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        stylesheetUri: "pipeline-xsl-result-fixture",
        requestExtension: ".html",
        mimeType: "text/html",
        presentation: "html",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-notice").textContent).toBe(
        DEV_MSG.PIPE_RESULT_PAGE_SAVED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-html"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({ requestExtension: ".html", accept: "text/html" }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-html-result").textContent).toMatch(
        /PIPE-XSL-HTML/,
      );
    });
  });

  it("Admin clears presentation; Test JSON skips HTML wrapper", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putResultPage.mockResolvedValue({ presentation: "none" });
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      operation: "http-query",
      rowCount: 1,
      rows: [{ sku: "SKU-1" }],
      meta: { resultPageApplied: false, contentType: "application/json", presentation: "none" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-clear")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-result-page-clear"));
    await waitFor(() => {
      expect(putResultPage).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        presentation: "none",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-notice").textContent).toBe(
        DEV_MSG.PIPE_RESULT_PAGE_CLEARED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-json"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({
          requestExtension: ".json",
          accept: "application/json",
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-result").textContent).toMatch(/SKU-1/);
    });
    expect(screen.queryByTestId("developer-pipe-invoke-html-result")).toBeNull();
  });

  it("Test XML shows untransformed row XML", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      rowCount: 1,
      xml: "<rows><row><sku>SKU-1</sku></row></rows>",
      meta: { resultPageApplied: false, contentType: "text/xml", presentation: "none" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-xml")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-xml"));
    await waitFor(() => {
      expect(executeResource).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({ requestExtension: ".xml", accept: "application/xml" }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-xml-result").textContent).toMatch(
        /<rows>/,
      );
    });
    expect(screen.queryByTestId("developer-pipe-invoke-html-result")).toBeNull();
  });

  it("inspects classic imported result pages from GET IR", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "CLASSIC_IMPORT",
      resources: [
        {
          name: "Dataset34",
          kind: "QUERY",
          resultPages: [
            {
              requestExtension: ".html",
              mimeType: "text/html",
              stylesheetUri: "pages/result.xsl",
            },
            {
              requestExtension: ".xml",
              mimeType: "text/xml",
              stylesheetUri: "pages/result.xml.xsl",
            },
          ],
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-result-pages-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-ir-result-page-xsl-0-0").textContent).toBe(
      "pages/result.xsl",
    );
    expect(screen.getByTestId("developer-pipe-ir-result-page-0-0").textContent).toMatch(/\.html/);
    expect(screen.getByTestId("developer-pipe-ir-result-page-0-0").textContent).toMatch(
      /text\/html/,
    );
    expect(screen.getByTestId("developer-pipe-ir-result-page-xsl-0-1").textContent).toBe(
      "pages/result.xml.xsl",
    );
    const resultPagesTable = screen.getByTestId("developer-pipe-ir-resultpages-table-0");
    expect(resultPagesTable.tagName).toBe("TABLE");
    expect(resultPagesTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(resultPagesTable.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.getByTestId("developer-pipe-ir-result-page-0-0").tagName).toBe("TR");
    expect(screen.getByTestId("developer-pipe-ir-result-page-xsl-0-0").tagName).toBe("TD");
  });

  it("renders IR resource tank and mapper tables with shared catalog chrome", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "CLASSIC_IMPORT",
      resources: [
        {
          name: "DatasetTank",
          kind: "QUERY",
          stages: {
            backendTank: {
              present: true,
              adapterType: "SQL",
              tables: [
                {
                  alias: "L",
                  table: "ORDERS",
                  datasource: "jdbc/RhythmyxData",
                },
              ],
            },
            mapper: {
              present: true,
              mappings: [
                {
                  documentField: "itemSku",
                  backend: "ORDERS.SKU",
                  backendKind: "COLUMN",
                },
              ],
            },
          },
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-tanks-table-0")).toBeTruthy();
    });
    const tanksTable = screen.getByTestId("developer-pipe-ir-tanks-table-0");
    expect(tanksTable.tagName).toBe("TABLE");
    expect(tanksTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(tanksTable.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-ir-tank-row-0").textContent).toContain(
      "ORDERS",
    );
    const mappingsTable = screen.getByTestId("developer-pipe-ir-mappings-table-0");
    expect(mappingsTable.tagName).toBe("TABLE");
    expect(mappingsTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(mappingsTable.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-ir-map-row-0").textContent).toContain(
      "itemSku",
    );
  });

  it("result page save fail-closes on blank URI and cloud 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-uri")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-result-page-uri"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-result-page-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-error").textContent).toBe(
        DEV_MSG.PIPE_RESULT_PAGE_STYLESHEET_REQUIRED,
      );
    });
    expect(putResultPage).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-result-page-uri"), {
      target: { value: "https://cdn.example/result.xsl" },
    });
    putResultPage.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Result page stylesheet URI must be a local fixture (no cloud URLs)" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-result-page-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-result-page-error").textContent).toMatch(
        /cloud/i,
      );
    });
  });

  it("Admin loads, edits, and saves application security settings", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getSecurity.mockResolvedValue({
      acl: [{ name: "Default", type: "USER", accessLevel: 1 }],
      aclMultiMembership: "mergeMaximumAccess",
      encryptorRequired: true,
      encryptorKeyStrength: 128,
      notifierProviderType: 1,
      notifierServer: "smtp.example.test",
      notifierFrom: "pipe@example.test",
      notifierRecipients: [{ name: "ops@example.test", sendEnabled: true }],
    });
    putSecurity.mockImplementation(async (_app: string, body: unknown) => body);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-security-acl-name-0") as HTMLInputElement).value,
      ).toBe("Default");
    });
    expect(
      (screen.getByTestId("developer-pipe-security-encryptor-required") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-pipe-security-notifier-server") as HTMLInputElement).value,
    ).toBe("smtp.example.test");

    fireEvent.click(screen.getByTestId("developer-pipe-security-acl-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-security-acl-type-1"), {
      target: { value: "ROLE" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-security-acl-name-1"), {
      target: { value: "Admin" },
    });
    for (const key of [
      "create",
      "update",
      "delete",
      "design-read",
      "design-update",
      "design-delete",
      "modify-acl",
    ]) {
      fireEvent.click(screen.getByTestId(`developer-pipe-security-acl-${key}-1`));
    }
    fireEvent.change(screen.getByTestId("developer-pipe-security-notifier-server"), {
      target: { value: "smtp2.example.test" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-security-recipient-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-security-recipient-name-1"), {
      target: { value: "alerts@example.test" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-security-save"));
    await waitFor(() => {
      expect(putSecurity).toHaveBeenCalledTimes(1);
    });
    const [appArg, bodyArg] = putSecurity.mock.calls[0];
    expect(appArg).toBe("sys_cmpDocuments");
    expect(bodyArg.aclMultiMembership).toBe("mergeMaximumAccess");
    expect(bodyArg.encryptorRequired).toBe(true);
    expect(bodyArg.encryptorKeyStrength).toBe(128);
    expect(bodyArg.notifierProviderType).toBe(1);
    expect(bodyArg.notifierServer).toBe("smtp2.example.test");
    expect(bodyArg.notifierFrom).toBe("pipe@example.test");
    expect(bodyArg.acl).toEqual([
      { name: "Default", type: "USER", accessLevel: 1 },
      { name: "Admin", type: "ROLE", accessLevel: 255 },
    ]);
    expect(bodyArg.notifierRecipients).toEqual([
      { name: "ops@example.test", sendEnabled: true },
      { name: "alerts@example.test", sendEnabled: true },
    ]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security-notice").textContent).toBe(
        DEV_MSG.PIPE_SECURITY_SAVED,
      );
    });
  });

  it("shows HTTP allow-list diagnostics and sends a notifier test (#8550)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getHttpDiagnostics.mockResolvedValueOnce({
      configured: false,
      loopbackOnly: true,
      allowedHosts: [],
      invalidEntries: ["0.0.0.0/0"],
    });
    getHttpDiagnostics.mockResolvedValue({
      configured: false,
      loopbackOnly: true,
      allowedHosts: [],
      invalidEntries: ["0.0.0.0/0"],
      evaluatedTarget: "https://erp.example/api",
      evaluatedAllowed: false,
      evaluatedReason: "loopback only (pipeline.http.allowedHosts unconfigured)",
    });
    testNotifier.mockResolvedValue({
      status: "failed",
      appName: "sys_cmpDocuments",
      server: "127.0.0.1",
      recipientCount: 1,
      reason: "connect refused",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-allowlist")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-pipe-http-allowlist-mode").textContent,
    ).toContain("Loopback only");
    expect(
      screen.getByTestId("developer-pipe-http-allowlist-invalid").textContent,
    ).toContain("0.0.0.0/0");

    fireEvent.change(screen.getByTestId("developer-pipe-http-allowlist-target"), {
      target: { value: "https://erp.example/api" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-allowlist-check"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-http-allowlist-result").textContent,
      ).toContain("Blocked");
    });

    fireEvent.click(screen.getByTestId("developer-pipe-notifier-test"));
    await waitFor(() => {
      expect(testNotifier).toHaveBeenCalledWith("sys_cmpDocuments");
      expect(
        screen.getByTestId("developer-pipe-notifier-test-result").textContent,
      ).toContain("failed");
    });
  });

  it("discards a stale notifier test result after switching applications (#8550)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    let resolveTest!: (value: unknown) => void;
    testNotifier.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTest = resolve;
        }),
    );
    const view = renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-notifier-test"));
    expect(testNotifier).toHaveBeenCalledWith("sys_cmpDocuments");

    // Switch applications while the SMTP test is still in flight.
    view.rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    resolveTest({
      status: "sent",
      appName: "sys_cmpDocuments",
      server: "127.0.0.1",
      recipientCount: 1,
    });
    // The stale result must never render under otherApp.
    await waitFor(() => {
      expect(screen.queryByTestId("developer-pipe-notifier-test-result")).toBeNull();
    });
  });

  it("discards a stale HTTP target check after switching applications (#8550)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const baseline = {
      configured: false,
      loopbackOnly: true,
      allowedHosts: [],
      invalidEntries: [],
    };
    let resolveCheck!: (value: unknown) => void;
    getHttpDiagnostics.mockImplementation((target?: string) =>
      target
        ? new Promise((resolve) => {
            resolveCheck = resolve;
          })
        : Promise.resolve(baseline),
    );
    const view = renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-allowlist")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-http-allowlist-target"), {
      target: { value: "https://erp.example/api" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-allowlist-check"));
    expect(getHttpDiagnostics).toHaveBeenCalledWith("https://erp.example/api");

    // Switch applications while the host check is still in flight. The new
    // application's baseline diagnostics load first (no evaluated verdict).
    view.rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-allowlist")).toBeTruthy();
      expect(
        (screen.getByTestId("developer-pipe-http-allowlist-target") as HTMLInputElement).value,
      ).toBe("");
      expect(screen.queryByTestId("developer-pipe-http-allowlist-result")).toBeNull();
    });

    // The stale verdict for the previous application's target resolves late.
    // Flush it through act so a buggy render would be committed before asserting.
    await act(async () => {
      resolveCheck({
        ...baseline,
        evaluatedTarget: "https://erp.example/api",
        evaluatedAllowed: false,
        evaluatedReason: "loopback only (pipeline.http.allowedHosts unconfigured)",
      });
    });
    // It must never repopulate cleared state under otherApp.
    expect(screen.queryByTestId("developer-pipe-http-allowlist-result")).toBeNull();
    expect(
      (screen.getByTestId("developer-pipe-http-allowlist-target") as HTMLInputElement).value,
    ).toBe("");
  });

  it("discards a stale HTTP target check error after switching applications (#8550)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const baseline = {
      configured: false,
      loopbackOnly: true,
      allowedHosts: [],
      invalidEntries: [],
    };
    let rejectCheck!: (err: unknown) => void;
    getHttpDiagnostics.mockImplementation((target?: string) =>
      target
        ? new Promise((_resolve, reject) => {
            rejectCheck = reject;
          })
        : Promise.resolve(baseline),
    );
    const view = renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-allowlist")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-http-allowlist-target"), {
      target: { value: "https://erp.example/api" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-http-allowlist-check"));
    expect(getHttpDiagnostics).toHaveBeenCalledWith("https://erp.example/api");

    view.rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-allowlist")).toBeTruthy();
    });

    // The stale check fails late; its error must not render under otherApp.
    // Flush it through act so a buggy render would be committed before asserting.
    await act(async () => {
      rejectCheck({ status: 500, statusText: "Internal Server Error", body: null });
    });
    expect(screen.queryByTestId("developer-pipe-http-allowlist-error")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-http-allowlist-result")).toBeNull();
  });

  it("loads security settings when admin flips true on the same mount", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getSecurity.mockResolvedValue({
      acl: [{ name: "Default", type: "USER", accessLevel: 1 }],
      aclMultiMembership: "mergeMaximumAccess",
      encryptorRequired: true,
      encryptorKeyStrength: 128,
      notifierProviderType: 1,
      notifierServer: "smtp.example.test",
      notifierFrom: "pipe@example.test",
      notifierRecipients: [{ name: "ops@example.test", sendEnabled: true }],
    });
    const { rerender } = renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(getSecurity).not.toHaveBeenCalled();

    // Same mount, same idOrName: only the bootstrap admin flag flips. The
    // getSecurity effect must re-run (isAdmin dep, aligned with peer effects);
    // otherwise the panel keeps empty security defaults and a later Save would
    // overwrite the persisted ACL/encryptor/notifier settings.
    rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="sys_cmpDocuments" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(getSecurity).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-security-notifier-server") as HTMLInputElement).value,
      ).toBe("smtp.example.test");
    });
    expect(
      (screen.getByTestId("developer-pipe-security-encryptor-required") as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it("rejects blank ACL entry names before saving security", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-security-acl-add"));
    fireEvent.click(screen.getByTestId("developer-pipe-security-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security-save-error").textContent).toBe(
        DEV_MSG.PIPE_SECURITY_NAME_REQUIRED,
      );
    });
    expect(putSecurity).not.toHaveBeenCalled();
  });

  it("styles Save security as disabled while the design lock is not held (#8498)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    const saveButton = screen.getByTestId("developer-pipe-security-save") as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    expect(saveButton.style.cursor).toBe("not-allowed");

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    await waitFor(() => {
      expect(saveButton.disabled).toBe(false);
    });
    expect(saveButton.style.cursor).toBe("pointer");
  });

  it("rejects blank recipients, missing server, and invalid key before saving security (#8498)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));

    fireEvent.click(screen.getByTestId("developer-pipe-security-recipient-add"));
    fireEvent.click(screen.getByTestId("developer-pipe-security-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security-save-error").textContent).toBe(
        DEV_MSG.PIPE_SECURITY_RECIPIENT_REQUIRED,
      );
    });
    expect(putSecurity).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-security-recipient-name-0"), {
      target: { value: "ops@example.test" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-security-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security-save-error").textContent).toBe(
        DEV_MSG.PIPE_SECURITY_SERVER_REQUIRED,
      );
    });
    expect(putSecurity).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-security-notifier-server"), {
      target: { value: "smtp.example.test" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-security-encryptor-required"));
    fireEvent.change(screen.getByTestId("developer-pipe-security-encryptor-key-strength"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-security-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-security-save-error").textContent).toBe(
        DEV_MSG.PIPE_SECURITY_KEY_INVALID,
      );
    });
    expect(putSecurity).not.toHaveBeenCalled();
  });

  it("renders numeric validation problem codes without crashing", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockResolvedValue({
      valid: true,
      problems: [
        {
          severity: "WARNING",
          code: 2360 as unknown as string,
          message: "The data sets for the application are null or missing.",
          resource: "sys_cmpDocuments",
          path: "PSApplication#1",
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problem-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-problem-row-0").textContent).toContain("2360");
  });

  it("shows disabled-application error on 503 invoke", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockRejectedValue({
      status: 503,
      statusText: "Service Unavailable",
      body: { message: "Pipeline application is disabled" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-error").textContent).toBe(
        "Pipeline application is disabled",
      );
    });
  });

  it("Admin saves request tracing and shows last-trace after Test invoke", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      operation: "http-query",
      rowCount: 1,
    });
    getLastTrace.mockResolvedValue({
      appName: "sys_cmpDocuments",
      resourceName: "contenteditor",
      tracingEnabled: true,
      operation: "http-query",
      totalDurationMs: 4,
      stages: [{ name: "adapter", durationMs: 3, status: "ok", detail: "http-query" }],
      requestParams: { sku: "SKU-1", password: "[REDACTED]" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tracing")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // IR-settle gate (#7580): the tracing flag is derived from the pipeline
    // IR when it arrives, so the same late-sync wipe applies — gate on the
    // IR meta before toggling and read back before saving.
    await screen.findByTestId("developer-pipe-ir-meta");
    fireEvent.click(screen.getByTestId("developer-pipe-tracing-enabled"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-tracing-enabled") as HTMLInputElement).checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-tracing-save"));
    await waitFor(() => {
      expect(putTracing).toHaveBeenCalledWith("sys_cmpDocuments", { enabled: true });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-tracing-notice").textContent).toBe(
        DEV_MSG.PIPE_TRACING_SAVED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(getLastTrace).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-last-trace-json").textContent).toContain(
        "adapter",
      );
    });
    expect(screen.getByTestId("developer-pipe-last-trace-json").textContent).toContain(
      "[REDACTED]",
    );
    expect(screen.getByTestId("developer-pipe-last-trace-json").textContent).not.toMatch(
      /s3cret/,
    );
    const stagesTable = screen.getByTestId("developer-pipe-last-trace-stages");
    expect(stagesTable.textContent).toContain("adapter");
    expect(stagesTable.tagName).toBe("TABLE");
    expect(stagesTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(stagesTable.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-last-trace-stage-0").tagName).toBe("TR");
  });

  it("Admin saves nested filter groups for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({
          type: "GROUP",
          op: "AND",
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-notice").textContent).toBe(
        DEV_MSG.PIPE_FILTER_SAVED,
      );
    });
  });

  it("Admin adds a root predicate with operator + omit-when-null and saves all clauses (#8485)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putFilterGroup.mockImplementation(
      async (_app: string, _resource: string, body: unknown) => body,
    );
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const opSelect = screen.getByTestId(
      "developer-pipe-filter-pred-0-op",
    ) as HTMLSelectElement;
    const opValues = Array.from(opSelect.options).map((o) => o.value);
    expect(opValues).toContain(">=");
    expect(opValues).toContain("IS NOT NULL");
    expect(screen.getByTestId("developer-pipe-filter-pred-0-omit-when-null")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-pipe-filter-add-predicate"));
    expect(screen.getByTestId("developer-pipe-filter-pred-1-left")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-1-left"), {
      target: { value: "qty" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-1-op"), {
      target: { value: ">=" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-1-right"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-pred-1-omit-when-null"));

    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalled();
    });
    const body = (putFilterGroup.mock.calls[0] as unknown[])[2] as {
      children?: Array<Record<string, unknown>>;
    };
    // Two root predicates + the nested group: the added clause is not truncated away.
    expect(body.children).toHaveLength(3);
    expect(body.children?.[1]).toMatchObject({
      left: "qty",
      operator: ">=",
      right: "10",
      omitWhenNull: true,
    });
  });

  it("normalizes a singular-object children payload to an array (#8537)", () => {
    // A depth-3 group holding one predicate round-trips with `children` as a
    // single object; the editor must receive an array or `.filter`/`.map` throw.
    const normalized = pipelinesApi.normalizePipelineFilterGroupWire({
      type: "GROUP",
      op: "AND",
      children: [
        {
          type: "GROUP",
          op: "AND",
          children: {
            type: "PREDICATE",
            leftKind: "COLUMN",
            left: "qty",
            operator: ">=",
            rightKind: "LITERAL",
            right: 3,
          },
        },
      ] as never,
    });
    const depth3 = normalized.children?.[0];
    expect(Array.isArray(depth3?.children)).toBe(true);
    expect(depth3?.children?.[0]).toMatchObject({ left: "qty", right: "3" });
  });

  it("renders and edits depth-3+ nested filter groups, not predicate rows (#8537)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const depth3Group = {
      type: "GROUP",
      op: "AND",
      children: [
        {
          type: "PREDICATE",
          leftKind: "COLUMN",
          left: "qty",
          operator: ">=",
          rightKind: "LITERAL",
          right: "5",
        },
        {
          type: "PREDICATE",
          leftKind: "COLUMN",
          left: "name",
          operator: "LIKE",
          rightKind: "LITERAL",
          right: "Wid%",
        },
      ],
    };
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "httpItems",
          stages: {
            selector: {
              filterGroup: {
                type: "GROUP",
                op: "AND",
                children: [
                  {
                    type: "PREDICATE",
                    leftKind: "COLUMN",
                    left: "sku",
                    operator: "=",
                    rightKind: "LITERAL",
                    right: "SKU-1",
                  },
                  {
                    type: "GROUP",
                    op: "OR",
                    children: [
                      {
                        type: "PREDICATE",
                        leftKind: "COLUMN",
                        left: "qty",
                        operator: "=",
                        rightKind: "LITERAL",
                        right: "3",
                      },
                      depth3Group,
                    ],
                  },
                ],
              },
            },
          },
        },
      ],
    } as never);
    putFilterGroup.mockImplementation(
      async (_app: string, _resource: string, body: unknown) => body,
    );
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-g1-1-op")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // Depth-3 group renders as a group header + its own predicates (path
    // [1,1]), never as a nested predicate row: no `nested-1-*` row exists.
    expect(
      (screen.getByTestId("developer-pipe-filter-g1-1-op") as HTMLSelectElement).value,
    ).toBe("AND");
    expect(
      (screen.getByTestId("developer-pipe-filter-g1-1-pred-0-left") as HTMLInputElement)
        .value,
    ).toBe("qty");
    expect(screen.queryByTestId("developer-pipe-filter-nested-1-left")).toBeNull();

    // Re-operate the depth-3 group and edit/add/remove inside it.
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-op"), {
      target: { value: "OR" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-pred-0-right"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-g1-1-add-predicate"));
    expect(screen.getByTestId("developer-pipe-filter-g1-1-pred-2-left")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-pred-2-left"), {
      target: { value: "price" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-pred-2-op"), {
      target: { value: ">" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-pred-2-right"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-g1-1-pred-1-remove"));
    // The name predicate is gone; price is now the second depth-3 predicate.
    expect(
      (screen.getByTestId("developer-pipe-filter-g1-1-pred-1-left") as HTMLInputElement)
        .value,
    ).toBe("price");

    // Add a depth-4 group inside the depth-3 group and author its predicate.
    fireEvent.click(screen.getByTestId("developer-pipe-filter-g1-1-add-group"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-g1-1-2-op")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-2-pred-0-left"), {
      target: { value: "stock" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-g1-1-2-pred-0-right"), {
      target: { value: "1" },
    });

    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(1);
    });
    const saved = (putFilterGroup.mock.calls[0] as unknown[])[2] as {
      children?: Array<Record<string, unknown>>;
    };
    const nested = saved.children?.[1] as {
      op?: string;
      children?: Array<Record<string, unknown>>;
    };
    expect(nested.op).toBe("OR");
    const depth3 = nested.children?.[1] as {
      type?: string;
      op?: string;
      children?: Array<Record<string, unknown>>;
    };
    expect(depth3.type).toBe("GROUP");
    expect(depth3.op).toBe("OR");
    // qty>=7 kept, name Wid% removed, price>10 added, depth-4 group appended.
    expect(depth3.children).toHaveLength(3);
    expect(depth3.children?.[0]).toMatchObject({ left: "qty", right: "7" });
    expect(depth3.children?.[1]).toMatchObject({ left: "price", right: "10" });
    const depth4 = depth3.children?.[2] as {
      type?: string;
      children?: Array<Record<string, unknown>>;
    };
    expect(depth4.type).toBe("GROUP");
    expect(depth4.children?.[0]).toMatchObject({ left: "stock", right: "1" });

    // Removing the depth-4 group saves without it.
    fireEvent.click(screen.getByTestId("developer-pipe-filter-g1-1-2-remove-group"));
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(2);
    });
    const saved2 = (putFilterGroup.mock.calls[1] as unknown[])[2] as {
      children?: Array<Record<string, unknown>>;
    };
    const nested2 = saved2.children?.[1] as {
      children?: Array<Record<string, unknown>>;
    };
    const depth3AfterRemove = nested2.children?.[1] as {
      children?: Array<Record<string, unknown>>;
    };
    expect(depth3AfterRemove.children).toHaveLength(2);
    expect(JSON.stringify(saved2)).not.toContain("stock");
  });

  it("switching a predicate to IS NULL resets hidden operand state and saves (#8485 agy BLOCK)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putFilterGroup.mockImplementation(
      async (_app: string, _resource: string, body: unknown) => body,
    );
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // IN auto-converts the row to a COLLECTION operand, then IS NULL hides the controls:
    // the save must still succeed with a reset LITERAL operand (no trapped hidden state).
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-op"), {
      target: { value: "IN" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-op"), {
      target: { value: "IS NULL" },
    });
    expect(screen.queryByTestId("developer-pipe-filter-pred-0-right")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalled();
    });
    const body = (putFilterGroup.mock.calls[0] as unknown[])[2] as {
      children?: Array<Record<string, unknown>>;
    };
    expect(body.children?.[0]).toMatchObject({
      operator: "IS NULL",
      rightKind: "LITERAL",
    });
    expect(body.children?.[0]?.rightValues).toBeUndefined();
  });

  it("second filter-group save in the same session persists (#8424)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putFilterGroup.mockImplementation(
      async (_app: string, _resource: string, body: unknown) => body,
    );
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("developer-pipe-filter-notice").textContent).toBe(
        DEV_MSG.PIPE_FILTER_SAVED,
      );
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-right"), {
      target: { value: "NOPE-8424" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(2);
    });
    expect(putFilterGroup).toHaveBeenLastCalledWith(
      "sys_cmpDocuments",
      "contenteditor",
      expect.objectContaining({
        type: "GROUP",
        op: "AND",
        children: expect.arrayContaining([
          expect.objectContaining({ left: "sku", right: "NOPE-8424" }),
        ]),
      }),
    );
  });

  it("second filter-group save persists even when the post-save IR refresh never settles (#8424)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putFilterGroup.mockImplementation(
      async (_app: string, _resource: string, body: unknown) => body,
    );
    let irCalls = 0;
    getPipelineIr.mockImplementation(() => {
      irCalls += 1;
      if (irCalls === 1) {
        return Promise.resolve({
          irVersion: "1.0",
          source: "NATIVE",
          resources: [],
        });
      }
      // Post-save IR refresh hangs (never settles); it must not block later saves.
      return new Promise(() => undefined);
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("developer-pipe-filter-notice").textContent).toBe(
        DEV_MSG.PIPE_FILTER_SAVED,
      );
    });
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-right"), {
      target: { value: "NOPE-8424-HANG" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(2);
    });
  });

  it("second filter-group save persists when the server returns numeric literals (#8424)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    // Server IR round-trip returns numeric right=99 (untyped JSON); the panel
    // must not throw in client validation on the next save.
    putFilterGroup.mockResolvedValue({
      type: "GROUP",
      op: "AND",
      children: [
        {
          type: "PREDICATE",
          leftKind: "COLUMN",
          left: "sku",
          operator: "=",
          rightKind: "LITERAL",
          right: "SKU-1",
        },
        {
          type: "GROUP",
          op: "OR",
          children: [
            {
              type: "PREDICATE",
              leftKind: "COLUMN",
              left: "qty",
              operator: "=",
              rightKind: "LITERAL",
              right: "3",
            },
            {
              type: "PREDICATE",
              leftKind: "COLUMN",
              left: "qty",
              operator: "=",
              rightKind: "LITERAL",
              right: 99,
            },
          ],
        },
      ] as never,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("developer-pipe-filter-notice").textContent).toBe(
        DEV_MSG.PIPE_FILTER_SAVED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(putFilterGroup).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-pipe-filter-notice").textContent).toBe(
      DEV_MSG.PIPE_FILTER_SAVED,
    );
  });

  it("filter save fail-closes on blank column and server 400", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-pred-0-left")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-left"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-error").textContent).toMatch(
        /column/i,
      );
    });
    expect(putFilterGroup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-filter-pred-0-left"), {
      target: { value: "sku" },
    });
    putFilterGroup.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "HTTP datasource URL must be loopback" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-filter-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-filter-error").textContent).toMatch(
        /loopback/i,
      );
    });
  });

  it("surfaces execute API errors in Test invoke", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    executeResource.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "unsupported resource kind" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-run")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-invoke-run"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-invoke-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-invoke-error").textContent).toMatch(
      /unsupported resource kind|400/,
    );
  });

  it("soft-empty Problems when validation REST returns 404", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-unavailable")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-problems-unavailable").textContent).toBe(
      DEV_MSG.PIPE_PROBLEMS_UNAVAILABLE,
    );
    expect(getApplicationValidation).toHaveBeenCalledWith("sys_cmpDocuments");
    expect(screen.queryByTestId("developer-pipe-problems-table")).toBeNull();
  });

  it("renders Problems table when validation REST is present", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockResolvedValue({
      id: 1,
      name: "sys_cmpDocuments",
      valid: false,
      errorCount: 1,
      warningCount: 1,
      problems: [
        {
          severity: "ERROR",
          code: "1301",
          message: "Missing mapper",
          resource: "contenteditor",
          path: "PSDataMapper",
        },
        {
          severity: "WARNING",
          code: "1400",
          message: "Deprecated exit",
        },
      ],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-table")).toBeTruthy();
    });
    const problemsTable = screen.getByTestId("developer-pipe-problems-table");
    expect(problemsTable.tagName).toBe("TABLE");
    expect(problemsTable.querySelectorAll("thead th")).toHaveLength(5);
    expect(problemsTable.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.getByTestId("developer-pipe-problem-row-0").textContent).toContain(
      "Missing mapper",
    );
    expect(screen.getByTestId("developer-pipe-problem-row-1").textContent).toContain(
      "WARNING",
    );
  });

  it("shows empty Problems when validation returns no items", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockResolvedValue({
      name: "sys_cmpDocuments",
      valid: true,
      errorCount: 0,
      warningCount: 0,
      problems: [],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-problems-empty").textContent).toBe(
      DEV_MSG.PIPE_PROBLEMS_EMPTY,
    );
  });

  it("Re-validate refreshes Problems diagnostics and disables while in flight", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockResolvedValueOnce({
      name: "sys_cmpDocuments",
      valid: false,
      errorCount: 1,
      warningCount: 0,
      problems: [{ severity: "ERROR", code: "1301", message: "Stale mapper issue" }],
    });
    let resolveRevalidate!: (value: unknown) => void;
    getApplicationValidation.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRevalidate = resolve;
        }),
    );
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-table").textContent).toContain(
        "Stale mapper issue",
      );
    });
    const button = screen.getByTestId("developer-pipe-problems-revalidate") as HTMLButtonElement;
    expect(button.textContent).toBe(DEV_MSG.PIPE_PROBLEMS_REVALIDATE);
    fireEvent.click(button);
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-problems-revalidate").textContent,
      ).toBe(DEV_MSG.PIPE_PROBLEMS_REVALIDATING);
    });
    expect(
      (screen.getByTestId("developer-pipe-problems-revalidate") as HTMLButtonElement).disabled,
    ).toBe(true);
    await act(async () => {
      resolveRevalidate({
        name: "sys_cmpDocuments",
        valid: true,
        errorCount: 0,
        warningCount: 0,
        problems: [],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-empty")).toBeTruthy();
    });
    expect(getApplicationValidation).toHaveBeenCalledTimes(2);
    expect(
      (screen.getByTestId("developer-pipe-problems-revalidate") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("renders forbidden Problems state when validation returns 403", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getApplicationValidation.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-problems-forbidden")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-problems-forbidden").textContent).toBe(
      DEV_MSG.PIPE_PROBLEMS_FORBIDDEN,
    );
  });

  it("views OpenAPI YAML documenting a resource path", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-openapi-doc")).toBeTruthy();
    });
    expect(getPipelineOpenApi).toHaveBeenCalledWith("sys_cmpDocuments", "yaml");
    expect(screen.getByTestId("developer-pipe-openapi-doc").textContent).toContain(
      "openapi:",
    );
    expect(screen.getByTestId("developer-pipe-openapi-doc").textContent).toContain(
      "/pipelines/sys_cmpDocuments/resources/contenteditor/execute",
    );
    fireEvent.click(screen.getByTestId("developer-pipe-openapi-view"));
    await waitFor(() => {
      expect(getPipelineOpenApi.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("Admin publishes the OpenAPI snapshot and names the file", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    publishPipelineOpenApi.mockResolvedValue({
      appName: "sys_cmpDocuments",
      fileName: "openapi.yaml",
      format: "yaml",
      resourceCount: 1,
      sizeBytes: 512,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-openapi-publish")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-openapi-publish"));
    await waitFor(() => {
      expect(publishPipelineOpenApi).toHaveBeenCalledWith("sys_cmpDocuments", "yaml");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-openapi-publish-notice").textContent,
      ).toContain("openapi.yaml");
    });
  });

  it("publish surfaces the named error without echoing internals", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    publishPipelineOpenApi.mockRejectedValue(new Error("boom store"));
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-openapi-publish")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-openapi-publish"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-openapi-publish-error").textContent,
      ).toBeTruthy();
    });
  });

  it("downloads OpenAPI with a safe filename", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-openapi-download")).toBeTruthy();
    });
    const createObjectURL = vi.fn(() => "blob:openapi");
    const revoke = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revoke;
    const click = vi.fn();
    const realCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = realCreate(tag);
      if (tag === "a") {
        el.click = click;
      }
      return el;
    });
    fireEvent.click(screen.getByTestId("developer-pipe-openapi-download"));
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalled();
    createSpy.mockRestore();
  });

  it("shows OpenAPI error without echoing the path id", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineOpenApi.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Application not found" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-openapi-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-openapi-error").textContent).toContain(
      "Application not found",
    );
    expect(screen.getByTestId("developer-pipe-openapi-error").textContent).not.toContain(
      "../",
    );
  });

  it("Admin exports application XML and triggers a download", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    (exportPipelineApplication as ReturnType<typeof vi.fn>).mockResolvedValue({
      xml: "<PSXApplication/>",
      filename: "sys_cmpDocuments.xml",
    });
    renderDetail(true);
    const btn = await screen.findByTestId("developer-pipe-export");
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    await waitFor(() => {
      expect(exportPipelineApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    expect(downloadXmlFile).toHaveBeenCalledWith(
      "<PSXApplication/>",
      "sys_cmpDocuments.xml",
    );
  });

  it("Admin export surfaces a 404 without echoing the path id", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    (exportPipelineApplication as ReturnType<typeof vi.fn>).mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Application not found" },
    });
    renderDetail(true);
    fireEvent.click(await screen.findByTestId("developer-pipe-export"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-error")).toBeTruthy();
    });
  });

  it("Admin exports bundle zip and triggers a download", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const zipBytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    (exportPipelineBundle as ReturnType<typeof vi.fn>).mockResolvedValue({
      bytes: zipBytes,
      filename: "sys_cmpDocuments.zip",
    });
    renderDetail(true);
    const btn = await screen.findByTestId("developer-pipe-export-bundle");
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    await waitFor(() => {
      expect(exportPipelineBundle).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    expect(downloadBundleFile).toHaveBeenCalledWith(zipBytes, "sys_cmpDocuments.zip");
  });

  it("non-Admin has no lifecycle toolbar and no export", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-lifecycle")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-export")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-export-bundle")).toBeNull();
  });

  it("Admin deletes with confirm and notifies onDeleted", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    renderDetailWithDeleted(true, onDeleted);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
      DEV_MSG.PIPE_DELETE_CONFIRM,
    );
    // Cancel writes nothing.
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    });
    expect(deletePipelineApplication).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    // Confirm deletes and reports the catalog name.
    fireEvent.click(screen.getByTestId("developer-pipe-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deletePipelineApplication).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledWith("sys_cmpDocuments");
    });
  });

  it("shows PIPE_DELETE_FORBIDDEN on 403 delete", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    deletePipelineApplication.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-error").textContent).toBe(
        DEV_MSG.PIPE_DELETE_FORBIDDEN,
      );
    });
    expect(deletePipelineApplication).toHaveBeenCalledWith("sys_cmpDocuments");
  });

  it("shows named running error on 409 delete", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    deletePipelineApplication.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Stop the application before deleting it" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-lifecycle-error").textContent,
      ).toContain("Stop the application before deleting it");
    });
  });

  it("shows not-found error on 404 delete", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    deletePipelineApplication.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-pipe-lifecycle-error").textContent,
      ).toContain(DEV_MSG.PIPE_DELETE_NOT_FOUND);
    });
  });

  it("Admin sees sort columns even when no paging is configured", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPager.mockResolvedValue({
      present: false,
      sort: [{ column: "ORDERS.ORDER_DATE", ascending: true }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager-sort")).toBeTruthy();
    });
    const sortTable = screen.getByTestId("developer-pipe-pager-sort");
    expect(sortTable.tagName).toBe("TABLE");
    expect(sortTable.querySelectorAll("thead th")).toHaveLength(2);
    expect(sortTable.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(screen.getByTestId("developer-pipe-pager-sort-row-0").textContent).toContain(
      "ORDERS.ORDER_DATE",
    );
    expect(screen.getByTestId("developer-pipe-pager-sort-row-0").textContent).toContain(
      DEV_MSG.PIPE_PAGER_ASC,
    );
    expect(screen.queryByTestId("developer-pipe-pager-values")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-pager-empty")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-pager-sort-empty")).toBeNull();
  });

  it("disables Delete while the application is hidden", async () => {
    getApplicationDetail.mockResolvedValue({ ...sampleDetail, hidden: true });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    const deleteBtn = screen.getByTestId("developer-pipe-delete");
    expect((deleteBtn as HTMLButtonElement).disabled).toBe(true);
    expect(deleteBtn.getAttribute("title")).toBe(DEV_MSG.PIPE_DELETE_DISABLED_HINT);
  });

  it("Admin sees result-paging values and sort rows for the selected resource", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPager.mockResolvedValue({
      present: true,
      maxRowsPerPage: 50,
      maxPages: -1,
      maxPageLinks: 10,
      sort: [{ column: "ORDERS.ORDER_DATE", ascending: false }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager")).toBeTruthy();
      expect(getPager).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager-values")).toBeTruthy();
    });
    const values = screen.getByTestId("developer-pipe-pager-values").textContent || "";
    expect(values).toContain("50");
    expect(values).toContain(DEV_MSG.PIPE_PAGER_ALL);
    expect(screen.getByTestId("developer-pipe-pager-sort-row-0").textContent).toContain(
      "ORDERS.ORDER_DATE",
    );
    expect(screen.getByTestId("developer-pipe-pager-sort-row-0").textContent).toContain(
      DEV_MSG.PIPE_PAGER_DESC,
    );
  });

  it("Admin sees the named empty state when no paging is configured", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPager.mockResolvedValue({ present: false, sort: [] });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-pager-empty").textContent).toBe(
      DEV_MSG.PIPE_PAGER_EMPTY,
    );
    expect(screen.queryByTestId("developer-pipe-pager-values")).toBeNull();
  });

  it("Admin sees the named error when paging read fails", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPager.mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: null,
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-pager-error").textContent).toContain(
      DEV_MSG.PIPE_PAGER_ERROR,
    );
  });

  it("Admin saves pager settings and rewrites inputs from the saved values (#8696)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPager.mockResolvedValue({
      present: true,
      maxRowsPerPage: 50,
      maxPages: -1,
      maxPageLinks: 10,
      sort: [],
    });
    putPager.mockResolvedValue({
      present: true,
      maxRowsPerPage: 25,
      maxPages: 4,
      maxPageLinks: 7,
      sort: [{ column: "name", ascending: false }],
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-pager-rows"), {
      target: { value: "25" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-pages"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-links"), {
      target: { value: "7" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-sort-input"), {
      target: { value: "name:desc\nage" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-pager-save"));
    await waitFor(() => {
      expect(putPager).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        present: true,
        maxRowsPerPage: 25,
        maxPages: 4,
        maxPageLinks: 7,
        sort: [
          { column: "name", ascending: false },
          { column: "age", ascending: true },
        ],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-pager-notice").textContent).toBe(
        DEV_MSG.PIPE_PAGER_SAVED,
      );
    });
    // Inputs are rewritten from the saved response, not the typed text.
    expect((screen.getByTestId("developer-pipe-pager-rows") as HTMLInputElement).value).toBe(
      "25",
    );
    expect((screen.getByTestId("developer-pipe-pager-pages") as HTMLInputElement).value).toBe(
      "4",
    );
    expect((screen.getByTestId("developer-pipe-pager-links") as HTMLInputElement).value).toBe(
      "7",
    );
    expect(
      (screen.getByTestId("developer-pipe-pager-sort-input") as HTMLTextAreaElement).value,
    ).toBe("name:desc");
  });

  it("Non-admin editors do not see the results paging section", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-pager")).toBeNull();
    expect(getPager).not.toHaveBeenCalled();
  });

  it("switches between Overview, Endpoints & I/O, Processing & Data, and Runtime & Diagnostics tabs", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title")).toBeTruthy();
    });

    expect(screen.getByTestId("developer-pipe-tabpanel-overview")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-pipe-tabpanel-io")).toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-pipe-tabpanel-processing")).toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-pipe-tabpanel-runtime")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-pipe-tab-io"));
    expect(screen.getByTestId("developer-pipe-tabpanel-overview")).toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-pipe-tabpanel-io")).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    expect(screen.getByTestId("developer-pipe-tabpanel-processing")).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-pipe-tab-runtime"));
    expect(screen.getByTestId("developer-pipe-tabpanel-runtime")).not.toHaveAttribute("hidden");
  });
  it("gates stage editors behind Edit, persists on Save, and discards drafts on Cancel (#8045)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/updated-via-toolbar",
      httpMethod: "GET",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-http-save")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-lock-save")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    expect(screen.getByTestId("developer-pipe-http-save")).not.toBeDisabled();
    expect(screen.getByTestId("developer-pipe-lock-save")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-pipe-lock-icon"));
    expect(screen.getByTestId("developer-pipe-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/updated-via-toolbar" },
    });
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));

    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledWith(
        "sys_cmpDocuments",
        "contenteditor",
        expect.objectContaining({ url: "http://127.0.0.1/updated-via-toolbar" }),
      );
    });
    expect(screen.getByTestId("developer-pipe-http-save")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_LOCAL,
    );

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/discard-me" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));
    expect(screen.getByTestId("developer-pipe-http-url")).toHaveValue(
      "http://127.0.0.1/updated-via-toolbar",
    );
    expect(screen.getByTestId("developer-pipe-http-save")).toBeDisabled();
  });

  it("preserves draftSnapshotRef on 409 lock conflict so Retry keeps Save enabled and Cancel restores pre-edit baseline", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHttpBackendTank.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { locker: "bob" },
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/conflict-draft" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-retry")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-retry"));
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/second-draft" },
    });
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));
    expect(screen.getByTestId("developer-pipe-http-url")).toHaveValue(
      "http://127.0.0.1/pipeline-http-fixture",
    );
  });

  it("preserves unsaved drafts across stages when an earlier stage saves and a later stage fails client validation", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/stage1-saved",
      httpMethod: "GET",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });
    const irCallsAfterMount = getPipelineIr.mock.calls.length;

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    // Stage 1 (HTTP) valid edit
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/stage1-saved" },
    });
    // Stage 2 (Mapper) invalid edit (doc field without backend mapping fails client validation)
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-doc-0"), {
      target: { value: "unsaved_doc_field" },
    });
    // Stage 3 (Transaction scope) unsaved edit
    fireEvent.change(screen.getByTestId("developer-pipe-tx-scope-mode"), {
      target: { value: "row" },
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));

    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper-error")).toBeTruthy();
    });

    // No per-stage IR refresh during partial toolbar save; unsaved drafts must remain intact.
    expect(getPipelineIr).toHaveBeenCalledTimes(irCallsAfterMount);
    expect(screen.getByTestId("developer-pipe-mapper-doc-0")).toHaveValue("unsaved_doc_field");
    expect(screen.getByTestId("developer-pipe-tx-scope-mode")).toHaveValue("row");
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();
  });

  it("disables all stage editors while toolbar save is in flight (#8045)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    let resolvePut!: (v: unknown) => void;
    putHttpBackendTank.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePut = resolve;
        }),
    );

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/in-flight" },
    });
    expect(screen.getByTestId("developer-pipe-mapper-doc-0")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));
    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId("developer-pipe-mapper-doc-0")).toBeDisabled();
    expect(screen.getByTestId("developer-pipe-tx-scope-mode")).toBeDisabled();

    resolvePut({ ok: true });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
  });

  it("keeps suppressIrSyncForRef intact across unrelated renders while refreshIrSilently awaits getPipelineIr (#8056)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValueOnce({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          transactionMode: "none",
          stages: {
            backendTank: {
              httpHeaders: { "X-Initial": "1" },
            },
          },
        },
      ],
    });
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
      httpHeaders: { "X-Saved": "2" },
    });

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Initial: 1");
    });

    let resolveRefreshIr!: (v: unknown) => void;
    getPipelineIr.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefreshIr = resolve;
        }),
    );

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-headers"), {
      target: { value: "X-Saved: 2" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));

    await waitFor(() => {
      expect(typeof resolveRefreshIr).toBe("function");
    });

    // Commit an unrelated render while getPipelineIr() is in flight.
    fireEvent.click(screen.getByTestId("developer-pipe-tab-runtime"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));

    // Resolve with stale IR; suppression must still hold for this nextIr commit.
    resolveRefreshIr({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          transactionMode: "none",
          stages: {
            backendTank: {
              httpHeaders: { "X-Stale": "999" },
            },
          },
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
    expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Saved: 2");
  });

  it("does not rebase draftSnapshotRef from stale IR on Retry after partial multi-stage save 409 (#8056)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          transactionMode: "none",
          stages: {
            backendTank: {
              adapterType: "HTTP",
              url: "http://127.0.0.1/pipeline-http-fixture",
              httpHeaders: { "X-Initial": "1" },
              datasourceId: "ds-initial",
            },
          },
        },
      ],
    });
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
      httpHeaders: { "X-Saved": "2" },
    });
    putDatasourceBackend
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "alice" } })
      .mockResolvedValueOnce({ adapterType: "JDBC", datasourceId: "ds-updated" });

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Initial: 1");
      expect(screen.getByTestId("developer-pipe-datasource-id")).toHaveValue("ds-initial");
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-headers"), {
      target: { value: "X-Saved: 2" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "ds-updated" },
    });

    // Stage A (HTTP tank) succeeds, Stage B (datasource) fails with 409.
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-retry")).toBeTruthy();
    });
    expect(putHttpBackendTank).toHaveBeenCalledTimes(1);
    expect(putDatasourceBackend).toHaveBeenCalledTimes(1);

    // Retry re-acquires the lock; stale IR must not overwrite Stage A's saved snapshot.
    fireEvent.click(screen.getByTestId("developer-pipe-lock-retry"));
    expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Saved: 2");
    expect(screen.getByTestId("developer-pipe-datasource-id")).toHaveValue("ds-updated");

    // Saving on Retry must only persist Stage B, without redundantly re-saving Stage A.
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
    expect(putHttpBackendTank).toHaveBeenCalledTimes(1);
    expect(putDatasourceBackend).toHaveBeenCalledTimes(2);
  });

  it("preserves already-persisted Stage A values on Cancel after Retry from partial 409 (#8056)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          transactionMode: "none",
          stages: {
            backendTank: {
              adapterType: "HTTP",
              url: "http://127.0.0.1/pipeline-http-fixture",
              httpHeaders: { "X-Initial": "1" },
              datasourceId: "ds-initial",
            },
          },
        },
      ],
    });
    putHttpBackendTank.mockResolvedValue({
      adapterType: "HTTP",
      url: "http://127.0.0.1/pipeline-http-fixture",
      httpMethod: "GET",
      httpHeaders: { "X-Saved": "2" },
    });
    putDatasourceBackend.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { locker: "alice" },
    });

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Initial: 1");
      expect(screen.getByTestId("developer-pipe-datasource-id")).toHaveValue("ds-initial");
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-headers"), {
      target: { value: "X-Saved: 2" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-datasource-id"), {
      target: { value: "ds-unsaved" },
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-retry")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-retry"));
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));

    // Persisted Stage A stays at X-Saved: 2; unsaved Stage B reverts to ds-initial.
    expect(screen.getByTestId("developer-pipe-http-headers")).toHaveValue("X-Saved: 2");
    expect(screen.getByTestId("developer-pipe-datasource-id")).toHaveValue("ds-initial");
  });

  it("disables Edit until getPipelineIr completes so Cancel never restores placeholders over loaded IR (#8056)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    let resolveIr!: (v: unknown) => void;
    getPipelineIr.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveIr = resolve;
        }),
    );

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-lock-edit")).toBeDisabled();

    resolveIr({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "contenteditor",
          transactionMode: "none",
          stages: {
            backendTank: {
              adapterType: "HTTP",
              url: "http://127.0.0.1/loaded-from-ir",
              httpHeaders: { "X-Loaded": "yes" },
            },
          },
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
      expect(screen.getByTestId("developer-pipe-http-url")).toHaveValue(
        "http://127.0.0.1/loaded-from-ir",
      );
    });

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/edited" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-cancel"));

    expect(screen.getByTestId("developer-pipe-http-url")).toHaveValue(
      "http://127.0.0.1/loaded-from-ir",
    );
  });

  it("disables resource selector and ignores resource changes while toolbar save is in flight (#8056)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    let resolvePut!: (v: unknown) => void;
    putHttpBackendTank.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePut = resolve;
        }),
    );

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });

    const resourceInput = screen.getByTestId("developer-pipe-invoke-resource");
    expect(resourceInput).not.toBeDisabled();
    expect(resourceInput).toHaveValue("contenteditor");

    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    expect(resourceInput).not.toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-pipe-http-url"), {
      target: { value: "http://127.0.0.1/in-flight-resource-guard" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-save"));

    await waitFor(() => {
      expect(putHttpBackendTank).toHaveBeenCalledTimes(1);
    });
    expect(resourceInput).toBeDisabled();

    // Even a programmatic change event during in-flight save must not switch resources.
    fireEvent.change(resourceInput, { target: { value: "other-resource" } });
    expect(resourceInput).toHaveValue("contenteditor");

    resolvePut({ ok: true });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lifecycle-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
    expect(resourceInput).not.toBeDisabled();
    expect(resourceInput).toHaveValue("contenteditor");
  });

  it("loads live catalog pickers, guesses mappings, and creates from a DB table (#8352)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    getPipelineIr
      .mockResolvedValueOnce({ irVersion: "1.0", source: "NATIVE", resources: [] })
      .mockResolvedValue({
        irVersion: "1.0",
        source: "NATIVE",
        resources: [
          {
            name: "ordersFromTable",
            kind: "QUERY",
            stages: {
              backendTank: {
                adapterType: "SQL",
                datasourceId: "cms",
                tables: [{ alias: "o", table: "ORDERS" }],
                joins: [],
              },
              mapper: {
                allowEmptyDocReturn: false,
                mappings: [
                  { documentField: "id", backend: "o.ID", backendKind: "COLUMN" },
                ],
              },
            },
          },
        ],
      });
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "CMS repository", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "ORDERS", type: "TABLE", schema: "PUBLIC" },
    ]);
    listDatabaseExplorerColumns.mockResolvedValue([
      { name: "ID", typeName: "INTEGER", nullable: false, primaryKey: true },
      { name: "ORDER_ID", typeName: "INTEGER", nullable: false, primaryKey: false },
    ]);
    listApplicationFiles.mockResolvedValue([
      { path: "schemas/orders.json", name: "orders.json", directory: false },
    ]);
    guessPipelineMapper.mockResolvedValue({
      mappings: [
        { documentField: "id", backend: "o.ID", backendKind: "COLUMN" },
        { documentField: "orderId", backend: "o.ORDER_ID", backendKind: "COLUMN" },
      ],
      allowEmptyDocReturn: false,
    });
    createPipelineResourceFromTable.mockResolvedValue({
      name: "ordersFromTable",
      kind: "QUERY",
    });

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    await waitFor(() => {
      expect(listDatabaseExplorerDatasources).toHaveBeenCalled();
      expect(listApplicationFiles).toHaveBeenCalledWith("sys_cmpDocuments");
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-io"));

    // Datasource picker comes from the live Database Explorer catalog.
    const dsPick = screen.getByTestId(
      "developer-pipe-datasource-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(dsPick.options).map((o) => o.value)).toContain("cms");
    });
    fireEvent.change(dsPick, { target: { value: "cms" } });
    expect(screen.getByTestId("developer-pipe-datasource-id")).toHaveValue("cms");

    // Schema picker lists application files as local file URLs.
    const schemaPick = screen.getByTestId(
      "developer-pipe-page-tank-schema-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(schemaPick.options).map((o) => o.value)).toContain(
        "file:///schemas/orders.json",
      );
    });

    // SQL tank table + column pickers populate from the live catalog.
    const tablePick = screen.getByTestId(
      "developer-pipe-sql-table-pick-0",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(tablePick.options).map((o) => o.value)).toContain("ORDERS");
    });
    fireEvent.change(tablePick, { target: { value: "ORDERS" } });
    expect(screen.getByTestId("developer-pipe-sql-table-name-0")).toHaveValue("ORDERS");
    fireEvent.click(screen.getByTestId("developer-pipe-sql-join-add"));
    const joinPick = screen.getByTestId(
      "developer-pipe-sql-join-left-pick-0",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(listDatabaseExplorerColumns).toHaveBeenCalledWith(
        "cms",
        "ORDERS",
        "PUBLIC",
      );
      expect(Array.from(joinPick.options).map((o) => o.value)).toContain("ORDERS.ID");
    });

    // Guess mappings previews rows into the editor and posts candidate doc fields.
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.change(screen.getByTestId("developer-pipe-mapper-guess-fields"), {
      target: { value: "id, orderId" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-guess"));
    await waitFor(() => {
      expect(guessPipelineMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        documentFields: ["id", "orderId"],
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-mapper-backend-0")).toHaveValue("o.ID");
      expect(screen.getByTestId("developer-pipe-mapper-backend-1")).toHaveValue("o.ORDER_ID");
      expect(screen.getByTestId("developer-pipe-mapper-notice").textContent).toContain("2");
    });

    // Updater key picker appends catalog columns and shows primary-key hints.
    const keyPick = screen.getByTestId(
      "developer-pipe-updater-key-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(keyPick.options).map((o) => o.value)).toContain("ORDERS.ID");
    });
    fireEvent.change(keyPick, { target: { value: "ORDERS.ID" } });
    expect(screen.getByTestId("developer-pipe-updater-key-columns")).toHaveValue("ORDERS.ID");
    expect(
      screen.getByTestId("developer-pipe-updater-key-catalog-hint").textContent,
    ).toContain("ID");

    // Create-from-table flow (overview resource CRUD).
    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));
    const fromDs = screen.getByTestId(
      "developer-pipe-from-table-ds-pick",
    ) as HTMLSelectElement;
    fireEvent.change(fromDs, { target: { value: "cms" } });
    const fromTable = screen.getByTestId(
      "developer-pipe-from-table-table-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromTable.options).map((o) => o.value)).toContain("ORDERS");
    });
    fireEvent.change(fromTable, { target: { value: "ORDERS" } });
    fireEvent.change(screen.getByTestId("developer-pipe-from-table-name"), {
      target: { value: "ordersFromTable" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-from-table-create"));
    await waitFor(() => {
      expect(createPipelineResourceFromTable).toHaveBeenCalledWith("sys_cmpDocuments", {
        name: "ordersFromTable",
        kind: "QUERY",
        datasourceId: "cms",
        table: "ORDERS",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-res-notice").textContent).toContain(
        "ordersFromTable",
      );
    });
    // The created resource's IR tank + starter mappings sync into the editors
    // (refresh is never suppressed), replacing the previous guess rows.
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-sql-table-alias-0")).toHaveValue("o");
      expect(screen.getByTestId("developer-pipe-sql-table-name-0")).toHaveValue("ORDERS");
      expect(screen.getByTestId("developer-pipe-mapper-doc-0")).toHaveValue("id");
      expect(screen.getByTestId("developer-pipe-mapper-backend-0")).toHaveValue("o.ID");
    });
  });

  it("resets Guess and create-from-table inflight guards when idOrName changes (#8461)", async () => {
    getApplicationDetail.mockImplementation(async (id: string) => ({
      ...sampleDetail,
      name: id,
    }));
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "CMS repository", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "ORDERS", type: "TABLE", schema: "PUBLIC" },
    ]);
    guessPipelineMapper.mockImplementation(() => new Promise(() => undefined));
    createPipelineResourceFromTable.mockImplementation(() => new Promise(() => undefined));

    const { rerender } = renderDetailById("sys_cmpDocuments");
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-guess"));
    await waitFor(() => {
      expect(guessPipelineMapper).toHaveBeenCalledTimes(1);
      expect(guessPipelineMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {});
    });

    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));
    const fromDsFirst = screen.getByTestId(
      "developer-pipe-from-table-ds-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromDsFirst.options).map((o) => o.value)).toContain("cms");
    });
    fireEvent.change(fromDsFirst, { target: { value: "cms" } });
    const fromTableFirst = screen.getByTestId(
      "developer-pipe-from-table-table-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromTableFirst.options).map((o) => o.value)).toContain("ORDERS");
    });
    fireEvent.change(fromTableFirst, { target: { value: "ORDERS" } });
    fireEvent.change(screen.getByTestId("developer-pipe-from-table-name"), {
      target: { value: "ordersFromTable" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-from-table-create"));
    await waitFor(() => {
      expect(createPipelineResourceFromTable).toHaveBeenCalledTimes(1);
      expect(createPipelineResourceFromTable).toHaveBeenCalledWith("sys_cmpDocuments", {
        name: "ordersFromTable",
        kind: "QUERY",
        datasourceId: "cms",
        table: "ORDERS",
      });
    });

    rerender(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelineDetailPanel idOrName="sys_otherApp" onBack={() => undefined} />
      </BootstrapProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe("sys_otherApp");
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-guess"));
    await waitFor(() => {
      expect(guessPipelineMapper).toHaveBeenCalledTimes(2);
      expect(guessPipelineMapper).toHaveBeenLastCalledWith("sys_otherApp", "contenteditor", {});
    });

    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));
    const fromDsSecond = screen.getByTestId(
      "developer-pipe-from-table-ds-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromDsSecond.options).map((o) => o.value)).toContain("cms");
    });
    fireEvent.change(fromDsSecond, { target: { value: "cms" } });
    const fromTableSecond = screen.getByTestId(
      "developer-pipe-from-table-table-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromTableSecond.options).map((o) => o.value)).toContain("ORDERS");
    });
    fireEvent.change(fromTableSecond, { target: { value: "ORDERS" } });
    fireEvent.change(screen.getByTestId("developer-pipe-from-table-name"), {
      target: { value: "ordersFromTable" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-from-table-create"));
    await waitFor(() => {
      expect(createPipelineResourceFromTable).toHaveBeenCalledTimes(2);
      expect(createPipelineResourceFromTable).toHaveBeenLastCalledWith("sys_otherApp", {
        name: "ordersFromTable",
        kind: "QUERY",
        datasourceId: "cms",
        table: "ORDERS",
      });
    });
  });

  it("surfaces from-table catalog errors and refreshes from-table tables on catalog reload (#8461)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "CMS repository", repository: true, available: true },
    ]);
    listDatabaseExplorerTables
      .mockRejectedValueOnce({ status: 500, statusText: "Error", body: null })
      .mockResolvedValue([{ name: "ORDERS", type: "TABLE", schema: "PUBLIC" }]);

    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    const fromDs = screen.getByTestId(
      "developer-pipe-from-table-ds-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromDs.options).map((o) => o.value)).toContain("cms");
    });
    fireEvent.change(fromDs, { target: { value: "cms" } });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-from-table-error").textContent).toBe(
        DEV_MSG.PIPE_CATALOG_ERROR,
      );
    });

    const callsBefore = listDatabaseExplorerTables.mock.calls.length;
    fireEvent.click(screen.getByTestId("developer-pipe-catalog-refresh"));
    await waitFor(() => {
      expect(listDatabaseExplorerTables.mock.calls.length).toBeGreaterThan(callsBefore);
    });
    const fromTable = screen.getByTestId(
      "developer-pipe-from-table-table-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromTable.options).map((o) => o.value)).toContain("ORDERS");
    });
    expect(screen.queryByTestId("developer-pipe-from-table-error")).toBeNull();
  });

  it("Guess resolves the application name from detail for consistency with create-from-table (#8461)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    guessPipelineMapper.mockResolvedValue({ mappings: [], allowEmptyDocReturn: false });
    createPipelineResourceFromTable.mockResolvedValue({
      name: "ordersFromTable",
      kind: "QUERY",
    });
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "CMS repository", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "ORDERS", type: "TABLE", schema: "PUBLIC" },
    ]);

    renderDetailById("42");
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.click(screen.getByTestId("developer-pipe-mapper-guess"));
    await waitFor(() => {
      expect(guessPipelineMapper).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {});
    });

    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));
    const fromDs = screen.getByTestId(
      "developer-pipe-from-table-ds-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromDs.options).map((o) => o.value)).toContain("cms");
    });
    fireEvent.change(fromDs, { target: { value: "cms" } });
    const fromTable = screen.getByTestId(
      "developer-pipe-from-table-table-pick",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(fromTable.options).map((o) => o.value)).toContain("ORDERS");
    });
    fireEvent.change(fromTable, { target: { value: "ORDERS" } });
    fireEvent.change(screen.getByTestId("developer-pipe-from-table-name"), {
      target: { value: "ordersFromTable" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-from-table-create"));
    await waitFor(() => {
      expect(createPipelineResourceFromTable).toHaveBeenCalledWith("sys_cmpDocuments", {
        name: "ordersFromTable",
        kind: "QUERY",
        datasourceId: "cms",
        table: "ORDERS",
      });
    });
  });

  it("Admin duplicates the selected resource via copyPipelineResource (#8552)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    copyPipelineResource.mockResolvedValue({
      name: "contenteditorCopy",
      kind: "QUERY",
    });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));

    // Copy requires a target name.
    fireEvent.click(screen.getByTestId("developer-pipe-res-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-res-error").textContent).toBe(
        "Enter a new resource name before duplicating the selected resource.",
      );
    });
    expect(copyPipelineResource).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-res-name"), {
      target: { value: "contenteditorCopy" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-res-desc"), {
      target: { value: "copy desc" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-res-copy"));
    await waitFor(() => {
      expect(copyPipelineResource).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        name: "contenteditorCopy",
        description: "copy desc",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-res-notice").textContent).toContain(
        "contenteditorCopy",
      );
    });
  });

  it("Admin creates a resource bootstrapped from a sample JSON document (#8552)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    createPipelineResource.mockResolvedValue({ name: "ordersSample", kind: "QUERY" });
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-tab-overview"));

    fireEvent.change(screen.getByTestId("developer-pipe-res-name"), {
      target: { value: "ordersSample" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-res-bootstrap-mode"), {
      target: { value: "SAMPLE_JSON" },
    });
    // Blank document fails closed before calling the API.
    fireEvent.click(screen.getByTestId("developer-pipe-res-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-res-error").textContent).toBe(
        "Enter a JSON Schema or sample JSON document for the selected bootstrap mode.",
      );
    });
    expect(createPipelineResource).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-pipe-res-bootstrap-doc"), {
      target: { value: "{\"id\":1,\"name\":\"Widget\"}" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-res-add"));
    await waitFor(() => {
      expect(createPipelineResource).toHaveBeenCalledWith("sys_cmpDocuments", {
        name: "ordersSample",
        kind: "QUERY",
        bootstrapMode: "SAMPLE_JSON",
        bootstrapDocument: "{\"id\":1,\"name\":\"Widget\"}",
      });
    });
  });

  it("hooks editor exposes Value-system sources and DATE type (#8552)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    putHooks.mockImplementation(async (_app: string, _resource: string, body: unknown) => body);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-hooks")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-add"));
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-extension"), {
      target: { value: "builtin/pipeline/sys_markResult" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-condition"), {
      target: { value: "user.roles contains Admin" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-hooks-post-0-param-add"));
    const sourceSelect = screen.getByTestId(
      "developer-pipe-hooks-post-0-param-0-source",
    ) as HTMLSelectElement;
    expect(Array.from(sourceSelect.options).map((o) => o.value)).toEqual([
      "LITERAL",
      "REQUEST_PARAM",
      "USER_CONTEXT",
      "HEADER",
      "COOKIE",
      "CMS_ITEM_STATUS",
    ]);
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-param-0-name"), {
      target: { value: "createdBy" },
    });
    fireEvent.change(sourceSelect, { target: { value: "USER_CONTEXT" } });
    fireEvent.change(screen.getByTestId("developer-pipe-hooks-post-0-param-0-value"), {
      target: { value: " name " },
    });
    const typeSelect = screen.getByTestId(
      "developer-pipe-hooks-post-0-param-0-type",
    ) as HTMLSelectElement;
    expect(Array.from(typeSelect.options).map((o) => o.value)).toContain("DATE");
    fireEvent.change(typeSelect, { target: { value: "DATE" } });

    fireEvent.click(screen.getByTestId("developer-pipe-hooks-save"));
    await waitFor(() => {
      expect(putHooks).toHaveBeenCalledWith("sys_cmpDocuments", "contenteditor", {
        pre: [],
        post: [
          {
            extensionRef: "builtin/pipeline/sys_markResult",
            condition: "user.roles contains Admin",
            parameters: [
              {
                name: "createdBy",
                value: "name",
                source: "USER_CONTEXT",
                valueType: "DATE",
              },
            ],
            onError: "FAIL",
          },
        ],
      });
    });
  });

  it("pins client-only localEditMode: /services/pipelines has no lock endpoint (#9072)", async () => {
    getApplicationDetail.mockResolvedValue(sampleDetail);
    renderDetail(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));
    expect(screen.getByTestId("developer-pipe-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-pipe-lock-icon"));
    expect(screen.getByTestId("developer-pipe-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
