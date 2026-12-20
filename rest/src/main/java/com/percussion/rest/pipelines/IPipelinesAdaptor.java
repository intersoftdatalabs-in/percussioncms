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

package com.percussion.rest.pipelines;

import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import java.net.URI;
import java.util.List;
import java.util.Map;

public interface IPipelinesAdaptor {

  /**
   * List server applications visible to the current security token.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param nameFilter optional case-insensitive name/description substring; blank = no filter
   * @param limit max rows to return (clamped by implementation)
   * @param offset zero-based offset into the sorted result
   * @return application summaries, never {@code null}
   */
  List<ApplicationSummary> listApplications(URI baseUri, String nameFilter, int limit, int offset);

  /**
   * Load one application by internal name or numeric id.
   *
   * @return detail, or {@code null} when not found / not visible
   */
  ApplicationDetail getApplication(URI baseUri, String idOrName);

  /**
   * Load a read-only Pipeline IR document for an application (native IR file, or classic import
   * fallback). Does <strong>not</strong> persist IR or mutate the object store.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return IR document aligned with pipeline-ir-v1, or {@code null} when not found / not visible
   */
  PipelineIrDocument getPipelineIr(URI baseUri, String idOrName);

  /**
   * Build an OpenAPI 3 object graph from a pipeline's IR resources (native file or classic
   * import preview). Does <strong>not</strong> persist IR or publish to a registry.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return OpenAPI 3 map, or {@code null} when not found / not visible
   */
  Map<String, Object> getOpenApi(URI baseUri, String idOrName);

  /**
   * Admin: publish an OpenAPI 3 snapshot generated from a pipeline's IR resources (native file
   * or classic import preview) to the file-backed IR store ({@code
   * &lt;storeRoot&gt;/&lt;app&gt;/openapi.yaml|json}). Re-publish overwrites the snapshot. Does
   * <strong>not</strong> publish to an external registry. Classic XML Applications are not
   * mutated.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @param format {@code yaml} (default) or {@code json}
   * @return publish result with file name and resource count, never {@code null}
   */
  PipelineOpenApiPublishResult publishOpenApi(URI baseUri, String idOrName, String format);

  /**
   * Execute a native pipeline IR resource via {@code IPSPipelineRuntimeService}.
   *
   * <p>Developer smoke / Slice A residual — does <strong>not</strong> call classic {@code
   * PSQueryHandler} / {@code PSUpdateHandler}. JSON request/result shapes match the system model
   * types used by the runtime codec.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param appName native IR application name
   * @param resourceName resource within the IR document
   * @param request params/rows body; {@code null} treated as empty by implementations
   * @return execute result, never {@code null}
   */
  PipelineExecuteResult execute(
      URI baseUri, String appName, String resourceName, PipelineExecuteRequest request);

  /**
   * Admin: persist application security settings (ACL entries, data encryptor policy, notifier
   * config) on a native pipeline application (APP-09 / §5.11, parent #1690). Native IR wins;
   * classic XML Applications are imported as the fallback snapshot and never rewritten. Values are
   * validated fail-closed (400 on invalid ACL/encryptor/notifier shapes).
   *
   * @return saved settings, never {@code null}
   */
  PipelineSecuritySettings putSecurity(
      URI baseUri, String idOrName, PipelineSecuritySettings settings);

  /**
   * Admin: read application security settings for a catalog application (native IR when present;
   * classic XML import fallback otherwise).
   *
   * @return security settings, or {@code null} when the application is not visible
   */
  PipelineSecuritySettings getSecurity(URI baseUri, String idOrName);

  /**
   * Admin: effective pipeline HTTP host allow-list from {@code server.properties} ({@code
   * pipeline.http.allowedHosts}, parent #1690 §5.2 / #8550), failing closed to loopback when
   * unconfigured. When {@code target} is non-blank it is evaluated (URL or bare host) against
   * the effective list.
   *
   * @param target optional URL or host to evaluate; {@code null}/blank skips evaluation
   * @return diagnostics, never {@code null}
   */
  PipelineHttpDiagnostics getHttpDiagnostics(URI baseUri, String target);

  /**
   * Admin: send a test notification through the application's persisted notifier (parent #1690
   * §5.11 / #8550). Always returns a structured result; transport failures are {@code
   * status=failed}, never a 500.
   *
   * @return test result, never {@code null}; {@code null} only when the application is not visible
   */
  PipelineNotifierTestResult testNotifier(URI baseUri, String idOrName);

