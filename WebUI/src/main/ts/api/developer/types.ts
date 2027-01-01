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

import type { ContentTypeFieldRule } from "./contentTypeFieldRules";
import type { DesignGap } from "./designGaps";

export type { DesignGap } from "./designGaps";
export { designGapCode, designGapKey, formatDesignGap } from "./designGaps";

/** Guid DTO from public REST (subset used by Developer module). */
export interface RestGuid {
  stringValue?: string;
  uuid?: number;
  longValue?: number;
  type?: number;
  hostId?: number;
  untypedString?: string;
}

/** Content type summary from {@code GET /services/contenttypes}. */
export interface ContentTypeSummary {
  guid?: RestGuid;
  /** Plain host-type-uuid when nested Guid is hard to bind (#3319). */
  guidString?: string;
  objectType?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
  newRequest?: string;
  queryRequest?: string;
  updateRequest?: string;
  hideFromMenu?: boolean;
}

/** Jackson / JAXB list envelope sometimes used by legacy REST resources. */
export interface ContentTypeListEnvelope {
  ContentType?: ContentTypeSummary[] | ContentTypeSummary;
  contentType?: ContentTypeSummary[] | ContentTypeSummary;
  ContentTypeList?: ContentTypeSummary[] | ContentTypeSummary | ContentTypeListEnvelope;
  contentTypeList?: ContentTypeSummary[] | ContentTypeSummary | ContentTypeListEnvelope;
}

/** Field row from {@code GET /services/contenttypes/{idOrName}}. */
export interface ContentTypeFieldSummary {
  name?: string;
  label?: string;
  fieldType?: string;
  dataType?: string;
  searchable?: boolean;
  required?: boolean;
  readOnly?: boolean;
  occurrence?: string;
  hasValidation?: boolean;
  hasVisibilityRules?: boolean;
  hasInputTranslation?: boolean;
  hasOutputTranslation?: boolean;
  control?: string;
  fieldSet?: string | null;
  /** Zero-based parent display order. Writable on PUT detail. */
  sequence?: number;
  /** Control parameters when the content-type GET includes them (numeric min/max). */
  controlProperties?: ContentTypeControlProperty[];
  /** Backend storage size / data format (CD-05). */
  storageSize?: string;
  /** Default value literal text (CD-05). */
  defaultValue?: string;
  /** Mime type mode: default | fromSelection | fromExtField | fromMimeTypeField (CD-05). */
  mimeTypeMode?: string;
  /** Mime type value or referenced field name (CD-05). */
  mimeTypeValue?: string;
  /** Single-character ALT shortcut mnemonic (CD-05). */
  mnemonic?: string;
  /** Validation error label text (CD-05). */
  errorLabel?: string;
  /** True when child field is shown in summary (CD-05). */
  showInSummary?: boolean;
  /** True when field is shown in preview (CD-05). */
  showInPreview?: boolean;
  /** True when binary field shows clear-field checkbox (CD-05). */
  showClearBinary?: boolean;
  /** True when field is included in full-text multi-field query (CD-05). */
  includeInMultiFieldQuery?: boolean;
  /** Visible to global query — explicit alias of includeInMultiFieldQuery (#8348). */
  visibleToGlobalQuery?: boolean;
  /** Search transformation enabled for the field (CD-05, #8348). */
  enableTransformation?: boolean;
  /** Content tokenized as a single search token (CD-05, #8348). */
  tokenizeSearchContent?: boolean;
  /** Field search properties are user customizable (CD-05, #8348). */
  userCustomizable?: boolean;
}

/** One control parameter name/value (CD-07 GET/PUT .../controlProperties). */
export interface ContentTypeControlProperty {
  name?: string;
  value?: string;
}

/** Local choice entry (CD-07 {@code choices.entries}). */
export interface ContentTypeChoiceEntry {
  value?: string;
  label?: string;
}

/** Table-backed choice source (CD-07 {@code tableinfo}). */
export interface ContentTypeChoiceTable {
  dataSource?: string;
  tableName?: string;
  labelColumn?: string;
  valueColumn?: string;
}

/** Dependent field on a choice filter. */
export interface ContentTypeChoiceFilterField {
  fieldRef?: string;
  dependencyType?: string;
}

/** One lookup URL query parameter (CD-07, #8348 {@code lookupParams}). */
export interface ContentTypeChoiceLookupParam {
  name?: string;
  value?: string;
}

/** Choice filter extras (CD-07 {@code choices.filter}). */
export interface ContentTypeChoiceFilter {
  dependentFields?: ContentTypeChoiceFilterField[];
  lookupHref?: string;
  lookupName?: string;
  lookupParams?: ContentTypeChoiceLookupParam[];
}

/** Null entry added to a field choice catalog. */
export interface ContentTypeChoiceNullEntry {
  value?: string;
  label?: string;
  includeWhen?: string;
  sortOrder?: string;
}

/** Default-selected catalog entry. */
export interface ContentTypeChoiceDefaultSelected {
  type?: string;
  sequence?: number;
  text?: string;
}

/**
 * Choice catalog on GET/PUT {@code .../controlProperties} (CD-07).
 *
 * <p>{@code type} is {@code global}, {@code local}, {@code lookup},
 * {@code internalLookup}, or {@code tableinfo}. PUT {@code type: none}
 * clears the catalog. Omitted {@code choices} on PUT leaves it unchanged.
 */
export interface ContentTypeChoiceCatalog {
  type?: string;
  globalId?: number;
  sortOrder?: string;
  lookupHref?: string;
  lookupName?: string;
  lookupParams?: ContentTypeChoiceLookupParam[];
  entries?: ContentTypeChoiceEntry[];
  table?: ContentTypeChoiceTable;
  filter?: ContentTypeChoiceFilter;
  nullEntry?: ContentTypeChoiceNullEntry;
  defaultSelected?: ContentTypeChoiceDefaultSelected[];
}

/**
 * Jackson {@code ContentTypeFieldControlProperties} body for CD-07
 * GET/PUT {@code .../fields/{fieldName}/controlProperties}.
 */
export interface ContentTypeFieldControlProperties {
  fieldName?: string;
  control?: string;
  properties?: ContentTypeControlProperty[];
  choices?: ContentTypeChoiceCatalog | null;
  designGaps?: DesignGap[];
}

/**
 * Content type icon strategy (CD-11 GET/PUT {@code .../icon}).
 *
 * <p>{@code source} is {@code none}, {@code specified} (file path/name), or
 * {@code fromFileField} (file field name). {@code none} has no value. This
 * envelope does not include icon binaries.
 */
export interface ContentTypeIcon {
  source?: string;
  value?: string | null;
}

/** Workflow / template association row. */
export interface NamedObjectRef {
  guid?: RestGuid;
  name?: string;
  label?: string;
  isDefault?: boolean;
}

/** Child field-set definition with display metadata (CD-03, #8545). */
export interface ContentTypeFieldSetDetail {
  /** Child field-set name (unique on the type, case-insensitive). */
  name?: string;
  /** Container display label on the parent mapper. */
  label?: string;
  /** Container validation error label on the parent mapper. */
  errorLabel?: string;
  /** Repeatability: zeroOrMore | oneOrMore | count. */
  repeatability?: string;
  /** Row count when repeatability is count. */
  count?: number;
  /** Zero-based parent-mapper order among child field-set containers. */
  sequence?: number;
}

