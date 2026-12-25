/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeveloperShell } from "../../../main/ts/developer/DeveloperShell";

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getContentTypeFieldRuleExpressions: vi.fn().mockResolvedValue({
      fieldName: "sys_title",
      validation: [],
      visibility: [],
      inputTranslation: [],
      outputTranslation: [],
    }),
    replaceContentTypeFieldRuleExpressions: vi.fn().mockImplementation(async (_id, fieldName, body) => ({
      fieldName,
      ...body,
    })),
  };
});

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    listContentTypes: vi.fn().mockResolvedValue([
    {
      name: "percPage",
      label: "Page",
      description: "A page",
      guid: { stringValue: "0-2-301", uuid: 301 },
    },
  ]),
  getContentTypeDetail: vi.fn().mockResolvedValue({
    name: "percPage",
    label: "Page",
    description: "A page",
    enabled: true,
    guid: { stringValue: "0-2-301", uuid: 301 },
    fields: [
      {
        name: "sys_title",
        label: "Title",
        fieldType: "system",
        dataType: "text",
        control: "sys_EditBox",
        searchable: true,
        required: true,
        readOnly: false,
        occurrence: "required",
        hasValidation: true,
        hasVisibilityRules: false,
        hasInputTranslation: false,
        hasOutputTranslation: false,
      },
      {
        name: "page_title",
        label: "Page title",
        fieldType: "local",
        dataType: "text",
        control: "sys_EditBox",
        searchable: false,
        required: false,
        readOnly: false,
        occurrence: "optional",
      },
    ],
    allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
    defaultWorkflow: { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
    allowedTemplates: [{ name: "perc.page", label: "Page" }],
    designGaps: [{ message: "Field rule flags are exposed (validation/visibility/transforms present); full rule expressions and control properties are not" }],
  }),
  replaceContentTypeAllowedTemplates: vi.fn().mockImplementation(async (_id, templates) => templates),
  getContentTypeAllowedTemplates: vi.fn().mockResolvedValue([{ name: "perc.page", label: "Page" }]),
  getContentTypeItemExits: vi.fn().mockResolvedValue({
    inputTranslations: [],
    outputTranslations: [],
    validations: [],
    preExits: [],
    postExits: [],
  }),
  replaceContentTypeItemExits: vi.fn().mockImplementation(async (_id, body) => body),
  updateContentTypeDetail: vi.fn().mockImplementation(async (_id, body) => ({
    name: "percPage",
    label: body.label ?? "Page",
    description: body.description ?? "A page",
    enabled: body.enabled ?? true,
    guid: { stringValue: "0-2-301", uuid: 301 },
    fields: [
      {
        name: "sys_title",
        label: "Title",
        fieldType: "system",
        searchable: true,
        required: true,
        occurrence: "required",
      },
      {
        name: "page_title",
        label: "Page title",
        fieldType: "local",
        searchable: body.fields?.find((f: { name?: string }) => f.name === "page_title")
          ?.searchable ?? false,
        required: body.fields?.find((f: { name?: string }) => f.name === "page_title")
          ?.required ?? false,
        occurrence: "optional",
      },
    ],
    allowedWorkflows:
      body.allowedWorkflows ??
      [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
    defaultWorkflow:
      body.defaultWorkflow ??
      { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
    allowedTemplates: body.allowedTemplates ?? [{ name: "perc.page", label: "Page" }],
    designGaps: [],
  })),
    setContentTypeEnabled: vi.fn().mockImplementation(async (_id, enabled: boolean) => ({
      name: "percPage",
      label: "Page",
      description: "A page",
      enabled,
      guid: { stringValue: "0-2-301", uuid: 301 },
      fields: [],
      allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
      defaultWorkflow: { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
      designGaps: [],
    })),
    setContentTypeAllowedWorkflows: vi.fn().mockImplementation(async (_id, body) => ({
      name: "percPage",
      label: "Page",
      description: "A page",
      enabled: true,
      guid: { stringValue: "0-2-301", uuid: 301 },
      fields: [
        {
          name: "sys_title",
          label: "Title",
          fieldType: "system",
          searchable: true,
          required: true,
          occurrence: "required",
        },
        {
          name: "page_title",
          label: "Page title",
          fieldType: "local",
          searchable: false,
          required: false,
          occurrence: "optional",
        },
      ],
      allowedWorkflows: body.allowedWorkflows,
      defaultWorkflow: body.defaultWorkflow ?? null,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
      designGaps: [],
    })),
    lockContentType: vi.fn().mockResolvedValue({ locker: "Admin", remainingTime: 30 }),
    unlockContentType: vi.fn().mockResolvedValue(undefined),
    createContentType: vi.fn(),
    deleteContentType: vi.fn(),
    getContentTypeIcon: vi.fn().mockResolvedValue({ source: "none" }),
    setContentTypeIcon: vi.fn().mockImplementation(async (_id, source: string, value?: string) =>
      source === "none" ? { source: "none" } : { source, value },
    ),
    getContentTypeAllowedTemplates: vi.fn().mockResolvedValue([{ name: "perc.page", label: "Page" }]),
    replaceContentTypeAllowedTemplates: vi.fn().mockImplementation(async (_id, templates) => templates),
    getFieldControlProperties: vi.fn().mockResolvedValue({ properties: [] }),
    replaceFieldControlProperties: vi.fn().mockImplementation(async (_id, _field, properties) => ({
      properties,
    })),
    includeContentTypeField: vi.fn(),
  };
});

const { defaultAclPayload } = vi.hoisted(() => ({
  defaultAclPayload: {
    id: 1,
    name: "object-acl",
    guid: { stringValue: "0-4-1", uuid: 1 },
    aclEntries: [
      {
        id: 10,
        name: "Default",
        type: { type: "ROLE", name: "Default" },
        permissions: [
          { permission: "READ" },
          { permission: "UPDATE" },
          // Unknown/custom permission must be sticky on save (not dropped)
          { permission: "CUSTOM_LEGACY" },
        ],
      },
      {
        id: 11,
        name: "Admin",
        type: { type: "ROLE", name: "Admin" },
        permissions: [{ permission: "OWNER" }],
      },
    ],
  },
}));

vi.mock("../../../main/ts/api/developer/aclApi", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/developer/aclApi")
  >("../../../main/ts/api/developer/aclApi");
  return {
    ...actual,
    getAclForObject: vi.fn().mockResolvedValue(defaultAclPayload),
    saveObjectAcl: vi.fn().mockResolvedValue(undefined),
    createObjectAcl: vi.fn().mockImplementation(async (_guid, owner) => ({
      id: 99,
      name: "new-object-acl",
      guid: { stringValue: "0-4-99", uuid: 99 },
      aclEntries: [
        {
          id: 100,
          name: owner.name,
          type: { type: owner.type, name: owner.name },
          permissions: [{ permission: "OWNER" }],
        },
      ],
    })),
  };
});

