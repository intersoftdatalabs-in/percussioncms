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

import React, { useEffect, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { extractRestErrorMessage, isApiError } from "../api/client";
import {
  jacksonSingularAsList,
  jacksonSingularAsStringList,
  copyPipelineResource,
  createPipelineResource,
  createPipelineResourceFromTable,
  deleteDatasourceBackend,
  deletePipelineApplication,
  deletePipelineResource,
  executeResource,
  getApplicationDetail,
  getApplicationValidation,
  getCacheConfig,
  getHooks,
  getLastTrace,
  getPager,
  getPipelineIr,
  getPipelineOpenApi,
  getHttpDiagnostics,
  getSecurity,
  testNotifier,
  guessPipelineMapper,
  normalizePipelineFilterGroupWire,
  normalizeStylesheetUriInput,
  openApiDownloadFilename,
  publishPipelineOpenApi,
  putBinaryResource,
  putCacheConfig,
  putDatasourceBackend,
  putFilterGroup,
  putHooks,
  putMapper,
  putPageTank,
  putPager,
  putResultPage,
  putHttpBackendTank,
  putSelector,
  putSecurity,
  putSqlBackendTank,
  putTracing,
  putTransactionMode,
  putUpdater,
  putWebhookHooks,
  retrieveBinaryResource,
  setApplicationEnabled,
  startApplication,
  stopApplication,
  testDatasourceBackendConnection,
  promotePipelineToNativeIr,
  testInvokeResource,
  listPipelineFunctions,
  updatePipelineApplicationMetadata,
  updatePipelineResource,
} from "../api/developer/pipelinesApi";
import { downloadXmlFile } from "../api/developer/contentTypeImportExport";
import { listExtensions } from "../api/developer/extensionsApi";
import {
  downloadBundleFile,
  exportPipelineApplication,
  exportPipelineBundle,
} from "../api/developer/pipelineImportExport";
import type { PipelineOpenApiFormat } from "../api/developer/pipelinesApi";
import type {
  ApplicationDetail,
  ApplicationValidationProblem,
  ApplicationValidationResult,
  ExtensionDef,
  PipelineAclEntry,
  PipelineBinaryResource,
  PipelineCacheConfig,
  PipelineExecuteRequest,
  PipelineExecuteResult,
  PipelineFilterGroup,
  PipelineFunctionDescriptor,
  PipelineHttpBackendTank,
  PipelineIrBackendTable,
  PipelineIrDocument,
  PipelineIrResource,
  PipelineIrStages,
  PipelineMapper,
  PipelineMapperEntry,
  PipelinePageDataTank,
  PipelinePager,
  PipelinePagerSort,
  PipelinePagingMeta,
  PipelineRequestTrace,
  PipelineResultPage,
  PipelineHttpDiagnostics,
  PipelineNotifierRecipient,
  PipelineNotifierTestResult,
  PipelineSecuritySettings,
  PipelineSelector,
  PipelineSqlBackendJoin,
  PipelineSqlBackendTable,
  PipelineSqlBackendTank,
  PipelineTransactionMode,
  PipelineUpdater,
} from "../api/developer/types";
import { PIPELINE_TRANSACTION_MODES } from "../api/developer/types";
import {
  FILTER_CMS_ITEM_STATUS_REFS,
  FILTER_OPERATORS,
  FILTER_USER_CONTEXT_KEYS,
  FILTER_VALUE_KINDS,
  FILTER_VALUE_TYPES,
  addNestedFilterPredicate,
  addRootFilterPredicate,
  clientFilterGroupError,
  defaultNestedFilterGroup,
  FILTER_FUNCTION_ARG_PREFIXES,
  FILTER_LEFT_KINDS,
  addFilterGroupAtGroupPath,
  addFilterPredicateAtGroupPath,
  ensureNestedFilterGroup,
  isFilterGroupNode,
  isFilterUnaryOperator,
  parseSqlFunctionExpression,
  patchFilterNodeAtPath,
  removeFilterChildAtPath,
  setFilterGroupOpAtPath,
  SQL_FUNCTION_CATALOG,
  sqlFunctionLeft,
  type FilterNodePath,
} from "./pipelineFilterGroup";
import { PipelineHooksEditor } from "./PipelineHooksEditor";
import { CatalogPickSelect } from "./PipelineCatalogPicker";
import {
  appendCommaToken,
  bareColumnOptions,
  datasourcePickerOptions,
  parseGuessDocumentFields,
  primaryKeyColumns,
  qualifiedColumnOptions,
  tablePickerOptions,
  useDatasourceTables,
  usePipelineCatalog,
  type CatalogPickerOption,
} from "./pipelineCatalog";
import {
  cloneHooksDraft,
  clientHooksError,
  hooksDraftFromWire,
  hooksWireFromDraft,
  type PipelineHookDraft,
  type PipelineHooksDraft,
} from "./pipelineHooks";
import {
  catalogColors,
  errorAlert,
  metaGrid,
  monoCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";

const DEFAULT_INVOKE_BODY = '{\n  "params": {}\n}\n';

const ACL_QUERY = 0x1;
const ACL_CREATE = 0x2;
const ACL_UPDATE = 0x4;
const ACL_DELETE = 0x8;
const ACL_DESIGN_READ = 0x10;
const ACL_DESIGN_UPDATE = 0x20;
const ACL_DESIGN_DELETE = 0x40;
const ACL_MODIFY_ACL = 0x80;

const ACL_MERGE_VALUES = [
  "useMaximumAccess",
  "useMinimumAccess",
  "mergeMaximumAccess",
  "mergeMinimumAccess",
];

interface SecurityAclDraft {
  name: string;
  type: string;
  accessLevel: number;
}

interface SecurityRecipientDraft {
  name: string;
  sendEnabled: boolean;
}

function securityAclDraftsFromSettings(
  settings: PipelineSecuritySettings | null | undefined,
): SecurityAclDraft[] {
  return (settings?.acl || []).map((entry) => ({
    name: (entry?.name || "").trim(),
    type: (entry?.type || "USER").toUpperCase(),
    accessLevel: Number.isFinite(entry?.accessLevel) ? Number(entry?.accessLevel) : 0,
  }));
}

function securityRecipientDraftsFromSettings(
  settings: PipelineSecuritySettings | null | undefined,
): SecurityRecipientDraft[] {
  return (settings?.notifierRecipients || []).map((recipient) => ({
    name: (recipient?.name || "").trim(),
    sendEnabled: recipient?.sendEnabled !== false,
  }));
}

function securityErrMsg(err: unknown, fallback: string): string {
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.PIPE_SECURITY_FORBIDDEN;
  }
  return panelErrMsg(err, fallback);
}

function validatedSecurityAcl(
  rows: SecurityAclDraft[],
): { acl: PipelineAclEntry[] } | { error: string } {
  const acl = rows.map((entry) => ({
    name: entry.name.trim(),
    type: entry.type,
    accessLevel: entry.accessLevel & 0xff,
  }));
  if (acl.some((entry) => !entry.name)) {
    return { error: DEV_MSG.PIPE_SECURITY_NAME_REQUIRED };
  }
  return { acl };
}

function validatedSecurityRecipients(
  rows: SecurityRecipientDraft[],
): { recipients: PipelineNotifierRecipient[] } | { error: string } {
  const recipients = rows.map((recipient) => ({
    name: recipient.name.trim(),
    sendEnabled: recipient.sendEnabled === true,
  }));
  if (recipients.some((recipient) => !recipient.name)) {
    return { error: DEV_MSG.PIPE_SECURITY_RECIPIENT_REQUIRED };
  }
  return { recipients };
}

function validatedSecurityNotifier(
  serverRaw: string,
  fromRaw: string,
  recipients: PipelineNotifierRecipient[],
): { server: string; from: string } | { error: string } {
  const server = serverRaw.trim();
  const from = fromRaw.trim();
  if ((from || recipients.length > 0) && !server) {
    return { error: DEV_MSG.PIPE_SECURITY_SERVER_REQUIRED };
  }
  return { server, from };
}

function validatedSecurityEncryptorKeyBits(
  required: boolean,
  raw: string,
): { keyBits: number | null } | { error: string } {
  if (!required) {
    return { keyBits: null };
  }
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 4096) {
    return { error: DEV_MSG.PIPE_SECURITY_KEY_INVALID };
  }
  return { keyBits: parsed };
}

function buildSecuritySaveBody(input: {
  acl: SecurityAclDraft[];
  recipients: SecurityRecipientDraft[];
  merge: string;
  encryptorRequired: boolean;
  encryptorKeyStrength: string;
  notifierServer: string;
  notifierFrom: string;
}): { body: PipelineSecuritySettings } | { error: string } {
  const acl = validatedSecurityAcl(input.acl);
  if ("error" in acl) return acl;
  const recipients = validatedSecurityRecipients(input.recipients);
  if ("error" in recipients) return recipients;
  const notifier = validatedSecurityNotifier(
    input.notifierServer,
    input.notifierFrom,
    recipients.recipients,
  );
  if ("error" in notifier) return notifier;
  const key = validatedSecurityEncryptorKeyBits(
    input.encryptorRequired,
    input.encryptorKeyStrength,
  );
  if ("error" in key) return key;
  return {
    body: {
      acl: acl.acl,
      aclMultiMembership: input.merge || null,
      encryptorRequired: input.encryptorRequired ? true : null,
      encryptorKeyStrength: input.encryptorRequired ? key.keyBits : null,
      notifierProviderType: 1,
      notifierServer: notifier.server || null,
      notifierFrom: notifier.from || null,
      notifierRecipients: recipients.recipients,
    },
  };
}

/**
 * Filter-group predicate row with the #8351 Value Selector: right-operand kind
 * (LITERAL/PARAM/COLUMN/USER_CONTEXT/HEADER/COOKIE/CMS_ITEM_STATUS/COLLECTION), typed-literal
 * coercion type, and catalog pickers for user-context keys and CMS item status references.
 * Request-context kinds resolve server-side from trusted context at execute time.
 */
function FilterPredicateRow(props: {
  testPrefix: string;
  node: PipelineFilterGroup;
  disabled: boolean;
  onChange: (patch: Partial<PipelineFilterGroup>) => void;
  ariaLabelSuffix?: string;
  leftOptions?: CatalogPickerOption[];
}) {
  const { testPrefix, node, disabled, onChange, ariaLabelSuffix, leftOptions } = props;
  const operator = node.operator || "=";
  const rightKind = (node.rightKind || "LITERAL").toUpperCase();
  const collectionOp = operator === "IN" || operator === "NOT IN";
  // SEL-02/SEL-04 (#8485): unary operators take no right operand; every other predicate can
  // opt into omit-when-null so a missing/null bound value elides the clause at execute.
  const unaryOperator = isFilterUnaryOperator(operator);
  const showsValueType =
    !unaryOperator && (rightKind === "LITERAL" || rightKind === "COLLECTION");
  // Raw collection draft (#8351 agy BLOCK 4): parsing on every keystroke stripped trailing
  // delimiters, so a second value could not be typed. The draft keeps raw text while editing;
  // parsed values are emitted on change and an external change (reload/kind switch) resyncs it.
  const joinedValues = (node.rightValues || []).join(", ");
  const [collectionDraft, setCollectionDraft] = React.useState(joinedValues);
  const lastEmitted = React.useRef(joinedValues);
  React.useEffect(() => {
    if (joinedValues !== lastEmitted.current) {
      lastEmitted.current = joinedValues;
      setCollectionDraft(joinedValues);
    }
  }, [joinedValues]);

  function onKindChange(nextKind: string) {
    const patch: Partial<PipelineFilterGroup> = { rightKind: nextKind };
    if (nextKind !== "LITERAL" && nextKind !== "COLLECTION") {
      // Hidden stale literal type must never block later saves (#8351 agy BLOCK 5).
      patch.valueType = undefined;
    }
    if (nextKind === "COLLECTION") {
      if (!collectionOp) {
        patch.operator = "IN";
      }
      if (!(node.rightValues || []).length && node.right) {
        patch.rightValues = [node.right];
      }
      // Declared values own the operand; never fall back to a stale source name (#8351).
      patch.right = undefined;
    }
    if (
      nextKind === "USER_CONTEXT" &&
      !(FILTER_USER_CONTEXT_KEYS as readonly string[]).includes(node.right || "")
    ) {
      patch.right = FILTER_USER_CONTEXT_KEYS[0];
    }
    if (
      nextKind === "CMS_ITEM_STATUS" &&
      !/^(CONTENTSTATUS|WORKFLOWAPPS|STATES)\./i.test(node.right || "")
    ) {
      patch.right = FILTER_CMS_ITEM_STATUS_REFS[0];
    }
    onChange(patch);
  }

  function onOperatorChange(nextOp: string) {
    const patch: Partial<PipelineFilterGroup> = { operator: nextOp };
    if (isFilterUnaryOperator(nextOp)) {
      // Unary ops hide every right-operand control; reset stale operand state so a row
      // switched from IN/COLLECTION (or a typed CMS operand) stays saveable (#8485 agy BLOCK).
      patch.rightKind = "LITERAL";
      patch.right = undefined;
      patch.rightValues = undefined;
      patch.valueType = undefined;
      patch.omitWhenNull = false;
    }
    if ((nextOp === "IN" || nextOp === "NOT IN") && rightKind === "LITERAL") {
      patch.rightKind = "COLLECTION";
      patch.rightValues = node.right ? [node.right] : [];
      patch.right = undefined;
    }
    onChange(patch);
  }

  const leftKind = String(node.leftKind ?? "COLUMN").trim().toUpperCase() || "COLUMN";
  const parsedFunction =
    leftKind === "FUNCTION" ? parseSqlFunctionExpression(node.left || "") : null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
      <select
        data-testid={`${testPrefix}-left-kind`}
        aria-label={`${DEV_MSG.PIPE_FILTER_LEFT_KIND}${ariaLabelSuffix || ""}`}
        value={leftKind}
        onChange={(e) => {
          const nextKind = e.target.value;
          if (nextKind === "FUNCTION") {
            onChange({
              leftKind: nextKind,
              left: sqlFunctionLeft(node.left || "", SQL_FUNCTION_CATALOG[0].name),
            });
          } else {
            const parsed = parseSqlFunctionExpression(node.left || "");
            onChange({
              leftKind: nextKind,
              left: parsed ? parsed.column : node.left || "",
            });
          }
        }}
        disabled={disabled}
        style={{ ...textInput, maxWidth: "120px" }}
      >
        {FILTER_LEFT_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {kind}
          </option>
        ))}
      </select>
      {leftKind === "FUNCTION" ? (
        <select
          data-testid={`${testPrefix}-left-function`}
          aria-label={`${DEV_MSG.PIPE_FILTER_FUNCTION_PICK}${ariaLabelSuffix || ""}`}
          value={parsedFunction?.name || SQL_FUNCTION_CATALOG[0].name}
          onChange={(e) =>
            onChange({
              leftKind: "FUNCTION",
              left: sqlFunctionLeft(node.left || "", e.target.value),
            })
          }
          disabled={disabled}
          style={{ ...textInput, maxWidth: "150px" }}
        >
          {SQL_FUNCTION_CATALOG.map((fn) => (
            <option key={fn.name} value={fn.name}>
              {fn.name}
            </option>
          ))}
        </select>
      ) : (
        <CatalogPickSelect
          selectTestId={`${testPrefix}-left-pick`}
          ariaLabel={`${DEV_MSG.PIPE_CATALOG_COLUMN_PICK}${ariaLabelSuffix || ""}`}
          value={node.left || ""}
          options={leftOptions || []}
          onChange={(v) => onChange({ left: v })}
          disabled={disabled}
          placeholder={DEV_MSG.PIPE_CATALOG_COLUMN_PICK}
        />
      )}
      <input
        data-testid={`${testPrefix}-left`}
        aria-label={`${leftKind === "FUNCTION" ? DEV_MSG.PIPE_FILTER_FUNCTION_PICK : DEV_MSG.PIPE_FILTER_COLUMN}${ariaLabelSuffix || ""}`}
        value={node.left || ""}
        onChange={(e) => onChange({ left: e.target.value })}
        disabled={disabled}
        style={{ ...textInput, maxWidth: leftKind === "FUNCTION" ? "220px" : "160px" }}
      />
      <select
        data-testid={`${testPrefix}-op`}
        aria-label={`${DEV_MSG.PIPE_FILTER_OPERATOR}${ariaLabelSuffix || ""}`}
        value={operator}
        onChange={(e) => onOperatorChange(e.target.value)}
        disabled={disabled}
        style={{ ...textInput, maxWidth: "120px" }}
      >
        {FILTER_OPERATORS.map((op) => (
          <option key={op} value={op}>
            {op === "<>" ? "≠" : op}
          </option>
        ))}
      </select>
      {!unaryOperator ? (
        <>
      <select
        data-testid={`${testPrefix}-right-kind`}
        aria-label={`${DEV_MSG.PIPE_FILTER_VALUE_KIND}${ariaLabelSuffix || ""}`}
        value={rightKind}
        onChange={(e) => onKindChange(e.target.value)}
        disabled={disabled}
        style={{ ...textInput, maxWidth: "170px" }}
      >
        {FILTER_VALUE_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {kind}
          </option>
        ))}
      </select>
      {rightKind === "COLLECTION" ? (
        <input
          data-testid={`${testPrefix}-right-values`}
          aria-label={`${DEV_MSG.PIPE_FILTER_COLLECTION_VALUES}${ariaLabelSuffix || ""}`}
          value={collectionDraft}
          onChange={(e) => {
            setCollectionDraft(e.target.value);
            const parsed = e.target.value
              .split(",")
              .map((v) => v.trim())
              .filter((v) => v.length > 0);
            lastEmitted.current = parsed.join(", ");
            onChange({ rightValues: parsed, right: undefined });
          }}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "220px" }}
        />
      ) : rightKind === "USER_CONTEXT" ? (
        <select
          data-testid={`${testPrefix}-right-user-context`}
          aria-label={`${DEV_MSG.PIPE_FILTER_VALUE}${ariaLabelSuffix || ""}`}
          value={node.right || FILTER_USER_CONTEXT_KEYS[0]}
          onChange={(e) => onChange({ right: e.target.value })}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "180px" }}
        >
          {FILTER_USER_CONTEXT_KEYS.map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </select>
      ) : rightKind === "CMS_ITEM_STATUS" ? (
        <select
          data-testid={`${testPrefix}-right-cms-status`}
          aria-label={`${DEV_MSG.PIPE_FILTER_VALUE}${ariaLabelSuffix || ""}`}
          value={node.right || FILTER_CMS_ITEM_STATUS_REFS[0]}
          onChange={(e) => onChange({ right: e.target.value })}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "220px" }}
        >
          {FILTER_CMS_ITEM_STATUS_REFS.map((ref) => (
            <option key={ref} value={ref}>
              {ref}
            </option>
          ))}
        </select>
      ) : (
        <input
          data-testid={`${testPrefix}-right`}
          aria-label={`${DEV_MSG.PIPE_FILTER_VALUE}${ariaLabelSuffix || ""}`}
          value={node.right || ""}
          onChange={(e) => onChange({ right: e.target.value })}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "180px" }}
        />
      )}
      {showsValueType ? (
        <select
          data-testid={`${testPrefix}-value-type`}
          aria-label={`${DEV_MSG.PIPE_FILTER_VALUE_TYPE}${ariaLabelSuffix || ""}`}
          value={(node.valueType || "STRING").toUpperCase()}
          onChange={(e) => onChange({ valueType: e.target.value })}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "130px" }}
        >
          {FILTER_VALUE_TYPES.map((valueType) => (
            <option key={valueType} value={valueType}>
              {valueType}
            </option>
          ))}
        </select>
      ) : null}
          <label
            htmlFor={`${testPrefix}-omit-when-null`}
            style={{ display: "flex", alignItems: "center", gap: "6px" }}
          >
            <input
              id={`${testPrefix}-omit-when-null`}
              type="checkbox"
              data-testid={`${testPrefix}-omit-when-null`}
              aria-label={`${DEV_MSG.PIPE_FILTER_OMIT_WHEN_NULL}${ariaLabelSuffix || ""}`}
              checked={!!node.omitWhenNull}
              onChange={(e) => onChange({ omitWhenNull: e.target.checked })}
              disabled={disabled}
            />
            {DEV_MSG.PIPE_FILTER_OMIT_WHEN_NULL}
          </label>
        </>
      ) : null}
    </div>
  );
}

/**
 * Recursive filter-group editor (#8537). The server clause tree
 * (`PSPipelineFilterGroup`) already supports GROUP nodes at any depth; this
 * editor renders every GROUP child as its own group header (AND/OR operator)
 * with dynamic add-predicate / add-group / remove controls at every level,
 * instead of the pre-existing 2-level shape where a depth-3+ GROUP fell
 * through to predicate rows. The root group and the canonical nested group
 * (the root's first GROUP child) keep their legacy testids
 * (`developer-pipe-filter-root-op`, `...-pred-N`, `...-nested-op`,
 * `...-nested-N`) so existing specs keep working; deeper (or additional)
 * groups use path-encoded testids such as `developer-pipe-filter-g1-1-op`.
 * Edits are dispatched to the panel by child-index path and applied with the
 * path helpers in `pipelineFilterGroup`, which preserve the rest of the tree.
 */
function FilterGroupEditor(props: {
  group: PipelineFilterGroup;
  path: FilterNodePath;
  disabled: boolean;
  leftOptions?: CatalogPickerOption[];
  canonicalNested?: boolean;
  removable?: boolean;
  removeDisabled?: boolean;
  onPatchNode: (path: FilterNodePath, patch: Partial<PipelineFilterGroup>) => void;
  onSetGroupOp: (groupPath: FilterNodePath, op: string) => void;
  onAddPredicate: (groupPath: FilterNodePath) => void;
  onAddGroup: (groupPath: FilterNodePath) => void;
  onRemoveChild: (path: FilterNodePath) => void;
}) {
  const {
    group,
    path,
    disabled,
    leftOptions,
    canonicalNested,
    removable,
    removeDisabled,
    onPatchNode,
    onSetGroupOp,
    onAddPredicate,
    onAddGroup,
    onRemoveChild,
  } = props;
  const isRoot = path.length === 0;
  const base = `developer-pipe-filter-g${path.join("-")}`;
  const opTestId = isRoot
    ? "developer-pipe-filter-root-op"
    : canonicalNested
      ? "developer-pipe-filter-nested-op"
      : `${base}-op`;
  const addPredicateTestId = isRoot
    ? "developer-pipe-filter-add-predicate"
    : canonicalNested
      ? "developer-pipe-filter-add-nested-predicate"
      : `${base}-add-predicate`;
  const addGroupTestId = isRoot
    ? "developer-pipe-filter-add-group"
    : canonicalNested
      ? "developer-pipe-filter-add-nested-group"
      : `${base}-add-group`;
  const containerTestId = isRoot
    ? "developer-pipe-filter-root-group"
    : canonicalNested
      ? "developer-pipe-filter-nested-group"
      : `${base}-group`;
  const groupLabel = isRoot
    ? DEV_MSG.PIPE_FILTER_ROOT_OP
    : canonicalNested
      ? DEV_MSG.PIPE_FILTER_NESTED_OP
      : `${DEV_MSG.PIPE_FILTER_GROUP} ${path.length + 1}`;
  const addPredicateLabel = canonicalNested
    ? DEV_MSG.PIPE_FILTER_ADD_NESTED_PREDICATE
    : DEV_MSG.PIPE_FILTER_ADD_PREDICATE;
  const addGroupLabel = canonicalNested
    ? DEV_MSG.PIPE_FILTER_ADD_NESTED_GROUP
    : DEV_MSG.PIPE_FILTER_ADD_GROUP;
  const removePredicateLabel = canonicalNested
    ? DEV_MSG.PIPE_FILTER_REMOVE_NESTED_PREDICATE
    : DEV_MSG.PIPE_FILTER_REMOVE_PREDICATE;
  // Defensive: a one-child group can arrive with `children` as a singular
  // object (#8537); wire normalization coerces it, but never crash on it.
  const rawChildren = group.children as unknown;
  const children: PipelineFilterGroup[] = Array.isArray(rawChildren)
    ? rawChildren
    : rawChildren != null && typeof rawChildren === "object"
      ? [rawChildren as PipelineFilterGroup]
      : [];
  const predicateCount = children.filter((child) => !isFilterGroupNode(child)).length;
  let predicateOrdinal = 0;
  let groupSeen = false;
  return (
    <div
      data-testid={containerTestId}
      style={{
        marginBottom: "12px",
        marginLeft: path.length > 1 ? "16px" : undefined,
        paddingLeft: path.length > 1 ? "12px" : undefined,
        borderLeft: path.length > 1 ? "2px solid" : undefined,
      }}
    >
      <div style={{ marginBottom: "12px" }}>
        <label htmlFor={opTestId} style={fieldLabel}>
          {groupLabel}
        </label>
        <select
          id={opTestId}
          data-testid={opTestId}
          value={group.op || (isRoot ? "AND" : "OR")}
          onChange={(e) => onSetGroupOp(path, e.target.value)}
          disabled={disabled}
          style={{ ...textInput, maxWidth: "160px" }}
        >
          <option value="AND">AND</option>
          <option value="OR">OR</option>
        </select>
      </div>
      {children.map((child, childIndex) => {
        const childPath = [...path, childIndex];
        if (isFilterGroupNode(child)) {
          const isCanonical = isRoot && !groupSeen;
          groupSeen = true;
          return (
            <FilterGroupEditor
              key={childIndex}
              group={child}
              path={childPath}
              disabled={disabled}
              leftOptions={leftOptions}
              canonicalNested={isCanonical}
              removable={!isCanonical}
              removeDisabled={children.length <= 1}
              onPatchNode={onPatchNode}
              onSetGroupOp={onSetGroupOp}
              onAddPredicate={onAddPredicate}
              onAddGroup={onAddGroup}
              onRemoveChild={onRemoveChild}
            />
          );
        }
        const ordinal = predicateOrdinal;
        predicateOrdinal += 1;
        const predicatePrefix = isRoot
          ? `developer-pipe-filter-pred-${ordinal}`
          : canonicalNested
            ? `developer-pipe-filter-nested-${ordinal}`
            : `${base}-pred-${ordinal}`;
        // Legacy aria suffixes: bare for the first root row, numbered otherwise.
        const ariaLabelSuffix =
          isRoot && ordinal === 0 ? undefined : ` ${ordinal + 1}`;
        const removePredicateDisabled =
          disabled || (isRoot ? predicateCount <= 1 : children.length <= 1);
        return (
          <div key={childIndex} style={{ marginBottom: "12px" }}>
            {isRoot ? <span style={fieldLabel}>{DEV_MSG.PIPE_FILTER_PRED}</span> : null}
            <FilterPredicateRow
              testPrefix={predicatePrefix}
              ariaLabelSuffix={ariaLabelSuffix}
              node={child}
              disabled={disabled}
              leftOptions={leftOptions}
              onChange={(patch) => onPatchNode(childPath, patch)}
            />
            <button
              type="button"
              data-testid={`${predicatePrefix}-remove`}
              aria-label={`${removePredicateLabel} ${ordinal + 1}`}
              disabled={removePredicateDisabled}
              onClick={() => onRemoveChild(childPath)}
              style={secondaryButton}
            >
              {removePredicateLabel}
            </button>
          </div>
        );
      })}
      <div style={{ marginBottom: "12px" }}>
        <button
          type="button"
          data-testid={addPredicateTestId}
          aria-label={addPredicateLabel}
          disabled={disabled}
          onClick={() => onAddPredicate(path)}
          style={secondaryButton}
        >
          {addPredicateLabel}
        </button>{" "}
        <button
          type="button"
          data-testid={addGroupTestId}
          aria-label={addGroupLabel}
          disabled={disabled}
          onClick={() => onAddGroup(path)}
          style={secondaryButton}
        >
          {addGroupLabel}
        </button>
        {removable ? (
          <>
            {" "}
            <button
              type="button"
              data-testid={`${base}-remove-group`}
              aria-label={`${DEV_MSG.PIPE_FILTER_REMOVE_GROUP} ${path.length + 1}`}
              disabled={disabled || !!removeDisabled}
              onClick={() => onRemoveChild(path)}
              style={secondaryButton}
            >
              {DEV_MSG.PIPE_FILTER_REMOVE_GROUP}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Value-system operand picker for mapper transform arguments (#8551, FN-03/VAL-07): appends
 * `field:`, `param:`, `user:`, `header:`, `cookie:`, `cms:`, or `literal:` tokens to the row's
 * transformArgs so multi-field computed expressions and request-context arguments are authored
 * without hand-typing prefixes.
 */
function MapperArgPicker(props: {
  index: number;
  disabled: boolean;
  onAdd: (token: string) => void;
}) {
  const { index, disabled, onAdd } = props;
  const [kind, setKind] = React.useState<string>(FILTER_FUNCTION_ARG_PREFIXES[0]);
  const [name, setName] = React.useState("");
  function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd(`${kind}${trimmed}`);
    setName("");
  }
  return (
    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
      <select
        data-testid={`developer-pipe-mapper-arg-kind-${index}`}
        aria-label={`${DEV_MSG.PIPE_MAPPER_ARG_KIND} ${index + 1}`}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
        disabled={disabled}
        style={{ ...textInput, maxWidth: "100px" }}
      >
        {FILTER_FUNCTION_ARG_PREFIXES.map((prefix) => (
          <option key={prefix} value={prefix}>
            {prefix}
          </option>
        ))}
      </select>
      <input
        data-testid={`developer-pipe-mapper-arg-name-${index}`}
        aria-label={`${DEV_MSG.PIPE_MAPPER_ARG_NAME} ${index + 1}`}
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={disabled}
        style={{ ...textInput, maxWidth: "140px" }}
        autoComplete="off"
      />
      <button
        type="button"
        data-testid={`developer-pipe-mapper-arg-add-${index}`}
        aria-label={`${DEV_MSG.PIPE_MAPPER_ARG_ADD} ${index + 1}`}
        disabled={disabled || !name.trim()}
        onClick={add}
        style={disabled || !name.trim() ? disabledSecondary : secondaryButton}
      >
        {DEV_MSG.PIPE_MAPPER_ARG_ADD}
      </button>
    </div>
  );
}

function decodeBinaryPreview(bytes: Uint8Array): string {
  const slice = bytes.length > 4096 ? bytes.subarray(0, 4096) : bytes;
  return new TextDecoder("utf-8", { fatal: false }).decode(slice);
}

const toolbarStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "8px",
  alignItems: "center",
  marginBottom: "12px",
};

const primaryButton: React.CSSProperties = {
  background: catalogColors.accent,
  color: "#fff",
  border: "none",
  borderRadius: "4px",
  padding: "8px 14px",
  cursor: "pointer",
  fontSize: "0.9rem",
};

const secondaryButton: React.CSSProperties = {
  background: "#fff",
  color: catalogColors.text,
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "8px 14px",
  cursor: "pointer",
  fontSize: "0.9rem",
};

const disabledPrimary: React.CSSProperties = {
  ...primaryButton,
  background: catalogColors.disabled,
  cursor: "not-allowed",
};

const disabledSecondary: React.CSSProperties = {
  ...secondaryButton,
  color: catalogColors.disabled,
  cursor: "not-allowed",
};

const successNotice: React.CSSProperties = {
  color: catalogColors.accent,
  marginBottom: "12px",
  fontSize: "0.9rem",
};

const fieldLabel: React.CSSProperties = {
  display: "block",
  fontSize: "0.85rem",
  marginBottom: "4px",
  color: catalogColors.muted,
};

const textInput: React.CSSProperties = {
  width: "100%",
  maxWidth: "480px",
  boxSizing: "border-box",
  fontFamily: "monospace",
  fontSize: "0.9rem",
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
};

const jsonTextarea: React.CSSProperties = {
  width: "100%",
  maxWidth: "720px",
  minHeight: "120px",
  boxSizing: "border-box",
  fontFamily: "monospace",
  fontSize: "0.85rem",
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  resize: "vertical",
};

const resultPre: React.CSSProperties = {
  margin: 0,
  padding: "12px",
  maxWidth: "720px",
  overflowX: "auto",
  background: "#f7fafc",
  border: `1px solid ${catalogColors.headerBorder}`,
  borderRadius: "4px",
  fontFamily: "monospace",
  fontSize: "0.8rem",
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
};

function canStart(detail: ApplicationDetail): boolean {
  return detail.hidden !== true && detail.enabled !== false && detail.active !== true;
}

function canStop(detail: ApplicationDetail): boolean {
  return detail.hidden !== true && detail.active === true;
}

function canEnable(detail: ApplicationDetail): boolean {
  return detail.hidden !== true && detail.enabled === false;
}

function canDisable(detail: ApplicationDetail): boolean {
  return detail.hidden !== true && detail.enabled === true;
}

function enabledErrMsg(err: unknown, enable: boolean): string {
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.PIPE_ENABLE_FORBIDDEN;
  }
  return panelErrMsg(err, enable ? DEV_MSG.PIPE_ENABLE_ERROR : DEV_MSG.PIPE_DISABLE_ERROR);
}

function lifecycleErrMsg(err: unknown, fallback: string): string {
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.PIPE_FORBIDDEN;
  }
  return panelErrMsg(err, fallback);
}

function deleteErrMsg(err: unknown): string {
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.PIPE_DELETE_FORBIDDEN;
  }
  if (isApiError(err) && err.status === 404) {
    return panelErrMsg(err, DEV_MSG.PIPE_DELETE_NOT_FOUND);
  }
  return panelErrMsg(err, DEV_MSG.PIPE_DELETE_ERROR);
}

function canDelete(detail: ApplicationDetail | null): boolean {
  return detail != null && detail.hidden !== true;
}

export type ResultPageSaveInputs =
  | { ok: true; resource: string; stylesheetUri: string }
  | { ok: false; error: string };

/**
 * Validate the result-page save form without touching component state.
 * Extracted from `onSaveResultPage` (see issue #6123): keeps the handler
 * under the complexity gate while `normalizeStylesheetUriInput` remains the
 * single normalization path shared with #6114.
 */
export function resolveResultPageSaveInputs(
  resourceName: string,
  resultPageUri: string,
): ResultPageSaveInputs {
  const resource = resourceName.trim();
  if (!resource) {
    return { ok: false, error: DEV_MSG.PIPE_RESULT_PAGE_RESOURCE_REQUIRED };
  }
  const stylesheetUri = normalizeStylesheetUriInput(resultPageUri);
  if (!stylesheetUri) {
    return { ok: false, error: DEV_MSG.PIPE_RESULT_PAGE_STYLESHEET_REQUIRED };
  }
  return { ok: true, resource, stylesheetUri };
}

function invokeErrMsg(err: unknown): string {
  if (isApiError(err) && err.status === 403) {
    const bodyMsg = extractRestErrorMessage(err.body);
    if (bodyMsg && /permission denied|secure transport|key strength/i.test(bodyMsg)) {
      return bodyMsg;
    }
    return DEV_MSG.PIPE_FORBIDDEN;
  }
  if (isApiError(err) && err.status === 503) {
    const bodyMsg = extractRestErrorMessage(err.body);
    return bodyMsg && /disabled|not active/i.test(bodyMsg)
      ? bodyMsg
      : DEV_MSG.PIPE_INVOKE_DISABLED;
  }
  return panelErrMsg(err, DEV_MSG.PIPE_INVOKE_ERROR);
}

function testInvokeErrMsg(err: unknown): string {
  if (isApiError(err) && err.status === 403) {
    const bodyMsg = extractRestErrorMessage(err.body);
    if (bodyMsg && /permission denied|secure transport|key strength/i.test(bodyMsg)) {
      return bodyMsg;
    }
    return DEV_MSG.PIPE_FORBIDDEN;
  }
  if (isApiError(err) && err.status === 503) {
    const bodyMsg = extractRestErrorMessage(err.body);
    return bodyMsg && /disabled|not active/i.test(bodyMsg)
      ? bodyMsg
      : DEV_MSG.PIPE_INVOKE_DISABLED;
  }
  return panelErrMsg(err, DEV_MSG.PIPE_INVOKE_TEST_ERROR);
}

/** Blank editable mapper row (kind defaults to OTHER server-side). */
export function emptyMapperRow(): PipelineMapperEntry {
  return { documentField: "", backend: "", backendKind: "OTHER" };
}

/**
 * Client-side mapper row check: every row needs a document field and a backend
 * field. An empty row list is an explicit stage clear, not an error.
 */
export function clientMapperRowError(rows: PipelineMapperEntry[]): string | null {
  for (const row of rows || []) {
    const field = (row?.documentField || "").trim();
    const backend = (row?.backend || "").trim();
    if (!field || !backend) {
      return DEV_MSG.PIPE_MAPPER_ROW_REQUIRED;
    }
    // MAP-04 argument shapes mirror the server fail-closed checks so the editor
    // surfaces the same 400 client-side instead of a round-trip error.
    const transform = (row?.transform || "").trim().toLowerCase();
    const args = Array.isArray(row?.transformArgs) ? row.transformArgs : [];
    if (
      transform === "" ||
      transform === "identity" ||
      ["upper", "lower", "trim", "title", "slug", "length"].includes(transform)
    ) {
      if (args.length > 0) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    } else if (transform === "default" || transform === "prefix" || transform === "suffix") {
      if (args.length !== 1) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    } else if (transform === "replace") {
      if (args.length !== 2 || !(args[0] || "").trim()) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    } else if (transform === "coalesce" || transform === "concat") {
      if (args.length < 1 || args.length > 8) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    } else if (transform === "multiply" || transform === "add") {
      if (args.length < 2 || args.length > 8) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    } else if (transform === "subtract" || transform === "divide") {
      if (args.length !== 2) {
        return DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
      }
    }
    // Registered custom UDF names are validated against the server registry at save time.
  }
  return null;
}

/**
 * Normalize one wire mapper row (REST echo or IR summary) into an editor row, preserving the
 * optional condition/transform/args only when present so rows without them keep their lean
 * shape. {@code transformArgs} may collapse to a bare string on the wire (Jackson singular).
 */