  /**
   * Admin: persist native IR HTTP backend tank for one resource (loopback / local fixture URL
   * only). Classic XML Applications are not mutated.
   *
   * @return saved tank, never {@code null}
   */
  PipelineHttpBackendTank putHttpBackendTank(
      URI baseUri, String appName, String resourceName, PipelineHttpBackendTank tank);

  /**
   * Test-invoke one native pipeline resource with a sample payload (Slice C part 2, parent
   * #1690). Read-only by default: update-kind resources require an explicit {@code confirm},
   * otherwise the call fails closed before anything executes. Returns the execute result plus
   * the last-trace link for the response viewer. Classic XML Applications are not mutated.
   *
   * @param baseUri request base URI (used to build the trace link)
   * @param appName native IR application name
   * @param resourceName resource within the IR document
   * @param request sample payload ({@code params} / {@code rows}) with explicit confirm; {@code
   *     null} treated as an empty read-only body by implementations
   * @return test-invoke result with trace link, never {@code null}
   */
  PipelineTestInvokeResult testInvoke(
      URI baseUri, String appName, String resourceName, PipelineTestInvokeRequest request);

  /**
   * Admin: persist native IR HTTP webhook pre/post execute hooks for one resource (loopback /
   * local fixture URL only). Blank URLs skip delivery (not a fake success). Classic XML
   * Applications are not mutated.
   *
   * @return saved hooks, never {@code null}
   */
  PipelineWebhookHooks putWebhookHooks(
      URI baseUri, String appName, String resourceName, PipelineWebhookHooks hooks);

  /**
   * Admin: read ordered lifecycle hooks / Java exits for one pipeline resource (parent #1690,
   * HOK-01..HOK-06, CND-03). Native IR hooks win; classic imported input/result exits fill the gap
   * when no native resource/hooks are stored.
   *
   * @return ordered pre/post hooks, or {@code null} when the application/resource is not visible
   */
  PipelineHooks getHooks(URI baseUri, String appName, String resourceName);

  /**
   * Admin: persist ordered lifecycle hooks / Java exits on a native pipeline resource. Full
   * replace: omitted/empty lists clear that phase. Blank or unsafe extension references, unknown
   * error policies, malformed conditions, and invalid/non-coercible parameters are rejected (400).
   * Classic XML Applications are not mutated.
   *
   * @return saved hooks, never {@code null}
   */
  PipelineHooks putHooks(
      URI baseUri, String appName, String resourceName, PipelineHooks hooks);

  /**
   * Admin: persist nested AND/OR selector filter groups on a native pipeline resource. Classic
   * XML Applications are not mutated. Malformed groups, leftover HTTP credentials, and non-local
   * backends are rejected.
   *
   * @return saved group, never {@code null}
   */
  PipelineFilterGroup putFilterGroup(
      URI baseUri, String appName, String resourceName, PipelineFilterGroup group);

  /**
   * Admin: persist selector authoring on a native pipeline resource (parent #1690, SEL-05 /
   * SEL-06). A non-blank {@code nativeStatement} is validated fail-closed against the planner
   * (single {@code SELECT}/{@code WITH}, no DML/DDL or multi-statement SQL) and switches the
   * selector to native execution; {@code unique} toggles {@code DISTINCT}. A {@code null} field
   * preserves the stored value and a blank statement clears native execution back to the
   * WHERE-based selector. Classic XML Applications are not mutated.
   *
   * @return saved selector (native statement + distinct flag), never {@code null}
   */
  PipelineSelector putSelector(
      URI baseUri, String appName, String resourceName, PipelineSelector selector);

  /**
   * Admin: persist Page Data Tank authoring on a native pipeline resource (parent #1690,
   * PDT-01..PDT-04). {@code schemaSource} must be an absolute http(s)/file URL and {@code
   * actionTypeXmlField} at most 255 characters (classic {@code PSPageDataTank} parity); a {@code
   * file} URL must additionally name a schema in the server schema catalog (PDT-05, see {@link
   * #listSchemaCatalog}). A {@code null} field preserves the stored value and a blank value clears
   * it. Classic XML Applications are not mutated.
   *
   * @return saved tank (schema source + action-type field), never {@code null}
   */
  PipelinePageDataTank putPageTank(
      URI baseUri, String appName, String resourceName, PipelinePageDataTank tank);