vi.mock("../../../main/ts/api/developer/preferencesApi", () => ({
  loadDefaultAclTemplate: vi.fn().mockResolvedValue({
    template: {
      version: 1,
      entries: [
        {
          name: "Default",
          type: "USER",
          permissions: ["READ", "UPDATE", "DELETE", "OWNER"],
        },
        {
          name: "AnyCommunity",
          type: "COMMUNITY",
          permissions: ["RUNTIME_VISIBLE"],
        },
      ],
    },
    fromPreference: false,
  }),
  saveDefaultAclTemplate: vi.fn().mockResolvedValue({
    name: "developer.defaultObjectAclTemplate",
    value: "{}",
    userName: "admin",
  }),
  loadUserPreference: vi.fn().mockResolvedValue(null),
  saveUserPreference: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/keywordsApi", () => ({
  listKeywords: vi.fn().mockResolvedValue([
    {
      label: "Status",
      value: "status",
      description: "Status keyword",
      guid: { uuid: 42, stringValue: "0-37-42" },
      choices: [
        { label: "Open", value: "open" },
        { label: "Closed", value: "closed" },
      ],
    },
  ]),
  getKeyword: vi.fn().mockResolvedValue({
    label: "Status",
    value: "status",
    description: "Status keyword",
    guid: { uuid: 42, stringValue: "0-37-42" },
    choices: [{ label: "Open", value: "open" }],
  }),
  createKeyword: vi.fn(),
  updateKeyword: vi.fn(),
  deleteKeyword: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/assemblyApi")
  >();
  return {
    ...actual,
    listTemplates: vi.fn().mockResolvedValue([
    {
      templateId: 1,
      templateName: "perc.page",
      templateLabel: "Page",
      templateDescription: "Default page",
    },
  ]),
  getTemplateDetail: vi.fn().mockResolvedValue({
    templateId: 1,
    name: "perc.page",
    label: "Page",
    description: "Default page",
    guid: { stringValue: "0-10-1", uuid: 1 },
    assembler: "Java/JEXL",
    outputFormat: "Page",
    templateType: "Shared",
    aaType: "Normal",
    mimeType: "text/html",
    variant: false,
    bindings: [{ executionOrder: 1, variable: "$sys.item", expression: "$sys.item" }],
    slots: [{ name: "target", label: "Target" }],
    templateSource: "<html/>",
    designGaps: [{ message: "Create / delete / lock not supported via this API" }],
  }),
  updateTemplateDetail: vi.fn().mockImplementation(async (_id, body) => ({
    templateId: 1,
    name: "perc.page",
    label: body.label ?? "Page",
    description: body.description ?? "Default page",
    templateSource: body.templateSource ?? "<html/>",
    bindings: body.bindings ?? [
      { executionOrder: 1, variable: "$sys.item", expression: "$sys.item" },
    ],
    slots: body.slots ?? [{ name: "target", label: "Target" }],
    designGaps: [{ message: "Create / delete / lock not supported via this API" }],
  })),
  listSlots: vi.fn().mockResolvedValue([
    { name: "target", label: "Target", description: "Main slot" },
    { name: "sidebar", label: "Sidebar", description: "Side slot" },
  ]),
  getSlotDetail: vi.fn().mockResolvedValue({
    name: "target",
    label: "Target",
    description: "Main slot",
    slotType: "REGULAR",
    systemSlot: false,
    finderName: "sys_SlotContentFinder",
    finderArguments: { template: "rffSnTitleLink" },
    associations: [
      {
        contentTypeGuid: { stringValue: "0-2-301", uuid: 301 },
        templateGuid: { stringValue: "0-10-1", uuid: 1 },
      },
    ],
    designGaps: [{ message: "Create / delete / lock not supported via this API" }],
  }),
  updateSlotDetail: vi.fn().mockImplementation(async (_id, body) => ({
    name: "target",
    label: body.label ?? "Target",
    description: body.description ?? "Main slot",
    associations: body.associations ?? [
      {
        contentTypeGuid: { stringValue: "0-2-301", uuid: 301 },
        templateGuid: { stringValue: "0-10-1", uuid: 1 },
      },
    ],
    designGaps: [{ message: "Create / delete / lock not supported via this API" }],
  })),
  createSlot: vi.fn(),
  deleteSlot: vi.fn(),
  lockSlot: vi.fn().mockResolvedValue({ locker: "Admin" }),
  unlockSlot: vi.fn().mockResolvedValue(undefined),
  lockTemplate: vi.fn().mockResolvedValue({ locker: "Admin", remainingTime: 30 }),
  unlockTemplate: vi.fn().mockResolvedValue(undefined),
  isSlotCreateReady: vi.fn((opts: { name?: string }) => Boolean(opts?.name?.trim())),
  isValidSlotName: vi.fn((n: string) => Boolean(n?.trim())),
  isValidSlotType: vi.fn(() => true),
  listCommunities: vi.fn().mockResolvedValue([
    { id: 10, name: "Default", label: "Default", description: "Default Community" },
  ]),
  getCommunityDetail: vi.fn().mockResolvedValue({
    id: 10,
    name: "Default",
    label: "Default",
    description: "Default Community",
    guid: { stringValue: "0-13-10", uuid: 10 },
    roleList: [
      { roleId: 1, roleName: "Admin", roleGuid: { stringValue: "0-14-1", uuid: 1 } },
      { roleId: 2, roleName: "Author", roleGuid: { stringValue: "0-14-2", uuid: 2 } },
    ],
  }),
  listAvailableRoles: vi.fn().mockResolvedValue([
    { roleId: 1, roleName: "Admin", roleGuid: { stringValue: "0-14-1", uuid: 1 } },
    { roleId: 2, roleName: "Author", roleGuid: { stringValue: "0-14-2", uuid: 2 } },
    { roleId: 3, roleName: "Editor", roleGuid: { stringValue: "0-14-3", uuid: 3 } },
  ]),
  updateCommunityRoles: vi.fn().mockResolvedValue({
    id: 10,
    name: "Default",
    label: "Default",
    roleList: [
      { roleId: 1, roleName: "Admin", roleGuid: { stringValue: "0-14-1", uuid: 1 } },
      { roleId: 3, roleName: "Editor", roleGuid: { stringValue: "0-14-3", uuid: 3 } },
    ],
  }),
  getCommunityVisibility: vi.fn().mockResolvedValue([
    {
      name: "percPage",
      label: "Page",
      type: "NODEDEF",
      guid: { stringValue: "0-2-301", uuid: 301 },
    },
    {
      name: "perc.page",
      label: "Page template",
      type: "TEMPLATE",
      guid: { stringValue: "0-10-1", uuid: 1 },
    },
  ]),
  createCommunity: vi.fn(),
  deleteCommunity: vi.fn(),
  isCommunityWriteReady: vi.fn((opts: { name?: string }) => Boolean(opts?.name?.trim())),
  isValidCommunityName: vi.fn((n: string) => Boolean(n?.trim())),
  };
});

vi.mock("../../../main/ts/api/developer/pipelinesApi", () => ({
  listApplications: vi.fn().mockResolvedValue([
    {
      id: 1,
      name: "sys_cmpDocuments",
      description: "System content editor app",
      enabled: true,
      active: false,
      appType: "CONTENT_EDITOR",
      appRoot: "sys_cmpDocuments",
    },
  ]),
  getApplicationDetail: vi.fn().mockResolvedValue({
    id: 1,
    name: "sys_cmpDocuments",
    description: "System content editor app",
    enabled: true,
    active: false,
    appType: "CONTENT_EDITOR",
    appRoot: "sys_cmpDocuments",
    dataSets: [],
    designGaps: [],
  }),
  startApplication: vi.fn(),
  stopApplication: vi.fn(),
  getPipelineIr: vi.fn().mockResolvedValue({
    irVersion: "1.0",
    source: "NATIVE",
    resources: [],
  }),
  getPipelineOpenApi: vi.fn().mockResolvedValue('openapi: "3.0.3"\npaths: {}\n'),
  openApiDownloadFilename: (app: string) => `${app}.openapi.yaml`,
  executeResource: vi.fn(),
  putHttpBackendTank: vi.fn(),
  putWebhookHooks: vi.fn(),
  putFilterGroup: vi.fn(),
  putBinaryResource: vi.fn(),
  retrieveBinaryResource: vi.fn(),
  putResultPage: vi.fn(),
  putTracing: vi.fn(),
  getTracing: vi.fn(),
  getLastTrace: vi.fn(),
  getApplicationValidation: vi.fn().mockRejectedValue({
    status: 404,
    statusText: "Not Found",
    body: null,
  }),
}));

vi.mock("../../../main/ts/api/developer/localesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/localesApi")
  >();
  return {
    ...actual,
    listLocales: vi.fn().mockResolvedValue([
      {
        id: 1,
        languageString: "en-us",
        label: "English",
        status: "active",
        baseLocale: false,
        hasFormatProfile: true,
      },
    ]),
    getLocaleDetail: vi.fn().mockResolvedValue({
      languageString: "en-us",
      label: "English",
      status: "active",
      baseLocale: false,
      hasFormatProfile: true,
      format: { languageString: "en-us", textDir: "ltr" },
      designGaps: [],
    }),
    createLocale: vi.fn(),
    updateLocale: vi.fn(),
    deleteLocale: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/autoTranslationsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/autoTranslationsApi")
  >();
  return {
    ...actual,
    listAutoTranslations: vi.fn().mockResolvedValue([]),
    saveAutoTranslations: vi.fn().mockResolvedValue([]),
  };
});