export function mapperEntryFromWire(
  m: PipelineMapperEntry | undefined | null,
): PipelineMapperEntry {
  const row: PipelineMapperEntry = {
    documentField: m?.documentField || "",
    backend: m?.backend || "",
    backendKind: m?.backendKind || "OTHER",
  };
  if (m?.condition) {
    row.condition = m.condition;
  }
  if (m?.transform) {
    row.transform = m.transform;
  }
  const args = jacksonSingularAsStringList(m?.transformArgs);
  if (args.length > 0) {
    row.transformArgs = args;
  }
  return row;
}

/**
 * Client-side key-column shaping for `onSaveUpdater` (issue #7481): an
 * entirely empty field is an explicit clear (empty list, always allowed),
 * but a blank entry inside nonempty comma-separated input is rejected here
 * so the client surfaces the same UPD-03 400 the server already returns
 * instead of silently stripping the blank token before the PUT.
 */
export type UpdaterKeyColumnsInputs =
  | { ok: true; keyColumns: string[] }
  | { ok: false; error: string };

export function resolveUpdaterKeyColumns(raw: string): UpdaterKeyColumnsInputs {
  if (!raw.trim()) {
    return { ok: true, keyColumns: [] };
  }
  const parts = raw.split(",");
  for (const part of parts) {
    if (!part.trim()) {
      return { ok: false, error: DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_BLANK };
    }
  }
  return { ok: true, keyColumns: parts.map((part) => part.trim()) };
}

/**
 * Format a stored name/value map as editor lines (`Name: value` for headers,
 * `Name=value` for params). Slice C part 2 (parent #1690).
 */
export function formatNameValueLines(
  entries: Record<string, string> | null | undefined,
  separator: ":" | "=",
): string {
  if (!entries) return "";
  return Object.entries(entries)
    .map(([name, value]) => `${name}${separator} ${value ?? ""}`.trimEnd())
    .join("\n");
}

/**
 * Parse editor lines into a name/value map (first separator wins; surrounding
 * whitespace trimmed). Blank lines are skipped; a line without the separator
 * is a client error naming the line number.
 */
export type NameValueLinesInputs =
  | { ok: true; entries: Record<string, string> }
  | { ok: false; error: string };

export function parseNameValueLines(raw: string, separator: ":" | "="): NameValueLinesInputs {
  const entries: Record<string, string> = {};
  const lines = raw.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? "").trim();
    if (!line) continue;
    const at = line.indexOf(separator);
    if (at < 0) {
      return { ok: false, error: DEV_MSG.PIPE_HTTP_SAVE_ERROR };
    }
    const name = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (!name) {
      return { ok: false, error: DEV_MSG.PIPE_HTTP_SAVE_ERROR };
    }
    entries[name] = value;
  }
  return { ok: true, entries };
}

/**
 * Normalize a saved mapper echo into editor rows (single empty row when the
 * stage has no mappings so the form never renders row-less after a clear).
 */
export function savedMapperRows(saved: PipelineMapper | null | undefined): PipelineMapperEntry[] {
  const rows = (saved?.mappings || []).map((m) => mapperEntryFromWire(m));
  return rows.length > 0 ? rows : [emptyMapperRow()];
}

/**
 * Shape one editor mapper row for the PUT body (#8459 extraction from
 * `onSaveMapper`): fields trimmed, blank kind defaults to OTHER, and the
 * optional condition/transform/args are carried only when non-blank so
 * lean rows keep their lean wire shape.
 */
export function mapperRowToWire(r: PipelineMapperEntry): PipelineMapperEntry {
  const condition = (r.condition || "").trim();
  const transform = (r.transform || "").trim();
  const args = (r.transformArgs || []).map((a) => String(a).trim());
  return {
    documentField: (r.documentField || "").trim(),
    backend: (r.backend || "").trim(),
    backendKind: (r.backendKind || "OTHER").trim() || "OTHER",
    ...(condition ? { condition } : {}),
    ...(transform ? { transform } : {}),
    ...(args.length > 0 ? { transformArgs: args } : {}),
  };
}

/** PUT mapper body from editor rows (empty rows = explicit stage clear). */
export function buildMapperSaveBody(
  rows: PipelineMapperEntry[],
  allowEmptyDocReturn: boolean,
): PipelineMapper {
  return {
    mappings: rows.map((r) => mapperRowToWire(r)),
    allowEmptyDocReturn,
  };
}

/** Blank SQL backend table editor row. */
export function emptySqlTableRow(): PipelineSqlBackendTable {
  return { alias: "", table: "", datasource: "" };
}

/** Blank SQL backend join editor row (INNER between two qualified columns). */
export function emptySqlJoinRow(): PipelineSqlBackendJoin {
  return { joinType: "INNER", left: "", right: "" };
}

/**
 * Normalize a saved SQL backend tank echo into table editor rows (single
 * empty row when the tank has no tables so the form never renders row-less).
 */
export function savedSqlTableRows(
  saved: PipelineSqlBackendTank | null | undefined,
): PipelineSqlBackendTable[] {
  // jacksonSingularAsList: the CXF JSON provider collapses single-element
  // lists to bare objects on the wire.
  const rows = jacksonSingularAsList<PipelineSqlBackendTable>(saved?.tables).map((t) => ({
    alias: t?.alias || "",
    table: t?.table || "",
    datasource: t?.datasource || "",
  }));
  return rows.length > 0 ? rows : [emptySqlTableRow()];
}

/**
 * Normalize a saved SQL backend tank echo into join editor rows (empty when
 * the tank has no joins — single-table tanks carry none).
 */
export function savedSqlJoinRows(
  saved: PipelineSqlBackendTank | null | undefined,
): PipelineSqlBackendJoin[] {
  return jacksonSingularAsList<PipelineSqlBackendJoin>(saved?.joins).map((j) => ({
    joinType: (j?.joinType || "INNER").toUpperCase(),
    left: j?.left || "",
    right: j?.right || "",
  }));
}

/**
 * True when the save error is the HTTP-backend-tank 409: save validation, not
 * a lost edit lock, so the handler must not release the user's lock.
 */
export function isSqlHttpTankConflict(err: unknown): boolean {
  if (!isApiError(err) || err.status !== 409) return false;
  return lifecycleErrMsg(err, "").includes("HTTP backend tank");
}

/**
 * Client-side SQL backend tank check: at least one table with a table name.
 * Join edges are validated server-side (fail-closed 400).
 */
export function clientSqlTankError(tables: PipelineSqlBackendTable[]): string | null {
  const named = (tables || []).filter((t) => (t?.table || "").trim() !== "");
  if (named.length === 0) return DEV_MSG.PIPE_SQL_TANK_TABLE_REQUIRED;
  return null;
}

type SqlTankSavePayload =
  | { ok: true; tables: PipelineSqlBackendTable[]; joins: PipelineSqlBackendJoin[] }
  | { ok: false; error: string };

/**
 * Build the PUT sqlBackendTank payload from editor rows: trim, drop fully
 * blank rows, and fail closed when no table carries a table name.
 */
export function buildSqlBackendTankSavePayload(
  rows: PipelineSqlBackendTable[],
  edgeRows: PipelineSqlBackendJoin[],
): SqlTankSavePayload {
  const tables = (rows || [])
    .map((t) => ({
      alias: (t?.alias || "").trim(),
      table: (t?.table || "").trim(),
      // Round-tripped, never edited here: per-table datasource is an opaque
      // classic-import label (often JNDI). Blank-ness ignores it so clearing
      // the visible inputs drops the row instead of failing on a hidden value.
      datasource: (t?.datasource || "").trim(),
    }))
    .filter((t) => t.alias !== "" || t.table !== "");
  const joins = (edgeRows || [])
    .map((j) => ({
      joinType: ((j?.joinType || "INNER").trim() || "INNER").toUpperCase(),
      left: (j?.left || "").trim(),
      right: (j?.right || "").trim(),
    }))
    .filter((j) => j.left !== "" || j.right !== "");
  const error = clientSqlTankError(tables);
  if (error) return { ok: false, error };
  return { ok: true, tables, joins };
}

function parseExecuteBody(raw: string):
  | { ok: true; body: PipelineExecuteRequest }
  | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, body: {} };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, message: DEV_MSG.PIPE_INVOKE_BODY_INVALID };
    }
    return { ok: true, body: parsed as PipelineExecuteRequest };
  } catch {
    return { ok: false, message: DEV_MSG.PIPE_INVOKE_BODY_INVALID };
  }
}

/**
 * Normalize an HTTP tank method for the method selector (parent #1690): GET defaults for a
 * missing/blank value (legacy tanks), anything case-varied maps to its upper-case form so the
 * select shows the stored method instead of silently reading GET.
 */
export const PIPELINE_HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export function normalizePipelineHttpMethod(method: string | null | undefined): string {
  const raw = method == null ? "" : String(method).trim().toUpperCase();
  if (!raw) {
    return "GET";
  }
  return (PIPELINE_HTTP_METHODS as readonly string[]).includes(raw) ? raw : "GET";
}

/**
 * Validated HTTP tank save inputs for `onSaveHttpTank` (issue #8215): trims
 * the resource/URL/adapter editor values and maps blanks to the same
 * client errors the save path surfaced inline. `adapterType` keeps the raw
 * trimmed editor value (upper-cased only for the allow-list check), matching
 * the pre-refactor PUT payload shape exactly.
 */
export type HttpTankSaveInputs =
  | {
      ok: true;
      resource: string;
      url: string;
      adapterType: string;
    }
  | { ok: false; error: string };

export function resolveHttpTankSaveInputs(
  resourceName: string,
  httpUrl: string,
  httpAdapter: string,
): HttpTankSaveInputs {
  const resource = resourceName.trim();
  if (!resource) {
    return { ok: false, error: DEV_MSG.PIPE_HTTP_RESOURCE_REQUIRED };
  }
  const url = httpUrl.trim();
  if (!url) {
    return { ok: false, error: DEV_MSG.PIPE_HTTP_URL_REQUIRED };
  }
  const adapter = httpAdapter.trim().toUpperCase();
  if (adapter !== "HTTP" && adapter !== "REST") {
    return { ok: false, error: DEV_MSG.PIPE_HTTP_SAVE_ERROR };
  }
  return { ok: true, resource, url, adapterType: httpAdapter.trim() || "HTTP" };
}

/**
 * Parse the HTTP tank headers/params editor text for `onSaveHttpTank`
 * (issue #8215): first separator wins per `parseNameValueLines`; the first
 * failing side's error is surfaced, headers before params, matching the
 * pre-refactor save order.
 */
export type HttpTankEditorLines =
  | {
      ok: true;
      httpHeaders: Record<string, string>;
      httpParams: Record<string, string>;
    }
  | { ok: false; error: string };

export function parseHttpTankEditorLines(
  httpHeadersText: string,
  httpParamsText: string,
): HttpTankEditorLines {
  const parsedHeaders = parseNameValueLines(httpHeadersText, ":");
  if (!parsedHeaders.ok) {
    return { ok: false, error: parsedHeaders.error };
  }
  const parsedParams = parseNameValueLines(httpParamsText, "=");
  if (!parsedParams.ok) {
    return { ok: false, error: parsedParams.error };
  }
  return { ok: true, httpHeaders: parsedHeaders.entries, httpParams: parsedParams.entries };
}

/**
 * Next HTTP tank editor state after a successful PUT (issue #8215): saved
 * echo wins when present, otherwise the pre-save editor value is kept
 * (the pre-refactor path only called the setters on a truthy echo). The
 * method is normalized for the selector; headers/params/response path are
 * reformatted from the saved echo.
 */
export interface SavedHttpTankEditorState {
  httpUrl: string;
  httpAdapter: string;
  httpMethod: string;
  httpHeadersText: string;
  httpParamsText: string;
  responsePath: string;
}

export function resolveSavedHttpTankState(
  saved: PipelineHttpBackendTank,
  current: { httpUrl: string; httpAdapter: string; httpMethod: string },
): SavedHttpTankEditorState {
  return {
    httpUrl: saved.url || current.httpUrl,
    httpAdapter: saved.adapterType || current.httpAdapter,
    httpMethod: normalizePipelineHttpMethod(saved.httpMethod),
    httpHeadersText: formatNameValueLines(saved.httpHeaders ?? null, ":"),
    httpParamsText: formatNameValueLines(saved.httpParams ?? null, "="),
    responsePath: saved.responsePath?.trim() || "",
  };
}

/**
 * Per-stage save callback used by the toolbar Save fan-out in
 * `handleToolbarSave` (issue #8321): returns true when the stage persisted (or
 * needed no request) and false when the user must fix validation/conflict
 * errors before the remaining stages run.
 */
export type PipelineStageSaveCallback = (options?: {
  skipIrRefresh?: boolean;
}) => Promise<boolean>;

/**
 * Run the dirty per-stage save callbacks in toolbar order (issue #8321):
 * awaits each callback sequentially, skips clean stages, and stops at the
 * first dirty stage that returns false. Preserves the pre-refactor
 * short-circuit behavior of `handleToolbarSave` so later stages are not
 * saved after an earlier stage fails.
 */
export async function runDirtyPipelineStageSaves(
  stages: ReadonlyArray<readonly [boolean, PipelineStageSaveCallback]>,
  options: { skipIrRefresh?: boolean },
): Promise<boolean> {
  for (const [dirty, save] of stages) {
    if (!dirty) continue;
    if (!(await save(options))) return false;
  }
  return true;
}