  /**
   * Admin: list the server schema catalog for one application (parent #1690, PDT-05): schema files
   * (DTD/XSD/JSON/XML) inside the application's file tree plus server-wide schema definitions,
   * each with its ready-to-save {@code file} URL for the Page Data Tank {@code schemaSource}. The
   * application is resolved against the design catalog, so unknown names fail closed with 404.
   *
   * @return catalog entries sorted by path, never {@code null}
   */
  List<PipelineSchemaCatalogEntry> listSchemaCatalog(URI baseUri, String appName);

  /**
   * Admin: list the pipeline function catalog (parent #1690, SEL-07, FN-01, FN-02): allow-listed
   * SQL functions for selector predicate left operands, built-in mapper transforms, and
   * registered custom UDFs (extension-backed {@code IPSUdfProcessor} extensions plus in-code
   * registrations). Read-only; never mutates applications.
   *
   * @return catalog entries, never {@code null}
   */
  List<PipelineFunctionDescriptor> listFunctionCatalog(URI baseUri);

  /**
   * Admin: persist native IR binary resource (content type + portable-safe local fixture path).
   * Cloud URLs, credentials, and path traversal are rejected. Classic XML Applications are not
   * mutated.
   *
   * @return saved resource, never {@code null}
   */
  PipelineBinaryResource putBinaryResource(
      URI baseUri, String appName, String resourceName, PipelineBinaryResource body);

  /**
   * Admin: persist the native IR mapper stage (ordered document to backend mappings) on one
   * resource (MAP-01 / MAP-02 / MAP-09). An empty mappings list clears the stage. Rows are
   * validated fail-closed against the resource's current backend tank and enabled JSON Schema
   * contract (MAP-08): duplicate document fields, document fields absent from the schema, tank
   * qualifiers that do not resolve, and (for datasource-bound tanks) columns missing from live
   * metadata are 400 naming the offending row. Classic XML Applications are not mutated.
   * Persisted rows feed HTTP execute projection.
   *
   * @return saved mapper stage (normalized rows + effective empty-document flag), never {@code
   *     null}
   */
  PipelineMapper putMapper(URI baseUri, String appName, String resourceName, PipelineMapper body);

  /**
   * Admin: persist the native IR updater write policy (insert/update/delete allow flags plus
   * ordered key columns) on one update-kind resource (UPD-01/UPD-02). All three flags {@code false}
   * persists a fully locked resource; execute then rejects every mutation per UPD-04. Key columns
   * are validated fail-closed against the resource's mapped backend columns (UPD-03): blank,
   * duplicate, or unknown entries are 400. Multi-table UPDATE tanks (TXN-02) additionally require
   * table-qualified keys ({@code alias.column} or {@code table.column}) resolving to a mapped
   * column on that table; missing or ambiguous qualifiers are 400. Classic XML Applications are
   * not mutated.
   *
   * @return saved updater policy (effective flags + ordered keys), never {@code null}
   */
  PipelineUpdater putUpdater(
      URI baseUri, String appName, String resourceName, PipelineUpdater body);

  /**
   * Admin: persist the native IR transaction scope (TXN-01 per-row vs all-rows-together
   * atomicity, TXN-02 multi-table writes in one transaction when configured) on one update-kind
   * resource. The mode vocabulary is closed ({@code none}, {@code row}, {@code all}): blank or
   * unknown modes are 400, and non-update resources are 400. Classic XML Applications are not
   * mutated.
   *
   * @return saved transaction scope (normalized mode), never {@code null}
   */
  PipelineTransactionMode putTransactionMode(
      URI baseUri, String appName, String resourceName, PipelineTransactionMode body);

  /**
   * Admin: persist a native IR result-page binding (request extension + stylesheet URI), or
   * {@code presentation=none} to disable/omit XSL. Cloud URLs, credentials, and path traversal
   * are rejected. Classic XML Applications are not mutated.
   *
   * @return saved binding, never {@code null}
   */
  PipelineResultPage putResultPage(
      URI baseUri, String appName, String resourceName, PipelineResultPage body);

  /**
   * Retrieve fixture bytes for a native BINARY resource. Missing or empty fixtures fail closed
   * (documented 404/400, not invented content).
   *
   * @return payload, or {@code null} when the application/resource is not visible
   */
  PipelineBinaryPayload retrieveBinary(URI baseUri, String appName, String resourceName);