vi.mock("../../../main/ts/api/developer/sharedFieldsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/sharedFieldsApi")
  >();
  return {
    ...actual,
    listSharedFieldGroups: vi.fn().mockResolvedValue([
      { name: "shared", filename: "shared.xml", fieldCount: 2 },
    ]),
    getSharedFieldGroupDetail: vi.fn().mockResolvedValue({
      name: "shared",
      filename: "shared.xml",
      fields: [],
      designGaps: [],
    }),
    createSharedFieldGroup: vi.fn(),
    updateSharedFieldGroup: vi.fn(),
    deleteSharedFieldGroup: vi.fn(),
    addSharedField: vi.fn(),
    deleteSharedField: vi.fn(),
    getSharedFieldControlProperties: vi.fn().mockResolvedValue({ properties: [] }),
    replaceSharedFieldControlProperties: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/systemDefApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/systemDefApi")>();
  return {
    ...actual,
    getSystemDef: vi.fn().mockResolvedValue({
      fieldCount: 1,
      cacheTimeoutMinutes: 10,
      fields: [
        {
          name: "sys_title",
          dataType: "text",
          required: true,
          searchable: true,
          readOnly: false,
          occurrence: "required",
        },
      ],
      designGaps: [],
    }),
    updateSystemDef: vi.fn(),
    addSystemDefField: vi.fn(),
    deleteSystemDefField: vi.fn(),
    getSystemDefFieldControlProperties: vi.fn().mockResolvedValue({
      fieldName: "sys_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
    }),
    replaceSystemDefFieldControlProperties: vi.fn(),
    getSystemDefStylesheets: vi.fn().mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
        },
      ],
      designGaps: [],
    }),
    replaceSystemDefStylesheets: vi.fn(),
    getSystemDefApplicationFlow: vi.fn().mockResolvedValue({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_cx/mainpage.html",
        },
      ],
      designGaps: [],
    }),
    replaceSystemDefApplicationFlow: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/itemFiltersApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/itemFiltersApi")
  >();
  return {
    ...actual,
    listItemFilters: vi.fn().mockResolvedValue([
      { name: "public", description: "Public", rules: [] },
    ]),
    getItemFilterDetail: vi.fn().mockResolvedValue({
      name: "public",
      rules: [],
    }),
    createItemFilter: vi.fn(),
    updateItemFilter: vi.fn(),
    deleteItemFilter: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/displayFormatsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/displayFormatsApi")
  >();
  return {
    ...actual,
    listDisplayFormats: vi.fn().mockResolvedValue([
      { name: "Default", label: "Default View", columns: [] },
    ]),
    getDisplayFormatDetail: vi.fn().mockResolvedValue({
      name: "Default",
      columns: [],
    }),
    createDisplayFormat: vi.fn(),
    saveDisplayFormat: vi.fn(),
    deleteDisplayFormat: vi.fn(),
    normalizeColumns: () => [],
  };
});