/** Read-only design detail for one content type. */
export interface ContentTypeDetail {
  guid?: RestGuid;
  /** Plain host-type-uuid when nested Guid is hard to bind (#3319). */
  guidString?: string;
  name?: string;
  label?: string;
  description?: string;
  enabled?: boolean;
  hideFromMenu?: boolean;
  appName?: string;
  editorUrl?: string;
  fields?: ContentTypeFieldSummary[];
  childFieldSets?: string[];
  /** Detailed child field-set definitions (display metadata and parent-mapper order). */
  fieldSets?: ContentTypeFieldSetDetail[];
  allowedWorkflows?: NamedObjectRef[];
  defaultWorkflow?: NamedObjectRef | null;
  allowedTemplates?: NamedObjectRef[];
  /** Structured {code,message} on CT detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
}

/**
 * Jackson {@code ContentTypeSearchIndexing} body for CD-10 GET/PUT
 * {@code .../searchIndexing}. Distinct from per-field {@code searchable}.
 */
export interface ContentTypeSearchIndexing {
  /**
   * When true, items of this content type may be indexed for search.
   * Default is on (Workbench). Not the per-field searchable flag.
   */
  searchIndexing?: boolean;
}

/** Parameter on an item-level content type extension call (CD-09). */
export interface ContentTypeItemExitParam {
  name?: string;
  value?: string;
}

/** One item-level content-type extension call (CD-09). */
export interface ContentTypeItemExit {
  extension?: string;
  name?: string;
  parameters?: ContentTypeItemExitParam[];
  /** Apply-when rules on translations/validations. GET always present (may be []). */
  applyWhen?: ContentTypeFieldRule[];
  /** Local textarea draft (not a REST field). */
  applyWhenText?: string;
  /** GET convenience summary of applyWhen. Ignored on PUT. */
  condition?: string;
  maxErrorsToStop?: number;
  summary?: string;
}

/**
 * Item-level exits and validations (CD-09). Jackson root wrap is
 * {@code ContentTypeItemExits}.
 */
export interface ContentTypeItemExits {
  inputTranslations?: ContentTypeItemExit[];
  outputTranslations?: ContentTypeItemExit[];
  validations?: ContentTypeItemExit[];
  preExits?: ContentTypeItemExit[];
  postExits?: ContentTypeItemExit[];
  maxErrorsToStopValidation?: number;
  designGaps?: DesignGap[];
}

export interface KeywordChoiceSummary {
  label?: string;
  value?: string;
  description?: string;
  sequence?: number;
}

export interface KeywordSummary {
  guid?: RestGuid;
  label?: string;
  value?: string;
  description?: string;
  sequence?: number;
  choices?: KeywordChoiceSummary[];
}

export interface TemplateSummary {
  templateId?: number;
  /** Plain host-type-uuid when the list omits nested Guid (#3319). */
  guidString?: string;
  templateName?: string;
  templateLabel?: string;
  templateDescription?: string;
  /** Legacy-variant flag (AS-10, #7494). Null when the list path omits variant state. */
  variant?: boolean | null;
}

export interface TemplateBindingSummary {
  executionOrder?: number;
  variable?: string;
  expression?: string;
}

export interface TemplateSlotSummary {
  guid?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
}

export interface TemplateDetail {
  guid?: RestGuid;
  /** Plain host-type-uuid when nested Guid is hard to bind (#3319). */
  guidString?: string;
  templateId?: number;
  name?: string;
  label?: string;
  description?: string;
  assembler?: string;
  assemblyUrl?: string;
  styleSheet?: string;
  mimeType?: string;
  charset?: string;
  locationPrefix?: string;
  locationSuffix?: string;
  outputFormat?: string;
  aaType?: string;
  publishWhen?: string;
  templateType?: string;
  globalTemplateUsage?: string;
  /** Global template reference GUID (type TEMPLATE). Omit on PUT preserves; empty clears. */
  globalTemplate?: RestGuid;
  variant?: boolean;
  templateSource?: string;
  bindings?: TemplateBindingSummary[];
  slots?: TemplateSlotSummary[];
  /** Associated content types (name + guid). Empty list is none; omit on PUT preserves. */
  associatedContentTypes?: NamedObjectRef[];
  /**
   * Associated sites for publishing usage (name + guid). GET always lists them;
   * empty list is none. PUT: present list replaces (empty clears); omit preserves (#8177).
   */
  associatedSites?: NamedObjectRef[];
  /** Structured {code,message} on template detail (REST-GAPS-01). */
  designGaps?: DesignGap[];
}

export interface SlotSummary {
  guid?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
}

export interface SlotAssociationSummary {
  contentTypeGuid?: RestGuid;
  contentTypeName?: string;
  contentTypeLabel?: string;
  templateGuid?: RestGuid;
  templateName?: string;
  templateLabel?: string;
}

export interface SlotDetail {
  guid?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
  slotType?: string;
  systemSlot?: boolean;
  finderName?: string;
  relationshipName?: string;
  finderArguments?: Record<string, string>;
  /** ADR-003 structural slot_layout map (schemaVersion + layout keys). */
  slotLayout?: Record<string, unknown>;
  /** ADR-003 presentational slot_styles map (schemaVersion + style tokens). */
  slotStyles?: Record<string, unknown>;
  associations?: SlotAssociationSummary[];
  /** Structured {code,message} on slot detail (REST-GAPS-01). */
  designGaps?: DesignGap[];
}

export interface CommunitySummary {
  id?: number;
  guid?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
}

export interface CommunityRoleSummary {
  communityId?: number;
  roleId?: number;
  roleName?: string;
  communityGuid?: RestGuid;
  roleGuid?: RestGuid;
}

/** Community detail including associated roles. */
export interface CommunityDetail extends CommunitySummary {
  roleList?: CommunityRoleSummary[] | { CommunityRole?: CommunityRoleSummary[] };
}

/**
 * Search identity in community CX new-search defaults (UI-09).
 * PUT accepts {@code name}, numeric {@code id}, or {@code guid}.
 */
export interface CommunityNewSearchRef {
  guid?: RestGuid;
  id?: number;
  name?: string;
  label?: string;
}

/** GET/PUT body for {@code /services/communities/{id}/new-search-defaults}. */
export interface CommunityNewSearchDefaults {
  communityGuid?: RestGuid;
  communityId?: number;
  communityName?: string;
  searches?: CommunityNewSearchRef[] | { CommunityNewSearchRef?: CommunityNewSearchRef[] };
}

/** Object visible to a community (from POST /services/communities/visibility). */
export interface CommunityVisibleObject {
  id?: number;
  name?: string;
  label?: string;
  description?: string;
  type?: string;
  guid?: RestGuid;
  objectLocked?: boolean;
}

export interface CommunityVisibility {
  id?: number;
  guid?: RestGuid;
  visibleObjects?: CommunityVisibleObject[] | { ObjectSummary?: CommunityVisibleObject[] };
}

/** Design-time object ACL entry (from `/services/acls/object/{guid}`). */
export interface ObjectAclPermission {
  id?: number;
  permission?: string;
  permissions?: string[] | { Permission?: string[] };
}

export interface ObjectAclEntry {
  id?: number;
  name?: string;
  aclId?: number;
  principal?: { name?: string; type?: string };
  type?: { name?: string; type?: string };
  permissions?: ObjectAclPermission[] | { UserAccessLevel?: ObjectAclPermission[] };
}

export interface ObjectAcl {
  id?: number;
  name?: string;
  description?: string;
  objectId?: number;
  objectType?: number;
  guid?: RestGuid;
  objectGuid?: RestGuid;
  aclEntries?: ObjectAclEntry[] | { AclEntry?: ObjectAclEntry[] };
}

/** Classic XML Application / pipeline package summary. */
export interface ApplicationSummary {
  id?: number;
  name?: string;
  description?: string;
  enabled?: boolean;
  /** Whether the application is currently running on the server. */
  active?: boolean;
  appRoot?: string;
  appType?: string;
  version?: string;
  empty?: boolean;
  hidden?: boolean;
}

/** Data set row from GET /services/pipelines/{idOrName}. */
export interface ApplicationDataSetSummary {
  name?: string;
  description?: string;
  requestPage?: string;
  kind?: string;
}

/** Read-only application detail with data set catalog. */
export interface ApplicationDetail extends ApplicationSummary {
  dataSets?: ApplicationDataSetSummary[];
  /** Structured {code,message} on detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
}

/** Backend table row inside a pipeline IR backend tank. */
export interface PipelineIrBackendTable {
  alias?: string;
  table?: string;
  datasource?: string;
}

/** Backend ANSI join edge inside a pipeline IR backend tank. */
export interface PipelineIrBackendJoin {
  joinType?: string;
  left?: string;
  right?: string;
}

/** Document ↔ backend mapping row inside a pipeline IR mapper stage. */
export interface PipelineIrMappingEntry {
  documentField?: string;
  backend?: string;
  backendKind?: string;
  /** Optional per-mapping condition over the source row (MAP-05); blank = always apply. */
  condition?: string;
  /** Optional safe built-in transform, registered UDF, or blank identity (MAP-04, FN-02). */
  transform?: string;
  /** Ordered literal or Value-system operand arguments (FN-03, VAL-07). */
  transformArgs?: string[];
}

/** One editable mapper row for PUT /services/pipelines/{app}/resources/{resource}/mapper. */
export interface PipelineMapperEntry {
  documentField?: string;
  backend?: string;
  /** COLUMN, EXTENSION, or OTHER (blank normalizes to OTHER server-side). */
  backendKind?: string;
  /** Optional per-mapping condition over the source row (MAP-05); blank = always apply. */
  condition?: string;
  /** Optional safe built-in transform or registered UDF name (MAP-04, FN-02); blank = identity. */
  transform?: string;
  /** Literal or Value-system operand args (FN-03, VAL-07); comma-separated in the editor. */
  transformArgs?: string[];
}

/** Body for PUT /services/pipelines/{app}/resources/{resource}/mapper. */
export interface PipelineMapper {
  /** Ordered rows; empty clears the stage. */
  mappings?: PipelineMapperEntry[];
  allowEmptyDocReturn?: boolean;
}

/**
 * Body for POST /services/pipelines/{app}/resources/{resource}/mapper/guess
 * (MAP-06). Read-only preview: guessed rows are not persisted.
 */
export interface PipelineMapperGuessRequest {
  /** Candidate document field names (for example id, /root/orderId). */
  documentFields?: string[];
  /** Candidate backend columns; empty derives live JDBC metadata from the tank. */
  backendColumns?: string[];
}

/**
 * Body for POST /services/pipelines/{app}/resources/fromTable (§4
 * "From database table"): creates a resource with a SQL backend tank plus
 * starter mappings from live JDBC table metadata.
 */
export interface PipelineResourceFromTableRequest {
  name: string;
  description?: string;
  kind?: string;
  /** Allow-listed Database Explorer catalog id (never a JDBC URL). */
  datasourceId: string;
  /** Physical table or view name. */
  table: string;
  /** Optional alias; blank defaults to the table name. */
  alias?: string;
}

/** Body for PUT /services/pipelines/{app}/resources/{resource}/updater. */
export interface PipelineUpdater {
  /** Inserts permitted (UPD-01). */
  allowInsert?: boolean;
  /** Updates permitted (UPD-01). */
  allowUpdate?: boolean;
  /** Deletes permitted (UPD-01). All-false locks the resource. */
  allowDelete?: boolean;
  /**
   * Ordered key columns for row identity (UPD-02). Must match the resource's
   * mapped backend columns; blank, duplicate, or unknown entries fail closed
   * with 400 (UPD-03). Omitted means no keys persisted.
   */
  keyColumns?: string[];
}

/** Body for PUT /services/pipelines/{app}/resources/{resource}/transactionMode. */
export interface PipelineTransactionMode {
  /**
   * Transaction scope (TXN-01/TXN-02): `none` (each plan auto-commits),
   * `row` (each plan commits in its own transaction), `all` (one shared
   * transaction; any failure rolls back all). Blank or unknown values fail
   * closed with 400.
   */
  mode?: string;
}

/** Closed transaction-scope vocabulary in display order (TXN-01/TXN-02). */
export const PIPELINE_TRANSACTION_MODES = ["none", "row", "all"] as const;

/** Stage presence / inventory flags shared by IR stages. */
export interface PipelineIrStagePresence {
  present?: boolean;
}

export interface PipelineIrPageTank extends PipelineIrStagePresence {
  schemaSource?: string;
  actionTypeXmlField?: string;
  /** Inline JSON Schema contract text (#8405); inert unless jsonSchemaEnabled. */
  jsonSchema?: string;
  /** App-file JSON Schema reference (pipeline-store relative) (#8405). */
  jsonSchemaRef?: string;
  /** Opt-in request/response JSON Schema validation (#8405). */
  jsonSchemaEnabled?: boolean;
}

export interface PipelineIrBackendTank extends PipelineIrStagePresence {
  tables?: PipelineIrBackendTable[];
  joins?: PipelineIrBackendJoin[];
  joinCount?: number;
  /** SQL (default) or HTTP / REST (Slice C). */
  adapterType?: string;
  /** Loopback or bundled local fixture URL when adapterType is HTTP. */
  url?: string;
  httpMethod?: string;
  /** Allow-listed JDBC datasource catalog id when adapterType is JDBC. */
  datasourceId?: string;
  /** Operator-configured request headers (Slice C part 2). */
  httpHeaders?: Record<string, string>;
  /** Operator-configured query parameters (Slice C part 2). */
  httpParams?: Record<string, string>;
  /** Dotted JSON response path selecting the records node (Slice C part 2). */
  responsePath?: string;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/backendTank. */
export interface PipelineHttpBackendTank {
  adapterType?: string;
  url?: string;
  httpMethod?: string;
  /** Operator-configured request headers (credential/hop-by-hop names rejected, Slice C part 2). */
  httpHeaders?: Record<string, string>;
  /** Operator-configured query parameters, URL-encoded at execute time (Slice C part 2). */
  httpParams?: Record<string, string>;
  /** Dotted JSON response path selecting the records node, e.g. $.data.items (Slice C part 2). */
  responsePath?: string;
}

/** Sample-payload body for POST .../testInvoke (Slice C part 2): read-only without confirm. */
export interface PipelineTestInvokeRequest {
  params?: Record<string, unknown>;
  rows?: Array<Record<string, unknown>>;
  operation?: string;
  keyColumns?: string[];
  /** Explicit mutation confirm; required true for update-kind resources. */
  confirm?: boolean;
  /** 1-based page number for paged query reads (PAG-03); absent means unpaged. */
  page?: number;
  /** Page size for paged query reads (PAG-03); must be >= 1 when set. */
  pageSize?: number;
}

/** Test-invoke response: execute result with trace and trace link (Slice C part 2). */
export interface PipelineTestInvokeResult {
  result?: PipelineExecuteResult;
  trace?: PipelineRequestTrace | null;
  /** Link to GET .../lastTrace rendered next to the response. */
  traceUri?: string;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/webhookHooks. */
export interface PipelineWebhookHooks {
  preUrl?: string;
  postUrl?: string;
  httpMethod?: string;
}

/** One named parameter on a lifecycle hook (parent #1690 HOK-03). */
export interface PipelineHookParam {
  name?: string;
  /** Literal text, or the request parameter name when {@code source} is REQUEST_PARAM. */
  value?: string;
  /** LITERAL (default) or REQUEST_PARAM. */
  source?: string;
  /** STRING (default), NUMBER, or BOOLEAN. */
  valueType?: string;
}

/** One ordered lifecycle hook / Java exit on a pipeline resource. */
export interface PipelineHook {
  name?: string;
  extensionRef?: string;
  parameters?: PipelineHookParam[];
  condition?: string;
  /** FAIL (default) or CONTINUE. */
  onError?: string;
}

/**
 * Ordered pre/post lifecycle hooks body/result for
 * GET/PUT /services/pipelines/{app}/resources/{resource}/hooks.
 */
export interface PipelineHooks {
  pre?: PipelineHook[];
  post?: PipelineHook[];
}

/**
 * Body/result for PUT/DELETE /services/pipelines/{app}/resources/{resource}/datasourceBackend
 * and POST .../datasourceBackend/test.
 */
export interface PipelineDatasourceBackend {
  adapterType?: string;
  /** Allow-listed datasource catalog id (never a JDBC URL). */
  datasourceId?: string;
  /** Connection-test outcome; absent when no test ran. */
  connectionOk?: boolean;
  /** Named connection-test message. */
  connectionMessage?: string;
}

/** One SQL backend table row for PUT /services/pipelines/{app}/resources/{resource}/sqlBackendTank. */
export interface PipelineSqlBackendTable {
  alias?: string;
  table?: string;
  datasource?: string;
}

/** One ANSI join edge for PUT /services/pipelines/{app}/resources/{resource}/sqlBackendTank. */
export interface PipelineSqlBackendJoin {
  /** INNER, LEFT, RIGHT, or FULL (case-insensitive; blank means INNER). */
  joinType?: string;
  /** Left side qualified column (alias.column). */
  left?: string;
  /** Right side qualified column (alias.column). */
  right?: string;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/sqlBackendTank. */
export interface PipelineSqlBackendTank {
  /** SQL (or JDBC for a datasource-bound tank); blank preserves the stored value. */
  adapterType?: string;
  /** Allow-listed datasource catalog id; null preserves, blank clears. */
  datasourceId?: string | null;
  tables?: PipelineSqlBackendTable[];
  joins?: PipelineSqlBackendJoin[];
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/selector. */
export interface PipelineSelector {
  /** Single SELECT/WITH statement with :param bindings; null preserves, blank clears. */
  nativeStatement?: string | null;
  /** SELECT DISTINCT for generated selects; null preserves the stored flag. */
  unique?: boolean | null;
}

/** One available schema definition from GET /services/pipelines/{app}/schemas (PDT-05). */
export interface PipelineSchemaCatalogEntry {
  /** Catalog path in slash-separated logical form, e.g. `schemas/orders.json`. */
  path?: string;
  /** Schema file name (last path segment). */
  name?: string;
  /** Schema kind: DTD, XSD, JSON, or XML. */
  kind?: string;
  /** Catalog origin: APP (application file tree) or SERVER (server DTD directory). */
  origin?: string;
  /** Ready-to-save file URL for the Page Data Tank schemaSource. */
  schemaSource?: string;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/pageTank. */
export interface PipelinePageDataTank {
  /** DTD/XML schema URL (absolute http(s)/file); null preserves, blank clears. */
  schemaSource?: string | null;
  /** XML field carrying the per-object action type (max 255 chars); null preserves, blank clears. */
  actionTypeXmlField?: string | null;
  /** Inline JSON Schema contract (max 65536 chars); null preserves, blank clears. */
  jsonSchema?: string | null;
  /** Store-relative JSON Schema file reference (max 255 chars); null preserves, blank clears. */
  jsonSchemaRef?: string | null;
  /** Opt-in contract validation; null preserves the stored flag. */
  jsonSchemaEnabled?: boolean | null;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/binaryResource. */
export interface PipelineBinaryResource {
  path?: string;
  contentType?: string;
  /** Optional SQL BLOB binding table (BIN-02); all four sql* fields together. */
  sqlTable?: string;
  /** Optional SQL BLOB column streamed on retrieve (BIN-02). */
  sqlBlobColumn?: string;
  /** Optional SQL key column matched against the request parameter (BIN-02). */
  sqlKeyColumn?: string;
  /** Optional execute-request parameter name carrying the SQL key value (BIN-02). */
  sqlKeyParam?: string;
  /** Optional Content-Disposition type on retrieve (BIN-03): attachment or inline. */
  contentDisposition?: string;
  /** Optional download filename on retrieve (BIN-03). */
  filename?: string;
}

/** GET /services/pipelines/{app}/resources/{resource}/binary fixture bytes. */
export interface PipelineBinaryBytes {
  bytes: Uint8Array;
  contentType: string;
  path?: string;
  /** Raw Content-Disposition response header (BIN-03), when the server emitted one. */
  contentDisposition?: string;
  /** Filename parsed from the Content-Disposition header (BIN-03), when present. */
  filename?: string;
}

/** Body for PUT /services/pipelines/{idOrName} — edit app metadata (APP-05). */
export interface PipelineApplicationUpdateRequest {
  /** Null/omitted preserves; blank clears. */
  description?: string | null;
  /** Null/omitted/blank preserves. */
  requestRoot?: string | null;
}

/** Body/result for PUT /services/pipelines/{app}/resources/{resource}/resultPage. */
export interface PipelineResultPage {
  requestExtension?: string;
  mimeType?: string;
  stylesheetUri?: string;
  /** {@code html} applies XSL; {@code none} returns raw JSON/XML. */
  presentation?: string;
}

/** Body/result for PUT/GET /services/pipelines/{idOrName}/tracing. */
export interface PipelineTracingSettings {
  enabled?: boolean;
}

/** One ACL entry in GET/PUT /services/pipelines/{idOrName}/security (APP-09). */
export interface PipelineAclEntry {
  name?: string;
  /** USER | GROUP | ROLE */
  type?: string;
  /** Classic application access bitmask: data 0x0F, design 0x10..0x80. */
  accessLevel?: number;
}

/** One notifier recipient in GET/PUT /services/pipelines/{idOrName}/security. */
export interface PipelineNotifierRecipient {
  name?: string;
  sendEnabled?: boolean;
}

/** Body/result for PUT/GET /services/pipelines/{idOrName}/security (ACL, encryptor, notifier). */
export interface PipelineSecuritySettings {
  acl?: PipelineAclEntry[];
  aclMultiMembership?: string | null;
  encryptorRequired?: boolean | null;
  encryptorKeyStrength?: number | null;
  notifierProviderType?: number | null;
  notifierServer?: string | null;
  notifierFrom?: string | null;
  notifierRecipients?: PipelineNotifierRecipient[];
}

/** Effective pipeline HTTP host allow-list diagnostics (server.properties pipeline.http.allowedHosts). */
export interface PipelineHttpDiagnostics {
  configured?: boolean;
  loopbackOnly?: boolean;
  allowedHosts?: string[];
  invalidEntries?: string[];
  evaluatedTarget?: string;
  evaluatedAllowed?: boolean;
  evaluatedReason?: string;
}

/** Structured result of POST /services/pipelines/{idOrName}/security/notifier-test. */
export interface PipelineNotifierTestResult {
  /** sent | failed | skipped */
  status?: string;
  appName?: string;
  server?: string;
  recipientCount?: number;
  reason?: string;
  testedAt?: string;
}

/** Body for PUT /services/pipelines/{idOrName}/enabled (Admin classic enable/disable). */
export interface PipelineEnabledState {
  enabled?: boolean;
}

/** One timed stage in GET /services/pipelines/{idOrName}/lastTrace. */
export interface PipelineRequestTraceStage {
  name?: string;
  durationMs?: number;
  status?: string;
  detail?: string;
}

/** Fail-closed last-trace after Test invoke with tracing enabled. */
export interface PipelineRequestTrace {
  appName?: string;
  resourceName?: string;
  capturedAt?: string;
  tracingEnabled?: boolean;
  operation?: string;
  totalDurationMs?: number;
  stages?: PipelineRequestTraceStage[];
  requestParams?: Record<string, unknown>;
  error?: string;
}

/** One entry in GET /services/pipelines/functions (SEL-07/FN-01/FN-02, #8551). */
export interface PipelineFunctionDescriptor {
  name?: string;
  /** SQL_FUNCTION, TRANSFORM, or UDF. */
  kind?: string;
  category?: string;
  description?: string;
  /** SQL functions: literal args after the leading column; transforms/UDFs: argument count. */
  minArgs?: number;
  maxArgs?: number;
  /** Backing extension FQN for extension-backed UDFs. */
  extensionName?: string;
  adapters?: string[];
}

/** Nested AND/OR filter group for PUT /services/pipelines/{app}/resources/{resource}/filterGroup. */
export interface PipelineFilterGroup {
  type?: string;
  op?: string;
  children?: PipelineFilterGroup[];
  /** COLUMN (default) or FUNCTION (allow-listed SQL function expression, #8551). */
  leftKind?: string;
  /** Column name, or allow-listed SQL function expression such as ``LOWER(name)``. */
  left?: string;
  operator?: string;
  rightKind?: string;
  right?: string;
  /** Collection elements when rightKind is COLLECTION, used with IN / NOT IN (#8351). */
  rightValues?: string[];
  /** Typed-literal coercion: STRING, NUMBER, BOOLEAN, or DATE (#8351). */
  valueType?: string;
  omitWhenNull?: boolean;
}

export interface PipelineIrMapper extends PipelineIrStagePresence {
  allowEmptyDocReturn?: boolean;
  mappings?: PipelineIrMappingEntry[];
}

export interface PipelineIrSelector extends PipelineIrStagePresence {
  unique?: boolean;
  method?: string;
  /** Single-SELECT escape hatch with :param bindings (SEL-05). */
  nativeStatement?: string;
  whereClauseCount?: number;
  sortedColumnCount?: number;
  filterGroup?: PipelineFilterGroup;
}

export interface PipelineIrPager extends PipelineIrStagePresence {
  maxRowsPerPage?: number;
  maxPages?: number;
  maxPageLinks?: number;
}

/** One result-pager sort column in GET /services/pipelines/{app}/resources/{resource}/pager. */
export interface PipelinePagerSort {
  column?: string;
  ascending?: boolean;
}

/** Request payload for POST /services/pipelines (APP-01). */
export interface PipelineCreateRequest {
  name: string;
  description?: string;
  requestRoot?: string;
  enabled?: boolean;
}

/** Request payload for POST/PUT /services/pipelines/{app}/resources (APP-03). */
export interface PipelineResourceRequest {
  name?: string;
  description?: string;
  kind?: string;
  requestPage?: string;
  /**
   * Optional create-time schema bootstrap (#8552 / §4): `BLANK` (default),
   * `JSON_SCHEMA`, or `SAMPLE_JSON`.
   */
  bootstrapMode?: string;
  /** Inline JSON Schema text or sample JSON document for the bootstrap mode. */
  bootstrapDocument?: string;
}

/** Body for POST /services/pipelines/{app}/resources/{resource}/copy (UI-P-06). */
export interface PipelineResourceCopyRequest {
  name: string;
  description?: string;
}

/** Resource cache configuration (CCH-01/CCH-02). */
export interface PipelineCacheConfig {
  present?: boolean;
  enabled?: boolean;
  additionalKeys?: string[];
  dependencies?: string[];
}

/** Result-pager settings (PAG-01 page size / max pages, PAG-02 sort spec). */
export interface PipelinePager {
  present?: boolean;
  maxRowsPerPage?: number;
  maxPages?: number;
  maxPageLinks?: number;
  sort?: PipelinePagerSort[];
}

export interface PipelineIrUpdater extends PipelineIrStagePresence {
  allowInsert?: boolean;
  allowUpdate?: boolean;
  allowDelete?: boolean;
  updateColumnCount?: number;
  /** Ordered key columns for row identity persisted on update-kind resources (UPD-02). */
  keyColumns?: string[];
}

/** Pipe stages for one IR resource. */
export interface PipelineIrStages {
  pageTank?: PipelineIrPageTank;
  backendTank?: PipelineIrBackendTank;
  mapper?: PipelineIrMapper;
  selector?: PipelineIrSelector;
  pager?: PipelineIrPager;
  updater?: PipelineIrUpdater;
  cache?: PipelineCacheConfig;
}

/** One request resource in GET /services/pipelines/{idOrName}/ir. */
export interface PipelineIrResource {
  name?: string;
  description?: string;
  kind?: string;
  requestPage?: string;
  transactionMode?: string;
  pipeName?: string;
  stages?: PipelineIrStages;
  webhookHooks?: PipelineWebhookHooks;
  hooks?: PipelineHooks;
  binary?: PipelineBinaryResource;
  resultPage?: PipelineResultPage;
  /** Classic import inspect list (path-safe stylesheets). */
  resultPages?: PipelineResultPage[];
}

/** App meta nested under Pipeline IR. */
export interface PipelineIrAppMeta {
  id?: number;
  name?: string;
  description?: string;
  requestRoot?: string;
  enabled?: boolean;
  hidden?: boolean;
  appType?: string;
  version?: string;
  tracingEnabled?: boolean;
}

/**
 * Read-only Pipeline IR document from GET /services/pipelines/{idOrName}/ir
 * (pipeline-ir-v1). Native IR when present; otherwise classic import in memory.
 */
export interface PipelineIrDocument {
  irVersion?: string;
  source?: string;
  app?: PipelineIrAppMeta;
  resources?: PipelineIrResource[];
}

/**
 * Body for {@code POST /services/pipelines/{app}/resources/{resource}/execute}.
 * Peers server {@code PipelineExecuteRequest} ({@code params}, {@code rows}, optional
 * {@code operation} / {@code keyColumns}, PAG-03 {@code page} / {@code pageSize}).
 */
export interface PipelineExecuteRequest {
  operation?: string;
  params?: Record<string, unknown>;
  rows?: Array<Record<string, unknown>>;
  keyColumns?: string[];
  /** {@code .html} applies XSL; {@code .json}/{@code .xml} skip XSL (raw structured). */
  requestExtension?: string;
  /** {@code text/html} applies XSL; {@code application/json} / XML skip XSL. */
  accept?: string;
  /** 1-based page number for paged query reads (PAG-03); absent means unpaged. */
  page?: number;
  /** Page size for paged query reads (PAG-03); must be >= 1 when set. */
  pageSize?: number;
}

/**
 * Paging metadata for a paged query read (PAG-03 counts + page links).
 * Peers server {@code PipelinePagingMeta}: links are page numbers, never URIs.
 */
export interface PipelinePagingMeta {
  page?: number;
  pageSize?: number;
  totalCount?: number;
  totalPages?: number;
  first?: number | null;
  prev?: number | null;
  next?: number | null;
  last?: number | null;
  pages?: number[];
}

/** Result from native pipeline IR execute. */
export interface PipelineExecuteResult {
  appName?: string;
  resourceName?: string;
  kind?: string;
  operation?: string;
  rowCount?: number;
  affectedRows?: number;
  rows?: Array<Record<string, unknown>>;
  hookTrace?: string[];
  meta?: Record<string, unknown>;
  /** Paging counts + page links for paged query reads (PAG-03); absent when unpaged. */
  paging?: PipelinePagingMeta | null;
  /** HTML from result-page XSL merge when the request asked for HTML. */
  html?: string;
  /** Untransformed row XML when the request asked for XML (no XSL). */
  xml?: string;
}

/**
 * One design-time validation problem from Admin
 * {@code GET /services/pipelines/{idOrName}/validation} (wave 3 REST; feature-detect).
 */
export interface ApplicationValidationProblem {
  severity?: string;
  code?: string;
  message?: string;
  resource?: string;
  path?: string;
}

/** Validation / problems summary for one pipeline application. */
export interface ApplicationValidationResult {
  id?: number;
  name?: string;
  valid?: boolean;
  errorCount?: number;
  warningCount?: number;
  problems?: ApplicationValidationProblem[];
}

/** CMS locale summary from GET /services/locales. */
export interface LocaleSummary {
  id?: number;
  /** Canonical locale object GUID (ObjectTypeEnum.LOCALE) for Object ACL. */
  guid?: RestGuid;
  languageString?: string;
  label?: string;
  description?: string;
  status?: string;
  /** RXLOCALE.ISBASE — language-only / base locale. */
  baseLocale?: boolean;
  /**
   * RXLOCALE.CONTENTUSABLE — locale may hold content. System-only locales
   * ({@code false}) are excluded from translation target lists. Absent
   * (pre-flag payloads) means usable.
   */
  contentUsable?: boolean;
  /** Exact RXLOCALEFORMAT row present for this language string. */
  hasFormatProfile?: boolean;
}

/** RXLOCALEFORMAT row (keyed by language string, not LOCALEID). */
export interface LocaleFormatSummary {
  languageString?: string;
  textDir?: string;
  datePattern?: string;
  timePattern?: string;
  dateTimePattern?: string;
  decimalSep?: string;
  groupingSep?: string;
  currencyCode?: string;
  currencyPattern?: string;
  /** ISO 1=Monday … 7=Sunday. JSON null / omitted vs send-null: UI sends null to clear. */
  firstDayOfWeek?: number | null;
  measurementSystem?: string;
  defaultTz?: string;
  numberingSystem?: string;
  calendar?: string;
  /**
   * Ordered per-locale fallback chain (#5788). Omitted when no chain is stored;
   * an empty array clears. JAXB JSON may unwrap a one-element list to a string.
   */
  fallbackChain?: string[] | string | null;
}

/** Locale detail including optional exact format profile. */
export interface LocaleDetail extends LocaleSummary {
  format?: LocaleFormatSummary | null;
  designGaps?: DesignGap[];
}

/**
 * One auto-translation setting (locale × content type) from
 * GET/PUT /services/locales/auto-translations.
 */
export interface AutoTranslationRow {
  locale?: string;
  contentTypeId?: number;
  contentTypeName?: string;
  workflowId?: number;
  workflowName?: string;
  communityId?: number;
  communityName?: string;
}

/** Shared field group summary from GET /services/sharedfields. */
export interface SharedFieldGroupSummary {
  name?: string;
  filename?: string;
  fieldCount?: number;
}

/** Field row from GET /services/sharedfields/{name}. */
export interface SharedFieldSummary {
  name?: string;
  dataType?: string;
  searchable?: boolean;
  required?: boolean;
  readOnly?: boolean;
  occurrence?: string;
  /** Display label when resolved from the display mapping. */
  label?: string;
  /** Control name when resolved from the display mapping. */
  control?: string;
  /** Backend storage size / data format (set on add; unchanged on PUT). */
  storageSize?: string;
  /** Default value literal text. */
  defaultValue?: string;
  /** Mime type mode: default | fromSelection | fromExtField | fromMimeTypeField. */
  mimeTypeMode?: string;
  /** Mime type value or referenced field name. */
  mimeTypeValue?: string;
  /** Single-character ALT shortcut mnemonic. */
  mnemonic?: string;
  /** Validation error label text. */
  errorLabel?: string;
  /** True when the field is shown in preview. */
  showInPreview?: boolean;
  /** True when binary field shows clear-field checkbox. */
  showClearBinary?: boolean;
  /** True when field is included in full-text multi-field query. */
  includeInMultiFieldQuery?: boolean;
  /** Visible to global query — explicit alias of includeInMultiFieldQuery. */
  visibleToGlobalQuery?: boolean;
  /** Search transformation enabled for the field. */
  enableTransformation?: boolean;
  /** Content tokenized as a single search token. */
  tokenizeSearchContent?: boolean;
}

/** Shared field group detail (GET catalog; POST/PUT group write). */
export interface SharedFieldGroupDetail {
  name?: string;
  filename?: string;
  fields?: SharedFieldSummary[];
  designGaps?: DesignGap[];
}

/** One content type row from GET {@code /services/sharedfields/{group}/fields/{field}/usage}. */
export interface SharedFieldUsageEntry {
  contentTypeName?: string;
  contentTypeId?: number;
}

/**
 * Where-used list for one shared field. {@code usedBy} is name-sorted and
 * empty when no content type includes the field.
 */
export interface SharedFieldUsage {
  groupName?: string;
  fieldName?: string;
  usedBy?: SharedFieldUsageEntry[];
}

/**
 * Jackson {@code SharedFieldControlProperties} body for CD-15
 * GET/PUT {@code /services/sharedfields/{group}/fields/{field}/controlProperties}.
 */
export interface SharedFieldControlProperties {
  fieldName?: string;
  control?: string;
  properties?: ContentTypeControlProperty[];
  choices?: ContentTypeChoiceCatalog;
  designGaps?: DesignGap[];
}

/** Field row from GET /services/systemdef (PUT patches field properties). */
export interface SystemDefFieldSummary {
  name?: string;
  dataType?: string;
  searchable?: boolean;
  required?: boolean;
  readOnly?: boolean;
  occurrence?: string;
  /** Display label when resolved from the display mapping. */
  label?: string;
  /** Control name when resolved from the display mapping. */
  control?: string;
  /** Backend storage size / data format (set on add; unchanged on PUT). */
  storageSize?: string;
  /** Default value literal text. */
  defaultValue?: string;
  /** Mime type mode: default | fromSelection | fromExtField | fromMimeTypeField. */
  mimeTypeMode?: string;
  /** Mime type value or referenced field name. */
  mimeTypeValue?: string;
  /** Single-character ALT shortcut mnemonic. */
  mnemonic?: string;
  /** Validation error label text. */
  errorLabel?: string;
  /** True when the field is shown in preview. */
  showInPreview?: boolean;
  /** True when binary field shows clear-field checkbox. */
  showClearBinary?: boolean;
  /** True when field is included in full-text multi-field query. */
  includeInMultiFieldQuery?: boolean;
  /** Visible to global query — explicit alias of includeInMultiFieldQuery. */
  visibleToGlobalQuery?: boolean;
  /** Search transformation enabled for the field. */
  enableTransformation?: boolean;
  /** Content tokenized as a single search token. */
  tokenizeSearchContent?: boolean;
}

/** Content-editor system definition catalog (GET/PUT /services/systemdef). */
export interface SystemDefDetail {
  fieldCount?: number;
  cacheTimeoutMinutes?: number;
  fields?: SystemDefFieldSummary[];
  designGaps?: DesignGap[];
}

/**
 * Jackson {@code SystemDefControlProperties} body for CD-16
 * GET/PUT {@code /services/systemdef/fields/{fieldName}/controlProperties}.
 */
export interface SystemDefControlProperties {
  fieldName?: string;
  control?: string;
  properties?: ContentTypeControlProperty[];
  choices?: ContentTypeChoiceCatalog;
  designGaps?: DesignGap[];
}

/** One clause in a conditional system-def stylesheet or redirect rule expression. */
export interface SystemDefCondition {
  variable?: string;
  operator?: string;
  value?: string;
  booleanOperator?: string;
}

/** Conditional stylesheet entry (href + condition clauses). */
export interface SystemDefConditionalStylesheet {
  href?: string;
  conditions?: SystemDefCondition[];
}

/** Command-handler default stylesheet association (CD-16 SYS_STYLESHEET). */
export interface SystemDefCommandHandlerStylesheet {
  commandHandler?: string;
  href?: string;
  conditionals?: SystemDefConditionalStylesheet[];
}

/**
 * Jackson {@code SystemDefStylesheets} body for CD-16
 * GET/PUT {@code /services/systemdef/stylesheets}.
 */
export interface SystemDefStylesheets {
  handlers?: SystemDefCommandHandlerStylesheet[];
  designGaps?: DesignGap[];
}

/** Conditional application-flow redirect entry (href + condition clauses). */
export interface SystemDefConditionalRedirect {
  href?: string;
  conditions?: SystemDefCondition[];
}

/** Command-handler default application-flow redirect (CD-16 SYS_APP_FLOW). */
export interface SystemDefCommandHandlerRedirect {
  commandHandler?: string;
  href?: string;
  conditionals?: SystemDefConditionalRedirect[];
}

/**
 * Jackson {@code SystemDefApplicationFlow} body for CD-16
 * GET/PUT {@code /services/systemdef/applicationFlow}.
 */
export interface SystemDefApplicationFlow {
  handlers?: SystemDefCommandHandlerRedirect[];
  designGaps?: DesignGap[];
}

/** Item filter rule param from GET /services/itemfilters. */
export interface ItemFilterRuleParam {
  name?: string;
  value?: string;
}

/** Item filter rule definition. */
export interface ItemFilterRule {
  name?: string;
  ruleId?: RestGuid;
  params?: ItemFilterRuleParam[];
}

/** Assembly item filter (AS-07). */
export interface ItemFilter {
  filterId?: RestGuid;
  name?: string;
  description?: string;
  legacyAuthtype?: number;
  rules?: ItemFilterRule[];
  /** When true, clears all rules (companion to rules: [] when providers drop empty arrays). */
  clearRules?: boolean;
  parentFilter?: ItemFilter | null;
}

/** Display format column from GET /services/displayformats. */
export interface DisplayFormatColumn {
  source?: string;
  displayName?: string;
  description?: string;
  renderType?: string;
  position?: number;
  width?: number;
  categorized?: boolean;
  /**
   * Numeric grouping ({@code PSDisplayColumn.GROUPING_FLAT}=0,
   * {@code GROUPING_CATEGORY}=1). Mirrors {@link categorized}: GET populates
   * both in sync, {@code categorized} stays authoritative on save, and the
   * editor sends both fields in sync so the pair round-trips cleanly.
   */
  groupingType?: number;
  ascendingSort?: boolean;
  descendingSort?: boolean;
  /** Wire alias of ascendingSort (true = ascending default). */
  sortOrder?: boolean;
  textType?: boolean;
  numberType?: boolean;
  dateType?: boolean;
  imageType?: boolean;
}

/** One format-level key/value property of a display format (REST {@code DisplayFormatProperty}). */
export interface DisplayFormatProperty {
  propertyId?: string;
  propertyName?: string;
  /** Single value; present for single-valued properties. */
  propertyValue?: string;
  description?: string;
  /** Values for multi-valued properties; {@code propertyValue} is used for single-valued ones. */
  propertyValues?: string[];
}

/** CX display format (UI-05). */
export interface DisplayFormat {
  guid?: RestGuid;
  /** Plain host-type-uuid from adaptor when nested Guid is hard to bind (#3200). */
  guidString?: string;
  name?: string;
  label?: string;
  displayName?: string;
  description?: string;
  internalName?: string;
  displayId?: number;
  validForRelatedContent?: boolean;
  validForViewsAndSearches?: boolean;
  validForFolder?: boolean;
  /**
   * Read-only comma-separated field names not valid for folder display formats
   * (server-populated, e.g. {@code sys_folderid, sys_siteid}).
   */
  invalidFolderFieldNames?: string;
  /**
   * Format-level key/value properties. Includes managed rows (communities, sort, usage) on read;
   * the editor only edits the custom subset. Omit on PUT to leave stored properties unchanged.
   */
  properties?:
    | DisplayFormatProperty[]
    | DisplayFormatProperty
    | { DisplayFormatProperty?: DisplayFormatProperty | DisplayFormatProperty[] };
  /** Internal name of the default sort column (Workbench sortColumn property). */
  sortedColumnNames?: string;
  ascendingSort?: boolean;
  descendingSort?: boolean;
  columns?:
    | DisplayFormatColumn[]
    | DisplayFormatColumn
    | { DisplayFormatColumn?: DisplayFormatColumn | DisplayFormatColumn[] };
  /**
   * Allowed communities as `{guid,name}` rows. Empty / omitted on GET is all
   * communities. PUT omitted leaves visibility unchanged; PUT `[]` is all.
   */
  allowedCommunities?: { guid?: string; name?: string }[] | Record<string, string> | { entry?: unknown };
}

/** Action menu parameter. */
export interface ActionMenuParameter {
  name?: string;
  value?: string;
  description?: string;
}

/** Action menu property. */
export interface ActionMenuProperty {
  name?: string;
  value?: string;
  description?: string;
  actionId?: number;
}

/** Workbench Visibility context (REST {@code ActionMenuVisibilityContext}). */
export interface ActionMenuVisibilityContext {
  name?: string;
  description?: string;
  /** Jackson/JAXB {@code getValue}/{@code setValue}. */
  value?: string;
  /** Alternate wire name if a serializer uses the field, not the getter. */
  values?: string;
}

/** Mode-uicontext mapping (REST {@code ActionMenuModeUIContext}). */
export interface ActionMenuModeUIContext {
  modeId?: string;
  modeName?: string;
  contextId?: string;
  contextName?: string;
  description?: string;
}

/** CX action menu (UI-02 / UI-03). */
export interface ActionMenu {
  id?: number;
  guid?: RestGuid;
  /** Plain host-type-uuid when nested Guid is hard to bind (#3380). */
  guidString?: string;
  name?: string;
  label?: string;
  description?: string;
  url?: string;
  sortRank?: number;
  menuType?: string;
  handler?: string;
  parameters?: ActionMenuParameter[];
  properties?: ActionMenuProperty[];
  visibilityContexts?: ActionMenuVisibilityContext[];
  uiContexts?: ActionMenuModeUIContext[];
  /**
   * True when GET catalog detail could not overlay design visibility/uiContexts.
   * Empty collection arrays are then not authoritative; PUT should omit them.
   */
  partialOverlay?: boolean;
  /** Nested catalog children (GET); write uses PUT /actions/{id}/children. */
  children?: ActionMenu[];
  parentId?: number;
  /** Structured design capability gaps; filled by actionMenusApi when absent. */
  designGaps?: DesignGap[];
}

/** Search field criterion from GET/PUT /services/searches. */
export interface SearchFieldSummary {
  fieldName?: string;
  displayName?: string;
  operator?: string;
  fieldValue?: string;
  fieldType?: string;
  position?: number;
}

/** CX search definition (UI-06). */
export interface SearchDef {
  guid?: RestGuid;
  id?: number;
  name?: string;
  label?: string;
  description?: string;
  type?: string;
  displayFormatId?: string;
  url?: string;
  parentCategory?: number;
  maximumResultSize?: number;
  userSearch?: boolean;
  customSearch?: boolean;
  standardSearch?: boolean;
  userCustomizable?: boolean;
  caseSensitive?: boolean;
  /** PSSearch PROP_SEARCH_ENGINE_TYPE: "internal" | "external". */
  searchEngineType?: string;
  /** Read-only convenience derived from searchEngineType + kind. */
  useExternalSearch?: boolean;
  /** PSSearch PROP_SEARCH_MODE: "simple" | "advanced". */
  searchMode?: string;
  /** PSSearch PROP_FULLTEXTQUERY. */
  fullTextQuery?: string;
  /** PSSearch PROP_QUERYTYPE (legacy). */
  queryType?: string;
  /** PSSearch PROP_EXPANSIONLEVEL (legacy). */
  expansionLevel?: string;
  /** PSSearch PROP_BODYFILTER ("Filter with"). */
  bodyFilter?: string;
  /** PSSearch PROP_FOLDER_PATH — folder-scope root path or folder id. */
  folderPath?: string;
  /** PSSearch PROP_FOLDER_PATH_RECURSE. */
  includeSubFolders?: boolean;
  fields?: SearchFieldSummary[];
  /** Structured {code,message} on detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
}

/**
 * Optional overrides for {@code POST /services/searches/{idOrName}/execute}.
 * Mirrors {@code com.percussion.rest.searches.SearchExecuteRequest}.
 */
export interface SearchExecuteRequest {
  folderPath?: string;
  startIndex?: number;
  maxResults?: number;
  sortColumn?: string;
  sortOrder?: string;
}

/**
 * One result row from design-search execute.
 * Mirrors {@code com.percussion.rest.searches.SearchResultItem}.
 */
export interface SearchResultItem {
  id?: string;
  name?: string;
  title?: string;
  folderPath?: string;
  type?: string;
}

/**
 * Paged result envelope for design-search execute.
 * Mirrors {@code com.percussion.rest.searches.SearchExecuteResult}.
 *
 * CXF/JAXB collapses a one-row result list to a bare object instead of a
 * one-element array; unwrappers must accept both shapes (#7582).
 */
export interface SearchExecuteResult {
  children?: SearchResultItem[] | SearchResultItem;
  totalCount?: number;
  startIndex?: number;
  searchName?: string;
  displayFormatId?: string;
}

/** View field criterion from GET /services/views. */
export interface ViewFieldSummary {
  fieldName?: string;
  displayName?: string;
  operator?: string;
  fieldValue?: string;
  fieldType?: string;
  position?: number;
}

/** CX view definition (UI-07). */
export interface ViewDef {
  guid?: RestGuid;
  /** Plain host-type-uuid when nested Guid is hard to bind (#3380). */
  guidString?: string;
  id?: number;
  name?: string;
  label?: string;
  description?: string;
  type?: string;
  displayFormatId?: string;
  url?: string;
  parentCategory?: number;
  maximumResultSize?: number;
  standardView?: boolean;
  customView?: boolean;
  view?: boolean;
  userCustomizable?: boolean;
  caseSensitive?: boolean;
  /** PSSearch PROP_SEARCH_ENGINE_TYPE: "internal" | "external". */
  searchEngineType?: string;
  /** Read-only convenience derived from searchEngineType + kind. */
  useExternalSearch?: boolean;
  /** PSSearch PROP_SEARCH_MODE: "simple" | "advanced". */
  searchMode?: string;
  /** PSSearch PROP_FULLTEXTQUERY. */
  fullTextQuery?: string;
  /** PSSearch PROP_QUERYTYPE (legacy). */
  queryType?: string;
  /** PSSearch PROP_EXPANSIONLEVEL (legacy). */
  expansionLevel?: string;
  /** PSSearch PROP_BODYFILTER ("Filter with"). */
  bodyFilter?: string;
  /** PSSearch PROP_FOLDER_PATH — folder-scope root path or folder id. */
  folderPath?: string;
  /** PSSearch PROP_FOLDER_PATH_RECURSE. */
  includeSubFolders?: boolean;
  fields?: ViewFieldSummary[];
  /** Structured {code,message} on detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
}

/**
 * Optional overrides for {@code POST /services/views/{idOrName}/execute}.
 * Mirrors {@code com.percussion.rest.views.ViewExecuteRequest} (V1 / #3115).
 * The SPA wraps this under the JAXB root {@code ViewExecuteRequest} (#3318).
 */
export interface ViewExecuteRequest {
  folderPath?: string;
  startIndex?: number;
  maxResults?: number;
  sortColumn?: string;
  sortOrder?: string;
}

/**
 * One result row from design-view execute.
 * Mirrors {@code com.percussion.rest.views.ViewResultItem}.
 */
export interface ViewResultItem {
  id?: string;
  name?: string;
  title?: string;
  folderPath?: string;
  type?: string;
}

/**
 * Paged result envelope for design-view execute.
 * Mirrors {@code com.percussion.rest.views.ViewExecuteResult}.
 */
export interface ViewExecuteResult {
  children?: ViewResultItem[];
  totalCount?: number;
  startIndex?: number;
  viewName?: string;
  displayFormatId?: string;
}

/** One parameter on an extension method map entry. */
export interface ExtensionMethodParam {
  name?: string;
  dataType?: string;
  description?: string;
}

/** One method on GET/PUT Extension.methods. */
export interface ExtensionMethodDef {
  name?: string;
  description?: string;
  returnType?: string;
  parameters?: ExtensionMethodParam[];
}

/** Server extension from GET /services/extensions/catalog. */
export interface ExtensionDef {
  handlerName?: string;
  context?: string;
  extensionName?: string;
  category?: string;
  fqn?: string;
  version?: number;
  deprecated?: boolean;
  restoreRequestParamsOnError?: boolean;
  /**
   * Read-only (#9806): derived server-side from `supportedInterfaces`
   * containing `com.percussion.extension.IPSJexlExpression`. Ignored on
   * write — see `ExtensionWriteBody`, which deliberately omits this field.
   */
  jexlExtension?: boolean;
  supportedInterfaces?: string[];
  /** Resource addresses loaded by the extension (#9408). */
  resourceLocations?: string[];
  /** Resources this extension supplies to other extensions (#9408). */
  suppliedResources?: string[];
  /** Extension references this extension depends on (#9408). */
  requiredApplications?: string[];
  runtimeParameters?: { name?: string; dataType?: string; description?: string }[];
  initParameters?: Record<string, string>;
  methods?: Record<string, ExtensionMethodDef> | ExtensionMethodDef[];
  /** Structured design capability gaps; defaults filled by extensionsApi when absent. */
  designGaps?: DesignGap[];
}

/** One condition clause on a relationship-type effect. */
export interface RelationshipTypeEffectCondition {
  variable?: string;
  operator?: string;
  value?: string;
  booleanOperator?: string;
}

/** Effect row on a relationship type. */
export interface RelationshipTypeEffectSummary {
  name?: string;
  extensionRef?: string;
  activationEndPoint?: string;
  conditions?: RelationshipTypeEffectCondition[];
  executionContexts?: string[];
  clearConditions?: boolean;
  clearExecutionContexts?: boolean;
  /** Literal function (extension-call parameter) values, in call order. */
  functionParams?: string[];
  /** PUT: create this entry as a new effect when it matches nothing existing. */
  addEffect?: boolean;
  /** PUT: delete the matched existing effect. */
  removeEffect?: boolean;
}

/** Property row on a relationship type. */
export interface RelationshipTypePropertySummary {
  name?: string;
  value?: string;
}

/** Cloning field override (content-editor field + UDF) on a relationship type. */
export interface RelationshipTypeCloneOverride {
  fieldName?: string;
  extensionRef?: string;
  extensionParams?: string[];
  /** Rule list evaluated for this override; PUT replaces when present. */
  conditions?: RelationshipTypeEffectCondition[];
  /** When true, clears override conditions. */
  clearConditions?: boolean;
}

/** Relationship type from GET/POST/PUT /services/relationshiptypes (SY-03). */
export interface RelationshipTypeDef {
  guid?: RestGuid;
  name?: string;
  label?: string;
  description?: string;
  type?: string;
  category?: string;
  categoryLabel?: string;
  systemType?: boolean;
  userType?: boolean;
  allowCloning?: boolean;
  useOwnerRevision?: boolean;
  useDependentRevision?: boolean;
  /** POST-only: existing name/GUID to copy mutable fields from. */
  copyFrom?: string;
  effects?: RelationshipTypeEffectSummary[];
  systemProperties?: RelationshipTypePropertySummary[];
  userProperties?: RelationshipTypePropertySummary[];
  /** Cloning field overrides; PUT replaces the list when present. */
  cloneOverrides?: RelationshipTypeCloneOverride[];
  /** When true, clears overrides (companion to cloneOverrides: [] when providers drop empty arrays). */
  clearCloneOverrides?: boolean;
  /** Structured {code,message} on detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
}

/** Workflow step from workflowmanagement PSUiWorkflow. */
export interface WorkflowStepRoleTransitionSummary {
  /** PSUiWorkflowStepRoleTransition.transitionPermission */
  transitionPermission?: string;
  /** Alias some envelopes use instead of transitionPermission. */
  transitionName?: string;
}

export interface WorkflowStepRoleSummary {
  roleName?: string;
  roleId?: number;
  roleTransitions?: WorkflowStepRoleTransitionSummary[];
}

/** One stored Reader/Assignee/Admin/None row from GET .../role-assignments. */
export interface WorkflowStepRoleAssignment {
  stepName?: string;
  roleName?: string;
  assignmentType?: string;
  /** Stored ISNOTIFYON. */
  notify?: boolean;
  /** Stored SHOWININBOX. */
  inbox?: boolean;
  /** Stored adhoc type: disabled, enabled, or anonymous. */
  adhocType?: string;
}

export interface WorkflowStepSummary {
  stepName?: string;
  /** PSState.description mirrored on PSUiWorkflowStep (#8401). */
  description?: string;
  /** PSState.contentValidValue: y Public, n Draft, i Ignore, u Unpublish, x Archive. */
  contentValidValue?: string;
  /** PSState.sortOrder. */
  sortOrder?: number;
  permissionNames?: string[];
  stepRoles?: WorkflowStepRoleSummary[];
}

/**
 * Workflow catalog row from GET /services/workflowmanagement/workflows
 * (PSUiWorkflow — SY-04 association browse).
 */
/** Read-only state/transition graph from GET /services/workflows/{id}/graph. */
export interface WorkflowGraphEdge {
  from?: string;
  to?: string;
  label?: string;
  /** True when the transition dialog must block an empty comment. */
  commentRequired?: boolean;
  /**
   * Approvals required on a regular transition. Omitted on aging edges.
   * A negative value is the each-role sentinel.
   */
  approvalsRequired?: number;
  /**
   * Whether this regular transition is the default from its step.
   * Omitted on aging edges. Exactly one regular edge from a step is true after a successful mark.
   */
  defaultTransition?: boolean;
  /**
   * True when every role may fire this regular transition.
   * Omitted on aging edges. False only after a successful single-role restriction.
   */
  allowAllRoles?: boolean;
  /**
   * Role names that may fire a restricted regular transition.
   * Omitted while the transition still allows every role, and omitted on aging edges.
   */
  allowedRoles?: string[];
  /** True for an aging transition. Comment-required and approvals required do not apply. */
  aging?: boolean;
  /** Minutes on an absolute or repeated aging transition. Omitted on system-field edges. */
  intervalMinutes?: number;
  /**
   * ABSOLUTE, REPEATED, or SYSTEM_FIELD. Omitted on regular edges.
   * A repeated create sets REPEATED. A system-field create sets SYSTEM_FIELD.
   * An omitted create type stays ABSOLUTE.
   */
  agingType?: string;
  /**
   * Content-status date column on a SYSTEM_FIELD aging edge.
   * CONTENTSTARTDATE, CONTENTEXPIRYDATE, or REMINDERDATE.
   */
  systemField?: string;
  /**
   * Registered IPSWorkflowAction extension FQN assigned to this transition, or omitted when none.
   * Present on regular and aging edges.
   */
  transitionAction?: string;
}

/** One workflow state node from the graph payload. */
export interface WorkflowGraphNode {
  name?: string;
  /** PSState.description for this step (#8401). */
  description?: string;
  /** PSState.contentValidValue: y Public, n Draft, i Ignore, u Unpublish, x Archive. */
  contentValidValue?: string;
  /** PSState.sortOrder for this step. */
  sortOrder?: number;
}

export interface WorkflowGraph {
  workflowName?: string;
  packaged?: boolean;
  defaultWorkflow?: boolean;
  /** Canonical workflow object GUID (ObjectTypeEnum.WORKFLOW) for Object ACL. */
  guid?: RestGuid;
  /** Workflow role names an admin can choose when restricting a transition. */
  roles?: string[];
  /** Registered IPSWorkflowAction extension FQNs an admin can assign to a transition. */
  transitionActions?: string[];
  nodes?: WorkflowGraphNode[];
  edges?: WorkflowGraphEdge[];
}

/** Workflow notification definition (GET/POST/PUT .../workflows/{id}/notifications). */
export interface WorkflowNotificationDef {
  notificationId?: number;
  description?: string;
  subject?: string;
  body?: string;
}

/** Recipient settings for one definition attached to one transition (slice 81). */
export interface WorkflowTransitionNotification {
  notificationId?: number;
  description?: string;
  subject?: string;
  /** NO_STATE_RECIPIENTS, TO_STATE_RECIPIENTS, FROM_STATE_RECIPIENTS, or TO_AND_FROM_STATE_RECIPIENTS. */
  stateRoleRecipientType?: string;
  recipients?: string[];
  ccRecipients?: string[];
}

/** Notifications attached to one regular transition (slice 81). */
export interface WorkflowTransitionNotificationList {
  from?: string;
  label?: string;
  to?: string;
  notifications?: WorkflowTransitionNotification[];
}

export interface WorkflowDef {
  workflowName?: string;
  workflowDescription?: string;
  stagingRoleNames?: string;
  defaultWorkflow?: boolean;
  workflowSteps?: WorkflowStepSummary[];
  /** Structured design capability gaps; defaults filled by workflowsApi when absent. */
  designGaps?: DesignGap[];
}

/** Server configuration from GET /services/serverconfigs (SY-02). */
export interface ServerConfigDef {
  name?: string;
  displayName?: string;
  fileName?: string;
  description?: string;
  typeId?: number;
  content?: string;
  mimeType?: string;
  characterEncoding?: string;
  contentLength?: number;
  designGaps?: DesignGap[];
}

/** Application CMS/resource file from GET /services/applicationfiles (SY-05). */
export interface ApplicationFileSummary {
  applicationName?: string;
  /** Relative path under the application root (`/` separators). */
  path?: string;
  name?: string;
  directory?: boolean;
  content?: string;
  mimeType?: string;
  characterEncoding?: string;
  contentLength?: number;
  /** True when the server reports the body as not valid UTF-8 text (binary round-trip). */
  binary?: boolean;
  /** Structured {code,message} on detail (REST-GAPS-01); wire may still be legacy string. */
  designGaps?: DesignGap[];
  lock?: { session?: string; locker?: string; remainingTime?: number };
}

/** CE control parameter from GET /services/cecontrols. */
export interface ControlParameterSummary {
  name?: string;
  description?: string;
  dataType?: string;
  paramType?: string;
  defaultValue?: string;
  required?: boolean;
}

/** Content editor control from GET /services/cecontrols (UI-01). */
export interface ControlDef {
  name?: string;
  displayName?: string;
  description?: string;
  dimension?: string;
  choiceSet?: string;
  scope?: string;
  deprecated?: boolean;
  deprecatedReplacement?: string;
  parameters?: ControlParameterSummary[];
  designGaps?: DesignGap[];
  /**
   * User-control XSL stylesheet. Detail GET round-trips the persisted file.
   * Omitted on list rows. POST/PUT replace it; omitted on write regenerates
   * the default stylesheet. System controls are not mutated.
   */
  xslSource?: string;
}

/**
 * Site catalog row from GET /services/sites (SY-04 association browse).
 * Optional fields may arrive as plain strings from Jackson.
 */
export interface SiteDef {
  name?: string;
  description?: string;
  baseUrl?: string;
  siteProtocol?: string;
  defaultDocument?: string;
  defaultFileExtention?: string;
  /** CMS folder path stored on the site. Does not move folder items. */
  folderRoot?: string;
  /**
   * Extra markup stored for the site head. Returned as text. The Publishing shell
   * must not insert it into the document.
   */
  siteAdditionalHeadContent?: string;
  /** Extra markup stored for just after the opening body tag. Text only (#9407). */
  siteAfterBodyOpenContent?: string;
  /** Extra markup stored before the closing body tag. Text only (#9407). */
  siteBeforeBodyCloseContent?: string;
  /** When true, the site overrides the system jQuery library (#9407). */
  overrideSystemJQuery?: boolean;
  /** When true, the site overrides the system jQuery UI library (#9407). */
  overrideSystemJQueryUI?: boolean;
  /** Canonical URL destination ({@code pages} or {@code sections}). */
  canonicalDist?: string;
  /** When true, canonical URLs replace the rendered location. */
  canonicalReplace?: boolean;
  pageBasedSite?: boolean;
  isCanonical?: boolean;
  canonical?: boolean;
  guid?: RestGuid;
  /** Structured design capability gaps; defaults filled by sitesApi when absent. */
  designGaps?: DesignGap[];
  /** Site-folder workflow name when loaded on detail. */
  workflowName?: string;
  /**
   * Templates associated with this site for publishing usage (name + guid).
   * GET always lists them; empty list is none. PUT: present list replaces
   * (empty clears); omit preserves (#8177).
   */
  associatedTemplates?: NamedObjectRef[];
  /**
   * Set when `associatedTemplates` could not be loaded; the list may be
   * incomplete and the UI disables association editing. Null when loaded.
   */
  associatedTemplatesGap?: string | null;
  /**
   * Traditional sites: {@code false} means no CMS NavTree (read-only here).
   * Absent or true includes managed navigation. Null/omitted on Virtual Sites.
   */
  managedNavigation?: boolean | null;
  /** Nested virtual.* when loaded via site detail GET (optional on list). */
  virtual?: VirtualSiteProperties;
}

/**
 * Wire DTO for Virtual Site source properties
 * ({@code GET|PUT /services/sites/{nameOrId}/virtual}).
 *
 * <p>Blank / missing {@code sourceKind} (or value {@code repository}) means a
 * traditional repository Site. Allow-listed virtual adapters:
 * {@code git-filesystem}, {@code csv-filesystem}, {@code sql-database},
 * {@code http-json}, {@code object-storage}, {@code rss-atom}, {@code icalendar},
 * {@code sitemap-xml}, {@code robots-txt}, {@code llms-txt}, {@code openapi-yaml},
 * {@code asyncapi-yaml}, {@code graphql-sdl}, {@code json-schema}.
 * Developer Sites save chrome includes http-json, object-storage, rss-atom, icalendar,
 * sitemap-xml, robots-txt, llms-txt, openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema (local {@code rootPath} only; no
 * cloud URLs, live feed / CalDAV / crawl / llms / OpenAPI / AsyncAPI / GraphQL / JSON Schema fetch credentials, or
 * {@code virtual.remoteUrl} on those kinds). json-schema shows Build/Preview/Publish chrome after save. Build chrome is shown after save for
 * git/csv/sql/http-json/object-storage/rss-atom/icalendar/sitemap-xml/robots-txt/llms-txt/openapi-yaml/asyncapi-yaml/graphql-sdl/json-schema.
 * Preview chrome is shown for
 * git/csv/sql/http-json/object-storage/rss-atom/icalendar/sitemap-xml/robots-txt/llms-txt/openapi-yaml/asyncapi-yaml/graphql-sdl/json-schema
 * (last-build local HTML; missing build stays unavailable). Publish chrome is shown for
 * git/csv/sql/http-json/object-storage/rss-atom/icalendar/sitemap-xml/robots-txt/llms-txt/openapi-yaml/asyncapi-yaml/graphql-sdl/json-schema
 * (sitemap-xml, robots-txt, llms-txt, openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema copy last-build local HTML to
 * {@code IPSSite.root}; leftover remoteUrl/credentials/graphql.url/jsonschema.url fail closed).
 * Repository / unknown kinds hide that chrome.
 */
export interface VirtualSiteProperties {
  sourceKind?: string | null;
  rootPath?: string | null;
  /**
   * Optional Git remote ({@code virtual.remoteUrl}). When set, Build clones or
   * fetches before discover (#3568). Blank keeps local {@code rootPath}.
   */
  remoteUrl?: string | null;
  /** Optional Git branch when {@code remoteUrl} is set (default {@code main}). */
  branch?: string | null;
  configFile?: string | null;
  siteKey?: string | null;
  /** Read-only on responses; ignored on write. */
  virtual?: boolean | null;
}

/**
 * Optional body for {@code POST /services/sites/{nameOrId}/virtual/build}.
 * When omitted or empty, the server chooses a default output directory.
 */
export interface VirtualSiteBuildRequest {
  /** Absolute or host-relative output directory; blank uses server default. */
  outputRoot?: string | null;
}

/**
 * Outcome of a CMS-integrated Virtual Site static build
 * ({@code POST /services/sites/{nameOrId}/virtual/build}).
 *
 * <p>HTTP 200 may still report link problems via {@code hasLinkProblems}.
 */
export interface VirtualSiteBuildResult {
  siteName?: string | null;
  siteKey?: string | null;
  /** Absolute filesystem path of the static HTML output root. */
  outputPath?: string | null;
  pagesWritten?: number | null;
  linkProblemCount?: number | null;
  hasLinkProblems?: boolean | null;
  linkProblems?: string[] | null;
  writtenFiles?: string[] | null;
}

/**
 * Last-build preview availability ({@code GET /services/sites/{nameOrId}/virtual/preview}).
 * Missing output is HTTP 200 with {@code available=false} (not 500).
 */
export interface VirtualSitePreviewStatus {
  available?: boolean | null;
  /** Relative home under the output root, e.g. {@code 8.2/index.html}. */
  homePath?: string | null;
  outputPath?: string | null;
  message?: string | null;
}

/**
 * Outcome of {@code POST /services/sites/{nameOrId}/virtual/publish}:
 * build-then-copy to the Site filesystem publish root.
 *
 * <p>HTTP 200 may still report link problems via {@code hasLinkProblems}.
 */
export interface VirtualSitePublishResult {
  siteName?: string | null;
  siteKey?: string | null;
  /** Absolute filesystem path of the Site publishing location. */
  publishPath?: string | null;
  /** Absolute filesystem path of the staging build output. */
  buildOutputPath?: string | null;
  pagesWritten?: number | null;
  filesCopied?: number | null;
  linkProblemCount?: number | null;
  hasLinkProblems?: boolean | null;
  linkProblems?: string[] | null;
}

/** Supported design domains for Workbench user folders (CD-02). */
export type UserFolderDomain = "content-types" | "templates" | "slots";

/** Workbench user folder or item placeholder node (PSHierarchyNode, CD-02). */
export interface UserFolderNode {
  guid?: string | null;
  parentGuid?: string | null;
  name?: string | null;
  nodeType?: "FOLDER" | "PLACEHOLDER" | string | null;
  domain?: string | null;
  objectKey?: string | null;
  objectGuid?: string | null;
}