  /**
   * Retrieve binary bytes forwarding query parameters (parent #1690, BIN-02): the SQL BLOB key
   * param (e.g. {@code ?docId=42}) rides the query string. Default delegates to the 3-arg form
   * for adaptors without SQL binding support.
   *
   * @param params query parameters by name (first value wins), never {@code null} from the resource
   * @return payload, or {@code null} when the application/resource is not visible
   */
  default PipelineBinaryPayload retrieveBinary(
      URI baseUri, String appName, String resourceName, Map<String, Object> params) {
    return retrieveBinary(baseUri, appName, resourceName);
  }

  /**
   * Admin: persist a named allow-listed JDBC datasource backend on one native pipeline resource
   * (create or update). The connection test runs first and fails closed: a failed test is named
   * and nothing is persisted. Classic XML Applications are not mutated.
   *
   * @return saved backend with a passing connection test, never {@code null}
   */
  PipelineDatasourceBackend putDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend);

  /**
   * Admin: remove the named JDBC datasource backend from one native pipeline resource. Resources
   * without a datasource backend are 404. The HTTP backend tank is never clobbered. Classic XML
   * Applications are not mutated.
   *
   * @return removed backend binding, never {@code null}
   */
  PipelineDatasourceBackend deleteDatasourceBackend(URI baseUri, String appName, String resourceName);

  /**
   * Admin: connection-test one allow-listed datasource catalog id without persisting anything.
   * Always 200: the named outcome rides in {@code connectionOk} / {@code connectionMessage}.
   *
   * @return test outcome, never {@code null}
   */
  PipelineDatasourceBackend testDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend);

  /**
   * Admin: persist a validated SQL backend tank (tables and ANSI joins) on one native pipeline
   * resource (create or update, parent #1690 BDT slice). Table and column identifiers are
   * validated against the safe-SQL shape and join edges must reference persisted table aliases;
   * multi-table UPDATE tanks (TXN-02) require any existing updater keys to be table-qualified
   * ({@code alias.column}) and resolve to mapped columns on that tank — bare or ambiguous keys
   * fail closed with 400; an optional allow-listed {@code datasourceId} is validated against the
   * catalog. Resources already backed by an HTTP tank are rejected. Classic XML Applications are
   * not mutated.
   *
   * @return saved tank (tables, joins, effective adapter type and datasource id), never {@code
   *     null}
   */
  PipelineSqlBackendTank putSqlBackendTank(
      URI baseUri, String appName, String resourceName, PipelineSqlBackendTank tank);

  /**
   * Admin: read-only result-pager settings for one pipeline resource (PAG-01 page size / max
   * pages, PAG-02 sort columns). Native IR pager stage wins; classic {@code PSResultPager} +
   * query-pipe sorted columns fill the gap for resources without a native stage. Resources
   * without pager settings return {@code present=false} with an empty sort list.
   *
   * @return pager settings, or {@code null} when the application/resource is not visible
   */
  PipelinePager getPager(URI baseUri, String appName, String resourceName);

  /**
   * Admin: enable or disable request tracing on a native pipeline application. When disabled, the
   * last-trace snapshot is cleared (fail-closed). Classic XML Applications are not mutated.
   *
   * @return saved settings, never {@code null}
   */
  PipelineTracingSettings putTracing(URI baseUri, String idOrName, PipelineTracingSettings settings);

  /**
   * Admin: current tracing on/off for a catalog application (defaults to {@code false}).
   *
   * @return settings, or {@code null} when the application is not visible
   */
  PipelineTracingSettings getTracing(URI baseUri, String idOrName);

  /**
   * Admin: last fail-closed request trace after execute with tracing enabled.
   *
   * @return last trace, or {@code null} when none / not visible
   */
  PipelineRequestTrace getLastTrace(URI baseUri, String idOrName);

  /**
   * Admin: start a non-hidden classic XML Application / pipeline package (peer {@code
   * PSServer.startApplication}). Idempotent when already running.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return refreshed detail with {@code active=true}, or {@code null} when not found / not visible
   */
  ApplicationDetail startApplication(URI baseUri, String idOrName);

  /**
   * Admin: stop a non-hidden classic XML Application / pipeline package (peer {@code
   * PSServer.shutdownApplication}). Idempotent when already stopped.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return refreshed detail with {@code active=false}, or {@code null} when not found / not visible
   */
  ApplicationDetail stopApplication(URI baseUri, String idOrName);

  /**
   * Admin: enable or disable a non-hidden classic XML Application (peer classic save with {@code
   * PSApplication#setEnabled}). Persisted via the object store, so the server applies classic
   * lifecycle (disabling stops a running application; enabling starts it on save). No-op when the
   * flag already matches.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @param enabled target enabled flag
   * @return refreshed detail with the persisted {@code enabled} flag, or {@code null} when not
   *     found / not visible
   */
  ApplicationDetail setApplicationEnabled(URI baseUri, String idOrName, boolean enabled);

  /**
   * Admin: delete a non-hidden classic XML Application (peer {@code
   * PSServerXmlObjectStore#deleteApplication}). Caller-held design lock, released after the
   * delete; never steals another holder's lock. A running application is 409 (stop it first);
   * hidden applications are 400.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return {@code true} when the application was deleted, {@code false} when not found / not
   *     visible
   */
  boolean deleteApplication(URI baseUri, String idOrName);

  /**
   * Admin: run design-time validation / problems for a non-hidden classic XML Application (peer
   * {@code PSValidatorAdapter#validateApplication}).
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return validation summary, or {@code null} when not found / not visible
   */
  ApplicationValidationResult getValidation(URI baseUri, String idOrName);

  /**
   * Admin: export one classic XML Application as {@code PSXApplication} design XML (thin REST
   * import/export slice). Read-only: does not acquire or steal design locks.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return export payload, or {@code null} when not found / not visible
   */
  ApplicationExport exportApplication(URI baseUri, String idOrName);

  /**
   * Admin: export one classic XML Application as an auxiliary-file bundle zip (design XML plus
   * every file under the application's own root directory). Read-only: does not acquire or steal
   * design locks.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param idOrName application numeric id or name
   * @return bundle export payload, or {@code null} when not found / not visible
   */
  ApplicationBundleExport exportBundle(URI baseUri, String idOrName);

  /**
   * Admin: import one classic XML Application from an auxiliary-file bundle zip (same document
   * as {@code GET /pipelines/{idOrName}/exportBundle}). Create-only: a name that already exists
   * is 409. Auxiliary files are staged under the application's root directory before the classic
   * save; a traversal/absolute-path entry, an oversize bundle, or a missing-file chain fails
   * closed with 400 and nothing is persisted. Does not steal design locks.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param zipBytes bundle zip bytes
   * @param nameOverride optional replacement application name (create-only rename on import);
   *     blank keeps the name carried by the bundled design XML
   * @return created detail; name round-trips from the effective name
   */
  ApplicationDetail importBundle(URI baseUri, byte[] zipBytes, String nameOverride);

  /**
   * Admin: import one classic XML Application from {@code PSXApplication} design XML (same
   * document as {@code GET /pipelines/{idOrName}/export}). Create-only: a name that already
   * exists is 409. Does not steal design locks. Mirrors the content-type CD-14 precedent.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param xml classic application design XML
   * @return created detail; name round-trips from the XML
   */
  ApplicationDetail importApplication(URI baseUri, String xml);

  /**
   * Admin: create a blank pipeline application from scratch (APP-01). Create-only: duplicate names
   * return 409.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param request name, optional description, requestRoot, enabled flag
   * @return created application detail
   */
  ApplicationDetail createApplication(URI baseUri, PipelineCreateRequest request);

  /**
   * Admin: edit application metadata (APP-05, parent #1690) — {@code description} / {@code
   * requestRoot}. A {@code null} field preserves the stored value; a blank description clears it.
   * Native IR metadata (when present) is kept in lockstep. Classic design lock is never stolen.
   *
   * @return refreshed detail with the persisted metadata
   */
  ApplicationDetail updateApplicationMetadata(
      URI baseUri, String idOrName, PipelineApplicationUpdateRequest request);

  /**
   * Admin: materialize a classic XML Application as Native IR (parent #1690, APP-05): imports the
   * classic application and persists the resulting {@code pipeline-ir-v1} document. Fails closed
   * with 409 when native IR already exists (no silent clobber). Classic XML is not mutated.
   *
   * @return persisted native IR document
   */
  PipelineIrDocument promoteToNativeIr(URI baseUri, String idOrName);

  /**
   * Admin: import a validated Native IR JSON document (parent #1690, APP-05). Create-only: the
   * IR {@code app.name} must not already exist (409). A classic application shell is created from
   * the IR metadata and the IR document persisted; either side failing rolls the other back.
   *
   * @param json native IR JSON (same document {@code GET /{idOrName}/ir} returns)
   * @return created application detail
   */
  ApplicationDetail importNativeIr(URI baseUri, String json);

  /**
   * Admin: add a native IR resource (query, update, or binary) to a pipeline application (APP-03).
   * When {@code request.bootstrapMode} is {@code JSON_SCHEMA} the inline Page Data Tank JSON
   * Schema is validated and enabled on the created resource; {@code SAMPLE_JSON} infers and
   * enables the inline schema from the sample document (parent #1690 §4, #8552).
   *
   * @return created IR resource
   */
  PipelineResourceIr createResource(
      URI baseUri, String appName, PipelineResourceRequest request);

  /**
   * Admin: duplicate an existing native pipeline resource (parent #1690 UI-P-06, #8552). Deep
   * copies stages, mappings, hooks, webhook hooks, binary bindings, and result pages under the
   * requested new resource name. Duplicate names are 409; a missing source resource is 404.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param appName pipeline application name
   * @param resourceName source resource name
   * @param request new resource name plus optional description override
   * @return created copy, never {@code null}
   */
  PipelineResourceIr copyResource(
      URI baseUri,
      String appName,
      String resourceName,
      PipelineResourceCopyRequest request);

  /**
   * Admin: create a native IR resource from a live JDBC table (§4 "From database table"). Reads
   * column metadata from the allow-listed datasource, persists a SQL backend tank referencing the
   * table plus starter {@code COLUMN} mapper mappings, and returns the created resource. Does not
   * rewrite classic XML Applications.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param appName pipeline application name
   * @param request resource name/kind plus datasource id and table name
   * @return created IR resource, never {@code null}
   */
  PipelineResourceIr createResourceFromTable(
      URI baseUri, String appName, PipelineResourceFromTableRequest request);

  /**
   * Admin: suggest ordered mapper rows by name similarity ("Guess", MAP-06). Read-only preview:
   * nothing is persisted. Backend columns default to live JDBC metadata for the resource's
   * datasource-bound SQL backend tank (else existing {@code COLUMN} mappings); document fields
   * come from the request.
   *
   * @param baseUri request base URI (reserved for HATEOAS)
   * @param appName pipeline application name
   * @param resourceName resource within the IR document
   * @param request optional candidate document fields / backend columns
   * @return guessed mapper rows (empty mappings when nothing matched), never {@code null}
   */
  PipelineMapper guessMapper(
      URI baseUri, String appName, String resourceName, PipelineMapperGuessRequest request);

  /**
   * Admin: edit or rename an existing native IR resource (APP-03).
   *
   * @return updated IR resource
   */
  PipelineResourceIr updateResource(
      URI baseUri, String appName, String resourceName, PipelineResourceRequest request);

  /**
   * Admin: remove a native IR resource from a pipeline application (APP-03).
   *
   * @return {@code true} when deleted, {@code false} when app/resource not found
   */
  boolean deleteResource(URI baseUri, String appName, String resourceName);

  /**
   * Admin: persist result-pager settings and sort columns on a native pipeline resource (PAG-01 /
   * PAG-02). Classic XML Applications are not mutated.
   *
   * @return saved pager settings
   */
  PipelinePager putPager(URI baseUri, String appName, String resourceName, PipelinePager body);

  /**
   * Admin: read resource cache configuration for one pipeline resource (CCH-01 / CCH-02). Native
   * IR cache stage wins; classic {@code PSQueryPipe#getCacheSettings()} fills the gap.
   *
   * @return cache configuration, or {@code null} when app/resource not found
   */
  PipelineCacheConfig getCacheConfig(URI baseUri, String appName, String resourceName);

  /**
   * Admin: persist resource cache configuration on a native query pipeline resource (CCH-01 /
   * CCH-02). Classic XML Applications are not mutated.
   *
   * @return saved cache configuration
   */
  PipelineCacheConfig putCacheConfig(
      URI baseUri, String appName, String resourceName, PipelineCacheConfig body);
}