vi.mock("../../../main/ts/api/developer/actionMenusApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/actionMenusApi")
  >();
  return {
    ...actual,
    listActionMenus: vi.fn().mockResolvedValue([
      { id: 1, name: "Edit", label: "Edit", menuType: "MENUITEM" },
    ]),
    getActionMenuDetail: vi.fn().mockResolvedValue({
      id: 1,
      name: "Edit",
      parameters: [],
      properties: [],
    }),
    createActionMenu: vi.fn(),
    saveActionMenu: vi.fn(),
    deleteActionMenu: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/searchesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/searchesApi")
  >();
  return {
    ...actual,
    listSearches: vi.fn().mockResolvedValue([
      { name: "All Content", label: "All Content", standardSearch: true, fields: [] },
    ]),
    getSearchDetail: vi.fn().mockResolvedValue({
      name: "All Content",
      fields: [],
      designGaps: [],
    }),
    createSearch: vi.fn(),
    saveSearch: vi.fn(),
    deleteSearch: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/viewsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/developer/viewsApi")>();
  return {
    ...actual,
    listViews: vi.fn().mockResolvedValue([
      { name: "My View", label: "My View", standardView: true, fields: [] },
    ]),
    getViewDetail: vi.fn().mockResolvedValue({
      name: "My View",
      fields: [],
      designGaps: [],
    }),
    createView: vi.fn(),
    saveView: vi.fn(),
    deleteView: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/extensionsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/extensionsApi")
  >();
  return {
    ...actual,
    listExtensions: vi.fn().mockResolvedValue([
      {
        extensionName: "sys_add",
        handlerName: "Java",
        context: "global/percussion/",
        fqn: "Java/global/percussion/sys_add",
      },
    ]),
    getExtensionDetail: vi.fn().mockResolvedValue({
      extensionName: "sys_add",
      handlerName: "Java",
      context: "global/percussion/",
      supportedInterfaces: [],
      runtimeParameters: [],
    }),
    createExtension: vi.fn(),
    saveExtension: vi.fn(),
    deleteExtension: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/relationshipTypesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/relationshipTypesApi")
  >();
  return {
    ...actual,
    listRelationshipTypes: vi.fn().mockResolvedValue([
      {
        name: "ActiveAssembly",
        label: "Active Assembly",
        category: "rs_activeassembly",
        categoryLabel: "Active Assembly",
        type: "system",
        systemType: true,
        userType: false,
        allowCloning: true,
        guid: { stringValue: "0-11-1", uuid: 1 },
      },
    ]),
    getRelationshipTypeDetail: vi.fn().mockResolvedValue({
      name: "ActiveAssembly",
      label: "Active Assembly",
      category: "rs_activeassembly",
      categoryLabel: "Active Assembly",
      type: "system",
      systemType: true,
      userType: false,
      allowCloning: true,
      effects: [
        {
          name: "sys_aaEffect",
          activationEndPoint: "owner",
          extensionRef: "Java/global/percussion/sys_aaEffect",
        },
      ],
      systemProperties: [{ name: "rs_allowcloning", value: "yes" }],
      userProperties: [],
      designGaps: [{ message: "Effect condition and execution-context edit not supported via this API" }],
    }),
    createRelationshipType: vi.fn(),
    updateRelationshipType: vi.fn(),
    deleteRelationshipType: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  getWorkflowGraph: vi.fn().mockResolvedValue({
    packaged: false,
    nodes: [],
    edges: [],
  }),
  listWorkflows: vi.fn().mockResolvedValue([
    {
      workflowName: "Simple Workflow",
      workflowDescription: "Default",
      defaultWorkflow: true,
      workflowSteps: [{ stepName: "Draft" }],
    },
  ]),
  getWorkflowDetail: vi.fn().mockResolvedValue({
    workflowName: "Simple Workflow",
    workflowSteps: [{ stepName: "Draft", permissionNames: ["Read"], stepRoles: [] }],
  }),
  getWorkflowAllowedContentTypes: vi.fn().mockResolvedValue([]),
  setWorkflowAllowedContentTypes: vi.fn().mockResolvedValue([]),
  listStepRoleAssignments: vi.fn().mockResolvedValue([]),
  setStepRoleAssignment: vi.fn(),
  addStepRole: vi.fn(),
  removeStepRole: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/serverConfigsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/serverConfigsApi")>();
  return {
    ...actual,
    listServerConfigs: vi.fn().mockResolvedValue([
      {
        name: "LOG_CONFIG",
        displayName: "Logging configuration",
        fileName: "log4j.xml",
      },
    ]),
    getServerConfigDetail: vi.fn().mockResolvedValue({
      name: "LOG_CONFIG",
      content: "<Configuration/>",
      designGaps: [],
    }),
    updateServerConfig: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/applicationFilesApi", () => ({
  listApplicationFiles: vi.fn().mockResolvedValue([
    {
      path: "ApplicationFiles/style.css",
      name: "style.css",
      directory: false,
    },
  ]),
  getApplicationFileDetail: vi.fn().mockResolvedValue({
    applicationName: "sys_resources",
    path: "ApplicationFiles/style.css",
    content: "body{}",
    designGaps: [],
  }),
  updateApplicationFile: vi.fn(),
  createApplicationFolder: vi.fn(),
  deleteApplicationPath: vi.fn(),
  moveApplicationPath: vi.fn(),
  APPLICATION_FILE_DESIGN_GAPS: [],
}));

vi.mock("../../../main/ts/api/developer/fileExplorerApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/fileExplorerApi")>();
  return {
    ...actual,
    listFileExplorerRoots: vi.fn().mockResolvedValue([
      { id: "rx_resources", displayName: "rx_resources", exists: true },
    ]),
    listFileExplorerChildren: vi.fn().mockResolvedValue([
      { name: "css", relativePath: "css", directory: true },
    ]),
  };
});

vi.mock("../../../main/ts/api/developer/databaseExplorerApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/databaseExplorerApi")>();
  return {
    ...actual,
    listDatabaseExplorerDatasources: vi.fn().mockResolvedValue([
      { id: "cms", displayName: "cms", repository: true, available: true },
    ]),
    listDatabaseExplorerTables: vi.fn().mockResolvedValue([
      { name: "CONTENTSTATUS", type: "TABLE", schema: "PUBLIC" },
    ]),
  };
});

vi.mock("../../../main/ts/api/developer/problemsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/problemsApi")>();
  return {
    ...actual,
    listDesignProblems: vi.fn().mockResolvedValue([
      {
        id: "invalid-session",
        severity: "ERROR",
        message: "Open editor is missing a required name.",
        objectName: "Invalid open editor (fixture)",
        navigateSection: "content-types",
      },
    ]),
  };
});

vi.mock("../../../main/ts/api/developer/controlsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/controlsApi")>();
  return {
    ...actual,
    listControls: vi.fn().mockResolvedValue([
      { name: "sys_EditBox", displayName: "Edit Box", scope: "system", dimension: "single" },
    ]),
    getControlDetail: vi.fn().mockResolvedValue({
      name: "sys_EditBox",
      parameters: [],
      designGaps: [],
    }),
    createControl: vi.fn(),
    updateControl: vi.fn(),
    deleteControl: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/sitesApi", () => ({
  listSites: vi.fn().mockResolvedValue([
    {
      name: "Corporate",
      description: "Main site",
      baseUrl: "https://example.com",
      pageBasedSite: true,
    },
  ]),
  createSite: vi.fn(),
  updateSite: vi.fn(),
  deleteSite: vi.fn(),
  getSite: vi.fn().mockImplementation(async (name: string) => ({
    name,
    workflowName: "Simple Workflow",
  })),
  coerceDisplayString: (value: unknown) =>
    typeof value === "string" ? value.trim() : "",
  SITE_DESIGN_GAPS: [],
}));