function formatExecuteResult(result: PipelineExecuteResult): string {
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

/**
 * Paging summary line for a paged invoke result (PAG-03, parent #1690): "Page 2 of
 * 5 · 47 total rows". Returns null when the result carries no paging metadata
 * (unpaged reads render just the JSON body).
 */
export function formatPagingSummary(paging: PipelinePagingMeta | null | undefined): string | null {
  if (!paging || paging.page == null || paging.totalPages == null || paging.totalCount == null) {
    return null;
  }
  return (
    `${DEV_MSG.PIPE_INVOKE_PAGING_PAGE} ${paging.page} ${DEV_MSG.PIPE_INVOKE_PAGING_OF} ` +
    `${paging.totalPages} · ${paging.totalCount} ${DEV_MSG.PIPE_INVOKE_PAGING_ROWS}`
  );
}

function defaultResourceName(detail: ApplicationDetail | null): string {
  const first = detail?.dataSets?.find((ds) => typeof ds.name === "string" && ds.name.trim());
  return first?.name?.trim() ?? "";
}

const STAGE_KEYS: Array<keyof PipelineIrStages> = [
  "pageTank",
  "backendTank",
  "mapper",
  "selector",
  "pager",
  "updater",
];

/** Ordered inventory of present stage keys for catalog chrome. */
export function presentStageLabels(stages: PipelineIrStages | undefined): string[] {
  if (!stages) return [];
  const out: string[] = [];
  for (const key of STAGE_KEYS) {
    const stage = stages[key];
    if (stage && stage.present) out.push(key);
  }
  return out;
}

function yesNo(value: boolean | null | undefined): string {
  if (value == null) return "—";
  return value ? DEV_MSG.YES : DEV_MSG.NO;
}

/** One node of the structured document field tree viewer (#8405). */
export interface PipelineDocumentFieldNode {
  name: string;
  /** Dot-joined path from the document root (e.g. {@code address.city}). */
  path: string;
  children: PipelineDocumentFieldNode[];
}

const DOCUMENT_FIELD_SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DOCUMENT_FIELD_INDEX = /^[0-9]+$/;

/**
 * Parse a mapper document field into nested path segments (#8405, mirroring the server-side
 * {@code PSPipelineNestedJson} rules): {@code a/b/c}, {@code $.a.b.c}, and {@code a.b.c} are
 * equivalent; {@code @} attribute markers are stripped per segment. Returns an empty list when
 * any segment is not a safe identifier / array index (the field then stays a flat label).
 */
export function parseDocumentFieldPath(field: string): string[] {
  const trimmed = field.trim();
  if (!trimmed) return [];
  const body = trimmed.startsWith("$.") ? trimmed.slice(2) : trimmed;
  if (body === "$") return [];
  const out: string[] = [];
  for (const raw of body.split(/[/.]/)) {
    let segment = raw.trim();
    if (segment.startsWith("@")) segment = segment.slice(1).trim();
    if (!segment) continue;
    if (!DOCUMENT_FIELD_SEGMENT.test(segment) && !DOCUMENT_FIELD_INDEX.test(segment)) {
      return [];
    }
    out.push(segment);
  }
  return out;
}

/** True when a document field carries an {@code @} segment (classic XML spelling). */
function documentFieldHasAttributeSegment(field: string): boolean {
  return field.split(/[/.]/).some((part) => part.trim().startsWith("@"));
}

/**
 * Build the document field tree for the IR inspect viewer (#8405): nested-JSON paths ({@code
 * a/b/c}, {@code $.a.b.c}) nest under their parents, while flat fields and classic {@code @}
 * paths stay top-level leaf nodes labeled by their final segment.
 */
export function buildDocumentFieldTree(fields: string[]): PipelineDocumentFieldNode[] {
  const roots: PipelineDocumentFieldNode[] = [];
  const byPath = new Map<string, PipelineDocumentFieldNode>();
  const ensureNode = (
    siblings: PipelineDocumentFieldNode[],
    name: string,
    path: string,
  ): PipelineDocumentFieldNode => {
    const existing = byPath.get(path);
    if (existing) return existing;
    const node: PipelineDocumentFieldNode = { name, path, children: [] };
    byPath.set(path, node);
    siblings.push(node);
    return node;
  };
  for (const rawField of fields) {
    const field = (rawField || "").trim();
    if (!field) continue;
    const parsed = parseDocumentFieldPath(field);
    const nested = parsed.length >= 2 && !documentFieldHasAttributeSegment(field);
    if (!nested) {
      const leaf = parsed.length > 0 ? parsed[parsed.length - 1] : field;
      ensureNode(roots, leaf, leaf);
      continue;
    }
    let siblings = roots;
    let prefix = "";
    for (const segment of parsed) {
      prefix = prefix ? `${prefix}.${segment}` : segment;
      siblings = ensureNode(siblings, segment, prefix).children;
    }
  }
  return roots;
}

/** Render the document field tree as nested lists (inspect viewer, #8405). */
function DocumentFieldTreeList({
  nodes,
  testIdPrefix,
}: {
  nodes: PipelineDocumentFieldNode[];
  testIdPrefix: string;
}): React.ReactElement {
  return (
    <ul style={{ margin: "4px 0 4px 18px", padding: 0 }}>
      {nodes.map((node) => (
        <li key={node.path} data-testid={`${testIdPrefix}-${node.path}`}>
          <span style={{ fontFamily: "monospace" }}>{node.name}</span>
          {node.children.length > 0 ? (
            <DocumentFieldTreeList nodes={node.children} testIdPrefix={testIdPrefix} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Classic import + native inspect pages (stylesheet URI required). */
export function inspectResultPages(resource: PipelineIrResource | undefined): PipelineResultPage[] {
  if (!resource) return [];
  const listed = (resource.resultPages || []).filter((p) => !!p?.stylesheetUri?.trim());
  if (listed.length > 0) return listed;
  if (resource.resultPage?.stylesheetUri?.trim()) return [resource.resultPage];
  return [];
}

function IrResourceCard({
  resource,
  index,
}: {
  resource: PipelineIrResource;
  index: number;
}): React.ReactElement {
  const stages = resource.stages;
  const present = presentStageLabels(stages);
  const tables = stages?.backendTank?.present
    ? jacksonSingularAsList<PipelineIrBackendTable>(stages.backendTank.tables)
    : [];
  const mappings = stages?.mapper?.present ? stages.mapper.mappings || [] : [];
  const pageTank = stages?.pageTank?.present ? stages.pageTank : null;
  const selector = stages?.selector?.present ? stages.selector : null;
  const updater = stages?.updater?.present ? stages.updater : null;
  const joinCount = stages?.backendTank?.joinCount;
  const adapterType = stages?.backendTank?.adapterType;
  const httpUrl = stages?.backendTank?.url;
  const httpMethod = normalizePipelineHttpMethod(stages?.backendTank?.httpMethod);
  const datasourceId = stages?.backendTank?.datasourceId;
  const resultPages = inspectResultPages(resource);
  const stageLabels = resultPages.length > 0 ? [...present, "resultPages"] : present;

  return (
    <article
      data-testid={`developer-pipe-ir-resource-${index}`}
      style={{
        marginBottom: "16px",
        padding: "12px",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        background: catalogColors.surface,
      }}
    >
      <header style={{ marginBottom: "8px" }}>
        <h4 style={{ margin: "0 0 4px", fontFamily: "monospace" }}>
          {resource.name || `resource-${index}`}
        </h4>
        <div style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
          {[resource.kind, resource.requestPage, resource.pipeName]
            .filter(Boolean)
            .join(" · ") || "—"}
        </div>
        {resource.description ? (
          <p style={{ margin: "6px 0 0", color: catalogColors.muted, fontSize: "0.9rem" }}>
            {resource.description}
          </p>
        ) : null}
      </header>

      <dl style={{ ...metaGrid, marginBottom: "8px" }}>
        <dt>{DEV_MSG.PIPE_IR_COL_STAGES}</dt>
        <dd style={{ margin: 0, ...monoCell }}>
          {stageLabels.length > 0 ? stageLabels.join(", ") : DEV_MSG.PIPE_NONE}
        </dd>
        <dt>{DEV_MSG.PIPE_IR_COL_TX}</dt>
        <dd style={{ margin: 0, ...monoCell }}>{resource.transactionMode || "—"}</dd>
        {pageTank ? (
          <>
            <dt>{DEV_MSG.PIPE_IR_PAGE_TANK}</dt>
            <dd style={{ margin: 0, ...monoCell }}>
              {DEV_MSG.PIPE_IR_SCHEMA}: {pageTank.schemaSource || "—"}
              {pageTank.jsonSchemaEnabled
                ? ` · ${DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_ENABLED}`
                : ""}
              {pageTank.jsonSchemaRef ? ` · ${pageTank.jsonSchemaRef}` : ""}
            </dd>
          </>
        ) : null}
        {selector ? (
          <>
            <dt>{DEV_MSG.PIPE_IR_SELECTOR}</dt>
            <dd style={{ margin: 0 }}>
              {selector.method || "—"}
              {selector.whereClauseCount != null
                ? ` · where ${selector.whereClauseCount}`
                : ""}
              {selector.unique ? " · unique" : ""}
            </dd>
          </>
        ) : null}
        {updater ? (
          <>
            <dt>{DEV_MSG.PIPE_IR_UPDATER}</dt>
            <dd style={{ margin: 0 }}>
              insert {yesNo(updater.allowInsert)} · update {yesNo(updater.allowUpdate)} ·
              delete {yesNo(updater.allowDelete)}
              {updater.updateColumnCount != null
                ? ` · cols ${updater.updateColumnCount}`
                : ""}
              {Array.isArray(updater.keyColumns) && updater.keyColumns.length > 0
                ? ` · keys ${updater.keyColumns.join(", ")}`
                : ""}
            </dd>
          </>
        ) : null}
        {joinCount != null && joinCount > 0 ? (
          <>
            <dt>{DEV_MSG.PIPE_IR_JOINS}</dt>
            <dd style={{ margin: 0 }}>{joinCount}</dd>
          </>
        ) : null}
        {adapterType ? (
          <>
            <dt>{DEV_MSG.PIPE_HTTP_ADAPTER}</dt>
            <dd style={{ margin: 0, ...monoCell }} data-testid={`developer-pipe-ir-adapter-${index}`}>
              {adapterType}
              {httpUrl ? ` · ${httpMethod} ${httpUrl}` : ""}
              {datasourceId ? ` · ds:${datasourceId}` : ""}
            </dd>
          </>
        ) : null}
      </dl>

      {tables.length > 0 ? (
        <section
          style={{ marginBottom: "12px" }}
          data-testid={`developer-pipe-ir-tanks-${index}`}
        >
          <h5 style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>{DEV_MSG.PIPE_IR_TANKS}</h5>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.85rem",
              }}
            >
              <thead>
                <tr style={tableHeaderRow}>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_ALIAS}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_TABLE}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_DS}</th>
                </tr>
              </thead>
              <tbody>
                {tables.map((t, ti) => (
                  <tr key={`${t.alias || t.table || "t"}-${ti}`} style={tableRow}>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {t.alias || "—"}
                    </td>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {t.table || "—"}
                    </td>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {t.datasource || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {resultPages.length > 0 ? (
        <section
          style={{ marginBottom: "12px" }}
          data-testid={`developer-pipe-ir-result-pages-${index}`}
        >
          <h5 style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
            {DEV_MSG.PIPE_IR_RESULT_PAGES} ({resultPages.length})
          </h5>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.85rem",
              }}
            >
              <thead>
                <tr style={tableHeaderRow}>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_RESULT_PAGE_EXT}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_RESULT_PAGE_MIME}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_RESULT_PAGE_XSL}</th>
                </tr>
              </thead>
              <tbody>
                {resultPages.map((p, pi) => (
                  <tr
                    key={`${p.stylesheetUri || "rp"}-${pi}`}
                    style={tableRow}
                    data-testid={`developer-pipe-ir-result-page-${index}-${pi}`}
                  >
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {p.requestExtension?.trim() || DEV_MSG.PIPE_IR_RESULT_PAGE_ANY}
                    </td>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {p.mimeType?.trim() || "—"}
                    </td>
                    <td
                      style={{ padding: "6px 8px", fontFamily: "monospace" }}
                      data-testid={`developer-pipe-ir-result-page-xsl-${index}-${pi}`}
                    >
                      {p.stylesheetUri || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {mappings.length > 0 ? (
        <section data-testid={`developer-pipe-ir-mapper-${index}`}>
          <h5 style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
            {DEV_MSG.PIPE_IR_MAPPER} ({mappings.length})
          </h5>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.85rem",
              }}
            >
              <thead>
                <tr style={tableHeaderRow}>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_DOC}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_BACKEND}</th>
                  <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_IR_COL_BACKEND_KIND}</th>
                </tr>
              </thead>
              <tbody>
                {mappings.map((m, mi) => (
                  <tr key={`${m.documentField || "m"}-${mi}`} style={tableRow}>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {m.documentField || "—"}
                    </td>
                    <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                      {m.backend || "—"}
                    </td>
                    <td style={{ padding: "6px 8px" }}>{m.backendKind || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h6
            style={{ margin: "10px 0 4px", fontSize: "0.9rem" }}
            data-testid={`developer-pipe-doc-tree-title-${index}`}
          >
            {DEV_MSG.PIPE_DOC_TREE_TITLE}
          </h6>
          <div data-testid={`developer-pipe-doc-tree-${index}`}>
            <DocumentFieldTreeList
              nodes={buildDocumentFieldTree(mappings.map((m) => m.documentField || ""))}
              testIdPrefix={`developer-pipe-doc-field-${index}`}
            />
          </div>
        </section>
      ) : null}
    </article>
  );
}


type ProblemsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "forbidden" }
  | { status: "error"; message: string }
  | { status: "ready"; result: ApplicationValidationResult };

interface PipelineDraftSnapshot {
  httpAdapter: string;
  httpMethod: string;
  httpUrl: string;
  httpHeadersText: string;
  httpParamsText: string;
  responsePath: string;
  dsId: string;
  sqlTables: PipelineSqlBackendTable[];
  sqlJoins: PipelineSqlBackendJoin[];
  selectorNative: string;
  selectorUnique: boolean;
  pageTankSchema: string;
  pageTankActionField: string;
  pageTankJsonSchema: string;
  pageTankJsonSchemaRef: string;
  pageTankJsonSchemaEnabled: boolean;
  webhookPreUrl: string;
  webhookPostUrl: string;
  hooksPre: PipelineHookDraft[];
  hooksPost: PipelineHookDraft[];
  filterGroup: PipelineFilterGroup;
  mapperRows: PipelineMapperEntry[];
  mapperAllowEmpty: boolean;
  updaterInsert: boolean;
  updaterUpdate: boolean;
  updaterDelete: boolean;
  updaterKeyColumns: string;
  txMode: string;
  binaryPath: string;
  binaryContentType: string;
  binarySqlTable: string;
  binarySqlBlobColumn: string;
  binarySqlKeyColumn: string;
  binarySqlKeyParam: string;
  binaryDisposition: string;
  binaryFilename: string;
  resultPageUri: string;
  resultPageExtension: string;
  resultPageMime: string;
  tracingEnabled: boolean;
  pagerRowsInput: string;
  pagerPagesInput: string;
  pagerLinksInput: string;
  pagerSortInput: string;
  cacheEnabled: boolean;
  cacheKeysInput: string;
  cacheDepsInput: string;
}

/** Parsed pager numeric inputs; `null` when any field is not a number (#8696). */
export interface PagerSaveInputs {
  maxRowsPerPage: number;
  maxPages: number;
  maxPageLinks: number;
}

export function parsePagerSaveInputs(
  rowsInput: string,
  pagesInput: string,
  linksInput: string,
): PagerSaveInputs | null {
  const maxRowsPerPage = Number.parseInt(rowsInput.trim() || "-1", 10);
  const maxPages = Number.parseInt(pagesInput.trim() || "-1", 10);
  const maxPageLinks = Number.parseInt(linksInput.trim() || "10", 10);
  if (Number.isNaN(maxRowsPerPage) || Number.isNaN(maxPages) || Number.isNaN(maxPageLinks)) {
    return null;
  }
  return { maxRowsPerPage, maxPages, maxPageLinks };
}

export function parsePagerSortInput(raw: string): PipelinePagerSort[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const idx = line.lastIndexOf(":");
      if (idx > 0) {
        const col = line.slice(0, idx).trim();
        const dir = line.slice(idx + 1).trim().toLowerCase();
        return { column: col, ascending: dir !== "desc" };
      }
      return { column: line, ascending: true };
    });
}

export function formatPagerSortLines(sort: PipelinePagerSort[]): string {
  return sort
    .map((s) => `${s.column || ""}:${s.ascending === false ? "desc" : "asc"}`)
    .filter((line) => !line.startsWith(":"))
    .join("\n");
}

/** PageTank editor values that differ from the draft snapshot are sent (#8696). */
export interface PageTankSaveInputs {
  schema: string;
  actionField: string;
  jsonSchema: string;
  jsonSchemaRef: string;
  jsonSchemaEnabled: boolean;
}

export interface PageTankSnapshotValues {
  pageTankSchema: string;
  pageTankActionField: string;
  pageTankJsonSchema: string;
  pageTankJsonSchemaRef: string;
  pageTankJsonSchemaEnabled: boolean;
}

export function buildPageTankSaveBody(
  snap: PageTankSnapshotValues | null,
  inputs: PageTankSaveInputs,
): PipelinePageDataTank {
  const body: PipelinePageDataTank = {};
  if (snap == null || inputs.schema !== snap.pageTankSchema) {
    body.schemaSource = inputs.schema;
  }
  if (snap == null || inputs.actionField !== snap.pageTankActionField) {
    body.actionTypeXmlField = inputs.actionField;
  }
  if (snap == null || inputs.jsonSchema !== snap.pageTankJsonSchema) {
    body.jsonSchema = inputs.jsonSchema;
  }
  if (snap == null || inputs.jsonSchemaRef !== snap.pageTankJsonSchemaRef) {
    body.jsonSchemaRef = inputs.jsonSchemaRef;
  }
  if (snap == null || inputs.jsonSchemaEnabled !== snap.pageTankJsonSchemaEnabled) {
    body.jsonSchemaEnabled = inputs.jsonSchemaEnabled;
  }
  return body;
}

export interface SavedPageTankState {
  schema: string;
  actionField: string;
  jsonSchema: string;
  jsonSchemaRef: string;
  jsonSchemaEnabled: boolean;
}

export function resolveSavedPageTankState(saved: PipelinePageDataTank): SavedPageTankState {
  return {
    schema: saved.schemaSource?.trim() || "",
    actionField: saved.actionTypeXmlField?.trim() || "",
    jsonSchema: saved.jsonSchema?.trim() || "",
    jsonSchemaRef: saved.jsonSchemaRef?.trim() || "",
    jsonSchemaEnabled: saved.jsonSchemaEnabled === true,
  };
}

export type BinarySaveValidationError = "sql-required" | "path-required";

export function binarySaveValidationError(
  path: string,
  sqlValues: string[],
): BinarySaveValidationError | null {
  const hasSqlBinding = sqlValues.every((v) => v.length > 0);
  const hasAnySql = sqlValues.some((v) => v.length > 0);
  if (hasAnySql && !hasSqlBinding) {
    return "sql-required";
  }
  if (!path && !hasSqlBinding) {
    return "path-required";
  }
  return null;
}

export interface BinarySaveBodyInputs {
  path: string;
  contentType: string;
  sqlTable: string;
  sqlBlobColumn: string;
  sqlKeyColumn: string;
  sqlKeyParam: string;
  hasSqlBinding: boolean;
  contentDisposition: string;
  filename: string;
}

export function buildBinarySaveBody(input: BinarySaveBodyInputs): PipelineBinaryResource {
  return {
    path: input.path || undefined,
    contentType: input.contentType.trim() || "application/octet-stream",
    ...(input.hasSqlBinding
      ? {
          sqlTable: input.sqlTable,
          sqlBlobColumn: input.sqlBlobColumn,
          sqlKeyColumn: input.sqlKeyColumn,
          sqlKeyParam: input.sqlKeyParam,
        }
      : {}),
    ...(input.contentDisposition ? { contentDisposition: input.contentDisposition } : {}),
    ...(input.filename.trim() ? { filename: input.filename.trim() } : {}),
  };
}

export interface BinarySaveCurrentValues {
  path: string;
  contentType: string;
  sqlTable: string;
  sqlBlobColumn: string;
  sqlKeyColumn: string;
  sqlKeyParam: string;
  contentDisposition: string;
  filename: string;
}

export interface SavedBinaryState {
  /** Fields the save response carried (truthy), to apply to editor state. */
  applied: Partial<BinarySaveCurrentValues>;
  /** Snapshot values: response field when present, else the current editor value. */
  snapshot: BinarySaveCurrentValues;
}

export function resolveSavedBinaryState(
  saved: PipelineBinaryResource,
  current: BinarySaveCurrentValues,
): SavedBinaryState {
  return {
    applied: {
      ...(saved.path ? { path: saved.path } : {}),
      ...(saved.contentType ? { contentType: saved.contentType } : {}),
      ...(saved.sqlTable ? { sqlTable: saved.sqlTable } : {}),
      ...(saved.sqlBlobColumn ? { sqlBlobColumn: saved.sqlBlobColumn } : {}),
      ...(saved.sqlKeyColumn ? { sqlKeyColumn: saved.sqlKeyColumn } : {}),
      ...(saved.sqlKeyParam ? { sqlKeyParam: saved.sqlKeyParam } : {}),
      ...(saved.contentDisposition ? { contentDisposition: saved.contentDisposition } : {}),
      ...(saved.filename ? { filename: saved.filename } : {}),
    },
    snapshot: {
      path: saved.path ?? current.path,
      contentType: saved.contentType || current.contentType,
      sqlTable: saved.sqlTable ?? current.sqlTable,
      sqlBlobColumn: saved.sqlBlobColumn ?? current.sqlBlobColumn,
      sqlKeyColumn: saved.sqlKeyColumn ?? current.sqlKeyColumn,
      sqlKeyParam: saved.sqlKeyParam ?? current.sqlKeyParam,
      contentDisposition: saved.contentDisposition ?? current.contentDisposition,
      filename: saved.filename ?? current.filename,
    },
  };
}

function applySavedBinaryField(
  value: string | undefined,
  setter: (value: string) => void,
): void {
  if (value !== undefined) {
    setter(value);
  }
}

export function PipelineDetailPanel({
  idOrName,
  onBack,
  onDeleted,
}: {
  idOrName: string;
  onBack: () => void;
  /** Optional catalog-sync hook: drops the deleted row without a refetch. */
  onDeleted?: (name: string) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const isAdmin = bootstrap.isAdmin;
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const draftSnapshotRef = useRef<PipelineDraftSnapshot | null>(null);
  const suppressIrSyncForRef = useRef<PipelineIrDocument | null>(null);
  const irRefreshSeqRef = useRef(0);
  const lastSnapshotSyncRef = useRef<{
    ir: PipelineIrDocument | null;
    resourceKey: string;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<string>("overview");
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleAction, setLifecycleAction] = useState<"start" | "stop" | "enable" | "disable" | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportingBundle, setExportingBundle] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resourceName, setResourceName] = useState("");
  const [invokeBody, setInvokeBody] = useState(DEFAULT_INVOKE_BODY);
  const [invokeBusy, setInvokeBusy] = useState(false);
  const [invokeError, setInvokeError] = useState<string | null>(null);
  const [invokeResult, setInvokeResult] = useState<string | null>(null);
  const [invokePaging, setInvokePaging] = useState<PipelinePagingMeta | null>(null);
  const [testConfirm, setTestConfirm] = useState(false);
  const [testTraceUri, setTestTraceUri] = useState<string | null>(null);
  const [problems, setProblems] = useState<ProblemsState>({ status: "idle" });
  const [ir, setIr] = useState<PipelineIrDocument | null>(null);
  const [irError, setIrError] = useState<string | null>(null);
  const [irLoading, setIrLoading] = useState(true);
  const [httpAdapter, setHttpAdapter] = useState("HTTP");
  const [httpMethod, setHttpMethod] = useState("GET");
  const [httpUrl, setHttpUrl] = useState("http://127.0.0.1/pipeline-http-fixture");
  const [httpHeadersText, setHttpHeadersText] = useState("");
  const [httpParamsText, setHttpParamsText] = useState("");
  const [responsePath, setResponsePath] = useState("");
  const [httpBusy, setHttpBusy] = useState(false);
  const [httpError, setHttpError] = useState<string | null>(null);
  const [httpNotice, setHttpNotice] = useState<string | null>(null);
  const [dsId, setDsId] = useState("");
  const [dsBusy, setDsBusy] = useState(false);
  const [dsError, setDsError] = useState<string | null>(null);
  const [dsNotice, setDsNotice] = useState<string | null>(null);
  const [sqlTables, setSqlTables] = useState<PipelineSqlBackendTable[]>([emptySqlTableRow()]);
  const [sqlJoins, setSqlJoins] = useState<PipelineSqlBackendJoin[]>([]);
  const [sqlBusy, setSqlBusy] = useState(false);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [sqlNotice, setSqlNotice] = useState<string | null>(null);
  const [selectorNative, setSelectorNative] = useState("");
  const [selectorUnique, setSelectorUnique] = useState(false);
  const [selectorBusy, setSelectorBusy] = useState(false);
  const [selectorError, setSelectorError] = useState<string | null>(null);
  const [selectorNotice, setSelectorNotice] = useState<string | null>(null);
  const [pageTankSchema, setPageTankSchema] = useState("");
  const [pageTankActionField, setPageTankActionField] = useState("");
  const [pageTankJsonSchema, setPageTankJsonSchema] = useState("");
  const [pageTankJsonSchemaRef, setPageTankJsonSchemaRef] = useState("");
  const [pageTankJsonSchemaEnabled, setPageTankJsonSchemaEnabled] = useState(false);
  const [pageTankBusy, setPageTankBusy] = useState(false);
  const [pageTankError, setPageTankError] = useState<string | null>(null);
  const [pageTankNotice, setPageTankNotice] = useState<string | null>(null);
  const [webhookPreUrl, setWebhookPreUrl] = useState(
    "http://127.0.0.1/pipeline-webhook-fixture",
  );
  const [webhookPostUrl, setWebhookPostUrl] = useState(
    "http://127.0.0.1/pipeline-webhook-fixture",
  );
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [webhookNotice, setWebhookNotice] = useState<string | null>(null);
  const [hooksPre, setHooksPre] = useState<PipelineHookDraft[]>([]);
  const [hooksPost, setHooksPost] = useState<PipelineHookDraft[]>([]);
  const [hooksBusy, setHooksBusy] = useState(false);
  const [hooksError, setHooksError] = useState<string | null>(null);
  const [hooksNotice, setHooksNotice] = useState<string | null>(null);
  const [extensionCatalog, setExtensionCatalog] = useState<ExtensionDef[]>([]);
  const [extensionCatalogError, setExtensionCatalogError] = useState<string | null>(null);
  const [filterGroup, setFilterGroup] = useState<PipelineFilterGroup>(defaultNestedFilterGroup);
  const [filterBusy, setFilterBusy] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filterNotice, setFilterNotice] = useState<string | null>(null);
  const [functionCatalog, setFunctionCatalog] = useState<PipelineFunctionDescriptor[]>([]);
  const [mapperRows, setMapperRows] = useState<PipelineMapperEntry[]>([emptyMapperRow()]);
  const [mapperAllowEmpty, setMapperAllowEmpty] = useState(false);
  const [mapperBusy, setMapperBusy] = useState(false);
  const [mapperError, setMapperError] = useState<string | null>(null);
  const [mapperNotice, setMapperNotice] = useState<string | null>(null);
  const [guessDocFields, setGuessDocFields] = useState("");
  const [mapperGuessBusy, setMapperGuessBusy] = useState(false);
  const mapperGuessInflight = useRef(false);
  const [updaterInsert, setUpdaterInsert] = useState(false);
  const [updaterUpdate, setUpdaterUpdate] = useState(false);
  const [updaterDelete, setUpdaterDelete] = useState(false);
  const [updaterKeyColumns, setUpdaterKeyColumns] = useState("");
  const [updaterBusy, setUpdaterBusy] = useState(false);
  const [updaterError, setUpdaterError] = useState<string | null>(null);
  const [updaterNotice, setUpdaterNotice] = useState<string | null>(null);
  const [txMode, setTxMode] = useState("none");
  const [txBusy, setTxBusy] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [txNotice, setTxNotice] = useState<string | null>(null);
  const [pager, setPager] = useState<PipelinePager | null>(null);
  const [pagerLoading, setPagerLoading] = useState(false);
  const [pagerError, setPagerError] = useState<string | null>(null);
  const [pagerRowsInput, setPagerRowsInput] = useState("-1");
  const [pagerPagesInput, setPagerPagesInput] = useState("-1");
  const [pagerLinksInput, setPagerLinksInput] = useState("10");
  const [pagerSortInput, setPagerSortInput] = useState("");
  const [pagerBusy, setPagerBusy] = useState(false);
  const [pagerSaveError, setPagerSaveError] = useState<string | null>(null);
  const [pagerNotice, setPagerNotice] = useState<string | null>(null);
  const [cacheConfig, setCacheConfig] = useState<PipelineCacheConfig | null>(null);
  const [cacheLoading, setCacheLoading] = useState(false);
  const [cacheError, setCacheError] = useState<string | null>(null);
  const [cacheEnabled, setCacheEnabled] = useState(false);
  const [cacheKeysInput, setCacheKeysInput] = useState("");
  const [cacheDepsInput, setCacheDepsInput] = useState("");
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheSaveError, setCacheSaveError] = useState<string | null>(null);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [resNewName, setResNewName] = useState("");
  const [resNewKind, setResNewKind] = useState("QUERY");
  const [resNewDesc, setResNewDesc] = useState("");
  const [resBootstrapMode, setResBootstrapMode] = useState("BLANK");
  const [resBootstrapDoc, setResBootstrapDoc] = useState("");
  const [resCrudBusy, setResCrudBusy] = useState(false);
  const [resCrudError, setResCrudError] = useState<string | null>(null);
  const [resCrudNotice, setResCrudNotice] = useState<string | null>(null);
  const [fromTableDs, setFromTableDs] = useState("");
  const [fromTableTable, setFromTableTable] = useState("");
  const [fromTableName, setFromTableName] = useState("");
  const [fromTableBusy, setFromTableBusy] = useState(false);
  const fromTableInflight = useRef(false);
  const [binaryPath, setBinaryPath] = useState("pipeline-binary-fixture");
  const [binaryContentType, setBinaryContentType] = useState("text/plain");
  const [binarySqlTable, setBinarySqlTable] = useState("");
  const [binarySqlBlobColumn, setBinarySqlBlobColumn] = useState("");
  const [binarySqlKeyColumn, setBinarySqlKeyColumn] = useState("");
  const [binarySqlKeyParam, setBinarySqlKeyParam] = useState("");
  const [binaryDisposition, setBinaryDisposition] = useState("");
  const [binaryFilename, setBinaryFilename] = useState("");
  const [binaryRetrievedFilename, setBinaryRetrievedFilename] = useState<string | null>(null);
  const [metaDescription, setMetaDescription] = useState("");
  const [metaRequestRoot, setMetaRequestRoot] = useState("");
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaNotice, setMetaNotice] = useState<string | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [promoteNotice, setPromoteNotice] = useState<string | null>(null);
  const [binaryBusy, setBinaryBusy] = useState(false);
  const [binaryError, setBinaryError] = useState<string | null>(null);
  const [binaryNotice, setBinaryNotice] = useState<string | null>(null);
  const [binaryPreview, setBinaryPreview] = useState<string | null>(null);
  const [binaryPreviewType, setBinaryPreviewType] = useState<string | null>(null);
  const [binaryBytes, setBinaryBytes] = useState<Uint8Array | null>(null);
  const [resultPageUri, setResultPageUri] = useState("pipeline-xsl-result-fixture");
  const [resultPageExtension, setResultPageExtension] = useState(".html");
  const [resultPageMime, setResultPageMime] = useState("text/html");
  const [resultPageBusy, setResultPageBusy] = useState(false);
  const [resultPageError, setResultPageError] = useState<string | null>(null);
  const [resultPageNotice, setResultPageNotice] = useState<string | null>(null);
  const [invokeHtml, setInvokeHtml] = useState<string | null>(null);
  const [invokeXml, setInvokeXml] = useState<string | null>(null);
  const [tracingEnabled, setTracingEnabled] = useState(false);
  const [tracingBusy, setTracingBusy] = useState(false);
  const [tracingError, setTracingError] = useState<string | null>(null);
  const [tracingNotice, setTracingNotice] = useState<string | null>(null);
  const [lastTrace, setLastTrace] = useState<PipelineRequestTrace | null>(null);
  const [lastTraceError, setLastTraceError] = useState<string | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securityAcl, setSecurityAcl] = useState<SecurityAclDraft[]>([]);
  const [securityMerge, setSecurityMerge] = useState("");
  const [securityEncryptorRequired, setSecurityEncryptorRequired] = useState(false);
  const [securityEncryptorKeyStrength, setSecurityEncryptorKeyStrength] = useState("40");
  const [securityNotifierServer, setSecurityNotifierServer] = useState("");
  const [securityNotifierFrom, setSecurityNotifierFrom] = useState("");
  const [securityRecipients, setSecurityRecipients] = useState<SecurityRecipientDraft[]>([]);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securitySaveError, setSecuritySaveError] = useState<string | null>(null);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [httpDiagnostics, setHttpDiagnostics] =
    useState<PipelineHttpDiagnostics | null>(null);
  const [httpDiagLoading, setHttpDiagLoading] = useState(false);
  const [httpDiagError, setHttpDiagError] = useState<string | null>(null);
  const [httpTarget, setHttpTarget] = useState("");
  const [httpDiagBusy, setHttpDiagBusy] = useState(false);
  const [notifierTestBusy, setNotifierTestBusy] = useState(false);
  const [notifierTestResult, setNotifierTestResult] =
    useState<PipelineNotifierTestResult | null>(null);
  const [notifierTestError, setNotifierTestError] = useState<string | null>(null);
  const [openApiFormat, setOpenApiFormat] = useState<PipelineOpenApiFormat>("yaml");
  const [openApiText, setOpenApiText] = useState<string | null>(null);
  const [openApiError, setOpenApiError] = useState<string | null>(null);
  const [openApiLoading, setOpenApiLoading] = useState(true);
  const [openApiPublishBusy, setOpenApiPublishBusy] = useState(false);
  const [openApiPublishNotice, setOpenApiPublishNotice] = useState<string | null>(null);
  const [openApiPublishError, setOpenApiPublishError] = useState<string | null>(null);
  const openApiInflight = useRef(false);
  const inflight = useRef(false);
  const invokeInflight = useRef(false);
  const httpInflight = useRef(false);
  const dsInflight = useRef(false);
  const sqlInflight = useRef(false);
  const selectorInflight = useRef(false);
  const pageTankInflight = useRef(false);
  const webhookInflight = useRef(false);
  const hooksInflight = useRef(false);
  const filterInflight = useRef(false);
  const mapperInflight = useRef(false);
  const updaterInflight = useRef(false);
  const txInflight = useRef(false);
  const pagerInflight = useRef(false);
  const cacheInflight = useRef(false);
  const resCrudInflight = useRef(false);
  const binaryInflight = useRef(false);
  const resultPageInflight = useRef(false);
  const tracingInflight = useRef(false);
  const securityInflight = useRef(false);
  const notifierTestSeqRef = useRef(0);
  const httpDiagCheckSeqRef = useRef(0);
  const mountedRef = useRef(true);
  // Selection generation token (#8568): bumped whenever the panel switches to
  // a different application, so an async handler that settles after the switch
  // can tell its captured generation is stale even though the panel is still
  // mounted. Stale settles must neither update state nor clear the new
  // selection's `*Inflight` refs. The previous-selection ref makes the bump
  // happen during the switching render itself, before any effect runs.
  const selectionGenRef = useRef(0);
  const prevSelectionRef = useRef(idOrName);
  if (prevSelectionRef.current !== idOrName) {
    prevSelectionRef.current = idOrName;
    selectionGenRef.current += 1;
  }
  const isCurrentSelection = (gen: number): boolean =>
    mountedRef.current && gen === selectionGenRef.current;

  // Live design-time catalog metadata (#8352, CAT-01..CAT-03): Database Explorer
  // datasources/tables/columns plus application-files schema candidates. Manual
  // entry stays available when the catalog is empty or unavailable.
  const pipelineCatalog = usePipelineCatalog({
    enabled: isAdmin && detail != null,
    appName: detail?.name || idOrName,
    datasourceId: dsId.trim(),
    tableNames: sqlTables.map((t) => t.table || ""),
  });
  const fromTableTables = useDatasourceTables(
    isAdmin && detail != null,
    fromTableDs,
    pipelineCatalog.reloadSeq,
  );
  const catalogDatasourceOptions = datasourcePickerOptions(pipelineCatalog.datasources);
  const catalogTableOptions = tablePickerOptions(pipelineCatalog.tables);
  const sqlColumnRefs = sqlTables.map((r) => ({ alias: r.alias, table: r.table }));
  const catalogQualifiedColumns = qualifiedColumnOptions(
    sqlColumnRefs,
    pipelineCatalog.columnsByTable,
  );
  const catalogBareColumns = bareColumnOptions(sqlColumnRefs, pipelineCatalog.columnsByTable);
  const catalogBackendOptions = [...catalogQualifiedColumns, ...catalogBareColumns];
  const catalogTransformOptions = functionCatalog
    .filter((f) => String(f.kind ?? "").toUpperCase() === "TRANSFORM")
    .map((f) => String(f.name ?? "").trim())
    .filter((name) => name && name !== "identity");
  const catalogUdfOptions = functionCatalog
    .filter((f) => String(f.kind ?? "").toUpperCase() === "UDF")
    .map((f) => String(f.name ?? "").trim())
    .filter(Boolean);
  const transformOptions =
    catalogTransformOptions.length > 0
      ? catalogTransformOptions
      : [
          "upper",
          "lower",
          "trim",
          "title",
          "slug",
          "length",
          "default",
          "prefix",
          "suffix",
          "replace",
          "coalesce",
          "concat",
          "multiply",
          "add",
          "subtract",
          "divide",
        ];
  const multiTableTank =
    sqlTables.filter((row) => (row.table || "").trim() !== "").length > 1;
  const catalogPrimaryKeys = primaryKeyColumns(sqlColumnRefs, pipelineCatalog.columnsByTable);
  const fromTableOptions = tablePickerOptions(fromTableTables.tables);

  useEffect(() => {
    setActiveTab("overview");
    let cancelled = false;
    mountedRef.current = true;
    // Invalidate handlers captured for the previous selection (#8568); also
    // covers an isAdmin flip, which resets state without an idOrName change.
    selectionGenRef.current += 1;
    setDetail(null);
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    draftSnapshotRef.current = null;
    lastSnapshotSyncRef.current = null;
    setError(null);
    setActionError(null);
    setNotice(null);
    setBusy(false);
    setLifecycleAction(null);
    setDeleteConfirmOpen(false);
    setDeleting(false);
    setExporting(false);
    setResourceName("");
    setInvokeBody(DEFAULT_INVOKE_BODY);
    setInvokeBusy(false);
    setInvokeError(null);
    setInvokeResult(null);
    setInvokePaging(null);
    setInvokeHtml(null);
    setProblems({ status: "idle" });
    setIr(null);
    setIrError(null);
    setIrLoading(true);
    setHttpAdapter("HTTP");
    setHttpMethod("GET");
    setHttpUrl("http://127.0.0.1/pipeline-http-fixture");
    setHttpBusy(false);
    setHttpError(null);
    setHttpNotice(null);
    setDsId("");
    setDsBusy(false);
    setDsError(null);
    setDsNotice(null);
    setSqlTables([emptySqlTableRow()]);
    setSqlJoins([]);
    setSqlBusy(false);
    setSqlError(null);
    setSqlNotice(null);
    setSelectorNative("");
    setSelectorUnique(false);
    setSelectorBusy(false);
    setSelectorError(null);
    setSelectorNotice(null);
    setPageTankSchema("");
    setPageTankActionField("");
    setPageTankBusy(false);
    setPageTankError(null);
    setPageTankNotice(null);
    setWebhookPreUrl("http://127.0.0.1/pipeline-webhook-fixture");
    setWebhookPostUrl("http://127.0.0.1/pipeline-webhook-fixture");
    setWebhookBusy(false);
    setWebhookError(null);
    setWebhookNotice(null);
    setHooksPre([]);
    setHooksPost([]);
    setHooksBusy(false);
    setHooksError(null);
    setHooksNotice(null);
    setExtensionCatalog([]);
    setExtensionCatalogError(null);
    setFilterGroup(defaultNestedFilterGroup());
    setFilterBusy(false);
    setFilterError(null);
    setFilterNotice(null);
    setMapperRows([emptyMapperRow()]);
    setMapperAllowEmpty(false);
    setMapperBusy(false);
    setMapperError(null);
    setMapperNotice(null);
    setGuessDocFields("");
    setMapperGuessBusy(false);
    setUpdaterInsert(false);
    setUpdaterUpdate(false);
    setUpdaterDelete(false);
    setUpdaterKeyColumns("");
    setUpdaterBusy(false);
    setUpdaterError(null);
    setUpdaterNotice(null);
    setTxMode("none");
    setTxBusy(false);
    setTxError(null);
    setTxNotice(null);
    setPager(null);
    setPagerLoading(false);
    setPagerError(null);
    setPagerRowsInput("-1");
    setPagerPagesInput("-1");
    setPagerLinksInput("10");
    setPagerSortInput("");
    setPagerBusy(false);
    setPagerSaveError(null);
    setPagerNotice(null);
    setCacheConfig(null);
    setCacheLoading(false);
    setCacheError(null);
    setCacheEnabled(false);
    setCacheKeysInput("");
    setCacheDepsInput("");
    setCacheBusy(false);
    setCacheSaveError(null);
    setCacheNotice(null);
    setResNewName("");
    setResNewKind("QUERY");
    setResNewDesc("");
    setResBootstrapMode("BLANK");
    setResBootstrapDoc("");
    setResCrudBusy(false);
    setResCrudError(null);
    setResCrudNotice(null);
    setFromTableDs("");
    setFromTableTable("");
    setFromTableName("");
    setFromTableBusy(false);
    setBinaryPath("pipeline-binary-fixture");
    setBinaryContentType("text/plain");
    setBinarySqlTable("");
    setBinarySqlBlobColumn("");
    setBinarySqlKeyColumn("");
    setBinarySqlKeyParam("");
    setBinaryDisposition("");
    setBinaryFilename("");
    setBinaryRetrievedFilename(null);
    setMetaDescription("");
    setMetaRequestRoot("");
    setMetaBusy(false);
    setMetaError(null);
    setMetaNotice(null);
    setPromoteBusy(false);
    setPromoteError(null);
    setPromoteNotice(null);
    setBinaryBusy(false);
    setBinaryError(null);
    setBinaryNotice(null);
    setBinaryPreview(null);
    setBinaryPreviewType(null);
    setBinaryBytes(null);
    setResultPageUri("pipeline-xsl-result-fixture");
    setResultPageExtension(".html");
    setResultPageMime("text/html");
    setResultPageBusy(false);
    setResultPageError(null);
    setResultPageNotice(null);
    setTracingEnabled(false);
    setTracingBusy(false);
    setTracingError(null);
    setTracingNotice(null);
    setLastTrace(null);
    setLastTraceError(null);
    setSecurityLoading(false);
    setSecurityError(null);
    setSecurityAcl([]);
    setSecurityMerge("");
    setSecurityEncryptorRequired(false);
    setSecurityEncryptorKeyStrength("40");
    setSecurityNotifierServer("");
    setSecurityNotifierFrom("");
    setSecurityRecipients([]);
    setSecurityBusy(false);
    setSecuritySaveError(null);
    setSecurityNotice(null);
    setHttpDiagnostics(null);
    setHttpDiagLoading(false);
    setHttpDiagError(null);
    setHttpTarget("");
    setHttpDiagBusy(false);
    setNotifierTestBusy(false);
    setNotifierTestResult(null);
    setNotifierTestError(null);
    notifierTestSeqRef.current += 1;
    httpDiagCheckSeqRef.current += 1;
    setOpenApiFormat("yaml");
    setOpenApiText(null);
    setOpenApiError(null);
    setOpenApiLoading(true);
    setOpenApiPublishBusy(false);
    setOpenApiPublishNotice(null);
    setOpenApiPublishError(null);
    openApiInflight.current = false;
    mapperGuessInflight.current = false;
    fromTableInflight.current = false;
    inflight.current = false;
    invokeInflight.current = false;
    httpInflight.current = false;
    dsInflight.current = false;
    sqlInflight.current = false;
    webhookInflight.current = false;
    hooksInflight.current = false;
    filterInflight.current = false;
    binaryInflight.current = false;
    resultPageInflight.current = false;
    tracingInflight.current = false;
    securityInflight.current = false;
    pagerInflight.current = false;
    cacheInflight.current = false;
    resCrudInflight.current = false;
    getApplicationDetail(idOrName)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setMetaDescription(d.description || "");
          // ApplicationDetail.appRoot carries the classic request root (peer toDetail mapping).
          setMetaRequestRoot(d.appRoot || "");
          setResourceName(defaultResourceName(d));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(panelErrMsg(err, DEV_MSG.PIPE_DETAIL_ERROR));
      });

    getPipelineIr(idOrName)
      .then((doc) => {
        if (!cancelled) {
          setIr(doc);
          setIrLoading(false);
          if (doc.app?.requestRoot) {
            setMetaRequestRoot((current) => current || doc.app?.requestRoot || "");
          }
          if (doc.app?.description) {
            setMetaDescription((current) => current || doc.app?.description || "");
          }
          const firstHttp = (doc.resources || []).find((r) =>
            (r.stages?.backendTank?.adapterType || "").toUpperCase().includes("HTTP"),
          );
          const tank = firstHttp?.stages?.backendTank;
          if (tank?.url) {
            setHttpUrl(tank.url);
            if (tank.adapterType) setHttpAdapter(tank.adapterType);
            setHttpMethod(normalizePipelineHttpMethod(tank.httpMethod));
            setHttpHeadersText(formatNameValueLines(tank.httpHeaders ?? null, ":"));
            setHttpParamsText(formatNameValueLines(tank.httpParams ?? null, "="));
            setResponsePath(tank.responsePath?.trim() || "");
          }
          const named = firstHttp?.name?.trim();
          if (named) {
            setResourceName((current) => current || named);
          }
          const storedGroup =
            firstHttp?.stages?.selector?.filterGroup ||
            (doc.resources || []).find((r) => r.stages?.selector?.filterGroup)?.stages
              ?.selector?.filterGroup;
          if (storedGroup) {
            // Untyped IR JSON may carry numeric literals (#8424); normalize now
            // so editor state stays string-typed for validation and inputs.
            setFilterGroup(normalizePipelineFilterGroupWire(storedGroup));
          }
          const storedPage =
            (doc.resources || []).find((r) => r.resultPage?.stylesheetUri)?.resultPage;
          if (storedPage?.stylesheetUri) {
            setResultPageUri(storedPage.stylesheetUri);
            if (storedPage.requestExtension) setResultPageExtension(storedPage.requestExtension);
            if (storedPage.mimeType) setResultPageMime(storedPage.mimeType);
          }
          setTracingEnabled(doc.app?.tracingEnabled === true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIrError(panelErrMsg(err, DEV_MSG.PIPE_IR_ERROR));
          setIrLoading(false);
        }
      });

    if (isAdmin) {
      setSecurityLoading(true);
      setSecurityError(null);
      setHttpDiagLoading(true);
      setHttpDiagError(null);
      getHttpDiagnostics()
        .then((diag) => {
          if (cancelled) return;
          setHttpDiagnostics(diag);
          setHttpDiagLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setHttpDiagError(securityErrMsg(err, DEV_MSG.PIPE_HTTP_ALLOWLIST_ERROR));
          setHttpDiagLoading(false);
        });
      getSecurity(idOrName)
        .then((settings) => {
          if (cancelled) return;
          applySecuritySettingsToState(settings);
          setSecurityLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSecurityError(securityErrMsg(err, DEV_MSG.PIPE_SECURITY_ERROR));
          setSecurityLoading(false);
        });
    }

    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [isAdmin, idOrName]);

  // Derive the datasource id input from the currently selected resource so the
  // input never shows a binding that belongs to a different resource. A
  // selected resource without a datasource backend clears the input.
  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) return;
    const stored = match.stages?.backendTank?.datasourceId?.trim() || "";
    setDsId((current) => (current === stored ? current : stored));
  }, [ir, resourceName]);

  // Derive the HTTP headers/params/response-path inputs from the currently
  // selected resource so the form never shows a binding that belongs to a
  // different resource (Slice C part 2, parent #1690). A selected resource
  // without stored values clears the inputs; an unknown resource name keeps
  // the current text so a brand-new resource starts blank-friendly.
  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) return;
    const storedTank = match.stages?.backendTank;
    const storedHeaders = formatNameValueLines(storedTank?.httpHeaders ?? null, ":");
    const storedParams = formatNameValueLines(storedTank?.httpParams ?? null, "=");
    const storedPath = storedTank?.responsePath?.trim() || "";
    const storedMethod = normalizePipelineHttpMethod(storedTank?.httpMethod);
    setHttpHeadersText((current) => (current === storedHeaders ? current : storedHeaders));
    setHttpParamsText((current) => (current === storedParams ? current : storedParams));
    setResponsePath((current) => (current === storedPath ? current : storedPath));
    setHttpMethod((current) => (current === storedMethod ? current : storedMethod));
  }, [ir, resourceName]);

  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) return;
    // Hydrate binary editor fields from the stored IR binary stage (#8406 BIN-02/BIN-03).
    // An existing resource without a binary stage resets to defaults so a previous
    // resource's binding can never leak into a save for the newly selected resource;
    // a SQL-only binary clears the fixture path instead of leaving the bundled default.
    const storedBinary = match.binary;
    if (!storedBinary) {
      setBinaryPath((current) =>
        current === "pipeline-binary-fixture" ? current : "pipeline-binary-fixture",
      );
      setBinaryContentType((current) => (current === "text/plain" ? current : "text/plain"));
      setBinarySqlTable((current) => (current === "" ? current : ""));
      setBinarySqlBlobColumn((current) => (current === "" ? current : ""));
      setBinarySqlKeyColumn((current) => (current === "" ? current : ""));
      setBinarySqlKeyParam((current) => (current === "" ? current : ""));
      setBinaryDisposition((current) => (current === "" ? current : ""));
      setBinaryFilename((current) => (current === "" ? current : ""));
    } else {
      setBinaryPath((current) =>
        current === (storedBinary.path || "") ? current : storedBinary.path || "",
      );
      setBinaryContentType((current) =>
        current === (storedBinary.contentType || "text/plain")
          ? current
          : storedBinary.contentType || "text/plain",
      );
      setBinarySqlTable((current) =>
        current === (storedBinary.sqlTable || "") ? current : storedBinary.sqlTable || "",
      );
      setBinarySqlBlobColumn((current) =>
        current === (storedBinary.sqlBlobColumn || "") ? current : storedBinary.sqlBlobColumn || "",
      );
      setBinarySqlKeyColumn((current) =>
        current === (storedBinary.sqlKeyColumn || "") ? current : storedBinary.sqlKeyColumn || "",
      );
      setBinarySqlKeyParam((current) =>
        current === (storedBinary.sqlKeyParam || "") ? current : storedBinary.sqlKeyParam || "",
      );
      setBinaryDisposition((current) =>
        current === (storedBinary.contentDisposition || "")
          ? current
          : storedBinary.contentDisposition || "",
      );
      setBinaryFilename((current) =>
        current === (storedBinary.filename || "") ? current : storedBinary.filename || "",
      );
    }
    const storedRows = (match.stages?.mapper?.mappings || []).map((m) =>
      mapperEntryFromWire(m));
    const candidate = storedRows.length > 0 ? storedRows : [emptyMapperRow()];
    setMapperRows((current) => {
      if (current.length === candidate.length
        && current.every((c, i) =>
          c.documentField === candidate[i].documentField
          && c.backend === candidate[i].backend
          && (c.backendKind || "OTHER") === candidate[i].backendKind
          && (c.condition || "") === (candidate[i].condition || "")
          && (c.transform || "") === (candidate[i].transform || "")
          && JSON.stringify(c.transformArgs || []) === JSON.stringify(candidate[i].transformArgs || []))) {
        return current;
      }
      return candidate;
    });
    const storedAllow = match.stages?.mapper?.allowEmptyDocReturn === true;
    setMapperAllowEmpty((current) => (current === storedAllow ? current : storedAllow));
  }, [ir, resourceName]);

  // Drop a retrieved binary payload, preview, content type, and server filename
  // when the selected resource changes (#8525): the blob belongs to the previous
  // resource, so neither the download button, the stale retrieved filename, nor
  // the preview may leak into the newly selected resource's binary editor.
  // Keyed on resourceName so an IR refresh for the same resource keeps a
  // just-retrieved payload.
  useEffect(() => {
    setBinaryRetrievedFilename((current) => (current === null ? current : null));
    setBinaryBytes((current) => (current === null ? current : null));
    setBinaryPreview((current) => (current === null ? current : null));
    setBinaryPreviewType((current) => (current === null ? current : null));
  }, [resourceName]);

  // Derive the SQL backend tables/joins inputs from the currently selected
  // resource so the form never shows a tank that belongs to a different
  // resource (parent #1690 BDT slice). A brand-new resource (or application
  // switch) without stored tables resets to one blank row; joins reset to
  // empty — mirroring the updater reset for unknown resources.
  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) {
      setSqlTables((current) =>
        current.length === 1 &&
        (current[0].alias || "") === "" &&
        (current[0].table || "") === "" &&
        (current[0].datasource || "") === ""
          ? current
          : [emptySqlTableRow()],
      );
      setSqlJoins((current) => (current.length === 0 ? current : []));
      setSqlError((current) => (current === null ? current : null));
      setSqlNotice((current) => (current === null ? current : null));
      return;
    }
    const storedTank = match.stages?.backendTank;
    const candidateTables = savedSqlTableRows(storedTank);
    setSqlTables((current) => {
      if (
        current.length === candidateTables.length &&
        current.every(
          (c, i) =>
            c.alias === candidateTables[i].alias &&
            c.table === candidateTables[i].table &&
            (c.datasource || "") === candidateTables[i].datasource,
        )
      ) {
        return current;
      }
      return candidateTables;
    });
    const storedJoins = savedSqlJoinRows(storedTank);
    setSqlJoins((current) => {
      if (
        current.length === storedJoins.length &&
        current.every(
          (c, i) =>
            (c.joinType || "INNER").toUpperCase() === storedJoins[i].joinType &&
            c.left === storedJoins[i].left &&
            c.right === storedJoins[i].right,
        )
      ) {
        return current;
      }
      return storedJoins;
    });
  }, [ir, resourceName]);

  // Clear a prior resource's SQL tank error/notice when the selected resource
  // name changes (issue #8321): the sync effect above only reset the banner
  // for an unknown resource, so it lingered when switching between existing
  // resources. Keyed on resourceName so an IR refresh for the same resource
  // (e.g. after a standalone SQL tank save) keeps its success notice.
  useEffect(() => {
    setSqlError((current) => (current === null ? current : null));
    setSqlNotice((current) => (current === null ? current : null));
  }, [resourceName]);

  // Derive selector / page tank authoring inputs from the selected resource
  // (parent #1690 SEL-05/SEL-06, PDT-01..04). A missing resource resets to
  // empty so the form never shows another resource's stages.
  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    const selector = match?.stages?.selector;
    const native = selector?.nativeStatement?.trim() || "";
    setSelectorNative((current) => (current === native ? current : native));
    const unique = selector?.unique === true;
    setSelectorUnique((current) => (current === unique ? current : unique));
    const pageTank = match?.stages?.pageTank;
    const schema = pageTank?.schemaSource?.trim() || "";
    setPageTankSchema((current) => (current === schema ? current : schema));
    const actionField = pageTank?.actionTypeXmlField?.trim() || "";
    setPageTankActionField((current) => (current === actionField ? current : actionField));
    const jsonSchema = pageTank?.jsonSchema?.trim() || "";
    setPageTankJsonSchema((current) => (current === jsonSchema ? current : jsonSchema));
    const jsonSchemaRef = pageTank?.jsonSchemaRef?.trim() || "";
    setPageTankJsonSchemaRef((current) =>
      current === jsonSchemaRef ? current : jsonSchemaRef,
    );
    const jsonSchemaEnabled = pageTank?.jsonSchemaEnabled === true;
    setPageTankJsonSchemaEnabled((current) =>
      current === jsonSchemaEnabled ? current : jsonSchemaEnabled,
    );
    if (!match) {
      setSelectorError((current) => (current === null ? current : null));
      setSelectorNotice((current) => (current === null ? current : null));
      setPageTankError((current) => (current === null ? current : null));
      setPageTankNotice((current) => (current === null ? current : null));
    }
  }, [ir, resourceName]);

  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) {
      // Issue #7465: a nonexistent resource name means a brand-new resource, so
      // drop any flags carried over from the previously viewed resource and fall
      // back to the default locked policy (all flags off, no key columns) with a
      // clean notice/error state. Saving then creates the resource locked rather
      // than inheriting the previous resource's permissions.
      setUpdaterInsert((current) => (current === false ? current : false));
      setUpdaterUpdate((current) => (current === false ? current : false));
      setUpdaterDelete((current) => (current === false ? current : false));
      setUpdaterKeyColumns((current) => (current === "" ? current : ""));
      setUpdaterError((current) => (current === null ? current : null));
      setUpdaterNotice((current) => (current === null ? current : null));
      return;
    }
    const stored = match.stages?.updater;
    const insert = stored?.allowInsert === true;
    const update = stored?.allowUpdate === true;
    const remove = stored?.allowDelete === true;
    setUpdaterInsert((current) => (current === insert ? current : insert));
    setUpdaterUpdate((current) => (current === update ? current : update));
    setUpdaterDelete((current) => (current === remove ? current : remove));
    const keys = Array.isArray(stored?.keyColumns)
      ? stored.keyColumns.filter((k) => typeof k === "string" && k.trim() !== "").join(", ")
      : "";
    setUpdaterKeyColumns((current) => (current === keys ? current : keys));
  }, [ir, resourceName]);

  useEffect(() => {
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    if (!ir || !key) return;
    const match = (ir.resources || []).find((r) => (r.name || "").trim() === key);
    if (!match) return;
    const raw = (match.transactionMode || "").trim().toLowerCase();
    const stored = (PIPELINE_TRANSACTION_MODES as readonly string[]).includes(raw)
      ? raw
      : "none";
    setTxMode((current) => (current === stored ? current : stored));
  }, [ir, resourceName]);

  // Clear IR-sync suppression only after the [ir, resourceName] effects above
  // have observed the exact refreshed IR snapshot, so unrelated renders while
  // getPipelineIr() is in flight cannot clear suppression early.
  useEffect(() => {
    if (suppressIrSyncForRef.current !== null && suppressIrSyncForRef.current === ir) {
      suppressIrSyncForRef.current = null;
    }
  }, [ir, resourceName]);

  useEffect(() => {
    if (!heldLock) return;
    if (suppressIrSyncForRef.current === ir) return;
    const key = resourceName.trim();
    const last = lastSnapshotSyncRef.current;
    if (last && last.ir === ir && last.resourceKey === key) return;
    lastSnapshotSyncRef.current = { ir, resourceKey: key };
    const match = ir && key ? (ir.resources || []).find((r) => (r.name || "").trim() === key) : undefined;
    const base = draftSnapshotRef.current ?? captureDraftSnapshot();
    if (!match) {
      draftSnapshotRef.current = {
        ...base,
        sqlTables: [emptySqlTableRow()],
        sqlJoins: [],
        selectorNative: "",
        selectorUnique: false,
        pageTankSchema: "",
        pageTankActionField: "",
        pageTankJsonSchema: "",
        pageTankJsonSchemaRef: "",
        pageTankJsonSchemaEnabled: false,
        updaterInsert: false,
        updaterUpdate: false,
        updaterDelete: false,
        updaterKeyColumns: "",
      };
      return;
    }
    const storedTank = match.stages?.backendTank;
    const storedUpdater = match.stages?.updater;
    const rawTx = (match.transactionMode || "").trim().toLowerCase();
    draftSnapshotRef.current = {
      ...base,
      httpHeadersText: formatNameValueLines(storedTank?.httpHeaders ?? null, ":"),
      httpParamsText: formatNameValueLines(storedTank?.httpParams ?? null, "="),
      responsePath: storedTank?.responsePath?.trim() || "",
      dsId: storedTank?.datasourceId?.trim() || "",
      sqlTables: savedSqlTableRows(storedTank).map((r) => ({ ...r })),
      sqlJoins: savedSqlJoinRows(storedTank).map((r) => ({ ...r })),
      selectorNative: match.stages?.selector?.nativeStatement?.trim() || "",
      selectorUnique: match.stages?.selector?.unique === true,
      pageTankSchema: match.stages?.pageTank?.schemaSource?.trim() || "",
      pageTankActionField: match.stages?.pageTank?.actionTypeXmlField?.trim() || "",
      pageTankJsonSchema: match.stages?.pageTank?.jsonSchema?.trim() || "",
      pageTankJsonSchemaRef: match.stages?.pageTank?.jsonSchemaRef?.trim() || "",
      pageTankJsonSchemaEnabled: match.stages?.pageTank?.jsonSchemaEnabled === true,
      mapperRows: savedMapperRows(match.stages?.mapper).map((r) => ({ ...r })),
      mapperAllowEmpty: match.stages?.mapper?.allowEmptyDocReturn === true,
      updaterInsert: storedUpdater?.allowInsert === true,
      updaterUpdate: storedUpdater?.allowUpdate === true,
      updaterDelete: storedUpdater?.allowDelete === true,
      updaterKeyColumns: Array.isArray(storedUpdater?.keyColumns)
        ? storedUpdater.keyColumns.filter((k) => typeof k === "string" && k.trim() !== "").join(", ")
        : "",
      txMode: (PIPELINE_TRANSACTION_MODES as readonly string[]).includes(rawTx) ? rawTx : "none",
    };
  }, [resourceName, ir, heldLock]);

  useEffect(() => {
    setActiveTab("overview");
    let cancelled = false;
    setOpenApiText(null);
    setOpenApiError(null);
    setOpenApiLoading(true);
    getPipelineOpenApi(idOrName, openApiFormat)
      .then((text) => {
        if (!cancelled) {
          setOpenApiText(text);
          setOpenApiLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setOpenApiError(panelErrMsg(err, DEV_MSG.PIPE_OPENAPI_ERROR));
          setOpenApiLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName, openApiFormat]);

  useEffect(() => {
    if (!isAdmin || detail == null) {
      setProblems({ status: "idle" });
      return;
    }
    let cancelled = false;
    setProblems({ status: "loading" });
    getApplicationValidation(idOrName)
      .then((result) => {
        if (!cancelled) setProblems({ status: "ready", result });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err) && err.status === 404) {
          setProblems({ status: "unavailable" });
          return;
        }
        if (isApiError(err) && err.status === 403) {
          setProblems({ status: "forbidden" });
          return;
        }
        setProblems({
          status: "error",
          message: panelErrMsg(err, DEV_MSG.PIPE_PROBLEMS_ERROR),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, idOrName, detail]);

  useEffect(() => {
    const key = resourceName.trim();
    const matched = (ir?.resources || []).find((r) => r.name === key);
    if (matched?.kind) {
      setResNewKind(matched.kind);
    }
  }, [ir, resourceName]);

  // Extension catalog suggestions for the lifecycle hooks editor (parent #1690).
  // Reuses GET /services/extensions/catalog; manual extension references stay allowed.
  useEffect(() => {
    if (!isAdmin || detail == null) {
      setExtensionCatalog([]);
      setExtensionCatalogError(null);
      return;
    }
    let cancelled = false;
    listExtensions()
      .then((list) => {
        if (cancelled) return;
        setExtensionCatalog(Array.isArray(list) ? list : []);
        setExtensionCatalogError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setExtensionCatalog([]);
        setExtensionCatalogError(DEV_MSG.PIPE_HOOKS_CATALOG_LOAD_ERROR);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, idOrName, detail]);

  // Pipeline function catalog (#8551, SEL-07/FN-01/FN-02): SQL functions, transforms, UDFs.
  useEffect(() => {
    if (!isAdmin || detail == null) {
      setFunctionCatalog([]);
      return;
    }
    let cancelled = false;
    listPipelineFunctions()
      .then((list) => {
        if (!cancelled) setFunctionCatalog(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setFunctionCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, idOrName, detail]);

  useEffect(() => {
    const key = resourceName.trim();
    if (!isAdmin || detail == null || !key) {
      setPager(null);
      setPagerError(null);
      setPagerLoading(false);
      setPagerRowsInput("-1");
      setPagerPagesInput("-1");
      setPagerLinksInput("10");
      setPagerSortInput("");
      setPagerSaveError(null);
      setPagerNotice(null);
      setCacheConfig(null);
      setCacheError(null);
      setCacheLoading(false);
      setCacheEnabled(false);
      setCacheKeysInput("");
      setCacheDepsInput("");
      setCacheSaveError(null);
      setCacheNotice(null);
      setHooksPre([]);
      setHooksPost([]);
      setHooksError(null);
      setHooksNotice(null);
      if (draftSnapshotRef.current && suppressIrSyncForRef.current == null) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          pagerRowsInput: "-1",
          pagerPagesInput: "-1",
          pagerLinksInput: "10",
          pagerSortInput: "",
          cacheEnabled: false,
          cacheKeysInput: "",
          cacheDepsInput: "",
          hooksPre: [],
          hooksPost: [],
        };
      }
      return;
    }
    let cancelled = false;
    setPager(null);
    setPagerError(null);
    setPagerSaveError(null);
    setPagerNotice(null);
    setPagerLoading(true);
    getPager(detail.name || idOrName, key)
      .then((result) => {
        if (cancelled) return;
        const rowsStr = String(result.maxRowsPerPage ?? -1);
        const pagesStr = String(result.maxPages ?? -1);
        const linksStr = String(result.maxPageLinks ?? 10);
        const sortStr = (result.sort || [])
          .map((s) => `${s.column || ""}:${s.ascending === false ? "desc" : "asc"}`)
          .filter((line) => !line.startsWith(":"))
          .join("\n");
        setPager(result);
        setPagerRowsInput(rowsStr);
        setPagerPagesInput(pagesStr);
        setPagerLinksInput(linksStr);
        setPagerSortInput(sortStr);
        if (draftSnapshotRef.current && suppressIrSyncForRef.current == null) {
          draftSnapshotRef.current = {
            ...draftSnapshotRef.current,
            pagerRowsInput: rowsStr,
            pagerPagesInput: pagesStr,
            pagerLinksInput: linksStr,
            pagerSortInput: sortStr,
          };
        }
        setPagerLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // A missing application/resource reads as unconfigured paging, not a
        // page-level failure; other failures surface as a named section error.
        if (isApiError(err) && err.status === 404) {
          setPager(null);
          setPagerRowsInput("-1");
          setPagerPagesInput("-1");
          setPagerLinksInput("10");
          setPagerSortInput("");
          setPagerError(null);
          setPagerLoading(false);
          return;
        }
        setPager(null);
        setPagerError(panelErrMsg(err, DEV_MSG.PIPE_PAGER_ERROR));
        setPagerLoading(false);
      });

    setCacheConfig(null);
    setCacheError(null);
    setCacheSaveError(null);
    setCacheNotice(null);
    setCacheLoading(true);
    getCacheConfig(detail.name || idOrName, key)
      .then((result) => {
        if (cancelled) return;
        const en = Boolean(result.enabled);
        const keysStr = (result.additionalKeys || []).join("\n");
        const depsStr = (result.dependencies || []).join("\n");
        setCacheConfig(result);
        setCacheEnabled(en);
        setCacheKeysInput(keysStr);
        setCacheDepsInput(depsStr);
        if (draftSnapshotRef.current && suppressIrSyncForRef.current == null) {
          draftSnapshotRef.current = {
            ...draftSnapshotRef.current,
            cacheEnabled: en,
            cacheKeysInput: keysStr,
            cacheDepsInput: depsStr,
          };
        }
        setCacheLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err) && err.status === 404) {
          setCacheConfig(null);
          setCacheEnabled(false);
          setCacheKeysInput("");
          setCacheDepsInput("");
          setCacheError(null);
          setCacheLoading(false);
          return;
        }
        setCacheConfig(null);
        setCacheError(panelErrMsg(err, DEV_MSG.PIPE_CACHE_ERROR));
        setCacheLoading(false);
      });

    setHooksPre([]);
    setHooksPost([]);
    setHooksError(null);
    setHooksNotice(null);
    if (draftSnapshotRef.current && suppressIrSyncForRef.current == null) {
      draftSnapshotRef.current = {
        ...draftSnapshotRef.current,
        hooksPre: [],
        hooksPost: [],
      };
    }
    getHooks(detail.name || idOrName, key)
      .then((result) => {
        if (cancelled) return;
        const draft = hooksDraftFromWire(result);
        setHooksPre(draft.pre);
        setHooksPost(draft.post);
        if (draftSnapshotRef.current && suppressIrSyncForRef.current == null) {
          const snapshotDraft = cloneHooksDraft(draft);
          draftSnapshotRef.current = {
            ...draftSnapshotRef.current,
            hooksPre: snapshotDraft.pre,
            hooksPost: snapshotDraft.post,
          };
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err) && err.status === 404) {
          setHooksPre([]);
          setHooksPost([]);
          setHooksError(null);
          return;
        }
        setHooksError(panelErrMsg(err, DEV_MSG.PIPE_HOOKS_LOAD_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, idOrName, resourceName, detail]);

  async function onCreateResource(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || resCrudInflight.current) return;
    const name = resNewName.trim();
    if (!name) {
      setResCrudError(DEV_MSG.PIPE_RES_CRUD_ERROR);
      setResCrudNotice(null);
      return;
    }
    const bootstrapMode = resBootstrapMode.trim() || "BLANK";
    const bootstrapDocument = resBootstrapDoc.trim();
    if (bootstrapMode !== "BLANK" && !bootstrapDocument) {
      setResCrudError(DEV_MSG.PIPE_RES_BOOTSTRAP_REQUIRED);
      setResCrudNotice(null);
      return;
    }
    resCrudInflight.current = true;
    setResCrudBusy(true);
    setResCrudError(null);
    setResCrudNotice(null);
    try {
      const created = await createPipelineResource(detail.name || idOrName, {
        name,
        kind: resNewKind,
        ...(resNewDesc.trim() ? { description: resNewDesc.trim() } : {}),
        ...(bootstrapMode !== "BLANK"
          ? { bootstrapMode, bootstrapDocument }
          : {}),
      });
      if (!isCurrentSelection(gen)) return;
      setResNewName("");
      setResNewDesc("");
      setResBootstrapMode("BLANK");
      setResBootstrapDoc("");
      setResCrudNotice(
        created.name ? `${DEV_MSG.PIPE_RES_ADDED} (${created.name})` : DEV_MSG.PIPE_RES_ADDED,
      );
      if (created.name) {
        setResourceName(created.name);
      }
      // A schema bootstrap populates the Page Data Tank editor, so sync the
      // fresh IR into the stage editors (legacy blank create keeps suppress).
      await refreshIrSilently({ suppressSync: bootstrapMode === "BLANK" }, gen);
    } catch (err) {
      if (!isCurrentSelection(gen)) return;
      setResCrudError(panelErrMsg(err, DEV_MSG.PIPE_RES_CRUD_ERROR));
    } finally {
      if (isCurrentSelection(gen)) resCrudInflight.current = false;
      if (isCurrentSelection(gen)) setResCrudBusy(false);
    }
  }

  async function onCopyResource(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || resCrudInflight.current) return;
    const source = resourceName.trim();
    const target = resNewName.trim();
    if (!source) {
      setResCrudError(DEV_MSG.PIPE_RES_CRUD_ERROR);
      setResCrudNotice(null);
      return;
    }
    if (!target) {
      setResCrudError(DEV_MSG.PIPE_RES_COPY_NAME_REQUIRED);
      setResCrudNotice(null);
      return;
    }
    resCrudInflight.current = true;
    setResCrudBusy(true);
    setResCrudError(null);
    setResCrudNotice(null);
    try {
      const created = await copyPipelineResource(detail.name || idOrName, source, {
        name: target,
        ...(resNewDesc.trim() ? { description: resNewDesc.trim() } : {}),
      });
      if (!isCurrentSelection(gen)) return;
      setResNewName("");
      setResNewDesc("");
      setResCrudNotice(
        created.name
          ? `${DEV_MSG.PIPE_RES_DUPLICATED} (${created.name})`
          : DEV_MSG.PIPE_RES_DUPLICATED,
      );
      if (created.name) {
        setResourceName(created.name);
      }
      await refreshIrSilently(undefined, gen);
    } catch (err) {
      if (!isCurrentSelection(gen)) return;
      setResCrudError(panelErrMsg(err, DEV_MSG.PIPE_RES_CRUD_ERROR));
    } finally {
      if (isCurrentSelection(gen)) resCrudInflight.current = false;
      if (isCurrentSelection(gen)) setResCrudBusy(false);
    }
  }

  async function onCreateFromTable(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || fromTableInflight.current) return;
    const datasourceId = fromTableDs.trim();
    const table = fromTableTable.trim();
    const name = fromTableName.trim();
    if (!datasourceId || !table || !name) {
      setResCrudError(DEV_MSG.PIPE_FROM_TABLE_ERROR);
      setResCrudNotice(null);
      return;
    }
    fromTableInflight.current = true;
    setFromTableBusy(true);
    setResCrudError(null);
    setResCrudNotice(null);
    try {
      const created = await createPipelineResourceFromTable(detail.name || idOrName, {
        name,
        kind: resNewKind,
        datasourceId,
        table,
        ...(resNewDesc.trim() ? { description: resNewDesc.trim() } : {}),
      });
      if (!isCurrentSelection(gen)) return;
      setFromTableName("");
      setResCrudNotice(
        created.name
          ? `${DEV_MSG.PIPE_FROM_TABLE_DONE} (${created.name})`
          : DEV_MSG.PIPE_FROM_TABLE_DONE,
      );
      if (created.name) {
        setResourceName(created.name);
      }
      // Sync the editor from the fresh IR: the created resource carries a
      // datasource-bound SQL tank and starter mappings that must populate the
      // IO / Processing tabs (never suppress this sync).
      await refreshIrSilently(undefined, gen);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setResCrudError(panelErrMsg(err, DEV_MSG.PIPE_FROM_TABLE_ERROR));
    } finally {
      if (isCurrentSelection(gen)) fromTableInflight.current = false;
      if (isCurrentSelection(gen)) setFromTableBusy(false);
    }
  }

  async function onUpdateResource(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || resCrudInflight.current) return;
    const current = resourceName.trim();
    const targetName = resNewName.trim() || current;
    if (!current || !targetName) {
      setResCrudError(DEV_MSG.PIPE_RES_CRUD_ERROR);
      setResCrudNotice(null);
      return;
    }
    resCrudInflight.current = true;
    setResCrudBusy(true);
    setResCrudError(null);
    setResCrudNotice(null);
    try {
      const updated = await updatePipelineResource(detail.name || idOrName, current, {
        name: targetName,
        kind: resNewKind,
        description: resNewDesc.trim() || undefined,
      });
      if (!isCurrentSelection(gen)) return;
      setResNewName("");
      setResNewDesc("");
      if (updated.name) {
        setResourceName(updated.name);
      }
      setResCrudNotice(
        updated.name
          ? `${DEV_MSG.PIPE_RES_UPDATED} (${updated.name})`
          : DEV_MSG.PIPE_RES_UPDATED,
      );
      await refreshIrSilently({ suppressSync: true }, gen);
    } catch (err) {
      if (!isCurrentSelection(gen)) return;
      setResCrudError(panelErrMsg(err, DEV_MSG.PIPE_RES_CRUD_ERROR));
    } finally {
      if (isCurrentSelection(gen)) resCrudInflight.current = false;
      if (isCurrentSelection(gen)) setResCrudBusy(false);
    }
  }

  async function onDeleteResource(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || resCrudInflight.current) return;
    const current = resourceName.trim();
    if (!current) {
      setResCrudError(DEV_MSG.PIPE_RES_CRUD_ERROR);
      setResCrudNotice(null);
      return;
    }
    resCrudInflight.current = true;
    setResCrudBusy(true);
    setResCrudError(null);
    setResCrudNotice(null);
    try {
      await deletePipelineResource(detail.name || idOrName, current);
      if (!isCurrentSelection(gen)) return;
      setResCrudNotice(`${DEV_MSG.PIPE_RES_DELETED} (${current})`);
      const remaining = (ir?.resources || [])
        .map((r) => (r.name || "").trim())
        .filter((name) => name.length > 0 && name !== current);
      setResourceName(remaining[0] || "");
      await refreshIrSilently({ suppressSync: true }, gen);
    } catch (err) {
      if (!isCurrentSelection(gen)) return;
      setResCrudError(panelErrMsg(err, DEV_MSG.PIPE_RES_CRUD_ERROR));
    } finally {
      if (isCurrentSelection(gen)) resCrudInflight.current = false;
      if (isCurrentSelection(gen)) setResCrudBusy(false);
    }
  }

  async function onSavePager(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || pagerInflight.current) return false;
    const targetRes = resourceName.trim();
    if (!targetRes) {
      setPagerSaveError(DEV_MSG.PIPE_PAGER_RESOURCE_REQUIRED);
      setPagerNotice(null);
      return false;
    }
    const parsed = parsePagerSaveInputs(pagerRowsInput, pagerPagesInput, pagerLinksInput);
    if (!parsed) {
      setPagerSaveError(DEV_MSG.PIPE_PAGER_SAVE_ERROR);
      setPagerNotice(null);
      return false;
    }
    const { maxRowsPerPage, maxPages, maxPageLinks } = parsed;
    const sort = parsePagerSortInput(pagerSortInput);
    pagerInflight.current = true;
    setPagerBusy(true);
    setPagerSaveError(null);
    setPagerNotice(null);
    try {
      const saved = await putPager(detail.name || idOrName, targetRes, {
        present: true,
        maxRowsPerPage,
        maxPages,
        maxPageLinks,
        sort,
      });
      if (!isCurrentSelection(gen)) return false;
      const normalizedRows = String(saved.maxRowsPerPage ?? maxRowsPerPage);
      const normalizedPages = String(saved.maxPages ?? maxPages);
      const normalizedLinks = String(saved.maxPageLinks ?? maxPageLinks);
      const normalizedSort = formatPagerSortLines(saved.sort ?? sort);
      setPager(saved);
      setPagerRowsInput(normalizedRows);
      setPagerPagesInput(normalizedPages);
      setPagerLinksInput(normalizedLinks);
      setPagerSortInput(normalizedSort);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          pagerRowsInput: normalizedRows,
          pagerPagesInput: normalizedPages,
          pagerLinksInput: normalizedLinks,
          pagerSortInput: normalizedSort,
        };
      }
      setPagerNotice(DEV_MSG.PIPE_PAGER_SAVED);
      if (!options?.skipIrRefresh) {
        await refreshIrSilently(undefined, gen);
      }
      return true;
    } catch (err) {
      if (!isCurrentSelection(gen)) return false;
      setPagerSaveError(panelErrMsg(err, DEV_MSG.PIPE_PAGER_SAVE_ERROR));
      handleStageLockConflict(err);
      return false;
    } finally {
      if (isCurrentSelection(gen)) pagerInflight.current = false;
      if (isCurrentSelection(gen)) setPagerBusy(false);
    }
  }

  async function onSaveCache(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || cacheInflight.current) return false;
    const targetRes = resourceName.trim();
    if (!targetRes) {
      setCacheSaveError(DEV_MSG.PIPE_CACHE_RESOURCE_REQUIRED);
      setCacheNotice(null);
      return false;
    }
    const additionalKeys = cacheKeysInput
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const dependencies = cacheDepsInput
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    cacheInflight.current = true;
    setCacheBusy(true);
    setCacheSaveError(null);
    setCacheNotice(null);
    try {
      const saved = await putCacheConfig(detail.name || idOrName, targetRes, {
        present: true,
        enabled: cacheEnabled,
        additionalKeys,
        dependencies,
      });
      if (!isCurrentSelection(gen)) return false;
      const normalizedEnabled = Boolean(saved.enabled);
      const normalizedKeys = (saved.additionalKeys || []).join("\n");
      const normalizedDeps = (saved.dependencies || []).join("\n");
      setCacheConfig(saved);
      setCacheEnabled(normalizedEnabled);
      setCacheKeysInput(normalizedKeys);
      setCacheDepsInput(normalizedDeps);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          cacheEnabled: normalizedEnabled,
          cacheKeysInput: normalizedKeys,
          cacheDepsInput: normalizedDeps,
        };
      }
      setCacheNotice(DEV_MSG.PIPE_CACHE_SAVED);
      if (!options?.skipIrRefresh) {
        await refreshIrSilently(undefined, gen);
      }
      return true;
    } catch (err) {
      if (!isCurrentSelection(gen)) return false;
      setCacheSaveError(panelErrMsg(err, DEV_MSG.PIPE_CACHE_SAVE_ERROR));
      handleStageLockConflict(err);
      return false;
    } finally {
      if (isCurrentSelection(gen)) cacheInflight.current = false;
      if (isCurrentSelection(gen)) setCacheBusy(false);
    }
  }

  async function onViewOpenApi(): Promise<void> {
    const gen = selectionGenRef.current;
    if (openApiInflight.current) return;
    openApiInflight.current = true;
    setOpenApiLoading(true);
    setOpenApiError(null);
    try {
      const text = await getPipelineOpenApi(idOrName, openApiFormat);
      if (!isCurrentSelection(gen)) return;
      setOpenApiText(text);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setOpenApiError(panelErrMsg(err, DEV_MSG.PIPE_OPENAPI_ERROR));
      setOpenApiText(null);
    } finally {
      if (isCurrentSelection(gen)) openApiInflight.current = false;
      if (isCurrentSelection(gen)) setOpenApiLoading(false);
    }
  }

  function onDownloadOpenApi(): void {
    if (!openApiText) return;
    const name = openApiDownloadFilename(detail?.name || idOrName, openApiFormat);
    const mime = openApiFormat === "json" ? "application/json" : "application/yaml";
    const blob = new Blob([openApiText], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function onPublishOpenApi(): Promise<void> {
    const gen = selectionGenRef.current;
    if (openApiPublishBusy) return;
    setOpenApiPublishBusy(true);
    setOpenApiPublishNotice(null);
    setOpenApiPublishError(null);
    try {
      const result = await publishPipelineOpenApi(idOrName, openApiFormat);
      if (!isCurrentSelection(gen)) return;
      const fileName = result.fileName || `openapi.${openApiFormat}`;
      const count =
        typeof result.resourceCount === "number" ? ` (${result.resourceCount})` : "";
      setOpenApiPublishNotice(`${DEV_MSG.PIPE_OPENAPI_PUBLISHED} ${fileName}${count}`);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setOpenApiPublishError(panelErrMsg(err, DEV_MSG.PIPE_OPENAPI_PUBLISH_ERROR));
    } finally {
      if (isCurrentSelection(gen)) setOpenApiPublishBusy(false);
    }
  }

  async function onStart(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current || !canStart(detail)) return;
    inflight.current = true;
    setBusy(true);
    setLifecycleAction("start");
    setActionError(null);
    setNotice(null);
    try {
      const next = await startApplication(idOrName);
      if (!isCurrentSelection(gen)) return;
      setDetail(next);
      setNotice(DEV_MSG.PIPE_STARTED);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(lifecycleErrMsg(err, DEV_MSG.PIPE_START_ERROR));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setLifecycleAction(null);
      }
    }
  }

  async function onStop(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current || !canStop(detail)) return;
    inflight.current = true;
    setBusy(true);
    setLifecycleAction("stop");
    setActionError(null);
    setNotice(null);
    try {
      const next = await stopApplication(idOrName);
      if (!isCurrentSelection(gen)) return;
      setDetail(next);
      setNotice(DEV_MSG.PIPE_STOPPED);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(lifecycleErrMsg(err, DEV_MSG.PIPE_STOP_ERROR));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setLifecycleAction(null);
      }
    }
  }

  async function onSetEnabled(enabled: boolean): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current) return;
    if (enabled ? !canEnable(detail) : !canDisable(detail)) return;
    inflight.current = true;
    setBusy(true);
    setLifecycleAction(enabled ? "enable" : "disable");
    setActionError(null);
    setNotice(null);
    try {
      const next = await setApplicationEnabled(idOrName, enabled);
      if (!isCurrentSelection(gen)) return;
      setDetail(next);
      setNotice(enabled ? DEV_MSG.PIPE_ENABLED : DEV_MSG.PIPE_DISABLED);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(enabledErrMsg(err, enabled));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setLifecycleAction(null);
      }
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (!detail || inflight.current || !canDelete(detail)) return;
    captureDialogOpener(ev.currentTarget);
    setDeleteConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current || !canDelete(detail)) return;
    const name = detail.name || idOrName;
    setDeleteConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setDeleting(true);
    setActionError(null);
    setNotice(null);
    try {
      await deletePipelineApplication(idOrName);
      if (!isCurrentSelection(gen)) return;
      setNotice(DEV_MSG.PIPE_DELETED);
      if (onDeleted) {
        onDeleted(name);
      } else {
        onBack();
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(deleteErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setDeleting(false);
      }
    }
  }

  function exportErrMsg(err: unknown): string {
    if (isApiError(err) && err.status === 404) {
      return panelErrMsg(err, DEV_MSG.PIPE_EXPORT_NOT_FOUND);
    }
    if (isApiError(err) && err.status === 403) {
      return DEV_MSG.PIPE_IMPORT_EXPORT_FORBIDDEN;
    }
    return panelErrMsg(err, DEV_MSG.PIPE_EXPORT_ERROR);
  }

  function canExport(d: ApplicationDetail | null): boolean {
    return d != null && d.hidden !== true;
  }

  async function onExport(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current || !canExport(detail)) return;
    inflight.current = true;
    setBusy(true);
    setExporting(true);
    setActionError(null);
    setNotice(null);
    try {
      const exported = await exportPipelineApplication(idOrName);
      if (!isCurrentSelection(gen)) return;
      downloadXmlFile(exported.xml, exported.filename);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(exportErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setExporting(false);
      }
    }
  }

  async function onExportBundle(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || inflight.current || !canExport(detail)) return;
    inflight.current = true;
    setBusy(true);
    setExportingBundle(true);
    setActionError(null);
    setNotice(null);
    try {
      const exported = await exportPipelineBundle(idOrName);
      if (!isCurrentSelection(gen)) return;
      downloadBundleFile(exported.bytes, exported.filename);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setActionError(exportErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) {
        setBusy(false);
        setExportingBundle(false);
      }
    }
  }

  function handleStageLockConflict(err: unknown): void {
    if (isApiError(err) && err.status === 409) {
      setHeldLock(false);
      setLockInfo(null);
      setLockConflict({ locker: extractLockLocker(err) });
    }
  }

  async function onSaveHttpTank(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || httpInflight.current) return false;
    const inputs = resolveHttpTankSaveInputs(resourceName, httpUrl, httpAdapter);
    if (!inputs.ok) {
      setHttpError(inputs.error);
      setHttpNotice(null);
      return false;
    }
    httpInflight.current = true;
    setHttpBusy(true);
    setHttpError(null);
    setHttpNotice(null);
    const parsed = parseHttpTankEditorLines(httpHeadersText, httpParamsText);
    if (!parsed.ok) {
      setHttpError(parsed.error);
      if (isCurrentSelection(gen)) httpInflight.current = false;
      setHttpBusy(false);
      return false;
    }
    try {
      const saved = await putHttpBackendTank(idOrName, inputs.resource, {
        adapterType: inputs.adapterType,
        url: inputs.url,
        httpMethod,
        httpHeaders: parsed.httpHeaders,
        httpParams: parsed.httpParams,
        responsePath: responsePath.trim(),
      });
      if (!isCurrentSelection(gen)) return false;
      const next = resolveSavedHttpTankState(saved, { httpUrl, httpAdapter, httpMethod });
      setHttpUrl(next.httpUrl);
      setHttpAdapter(next.httpAdapter);
      setHttpMethod(next.httpMethod);
      setHttpHeadersText(next.httpHeadersText);
      setHttpParamsText(next.httpParamsText);
      setResponsePath(next.responsePath);
      setHttpNotice(DEV_MSG.PIPE_HTTP_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          ...next,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setHttpError(lifecycleErrMsg(err, DEV_MSG.PIPE_HTTP_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) httpInflight.current = false;
      if (isCurrentSelection(gen)) setHttpBusy(false);
    }
  }

  async function onSaveDatasourceBackend(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || dsInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setDsError(DEV_MSG.PIPE_DATASOURCE_RESOURCE_REQUIRED);
      setDsNotice(null);
      return false;
    }
    const id = dsId.trim();
    if (!id) {
      setDsError(DEV_MSG.PIPE_DATASOURCE_ID_REQUIRED);
      setDsNotice(null);
      return false;
    }
    dsInflight.current = true;
    setDsBusy(true);
    setDsError(null);
    setDsNotice(null);
    try {
      const saved = await putDatasourceBackend(idOrName, resource, {
        adapterType: "JDBC",
        datasourceId: id,
      });
      if (!isCurrentSelection(gen)) return false;
      if (saved.datasourceId) setDsId(saved.datasourceId);
      setDsNotice(
        saved.connectionMessage && saved.connectionMessage.trim()
          ? saved.connectionMessage
          : DEV_MSG.PIPE_DATASOURCE_SAVED,
      );
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          dsId: saved.datasourceId || dsId,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setDsError(lifecycleErrMsg(err, DEV_MSG.PIPE_DATASOURCE_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) dsInflight.current = false;
      if (isCurrentSelection(gen)) setDsBusy(false);
    }
  }

  async function onTestDatasourceBackend(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || dsInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setDsError(DEV_MSG.PIPE_DATASOURCE_RESOURCE_REQUIRED);
      setDsNotice(null);
      return;
    }
    const id = dsId.trim();
    if (!id) {
      setDsError(DEV_MSG.PIPE_DATASOURCE_ID_REQUIRED);
      setDsNotice(null);
      return;
    }
    dsInflight.current = true;
    setDsBusy(true);
    setDsError(null);
    setDsNotice(null);
    try {
      const outcome = await testDatasourceBackendConnection(idOrName, resource, {
        adapterType: "JDBC",
        datasourceId: id,
      });
      if (!isCurrentSelection(gen)) return;
      const message =
        outcome.connectionMessage && outcome.connectionMessage.trim()
          ? outcome.connectionMessage
          : outcome.connectionOk
            ? DEV_MSG.PIPE_DATASOURCE_TEST_OK
            : DEV_MSG.PIPE_DATASOURCE_TEST_FAILED;
      if (outcome.connectionOk) {
        setDsNotice(message);
      } else {
        setDsError(message);
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setDsError(lifecycleErrMsg(err, DEV_MSG.PIPE_DATASOURCE_TEST_FAILED));
    } finally {
      if (isCurrentSelection(gen)) dsInflight.current = false;
      if (isCurrentSelection(gen)) setDsBusy(false);
    }
  }

  async function onDeleteDatasourceBackend(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || dsInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setDsError(DEV_MSG.PIPE_DATASOURCE_RESOURCE_REQUIRED);
      setDsNotice(null);
      return;
    }
    dsInflight.current = true;
    setDsBusy(true);
    setDsError(null);
    setDsNotice(null);
    try {
      const removed = await deleteDatasourceBackend(idOrName, resource);
      if (!isCurrentSelection(gen)) return;
      setDsId("");
      setDsNotice(
        removed.connectionMessage && removed.connectionMessage.trim()
          ? removed.connectionMessage
          : DEV_MSG.PIPE_DATASOURCE_DELETED,
      );
      try {
        const nextIr = await getPipelineIr(idOrName);
        if (isCurrentSelection(gen)) setIr(nextIr);
      } catch {
        // delete succeeded; IR refresh is best-effort
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setDsError(lifecycleErrMsg(err, DEV_MSG.PIPE_DATASOURCE_DELETE_ERROR));
    } finally {
      if (isCurrentSelection(gen)) dsInflight.current = false;
      if (isCurrentSelection(gen)) setDsBusy(false);
    }
  }

  async function onSaveSqlBackendTank(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || sqlInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setSqlError(DEV_MSG.PIPE_SQL_TANK_RESOURCE_REQUIRED);
      setSqlNotice(null);
      return false;
    }
    const payload = buildSqlBackendTankSavePayload(sqlTables, sqlJoins);
    if (!payload.ok) {
      setSqlError(payload.error);
      setSqlNotice(null);
      return false;
    }
    const { tables, joins } = payload;
    sqlInflight.current = true;
    setSqlBusy(true);
    setSqlError(null);
    setSqlNotice(null);
    try {
      // datasourceId and adapterType are owned by the JDBC datasource backend
      // section; omitting both here preserves the stored binding (fresh tanks
      // default to SQL server-side) instead of clobbering JDBC back to SQL.
      const saved = await putSqlBackendTank(idOrName, resource, {
        tables,
        joins,
      });
      if (!isCurrentSelection(gen)) return false;
      const nextTables = savedSqlTableRows(saved);
      const nextJoins = savedSqlJoinRows(saved);
      setSqlTables(nextTables.map((r) => ({ ...r })));
      setSqlJoins(nextJoins.map((r) => ({ ...r })));
      setSqlNotice(DEV_MSG.PIPE_SQL_TANK_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          sqlTables: nextTables.map((r) => ({ ...r })),
          sqlJoins: nextJoins.map((r) => ({ ...r })),
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      // A 409 naming the HTTP backend tank is save validation, not a lost edit
      // lock: keep holding the lock so the user can fix and retry. Only real
      // lock conflicts (locker-attributed 409s) release it.
      if (!isCurrentSelection(gen)) return false;
      if (!isSqlHttpTankConflict(err)) {
        handleStageLockConflict(err);
      }
      setSqlError(lifecycleErrMsg(err, DEV_MSG.PIPE_SQL_TANK_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) sqlInflight.current = false;
      if (isCurrentSelection(gen)) setSqlBusy(false);
    }
  }

  async function onSaveSelector(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || selectorInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setSelectorError(DEV_MSG.PIPE_SELECTOR_RESOURCE_REQUIRED);
      setSelectorNotice(null);
      return false;
    }
    selectorInflight.current = true;
    setSelectorBusy(true);
    setSelectorError(null);
    setSelectorNotice(null);
    try {
      // Partial update (REST contract): send only fields changed since the
      // draft snapshot so an untouched stored value (e.g. a classic-imported
      // native statement) is never revalidated or rewritten.
      const snap = draftSnapshotRef.current;
      const native = selectorNative.trim();
      const body: PipelineSelector = {};
      if (snap == null || native !== snap.selectorNative) {
        body.nativeStatement = native;
      }
      if (snap == null || selectorUnique !== snap.selectorUnique) {
        body.unique = selectorUnique;
      }
      if (Object.keys(body).length === 0) {
        return true;
      }
      const saved = await putSelector(idOrName, resource, body);
      if (!isCurrentSelection(gen)) return false;
      setSelectorNative(saved.nativeStatement?.trim() || "");
      setSelectorUnique(saved.unique === true);
      setSelectorNotice(DEV_MSG.PIPE_SELECTOR_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          selectorNative: saved.nativeStatement?.trim() || "",
          selectorUnique: saved.unique === true,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setSelectorError(lifecycleErrMsg(err, DEV_MSG.PIPE_SELECTOR_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) selectorInflight.current = false;
      if (isCurrentSelection(gen)) setSelectorBusy(false);
    }
  }

  async function onSavePageTank(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || pageTankInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setPageTankError(DEV_MSG.PIPE_PAGE_TANK_RESOURCE_REQUIRED);
      setPageTankNotice(null);
      return false;
    }
    pageTankInflight.current = true;
    setPageTankBusy(true);
    setPageTankError(null);
    setPageTankNotice(null);
    try {
      // Partial update (REST contract): send only changed fields. A classic
      // import stores an opaque `file:name.dtd` schema source that the strict
      // authoring validation rejects, so editing only the action field must
      // not resend it.
      const body = buildPageTankSaveBody(draftSnapshotRef.current, {
        schema: pageTankSchema.trim(),
        actionField: pageTankActionField.trim(),
        jsonSchema: pageTankJsonSchema.trim(),
        jsonSchemaRef: pageTankJsonSchemaRef.trim(),
        jsonSchemaEnabled: pageTankJsonSchemaEnabled,
      });
      if (Object.keys(body).length === 0) {
        return true;
      }
      const saved = await putPageTank(idOrName, resource, body);
      if (!isCurrentSelection(gen)) return false;
      const savedState = resolveSavedPageTankState(saved);
      setPageTankSchema(savedState.schema);
      setPageTankActionField(savedState.actionField);
      setPageTankJsonSchema(savedState.jsonSchema);
      setPageTankJsonSchemaRef(savedState.jsonSchemaRef);
      setPageTankJsonSchemaEnabled(savedState.jsonSchemaEnabled);
      setPageTankNotice(DEV_MSG.PIPE_PAGE_TANK_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          pageTankSchema: savedState.schema,
          pageTankActionField: savedState.actionField,
          pageTankJsonSchema: savedState.jsonSchema,
          pageTankJsonSchemaRef: savedState.jsonSchemaRef,
          pageTankJsonSchemaEnabled: savedState.jsonSchemaEnabled,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setPageTankError(lifecycleErrMsg(err, DEV_MSG.PIPE_PAGE_TANK_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) pageTankInflight.current = false;
      if (isCurrentSelection(gen)) setPageTankBusy(false);
    }
  }

  async function onSaveWebhookHooks(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || webhookInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setWebhookError(DEV_MSG.PIPE_WEBHOOK_RESOURCE_REQUIRED);
      setWebhookNotice(null);
      return false;
    }
    const preUrl = webhookPreUrl.trim();
    const postUrl = webhookPostUrl.trim();
    if (!preUrl && !postUrl) {
      setWebhookError(DEV_MSG.PIPE_WEBHOOK_URL_REQUIRED);
      setWebhookNotice(null);
      return false;
    }
    webhookInflight.current = true;
    setWebhookBusy(true);
    setWebhookError(null);
    setWebhookNotice(null);
    try {
      const saved = await putWebhookHooks(idOrName, resource, {
        preUrl: preUrl || undefined,
        postUrl: postUrl || undefined,
        httpMethod: "POST",
      });
      if (!isCurrentSelection(gen)) return false;
      setWebhookPreUrl(saved.preUrl ?? "");
      setWebhookPostUrl(saved.postUrl ?? "");
      setWebhookNotice(DEV_MSG.PIPE_WEBHOOK_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          webhookPreUrl: saved.preUrl ?? "",
          webhookPostUrl: saved.postUrl ?? "",
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setWebhookError(lifecycleErrMsg(err, DEV_MSG.PIPE_WEBHOOK_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) webhookInflight.current = false;
      if (isCurrentSelection(gen)) setWebhookBusy(false);
    }
  }

  async function onSaveHooks(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || hooksInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setHooksError(DEV_MSG.PIPE_HOOKS_RESOURCE_REQUIRED);
      setHooksNotice(null);
      return false;
    }
    const draft: PipelineHooksDraft = { pre: hooksPre, post: hooksPost };
    const invalid = clientHooksError(draft);
    if (invalid) {
      setHooksError(invalid);
      setHooksNotice(null);
      return false;
    }
    hooksInflight.current = true;
    setHooksBusy(true);
    setHooksError(null);
    setHooksNotice(null);
    try {
      const saved = await putHooks(idOrName, resource, hooksWireFromDraft(draft));
      if (!isCurrentSelection(gen)) return false;
      const savedDraft = hooksDraftFromWire(saved);
      setHooksPre(savedDraft.pre);
      setHooksPost(savedDraft.post);
      setHooksNotice(DEV_MSG.PIPE_HOOKS_SAVED);
      if (draftSnapshotRef.current) {
        const snapshotDraft = cloneHooksDraft(savedDraft);
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          hooksPre: snapshotDraft.pre,
          hooksPost: snapshotDraft.post,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setHooksError(lifecycleErrMsg(err, DEV_MSG.PIPE_HOOKS_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) hooksInflight.current = false;
      if (isCurrentSelection(gen)) setHooksBusy(false);
    }
  }

  async function onSaveFilterGroup(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || filterInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setFilterError(DEV_MSG.PIPE_FILTER_RESOURCE_REQUIRED);
      setFilterNotice(null);
      return false;
    }
    let invalid: string | null;
    try {
      invalid = clientFilterGroupError(filterGroup);
    } catch {
      // Malformed editor state must surface as an error, never a silent no-op (#8424).
      setFilterError(DEV_MSG.PIPE_FILTER_SAVE_ERROR);
      setFilterNotice(null);
      return false;
    }
    if (invalid) {
      setFilterError(invalid);
      setFilterNotice(null);
      return false;
    }
    filterInflight.current = true;
    setFilterBusy(true);
    setFilterError(null);
    setFilterNotice(null);
    let savedOk = false;
    try {
      const saved = await putFilterGroup(idOrName, resource, filterGroup);
      if (!isCurrentSelection(gen)) return false;
      setFilterGroup(saved);
      setFilterNotice(DEV_MSG.PIPE_FILTER_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          filterGroup: JSON.parse(JSON.stringify(saved)) as PipelineFilterGroup,
        };
      }
      savedOk = true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setFilterError(lifecycleErrMsg(err, DEV_MSG.PIPE_FILTER_SAVE_ERROR));
      return false;
    } finally {
      // Release the inflight guard as soon as the persist settles (#8424): the
      // best-effort IR refresh below must never block a subsequent save in the
      // same editor session if the refresh is slow or never settles.
      if (isCurrentSelection(gen)) filterInflight.current = false;
      if (isCurrentSelection(gen)) setFilterBusy(false);
    }
    if (savedOk && !options?.skipIrRefresh) {
      const seq = ++irRefreshSeqRef.current;
      try {
        const nextIr = await getPipelineIr(idOrName);
        if (isCurrentSelection(gen) && seq === irRefreshSeqRef.current) setIr(nextIr);
      } catch {
        // persist succeeded; IR refresh is best-effort
      }
    }
    return savedOk;
  }

  function updateMapperRow(
    index: number,
    patch: Partial<PipelineMapperEntry>,
  ): void {
    setMapperRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function moveMapperRow(index: number, delta: -1 | 1): void {
    setMapperRows((rows) => {
      const target = index + delta;
      if (target < 0 || target >= rows.length) return rows;
      const next = rows.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function updateSqlTableRow(index: number, patch: Partial<PipelineSqlBackendTable>): void {
    setSqlTables((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function updateSqlJoinRow(index: number, patch: Partial<PipelineSqlBackendJoin>): void {
    setSqlJoins((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  async function onSaveMapper(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || mapperInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setMapperError(DEV_MSG.PIPE_MAPPER_RESOURCE_REQUIRED);
      setMapperNotice(null);
      return false;
    }
    const invalid = clientMapperRowError(mapperRows);
    if (invalid) {
      setMapperError(invalid);
      setMapperNotice(null);
      return false;
    }
    mapperInflight.current = true;
    setMapperBusy(true);
    setMapperError(null);
    setMapperNotice(null);
    let savedOk = false;
    try {
      const saved = await putMapper(
        idOrName,
        resource,
        buildMapperSaveBody(mapperRows, mapperAllowEmpty),
      );
      if (!isCurrentSelection(gen)) return false;
      const savedRows = savedMapperRows(saved);
      setMapperRows(savedRows);
      setMapperAllowEmpty(saved.allowEmptyDocReturn === true);
      setMapperNotice(DEV_MSG.PIPE_MAPPER_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          mapperRows: savedRows.map((r) => ({ ...r })),
          mapperAllowEmpty: saved.allowEmptyDocReturn === true,
        };
      }
      savedOk = true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setMapperError(lifecycleErrMsg(err, DEV_MSG.PIPE_MAPPER_SAVE_ERROR));
      return false;
    } finally {
      // Release the inflight guard as soon as the persist settles (#8424 pattern):
      // the best-effort IR refresh below must not block a subsequent save.
      if (isCurrentSelection(gen)) mapperInflight.current = false;
      if (isCurrentSelection(gen)) setMapperBusy(false);
    }
    if (savedOk && !options?.skipIrRefresh) {
      await refreshIrSilently(undefined, gen);
    }
    return savedOk;
  }

  /** MAP-06 "Guess": preview name-similarity mappings into the editor (not persisted). */
  async function onGuessMapper(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || mapperGuessInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setMapperError(DEV_MSG.PIPE_MAPPER_RESOURCE_REQUIRED);
      setMapperNotice(null);
      return;
    }
    const documentFields = parseGuessDocumentFields(guessDocFields);
    mapperGuessInflight.current = true;
    setMapperGuessBusy(true);
    setMapperError(null);
    setMapperNotice(null);
    try {
      const guessed = await guessPipelineMapper(detail.name || idOrName, resource, {
        ...(documentFields.length > 0 ? { documentFields } : {}),
      });
      if (!isCurrentSelection(gen)) return;
      setMapperRows(savedMapperRows(guessed));
      const count = (guessed.mappings || []).length;
      setMapperNotice(`${DEV_MSG.PIPE_MAPPER_GUESS_DONE} (${count})`);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setMapperError(panelErrMsg(err, DEV_MSG.PIPE_MAPPER_GUESS_ERROR));
    } finally {
      if (isCurrentSelection(gen)) mapperGuessInflight.current = false;
      if (isCurrentSelection(gen)) setMapperGuessBusy(false);
    }
  }

  async function onSaveUpdater(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || updaterInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setUpdaterError(DEV_MSG.PIPE_UPDATER_RESOURCE_REQUIRED);
      setUpdaterNotice(null);
      return false;
    }
    const parsedKeys = resolveUpdaterKeyColumns(updaterKeyColumns);
    if (!parsedKeys.ok) {
      setUpdaterError(parsedKeys.error);
      setUpdaterNotice(null);
      return false;
    }
    updaterInflight.current = true;
    setUpdaterBusy(true);
    setUpdaterError(null);
    setUpdaterNotice(null);
    try {
      const keyColumns = parsedKeys.keyColumns;
      const saved: PipelineUpdater = await putUpdater(idOrName, resource, {
        allowInsert: updaterInsert,
        allowUpdate: updaterUpdate,
        allowDelete: updaterDelete,
        keyColumns,
      });
      if (!isCurrentSelection(gen)) return false;
      const savedKeysText = jacksonSingularAsStringList(saved.keyColumns).join(", ");
      setUpdaterInsert(saved.allowInsert === true);
      setUpdaterUpdate(saved.allowUpdate === true);
      setUpdaterDelete(saved.allowDelete === true);
      setUpdaterKeyColumns(savedKeysText);
      setUpdaterNotice(DEV_MSG.PIPE_UPDATER_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          updaterInsert: saved.allowInsert === true,
          updaterUpdate: saved.allowUpdate === true,
          updaterDelete: saved.allowDelete === true,
          updaterKeyColumns: savedKeysText,
        };
      }
      if (!options?.skipIrRefresh) {
        await refreshIrSilently(undefined, gen);
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setUpdaterError(lifecycleErrMsg(err, DEV_MSG.PIPE_UPDATER_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) updaterInflight.current = false;
      if (isCurrentSelection(gen)) setUpdaterBusy(false);
    }
  }

  async function onSaveTransactionMode(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || txInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setTxError(DEV_MSG.PIPE_TX_SCOPE_RESOURCE_REQUIRED);
      setTxNotice(null);
      return false;
    }
    txInflight.current = true;
    setTxBusy(true);
    setTxError(null);
    setTxNotice(null);
    try {
      const saved: PipelineTransactionMode = await putTransactionMode(idOrName, resource, {
        mode: txMode,
      });
      if (!isCurrentSelection(gen)) return false;
      if (typeof saved.mode === "string" && saved.mode.trim() !== "") {
        setTxMode(saved.mode.trim().toLowerCase());
      }
      setTxNotice(DEV_MSG.PIPE_TX_SCOPE_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          txMode:
            typeof saved.mode === "string" && saved.mode.trim() !== ""
              ? saved.mode.trim().toLowerCase()
              : txMode,
        };
      }
      if (!options?.skipIrRefresh) {
        await refreshIrSilently(undefined, gen);
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setTxError(lifecycleErrMsg(err, DEV_MSG.PIPE_TX_SCOPE_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) txInflight.current = false;
      if (isCurrentSelection(gen)) setTxBusy(false);
    }
  }

  async function onSaveMetadata(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || metaBusy) return;
    setMetaBusy(true);
    setMetaError(null);
    setMetaNotice(null);
    try {
      const saved = await updatePipelineApplicationMetadata(idOrName, {
        description: metaDescription,
        requestRoot: metaRequestRoot.trim() || null,
      });
      if (!isCurrentSelection(gen)) return;
      setDetail(saved);
      setMetaDescription(saved.description || "");
      if (saved.appRoot) setMetaRequestRoot(saved.appRoot);
      setMetaNotice(DEV_MSG.PIPE_META_SAVED);
      try {
        const nextIr = await getPipelineIr(idOrName);
        if (isCurrentSelection(gen)) setIr(nextIr);
      } catch {
        // Metadata persisted; IR refresh is best-effort (peer binary-save pattern).
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      handleStageLockConflict(err);
      setMetaError(lifecycleErrMsg(err, DEV_MSG.PIPE_META_SAVE_ERROR));
    } finally {
      if (isCurrentSelection(gen)) setMetaBusy(false);
    }
  }

  async function onPromoteToNativeIr(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || promoteBusy) return;
    setPromoteBusy(true);
    setPromoteError(null);
    setPromoteNotice(null);
    try {
      const promoted = await promotePipelineToNativeIr(idOrName);
      if (!isCurrentSelection(gen)) return;
      setIr(promoted);
      setPromoteNotice(DEV_MSG.PIPE_IR_PROMOTED);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setPromoteError(
        isApiError(err) && err.status === 409
          ? DEV_MSG.PIPE_IR_PROMOTE_EXISTS
          : lifecycleErrMsg(err, DEV_MSG.PIPE_IR_PROMOTE_ERROR),
      );
    } finally {
      if (isCurrentSelection(gen)) setPromoteBusy(false);
    }
  }

  async function onSaveBinaryResource(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || binaryInflight.current) return false;
    const resource = resourceName.trim();
    if (!resource) {
      setBinaryError(DEV_MSG.PIPE_BINARY_RESOURCE_REQUIRED);
      setBinaryNotice(null);
      return false;
    }
    const path = binaryPath.trim();
    const sqlTable = binarySqlTable.trim();
    const sqlBlobColumn = binarySqlBlobColumn.trim();
    const sqlKeyColumn = binarySqlKeyColumn.trim();
    const sqlKeyParam = binarySqlKeyParam.trim();
    const sqlValues = [sqlTable, sqlBlobColumn, sqlKeyColumn, sqlKeyParam];
    const hasSqlBinding = sqlValues.every((v) => v.length > 0);
    const validationError = binarySaveValidationError(path, sqlValues);
    if (validationError === "sql-required") {
      setBinaryError(DEV_MSG.PIPE_BINARY_SQL_REQUIRED);
      setBinaryNotice(null);
      return false;
    }
    if (validationError === "path-required") {
      setBinaryError(DEV_MSG.PIPE_BINARY_PATH_REQUIRED);
      setBinaryNotice(null);
      return false;
    }
    binaryInflight.current = true;
    setBinaryBusy(true);
    setBinaryError(null);
    setBinaryNotice(null);
    try {
      const saved = await putBinaryResource(
        idOrName,
        resource,
        buildBinarySaveBody({
          path,
          contentType: binaryContentType,
          sqlTable,
          sqlBlobColumn,
          sqlKeyColumn,
          sqlKeyParam,
          hasSqlBinding,
          contentDisposition: binaryDisposition,
          filename: binaryFilename,
        }),
      );
      if (!isCurrentSelection(gen)) return false;
      const savedState = resolveSavedBinaryState(saved, {
        path: binaryPath,
        contentType: binaryContentType,
        sqlTable: binarySqlTable,
        sqlBlobColumn: binarySqlBlobColumn,
        sqlKeyColumn: binarySqlKeyColumn,
        sqlKeyParam: binarySqlKeyParam,
        contentDisposition: binaryDisposition,
        filename: binaryFilename,
      });
      applySavedBinaryField(savedState.applied.path, setBinaryPath);
      applySavedBinaryField(savedState.applied.contentType, setBinaryContentType);
      applySavedBinaryField(savedState.applied.sqlTable, setBinarySqlTable);
      applySavedBinaryField(savedState.applied.sqlBlobColumn, setBinarySqlBlobColumn);
      applySavedBinaryField(savedState.applied.sqlKeyColumn, setBinarySqlKeyColumn);
      applySavedBinaryField(savedState.applied.sqlKeyParam, setBinarySqlKeyParam);
      applySavedBinaryField(savedState.applied.contentDisposition, setBinaryDisposition);
      applySavedBinaryField(savedState.applied.filename, setBinaryFilename);
      setBinaryNotice(DEV_MSG.PIPE_BINARY_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          binaryPath: savedState.snapshot.path,
          binaryContentType: savedState.snapshot.contentType,
          binarySqlTable: savedState.snapshot.sqlTable,
          binarySqlBlobColumn: savedState.snapshot.sqlBlobColumn,
          binarySqlKeyColumn: savedState.snapshot.sqlKeyColumn,
          binarySqlKeyParam: savedState.snapshot.sqlKeyParam,
          binaryDisposition: savedState.snapshot.contentDisposition,
          binaryFilename: savedState.snapshot.filename,
        };
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setBinaryError(lifecycleErrMsg(err, DEV_MSG.PIPE_BINARY_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) binaryInflight.current = false;
      if (isCurrentSelection(gen)) setBinaryBusy(false);
    }
  }

  async function onRetrieveBinary(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || binaryInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setBinaryError(DEV_MSG.PIPE_BINARY_RESOURCE_REQUIRED);
      setBinaryNotice(null);
      setBinaryPreview(null);
      setBinaryBytes(null);
      return;
    }
    binaryInflight.current = true;
    setBinaryBusy(true);
    setBinaryError(null);
    try {
      const payload = await retrieveBinaryResource(idOrName, resource);
      if (!isCurrentSelection(gen)) return;
      setBinaryBytes(payload.bytes);
      setBinaryRetrievedFilename(payload.filename || null);
      setBinaryPreviewType(payload.contentType);
      setBinaryPreview(decodeBinaryPreview(payload.bytes));
      if (payload.contentType) setBinaryContentType(payload.contentType.split(";")[0].trim());
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setBinaryPreview(null);
      setBinaryBytes(null);
      setBinaryError(lifecycleErrMsg(err, DEV_MSG.PIPE_BINARY_RETRIEVE_ERROR));
    } finally {
      if (isCurrentSelection(gen)) binaryInflight.current = false;
      if (isCurrentSelection(gen)) setBinaryBusy(false);
    }
  }

  function onDownloadBinary(): void {
    if (!binaryBytes || binaryBytes.length === 0) return;
    const type = binaryPreviewType || "application/octet-stream";
    const ab = new ArrayBuffer(binaryBytes.byteLength);
    new Uint8Array(ab).set(binaryBytes);
    const blob = new Blob([ab], { type });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download =
      binaryRetrievedFilename || binaryFilename.trim() || "pipeline-binary-fixture.bin";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }

  /**
   * Best-effort IR refresh after a successful persist; never fails the save.
   * The caller passes its captured selection generation (#8568) so a refresh
   * started by a handler for the previous application is dropped when it
   * settles after a switch, instead of replacing the new application's IR.
   */
  async function refreshIrSilently(
    options?: { suppressSync?: boolean },
    selectionGen?: number,
  ): Promise<void> {
    const gen = selectionGen ?? selectionGenRef.current;
    const seq = ++irRefreshSeqRef.current;
    try {
      const nextIr = await getPipelineIr(idOrName);
      // A later save may have started a newer refresh while this one was in
      // flight; only the newest response may replace IR state.
      if (isCurrentSelection(gen) && seq === irRefreshSeqRef.current) {
        if (options?.suppressSync) {
          suppressIrSyncForRef.current = nextIr;
        }
        setIr(nextIr);
      }
    } catch {
      // persist succeeded; IR refresh is best-effort
    }
  }

  function applySavedResultPage(saved: PipelineResultPage): void {
    if (saved.stylesheetUri) setResultPageUri(saved.stylesheetUri);
    if (saved.requestExtension) setResultPageExtension(saved.requestExtension);
    if (saved.mimeType) setResultPageMime(saved.mimeType);
  }

  async function onSaveResultPage(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || resultPageInflight.current) return false;
    const inputs = resolveResultPageSaveInputs(resourceName, resultPageUri);
    if (!inputs.ok) {
      setResultPageError(inputs.error);
      setResultPageNotice(null);
      return false;
    }
    resultPageInflight.current = true;
    setResultPageBusy(true);
    setResultPageError(null);
    setResultPageNotice(null);
    try {
      const saved = await putResultPage(idOrName, inputs.resource, {
        stylesheetUri: inputs.stylesheetUri,
        requestExtension: resultPageExtension.trim() || ".html",
        mimeType: resultPageMime.trim() || "text/html",
        presentation: "html",
      });
      if (!isCurrentSelection(gen)) return false;
      applySavedResultPage(saved);
      setResultPageNotice(DEV_MSG.PIPE_RESULT_PAGE_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          resultPageUri: saved.stylesheetUri || resultPageUri,
          resultPageExtension: saved.requestExtension || resultPageExtension,
          resultPageMime: saved.mimeType || resultPageMime,
        };
      }
      if (!options?.skipIrRefresh) {
        await refreshIrSilently(undefined, gen);
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setResultPageError(lifecycleErrMsg(err, DEV_MSG.PIPE_RESULT_PAGE_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) resultPageInflight.current = false;
      if (isCurrentSelection(gen)) setResultPageBusy(false);
    }
  }

  async function onClearResultPage(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || resultPageInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setResultPageError(DEV_MSG.PIPE_RESULT_PAGE_RESOURCE_REQUIRED);
      setResultPageNotice(null);
      return;
    }
    resultPageInflight.current = true;
    setResultPageBusy(true);
    setResultPageError(null);
    setResultPageNotice(null);
    try {
      await putResultPage(idOrName, resource, { presentation: "none" });
      if (!isCurrentSelection(gen)) return;
      setResultPageNotice(DEV_MSG.PIPE_RESULT_PAGE_CLEARED);
      try {
        const nextIr = await getPipelineIr(idOrName);
        if (isCurrentSelection(gen)) setIr(nextIr);
      } catch {
        // persist succeeded; IR refresh is best-effort
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setResultPageError(lifecycleErrMsg(err, DEV_MSG.PIPE_RESULT_PAGE_SAVE_ERROR));
    } finally {
      if (isCurrentSelection(gen)) resultPageInflight.current = false;
      if (isCurrentSelection(gen)) setResultPageBusy(false);
    }
  }

  async function refreshLastTrace(selectionGen?: number): Promise<void> {
    const gen = selectionGen ?? selectionGenRef.current;
    try {
      const trace = await getLastTrace(idOrName);
      if (!isCurrentSelection(gen)) return;
      setLastTrace(trace);
      setLastTraceError(null);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      if (isApiError(err) && err.status === 404) {
        setLastTrace(null);
        setLastTraceError(null);
        return;
      }
      setLastTrace(null);
      setLastTraceError(lifecycleErrMsg(err, DEV_MSG.PIPE_TRACING_LAST_ERROR));
    }
  }

  async function onSaveTracing(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || tracingInflight.current) return false;
    tracingInflight.current = true;
    setTracingBusy(true);
    setTracingError(null);
    setTracingNotice(null);
    try {
      const saved = await putTracing(idOrName, { enabled: tracingEnabled });
      if (!isCurrentSelection(gen)) return false;
      setTracingEnabled(saved.enabled === true);
      setTracingNotice(DEV_MSG.PIPE_TRACING_SAVED);
      if (draftSnapshotRef.current) {
        draftSnapshotRef.current = {
          ...draftSnapshotRef.current,
          tracingEnabled: saved.enabled === true,
        };
      }
      if (saved.enabled !== true) {
        setLastTrace(null);
      }
      if (!options?.skipIrRefresh) {
        try {
          const nextIr = await getPipelineIr(idOrName);
          if (isCurrentSelection(gen)) setIr(nextIr);
        } catch {
          // persist succeeded; IR refresh is best-effort
        }
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      handleStageLockConflict(err);
      setTracingError(lifecycleErrMsg(err, DEV_MSG.PIPE_TRACING_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) tracingInflight.current = false;
      if (isCurrentSelection(gen)) setTracingBusy(false);
    }
  }

  function applySecuritySettingsToState(
    settings: PipelineSecuritySettings | null | undefined,
  ): void {
    setSecurityAcl(securityAclDraftsFromSettings(settings));
    const merge = (settings?.aclMultiMembership || "").trim();
    setSecurityMerge(ACL_MERGE_VALUES.includes(merge) ? merge : "");
    setSecurityEncryptorRequired(settings?.encryptorRequired === true);
    setSecurityEncryptorKeyStrength(
      settings?.encryptorKeyStrength != null ? String(settings.encryptorKeyStrength) : "40",
    );
    setSecurityNotifierServer((settings?.notifierServer || "").trim());
    setSecurityNotifierFrom((settings?.notifierFrom || "").trim());
    setSecurityRecipients(securityRecipientDraftsFromSettings(settings));
  }

  function updateSecurityAcl(index: number, patch: Partial<SecurityAclDraft>): void {
    setSecurityAcl((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  function toggleSecurityAclBit(index: number, bit: number): void {
    setSecurityAcl((rows) =>
      rows.map((row, i) =>
        i === index ? { ...row, accessLevel: (row.accessLevel ^ bit) & 0xff } : row,
      ),
    );
  }

  function addSecurityAcl(): void {
    setSecurityAcl((rows) => [...rows, { name: "", type: "ROLE", accessLevel: ACL_QUERY }]);
  }

  function removeSecurityAcl(index: number): void {
    setSecurityAcl((rows) => rows.filter((_, i) => i !== index));
  }

  function updateSecurityRecipient(
    index: number,
    patch: Partial<SecurityRecipientDraft>,
  ): void {
    setSecurityRecipients((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  function addSecurityRecipient(): void {
    setSecurityRecipients((rows) => [...rows, { name: "", sendEnabled: true }]);
  }

  function removeSecurityRecipient(index: number): void {
    setSecurityRecipients((rows) => rows.filter((_, i) => i !== index));
  }

  async function refreshIrAfterSecuritySave(selectionGen?: number): Promise<void> {
    const gen = selectionGen ?? selectionGenRef.current;
    try {
      const nextIr = await getPipelineIr(idOrName);
      if (isCurrentSelection(gen)) setIr(nextIr);
    } catch {
      // persist succeeded; IR refresh is best-effort
    }
  }

  async function onSaveSecurity(options?: { skipIrRefresh?: boolean }): Promise<boolean> {
    const gen = selectionGenRef.current;
    if (!detail || securityInflight.current) return false;
    const built = buildSecuritySaveBody({
      acl: securityAcl,
      recipients: securityRecipients,
      merge: securityMerge,
      encryptorRequired: securityEncryptorRequired,
      encryptorKeyStrength: securityEncryptorKeyStrength,
      notifierServer: securityNotifierServer,
      notifierFrom: securityNotifierFrom,
    });
    if ("error" in built) {
      setSecuritySaveError(built.error);
      setSecurityNotice(null);
      return false;
    }
    securityInflight.current = true;
    setSecurityBusy(true);
    setSecuritySaveError(null);
    setSecurityNotice(null);
    try {
      const saved = await putSecurity(idOrName, built.body);
      if (!isCurrentSelection(gen)) return false;
      applySecuritySettingsToState(saved);
      setSecurityNotice(DEV_MSG.PIPE_SECURITY_SAVED);
      if (!options?.skipIrRefresh) {
        await refreshIrAfterSecuritySave(gen);
      }
      return true;
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return false;
      setSecuritySaveError(securityErrMsg(err, DEV_MSG.PIPE_SECURITY_SAVE_ERROR));
      return false;
    } finally {
      if (isCurrentSelection(gen)) securityInflight.current = false;
      if (isCurrentSelection(gen)) setSecurityBusy(false);
    }
  }

  async function onCheckHttpTarget(): Promise<void> {
    const gen = selectionGenRef.current;
    if (httpDiagBusy) return;
    const target = httpTarget.trim();
    if (!target) return;
    const seq = ++httpDiagCheckSeqRef.current;
    setHttpDiagBusy(true);
    setHttpDiagError(null);
    try {
      const diag = await getHttpDiagnostics(target);
      // Discard stale responses: the panel stays mounted across app switches, so a late
      // verdict for the previous application's target must never render under the new one (#8550).
      if (!isCurrentSelection(gen) || seq !== httpDiagCheckSeqRef.current) return;
      setHttpDiagnostics(diag);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen) || seq !== httpDiagCheckSeqRef.current) return;
      setHttpDiagError(securityErrMsg(err, DEV_MSG.PIPE_HTTP_ALLOWLIST_ERROR));
    } finally {
      if (isCurrentSelection(gen) && seq === httpDiagCheckSeqRef.current) {
        setHttpDiagBusy(false);
      }
    }
  }

  async function onTestNotifier(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || notifierTestBusy) return;
    const seq = ++notifierTestSeqRef.current;
    setNotifierTestBusy(true);
    setNotifierTestError(null);
    setNotifierTestResult(null);
    try {
      const result = await testNotifier(idOrName);
      // Discard stale responses: the panel stays mounted across app switches, so a late
      // result for the previous application must never render under the new one (#8550).
      if (!isCurrentSelection(gen) || seq !== notifierTestSeqRef.current) return;
      setNotifierTestResult(result);
    } catch (err: unknown) {
      if (!isCurrentSelection(gen) || seq !== notifierTestSeqRef.current) return;
      setNotifierTestError(securityErrMsg(err, DEV_MSG.PIPE_HTTP_ALLOWLIST_ERROR));
    } finally {
      if (isCurrentSelection(gen) && seq === notifierTestSeqRef.current) {
        setNotifierTestBusy(false);
      }
    }
  }

  async function onInvoke(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || invokeInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setInvokeError(DEV_MSG.PIPE_INVOKE_RESOURCE_REQUIRED);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      return;
    }
    const parsed = parseExecuteBody(invokeBody);
    if (!parsed.ok) {
      setInvokeError(parsed.message);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      return;
    }
    invokeInflight.current = true;
    setInvokeBusy(true);
    setInvokeError(null);
    setInvokeResult(null);
    setInvokePaging(null);
    setInvokeHtml(null);
    setInvokeXml(null);
    try {
      const result = await executeResource(idOrName, resource, parsed.body);
      if (!isCurrentSelection(gen)) return;
      setInvokeResult(formatExecuteResult(result));
      setInvokePaging(result.paging ?? null);
      setInvokeHtml(result.html?.trim() ? result.html : null);
      setInvokeXml(result.xml?.trim() ? result.xml : null);
      if (tracingEnabled) {
        await refreshLastTrace(gen);
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setInvokeError(invokeErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) invokeInflight.current = false;
      if (isCurrentSelection(gen)) setInvokeBusy(false);
    }
  }

  async function runInvoke(
    extras: Pick<PipelineExecuteRequest, "requestExtension" | "accept">,
  ): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || invokeInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setInvokeError(DEV_MSG.PIPE_INVOKE_RESOURCE_REQUIRED);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      return;
    }
    const parsed = parseExecuteBody(invokeBody);
    if (!parsed.ok) {
      setInvokeError(parsed.message);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      return;
    }
    invokeInflight.current = true;
    setInvokeBusy(true);
    setInvokeError(null);
    setInvokeResult(null);
    setInvokePaging(null);
    setInvokeHtml(null);
    setInvokeXml(null);
    try {
      const result = await executeResource(idOrName, resource, {
        ...parsed.body,
        ...extras,
      });
      if (!isCurrentSelection(gen)) return;
      setInvokeResult(formatExecuteResult(result));
      setInvokePaging(result.paging ?? null);
      setInvokeHtml(result.html?.trim() ? result.html : null);
      setInvokeXml(result.xml?.trim() ? result.xml : null);
      if (tracingEnabled) {
        await refreshLastTrace(gen);
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setInvokeError(invokeErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) invokeInflight.current = false;
      if (isCurrentSelection(gen)) setInvokeBusy(false);
    }
  }

  async function onInvokeHtml(): Promise<void> {
    await runInvoke({ requestExtension: ".html", accept: "text/html" });
  }

  async function onInvokeJson(): Promise<void> {
    await runInvoke({ requestExtension: ".json", accept: "application/json" });
  }

  async function onInvokeXml(): Promise<void> {
    await runInvoke({ requestExtension: ".xml", accept: "application/xml" });
  }

  /**
   * Slice C part 2 try-it (parent #1690): POST the same sample payload to the
   * testInvoke endpoint, which is read-only unless the explicit confirm box is
   * checked. The response viewer shows the execute result and the trace link.
   */
  async function onTestInvoke(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!detail || invokeInflight.current) return;
    const resource = resourceName.trim();
    if (!resource) {
      setInvokeError(DEV_MSG.PIPE_INVOKE_RESOURCE_REQUIRED);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      setTestTraceUri(null);
      return;
    }
    const parsed = parseExecuteBody(invokeBody);
    if (!parsed.ok) {
      setInvokeError(parsed.message);
      setInvokeResult(null);
    setInvokePaging(null);
      setInvokeHtml(null);
      setInvokeXml(null);
      setTestTraceUri(null);
      return;
    }
    invokeInflight.current = true;
    setInvokeBusy(true);
    setInvokeError(null);
    setInvokeResult(null);
    setInvokePaging(null);
    setInvokeHtml(null);
    setInvokeXml(null);
    setTestTraceUri(null);
    try {
      const out = await testInvokeResource(idOrName, resource, {
        ...parsed.body,
        confirm: testConfirm,
      });
      if (!isCurrentSelection(gen)) return;
      if (out.result) {
        setInvokeResult(formatExecuteResult(out.result));
        setInvokePaging(out.result.paging ?? null);
        setInvokeHtml(out.result.html?.trim() ? out.result.html : null);
        setInvokeXml(out.result.xml?.trim() ? out.result.xml : null);
      }
      setTestTraceUri(out.traceUri?.trim() ? out.traceUri : null);
      if (tracingEnabled) {
        await refreshLastTrace(gen);
      }
    } catch (err: unknown) {
      if (!isCurrentSelection(gen)) return;
      setInvokeError(testInvokeErrMsg(err));
    } finally {
      if (isCurrentSelection(gen)) invokeInflight.current = false;
      if (isCurrentSelection(gen)) setInvokeBusy(false);
    }
  }

  const startEnabled = detail != null && !busy && canStart(detail);
  const stopEnabled = detail != null && !busy && canStop(detail);
  const enableEnabled = detail != null && !busy && canEnable(detail);
  const disableEnabled = detail != null && !busy && canDisable(detail);
  const exportEnabled = detail != null && !busy && canExport(detail);
  const deleteEnabled = detail != null && !busy && canDelete(detail);
  // Keep Invoke clickable when resource is blank so client validation can surface.
  const invokeEnabled = detail != null && !invokeBusy;
  const invokePagingSummary = formatPagingSummary(invokePaging);
  const dataSetNames = (detail?.dataSets || [])
    .map((ds) => ds.name?.trim())
    .filter((n): n is string => Boolean(n));
  const problemRows: ApplicationValidationProblem[] =
    problems.status === "ready" ? problems.result.problems || [] : [];
  const irResources = ir?.resources || [];

  const stageBusy =
    httpBusy ||
    dsBusy ||
    sqlBusy ||
    selectorBusy ||
    pageTankBusy ||
    webhookBusy ||
    hooksBusy ||
    filterBusy ||
    mapperBusy ||
    updaterBusy ||
    txBusy ||
    binaryBusy ||
    resultPageBusy ||
    tracingBusy;
  const toolbarBusy = busy || stageBusy;
  const fieldsLocked = !heldLock || busy;

  function captureDraftSnapshot(): PipelineDraftSnapshot {
    const hooksCopy = cloneHooksDraft({ pre: hooksPre, post: hooksPost });
    return {
      httpAdapter,
      httpMethod,
      httpUrl,
      httpHeadersText,
      httpParamsText,
      responsePath,
      dsId,
      sqlTables: sqlTables.map((r) => ({ ...r })),
      sqlJoins: sqlJoins.map((r) => ({ ...r })),
      selectorNative,
      selectorUnique,
      pageTankSchema,
      pageTankActionField,
      pageTankJsonSchema,
      pageTankJsonSchemaRef,
      pageTankJsonSchemaEnabled,
      webhookPreUrl,
      webhookPostUrl,
      hooksPre: hooksCopy.pre,
      hooksPost: hooksCopy.post,
      filterGroup: JSON.parse(JSON.stringify(filterGroup)) as PipelineFilterGroup,
      mapperRows: mapperRows.map((r) => ({ ...r })),
      mapperAllowEmpty,
      updaterInsert,
      updaterUpdate,
      updaterDelete,
      updaterKeyColumns,
      txMode,
      binaryPath,
      binaryContentType,
      binarySqlTable,
      binarySqlBlobColumn,
      binarySqlKeyColumn,
      binarySqlKeyParam,
      binaryDisposition,
      binaryFilename,
      resultPageUri,
      resultPageExtension,
      resultPageMime,
      tracingEnabled,
      pagerRowsInput,
      pagerPagesInput,
      pagerLinksInput,
      pagerSortInput,
      cacheEnabled,
      cacheKeysInput,
      cacheDepsInput,
    };
  }

  const snap = draftSnapshotRef.current;
  const httpDirty =
    snap != null &&
    (httpAdapter !== snap.httpAdapter ||
      httpMethod !== snap.httpMethod ||
      httpUrl !== snap.httpUrl ||
      httpHeadersText !== snap.httpHeadersText ||
      httpParamsText !== snap.httpParamsText ||
      responsePath !== snap.responsePath);
  const dsDirty = snap != null && dsId !== snap.dsId;
  const sqlTankDirty =
    snap != null &&
    (JSON.stringify(sqlTables) !== JSON.stringify(snap.sqlTables) ||
      JSON.stringify(sqlJoins) !== JSON.stringify(snap.sqlJoins));
  const selectorDirty =
    snap != null &&
    (selectorNative !== snap.selectorNative || selectorUnique !== snap.selectorUnique);
  const pageTankDirty =
    snap != null &&
    (pageTankSchema !== snap.pageTankSchema ||
      pageTankActionField !== snap.pageTankActionField ||
      pageTankJsonSchema !== snap.pageTankJsonSchema ||
      pageTankJsonSchemaRef !== snap.pageTankJsonSchemaRef ||
      pageTankJsonSchemaEnabled !== snap.pageTankJsonSchemaEnabled);
  const webhookDirty =
    snap != null &&
    (webhookPreUrl !== snap.webhookPreUrl || webhookPostUrl !== snap.webhookPostUrl);
  const hooksDirty =
    snap != null &&
    (JSON.stringify(hooksPre) !== JSON.stringify(snap.hooksPre) ||
      JSON.stringify(hooksPost) !== JSON.stringify(snap.hooksPost));
  const filterDirty =
    snap != null && JSON.stringify(filterGroup) !== JSON.stringify(snap.filterGroup);
  const mapperDirty =
    snap != null &&
    (JSON.stringify(mapperRows) !== JSON.stringify(snap.mapperRows) ||
      mapperAllowEmpty !== snap.mapperAllowEmpty);
  const updaterDirty =
    snap != null &&
    (updaterInsert !== snap.updaterInsert ||
      updaterUpdate !== snap.updaterUpdate ||
      updaterDelete !== snap.updaterDelete ||
      updaterKeyColumns !== snap.updaterKeyColumns);
  const txDirty = snap != null && txMode !== snap.txMode;
  const binaryDirty =
    snap != null &&
    (binaryPath !== snap.binaryPath ||
      binaryContentType !== snap.binaryContentType ||
      binarySqlTable !== snap.binarySqlTable ||
      binarySqlBlobColumn !== snap.binarySqlBlobColumn ||
      binarySqlKeyColumn !== snap.binarySqlKeyColumn ||
      binarySqlKeyParam !== snap.binarySqlKeyParam ||
      binaryDisposition !== snap.binaryDisposition ||
      binaryFilename !== snap.binaryFilename);
  const resultPageDirty =
    snap != null &&
    (resultPageUri !== snap.resultPageUri ||
      resultPageExtension !== snap.resultPageExtension ||
      resultPageMime !== snap.resultPageMime);
  const tracingDirty = snap != null && tracingEnabled !== snap.tracingEnabled;
  const pagerDirty =
    snap != null &&
    (pagerRowsInput !== snap.pagerRowsInput ||
      pagerPagesInput !== snap.pagerPagesInput ||
      pagerLinksInput !== snap.pagerLinksInput ||
      pagerSortInput !== snap.pagerSortInput);
  const cacheDirty =
    snap != null &&
    (cacheEnabled !== snap.cacheEnabled ||
      cacheKeysInput !== snap.cacheKeysInput ||
      cacheDepsInput !== snap.cacheDepsInput);
  const anyStageDirty =
    httpDirty ||
    dsDirty ||
    sqlTankDirty ||
    selectorDirty ||
    pageTankDirty ||
    webhookDirty ||
    hooksDirty ||
    filterDirty ||
    mapperDirty ||
    updaterDirty ||
    txDirty ||
    binaryDirty ||
    resultPageDirty ||
    tracingDirty ||
    pagerDirty ||
    cacheDirty;

  function handleEdit(): void {
    if (!isAdmin || detail == null || irLoading || toolbarBusy || inflight.current) return;
    setError(null);
    setNotice(null);
    setActionError(null);
    setLockConflict(null);
    if (!draftSnapshotRef.current) {
      draftSnapshotRef.current = captureDraftSnapshot();
      lastSnapshotSyncRef.current = { ir, resourceKey: resourceName.trim() };
    }
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (toolbarBusy || inflight.current) return;
    const savedSnap = draftSnapshotRef.current;
    if (savedSnap) {
      setHttpAdapter(savedSnap.httpAdapter);
      setHttpMethod(savedSnap.httpMethod);
      setHttpUrl(savedSnap.httpUrl);
      setHttpHeadersText(savedSnap.httpHeadersText);
      setHttpParamsText(savedSnap.httpParamsText);
      setResponsePath(savedSnap.responsePath);
      setDsId(savedSnap.dsId);
      setSqlTables(savedSnap.sqlTables.map((r) => ({ ...r })));
      setSqlJoins(savedSnap.sqlJoins.map((r) => ({ ...r })));
      setSelectorNative(savedSnap.selectorNative);
      setSelectorUnique(savedSnap.selectorUnique);
      setPageTankSchema(savedSnap.pageTankSchema);
      setPageTankActionField(savedSnap.pageTankActionField);
      setPageTankJsonSchema(savedSnap.pageTankJsonSchema);
      setPageTankJsonSchemaRef(savedSnap.pageTankJsonSchemaRef);
      setPageTankJsonSchemaEnabled(savedSnap.pageTankJsonSchemaEnabled);
      setWebhookPreUrl(savedSnap.webhookPreUrl);
      setWebhookPostUrl(savedSnap.webhookPostUrl);
      const restoredHooks = cloneHooksDraft({
        pre: savedSnap.hooksPre,
        post: savedSnap.hooksPost,
      });
      setHooksPre(restoredHooks.pre);
      setHooksPost(restoredHooks.post);
      setFilterGroup(savedSnap.filterGroup);
      setMapperRows(savedSnap.mapperRows);
      setMapperAllowEmpty(savedSnap.mapperAllowEmpty);
      setUpdaterInsert(savedSnap.updaterInsert);
      setUpdaterUpdate(savedSnap.updaterUpdate);
      setUpdaterDelete(savedSnap.updaterDelete);
      setUpdaterKeyColumns(savedSnap.updaterKeyColumns);
      setTxMode(savedSnap.txMode);
      setBinaryPath(savedSnap.binaryPath);
      setBinaryContentType(savedSnap.binaryContentType);
      setBinarySqlTable(savedSnap.binarySqlTable);
      setBinarySqlBlobColumn(savedSnap.binarySqlBlobColumn);
      setBinarySqlKeyColumn(savedSnap.binarySqlKeyColumn);
      setBinarySqlKeyParam(savedSnap.binarySqlKeyParam);
      setBinaryDisposition(savedSnap.binaryDisposition);
      setBinaryFilename(savedSnap.binaryFilename);
      setResultPageUri(savedSnap.resultPageUri);
      setResultPageExtension(savedSnap.resultPageExtension);
      setResultPageMime(savedSnap.resultPageMime);
      setTracingEnabled(savedSnap.tracingEnabled);
      setPagerRowsInput(savedSnap.pagerRowsInput);
      setPagerPagesInput(savedSnap.pagerPagesInput);
      setPagerLinksInput(savedSnap.pagerLinksInput);
      setPagerSortInput(savedSnap.pagerSortInput);
      setCacheEnabled(savedSnap.cacheEnabled);
      setCacheKeysInput(savedSnap.cacheKeysInput);
      setCacheDepsInput(savedSnap.cacheDepsInput);
    }
    draftSnapshotRef.current = null;
    lastSnapshotSyncRef.current = null;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    setActionError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

  async function handleToolbarSave(): Promise<void> {
    const gen = selectionGenRef.current;
    if (!heldLock || !anyStageDirty || toolbarBusy || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    // A stage must never start after a selection switch (#8568): each wrapped
    // callback re-checks the toolbar's captured generation at invocation time
    // and reports failure (false) instead of persisting the old closure's
    // editor state against the new selection.
    const currentStage = (cb: PipelineStageSaveCallback): PipelineStageSaveCallback =>
      (opts) => (isCurrentSelection(gen) ? cb(opts) : Promise.resolve(false));
    try {
      const saved = await runDirtyPipelineStageSaves(
        [
          [httpDirty, currentStage(onSaveHttpTank)],
          [dsDirty, currentStage(onSaveDatasourceBackend)],
          [sqlTankDirty, currentStage(onSaveSqlBackendTank)],
          [selectorDirty, currentStage(onSaveSelector)],
          [pageTankDirty, currentStage(onSavePageTank)],
          [webhookDirty, currentStage(onSaveWebhookHooks)],
          [hooksDirty, currentStage(onSaveHooks)],
          [filterDirty, currentStage(onSaveFilterGroup)],
          [mapperDirty, currentStage(onSaveMapper)],
          [updaterDirty, currentStage(onSaveUpdater)],
          [txDirty, currentStage(onSaveTransactionMode)],
          [binaryDirty, currentStage(onSaveBinaryResource)],
          [resultPageDirty, currentStage(onSaveResultPage)],
          [tracingDirty, currentStage(onSaveTracing)],
          [pagerDirty, currentStage(onSavePager)],
          [cacheDirty, currentStage(onSaveCache)],
        ],
        { skipIrRefresh: true },
      );
      if (!saved || !isCurrentSelection(gen)) return;

      await refreshIrSilently({ suppressSync: true }, gen);

      draftSnapshotRef.current = null;
      lastSnapshotSyncRef.current = null;
      const savedAt = new Date().toISOString();
      setHeldLock(false);
      setLockConflict(null);
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
    } finally {
      if (isCurrentSelection(gen)) inflight.current = false;
      if (isCurrentSelection(gen)) setBusy(false);
    }
  }

  const lifecycleToolbar =
    detail && isAdmin ? (
      <div
        role="toolbar"
        aria-label="Pipeline application lifecycle"
        data-testid="developer-pipe-lifecycle"
        style={toolbarStyle}
      >
        <button
          type="button"
          data-testid="developer-pipe-start"
          aria-label={DEV_MSG.PIPE_START}
          title={
            startEnabled ? DEV_MSG.PIPE_START : DEV_MSG.PIPE_START_DISABLED_HINT
          }
          disabled={!startEnabled}
          onClick={() => void onStart()}
          style={startEnabled ? primaryButton : disabledPrimary}
        >
          {lifecycleAction === "start" ? DEV_MSG.PIPE_STARTING : DEV_MSG.PIPE_START}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-stop"
          aria-label={DEV_MSG.PIPE_STOP}
          title={stopEnabled ? DEV_MSG.PIPE_STOP : DEV_MSG.PIPE_STOP_DISABLED_HINT}
          disabled={!stopEnabled}
          onClick={() => void onStop()}
          style={stopEnabled ? secondaryButton : disabledSecondary}
        >
          {lifecycleAction === "stop" ? DEV_MSG.PIPE_STOPPING : DEV_MSG.PIPE_STOP}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-enable"
          aria-label={DEV_MSG.PIPE_ENABLE}
          title={enableEnabled ? DEV_MSG.PIPE_ENABLE : DEV_MSG.PIPE_ENABLE_DISABLED_HINT}
          disabled={!enableEnabled}
          onClick={() => void onSetEnabled(true)}
          style={enableEnabled ? primaryButton : disabledPrimary}
        >
          {lifecycleAction === "enable" ? DEV_MSG.PIPE_ENABLING : DEV_MSG.PIPE_ENABLE}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-disable"
          aria-label={DEV_MSG.PIPE_DISABLE}
          title={disableEnabled ? DEV_MSG.PIPE_DISABLE : DEV_MSG.PIPE_DISABLE_DISABLED_HINT}
          disabled={!disableEnabled}
          onClick={() => void onSetEnabled(false)}
          style={disableEnabled ? secondaryButton : disabledSecondary}
        >
          {lifecycleAction === "disable" ? DEV_MSG.PIPE_DISABLING : DEV_MSG.PIPE_DISABLE}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-export"
          aria-label={DEV_MSG.PIPE_EXPORT}
          title={exportEnabled ? DEV_MSG.PIPE_EXPORT : DEV_MSG.PIPE_EXPORT_DISABLED_HINT}
          disabled={!exportEnabled}
          onClick={() => void onExport()}
          style={exportEnabled ? secondaryButton : disabledSecondary}
        >
          {exporting ? DEV_MSG.PIPE_EXPORTING : DEV_MSG.PIPE_EXPORT}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-export-bundle"
          aria-label={DEV_MSG.PIPE_EXPORT_BUNDLE}
          title={exportEnabled ? DEV_MSG.PIPE_EXPORT_BUNDLE : DEV_MSG.PIPE_EXPORT_DISABLED_HINT}
          disabled={!exportEnabled}
          onClick={() => void onExportBundle()}
          style={exportEnabled ? secondaryButton : disabledSecondary}
        >
          {exportingBundle ? DEV_MSG.PIPE_EXPORTING_BUNDLE : DEV_MSG.PIPE_EXPORT_BUNDLE}
        </button>
        <button
          type="button"
          data-testid="developer-pipe-delete"
          aria-label={DEV_MSG.PIPE_DELETE}
          title={deleteEnabled ? DEV_MSG.PIPE_DELETE : DEV_MSG.PIPE_DELETE_DISABLED_HINT}
          disabled={!deleteEnabled}
          onClick={requestDelete}
          style={deleteEnabled ? secondaryButton : disabledSecondary}
        >
          {deleting ? DEV_MSG.PIPE_DELETING : DEV_MSG.PIPE_DELETE}
        </button>
      </div>
    ) : undefined;

  const tabs: DeveloperObjectTab[] = detail
    ? [
        {
          id: "overview",
          label: DEV_MSG.PIPE_TAB_OVERVIEW,
          count: (detail.dataSets || []).length,
          content: (
            <>
              <div style={{ marginBottom: "16px" }}>
                {detail.description ? (
                  <p style={{ marginTop: 0, color: catalogColors.muted }}>{detail.description}</p>
                ) : null}
                <dl style={metaGrid}>
                  <dt>{DEV_MSG.PIPE_COL_TYPE}</dt>
                  <dd style={{ margin: 0 }}>{detail.appType || "—"}</dd>
                  <dt>{DEV_MSG.PIPE_COL_ENABLED}</dt>
                  <dd style={{ margin: 0 }} data-testid="developer-pipe-meta-enabled">
                    {detail.enabled == null
                      ? "—"
                      : detail.enabled
                        ? DEV_MSG.YES
                        : DEV_MSG.NO}
                  </dd>
                  <dt>{DEV_MSG.PIPE_META_RUNNING}</dt>
                  <dd style={{ margin: 0 }} data-testid="developer-pipe-meta-running">
                    {detail.active == null
                      ? "—"
                      : detail.active
                        ? DEV_MSG.YES
                        : DEV_MSG.NO}
                  </dd>
                  <dt>{DEV_MSG.PIPE_META_HIDDEN}</dt>
                  <dd style={{ margin: 0 }}>
                    {detail.hidden == null ? "—" : detail.hidden ? DEV_MSG.YES : DEV_MSG.NO}
                  </dd>
                  <dt>{DEV_MSG.PIPE_META_VERSION}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.version || "—"}</dd>
                  <dt>{DEV_MSG.PIPE_COL_ROOT}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.appRoot || "—"}</dd>
                </dl>
              </div>

              {isAdmin ? (
                <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-meta">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_META_EDIT}</h3>
                  <div style={{ marginBottom: "12px" }}>
                    <label htmlFor="developer-pipe-meta-description" style={fieldLabel}>
                      {DEV_MSG.PIPE_META_DESCRIPTION}
                    </label>
                    <input
                      id="developer-pipe-meta-description"
                      data-testid="developer-pipe-meta-description"
                      value={metaDescription}
                      onChange={(e) => setMetaDescription(e.target.value)}
                      disabled={fieldsLocked || metaBusy}
                      style={textInput}
                      autoComplete="off"
                    />
                  </div>
                  <div style={{ marginBottom: "12px" }}>
                    <label htmlFor="developer-pipe-meta-request-root" style={fieldLabel}>
                      {DEV_MSG.PIPE_META_REQUEST_ROOT}
                    </label>
                    <input
                      id="developer-pipe-meta-request-root"
                      data-testid="developer-pipe-meta-request-root"
                      value={metaRequestRoot}
                      onChange={(e) => setMetaRequestRoot(e.target.value)}
                      disabled={fieldsLocked || metaBusy}
                      style={textInput}
                      autoComplete="off"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-pipe-meta-save"
                    aria-label={DEV_MSG.PIPE_META_SAVE}
                    disabled={fieldsLocked || metaBusy}
                    onClick={() => void onSaveMetadata()}
                    style={metaBusy ? disabledPrimary : primaryButton}
                  >
                    {metaBusy ? DEV_MSG.PIPE_META_SAVING : DEV_MSG.PIPE_META_SAVE}
                  </button>
                  <button
                    type="button"
                    data-testid="developer-pipe-ir-promote"
                    aria-label={DEV_MSG.PIPE_IR_PROMOTE}
                    disabled={fieldsLocked || promoteBusy}
                    onClick={() => void onPromoteToNativeIr()}
                    style={{
                      ...(promoteBusy ? disabledPrimary : primaryButton),
                      marginLeft: "8px",
                    }}
                  >
                    {promoteBusy ? DEV_MSG.PIPE_IR_PROMOTING : DEV_MSG.PIPE_IR_PROMOTE}
                  </button>
                  {metaNotice ? (
                    <div role="status" data-testid="developer-pipe-meta-notice" style={{ ...successNotice, marginTop: "12px" }}>
                      {metaNotice}
                    </div>
                  ) : null}
                  {metaError ? (
                    <div role="alert" data-testid="developer-pipe-meta-error" style={{ ...errorAlert, marginTop: "12px" }}>
                      {metaError}
                    </div>
                  ) : null}
                  {promoteNotice ? (
                    <div role="status" data-testid="developer-pipe-ir-promote-notice" style={{ ...successNotice, marginTop: "12px" }}>
                      {promoteNotice}
                    </div>
                  ) : null}
                  {promoteError ? (
                    <div role="alert" data-testid="developer-pipe-ir-promote-error" style={{ ...errorAlert, marginTop: "12px" }}>
                      {promoteError}
                    </div>
                  ) : null}
                </section>
              ) : null}

              <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-datasets">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_DATASETS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.PIPE_DATASETS_HINT}</p>
            {(detail.dataSets || []).length === 0 ? (
              <p style={{ color: catalogColors.empty }} data-testid="developer-pipe-datasets-empty">
                {DEV_MSG.PIPE_NONE}
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table
                  data-testid="developer-pipe-datasets-table"
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "0.9rem",
                  }}
                >
                  <thead>
                    <tr style={tableHeaderRow}>
                      <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_DS_NAME}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_DS_KIND}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_DS_REQUEST}</th>
                      <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_DESCRIPTION}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.dataSets || []).map((ds, i) => (
                      <tr
                        key={ds.name || `ds-${i}`}
                        data-testid={`developer-pipe-ds-row-${i}`}
                        style={tableRow}
                      >
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {ds.name || "—"}
                        </td>
                        <td style={{ padding: "8px" }}>{ds.kind || "—"}</td>
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {ds.requestPage || "—"}
                        </td>
                        <td style={{ padding: "8px", color: catalogColors.muted }}>
                          {ds.description || ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-ir">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_IR}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.PIPE_IR_HINT}</p>

            {irLoading ? (
              <div data-testid="developer-pipe-ir-loading">{DEV_MSG.PIPE_IR_LOADING}</div>
            ) : null}

            {irError ? (
              <div role="alert" data-testid="developer-pipe-ir-error" style={errorAlert}>
                {irError}
              </div>
            ) : null}

            {!irLoading && !irError && ir ? (
              <>
                <dl style={{ ...metaGrid, marginBottom: "12px" }} data-testid="developer-pipe-ir-meta">
                  <dt>{DEV_MSG.PIPE_IR_SOURCE}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{ir.source || "—"}</dd>
                  <dt>{DEV_MSG.PIPE_IR_VERSION}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{ir.irVersion || "—"}</dd>
                </dl>

                <h4 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
                  {DEV_MSG.PIPE_IR_RESOURCES}
                </h4>
                {isAdmin ? (
                  <div
                    data-testid="developer-pipe-resource-crud"
                    style={{
                      marginBottom: "12px",
                      padding: "10px",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: "4px" }}>
                      {DEV_MSG.PIPE_RES_CRUD}
                    </div>
                    <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}>
                      {DEV_MSG.PIPE_RES_CRUD_HINT}
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                      <input
                        type="text"
                        data-testid="developer-pipe-res-name"
                        aria-label={DEV_MSG.PIPE_RES_NEW_NAME}
                        placeholder={DEV_MSG.PIPE_RES_NEW_NAME_PLACEHOLDER}
                        value={resNewName}
                        disabled={resCrudBusy}
                        onChange={(e) => setResNewName(e.target.value)}
                        style={{ ...textInput, maxWidth: "180px" }}
                      />
                      <select
                        data-testid="developer-pipe-res-kind"
                        aria-label={DEV_MSG.PIPE_RES_KIND}
                        value={resNewKind}
                        disabled={resCrudBusy}
                        onChange={(e) => setResNewKind(e.target.value)}
                        style={{ ...textInput, maxWidth: "130px" }}
                      >
                        <option value="QUERY">QUERY</option>
                        <option value="UPDATE">UPDATE</option>
                        <option value="BINARY">BINARY</option>
                      </select>
                      <input
                        type="text"
                        data-testid="developer-pipe-res-desc"
                        aria-label={DEV_MSG.PIPE_RES_DESC}
                        placeholder={DEV_MSG.PIPE_RES_DESC}
                        value={resNewDesc}
                        disabled={resCrudBusy}
                        onChange={(e) => setResNewDesc(e.target.value)}
                        style={{ ...textInput, maxWidth: "200px" }}
                      />
                      <button
                        type="button"
                        data-testid="developer-pipe-res-add"
                        disabled={resCrudBusy}
                        onClick={() => void onCreateResource()}
                        style={resCrudBusy ? disabledPrimary : primaryButton}
                      >
                        {resCrudBusy ? DEV_MSG.PIPE_RES_ADDING : DEV_MSG.PIPE_RES_ADD}
                      </button>
                      <button
                        type="button"
                        data-testid="developer-pipe-res-copy"
                        disabled={resCrudBusy || !resourceName.trim()}
                        onClick={() => void onCopyResource()}
                        style={resCrudBusy || !resourceName.trim() ? disabledSecondary : secondaryButton}
                      >
                        {resCrudBusy ? DEV_MSG.PIPE_RES_DUPLICATING : DEV_MSG.PIPE_RES_DUPLICATE}
                      </button>
                      <button
                        type="button"
                        data-testid="developer-pipe-res-rename"
                        disabled={resCrudBusy || !resourceName.trim()}
                        onClick={() => void onUpdateResource()}
                        style={resCrudBusy || !resourceName.trim() ? disabledSecondary : secondaryButton}
                      >
                        {resCrudBusy ? DEV_MSG.PIPE_RES_RENAMING : DEV_MSG.PIPE_RES_RENAME}
                      </button>
                      <button
                        type="button"
                        data-testid="developer-pipe-res-delete"
                        disabled={resCrudBusy || !resourceName.trim()}
                        onClick={() => void onDeleteResource()}
                        style={resCrudBusy || !resourceName.trim() ? disabledSecondary : secondaryButton}
                      >
                        {resCrudBusy ? DEV_MSG.PIPE_RES_DELETING : DEV_MSG.PIPE_RES_DELETE}
                      </button>
                    </div>
                    <div
                      data-testid="developer-pipe-res-bootstrap"
                      style={{
                        marginTop: "10px",
                        paddingTop: "8px",
                        borderTop: `1px solid ${catalogColors.softBorder}`,
                      }}
                    >
                      <p
                        data-testid="developer-pipe-res-bootstrap-hint"
                        style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}
                      >
                        {DEV_MSG.PIPE_RES_BOOTSTRAP_HINT}
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                        <label htmlFor="developer-pipe-res-bootstrap-mode" style={fieldLabel}>
                          {DEV_MSG.PIPE_RES_BOOTSTRAP_MODE}
                        </label>
                        <select
                          id="developer-pipe-res-bootstrap-mode"
                          data-testid="developer-pipe-res-bootstrap-mode"
                          value={resBootstrapMode}
                          disabled={resCrudBusy}
                          onChange={(e) => setResBootstrapMode(e.target.value)}
                          style={{ ...textInput, maxWidth: "190px" }}
                        >
                          <option value="BLANK">{DEV_MSG.PIPE_RES_BOOTSTRAP_BLANK}</option>
                          <option value="JSON_SCHEMA">{DEV_MSG.PIPE_RES_BOOTSTRAP_JSON_SCHEMA}</option>
                          <option value="SAMPLE_JSON">{DEV_MSG.PIPE_RES_BOOTSTRAP_SAMPLE_JSON}</option>
                        </select>
                      </div>
                      {resBootstrapMode !== "BLANK" ? (
                        <div style={{ marginTop: "8px" }}>
                          <label htmlFor="developer-pipe-res-bootstrap-doc" style={fieldLabel}>
                            {DEV_MSG.PIPE_RES_BOOTSTRAP_DOC}
                          </label>
                          <textarea
                            id="developer-pipe-res-bootstrap-doc"
                            data-testid="developer-pipe-res-bootstrap-doc"
                            value={resBootstrapDoc}
                            disabled={resCrudBusy}
                            onChange={(e) => setResBootstrapDoc(e.target.value)}
                            style={{ ...textInput, width: "100%", minHeight: "72px" }}
                            placeholder={DEV_MSG.PIPE_RES_BOOTSTRAP_DOC_PLACEHOLDER}
                            autoComplete="off"
                            spellCheck={false}
                          />
                        </div>
                      ) : null}
                    </div>
                    <div
                      data-testid="developer-pipe-from-table"
                      style={{
                        marginTop: "10px",
                        paddingTop: "8px",
                        borderTop: `1px solid ${catalogColors.softBorder}`,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.9rem", marginBottom: "4px" }}>
                        {DEV_MSG.PIPE_FROM_TABLE}
                      </div>
                      <p
                        data-testid="developer-pipe-from-table-hint"
                        style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}
                      >
                        {DEV_MSG.PIPE_FROM_TABLE_HINT}
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                        <CatalogPickSelect
                          selectTestId="developer-pipe-from-table-ds-pick"
                          ariaLabel={DEV_MSG.PIPE_FROM_TABLE_DS}
                          value={fromTableDs}
                          options={catalogDatasourceOptions}
                          onChange={(v) => {
                            setFromTableDs(v);
                            setFromTableTable("");
                          }}
                          disabled={resCrudBusy || fromTableBusy}
                          placeholder={DEV_MSG.PIPE_CATALOG_DATASOURCE_PICK}
                        />
                        <CatalogPickSelect
                          selectTestId="developer-pipe-from-table-table-pick"
                          ariaLabel={DEV_MSG.PIPE_FROM_TABLE_TABLE}
                          value={fromTableTable}
                          options={fromTableOptions}
                          onChange={(v) => setFromTableTable(v)}
                          disabled={resCrudBusy || fromTableBusy || !fromTableDs.trim()}
                          placeholder={DEV_MSG.PIPE_CATALOG_TABLE_PICK}
                        />
                        <input
                          type="text"
                          data-testid="developer-pipe-from-table-name"
                          aria-label={DEV_MSG.PIPE_FROM_TABLE_NAME}
                          placeholder={DEV_MSG.PIPE_FROM_TABLE_NAME}
                          value={fromTableName}
                          disabled={resCrudBusy || fromTableBusy}
                          onChange={(e) => setFromTableName(e.target.value)}
                          style={{ ...textInput, maxWidth: "180px" }}
                        />
                        <button
                          type="button"
                          data-testid="developer-pipe-from-table-create"
                          aria-label={DEV_MSG.PIPE_FROM_TABLE_CREATE}
                          disabled={resCrudBusy || fromTableBusy}
                          onClick={() => void onCreateFromTable()}
                          style={resCrudBusy || fromTableBusy ? disabledPrimary : secondaryButton}
                        >
                          {fromTableBusy
                            ? DEV_MSG.PIPE_FROM_TABLE_CREATING
                            : DEV_MSG.PIPE_FROM_TABLE_CREATE}
                        </button>
                      </div>
                      {fromTableTables.error ? (
                        <p
                          data-testid="developer-pipe-from-table-error"
                          style={{
                            color: catalogColors.muted,
                            fontSize: "0.85rem",
                            margin: "4px 0 0",
                          }}
                        >
                          {DEV_MSG.PIPE_CATALOG_ERROR}
                        </p>
                      ) : null}
                    </div>
                    {resCrudNotice ? (
                      <div
                        role="status"
                        data-testid="developer-pipe-res-notice"
                        style={{ ...successNotice, marginTop: "8px" }}
                      >
                        {resCrudNotice}
                      </div>
                    ) : null}
                    {resCrudError ? (
                      <div
                        role="alert"
                        data-testid="developer-pipe-res-error"
                        style={{ ...errorAlert, marginTop: "8px" }}
                      >
                        {resCrudError}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {irResources.length === 0 ? (
                  <p
                    style={{ color: catalogColors.empty }}
                    data-testid="developer-pipe-ir-empty"
                  >
                    {DEV_MSG.PIPE_IR_EMPTY}
                  </p>
                ) : (
                  <div data-testid="developer-pipe-ir-resources">
                    {irResources.map((resource, index) => (
                      <IrResourceCard
                        key={resource.name || `ir-res-${index}`}
                        resource={resource}
                        index={index}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </section>

          <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-openapi">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_OPENAPI}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DEV_MSG.PIPE_OPENAPI_HINT}
            </p>
            <div style={toolbarStyle}>
              <label htmlFor="developer-pipe-openapi-format" style={fieldLabel}>
                {DEV_MSG.PIPE_OPENAPI}
              </label>
              <select
                id="developer-pipe-openapi-format"
                data-testid="developer-pipe-openapi-format"
                value={openApiFormat}
                onChange={(e) =>
                  setOpenApiFormat(e.target.value === "json" ? "json" : "yaml")
                }
                disabled={openApiLoading}
                style={{ ...textInput, maxWidth: "160px" }}
              >
                <option value="yaml">{DEV_MSG.PIPE_OPENAPI_FORMAT_YAML}</option>
                <option value="json">{DEV_MSG.PIPE_OPENAPI_FORMAT_JSON}</option>
              </select>
              <button
                type="button"
                data-testid="developer-pipe-openapi-view"
                aria-label={DEV_MSG.PIPE_OPENAPI_VIEW}
                disabled={openApiLoading}
                onClick={() => void onViewOpenApi()}
                style={openApiLoading ? disabledPrimary : primaryButton}
              >
                {openApiLoading ? DEV_MSG.PIPE_OPENAPI_LOADING : DEV_MSG.PIPE_OPENAPI_VIEW}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-openapi-download"
                aria-label={DEV_MSG.PIPE_OPENAPI_DOWNLOAD}
                disabled={openApiLoading || !openApiText}
                onClick={() => onDownloadOpenApi()}
                style={
                  openApiLoading || !openApiText ? disabledSecondary : secondaryButton
                }
              >
                {DEV_MSG.PIPE_OPENAPI_DOWNLOAD}
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  data-testid="developer-pipe-openapi-publish"
                  aria-label={DEV_MSG.PIPE_OPENAPI_PUBLISH}
                  disabled={openApiLoading || openApiPublishBusy}
                  onClick={() => void onPublishOpenApi()}
                  style={
                    openApiLoading || openApiPublishBusy
                      ? disabledSecondary
                      : secondaryButton
                  }
                >
                  {openApiPublishBusy
                    ? DEV_MSG.PIPE_OPENAPI_PUBLISHING
                    : DEV_MSG.PIPE_OPENAPI_PUBLISH}
                </button>
              ) : null}
            </div>
            {openApiPublishNotice ? (
              <div
                role="status"
                data-testid="developer-pipe-openapi-publish-notice"
                style={{ ...successNotice, marginTop: "12px" }}
              >
                {openApiPublishNotice}
              </div>
            ) : null}
            {openApiPublishError ? (
              <div
                role="alert"
                data-testid="developer-pipe-openapi-publish-error"
                style={errorAlert}
              >
                {openApiPublishError}
              </div>
            ) : null}
            {openApiLoading ? (
              <div data-testid="developer-pipe-openapi-loading">{DEV_MSG.PIPE_OPENAPI_LOADING}</div>
            ) : null}
            {openApiError ? (
              <div
                role="alert"
                data-testid="developer-pipe-openapi-error"
                style={errorAlert}
              >
                {openApiError}
              </div>
            ) : null}
            {!openApiLoading && !openApiError && openApiText ? (
              <pre data-testid="developer-pipe-openapi-doc" style={resultPre}>
                {openApiText}
              </pre>
            ) : null}
          </section>

              {detail.designGaps && detail.designGaps.length > 0 ? (
                <section data-testid="developer-pipe-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {detail.designGaps.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ),
        },
        {
          id: "io",
          label: DEV_MSG.PIPE_TAB_IO,
          content: (
            <>
              {isAdmin ? (
                <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-http">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_HTTP}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_HTTP_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-adapter" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_ADAPTER}
                </label>
                <select
                  id="developer-pipe-http-adapter"
                  data-testid="developer-pipe-http-adapter"
                  value={httpAdapter}
                  onChange={(e) => setHttpAdapter(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={{ ...textInput, maxWidth: "240px" }}
                >
                  <option value="HTTP">{DEV_MSG.PIPE_HTTP_ADAPTER_HTTP}</option>
                  <option value="SQL">{DEV_MSG.PIPE_HTTP_ADAPTER_SQL}</option>
                </select>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-method" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_METHOD}
                </label>
                <select
                  id="developer-pipe-http-method"
                  data-testid="developer-pipe-http-method"
                  value={httpMethod}
                  onChange={(e) => setHttpMethod(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={{ ...textInput, maxWidth: "240px" }}
                >
                  {PIPELINE_HTTP_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.PIPE_HTTP_METHOD_HINT}
                </p>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-url" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_URL}
                </label>
                <input
                  id="developer-pipe-http-url"
                  data-testid="developer-pipe-http-url"
                  value={httpUrl}
                  onChange={(e) => setHttpUrl(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_HTTP_URL_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-headers" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_HEADERS}
                </label>
                <textarea
                  id="developer-pipe-http-headers"
                  data-testid="developer-pipe-http-headers"
                  value={httpHeadersText}
                  onChange={(e) => setHttpHeadersText(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={jsonTextarea}
                  placeholder={DEV_MSG.PIPE_HTTP_HEADERS_PLACEHOLDER}
                  spellCheck={false}
                />
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.PIPE_HTTP_HEADERS_HINT}
                </p>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-params" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_PARAMS}
                </label>
                <textarea
                  id="developer-pipe-http-params"
                  data-testid="developer-pipe-http-params"
                  value={httpParamsText}
                  onChange={(e) => setHttpParamsText(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={jsonTextarea}
                  placeholder={DEV_MSG.PIPE_HTTP_PARAMS_PLACEHOLDER}
                  spellCheck={false}
                />
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.PIPE_HTTP_PARAMS_HINT}
                </p>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-http-response-path" style={fieldLabel}>
                  {DEV_MSG.PIPE_HTTP_RESPONSE_PATH}
                </label>
                <input
                  id="developer-pipe-http-response-path"
                  data-testid="developer-pipe-http-response-path"
                  value={responsePath}
                  onChange={(e) => setResponsePath(e.target.value)}
                  disabled={fieldsLocked || httpBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_HTTP_RESPONSE_PATH_PLACEHOLDER}
                  autoComplete="off"
                />
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.PIPE_HTTP_RESPONSE_PATH_HINT}
                </p>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-http-save"
                aria-label={DEV_MSG.PIPE_HTTP_SAVE}
                disabled={fieldsLocked || httpBusy}
                onClick={() => void onSaveHttpTank()}
                style={httpBusy ? disabledPrimary : primaryButton}
              >
                {httpBusy ? DEV_MSG.PIPE_HTTP_SAVING : DEV_MSG.PIPE_HTTP_SAVE}
              </button>
              {httpNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-http-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {httpNotice}
                </div>
              ) : null}
              {httpError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-http-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {httpError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-datasource">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_DATASOURCE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_DATASOURCE_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-datasource-id" style={fieldLabel}>
                  {DEV_MSG.PIPE_DATASOURCE_ID}
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <CatalogPickSelect
                    selectTestId="developer-pipe-datasource-pick"
                    ariaLabel={DEV_MSG.PIPE_CATALOG_DATASOURCE_PICK}
                    value={dsId}
                    options={catalogDatasourceOptions}
                    onChange={(v) => setDsId(v)}
                    disabled={fieldsLocked || dsBusy}
                    placeholder={DEV_MSG.PIPE_CATALOG_DATASOURCE_PICK}
                  />
                  <input
                    id="developer-pipe-datasource-id"
                    data-testid="developer-pipe-datasource-id"
                    value={dsId}
                    onChange={(e) => setDsId(e.target.value)}
                    disabled={fieldsLocked || dsBusy}
                    style={textInput}
                    placeholder={DEV_MSG.PIPE_DATASOURCE_ID_PLACEHOLDER}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid="developer-pipe-catalog-refresh"
                    aria-label={DEV_MSG.PIPE_CATALOG_REFRESH}
                    disabled={fieldsLocked || dsBusy}
                    onClick={() => pipelineCatalog.reload()}
                    style={secondaryButton}
                  >
                    {DEV_MSG.PIPE_CATALOG_REFRESH}
                  </button>
                </div>
                {pipelineCatalog.error ? (
                  <p
                    data-testid="developer-pipe-catalog-error"
                    style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "4px 0 0" }}
                  >
                    {DEV_MSG.PIPE_CATALOG_ERROR}
                  </p>
                ) : null}
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  data-testid="developer-pipe-datasource-save"
                  aria-label={DEV_MSG.PIPE_DATASOURCE_SAVE}
                  disabled={fieldsLocked || dsBusy}
                  onClick={() => void onSaveDatasourceBackend()}
                  style={dsBusy ? disabledPrimary : primaryButton}
                >
                  {dsBusy ? DEV_MSG.PIPE_DATASOURCE_SAVING : DEV_MSG.PIPE_DATASOURCE_SAVE}
                </button>
                <button
                  type="button"
                  data-testid="developer-pipe-datasource-test"
                  aria-label={DEV_MSG.PIPE_DATASOURCE_TEST}
                  disabled={fieldsLocked || dsBusy}
                  onClick={() => void onTestDatasourceBackend()}
                  style={dsBusy ? disabledPrimary : primaryButton}
                >
                  {dsBusy ? DEV_MSG.PIPE_DATASOURCE_TESTING : DEV_MSG.PIPE_DATASOURCE_TEST}
                </button>
                <button
                  type="button"
                  data-testid="developer-pipe-datasource-delete"
                  aria-label={DEV_MSG.PIPE_DATASOURCE_DELETE}
                  disabled={fieldsLocked || dsBusy}
                  onClick={() => void onDeleteDatasourceBackend()}
                  style={dsBusy ? disabledPrimary : primaryButton}
                >
                  {dsBusy ? DEV_MSG.PIPE_DATASOURCE_DELETING : DEV_MSG.PIPE_DATASOURCE_DELETE}
                </button>
              </div>
              {dsNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-datasource-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {dsNotice}
                </div>
              ) : null}
              {dsError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-datasource-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {dsError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-sql-tank">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_SQL_TANK}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_SQL_TANK_HINT}
              </p>
              <h4 style={{ fontSize: "0.95rem" }}>{DEV_MSG.PIPE_SQL_TANK_TABLES}</h4>
              {sqlTables.map((row, i) => (
                <div
                  key={i}
                  style={{ marginBottom: "12px", display: "flex", flexWrap: "wrap", gap: "8px" }}
                >
                  <CatalogPickSelect
                    selectTestId={`developer-pipe-sql-table-pick-${i}`}
                    ariaLabel={`${DEV_MSG.PIPE_CATALOG_TABLE_PICK} ${i + 1}`}
                    value={row.table || ""}
                    options={catalogTableOptions}
                    onChange={(v) =>
                      updateSqlTableRow(i, {
                        table: v,
                        alias: (row.alias || "").trim() ? row.alias : v,
                      })
                    }
                    disabled={fieldsLocked || sqlBusy || !dsId.trim()}
                    placeholder={DEV_MSG.PIPE_CATALOG_TABLE_PICK}
                  />
                  <input
                    data-testid={`developer-pipe-sql-table-alias-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_TABLE_ALIAS} ${i + 1}`}
                    value={row.alias || ""}
                    onChange={(e) => updateSqlTableRow(i, { alias: e.target.value })}
                    disabled={fieldsLocked || sqlBusy}
                    style={{ ...textInput, maxWidth: "140px" }}
                    placeholder={DEV_MSG.PIPE_SQL_TANK_TABLE_ALIAS}
                    autoComplete="off"
                  />
                  <input
                    data-testid={`developer-pipe-sql-table-name-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_TABLE_NAME} ${i + 1}`}
                    value={row.table || ""}
                    onChange={(e) => updateSqlTableRow(i, { table: e.target.value })}
                    disabled={fieldsLocked || sqlBusy}
                    style={{ ...textInput, maxWidth: "220px" }}
                    placeholder={DEV_MSG.PIPE_SQL_TANK_TABLE_NAME}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid={`developer-pipe-sql-table-remove-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_TABLE_REMOVE} ${i + 1}`}
                    disabled={fieldsLocked || sqlBusy || sqlTables.length <= 1}
                    onClick={() =>
                      setSqlTables((rows) => rows.filter((_, ri) => ri !== i))
                    }
                    style={
                      sqlBusy || sqlTables.length <= 1 ? disabledSecondary : secondaryButton
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div style={{ marginBottom: "12px" }}>
                <button
                  type="button"
                  data-testid="developer-pipe-sql-table-add"
                  aria-label={DEV_MSG.PIPE_SQL_TANK_TABLE_ADD}
                  disabled={fieldsLocked || sqlBusy}
                  onClick={() => setSqlTables((rows) => [...rows, emptySqlTableRow()])}
                  style={sqlBusy ? disabledSecondary : secondaryButton}
                >
                  {DEV_MSG.PIPE_SQL_TANK_TABLE_ADD}
                </button>
              </div>
              <h4 style={{ fontSize: "0.95rem" }}>{DEV_MSG.PIPE_SQL_TANK_JOINS}</h4>
              {sqlJoins.map((row, i) => (
                <div
                  key={i}
                  style={{ marginBottom: "12px", display: "flex", flexWrap: "wrap", gap: "8px" }}
                >
                  <select
                    data-testid={`developer-pipe-sql-join-type-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_JOIN_TYPE} ${i + 1}`}
                    value={(row.joinType || "INNER").toUpperCase()}
                    onChange={(e) => updateSqlJoinRow(i, { joinType: e.target.value })}
                    disabled={fieldsLocked || sqlBusy}
                    style={{ ...textInput, maxWidth: "140px" }}
                  >
                    <option value="INNER">INNER</option>
                    <option value="LEFT">LEFT</option>
                    <option value="RIGHT">RIGHT</option>
                    <option value="FULL">FULL</option>
                  </select>
                  <CatalogPickSelect
                    selectTestId={`developer-pipe-sql-join-left-pick-${i}`}
                    ariaLabel={`${DEV_MSG.PIPE_CATALOG_COLUMN_PICK} ${DEV_MSG.PIPE_SQL_TANK_JOIN_LEFT} ${i + 1}`}
                    value={row.left || ""}
                    options={catalogQualifiedColumns}
                    onChange={(v) => updateSqlJoinRow(i, { left: v })}
                    disabled={fieldsLocked || sqlBusy}
                    placeholder={DEV_MSG.PIPE_CATALOG_COLUMN_PICK}
                  />
                  <input
                    data-testid={`developer-pipe-sql-join-left-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_JOIN_LEFT} ${i + 1}`}
                    value={row.left || ""}
                    onChange={(e) => updateSqlJoinRow(i, { left: e.target.value })}
                    disabled={fieldsLocked || sqlBusy}
                    style={{ ...textInput, maxWidth: "180px" }}
                    placeholder={DEV_MSG.PIPE_SQL_TANK_JOIN_LEFT}
                    autoComplete="off"
                  />
                  <CatalogPickSelect
                    selectTestId={`developer-pipe-sql-join-right-pick-${i}`}
                    ariaLabel={`${DEV_MSG.PIPE_CATALOG_COLUMN_PICK} ${DEV_MSG.PIPE_SQL_TANK_JOIN_RIGHT} ${i + 1}`}
                    value={row.right || ""}
                    options={catalogQualifiedColumns}
                    onChange={(v) => updateSqlJoinRow(i, { right: v })}
                    disabled={fieldsLocked || sqlBusy}
                    placeholder={DEV_MSG.PIPE_CATALOG_COLUMN_PICK}
                  />
                  <input
                    data-testid={`developer-pipe-sql-join-right-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_JOIN_RIGHT} ${i + 1}`}
                    value={row.right || ""}
                    onChange={(e) => updateSqlJoinRow(i, { right: e.target.value })}
                    disabled={fieldsLocked || sqlBusy}
                    style={{ ...textInput, maxWidth: "180px" }}
                    placeholder={DEV_MSG.PIPE_SQL_TANK_JOIN_RIGHT}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid={`developer-pipe-sql-join-remove-${i}`}
                    aria-label={`${DEV_MSG.PIPE_SQL_TANK_JOIN_REMOVE} ${i + 1}`}
                    disabled={fieldsLocked || sqlBusy}
                    onClick={() => setSqlJoins((rows) => rows.filter((_, ri) => ri !== i))}
                    style={sqlBusy ? disabledSecondary : secondaryButton}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div style={{ marginBottom: "12px" }}>
                <button
                  type="button"
                  data-testid="developer-pipe-sql-join-add"
                  aria-label={DEV_MSG.PIPE_SQL_TANK_JOIN_ADD}
                  disabled={fieldsLocked || sqlBusy}
                  onClick={() => setSqlJoins((rows) => [...rows, emptySqlJoinRow()])}
                  style={sqlBusy ? disabledSecondary : secondaryButton}
                >
                  {DEV_MSG.PIPE_SQL_TANK_JOIN_ADD}
                </button>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-sql-tank-save"
                aria-label={DEV_MSG.PIPE_SQL_TANK_SAVE}
                disabled={fieldsLocked || sqlBusy}
                onClick={() => void onSaveSqlBackendTank()}
                style={sqlBusy ? disabledPrimary : primaryButton}
              >
                {sqlBusy ? DEV_MSG.PIPE_SQL_TANK_SAVING : DEV_MSG.PIPE_SQL_TANK_SAVE}
              </button>
              {sqlNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-sql-tank-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {sqlNotice}
                </div>
              ) : null}
              {sqlError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-sql-tank-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {sqlError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-selector">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_SELECTOR}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_SELECTOR_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-selector-native" style={fieldLabel}>
                  {DEV_MSG.PIPE_SELECTOR_NATIVE}
                </label>
                <textarea
                  id="developer-pipe-selector-native"
                  data-testid="developer-pipe-selector-native"
                  value={selectorNative}
                  onChange={(e) => setSelectorNative(e.target.value)}
                  disabled={fieldsLocked || selectorBusy}
                  style={jsonTextarea}
                  placeholder={DEV_MSG.PIPE_SELECTOR_NATIVE_PLACEHOLDER}
                  spellCheck={false}
                />
                <p
                  data-testid="developer-pipe-selector-native-hint"
                  style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
                >
                  {DEV_MSG.PIPE_SELECTOR_NATIVE_TOKENS}
                </p>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-selector-distinct"
                  style={{ display: "flex", alignItems: "center", gap: "6px" }}
                >
                  <input
                    id="developer-pipe-selector-distinct"
                    type="checkbox"
                    data-testid="developer-pipe-selector-distinct"
                    checked={selectorUnique}
                    onChange={(e) => setSelectorUnique(e.target.checked)}
                    disabled={fieldsLocked || selectorBusy}
                  />
                  {DEV_MSG.PIPE_SELECTOR_DISTINCT}
                </label>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-selector-save"
                aria-label={DEV_MSG.PIPE_SELECTOR_SAVE}
                disabled={fieldsLocked || selectorBusy}
                onClick={() => void onSaveSelector()}
                style={fieldsLocked || selectorBusy ? disabledPrimary : primaryButton}
              >
                {selectorBusy ? DEV_MSG.PIPE_SELECTOR_SAVING : DEV_MSG.PIPE_SELECTOR_SAVE}
              </button>
              {selectorNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-selector-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {selectorNotice}
                </div>
              ) : null}
              {selectorError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-selector-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {selectorError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-page-tank">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_PAGE_TANK}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_PAGE_TANK_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-page-tank-schema" style={fieldLabel}>
                  {DEV_MSG.PIPE_PAGE_TANK_SCHEMA}
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <CatalogPickSelect
                    selectTestId="developer-pipe-page-tank-schema-pick"
                    ariaLabel={DEV_MSG.PIPE_CATALOG_SCHEMA_PICK}
                    value={pageTankSchema}
                    options={pipelineCatalog.schemaFiles}
                    onChange={(v) => setPageTankSchema(v)}
                    disabled={fieldsLocked || pageTankBusy}
                    placeholder={DEV_MSG.PIPE_CATALOG_SCHEMA_PICK}
                  />
                  <input
                    id="developer-pipe-page-tank-schema"
                    data-testid="developer-pipe-page-tank-schema"
                    value={pageTankSchema}
                    onChange={(e) => setPageTankSchema(e.target.value)}
                    disabled={fieldsLocked || pageTankBusy}
                    style={textInput}
                    placeholder={DEV_MSG.PIPE_PAGE_TANK_SCHEMA_PLACEHOLDER}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-page-tank-action-field" style={fieldLabel}>
                  {DEV_MSG.PIPE_PAGE_TANK_ACTION_FIELD}
                </label>
                <input
                  id="developer-pipe-page-tank-action-field"
                  data-testid="developer-pipe-page-tank-action-field"
                  value={pageTankActionField}
                  onChange={(e) => setPageTankActionField(e.target.value)}
                  disabled={fieldsLocked || pageTankBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <p
                style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                data-testid="developer-pipe-page-tank-json-schema-hint"
              >
                {DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-page-tank-json-schema" style={fieldLabel}>
                  {DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA}
                </label>
                <textarea
                  id="developer-pipe-page-tank-json-schema"
                  data-testid="developer-pipe-page-tank-json-schema"
                  value={pageTankJsonSchema}
                  onChange={(e) => setPageTankJsonSchema(e.target.value)}
                  disabled={fieldsLocked || pageTankBusy}
                  style={{ ...textInput, width: "100%", minHeight: "96px" }}
                  placeholder={DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_PLACEHOLDER}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-page-tank-json-schema-ref" style={fieldLabel}>
                  {DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_REF}
                </label>
                <input
                  id="developer-pipe-page-tank-json-schema-ref"
                  data-testid="developer-pipe-page-tank-json-schema-ref"
                  value={pageTankJsonSchemaRef}
                  onChange={(e) => setPageTankJsonSchemaRef(e.target.value)}
                  disabled={fieldsLocked || pageTankBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_REF_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-page-tank-json-schema-enabled"
                  style={{ display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <input
                    id="developer-pipe-page-tank-json-schema-enabled"
                    data-testid="developer-pipe-page-tank-json-schema-enabled"
                    type="checkbox"
                    checked={pageTankJsonSchemaEnabled}
                    onChange={(e) => setPageTankJsonSchemaEnabled(e.target.checked)}
                    disabled={fieldsLocked || pageTankBusy}
                  />
                  {DEV_MSG.PIPE_PAGE_TANK_JSON_SCHEMA_ENABLED}
                </label>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-page-tank-save"
                aria-label={DEV_MSG.PIPE_PAGE_TANK_SAVE}
                disabled={fieldsLocked || pageTankBusy}
                onClick={() => void onSavePageTank()}
                style={fieldsLocked || pageTankBusy ? disabledPrimary : primaryButton}
              >
                {pageTankBusy ? DEV_MSG.PIPE_PAGE_TANK_SAVING : DEV_MSG.PIPE_PAGE_TANK_SAVE}
              </button>
              {pageTankNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-page-tank-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {pageTankNotice}
                </div>
              ) : null}
              {pageTankError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-page-tank-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {pageTankError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-webhook">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_WEBHOOK}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_WEBHOOK_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-webhook-pre" style={fieldLabel}>
                  {DEV_MSG.PIPE_WEBHOOK_PRE}
                </label>
                <input
                  id="developer-pipe-webhook-pre"
                  data-testid="developer-pipe-webhook-pre"
                  value={webhookPreUrl}
                  onChange={(e) => setWebhookPreUrl(e.target.value)}
                  disabled={fieldsLocked || webhookBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_WEBHOOK_URL_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-webhook-post" style={fieldLabel}>
                  {DEV_MSG.PIPE_WEBHOOK_POST}
                </label>
                <input
                  id="developer-pipe-webhook-post"
                  data-testid="developer-pipe-webhook-post"
                  value={webhookPostUrl}
                  onChange={(e) => setWebhookPostUrl(e.target.value)}
                  disabled={fieldsLocked || webhookBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_WEBHOOK_URL_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <button
                type="button"
                data-testid="developer-pipe-webhook-save"
                aria-label={DEV_MSG.PIPE_WEBHOOK_SAVE}
                disabled={fieldsLocked || webhookBusy}
                onClick={() => void onSaveWebhookHooks()}
                style={webhookBusy ? disabledPrimary : primaryButton}
              >
                {webhookBusy ? DEV_MSG.PIPE_WEBHOOK_SAVING : DEV_MSG.PIPE_WEBHOOK_SAVE}
              </button>
              {webhookNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-webhook-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {webhookNotice}
                </div>
              ) : null}
              {webhookError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-webhook-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {webhookError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <PipelineHooksEditor
              draft={{ pre: hooksPre, post: hooksPost }}
              onChange={(next) => {
                setHooksPre(next.pre);
                setHooksPost(next.post);
              }}
              disabled={fieldsLocked}
              busy={hooksBusy}
              extensionCatalog={extensionCatalog}
              extensionCatalogError={extensionCatalogError}
              onSave={() => void onSaveHooks()}
              notice={hooksNotice}
              error={hooksError}
            />
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-binary">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_BINARY}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_BINARY_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-path" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_PATH}
                </label>
                <input
                  id="developer-pipe-binary-path"
                  data-testid="developer-pipe-binary-path"
                  value={binaryPath}
                  onChange={(e) => setBinaryPath(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_BINARY_PATH_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-type" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_CONTENT_TYPE}
                </label>
                <input
                  id="developer-pipe-binary-type"
                  data-testid="developer-pipe-binary-type"
                  value={binaryContentType}
                  onChange={(e) => setBinaryContentType(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_BINARY_SQL_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-sql-table" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_SQL_TABLE}
                </label>
                <input
                  id="developer-pipe-binary-sql-table"
                  data-testid="developer-pipe-binary-sql-table"
                  value={binarySqlTable}
                  onChange={(e) => setBinarySqlTable(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-sql-column" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_SQL_COLUMN}
                </label>
                <input
                  id="developer-pipe-binary-sql-column"
                  data-testid="developer-pipe-binary-sql-column"
                  value={binarySqlBlobColumn}
                  onChange={(e) => setBinarySqlBlobColumn(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-sql-key-column" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_SQL_KEY_COLUMN}
                </label>
                <input
                  id="developer-pipe-binary-sql-key-column"
                  data-testid="developer-pipe-binary-sql-key-column"
                  value={binarySqlKeyColumn}
                  onChange={(e) => setBinarySqlKeyColumn(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-sql-key-param" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_SQL_KEY_PARAM}
                </label>
                <input
                  id="developer-pipe-binary-sql-key-param"
                  data-testid="developer-pipe-binary-sql-key-param"
                  value={binarySqlKeyParam}
                  onChange={(e) => setBinarySqlKeyParam(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-disposition" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_DISPOSITION}
                </label>
                <select
                  id="developer-pipe-binary-disposition"
                  data-testid="developer-pipe-binary-disposition"
                  value={binaryDisposition}
                  onChange={(e) => setBinaryDisposition(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                >
                  <option value="">{""}</option>
                  <option value="attachment">attachment</option>
                  <option value="inline">inline</option>
                </select>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-binary-filename" style={fieldLabel}>
                  {DEV_MSG.PIPE_BINARY_FILENAME}
                </label>
                <input
                  id="developer-pipe-binary-filename"
                  data-testid="developer-pipe-binary-filename"
                  value={binaryFilename}
                  onChange={(e) => setBinaryFilename(e.target.value)}
                  disabled={fieldsLocked || binaryBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <button
                type="button"
                data-testid="developer-pipe-binary-save"
                aria-label={DEV_MSG.PIPE_BINARY_SAVE}
                disabled={fieldsLocked || binaryBusy}
                onClick={() => void onSaveBinaryResource()}
                style={binaryBusy ? disabledPrimary : primaryButton}
              >
                {binaryBusy ? DEV_MSG.PIPE_BINARY_SAVING : DEV_MSG.PIPE_BINARY_SAVE}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-binary-retrieve"
                aria-label={DEV_MSG.PIPE_BINARY_RETRIEVE}
                disabled={fieldsLocked || binaryBusy}
                onClick={() => void onRetrieveBinary()}
                style={{
                  ...(binaryBusy ? disabledPrimary : primaryButton),
                  marginLeft: "8px",
                }}
              >
                {binaryBusy ? DEV_MSG.PIPE_BINARY_RETRIEVING : DEV_MSG.PIPE_BINARY_RETRIEVE}
              </button>
              {binaryBytes && binaryBytes.length > 0 ? (
                <button
                  type="button"
                  data-testid="developer-pipe-binary-download"
                  aria-label={DEV_MSG.PIPE_BINARY_DOWNLOAD}
                  disabled={fieldsLocked || binaryBusy}
                  onClick={onDownloadBinary}
                  style={{
                    ...(binaryBusy ? disabledPrimary : primaryButton),
                    marginLeft: "8px",
                  }}
                >
                  {DEV_MSG.PIPE_BINARY_DOWNLOAD}
                </button>
              ) : null}
              {binaryNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-binary-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {binaryNotice}
                </div>
              ) : null}
              {binaryError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-binary-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {binaryError}
                </div>
              ) : null}
              {binaryPreview ? (
                <pre
                  data-testid="developer-pipe-binary-preview"
                  style={{
                    marginTop: "12px",
                    padding: "8px",
                    overflow: "auto",
                    maxHeight: "12rem",
                    background: catalogColors.surface,
                    fontSize: "0.85rem",
                  }}
                >
                  {binaryPreview}
                </pre>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-result-page">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_RESULT_PAGE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_RESULT_PAGE_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-result-page-uri" style={fieldLabel}>
                  {DEV_MSG.PIPE_RESULT_PAGE_STYLESHEET}
                </label>
                <input
                  id="developer-pipe-result-page-uri"
                  data-testid="developer-pipe-result-page-uri"
                  value={resultPageUri}
                  onChange={(e) => setResultPageUri(e.target.value)}
                  disabled={fieldsLocked || resultPageBusy}
                  style={textInput}
                  placeholder={DEV_MSG.PIPE_RESULT_PAGE_STYLESHEET_PLACEHOLDER}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-result-page-extension" style={fieldLabel}>
                  {DEV_MSG.PIPE_RESULT_PAGE_EXTENSION}
                </label>
                <input
                  id="developer-pipe-result-page-extension"
                  data-testid="developer-pipe-result-page-extension"
                  value={resultPageExtension}
                  onChange={(e) => setResultPageExtension(e.target.value)}
                  disabled={fieldsLocked || resultPageBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-result-page-mime" style={fieldLabel}>
                  {DEV_MSG.PIPE_RESULT_PAGE_MIME}
                </label>
                <input
                  id="developer-pipe-result-page-mime"
                  data-testid="developer-pipe-result-page-mime"
                  value={resultPageMime}
                  onChange={(e) => setResultPageMime(e.target.value)}
                  disabled={fieldsLocked || resultPageBusy}
                  style={textInput}
                  autoComplete="off"
                />
              </div>
              <button
                type="button"
                data-testid="developer-pipe-result-page-save"
                aria-label={DEV_MSG.PIPE_RESULT_PAGE_SAVE}
                disabled={fieldsLocked || resultPageBusy}
                onClick={() => void onSaveResultPage()}
                style={resultPageBusy ? disabledPrimary : primaryButton}
              >
                {resultPageBusy ? DEV_MSG.PIPE_RESULT_PAGE_SAVING : DEV_MSG.PIPE_RESULT_PAGE_SAVE}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-result-page-clear"
                aria-label={DEV_MSG.PIPE_RESULT_PAGE_CLEAR}
                disabled={fieldsLocked || resultPageBusy}
                onClick={() => void onClearResultPage()}
                style={{
                  ...(resultPageBusy ? disabledPrimary : primaryButton),
                  marginLeft: "8px",
                }}
              >
                {resultPageBusy ? DEV_MSG.PIPE_RESULT_PAGE_CLEARING : DEV_MSG.PIPE_RESULT_PAGE_CLEAR}
              </button>
              {resultPageNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-result-page-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {resultPageNotice}
                </div>
              ) : null}
              {resultPageError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-result-page-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {resultPageError}
                </div>
              ) : null}
                </section>
              ) : null}
            </>
          ),
        },
        {
          id: "processing",
          label: DEV_MSG.PIPE_TAB_PROCESSING,
          content: (
            <>
              {isAdmin ? (
                <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-filter">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_FILTER}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_FILTER_HINT}
              </p>
              <FilterGroupEditor
                group={ensureNestedFilterGroup(filterGroup)}
                path={[]}
                disabled={fieldsLocked || filterBusy}
                leftOptions={catalogQualifiedColumns}
                onPatchNode={(nodePath, patch) =>
                  setFilterGroup((g) =>
                    patchFilterNodeAtPath(ensureNestedFilterGroup(g), nodePath, patch),
                  )
                }
                onSetGroupOp={(groupPath, op) =>
                  setFilterGroup((g) =>
                    setFilterGroupOpAtPath(ensureNestedFilterGroup(g), groupPath, op),
                  )
                }
                onAddPredicate={(groupPath) =>
                  setFilterGroup((g) =>
                    addFilterPredicateAtGroupPath(ensureNestedFilterGroup(g), groupPath),
                  )
                }
                onAddGroup={(groupPath) =>
                  setFilterGroup((g) =>
                    addFilterGroupAtGroupPath(ensureNestedFilterGroup(g), groupPath),
                  )
                }
                onRemoveChild={(childPath) =>
                  setFilterGroup((g) =>
                    removeFilterChildAtPath(ensureNestedFilterGroup(g), childPath),
                  )
                }
              />
              <button
                type="button"
                data-testid="developer-pipe-filter-save"
                aria-label={DEV_MSG.PIPE_FILTER_SAVE}
                disabled={fieldsLocked || filterBusy}
                onClick={() => void onSaveFilterGroup()}
                style={filterBusy ? disabledPrimary : primaryButton}
              >
                {filterBusy ? DEV_MSG.PIPE_FILTER_SAVING : DEV_MSG.PIPE_FILTER_SAVE}
              </button>
              {filterNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-filter-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {filterNotice}
                </div>
              ) : null}
              {filterError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-filter-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {filterError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-mapper">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_MAPPER}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_MAPPER_HINT}
              </p>
              {mapperRows.map((row, i) => (
                <div
                  key={i}
                  style={{ marginBottom: "12px", display: "flex", flexWrap: "wrap", gap: "8px" }}
                >
                  <input
                    data-testid={`developer-pipe-mapper-doc-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_DOC} ${i + 1}`}
                    value={row.documentField || ""}
                    onChange={(e) => updateMapperRow(i, { documentField: e.target.value })}
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "180px" }}
                    autoComplete="off"
                  />
                  <CatalogPickSelect
                    selectTestId={`developer-pipe-mapper-backend-pick-${i}`}
                    ariaLabel={`${DEV_MSG.PIPE_MAPPER_BACKEND_PICK} ${i + 1}`}
                    value={row.backend || ""}
                    options={catalogBackendOptions}
                    onChange={(v) =>
                      updateMapperRow(i, { backend: v, backendKind: "COLUMN" })
                    }
                    disabled={fieldsLocked || mapperBusy}
                    placeholder={DEV_MSG.PIPE_MAPPER_BACKEND_PICK}
                  />
                  <input
                    data-testid={`developer-pipe-mapper-backend-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_BACKEND} ${i + 1}`}
                    value={row.backend || ""}
                    onChange={(e) => updateMapperRow(i, { backend: e.target.value })}
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "180px" }}
                    autoComplete="off"
                  />
                  <select
                    data-testid={`developer-pipe-mapper-kind-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_KIND} ${i + 1}`}
                    value={row.backendKind || "OTHER"}
                    onChange={(e) => updateMapperRow(i, { backendKind: e.target.value })}
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "140px" }}
                  >
                    <option value="COLUMN">COLUMN</option>
                    <option value="EXTENSION">EXTENSION</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                  <select
                    data-testid={`developer-pipe-mapper-transform-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_TRANSFORM} ${i + 1}`}
                    value={(row.transform || "").toLowerCase()}
                    onChange={(e) => updateMapperRow(i, { transform: e.target.value })}
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "140px" }}
                  >
                    <option value="">identity</option>
                    <optgroup label={DEV_MSG.PIPE_MAPPER_TRANSFORM_GROUP}>
                      {transformOptions.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </optgroup>
                    {catalogUdfOptions.length > 0 ? (
                      <optgroup label={DEV_MSG.PIPE_MAPPER_UDF_GROUP}>
                        {catalogUdfOptions.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                  <input
                    data-testid={`developer-pipe-mapper-args-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS} ${i + 1}`}
                    value={(row.transformArgs || []).join(",")}
                    onChange={(e) =>
                      updateMapperRow(i, {
                        transformArgs:
                          e.target.value === "" ? [] : e.target.value.split(","),
                      })
                    }
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "160px" }}
                    placeholder={DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS}
                    autoComplete="off"
                  />
                  <MapperArgPicker
                    index={i}
                    disabled={fieldsLocked || mapperBusy}
                    onAdd={(token) =>
                      updateMapperRow(i, {
                        transformArgs: [...(row.transformArgs || []), token],
                      })
                    }
                  />
                  <input
                    data-testid={`developer-pipe-mapper-condition-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_CONDITION} ${i + 1}`}
                    value={row.condition || ""}
                    onChange={(e) => updateMapperRow(i, { condition: e.target.value })}
                    disabled={fieldsLocked || mapperBusy}
                    style={{ ...textInput, maxWidth: "180px" }}
                    placeholder="qty > 5"
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid={`developer-pipe-mapper-up-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_MOVE_UP} ${i + 1}`}
                    disabled={fieldsLocked || mapperBusy || i === 0}
                    onClick={() => moveMapperRow(i, -1)}
                    style={mapperBusy || i === 0 ? disabledSecondary : secondaryButton}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    data-testid={`developer-pipe-mapper-down-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_MOVE_DOWN} ${i + 1}`}
                    disabled={fieldsLocked || mapperBusy || i === mapperRows.length - 1}
                    onClick={() => moveMapperRow(i, 1)}
                    style={
                      mapperBusy || i === mapperRows.length - 1
                        ? disabledSecondary
                        : secondaryButton
                    }
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    data-testid={`developer-pipe-mapper-remove-${i}`}
                    aria-label={`${DEV_MSG.PIPE_MAPPER_REMOVE_ROW} ${i + 1}`}
                    disabled={fieldsLocked || mapperBusy}
                    onClick={() =>
                      setMapperRows((rows) => rows.filter((_, ri) => ri !== i))
                    }
                    style={mapperBusy ? disabledSecondary : secondaryButton}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div style={{ marginBottom: "12px", display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  data-testid="developer-pipe-mapper-add"
                  aria-label={DEV_MSG.PIPE_MAPPER_ADD_ROW}
                  disabled={fieldsLocked || mapperBusy}
                  onClick={() => setMapperRows((rows) => [...rows, emptyMapperRow()])}
                  style={mapperBusy ? disabledSecondary : secondaryButton}
                >
                  {DEV_MSG.PIPE_MAPPER_ADD_ROW}
                </button>
                <button
                  type="button"
                  data-testid="developer-pipe-mapper-clear"
                  aria-label={DEV_MSG.PIPE_MAPPER_CLEAR}
                  disabled={fieldsLocked || mapperBusy || mapperRows.length === 0}
                  onClick={() => setMapperRows([])}
                  style={
                    mapperBusy || mapperRows.length === 0 ? disabledSecondary : secondaryButton
                  }
                >
                  {DEV_MSG.PIPE_MAPPER_CLEAR}
                </button>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-mapper-guess-fields" style={fieldLabel}>
                  {DEV_MSG.PIPE_MAPPER_GUESS_FIELDS}
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <input
                    id="developer-pipe-mapper-guess-fields"
                    data-testid="developer-pipe-mapper-guess-fields"
                    value={guessDocFields}
                    onChange={(e) => setGuessDocFields(e.target.value)}
                    disabled={fieldsLocked || mapperGuessBusy}
                    style={{ ...textInput, maxWidth: "260px" }}
                    placeholder={DEV_MSG.PIPE_MAPPER_GUESS_FIELDS_PLACEHOLDER}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid="developer-pipe-mapper-guess"
                    aria-label={DEV_MSG.PIPE_MAPPER_GUESS}
                    disabled={fieldsLocked || mapperGuessBusy}
                    onClick={() => void onGuessMapper()}
                    style={fieldsLocked || mapperGuessBusy ? disabledPrimary : secondaryButton}
                  >
                    {mapperGuessBusy
                      ? DEV_MSG.PIPE_MAPPER_GUESSING
                      : DEV_MSG.PIPE_MAPPER_GUESS}
                  </button>
                </div>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-mapper-allow-empty"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.9rem",
                  }}
                >
                  <input
                    id="developer-pipe-mapper-allow-empty"
                    data-testid="developer-pipe-mapper-allow-empty"
                    type="checkbox"
                    checked={mapperAllowEmpty}
                    onChange={(e) => setMapperAllowEmpty(e.target.checked)}
                    disabled={fieldsLocked || mapperBusy}
                  />
                  {DEV_MSG.PIPE_MAPPER_ALLOW_EMPTY}
                </label>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-mapper-save"
                aria-label={DEV_MSG.PIPE_MAPPER_SAVE}
                disabled={fieldsLocked || mapperBusy}
                onClick={() => void onSaveMapper()}
                style={mapperBusy ? disabledPrimary : primaryButton}
              >
                {mapperBusy ? DEV_MSG.PIPE_MAPPER_SAVING : DEV_MSG.PIPE_MAPPER_SAVE}
              </button>
              {mapperNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-mapper-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {mapperNotice}
                </div>
              ) : null}
              {mapperError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-mapper-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {mapperError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-updater">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_UPDATER}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_UPDATER_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-updater-allow-insert"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.9rem",
                    marginBottom: "8px",
                  }}
                >
                  <input
                    id="developer-pipe-updater-allow-insert"
                    data-testid="developer-pipe-updater-allow-insert"
                    type="checkbox"
                    checked={updaterInsert}
                    onChange={(e) => setUpdaterInsert(e.target.checked)}
                    disabled={fieldsLocked || updaterBusy}
                  />
                  {DEV_MSG.PIPE_UPDATER_ALLOW_INSERT}
                </label>
                <label
                  htmlFor="developer-pipe-updater-allow-update"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.9rem",
                    marginBottom: "8px",
                  }}
                >
                  <input
                    id="developer-pipe-updater-allow-update"
                    data-testid="developer-pipe-updater-allow-update"
                    type="checkbox"
                    checked={updaterUpdate}
                    onChange={(e) => setUpdaterUpdate(e.target.checked)}
                    disabled={fieldsLocked || updaterBusy}
                  />
                  {DEV_MSG.PIPE_UPDATER_ALLOW_UPDATE}
                </label>
                <label
                  htmlFor="developer-pipe-updater-allow-delete"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "0.9rem",
                  }}
                >
                  <input
                    id="developer-pipe-updater-allow-delete"
                    data-testid="developer-pipe-updater-allow-delete"
                    type="checkbox"
                    checked={updaterDelete}
                    onChange={(e) => setUpdaterDelete(e.target.checked)}
                    disabled={fieldsLocked || updaterBusy}
                  />
                  {DEV_MSG.PIPE_UPDATER_ALLOW_DELETE}
                </label>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-updater-key-columns"
                  style={{
                    display: "block",
                    fontSize: "0.9rem",
                    marginBottom: "4px",
                  }}
                >
                  {DEV_MSG.PIPE_UPDATER_KEY_COLUMNS}
                </label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <CatalogPickSelect
                    selectTestId="developer-pipe-updater-key-pick"
                    ariaLabel={DEV_MSG.PIPE_UPDATER_KEY_PICK}
                    value=""
                    options={multiTableTank ? catalogQualifiedColumns : catalogBackendOptions}
                    onChange={(v) => setUpdaterKeyColumns((cur) => appendCommaToken(cur, v))}
                    disabled={fieldsLocked || updaterBusy}
                    placeholder={DEV_MSG.PIPE_UPDATER_KEY_PICK}
                  />
                  <input
                    id="developer-pipe-updater-key-columns"
                    data-testid="developer-pipe-updater-key-columns"
                    type="text"
                    value={updaterKeyColumns}
                    onChange={(e) => setUpdaterKeyColumns(e.target.value)}
                    disabled={fieldsLocked || updaterBusy}
                    placeholder={
                      multiTableTank
                        ? DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_MULTI_PLACEHOLDER
                        : DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_PLACEHOLDER
                    }
                    style={{ width: "100%", maxWidth: "28rem" }}
                  />
                </div>
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "4px 0 0" }}>
                  {DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_HINT}
                </p>
                {multiTableTank ? (
                  <p
                    data-testid="developer-pipe-updater-key-multi-hint"
                    style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "4px 0 0" }}
                  >
                    {DEV_MSG.PIPE_UPDATER_KEY_COLUMNS_MULTI_HINT}
                  </p>
                ) : null}
                {catalogPrimaryKeys.length > 0 ? (
                  <p
                    data-testid="developer-pipe-updater-key-catalog-hint"
                    style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "4px 0 0" }}
                  >
                    {DEV_MSG.PIPE_UPDATER_KEY_PK_HINT}: {catalogPrimaryKeys.join(", ")}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                data-testid="developer-pipe-updater-save"
                aria-label={DEV_MSG.PIPE_UPDATER_SAVE}
                disabled={fieldsLocked || updaterBusy}
                onClick={() => void onSaveUpdater()}
                style={updaterBusy ? disabledPrimary : primaryButton}
              >
                {updaterBusy ? DEV_MSG.PIPE_UPDATER_SAVING : DEV_MSG.PIPE_UPDATER_SAVE}
              </button>
              {updaterNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-updater-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {updaterNotice}
                </div>
              ) : null}
              {updaterError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-updater-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {updaterError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-tx-scope">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_TX_SCOPE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_TX_SCOPE_HINT}
              </p>
              {multiTableTank ? (
                <p
                  data-testid="developer-pipe-tx-scope-multi-hint"
                  style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
                >
                  {DEV_MSG.PIPE_TX_SCOPE_MULTI_HINT}
                </p>
              ) : null}
              <div style={{ marginBottom: "12px" }}>
                <label
                  htmlFor="developer-pipe-tx-scope-mode"
                  style={{ display: "block", marginBottom: "4px", fontSize: "0.9rem" }}
                >
                  {DEV_MSG.PIPE_TX_SCOPE_MODE}
                </label>
                <select
                  id="developer-pipe-tx-scope-mode"
                  data-testid="developer-pipe-tx-scope-mode"
                  value={txMode}
                  onChange={(e) => setTxMode(e.target.value)}
                  disabled={fieldsLocked || txBusy}
                  style={{ maxWidth: "28rem" }}
                >
                  <option value="none">{DEV_MSG.PIPE_TX_SCOPE_MODE_NONE}</option>
                  <option value="row">{DEV_MSG.PIPE_TX_SCOPE_MODE_ROW}</option>
                  <option value="all">{DEV_MSG.PIPE_TX_SCOPE_MODE_ALL}</option>
                </select>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-tx-scope-save"
                aria-label={DEV_MSG.PIPE_TX_SCOPE_SAVE}
                disabled={fieldsLocked || txBusy}
                onClick={() => void onSaveTransactionMode()}
                style={txBusy ? disabledPrimary : primaryButton}
              >
                {txBusy ? DEV_MSG.PIPE_TX_SCOPE_SAVING : DEV_MSG.PIPE_TX_SCOPE_SAVE}
              </button>
              {txNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-tx-scope-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {txNotice}
                </div>
              ) : null}
              {txError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-tx-scope-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {txError}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-pager">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_PAGER}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_PAGER_HINT}
              </p>
              {pagerLoading ? (
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid="developer-pipe-pager-loading"
                >
                  {DEV_MSG.PIPE_PAGER_LOADING}
                </p>
              ) : null}
              {pagerError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-pager-error"
                  style={errorAlert}
                >
                  {pagerError}
                </div>
              ) : null}
              {!pagerLoading && !pagerError && (!pager || (pager.present !== true && (pager.sort || []).length === 0)) ? (
                <p
                  style={{ color: catalogColors.empty }}
                  data-testid="developer-pipe-pager-empty"
                >
                  {DEV_MSG.PIPE_PAGER_EMPTY}
                </p>
              ) : null}
              {!pagerLoading && !pagerError && pager && pager.present === true ? (
                <dl style={metaGrid} data-testid="developer-pipe-pager-values">
                  <dt>{DEV_MSG.PIPE_PAGER_SIZE}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>
                    {pager.maxRowsPerPage === -1
                      ? DEV_MSG.PIPE_PAGER_ALL
                      : String(pager.maxRowsPerPage ?? 0)}
                  </dd>
                  <dt>{DEV_MSG.PIPE_PAGER_MAX_PAGES}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>
                    {pager.maxPages === -1
                      ? DEV_MSG.PIPE_PAGER_ALL
                      : String(pager.maxPages ?? 0)}
                  </dd>
                  <dt>{DEV_MSG.PIPE_PAGER_MAX_LINKS}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>
                    {pager.maxPageLinks === -1
                      ? DEV_MSG.PIPE_PAGER_ALL
                      : String(pager.maxPageLinks ?? 0)}
                  </dd>
                </dl>
              ) : null}
              {!pagerLoading && !pagerError && pager && (pager.sort || []).length > 0 ? (
                <>
                  <h4 style={{ fontSize: "0.95rem", margin: "12px 0 8px" }}>
                    {DEV_MSG.PIPE_PAGER_SORT}
                  </h4>
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-pipe-pager-sort"
                      style={{
                        width: "100%",
                        maxWidth: "720px",
                        borderCollapse: "collapse",
                        fontSize: "0.85rem",
                      }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_PAGER_COL_COLUMN}</th>
                          <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_PAGER_COL_DIRECTION}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(pager.sort || []).map((entry, i) => (
                          <tr
                            key={`${entry.column || "sort"}-${i}`}
                            style={tableRow}
                            data-testid={`developer-pipe-pager-sort-row-${i}`}
                          >
                            <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                              {entry.column || "—"}
                            </td>
                            <td style={{ padding: "6px 8px" }}>
                              {entry.ascending === true
                                ? DEV_MSG.PIPE_PAGER_ASC
                                : DEV_MSG.PIPE_PAGER_DESC}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
              {!pagerLoading && !pagerError && pager && pager.present === true && (pager.sort || []).length === 0 ? (
                <p
                  style={{ color: catalogColors.empty, fontSize: "0.9rem" }}
                  data-testid="developer-pipe-pager-sort-empty"
                >
                  {DEV_MSG.PIPE_PAGER_SORT_EMPTY}
                </p>
              ) : null}
              <div style={{ marginTop: "12px", paddingTop: "10px", borderTop: `1px solid ${catalogColors.softBorder}` }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "8px" }}>
                  <label style={{ fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_PAGER_SIZE}:{" "}
                    <input
                      type="number"
                      data-testid="developer-pipe-pager-rows"
                      value={pagerRowsInput}
                      disabled={fieldsLocked || pagerBusy}
                      onChange={(e) => setPagerRowsInput(e.target.value)}
                      style={{ ...textInput, maxWidth: "90px" }}
                    />
                  </label>
                  <label style={{ fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_PAGER_MAX_PAGES}:{" "}
                    <input
                      type="number"
                      data-testid="developer-pipe-pager-pages"
                      value={pagerPagesInput}
                      disabled={fieldsLocked || pagerBusy}
                      onChange={(e) => setPagerPagesInput(e.target.value)}
                      style={{ ...textInput, maxWidth: "90px" }}
                    />
                  </label>
                  <label style={{ fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_PAGER_MAX_LINKS}:{" "}
                    <input
                      type="number"
                      data-testid="developer-pipe-pager-links"
                      value={pagerLinksInput}
                      disabled={fieldsLocked || pagerBusy}
                      onChange={(e) => setPagerLinksInput(e.target.value)}
                      style={{ ...textInput, maxWidth: "90px" }}
                    />
                  </label>
                </div>
                <div style={{ marginBottom: "8px" }}>
                  <label htmlFor="developer-pipe-pager-sort-input" style={fieldLabel}>
                    {DEV_MSG.PIPE_PAGER_SORT_LINES}
                  </label>
                  <CatalogPickSelect
                    selectTestId="developer-pipe-pager-sort-pick"
                    ariaLabel={DEV_MSG.PIPE_PAGER_SORT_PICK}
                    value=""
                    options={catalogQualifiedColumns}
                    onChange={(v) => {
                      const value = (v || "").trim();
                      if (!value) return;
                      setPagerSortInput((cur) => {
                        const line = `${value}:asc`;
                        const existing = (cur || "").trim();
                        return existing ? `${existing}\n${line}` : line;
                      });
                    }}
                    disabled={fieldsLocked || pagerBusy}
                    placeholder={DEV_MSG.PIPE_PAGER_SORT_PICK}
                    style={{ marginBottom: "6px" }}
                  />
                  <textarea
                    id="developer-pipe-pager-sort-input"
                    data-testid="developer-pipe-pager-sort-input"
                    value={pagerSortInput}
                    disabled={fieldsLocked || pagerBusy}
                    onChange={(e) => setPagerSortInput(e.target.value)}
                    placeholder={DEV_MSG.PIPE_PAGER_SORT_PLACEHOLDER}
                    style={{ ...jsonTextarea, minHeight: "56px" }}
                    spellCheck={false}
                  />
                </div>
                <button
                  type="button"
                  data-testid="developer-pipe-pager-save"
                  aria-label={DEV_MSG.PIPE_PAGER_SAVE}
                  disabled={fieldsLocked || pagerBusy}
                  onClick={() => void onSavePager()}
                  style={pagerBusy ? disabledPrimary : primaryButton}
                >
                  {pagerBusy ? DEV_MSG.PIPE_PAGER_SAVING : DEV_MSG.PIPE_PAGER_SAVE}
                </button>
                {pagerNotice ? (
                  <div
                    role="status"
                    data-testid="developer-pipe-pager-notice"
                    style={{ ...successNotice, marginTop: "8px" }}
                  >
                    {pagerNotice}
                  </div>
                ) : null}
                {pagerSaveError ? (
                  <div
                    role="alert"
                    data-testid="developer-pipe-pager-save-error"
                    style={{ ...errorAlert, marginTop: "8px" }}
                  >
                    {pagerSaveError}
                  </div>
                ) : null}
              </div>
                </section>
              ) : null}
          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-cache">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_CACHE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_CACHE_HINT}
              </p>
              {cacheLoading ? (
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid="developer-pipe-cache-loading"
                >
                  {DEV_MSG.PIPE_CACHE_LOADING}
                </p>
              ) : null}
              {cacheError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-cache-error"
                  style={errorAlert}
                >
                  {cacheError}
                </div>
              ) : null}
              {!cacheLoading && !cacheError ? (
                <>
                  <div style={{ marginBottom: "8px" }}>
                    <label style={{ fontSize: "0.9rem", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <input
                        type="checkbox"
                        data-testid="developer-pipe-cache-enabled"
                        checked={cacheEnabled}
                        disabled={fieldsLocked || cacheBusy}
                        onChange={(e) => setCacheEnabled(e.target.checked)}
                      />
                      {DEV_MSG.PIPE_CACHE_ENABLED}
                    </label>
                  </div>
                  <div style={{ marginBottom: "8px" }}>
                    <label htmlFor="developer-pipe-cache-keys" style={fieldLabel}>
                      {DEV_MSG.PIPE_CACHE_KEYS}
                    </label>
                    <textarea
                      id="developer-pipe-cache-keys"
                      data-testid="developer-pipe-cache-keys"
                      value={cacheKeysInput}
                      disabled={fieldsLocked || cacheBusy}
                      onChange={(e) => setCacheKeysInput(e.target.value)}
                      placeholder={DEV_MSG.PIPE_CACHE_KEYS_PLACEHOLDER}
                      style={{ ...jsonTextarea, minHeight: "56px" }}
                      spellCheck={false}
                    />
                  </div>
                  <div style={{ marginBottom: "8px" }}>
                    <label htmlFor="developer-pipe-cache-deps" style={fieldLabel}>
                      {DEV_MSG.PIPE_CACHE_DEPS}
                    </label>
                    <textarea
                      id="developer-pipe-cache-deps"
                      data-testid="developer-pipe-cache-deps"
                      value={cacheDepsInput}
                      disabled={fieldsLocked || cacheBusy}
                      onChange={(e) => setCacheDepsInput(e.target.value)}
                      placeholder={DEV_MSG.PIPE_CACHE_DEPS_PLACEHOLDER}
                      style={{ ...jsonTextarea, minHeight: "56px" }}
                      spellCheck={false}
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-pipe-cache-save"
                    aria-label={DEV_MSG.PIPE_CACHE_SAVE}
                    disabled={fieldsLocked || cacheBusy}
                    onClick={() => void onSaveCache()}
                    style={cacheBusy ? disabledPrimary : primaryButton}
                  >
                    {cacheBusy ? DEV_MSG.PIPE_CACHE_SAVING : DEV_MSG.PIPE_CACHE_SAVE}
                  </button>
                  {cacheNotice ? (
                    <div
                      role="status"
                      data-testid="developer-pipe-cache-notice"
                      style={{ ...successNotice, marginTop: "8px" }}
                    >
                      {cacheNotice}
                    </div>
                  ) : null}
                  {cacheSaveError ? (
                    <div
                      role="alert"
                      data-testid="developer-pipe-cache-save-error"
                      style={{ ...errorAlert, marginTop: "8px" }}
                    >
                      {cacheSaveError}
                    </div>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}
            </>
          ),
        },
        {
          id: "runtime",
          label: DEV_MSG.PIPE_TAB_RUNTIME,
          count: problemRows.length > 0 ? problemRows.length : undefined,
          content: (
            <>
              {isAdmin ? (
                <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-tracing">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_TRACING}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_TRACING_HINT}
              </p>
              <label
                htmlFor="developer-pipe-tracing-enabled"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  marginBottom: "12px",
                  fontSize: "0.9rem",
                }}
              >
                <input
                  id="developer-pipe-tracing-enabled"
                  data-testid="developer-pipe-tracing-enabled"
                  type="checkbox"
                  checked={tracingEnabled}
                  onChange={(e) => setTracingEnabled(e.target.checked)}
                  disabled={fieldsLocked || tracingBusy}
                />
                {DEV_MSG.PIPE_TRACING_ENABLED}
              </label>
              <button
                type="button"
                data-testid="developer-pipe-tracing-save"
                aria-label={DEV_MSG.PIPE_TRACING_SAVE}
                disabled={fieldsLocked || tracingBusy}
                onClick={() => void onSaveTracing()}
                style={tracingBusy ? disabledPrimary : primaryButton}
              >
                {tracingBusy ? DEV_MSG.PIPE_TRACING_SAVING : DEV_MSG.PIPE_TRACING_SAVE}
              </button>
              {tracingNotice ? (
                <div
                  role="status"
                  data-testid="developer-pipe-tracing-notice"
                  style={{ ...successNotice, marginTop: "12px" }}
                >
                  {tracingNotice}
                </div>
              ) : null}
              {tracingError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-tracing-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {tracingError}
                </div>
              ) : null}
              <div style={{ marginTop: "16px" }} data-testid="developer-pipe-last-trace">
                <h4 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
                  {DEV_MSG.PIPE_TRACING_LAST}
                </h4>
                {lastTraceError ? (
                  <div
                    role="alert"
                    data-testid="developer-pipe-last-trace-error"
                    style={errorAlert}
                  >
                    {lastTraceError}
                  </div>
                ) : null}
                {!lastTrace && !lastTraceError ? (
                  <p
                    style={{ color: catalogColors.empty }}
                    data-testid="developer-pipe-last-trace-empty"
                  >
                    {DEV_MSG.PIPE_TRACING_LAST_EMPTY}
                  </p>
                ) : null}
                {lastTrace ? (
                  <>
                    {(lastTrace.stages || []).length > 0 ? (
                      <div style={{ overflowX: "auto", marginBottom: "12px" }}>
                        <table
                          data-testid="developer-pipe-last-trace-stages"
                          style={{
                            width: "100%",
                            maxWidth: "720px",
                            borderCollapse: "collapse",
                            fontSize: "0.85rem",
                          }}
                        >
                          <thead>
                            <tr style={tableHeaderRow}>
                              <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_TRACING_STAGE}</th>
                              <th style={{ padding: "6px 8px" }}>
                                {DEV_MSG.PIPE_TRACING_DURATION}
                              </th>
                              <th style={{ padding: "6px 8px" }}>{DEV_MSG.PIPE_TRACING_STATUS}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(lastTrace.stages || []).map((stage, i) => (
                              <tr
                                key={`${stage.name || "stage"}-${i}`}
                                style={tableRow}
                                data-testid={`developer-pipe-last-trace-stage-${i}`}
                              >
                                <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                  {stage.name || "—"}
                                </td>
                                <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                  {stage.durationMs ?? "—"}
                                </td>
                                <td style={{ padding: "6px 8px" }}>{stage.status || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                    <pre
                      style={resultPre}
                      data-testid="developer-pipe-last-trace-json"
                    >
                      {JSON.stringify(lastTrace, null, 2)}
                    </pre>
                  </>
                ) : null}
              </div>
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-security">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_SECURITY}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_SECURITY_HINT}
              </p>
              {securityLoading ? (
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid="developer-pipe-security-loading"
                >
                  {DEV_MSG.PIPE_SECURITY_LOADING}
                </p>
              ) : null}
              {securityError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-security-error"
                  style={errorAlert}
                >
                  {securityError}
                </div>
              ) : null}
              {!securityLoading && !securityError ? (
                <>
                  <h4 style={{ fontSize: "0.95rem", margin: "12px 0 4px" }}>
                    {DEV_MSG.PIPE_SECURITY_ACL}
                  </h4>
                  <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_SECURITY_ACL_HINT}
                  </p>
                  <div style={{ marginBottom: "8px" }}>
                    <label htmlFor="developer-pipe-security-acl-merge" style={fieldLabel}>
                      {DEV_MSG.PIPE_SECURITY_ACL_MERGE}
                    </label>
                    <select
                      id="developer-pipe-security-acl-merge"
                      data-testid="developer-pipe-security-acl-merge"
                      value={securityMerge}
                      disabled={fieldsLocked || securityBusy}
                      onChange={(e) => setSecurityMerge(e.target.value)}
                      style={{ ...textInput, maxWidth: "220px" }}
                    >
                      <option value="">—</option>
                      <option value="useMaximumAccess">
                        {DEV_MSG.PIPE_SECURITY_ACL_MERGE_MAX}
                      </option>
                      <option value="useMinimumAccess">
                        {DEV_MSG.PIPE_SECURITY_ACL_MERGE_MIN}
                      </option>
                      <option value="mergeMaximumAccess">
                        {DEV_MSG.PIPE_SECURITY_ACL_MERGE_MERGED_MAX}
                      </option>
                      <option value="mergeMinimumAccess">
                        {DEV_MSG.PIPE_SECURITY_ACL_MERGE_MERGED_MIN}
                      </option>
                    </select>
                  </div>
                  {securityAcl.length === 0 ? (
                    <p
                      style={{ color: catalogColors.empty, fontSize: "0.85rem" }}
                      data-testid="developer-pipe-security-acl-empty"
                    >
                      {DEV_MSG.PIPE_SECURITY_ACL_EMPTY}
                    </p>
                  ) : null}
                  {securityAcl.map((entry, i) => (
                    <div
                      key={`sec-acl-${i}`}
                      data-testid={`developer-pipe-security-acl-row-${i}`}
                      style={{
                        padding: "8px",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        marginBottom: "8px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "8px",
                          alignItems: "center",
                          marginBottom: "6px",
                        }}
                      >
                        <select
                          data-testid={`developer-pipe-security-acl-type-${i}`}
                          aria-label={DEV_MSG.PIPE_SECURITY_ACL_TYPE}
                          value={entry.type}
                          disabled={fieldsLocked || securityBusy}
                          onChange={(e) => updateSecurityAcl(i, { type: e.target.value })}
                          style={{ ...textInput, maxWidth: "110px" }}
                        >
                          <option value="USER">{DEV_MSG.PIPE_SECURITY_ACL_USER}</option>
                          <option value="GROUP">{DEV_MSG.PIPE_SECURITY_ACL_GROUP}</option>
                          <option value="ROLE">{DEV_MSG.PIPE_SECURITY_ACL_ROLE}</option>
                        </select>
                        <input
                          type="text"
                          data-testid={`developer-pipe-security-acl-name-${i}`}
                          aria-label={DEV_MSG.PIPE_SECURITY_ACL_NAME}
                          value={entry.name}
                          disabled={fieldsLocked || securityBusy}
                          onChange={(e) => updateSecurityAcl(i, { name: e.target.value })}
                          style={{ ...textInput, maxWidth: "200px" }}
                        />
                        <button
                          type="button"
                          data-testid={`developer-pipe-security-acl-remove-${i}`}
                          aria-label={DEV_MSG.PIPE_SECURITY_ACL_REMOVE}
                          disabled={fieldsLocked || securityBusy}
                          onClick={() => removeSecurityAcl(i)}
                          style={fieldsLocked || securityBusy ? disabledSecondary : secondaryButton}
                        >
                          ×
                        </button>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "10px",
                          fontSize: "0.85rem",
                        }}
                      >
                        {[
                          { key: "query", bit: ACL_QUERY, label: DEV_MSG.PIPE_SECURITY_ACL_PERM_QUERY },
                          { key: "create", bit: ACL_CREATE, label: DEV_MSG.PIPE_SECURITY_ACL_PERM_CREATE },
                          { key: "update", bit: ACL_UPDATE, label: DEV_MSG.PIPE_SECURITY_ACL_PERM_UPDATE },
                          { key: "delete", bit: ACL_DELETE, label: DEV_MSG.PIPE_SECURITY_ACL_PERM_DELETE },
                          {
                            key: "design-read",
                            bit: ACL_DESIGN_READ,
                            label: DEV_MSG.PIPE_SECURITY_ACL_PERM_DESIGN_READ,
                          },
                          {
                            key: "design-update",
                            bit: ACL_DESIGN_UPDATE,
                            label: DEV_MSG.PIPE_SECURITY_ACL_PERM_DESIGN_UPDATE,
                          },
                          {
                            key: "design-delete",
                            bit: ACL_DESIGN_DELETE,
                            label: DEV_MSG.PIPE_SECURITY_ACL_PERM_DESIGN_DELETE,
                          },
                          {
                            key: "modify-acl",
                            bit: ACL_MODIFY_ACL,
                            label: DEV_MSG.PIPE_SECURITY_ACL_PERM_MODIFY_ACL,
                          },
                        ].map((perm) => (
                          <label
                            key={perm.key}
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            <input
                              type="checkbox"
                              data-testid={`developer-pipe-security-acl-${perm.key}-${i}`}
                              checked={(entry.accessLevel & perm.bit) !== 0}
                              disabled={fieldsLocked || securityBusy}
                              onChange={() => toggleSecurityAclBit(i, perm.bit)}
                            />
                            {perm.label}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-testid="developer-pipe-security-acl-add"
                    aria-label={DEV_MSG.PIPE_SECURITY_ACL_ADD}
                    disabled={fieldsLocked || securityBusy}
                    onClick={() => addSecurityAcl()}
                    style={fieldsLocked || securityBusy ? disabledSecondary : secondaryButton}
                  >
                    {DEV_MSG.PIPE_SECURITY_ACL_ADD}
                  </button>

                  <h4 style={{ fontSize: "0.95rem", margin: "12px 0 4px" }}>
                    {DEV_MSG.PIPE_SECURITY_ENCRYPTOR}
                  </h4>
                  <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_SECURITY_ENCRYPTOR_HINT}
                  </p>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "8px",
                      fontSize: "0.9rem",
                    }}
                  >
                    <input
                      type="checkbox"
                      data-testid="developer-pipe-security-encryptor-required"
                      checked={securityEncryptorRequired}
                      disabled={fieldsLocked || securityBusy}
                      onChange={(e) => setSecurityEncryptorRequired(e.target.checked)}
                    />
                    {DEV_MSG.PIPE_SECURITY_ENCRYPTOR_REQUIRED}
                  </label>
                  <div style={{ marginBottom: "8px" }}>
                    <label
                      htmlFor="developer-pipe-security-encryptor-key-strength"
                      style={fieldLabel}
                    >
                      {DEV_MSG.PIPE_SECURITY_ENCRYPTOR_KEY}
                    </label>
                    <input
                      id="developer-pipe-security-encryptor-key-strength"
                      type="number"
                      min={1}
                      max={4096}
                      data-testid="developer-pipe-security-encryptor-key-strength"
                      value={securityEncryptorKeyStrength}
                      disabled={fieldsLocked || securityBusy || !securityEncryptorRequired}
                      onChange={(e) => setSecurityEncryptorKeyStrength(e.target.value)}
                      style={{ ...textInput, maxWidth: "140px" }}
                    />
                  </div>

                  <h4 style={{ fontSize: "0.95rem", margin: "12px 0 4px" }}>
                    {DEV_MSG.PIPE_SECURITY_NOTIFIER}
                  </h4>
                  <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_SECURITY_NOTIFIER_HINT}
                  </p>
                  <div style={{ marginBottom: "8px" }}>
                    <label htmlFor="developer-pipe-security-notifier-server" style={fieldLabel}>
                      {DEV_MSG.PIPE_SECURITY_NOTIFIER_SERVER}
                    </label>
                    <input
                      id="developer-pipe-security-notifier-server"
                      type="text"
                      data-testid="developer-pipe-security-notifier-server"
                      value={securityNotifierServer}
                      disabled={fieldsLocked || securityBusy}
                      onChange={(e) => setSecurityNotifierServer(e.target.value)}
                      style={{ ...textInput, maxWidth: "260px" }}
                    />
                  </div>
                  <div style={{ marginBottom: "8px" }}>
                    <label htmlFor="developer-pipe-security-notifier-from" style={fieldLabel}>
                      {DEV_MSG.PIPE_SECURITY_NOTIFIER_FROM}
                    </label>
                    <input
                      id="developer-pipe-security-notifier-from"
                      type="text"
                      data-testid="developer-pipe-security-notifier-from"
                      value={securityNotifierFrom}
                      disabled={fieldsLocked || securityBusy}
                      onChange={(e) => setSecurityNotifierFrom(e.target.value)}
                      style={{ ...textInput, maxWidth: "260px" }}
                    />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: "0.9rem", margin: "8px 0 4px" }}>
                    {DEV_MSG.PIPE_SECURITY_NOTIFIER_RECIPIENTS}
                  </div>
                  {securityRecipients.map((recipient, i) => (
                    <div
                      key={`sec-rec-${i}`}
                      data-testid={`developer-pipe-security-recipient-row-${i}`}
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "8px",
                        alignItems: "center",
                        marginBottom: "6px",
                      }}
                    >
                      <input
                        type="text"
                        data-testid={`developer-pipe-security-recipient-name-${i}`}
                        placeholder={DEV_MSG.PIPE_SECURITY_NOTIFIER_RECIPIENT}
                        aria-label={DEV_MSG.PIPE_SECURITY_NOTIFIER_RECIPIENT}
                        value={recipient.name}
                        disabled={fieldsLocked || securityBusy}
                        onChange={(e) =>
                          updateSecurityRecipient(i, { name: e.target.value })
                        }
                        style={{ ...textInput, maxWidth: "220px" }}
                      />
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "0.85rem",
                        }}
                      >
                        <input
                          type="checkbox"
                          data-testid={`developer-pipe-security-recipient-enabled-${i}`}
                          checked={recipient.sendEnabled}
                          disabled={fieldsLocked || securityBusy}
                          onChange={(e) =>
                            updateSecurityRecipient(i, { sendEnabled: e.target.checked })
                          }
                        />
                        {DEV_MSG.PIPE_SECURITY_NOTIFIER_ENABLED}
                      </label>
                      <button
                        type="button"
                        data-testid={`developer-pipe-security-recipient-remove-${i}`}
                        aria-label={DEV_MSG.PIPE_SECURITY_NOTIFIER_REMOVE}
                        disabled={fieldsLocked || securityBusy}
                        onClick={() => removeSecurityRecipient(i)}
                        style={fieldsLocked || securityBusy ? disabledSecondary : secondaryButton}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-testid="developer-pipe-security-recipient-add"
                    aria-label={DEV_MSG.PIPE_SECURITY_NOTIFIER_ADD}
                    disabled={fieldsLocked || securityBusy}
                    onClick={() => addSecurityRecipient()}
                    style={fieldsLocked || securityBusy ? disabledSecondary : secondaryButton}
                  >
                    {DEV_MSG.PIPE_SECURITY_NOTIFIER_ADD}
                  </button>

                  <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_NOTIFIER_RUNTIME_HINT}
                  </p>
                  <button
                    type="button"
                    data-testid="developer-pipe-notifier-test"
                    aria-label={DEV_MSG.PIPE_NOTIFIER_TEST}
                    disabled={notifierTestBusy}
                    onClick={() => void onTestNotifier()}
                    style={notifierTestBusy ? disabledSecondary : secondaryButton}
                  >
                    {notifierTestBusy
                      ? DEV_MSG.PIPE_NOTIFIER_TESTING
                      : DEV_MSG.PIPE_NOTIFIER_TEST}
                  </button>
                  {notifierTestResult ? (
                    <div
                      role="status"
                      data-testid="developer-pipe-notifier-test-result"
                      style={{ marginTop: "8px", fontSize: "0.9rem" }}
                    >
                      {DEV_MSG.PIPE_NOTIFIER_TEST_STATUS}: {notifierTestResult.status || ""}
                      {notifierTestResult.server
                        ? ` (${notifierTestResult.server}, ${notifierTestResult.recipientCount ?? 0})`
                        : ""}
                      {notifierTestResult.reason ? ` — ${notifierTestResult.reason}` : ""}
                    </div>
                  ) : null}
                  {notifierTestError ? (
                    <div
                      role="alert"
                      data-testid="developer-pipe-notifier-test-error"
                      style={{ ...errorAlert, marginTop: "8px" }}
                    >
                      {notifierTestError}
                    </div>
                  ) : null}

                  <h4 style={{ fontSize: "0.95rem", marginTop: "16px" }}>
                    {DEV_MSG.PIPE_HTTP_ALLOWLIST}
                  </h4>
                  <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                    {DEV_MSG.PIPE_HTTP_ALLOWLIST_HINT}
                  </p>
                  {httpDiagLoading ? (
                    <div
                      role="status"
                      data-testid="developer-pipe-http-allowlist-loading"
                      style={{ fontSize: "0.9rem" }}
                    >
                      {DEV_MSG.PIPE_HTTP_ALLOWLIST_LOADING}
                    </div>
                  ) : null}
                  {httpDiagError ? (
                    <div
                      role="alert"
                      data-testid="developer-pipe-http-allowlist-error"
                      style={{ ...errorAlert, marginTop: "8px" }}
                    >
                      {httpDiagError}
                    </div>
                  ) : null}
                  {httpDiagnostics ? (
                    <div
                      data-testid="developer-pipe-http-allowlist"
                      style={{ fontSize: "0.9rem" }}
                    >
                      <div data-testid="developer-pipe-http-allowlist-mode">
                        {httpDiagnostics.loopbackOnly
                          ? DEV_MSG.PIPE_HTTP_ALLOWLIST_LOOPBACK
                          : DEV_MSG.PIPE_HTTP_ALLOWLIST_CONFIGURED}
                      </div>
                      <div
                        data-testid="developer-pipe-http-allowlist-entries"
                        style={{ marginTop: "4px" }}
                      >
                        {DEV_MSG.PIPE_HTTP_ALLOWLIST_ENTRIES}:{" "}
                        {(httpDiagnostics.allowedHosts || []).length > 0
                          ? (httpDiagnostics.allowedHosts || []).join(", ")
                          : "—"}
                      </div>
                      {(httpDiagnostics.invalidEntries || []).length > 0 ? (
                        <div
                          data-testid="developer-pipe-http-allowlist-invalid"
                          style={{ marginTop: "4px" }}
                        >
                          {DEV_MSG.PIPE_HTTP_ALLOWLIST_INVALID}:{" "}
                          {(httpDiagnostics.invalidEntries || []).join(", ")}
                        </div>
                      ) : null}
                      <div style={{ marginTop: "8px" }}>
                        <label
                          htmlFor="developer-pipe-http-allowlist-target"
                          style={fieldLabel}
                        >
                          {DEV_MSG.PIPE_HTTP_ALLOWLIST_TARGET}
                        </label>
                        <input
                          id="developer-pipe-http-allowlist-target"
                          type="text"
                          data-testid="developer-pipe-http-allowlist-target"
                          value={httpTarget}
                          disabled={httpDiagBusy}
                          onChange={(e) => setHttpTarget(e.target.value)}
                          style={{ ...textInput, maxWidth: "340px" }}
                        />
                        <button
                          type="button"
                          data-testid="developer-pipe-http-allowlist-check"
                          disabled={httpDiagBusy || !httpTarget.trim()}
                          onClick={() => void onCheckHttpTarget()}
                          style={httpDiagBusy ? disabledSecondary : secondaryButton}
                        >
                          {DEV_MSG.PIPE_HTTP_ALLOWLIST_CHECK}
                        </button>
                      </div>
                      {httpDiagnostics.evaluatedTarget ? (
                        <div
                          role="status"
                          data-testid="developer-pipe-http-allowlist-result"
                          style={{ marginTop: "6px" }}
                        >
                          {httpDiagnostics.evaluatedAllowed
                            ? DEV_MSG.PIPE_HTTP_ALLOWLIST_ALLOWED
                            : DEV_MSG.PIPE_HTTP_ALLOWLIST_BLOCKED}
                          {`: ${httpDiagnostics.evaluatedTarget}`}
                          {httpDiagnostics.evaluatedReason
                            ? ` — ${httpDiagnostics.evaluatedReason}`
                            : ""}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      data-testid="developer-pipe-security-save"
                      aria-label={DEV_MSG.PIPE_SECURITY_SAVE}
                      disabled={fieldsLocked || securityBusy}
                      onClick={() => void onSaveSecurity()}
                      style={fieldsLocked || securityBusy ? disabledPrimary : primaryButton}
                    >
                      {securityBusy ? DEV_MSG.PIPE_SECURITY_SAVING : DEV_MSG.PIPE_SECURITY_SAVE}
                    </button>
                  </div>
                  {securityNotice ? (
                    <div
                      role="status"
                      data-testid="developer-pipe-security-notice"
                      style={{ ...successNotice, marginTop: "8px" }}
                    >
                      {securityNotice}
                    </div>
                  ) : null}
                  {securitySaveError ? (
                    <div
                      role="alert"
                      data-testid="developer-pipe-security-save-error"
                      style={{ ...errorAlert, marginTop: "8px" }}
                    >
                      {securitySaveError}
                    </div>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-invoke">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_INVOKE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_INVOKE_HINT}
              </p>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-invoke-resource" style={fieldLabel}>
                  {DEV_MSG.PIPE_INVOKE_RESOURCE}
                </label>
                <input
                  id="developer-pipe-invoke-resource"
                  data-testid="developer-pipe-invoke-resource"
                  list="developer-pipe-invoke-resource-list"
                  value={resourceName}
                  onChange={(e) => {
                    if (invokeBusy || toolbarBusy || inflight.current) return;
                    setResourceName(e.target.value);
                  }}
                  disabled={invokeBusy || toolbarBusy}
                  style={textInput}
                  autoComplete="off"
                />
                {dataSetNames.length > 0 ? (
                  <datalist id="developer-pipe-invoke-resource-list">
                    {dataSetNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                ) : null}
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label htmlFor="developer-pipe-invoke-body" style={fieldLabel}>
                  {DEV_MSG.PIPE_INVOKE_BODY}
                </label>
                <textarea
                  id="developer-pipe-invoke-body"
                  data-testid="developer-pipe-invoke-body"
                  value={invokeBody}
                  onChange={(e) => setInvokeBody(e.target.value)}
                  disabled={invokeBusy}
                  style={jsonTextarea}
                  spellCheck={false}
                />
              </div>
              <button
                type="button"
                data-testid="developer-pipe-invoke-run"
                aria-label={DEV_MSG.PIPE_INVOKE_RUN}
                disabled={!invokeEnabled}
                onClick={() => void onInvoke()}
                style={invokeEnabled ? primaryButton : disabledPrimary}
              >
                {invokeBusy ? DEV_MSG.PIPE_INVOKE_RUNNING : DEV_MSG.PIPE_INVOKE_RUN}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-invoke-html"
                aria-label={DEV_MSG.PIPE_INVOKE_HTML}
                disabled={!invokeEnabled}
                onClick={() => void onInvokeHtml()}
                style={{
                  ...(invokeEnabled ? primaryButton : disabledPrimary),
                  marginLeft: "8px",
                }}
              >
                {invokeBusy ? DEV_MSG.PIPE_INVOKE_HTML_RUNNING : DEV_MSG.PIPE_INVOKE_HTML}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-invoke-json"
                aria-label={DEV_MSG.PIPE_INVOKE_JSON}
                disabled={!invokeEnabled}
                onClick={() => void onInvokeJson()}
                style={{
                  ...(invokeEnabled ? primaryButton : disabledPrimary),
                  marginLeft: "8px",
                }}
              >
                {invokeBusy ? DEV_MSG.PIPE_INVOKE_JSON_RUNNING : DEV_MSG.PIPE_INVOKE_JSON}
              </button>
              <button
                type="button"
                data-testid="developer-pipe-invoke-xml"
                aria-label={DEV_MSG.PIPE_INVOKE_XML}
                disabled={!invokeEnabled}
                onClick={() => void onInvokeXml()}
                style={{
                  ...(invokeEnabled ? primaryButton : disabledPrimary),
                  marginLeft: "8px",
                }}
              >
                {invokeBusy ? DEV_MSG.PIPE_INVOKE_XML_RUNNING : DEV_MSG.PIPE_INVOKE_XML}
              </button>
              <div style={{ marginTop: "12px" }}>
                <label
                  htmlFor="developer-pipe-invoke-confirm"
                  style={{ ...fieldLabel, display: "inline" }}
                >
                  <input
                    id="developer-pipe-invoke-confirm"
                    data-testid="developer-pipe-invoke-confirm"
                    type="checkbox"
                    checked={testConfirm}
                    onChange={(e) => setTestConfirm(e.target.checked)}
                    disabled={invokeBusy}
                    style={{ marginRight: "8px" }}
                  />
                  {DEV_MSG.PIPE_INVOKE_CONFIRM}
                </label>
                <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.PIPE_INVOKE_CONFIRM_HINT}
                </p>
              </div>
              <button
                type="button"
                data-testid="developer-pipe-invoke-test"
                aria-label={DEV_MSG.PIPE_INVOKE_TEST}
                disabled={!invokeEnabled}
                onClick={() => void onTestInvoke()}
                style={{
                  ...(invokeEnabled ? primaryButton : disabledPrimary),
                  marginTop: "8px",
                }}
              >
                {invokeBusy ? DEV_MSG.PIPE_INVOKE_TEST_RUNNING : DEV_MSG.PIPE_INVOKE_TEST}
              </button>
              {invokeError ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-invoke-error"
                  style={{ ...errorAlert, marginTop: "12px" }}
                >
                  {invokeError}
                </div>
              ) : null}
              {invokeHtml ? (
                <div style={{ marginTop: "12px" }} data-testid="developer-pipe-invoke-html-result">
                  <h4 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
                    {DEV_MSG.PIPE_INVOKE_HTML_RESULT}
                  </h4>
                  <pre style={resultPre}>{invokeHtml}</pre>
                </div>
              ) : null}
              {invokeXml ? (
                <div style={{ marginTop: "12px" }} data-testid="developer-pipe-invoke-xml-result">
                  <h4 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
                    {DEV_MSG.PIPE_INVOKE_XML_RESULT}
                  </h4>
                  <pre style={resultPre}>{invokeXml}</pre>
                </div>
              ) : null}
              {invokeResult ? (
                <div style={{ marginTop: "12px" }} data-testid="developer-pipe-invoke-result">
                  <h4 style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>
                    {DEV_MSG.PIPE_INVOKE_RESULT}
                  </h4>
                  {invokePagingSummary ? (
                    <p
                      style={{ fontSize: "0.9rem", margin: "0 0 8px" }}
                      data-testid="developer-pipe-invoke-paging"
                    >
                      {invokePagingSummary}
                    </p>
                  ) : null}
                  <pre style={resultPre}>{invokeResult}</pre>
                  {testTraceUri ? (
                    <p style={{ fontSize: "0.85rem" }}>
                      <a
                        href={testTraceUri}
                        data-testid="developer-pipe-invoke-trace-link"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {DEV_MSG.PIPE_INVOKE_TRACE_LINK}
                      </a>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {isAdmin ? (
            <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-problems">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_PROBLEMS}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.PIPE_PROBLEMS_HINT}
              </p>
              {problems.status === "loading" || problems.status === "idle" ? (
                <p
                  style={{ color: catalogColors.empty }}
                  data-testid="developer-pipe-problems-loading"
                >
                  {DEV_MSG.PIPE_PROBLEMS_LOADING}
                </p>
              ) : null}
              {problems.status === "unavailable" ? (
                <p
                  style={{ color: catalogColors.empty }}
                  data-testid="developer-pipe-problems-unavailable"
                >
                  {DEV_MSG.PIPE_PROBLEMS_UNAVAILABLE}
                </p>
              ) : null}
              {problems.status === "forbidden" ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-problems-forbidden"
                  style={errorAlert}
                >
                  {DEV_MSG.PIPE_PROBLEMS_FORBIDDEN}
                </div>
              ) : null}
              {problems.status === "error" ? (
                <div
                  role="alert"
                  data-testid="developer-pipe-problems-error"
                  style={errorAlert}
                >
                  {problems.message}
                </div>
              ) : null}
              {problems.status === "ready" && problemRows.length === 0 ? (
                <p
                  style={{ color: catalogColors.empty }}
                  data-testid="developer-pipe-problems-empty"
                >
                  {DEV_MSG.PIPE_PROBLEMS_EMPTY}
                </p>
              ) : null}
              {problems.status === "ready" && problemRows.length > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-pipe-problems-table"
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.9rem",
                    }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_PROB_SEVERITY}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_PROB_CODE}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_PROB_MESSAGE}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_PROB_RESOURCE}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.PIPE_COL_PROB_PATH}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {problemRows.map((p, i) => (
                        <tr
                          key={`${p.code || "p"}-${i}`}
                          data-testid={`developer-pipe-problem-row-${i}`}
                          data-native-ir={
                            p.code != null && String(p.code).startsWith("NATIVE_IR_")
                              ? "true"
                              : undefined
                          }
                          style={tableRow}
                        >
                          <td style={{ padding: "8px" }}>{p.severity || "—"}</td>
                          <td style={{ padding: "8px", fontFamily: "monospace" }}>
                            {p.code || "—"}
                          </td>
                          <td style={{ padding: "8px" }}>{p.message || "—"}</td>
                          <td style={{ padding: "8px", fontFamily: "monospace" }}>
                            {p.resource || "—"}
                          </td>
                          <td style={{ padding: "8px", fontFamily: "monospace", color: catalogColors.muted }}>
                            {p.path || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
                </section>
              ) : null}
            </>
          ),
        },
      ]
    : [];

  const combinedToolbar =
    detail && isAdmin ? (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
        <DeveloperLockToolbar
          prefix="developer-pipe"
          toolbarLabel={DEV_MSG.PIPE_LOCK_TOOLBAR}
          locked={heldLock}
          localEditMode
          lockInfo={lockInfo}
          conflict={lockConflict}
          busy={toolbarBusy}
          dirty={anyStageDirty}
          canEdit={detail != null && isAdmin && !irLoading}
          onEdit={handleEdit}
          onSave={() => void handleToolbarSave()}
          onCancel={handleCancelEdit}
          onRetry={handleEdit}
        />
        {lifecycleToolbar}
      </div>
    ) : undefined;

  return (
    <>
      <DeveloperObjectEditor
        testId="developer-pipe-detail"
        testIdPrefix="developer-pipe"
        title={detail ? detail.name || idOrName : undefined}
        titleTestId="developer-pipe-detail-title"
        subtitle={
          detail
            ? `${detail.id != null ? `id ${detail.id}` : ""}${detail.appRoot ? ` · ${detail.appRoot}` : ""}`
            : undefined
        }
        backLabel={DEV_MSG.PIPE_BACK}
        backAriaLabel={DEV_MSG.PIPE_BACK}
        backTestId="developer-pipe-back"
        onBack={onBack}
        toolbar={combinedToolbar}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-pipe-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div role="status" data-testid="developer-pipe-lifecycle-notice" style={successNotice}>
                {notice}
              </div>
            ) : null}

            {actionError ? (
              <div
                role="alert"
                data-testid="developer-pipe-lifecycle-error"
                style={{ ...errorAlert, marginBottom: "12px" }}
              >
                {actionError}
              </div>
            ) : null}
          </>
        }
        loading={
          !error && detail == null ? (
            <div data-testid="developer-pipe-detail-loading">{DEV_MSG.PIPE_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.PIPE_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={deleteConfirmOpen}
        busy={busy}
        message={DEV_MSG.PIPE_DELETE_CONFIRM}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