describe("DeveloperShell", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders shell and loads content types by default", async () => {
    render(<DeveloperShell embedded />);
    expect(screen.getByTestId("perc-developer-shell")).toBeTruthy();
    expect(screen.getByTestId("developer-related-links")).toBeTruthy();
    expect(screen.getByTestId("developer-design-library-link")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.getByText("percPage")).toBeTruthy();
    expect(screen.getByText("Page")).toBeTruthy();
  });

  it("loads pipelines catalog section", async () => {
    render(<DeveloperShell initialSection="pipelines" embedded />);
    expect(screen.getByTestId("tab-developer-pipelines").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });
    expect(screen.getAllByText("sys_cmpDocuments").length).toBeGreaterThan(0);
    expect(screen.getByText("CONTENT_EDITOR")).toBeTruthy();

    fireEvent.click(screen.getByTestId("tab-developer-content-types"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-panel")).toBeTruthy();
    });
  });

  it("loads locales catalog section", async () => {
    render(<DeveloperShell initialSection="locales" embedded />);
    expect(screen.getByTestId("tab-developer-locales").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-table")).toBeTruthy();
    });
    expect(screen.getByText("en-us")).toBeTruthy();
  });

  it("loads shared fields catalog section", async () => {
    render(<DeveloperShell initialSection="shared-fields" embedded />);
    expect(screen.getByTestId("tab-developer-shared-fields").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-table")).toBeTruthy();
    });
    expect(screen.getByText("shared")).toBeTruthy();
    expect(screen.getByText("shared.xml")).toBeTruthy();
  });

  it("loads system def catalog section", async () => {
    render(<DeveloperShell initialSection="system-def" embedded />);
    expect(screen.getByTestId("tab-developer-system-def").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-fields-table")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-sys-fields-table").querySelector('[data-sys-field="sys_title"]'),
    ).toBeTruthy();
  });

  it("loads item filters catalog section", async () => {
    render(<DeveloperShell initialSection="item-filters" embedded />);
    expect(screen.getByTestId("tab-developer-item-filters").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-table")).toBeTruthy();
    });
    expect(screen.getByText("public")).toBeTruthy();
  });

  it("loads display formats catalog section", async () => {
    render(<DeveloperShell initialSection="display-formats" embedded />);
    expect(screen.getByTestId("tab-developer-display-formats").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    const table = screen.getByTestId("developer-df-table");
    expect(table.textContent).toContain("Default");
  });

  it("loads action menus catalog section", async () => {
    render(<DeveloperShell initialSection="action-menus" embedded />);
    expect(screen.getByTestId("tab-developer-action-menus").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-table")).toBeTruthy();
    });
    const table = screen.getByTestId("developer-am-table");
    expect(table.textContent).toContain("Edit");
  });


  it("opens content type detail from list row", async () => {
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-fields-table")).toBeTruthy();
    expect(screen.getAllByText("sys_title").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("developer-ct-field-rules")[0].textContent).toMatch(/validation/);
    expect(screen.getByTestId("developer-ct-field-rule-expressions")).toBeTruthy();
    // Occurrence cell value is lowercase "required" (distinct from "Required" header)
    expect(screen.getAllByTestId("developer-ct-field-occurrence")[0].textContent).toBe("required");
    expect(screen.getByTestId("developer-ct-workflows")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-templates")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-label")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-lock-save")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-gaps")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ct-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
  });

  it("keeps Developer mounted when content type lists are Jackson non-arrays (#3712)", async () => {
    const { getContentTypeDetail } = await import("../../../main/ts/api/developer/contentTypesApi");
    (getContentTypeDetail as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      name: "percArchiveList",
      label: "Archive",
      guid: { stringValue: "0-2-316" },
      fields: { empty: false },
      childFieldSets: { empty: true },
      allowedWorkflows: { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
      allowedTemplates: { NamedObjectRef: { name: "perc.page", label: "Page" } },
      designGaps: {
        DesignGap: { code: "CT_ITEM_EXITS", message: "Item-level pre/post exits not exposed" },
      },
    });
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
    expect(screen.queryByTestId("route-error")).toBeNull();
    expect(screen.getByTestId("tab-developer-content-types")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-wf-row-0").textContent).toContain("Simple Workflow");
    expect(screen.getByTestId("developer-ct-tpl-row-0").textContent).toContain("perc.page");
    expect(screen.getByTestId("developer-ct-gaps").textContent).toContain(
      "Item-level pre/post exits not exposed",
    );
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
    expect(screen.queryByText("Unable to load Content Types")).toBeNull();
  });

  it("loads searches catalog section", async () => {
    render(<DeveloperShell initialSection="searches" embedded />);
    expect(screen.getByTestId("tab-developer-searches").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-table").textContent).toContain("All Content");
  });

it("loads views catalog section", async () => {
    render(<DeveloperShell initialSection="views" embedded />);
    expect(screen.getByTestId("tab-developer-views").getAttribute("aria-selected")).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-table").textContent).toContain("My View");
  });


  it("edits content type field searchable and saves with design lock path", async () => {
    const { updateContentTypeDetail, replaceContentTypeAllowedTemplates } = await import(
      "../../../main/ts/api/developer/contentTypesApi"
    );
    (replaceContentTypeAllowedTemplates as ReturnType<typeof vi.fn>).mockClear();
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-search-page_title")).toBeTruthy();
    });
    const saveBtn = screen.getByTestId("developer-ct-lock-save");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-search-page_title") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-search-page_title"));
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(updateContentTypeDetail).toHaveBeenCalled();
    });
    const body = (updateContentTypeDetail as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1];
    expect(body.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "page_title", searchable: true }),
      ]),
    );
    // Field-only save must not wipe associations or bulk-PUT enabled (CD-13)
    expect(body.allowedWorkflows).toBeUndefined();
    expect(body.allowedTemplates).toBeUndefined();
    expect(body.enabled).toBeUndefined();
    expect(replaceContentTypeAllowedTemplates).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
  });

  it("loads extensions catalog section", async () => {
    render(<DeveloperShell initialSection="extensions" embedded />);
    expect(screen.getByTestId("tab-developer-extensions").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-table").textContent).toContain("sys_add");
  });

  it("loads relationship types catalog section", async () => {
    render(<DeveloperShell initialSection="relationship-types" embedded />);
    expect(
      screen.getByTestId("tab-developer-relationship-types").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-rt-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-rt-table").textContent).toContain("ActiveAssembly");
  });

  it("loads workflows catalog section", async () => {
    render(<DeveloperShell initialSection="workflows" embedded />);
    expect(screen.getByTestId("tab-developer-workflows").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-table").textContent).toContain("Simple Workflow");
  });

  it("workflows tab surfaces empty and error panel states", async () => {
    const wfApi = await import("../../../main/ts/api/developer/workflowsApi");
    (wfApi.listWorkflows as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    const { unmount } = render(<DeveloperShell initialSection="workflows" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-empty")).toBeTruthy();
    });
    unmount();

    (wfApi.listWorkflows as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("workflow service down"),
    );
    render(<DeveloperShell initialSection="workflows" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-error")).toBeTruthy();
    });
  });

  it("loads server configs catalog section", async () => {
    render(<DeveloperShell initialSection="server-configs" embedded />);
    expect(
      screen.getByTestId("tab-developer-server-configs").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-cfg-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cfg-table").textContent).toContain(
      "Logging configuration",
    );
  });

  it("selects application-files section", async () => {
    render(<DeveloperShell initialSection="application-files" embedded />);
    expect(
      screen.getByTestId("tab-developer-application-files").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-appfile-panel")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-appfile-apps-table").textContent).toContain(
      "sys_cmpDocuments",
    );
  });

  it("loads File Explorer catalog section", async () => {
    render(<DeveloperShell initialSection="file-explorer" embedded />);
    expect(
      screen.getByTestId("tab-developer-file-explorer").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-fe-roots-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-fe-roots-table").textContent).toContain("rx_resources");
  });

  it("loads Database Explorer catalog section", async () => {
    render(<DeveloperShell initialSection="database-explorer" embedded />);
    expect(
      screen.getByTestId("tab-developer-database-explorer").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-datasources-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-datasources-table").textContent).toContain("cms");
  });

  it("loads Problems catalog section and navigates to source", async () => {
    render(<DeveloperShell initialSection="problems" embedded />);
    expect(screen.getByTestId("tab-developer-problems").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-prob-table").textContent).toContain(
      "Open editor is missing a required name.",
    );
    fireEvent.click(screen.getByTestId("developer-prob-navigate"));
    await waitFor(() => {
      expect(screen.getByTestId("tab-developer-content-types").getAttribute("aria-selected")).toBe(
        "true",
      );
    });
  });

  it("deep-links a problem object into the peer detail editor (#8179)", async () => {
    const { listDesignProblems } = await import(
      "../../../main/ts/api/developer/problemsApi"
    );
    (listDesignProblems as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      {
        id: "tmpl-missing-assembler-1",
        severity: "ERROR",
        message: "Template is missing an assembler.",
        objectName: "percPage",
        objectId: "percPage",
        navigateSection: "content-types",
      },
    ]);
    render(<DeveloperShell initialSection="problems" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-prob-navigate"));
    await waitFor(() => {
      expect(screen.getByTestId("tab-developer-content-types").getAttribute("aria-selected")).toBe(
        "true",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
  });

  it("opens the initial object hand-off and does not re-fire (#8179)", async () => {
    render(
      <DeveloperShell
        initialSection="content-types"
        initialObjectId="percPage"
        embedded
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
    // Manual tree navigation drops the consumed hand-off: revisiting the tab
    // shows the catalog list instead of re-opening the object.
    fireEvent.click(screen.getByTestId("tab-developer-templates"));
    await waitFor(() => {
      expect(screen.getByTestId("tab-developer-templates").getAttribute("aria-selected")).toBe(
        "true",
      );
    });
    fireEvent.click(screen.getByTestId("tab-developer-content-types"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-detail")).toBeNull();
  });

  it("loads Object Sorter catalog section", async () => {
    render(<DeveloperShell initialSection="object-sorter" embedded />);
    expect(
      screen.getByTestId("tab-developer-object-sorter").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-os-table").textContent).toContain("percPage");
  });

  it("loads CE controls catalog section", async () => {
    render(<DeveloperShell initialSection="ce-controls" embedded />);
    expect(screen.getByTestId("tab-developer-ce-controls").getAttribute("aria-selected")).toBe(
      "true",
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-table").textContent).toContain("sys_EditBox");
  });

  it("loads sites catalog section", async () => {
    render(<DeveloperShell initialSection="sites" embedded />);
    expect(screen.getByTestId("tab-developer-sites").getAttribute("aria-selected")).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-site-table").textContent).toContain("Corporate");
  });

  it("edits content type workflow and template associations on dedicated PUTs", async () => {
    const {
      updateContentTypeDetail,
      setContentTypeAllowedWorkflows,
      replaceContentTypeAllowedTemplates,
      getContentTypeAllowedTemplates,
    } = await import("../../../main/ts/api/developer/contentTypesApi");
    (updateContentTypeDetail as ReturnType<typeof vi.fn>).mockClear();
    (setContentTypeAllowedWorkflows as ReturnType<typeof vi.fn>).mockClear();
    (replaceContentTypeAllowedTemplates as ReturnType<typeof vi.fn>).mockClear();
    (getContentTypeAllowedTemplates as ReturnType<typeof vi.fn>).mockClear();
    (getContentTypeAllowedTemplates as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { name: "perc.page" },
      { name: "perc.page.summary", label: "perc.page.summary" },
    ]);
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-wf-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-wf-add-name"), {
      target: { value: "Standard Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-wf-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-row-1")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-tpl-add-name"), {
      target: { value: "perc.page.summary" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-tpl-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeAllowedWorkflows).toHaveBeenCalled();
    });
    const wfBody = (setContentTypeAllowedWorkflows as ReturnType<typeof vi.fn>).mock.calls.at(
      -1,
    )?.[1];
    expect(wfBody.allowedWorkflows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Simple Workflow" }),
        expect.objectContaining({ name: "Standard Workflow" }),
      ]),
    );
    expect(wfBody.defaultWorkflow).toEqual(
      expect.objectContaining({ name: "Simple Workflow" }),
    );
    await waitFor(() => {
      expect(replaceContentTypeAllowedTemplates).toHaveBeenCalled();
    });
    expect(replaceContentTypeAllowedTemplates).toHaveBeenCalledWith(
      "percPage",
      expect.arrayContaining([
        expect.objectContaining({ name: "perc.page" }),
        expect.objectContaining({ name: "perc.page.summary" }),
      ]),
    );
    expect(getContentTypeAllowedTemplates).toHaveBeenCalledWith("percPage");
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
  });

  it("loads keywords section and opens editor", async () => {
    render(<DeveloperShell initialSection="keywords" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-kw-table")).toBeTruthy();
    });
    expect(screen.getByText("Status")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByTestId("developer-kw-new")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-kw-new"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-kw-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-kw-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-kw-table")).toBeTruthy();
    });
  });

  it("opens community-visibility navigator section (SE-05)", async () => {
    render(<DeveloperShell initialSection="community-visibility" embedded />);
    expect(
      screen.getByTestId("tab-developer-community-visibility").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-cvn-panel")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-cvn-tree")).toBeTruthy();
  });

  it("opens preferences section with default ACL security surface", async () => {
    render(<DeveloperShell initialSection="preferences" embedded />);
    expect(
      screen.getByTestId("tab-developer-preferences").getAttribute("aria-selected"),
    ).toBe("true");
    await waitFor(() => {
      expect(screen.getByTestId("developer-prefs-panel")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-prefs-security")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-prefs-acl-table")).toBeTruthy();
    });
  });

  it("loads templates slots and communities catalogs", async () => {
    const { unmount } = render(<DeveloperShell initialSection="templates" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(screen.getByText("perc.page")).toBeTruthy();
    unmount();

    const r2 = render(<DeveloperShell initialSection="slots" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-table")).toBeTruthy();
    });
    expect(screen.getByText("target")).toBeTruthy();
    // Open is button-only (row click removed for a11y / selectionKey null safety)
    fireEvent.click(screen.getByRole("button", { name: /Open Target/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-slot-args")).toBeTruthy();
    expect(screen.getByTestId("developer-slot-associations")).toBeTruthy();
    expect(screen.getByTestId("developer-slot-label")).toBeTruthy();
    expect(screen.getByTestId("developer-slot-lock-save")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-slot-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-table")).toBeTruthy();
    });
    r2.unmount();

    render(<DeveloperShell initialSection="communities" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    expect(screen.getByText("Default Community")).toBeTruthy();
  });

  it("opens community detail from list row", async () => {
    const { getCommunityVisibility } = await import(
      "../../../main/ts/api/developer/assemblyApi"
    );
    (getCommunityVisibility as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        name: "percPage",
        label: "Page",
        type: "NODEDEF",
        guid: { stringValue: "0-2-301", uuid: 301 },
      },
      {
        name: "perc.page",
        label: "Page template",
        type: "TEMPLATE",
        guid: { stringValue: "0-10-1", uuid: 1 },
      },
    ]);
    render(<DeveloperShell initialSection="communities" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Default/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-roles")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
    expect(screen.getByText("Editor")).toBeTruthy();
    expect(screen.getByTestId("developer-comm-roles-save")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-visibility-table")).toBeTruthy();
    });
    expect(screen.getByText("NODEDEF")).toBeTruthy();
    expect(getCommunityVisibility).toHaveBeenCalled();
    expect(screen.getByTestId("developer-comm-gaps")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
  });

  it("shows empty community visibility state", async () => {
    const { getCommunityVisibility } = await import(
      "../../../main/ts/api/developer/assemblyApi"
    );
    (getCommunityVisibility as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    render(<DeveloperShell initialSection="communities" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Default/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-visibility-empty")).toBeTruthy();
    });
  });

  it("shows community visibility error state", async () => {
    const { getCommunityVisibility } = await import(
      "../../../main/ts/api/developer/assemblyApi"
    );
    (getCommunityVisibility as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      Object.assign(new Error("vis fail"), { status: 500 }),
    );
    render(<DeveloperShell initialSection="communities" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Default/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-visibility-error").textContent).toMatch(
        /visibility|fail|error/i,
      );
    });
  });

  it("shows no-guid message when community detail lacks guid", async () => {
    const { getCommunityDetail, getCommunityVisibility } = await import(
      "../../../main/ts/api/developer/assemblyApi"
    );
    (getCommunityVisibility as ReturnType<typeof vi.fn>).mockClear();
    (getCommunityDetail as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      name: "Default",
      label: "Default",
      description: "Default Community",
      // no guid and no id — cannot synthesize 0-13-{id}
      roleList: [
        { roleId: 1, roleName: "Admin", roleGuid: { stringValue: "0-14-1", uuid: 1 } },
      ],
    });
    render(<DeveloperShell initialSection="communities" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Default/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-visibility-error").textContent).toMatch(
        /GUID not available/i,
      );
    });
    expect(getCommunityVisibility).not.toHaveBeenCalled();
  });

  it("opens template detail from list row", async () => {
    render(<DeveloperShell initialSection="templates" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Page/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-bindings")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-bindings-table")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slots")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-lock-save")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-binding-add")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-gaps")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-tpl-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
  });

  it("edits template bindings and slot membership and saves", async () => {
    const { updateTemplateDetail } = await import("../../../main/ts/api/developer/assemblyApi");
    render(<DeveloperShell initialSection="templates" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Page/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-var-0")).toBeTruthy();
    });
    const saveBtn = screen.getByTestId("developer-tpl-lock-save");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });

    fireEvent.change(screen.getByTestId("developer-tpl-binding-expr-0"), {
      target: { value: "$sys.item.fields.title" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-slot-check-name:sidebar"));
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(updateTemplateDetail).toHaveBeenCalled();
    });
    const body = (updateTemplateDetail as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1];
    expect(body.bindings[0].expression).toBe("$sys.item.fields.title");
    expect(body.slots.map((s: { name?: string }) => s.name)).toEqual(
      expect.arrayContaining(["target", "sidebar"]),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(/saved/i);
    });
  });

  it("edits slot associations and saves", async () => {
    const { updateSlotDetail } = await import("../../../main/ts/api/developer/assemblyApi");
    render(<DeveloperShell initialSection="slots" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Target/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-assoc-table")).toBeTruthy();
    });
    const saveBtn = screen.getByTestId("developer-slot-lock-save");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId("developer-slot-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-slot-assoc-ct") as HTMLInputElement).disabled,
      ).toBe(false);
    });

    fireEvent.change(screen.getByTestId("developer-slot-assoc-ct"), {
      target: { value: "percPage" },
    });
    fireEvent.change(screen.getByTestId("developer-slot-assoc-tpl"), {
      target: { value: "perc.page" },
    });
    fireEvent.click(screen.getByTestId("developer-slot-assoc-add"));
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(updateSlotDetail).toHaveBeenCalled();
    });
    const body = (updateSlotDetail as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1];
    expect(body.associations).toHaveLength(2);
    expect(body.associations[1].contentTypeName).toBe("percPage");
    expect(body.associations[1].templateName).toBe("perc.page");
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-detail-notice").textContent).toMatch(/saved/i);
    });
  });

  it("keeps Developer mounted when slot associations are a non-array Jackson envelope (#3554)", async () => {
    const { getSlotDetail } = await import("../../../main/ts/api/developer/assemblyApi");
    (getSlotDetail as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      name: "sys_AutoIndex",
      label: "Auto Index",
      associations: { empty: false },
      designGaps: {
        DesignGap: { code: "SLOT_CREATE_DELETE", message: "Create / delete not supported" },
      },
    });
    render(<DeveloperShell initialSection="slots" embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Open Target/i }));
    await waitFor(() => {
      expect(screen.getByTestId("developer-slot-detail")).toBeTruthy();
    });
    expect(screen.queryByTestId("route-error")).toBeNull();
    expect(screen.getByTestId("tab-developer-slots")).toBeTruthy();
    expect(screen.getByTestId("developer-slot-assoc-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-slot-gaps").textContent).toContain(
      "Create / delete not supported",
    );
    expect(screen.queryByTestId("developer-slot-detail-error")).toBeNull();
  });

  it("edits object ACL permissions on content type detail and saves", async () => {
    const { saveObjectAcl, getAclForObject } = await import(
      "../../../main/ts/api/developer/aclApi"
    );
    (saveObjectAcl as ReturnType<typeof vi.fn>).mockClear();
    (getAclForObject as ReturnType<typeof vi.fn>).mockResolvedValue(defaultAclPayload);
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });
    const saveBtn = screen.getByTestId("developer-ct-acl-save");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);

    const deleteCheck = screen.getByTestId("developer-ct-acl-perm-id:10-DELETE");
    expect((deleteCheck as HTMLInputElement).checked).toBe(false);
    fireEvent.click(deleteCheck);
    expect((deleteCheck as HTMLInputElement).checked).toBe(true);
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(saveObjectAcl).toHaveBeenCalled();
    });
    const payload = (saveObjectAcl as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const defaultEntry = payload.aclEntries.find((e: { id?: number }) => e.id === 10);
    const perms = defaultEntry.permissions.map((p: { permission: string }) => p.permission);
    expect(perms).toEqual(
      expect.arrayContaining(["READ", "UPDATE", "DELETE", "CUSTOM_LEGACY"]),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-notice").textContent).toMatch(/saved/i);
    });
  });

  it("reports ACL reload error separately when save succeeds but reload fails", async () => {
    const { saveObjectAcl, getAclForObject } = await import(
      "../../../main/ts/api/developer/aclApi"
    );
    (saveObjectAcl as ReturnType<typeof vi.fn>).mockClear();
    (saveObjectAcl as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    let getCalls = 0;
    (getAclForObject as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      getCalls += 1;
      if (getCalls === 1) {
        return defaultAclPayload;
      }
      const err = new Error("reload boom") as Error & { status?: number };
      err.status = 500;
      throw err;
    });

    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-acl-perm-id:10-DELETE"));
    fireEvent.click(screen.getByTestId("developer-ct-acl-save"));

    await waitFor(() => {
      expect(saveObjectAcl).toHaveBeenCalled();
    });
    await waitFor(() => {
      const notice = screen.getByTestId("developer-ct-acl-notice").textContent || "";
      expect(notice).toMatch(/saved/i);
    });
    await waitFor(() => {
      const err = screen.getByTestId("developer-ct-acl-error").textContent || "";
      expect(err).toMatch(/could not reload/i);
      expect(err).not.toMatch(/^Could not save object ACL/);
    });
  });

  it("adds and removes ACL entries then saves full entry list", async () => {
    const { saveObjectAcl, getAclForObject } = await import(
      "../../../main/ts/api/developer/aclApi"
    );
    (saveObjectAcl as ReturnType<typeof vi.fn>).mockClear();
    (getAclForObject as ReturnType<typeof vi.fn>).mockResolvedValue(defaultAclPayload);

    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });

    // Remove Admin entry (id 11)
    fireEvent.click(screen.getByTestId("developer-ct-acl-remove-id:11"));
    expect(screen.queryByTestId("developer-ct-acl-row-id:11")).toBeNull();

    // Add Editor role
    fireEvent.change(screen.getByTestId("developer-ct-acl-add-name"), {
      target: { value: "Editor" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-acl-add-type"), {
      target: { value: "ROLE" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-acl-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-row-__new:1")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-ct-acl-save"));
    await waitFor(() => {
      expect(saveObjectAcl).toHaveBeenCalled();
    });
    const payload = (saveObjectAcl as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    const names = payload.aclEntries.map(
      (e: { name?: string; principal?: { name?: string } }) =>
        e.name || e.principal?.name,
    );
    expect(names).toEqual(expect.arrayContaining(["Default", "Editor"]));
    expect(names).not.toEqual(expect.arrayContaining(["Admin"]));
    const editor = payload.aclEntries.find(
      (e: { name?: string }) => e.name === "Editor",
    );
    expect(editor.type.type).toBe("ROLE");
    expect(editor.permissions.map((p: { permission: string }) => p.permission)).toEqual(
      expect.arrayContaining(["READ"]),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-notice").textContent).toMatch(/saved/i);
    });
  });

  it("rejects duplicate ACL entry name+type without adding a row", async () => {
    const { getAclForObject } = await import("../../../main/ts/api/developer/aclApi");
    (getAclForObject as ReturnType<typeof vi.fn>).mockResolvedValue(defaultAclPayload);

    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("developer-ct-acl-add-name"), {
      target: { value: "Default" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-acl-add-type"), {
      target: { value: "ROLE" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-acl-add"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-error").textContent).toMatch(
        /already exists/i,
      );
    });
    expect(screen.queryByTestId("developer-ct-acl-row-__new:1")).toBeNull();
  });

  it("creates an ACL when object has none (404)", async () => {
    const { getAclForObject, createObjectAcl, saveObjectAcl } = await import(
      "../../../main/ts/api/developer/aclApi"
    );
    const { loadDefaultAclTemplate } = await import(
      "../../../main/ts/api/developer/preferencesApi"
    );
    const createdAcl = {
      id: 99,
      name: "new-object-acl",
      guid: { stringValue: "0-4-99", uuid: 99 },
      aclEntries: [
        {
          id: 100,
          name: "admin",
          type: { type: "USER", name: "admin" },
          permissions: [{ permission: "OWNER" }],
        },
      ],
    };
    const afterTemplate = {
      ...createdAcl,
      aclEntries: [
        ...createdAcl.aclEntries,
        {
          id: 101,
          name: "Default",
          type: { type: "USER", name: "Default" },
          permissions: [{ permission: "READ" }],
        },
        {
          id: 102,
          name: "AnyCommunity",
          type: { type: "COMMUNITY", name: "AnyCommunity" },
          permissions: [{ permission: "RUNTIME_VISIBLE" }],
        },
      ],
    };
    (getAclForObject as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(Object.assign(new Error("not found"), { status: 404 }))
      .mockResolvedValueOnce(afterTemplate);
    (createObjectAcl as ReturnType<typeof vi.fn>).mockClear();
    (createObjectAcl as ReturnType<typeof vi.fn>).mockResolvedValueOnce(createdAcl);
    (saveObjectAcl as ReturnType<typeof vi.fn>).mockClear();
    (loadDefaultAclTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
      template: {
        version: 1,
        entries: [
          { name: "Default", type: "USER", permissions: ["READ"] },
          { name: "AnyCommunity", type: "COMMUNITY", permissions: ["RUNTIME_VISIBLE"] },
        ],
      },
      fromPreference: true,
    });

    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-acl-create-form")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-ct-acl-owner-name"), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-acl-owner-type"), {
      target: { value: "USER" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-acl-create"));

    await waitFor(() => {
      expect(createObjectAcl).toHaveBeenCalledWith(
        "0-2-301",
        expect.objectContaining({ name: "admin", type: "USER" }),
      );
    });
    await waitFor(() => {
      expect(saveObjectAcl).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-acl-row-id:100")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-acl-row-id:101")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-acl-row-id:102")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-notice").textContent).toMatch(
        /template applied/i,
      );
    });
  });
});
