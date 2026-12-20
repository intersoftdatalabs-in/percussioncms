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

package com.percussion.services.pipeline;

import com.percussion.design.objectstore.PSAclEntry;
import com.percussion.services.pipeline.binary.PSPipelineBinaryAdapter;
import com.percussion.services.pipeline.hooks.IPSPipelineHookInvoker;
import com.percussion.services.pipeline.hooks.IPSPipelinePostExecuteHook;
import com.percussion.services.pipeline.hooks.IPSPipelinePreExecuteHook;
import com.percussion.services.pipeline.hooks.PipelineHookContext;
import com.percussion.services.pipeline.hooks.PSPipelineHookExecutor;
import com.percussion.services.pipeline.hooks.PSPipelineHttpWebhookInvoker;
import com.percussion.services.pipeline.http.IPSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.CacheStageIr;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.HttpMutationResult;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.PagerSortIr;
import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineAppMeta;
import com.percussion.services.pipeline.binary.PSPipelineBinaryPath;
import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineBinaryResourceIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PagerStageIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.model.PipelinePagingMeta;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineRequestTraceStage;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import com.percussion.services.pipeline.xsl.PSPipelineXslMerge;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Instant;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;

/**
 * Default {@link IPSPipelineRuntimeService}: load IR → pre hooks → HTTP or SQL adapter → post
 * hooks → JSON result.
 */
public class PSPipelineRuntimeService implements IPSPipelineRuntimeService {

  /** Fail-closed application activation gate messages (APP-06, HTTP 503). */
  public static final String ERR_APP_DISABLED = "Pipeline application is disabled";

  public static final String ERR_APP_NOT_ACTIVE = "Pipeline application is not active";

  /** Fail-closed authorization / transport gate messages (APP-09, HTTP 403). */
  public static final String ERR_ACL_DENIED = "Pipeline permission denied";

  public static final String ERR_SECURE_TRANSPORT_REQUIRED =
      "Pipeline secure transport required";

  public static final String ERR_TLS_KEY_STRENGTH =
      "Pipeline transport encryption key strength is insufficient";

  private final IPSPipelineIrService irService;
  private final IPSPipelineSqlAdapter sqlAdapter;
  private final IPSPipelineHttpAdapter httpAdapter;
  private final PSPipelineBinaryAdapter binaryAdapter;
  private final List<IPSPipelinePreExecuteHook> preHooks;
  private final List<IPSPipelinePostExecuteHook> postHooks;
  private final PSPipelineHookExecutor hookExecutor;
  /**
   * Optional datasource routing (parent #1690, BDT slice): maps a validated allow-listed
   * backend-tank {@code datasourceId} to its JDBC adapter. {@code null} keeps the legacy
   * single-adapter behavior (datasource tanks run on the default adapter); a present resolver
   * fails closed on unknown ids.
   */
  private final Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver;
  private record QueryCacheKey(
      String appName,
      String resourceName,
      int resourceFingerprint,
      Map<String, Object> params,
      List<Object> additionalKeyValues,
      Map<String, Object> userContext,
      Map<String, Object> headers,
      Map<String, Object> cookies,
      Map<String, Object> cmsItemStatus) {}

  private record CachedQueryEntry(
      String operation, List<Map<String, Object>> rows, Map<String, Object> meta) {}

  private final PSPipelineHttpWebhookInvoker webhookInvoker;
  /**
   * Optional notifier dispatcher (parent #1690 §5.11, #8550). Production wiring via {@link
   * PSPipelineRuntimeServiceLocator} supplies the SMTP dispatcher; direct constructors leave it
   * {@code null} (no dispatch, legacy behavior) so unit tests never touch the network unless
   * they inject a fake sender.
   */
  private final PSPipelineNotifierDispatcher notifierDispatcher;
  private final Map<String, PipelineNotifierDelivery> lastNotifierDelivery =
      new ConcurrentHashMap<>();
  private final PSPipelineRequestTraceStore traceStore;
  private final Map<String, Set<QueryCacheKey>> cacheDependencies = new ConcurrentHashMap<>();
  private final Map<QueryCacheKey, CachedQueryEntry> queryCache =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(
                Map.Entry<QueryCacheKey, CachedQueryEntry> eldest) {
              if (size() > 256) {
                QueryCacheKey evicted = eldest.getKey();
                cacheDependencies.values().forEach(set -> set.remove(evicted));
                cacheDependencies.values().removeIf(Set::isEmpty);
                return true;
              }
              return false;
            }
          });

  public PSPipelineRuntimeService(IPSPipelineIrService irService, IPSPipelineSqlAdapter sqlAdapter) {
    this(irService, sqlAdapter, new PSPipelineHttpAdapter(), List.of(), List.of());
  }

  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks) {
    this(irService, sqlAdapter, new PSPipelineHttpAdapter(), preHooks, postHooks);
  }

  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        (Function<String, IPSPipelineSqlAdapter>) null);
  }

  /**
   * Full constructor with datasource routing (parent #1690, BDT slice): SQL resources whose
   * backend tank carries an allow-listed {@code datasourceId} execute on the resolved adapter
   * instead of {@code sqlAdapter}. Unknown ids fail closed; a {@code null} resolver keeps the
   * legacy single-adapter behavior.
   */
  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        datasourceAdapterResolver,
        PSPipelineRequestTraceStore.getInstance());
  }

  /**
   * Production constructor with datasource routing and default IR lifecycle hook executor
   * (parent #1690, HOK-01..HOK-06). The runtime executes ordered pre/post hooks from the
   * resource IR; no hardcoded empty hook lists are required at the wiring site.
   */
  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        List.of(),
        List.of(),
        datasourceAdapterResolver,
        PSPipelineRequestTraceStore.getInstance(),
        null);
  }

  /**
   * Test/extensibility constructor: inject the IR hook invoker that runs resource lifecycle hooks.
   */
  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver,
      IPSPipelineHookInvoker hookInvoker) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        datasourceAdapterResolver,
        PSPipelineRequestTraceStore.getInstance(),
        hookInvoker);
  }

  /**
   * Production/test constructor with notifier dispatch (parent #1690 §5.11, #8550): execute
   * dispatches success/error events through {@code notifierDispatcher} when the application
   * persists a {@link PipelineNotifierIr}. A {@code null} dispatcher keeps legacy no-dispatch
   * behavior.
   */
  public PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver,
      PSPipelineNotifierDispatcher notifierDispatcher) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        List.of(),
        List.of(),
        datasourceAdapterResolver,
        PSPipelineRequestTraceStore.getInstance(),
        null,
        notifierDispatcher);
  }

  /**
   * Package-visible for tests that isolate last-trace storage from the process singleton.
   */
  PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      PSPipelineRequestTraceStore traceStore) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        null,
        traceStore != null ? traceStore : PSPipelineRequestTraceStore.getInstance(),
        null);
  }

  /** Package-visible for tests that combine a resolver with an isolated trace store. */
  PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver,
      PSPipelineRequestTraceStore traceStore) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        datasourceAdapterResolver,
        traceStore,
        null);
  }

  /** Package-visible full constructor with isolated trace store and hook invoker. */
  PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver,
      PSPipelineRequestTraceStore traceStore,
      IPSPipelineHookInvoker hookInvoker) {
    this(
        irService,
        sqlAdapter,
        httpAdapter,
        preHooks,
        postHooks,
        datasourceAdapterResolver,
        traceStore,
        hookInvoker,
        null);
  }

  /** Package-visible full constructor with notifier dispatcher (parent #1690 §5.11, #8550). */
  PSPipelineRuntimeService(
      IPSPipelineIrService irService,
      IPSPipelineSqlAdapter sqlAdapter,
      IPSPipelineHttpAdapter httpAdapter,
      List<IPSPipelinePreExecuteHook> preHooks,
      List<IPSPipelinePostExecuteHook> postHooks,
      Function<String, IPSPipelineSqlAdapter> datasourceAdapterResolver,
      PSPipelineRequestTraceStore traceStore,
      IPSPipelineHookInvoker hookInvoker,
      PSPipelineNotifierDispatcher notifierDispatcher) {
    this.irService = Objects.requireNonNull(irService, "irService");
    this.sqlAdapter = Objects.requireNonNull(sqlAdapter, "sqlAdapter");
    this.httpAdapter = httpAdapter != null ? httpAdapter : new PSPipelineHttpAdapter();
    // App-owned binary fixtures resolve under the IR store root (peer xslSandboxRoot), so
    // non-bundled paths do not fail with "Binary fixture not found" (parent #1690, BIN-02).
    this.binaryAdapter = new PSPipelineBinaryAdapter(irService.getStoreBaseDir());
    this.preHooks = preHooks != null ? List.copyOf(preHooks) : List.of();
    this.postHooks = postHooks != null ? List.copyOf(postHooks) : List.of();
    this.webhookInvoker = new PSPipelineHttpWebhookInvoker();
    this.notifierDispatcher = notifierDispatcher;
    this.traceStore = traceStore != null ? traceStore : PSPipelineRequestTraceStore.getInstance();
    this.datasourceAdapterResolver = datasourceAdapterResolver;
    this.hookExecutor = new PSPipelineHookExecutor(hookInvoker);
  }

  @Override
  public PipelineExecuteResult execute(
      String appName, String resourceName, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(appName, "appName");
    Objects.requireNonNull(resourceName, "resourceName");
    Optional<PipelineIrDocument> loaded = irService.load(appName);
    if (loaded.isEmpty()) {
      throw new PSPipelineIrException("Pipeline IR not found: " + appName);
    }
    PipelineIrDocument doc = loaded.get();
    PipelineResourceIr resource = doc.findResource(resourceName);
    if (resource == null) {
      throw new PSPipelineIrException(
          "Resource not found in IR " + appName + ": " + resourceName);
    }
    return execute(doc, resource, request);
  }

  @Override
  public PipelineBinaryPayload retrieveBinary(String appName, String resourceName)
      throws PSPipelineIrException {
    return retrieveBinary(appName, resourceName, PipelineExecuteRequest.empty());
  }

  @Override
  public PipelineBinaryPayload retrieveBinary(
      String appName, String resourceName, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(appName, "appName");
    Objects.requireNonNull(resourceName, "resourceName");
    Optional<PipelineIrDocument> loaded = irService.load(appName);
    if (loaded.isEmpty()) {
      throw new PSPipelineIrException("Pipeline IR not found: " + appName);
    }
    PipelineIrDocument doc = loaded.get();
    PipelineResourceIr resource = doc.findResource(resourceName);
    if (resource == null) {
      throw new PSPipelineIrException(
          "Resource not found in IR " + appName + ": " + resourceName);
    }
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    enforceApplicationSecurity(doc, resource, req);
    return retrieveBinaryPayload(appName, resource, req);
  }

  /**
   * Resolve binary bytes for a BINARY resource (parent #1690): a configured SQL BLOB binding
   * (BIN-02) streams the bound column through the routed SQL adapter with a parameterized key;
   * otherwise the fixture adapter serves bundled / app-owned sandbox bytes.
   */
  private PipelineBinaryPayload retrieveBinaryPayload(
      String appName, PipelineResourceIr resource, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    PipelineBinaryResourceIr binary = resource.getBinary();
    // BIN-02 precedence: an explicitly configured SQL BLOB binding wins over any fixture
    // path also present (the UI pre-fills the bundled token), so binding saves never
    // silently serve fixture bytes instead of the bound column.
    if (binary != null && binary.hasSqlBinding()) {
      return retrieveSqlBlob(resource, binary, req);
    }
    return binaryAdapter.retrieve(appName, resource);
  }

  /** BIN-02: {@code SELECT <blob> FROM <table> WHERE <key> = ?} with the key param bound. */
  private PipelineBinaryPayload retrieveSqlBlob(
      PipelineResourceIr resource, PipelineBinaryResourceIr binary, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    String table = PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlTable(), "table");
    String blobColumn =
        PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlBlobColumn(), "blob column", false);
    String keyColumn =
        PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlKeyColumn(), "key column", false);
    String keyParam =
        PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlKeyParam(), "key param", false);
    Object keyValue = req != null && req.getParams() != null ? req.getParams().get(keyParam) : null;
    if (keyValue == null) {
      // Avoid "not found" phrasing: the adaptor maps not-found messages to a generic
      // 404, but a missing required key parameter is a 400 naming the parameter (agy #8406).
      throw new PSPipelineIrException("Binary SQL key parameter is required: " + keyParam);
    }
    String sql = "SELECT " + blobColumn + " FROM " + table + " WHERE " + keyColumn + " = ?";
    PSPipelineSqlPlan plan =
        new PSPipelineSqlPlan(
            PSPipelineSqlPlan.Kind.QUERY, sql, List.of(keyValue), "binary-sql-blob");
    List<Map<String, Object>> rows = adapterFor(resource).query(plan);
    if (rows == null || rows.isEmpty()) {
      throw new PSPipelineIrException("Binary fixture not found");
    }
    Object value = null;
    for (Map.Entry<String, Object> entry : rows.get(0).entrySet()) {
      if (entry.getKey() != null && entry.getKey().equalsIgnoreCase(blobColumn)) {
        value = entry.getValue();
        break;
      }
    }
    byte[] bytes = toBlobBytes(value, binaryAdapter.getMaxBodyBytes());
    return binaryAdapter.toPayload(binary, binary.getContentType(), null, bytes);
  }

  /**
   * Convert a JDBC BLOB-ish column value ({@code byte[]}, {@code Blob}, text) to bytes. Blob
   * streams are read bounded at {@code maxBodyBytes + 1} so an oversized column fails closed
   * before it can exhaust the heap (the payload cap check runs after this conversion).
   */
  private static byte[] toBlobBytes(Object value, int maxBodyBytes) throws PSPipelineIrException {
    if (value == null) {
      throw new PSPipelineIrException("Binary fixture not found");
    }
    if (value instanceof byte[] bytes) {
      return bytes;
    }
    if (value instanceof java.sql.Blob blob) {
      try {
        try (java.io.InputStream in = blob.getBinaryStream()) {
          if (in == null) {
            return new byte[0];
          }
          byte[] bytes =
              maxBodyBytes >= Integer.MAX_VALUE - 1
                  ? in.readAllBytes()
                  : in.readNBytes(maxBodyBytes + 1);
          if (bytes.length > maxBodyBytes) {
            throw new PSPipelineIrException("Binary fixture exceeds size limit");
          }
          return bytes;
        }
      } catch (java.sql.SQLException | IOException e) {
        throw new PSPipelineIrException("Failed to read binary SQL blob", e);
      } finally {
        try {
          blob.free();
        } catch (java.sql.SQLException ignored) {
          // Drivers may not support free(); the bytes (or failure) already decided the outcome.
        }
      }
    }
    if (value instanceof String text) {
      return text.getBytes(StandardCharsets.UTF_8);
    }
    throw new PSPipelineIrException("Binary SQL column is not a blob column");
  }

  @Override
  public PipelineRequestTrace getLastTrace(String appName) {
    return traceStore.get(appName).orElse(null);
  }

  @Override
  public void clearLastTrace(String appName) {
    traceStore.clear(appName);
  }

  @Override
  public PipelineNotifierDelivery getLastNotifierDelivery(String appName) {
    return appName != null ? lastNotifierDelivery.get(appName) : null;
  }

  /**
   * Dispatch the persisted application notifier for one execute event (#8550). No-op (returns
   * {@code null}) unless a dispatcher is wired and the app configures a notifier with a mail
   * server; otherwise records the structured delivery on the result meta / last-delivery map and
   * a trace stage when tracing is enabled. Transport failures are already structured by the
   * dispatcher and never propagate.
   */
  private PipelineNotifierDelivery recordNotifierDispatch(
      PipelineIrDocument document,
      PipelineResourceIr resource,
      String operation,
      String event,
      String detail,
      PipelineExecuteResult result,
      StageClock clock) {
    if (notifierDispatcher == null || document.getApp() == null) {
      return null;
    }
    PipelineNotifierIr notifier = document.getApp().getNotifier();
    if (notifier == null
        || notifier.getServer() == null
        || notifier.getServer().isBlank()) {
      return null;
    }
    PipelineNotifierDelivery delivery =
        notifierDispatcher.dispatch(
            notifier, appNameOf(document), resource.getName(), operation, event, detail);
    String appName = appNameOf(document);
    if (appName != null && !appName.isBlank()) {
      lastNotifierDelivery.put(appName, delivery);
    }
    if (result != null) {
      result.getMeta().put("notifierStatus", delivery.status());
      result.getMeta().put("notifierRecipients", delivery.recipientCount());
    }
    if (clock != null) {
      clock.stage(
          "notifier",
          PipelineNotifierDelivery.STATUS_FAILED.equals(delivery.status()) ? "error" : "ok",
          delivery.status());
    }
    return delivery;
  }

  @Override
  public PipelineExecuteResult execute(
      PipelineIrDocument document, PipelineResourceIr resource, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(document, "document");
    Objects.requireNonNull(resource, "resource");
    validateResourceMembership(document, resource);
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    // APP-06 / APP-09: fail closed on disabled applications, unauthorized callers, or
    // non-compliant transport before hooks, webhooks, or adapters run.
    enforceApplicationSecurity(document, resource, req);
    // PAG-03: fail closed on invalid paging before hooks, webhooks, or adapters run so a
    // rejected page/pageSize executes nothing (Codex P2, #7937).
    validatePagingRequest(req);
    StageClock clock = newStageClock(document);
    String appName = appNameOf(document);
    try {
      PipelineHookContext ctx = new PipelineHookContext(document, resource, req);
      runPreExecute(ctx, clock);
      // PDT-03/MAP-03 (#8405): opt-in JSON Schema contract on request rows/params, fail-closed
      // before any adapter work (and before the query cache can serve stale rows).
      validateJsonSchemaRequest(resource, req);

      PipelineExecuteResult result = newInitialResult(appName, resource);
      QueryCacheKey cacheKey = queryCacheKey(appName, resource, req);
      CachedQueryEntry cached = cacheKey != null ? queryCache.get(cacheKey) : null;
      if (cached != null) {
        applyCachedResult(result, cached, clock);
      } else {
        executeAdapter(resource, req, appName, result);
        recordAdapterStage(clock, result.getOperation());
      }
      // #8512: invalidate dependent query caches immediately after a successful adapter
      // mutation, BEFORE response-contract validation. The mutation has already committed in
      // the adapter, so a later validation failure must not leave stale cached rows behind.
      // (#8519 extracted the isQueryResource local into queryCacheKey(), so test the kind
      // directly here; cache storage stays post-validation in updateQueryCache below.)
      if (cached == null && !PipelineResourceIr.KIND_QUERY.equalsIgnoreCase(resource.getKind())) {
        invalidateCacheForMutation(appName, resource.getName());
      }
      // PDT-03/MAP-03 (#8405): validate projected result rows (nested shape included) before
      // pager slicing, so the contract describes the full document the caller receives.
      // Cache storage happens only AFTER validation (#8405 agy round-3): a schema-violating
      // result must never poison the query cache for later calls.
      validateJsonSchemaResponse(resource, result);
      if (cached == null) {
        updateQueryCache(appName, resource, cacheKey, result);
      }
      // PAG-02/03: sort before paging so page boundaries match configured sort order.
      applySortAndPagingIfQuery(resource, req, result);
      applyResultPageHtml(resource, req, result, clock);

      runPostExecute(ctx, result, clock);
      publishWebhookMeta(ctx, result);
      // §5.11 runtime notifier (#8550): dispatch persisted-notifier events; never fails execute.
      recordNotifierDispatch(
          document, resource, result.getOperation(), "execute succeeded", null, result, clock);
      // Post hooks may append to context trace; publish full ordered trace on the result.
      result.setHookTrace(new ArrayList<>(ctx.getHookTrace()));

      recordExecuteTrace(appName, resource, result, req, clock);
      return result;
    } catch (PSPipelineIrException | RuntimeException e) {
      recordNotifierDispatch(
          document, resource, resource.getKind(), "execute failed", e.getMessage(), null, clock);
      recordExecuteError(appName, resource, req, clock, e);
      throw e;
    }
  }

  private static StageClock newStageClock(PipelineIrDocument document) {
    boolean tracing = document.getApp() != null && document.getApp().isTracingEnabled();
    return tracing ? new StageClock() : null;
  }

  private static String appNameOf(PipelineIrDocument document) {
    return document.getApp() != null ? document.getApp().getName() : null;
  }

  private static QueryCacheKey queryCacheKey(
      String appName, PipelineResourceIr resource, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    boolean queryResource = PipelineResourceIr.KIND_QUERY.equalsIgnoreCase(resource.getKind());
    if (!queryResource || !isQueryCachingEnabled(resource)) {
      return null;
    }
    return buildQueryCacheKey(appName, resource, req);
  }

  private static void applyCachedResult(
      PipelineExecuteResult result, CachedQueryEntry cached, StageClock clock) {
    result.setOperation(cached.operation());
    result.setRows(copyRows(cached.rows()));
    if (cached.meta() != null && !cached.meta().isEmpty()) {
      result.getMeta().putAll(cached.meta());
    }
    if (clock != null) {
      clock.stage("adapter", "ok", "cache-hit");
    }
  }

  private static void recordAdapterStage(StageClock clock, String operation) {
    if (clock != null) {
      clock.stage("adapter", "ok", operation);
    }
  }

  // Post-validation cache storage only (#8405 anti-poisoning): mutation invalidation moved
  // to execute() BEFORE validateJsonSchemaResponse (#8512), so a committed mutation followed
  // by a response-validation failure still drops stale dependent query rows.
  private void updateQueryCache(
      String appName,
      PipelineResourceIr resource,
      QueryCacheKey cacheKey,
      PipelineExecuteResult result) {
    if (shouldCacheResult(cacheKey, result)) {
      CachedQueryEntry entry =
          new CachedQueryEntry(
              result.getOperation(),
              copyRows(result.getRows()),
              result.getMeta() != null ? new LinkedHashMap<>(result.getMeta()) : Map.of());
      synchronized (queryCache) {
        queryCache.put(cacheKey, entry);
        registerCacheDependencies(appName, resource, cacheKey);
      }
    }
  }

  private static boolean shouldCacheResult(QueryCacheKey cacheKey, PipelineExecuteResult result) {
    return cacheKey != null
        && ("query".equals(result.getOperation()) || "http-query".equals(result.getOperation()))
        && result.getRows() != null;
  }

  private static void applySortAndPagingIfQuery(
      PipelineResourceIr resource, PipelineExecuteRequest req, PipelineExecuteResult result)
      throws PSPipelineIrException {
    if ("query".equals(result.getOperation()) || "http-query".equals(result.getOperation())) {
      applyPagerSort(result, resource);
      applyPaging(result, resource, req);
    }
  }

  private void recordExecuteTrace(
      String appName,
      PipelineResourceIr resource,
      PipelineExecuteResult result,
      PipelineExecuteRequest req,
      StageClock clock) {
    if (clock != null) {
      publishTrace(appName, resource.getName(), result.getOperation(), req, clock, null);
    }
  }

  private void recordExecuteError(
      String appName,
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      StageClock clock,
      Exception e) {
    if (clock != null) {
      clock.stage("error", "error", e.getClass().getSimpleName());
      publishTrace(appName, resource.getName(), null, req, clock, e.getMessage());
    }
  }

  /**
   * Application-level security gates (APP-06 activation, APP-09 ACL + encryptor). Runs before any
   * hook/adapter/cache work so rejected requests have no side effects.
   */
  private static void enforceApplicationSecurity(
      PipelineIrDocument document, PipelineResourceIr resource, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    PipelineAppMeta app = document.getApp();
    if (app == null) {
      return;
    }
    if (!app.isEnabled()) {
      throw new PSPipelineIrException(ERR_APP_DISABLED);
    }
    enforceEncryptorPolicy(app.getEncryptor(), req);
    enforceAcl(app.getAcl(), app.getAclMultiMembership(), resource, req);
  }

  private static void enforceEncryptorPolicy(
      PipelineEncryptorIr encryptor, PipelineExecuteRequest req) throws PSPipelineIrException {
    if (encryptor == null || !encryptor.isSslRequired()) {
      return;
    }
    if (!Boolean.TRUE.equals(req.getSecureTransport())) {
      throw new PSPipelineIrException(ERR_SECURE_TRANSPORT_REQUIRED);
    }
    int requiredBits = encryptor.getKeyStrength();
    if (requiredBits > 0) {
      Integer actualBits = req.getTlsKeyBits();
      if (actualBits == null || actualBits < requiredBits) {
        throw new PSPipelineIrException(ERR_TLS_KEY_STRENGTH);
      }
    }
  }

  /**
   * Classic {@code PSAclHandler} semantics: a direct USER entry for the authenticated caller wins
   * outright; otherwise matching GROUP/ROLE entries combine per the ACL multi-membership mode
   * (default merge-maximum OR); otherwise Default (authenticated) / Anonymous fallbacks apply.
   */
  private static void enforceAcl(
      List<PipelineAclEntryIr> acl,
      String multiMembership,
      PipelineResourceIr resource,
      PipelineExecuteRequest req)
      throws PSPipelineIrException {
    if (acl == null || acl.isEmpty()) {
      return;
    }
    int requiredBit = requiredDataAccessBit(resource, req);
    Map<String, Object> ctx = req.getUserContext() != null ? req.getUserContext() : Map.of();
    String userName = scalarString(ctx.get("name"));
    boolean authenticated =
        userName != null && !userName.isBlank() && !"Anonymous".equalsIgnoreCase(userName);
    AclMatch match =
        collectAclMatches(
            acl,
            authenticated,
            userName,
            scalarStringList(ctx.get("roles")),
            scalarStringList(ctx.get("groups")));
    Integer granted = resolveGrantedAccess(match, authenticated, multiMembership);
    if (granted == null || (granted & requiredBit) != requiredBit) {
      throw new PSPipelineIrException(ERR_ACL_DENIED);
    }
  }

  /** Matching ACL entries collected for one caller identity. */
  private static final class AclMatch {
    Integer directUserLevel;
    Integer defaultLevel;
    Integer anonymousLevel;
    final List<Integer> groupRoleLevels = new ArrayList<>();
  }

  private static AclMatch collectAclMatches(
      List<PipelineAclEntryIr> acl,
      boolean authenticated,
      String userName,
      List<String> roles,
      List<String> groups) {
    AclMatch match = new AclMatch();
    for (PipelineAclEntryIr entry : acl) {
      if (entry != null && entry.getName() != null) {
        collectAclEntry(match, entry, authenticated, userName, roles, groups);
      }
    }
    return match;
  }

  private static void collectAclEntry(
      AclMatch match,
      PipelineAclEntryIr entry,
      boolean authenticated,
      String userName,
      List<String> roles,
      List<String> groups) {
    String name = entry.getName();
    String type = entry.getType() != null ? entry.getType().toUpperCase(Locale.ROOT) : "";
    int level = entry.getAccessLevel();
    if (PipelineAclEntryIr.TYPE_USER.equals(type)) {
      collectUserEntry(match, name, level, authenticated, userName);
    } else if (authenticated) {
      // ROLE/GROUP grants require an authenticated identity: roles/groups passed by an
      // unauthenticated direct in-JVM caller must never satisfy the ACL (#8498).
      collectGroupRoleEntry(match, type, name, level, roles, groups);
    }
  }

  private static void collectGroupRoleEntry(
      AclMatch match,
      String type,
      String name,
      int level,
      List<String> roles,
      List<String> groups) {
    if (PipelineAclEntryIr.TYPE_ROLE.equals(type) && containsIgnoreCase(roles, name)) {
      match.groupRoleLevels.add(level);
    } else if (PipelineAclEntryIr.TYPE_GROUP.equals(type) && containsIgnoreCase(groups, name)) {
      match.groupRoleLevels.add(level);
    }
  }

  private static void collectUserEntry(
      AclMatch match, String name, int level, boolean authenticated, String userName) {
    if ("Default".equalsIgnoreCase(name)) {
      if (authenticated) {
        match.defaultLevel = level;
      }
    } else if ("Anonymous".equalsIgnoreCase(name)) {
      match.anonymousLevel = level;
    } else if (authenticated && name.equalsIgnoreCase(userName)) {
      match.directUserLevel = level;
    }
  }

  private static Integer resolveGrantedAccess(
      AclMatch match, boolean authenticated, String multiMembership) {
    if (match.directUserLevel != null) {
      return match.directUserLevel;
    }
    if (!match.groupRoleLevels.isEmpty()) {
      return combineGroupRoleLevels(match.groupRoleLevels, multiMembership);
    }
    if (authenticated && match.defaultLevel != null) {
      return match.defaultLevel;
    }
    return match.anonymousLevel;
  }

  private static int combineGroupRoleLevels(List<Integer> levels, String multiMembership) {
    int combined = levels.get(0);
    String mode = multiMembership != null ? multiMembership : PipelineAppMeta.MERGE_MERGE_MAX;
    switch (mode) {
      case PipelineAppMeta.MERGE_USE_MIN:
        for (int level : levels) {
          combined = Math.min(combined, level);
        }
        return combined;
      case PipelineAppMeta.MERGE_USE_MAX:
        for (int level : levels) {
          combined = Math.max(combined, level);
        }
        return combined;
      case PipelineAppMeta.MERGE_MERGE_MIN:
        for (int i = 1; i < levels.size(); i++) {
          combined &= levels.get(i);
        }
        return combined;
      default:
        for (int i = 1; i < levels.size(); i++) {
          combined |= levels.get(i);
        }
        return combined;
    }
  }

  /**
   * Required classic application data permission for this execute: QUERY for read/binary
   * resources, and CREATE/UPDATE/DELETE for update resources by the operation that will actually
   * execute. The planner ({@link PSPipelineSqlPlanner#resolveMutationOperation}) is the sole
   * resolution authority — for a blank request operation it selects the single allowed updater
   * flag, never the configured HTTP method — so this gate can never authorize a different
   * operation than the one the SQL/HTTP mutation path runs (confused-deputy guard, #8403 review).
   * Planner failures (unknown/disallowed/ambiguous operation) propagate unchanged, exactly as
   * execution surfaces them; an ACL bit mismatch still fails as {@link #ERR_ACL_DENIED}.
   */
  private static int requiredDataAccessBit(
      PipelineResourceIr resource, PipelineExecuteRequest req) throws PSPipelineIrException {
    String kind = resource.getKind();
    if (PipelineResourceIr.KIND_QUERY.equals(kind) || isBinaryResource(resource)) {
      return PSAclEntry.AACE_DATA_QUERY;
    }
    if (!PipelineResourceIr.KIND_UPDATE.equals(kind)) {
      return PSAclEntry.AACE_DATA_QUERY;
    }
    String op = PSPipelineSqlPlanner.resolveMutationOperation(resource, req);
    return switch (op) {
      case PipelineExecuteRequest.OP_INSERT -> PSAclEntry.AACE_DATA_CREATE;
      case PipelineExecuteRequest.OP_UPDATE -> PSAclEntry.AACE_DATA_UPDATE;
      case PipelineExecuteRequest.OP_DELETE -> PSAclEntry.AACE_DATA_DELETE;
      default -> throw new PSPipelineIrException(ERR_ACL_DENIED);
    };
  }

  private static boolean containsIgnoreCase(List<String> values, String target) {
    if (values == null || target == null) {
      return false;
    }
    for (String v : values) {
      if (v != null && v.equalsIgnoreCase(target)) {
        return true;
      }
    }
    return false;
  }

  private static String scalarString(Object value) {
    return value != null ? String.valueOf(value) : null;
  }

  private static List<String> scalarStringList(Object value) {
    if (value instanceof Iterable<?> iterable) {
      return stringItems(iterable);
    }
    if (value instanceof String[] array) {
      return stringArrayItems(array);
    }
    if (value instanceof String s && !s.isBlank()) {
      return commaSeparatedItems(s);
    }
    return new ArrayList<>();
  }

  private static List<String> stringItems(Iterable<?> iterable) {
    List<String> out = new ArrayList<>();
    for (Object item : iterable) {
      if (item != null) {
        out.add(String.valueOf(item));
      }
    }
    return out;
  }

  private static List<String> stringArrayItems(String[] array) {
    List<String> out = new ArrayList<>();
    for (String item : array) {
      if (item != null) {
        out.add(item);
      }
    }
    return out;
  }

  private static List<String> commaSeparatedItems(String value) {
    List<String> out = new ArrayList<>();
    for (String part : value.split(",")) {
      if (!part.isBlank()) {
        out.add(part.trim());
      }
    }
    return out;
  }

  /**
   * Interface contract: resource must belong to document (same instance from findResource).
   */
  private static void validateResourceMembership(
      PipelineIrDocument document, PipelineResourceIr resource) throws PSPipelineIrException {
    // Interface contract: resource must belong to document (same instance from findResource).
    String resourceName = resource.getName();
    if (resourceName == null || document.findResource(resourceName) != resource) {
      throw new PSPipelineIrException(
          "Resource does not belong to the provided pipeline document"
              + (resourceName != null ? ": " + resourceName : ""));
    }
  }

  private static PipelineExecuteResult newInitialResult(
      String appName, PipelineResourceIr resource) {
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName(appName);
    result.setResourceName(resource.getName());
    result.setKind(resource.getKind());
    return result;
  }

  /** Pre hooks + pre webhook, with trace stages when tracing is enabled. */
  private void runPreExecute(PipelineHookContext ctx, StageClock clock)
      throws PSPipelineIrException {
    if (clock != null) {
      clock.mark();
    }
    for (IPSPipelinePreExecuteHook hook : preHooks) {
      hook.beforeExecute(ctx);
    }
    if (clock != null) {
      clock.stage("preHooks", "ok", null);
    }
    PipelineHooksIr resourceHooks = ctx.getResource() != null ? ctx.getResource().getHooks() : null;
    if (resourceHooks != null && resourceHooks.getPre() != null) {
      hookExecutor.runPre(resourceHooks.getPre(), ctx, hookStageSink(clock));
    }
    webhookInvoker.invokePre(ctx);
    if (clock != null) {
      String preStatus =
          ctx.getPreWebhookStatus() != null ? String.valueOf(ctx.getPreWebhookStatus()) : "skip";
      clock.stage("preWebhook", "ok", preStatus);
    }
  }

  /** Post hooks + post webhook, with trace stages when tracing is enabled. */
  private void runPostExecute(
      PipelineHookContext ctx, PipelineExecuteResult result, StageClock clock)
      throws PSPipelineIrException {
    for (IPSPipelinePostExecuteHook hook : postHooks) {
      hook.afterExecute(ctx, result);
    }
    if (clock != null) {
      clock.stage("postHooks", "ok", null);
    }
    PipelineHooksIr resourceHooks = ctx.getResource() != null ? ctx.getResource().getHooks() : null;
    if (resourceHooks != null && resourceHooks.getPost() != null) {
      hookExecutor.runPost(resourceHooks.getPost(), ctx, result, hookStageSink(clock));
    }
    webhookInvoker.invokePost(ctx, result);
    if (clock != null) {
      clock.stage("postWebhook", "ok", null);
    }
  }

  /** Timed-stage sink for IR lifecycle hooks; null when tracing is disabled. */
  private static PSPipelineHookExecutor.StageSink hookStageSink(StageClock clock) {
    return clock == null ? null : clock::stage;
  }

  /** Surface pre-webhook outcome on the result metadata when present. */
  private static void publishWebhookMeta(
      PipelineHookContext ctx, PipelineExecuteResult result) {
    if (ctx.getPreWebhookStatus() != null) {
      result.getMeta().put("preWebhookStatus", ctx.getPreWebhookStatus());
    }
    if (ctx.getPreWebhookBody() != null && !ctx.getPreWebhookBody().isBlank()) {
      result.getMeta().put("preWebhookBody", ctx.getPreWebhookBody());
    }
  }

  /** Adapter dispatch: HTTP tank → query/HTTP mutation by kind → SQL query → binary → mutation. */
  private void executeAdapter(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      String appName,
      PipelineExecuteResult result)
      throws PSPipelineIrException {
    BackendTankStageIr tank =
        resource.getStages() != null ? resource.getStages().getBackendTank() : null;
    if (tank != null && tank.isHttpAdapter()) {
      if (PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
        executeHttpMutation(resource, req, result, tank);
      } else {
        executeHttpQuery(resource, req, result, tank);
      }
      return;
    }
    executeStoreAdapter(resource, req, appName, result);
  }

  /** Non-HTTP dispatch: SQL query → binary → mutation, else unsupported kind. */
  private void executeStoreAdapter(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      String appName,
      PipelineExecuteResult result)
      throws PSPipelineIrException {
    if (PipelineResourceIr.KIND_QUERY.equals(resource.getKind())) {
      executeSqlQuery(resource, req, result);
      return;
    }
    if (isBinaryResource(resource)) {
      executeBinary(appName, resource, req, result);
      return;
    }
    if (PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      executeMutation(resource, req, result);
      return;
    }
    throw new PSPipelineIrException(
        "Unsupported resource kind for runtime execute: " + resource.getKind());
  }

  private static boolean isBinaryResource(PipelineResourceIr resource) {
    return PipelineResourceIr.KIND_BINARY.equals(resource.getKind())
        || (resource.getBinary() != null && resource.getBinary().isPresent());
  }

  private void executeHttpQuery(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result,
      BackendTankStageIr tank)
      throws PSPipelineIrException {
    requireHttpQueryKind(resource);
    List<Map<String, Object>> rows = httpAdapter.query(resource, req);
    rows = applyHttpFilterGroup(resource, rows, req);
    if (rows == null || rows.isEmpty()) {
      // MAP-07: the empty-document policy also holds at final document shaping, so a filter
      // group that drops every row honors allowEmptyDocReturn exactly like an empty backend
      // result (adapter already applied it pre-filter; this re-applies idempotently).
      rows = PSPipelineHttpAdapter.emptyDocReturnRows(resource, req);
    }
    recordMapperMeta(resource, result);
    result.setOperation("http-query");
    result.setKind(PipelineResourceIr.KIND_QUERY);
    result.setRows(rows);
    result.getMeta().put("adapterType", BackendTankStageIr.ADAPTER_HTTP);
    result.getMeta().put("httpUrl", tank.getUrl());
  }

  private static void requireHttpQueryKind(PipelineResourceIr resource)
      throws PSPipelineIrException {
    if (!PipelineResourceIr.KIND_QUERY.equals(resource.getKind())
        && resource.getKind() != null
        && !PipelineResourceIr.KIND_UNKNOWN.equals(resource.getKind())) {
      throw new PSPipelineIrException(
          "HTTP datasource supports QUERY resources only on the read path"
              + " (UPDATE resources use the HTTP mutation path)");
    }
  }

  /**
   * HTTP-backed UPDATE execute (parent #1690): the HTTP adapter sends the configured write
   * method with the JSON mutation body; the updater policy (and the request operation) is
   * validated inside the adapter, exactly as the SQL mutation path validates it.
   */
  private void executeHttpMutation(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result,
      BackendTankStageIr tank)
      throws PSPipelineIrException {
    HttpMutationResult mutation = httpAdapter.mutate(resource, req);
    result.setOperation("http-" + mutation.getOperation());
    result.setKind(PipelineResourceIr.KIND_UPDATE);
    result.setAffectedRows(mutation.getAffectedRows());
    result.setRowCount(0);
    result.getMeta().put("adapterType", BackendTankStageIr.ADAPTER_HTTP);
    result.getMeta().put("httpUrl", tank.getUrl());
    result.getMeta().put("httpMethod", mutation.getMethod());
    result.getMeta().put("httpStatus", mutation.getStatusCode());
    result.getMeta().put("transactionMode", "none");
    if (mutation.isFixtureResolved()) {
      result.getMeta().put("httpFixtureResolved", Boolean.TRUE);
    }
  }

  /**
   * Resolve the SQL adapter for a resource (parent #1690, BDT slice). A backend tank carrying
   * an allow-listed {@code datasourceId} routes to the configured resolver; unknown ids fail
   * closed. Tanks without a datasource id (or no resolver configured) keep the default adapter.
   */
  private IPSPipelineSqlAdapter adapterFor(PipelineResourceIr resource)
      throws PSPipelineIrException {
    BackendTankStageIr tank =
        resource.getStages() != null ? resource.getStages().getBackendTank() : null;
    if (tank != null && tank.isDatasourceAdapter() && datasourceAdapterResolver != null) {
      String id = tank.getDatasourceId() != null ? tank.getDatasourceId().trim() : "";
      IPSPipelineSqlAdapter routed;
      try {
        routed = datasourceAdapterResolver.apply(id);
      } catch (RuntimeException e) {
        throw new PSPipelineIrException(
            "Pipeline datasource routing failed for '" + id + "'", e);
      }
      if (routed == null) {
        throw new PSPipelineIrException("Unknown or disallowed pipeline datasource: '" + id + "'");
      }
      return routed;
    }
    return sqlAdapter;
  }

  private void executeSqlQuery(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result)
      throws PSPipelineIrException {
    IPSPipelineSqlAdapter adapter = adapterFor(resource);
    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(resource, req);
    List<Map<String, Object>> rows = adapter.query(plan);
    // MAP-04/MAP-05: per-mapping conditions and transforms run as a post-projection step over
    // the JDBC rows (never as SQL text). MAP-07: honor allowEmptyDocReturn on an empty result.
    rows = PSPipelineSqlPlanner.applyMapperPostProjection(resource, rows, req);
    // PDT-02/MAP-02 (#8405): regroup nested-JSON document fields (a/b/c, $.a.b.c) into nested
    // document objects after conditions/transforms ran on flat leaf keys.
    rows = PSPipelineSqlPlanner.applyNestedDocumentProjection(resource, rows);
    if (rows == null || rows.isEmpty()) {
      MapperStageIr mapper =
          resource.getStages() != null ? resource.getStages().getMapper() : null;
      if (mapper != null && mapper.isPresent() && !mapper.isAllowEmptyDocReturn()) {
        Map<String, Object> forced = PSPipelineSqlPlanner.forcedEmptyRow(resource, req);
        if (forced != null) {
          rows = List.of(forced);
        }
      }
    }
    recordMapperMeta(resource, result);
    result.setOperation("query");
    result.setRows(rows);
    result.getMeta().put("sqlDescription", plan.getDescription());
    result.getMeta().put("parameterCount", plan.getParameters().size());
    if (datasourceAdapterResolver != null) {
      recordDatasourceMeta(resource, result);
    }
  }

  /** Surface the persisted mapper empty-document policy on query results (MAP-07 observability). */
  private static void recordMapperMeta(PipelineResourceIr resource, PipelineExecuteResult result) {
    MapperStageIr mapper =
        resource.getStages() != null ? resource.getStages().getMapper() : null;
    if (mapper != null && mapper.isPresent()) {
      result.getMeta().put("allowEmptyDocReturn", mapper.isAllowEmptyDocReturn());
    }
  }

  private void executeBinary(
      String appName,
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result)
      throws PSPipelineIrException {
    PipelineBinaryPayload payload = retrieveBinaryPayload(appName, resource, req);
    result.setOperation("binary");
    result.setKind(PipelineResourceIr.KIND_BINARY);
    result.setRowCount(0);
    result.getMeta().put("contentType", payload.getContentType());
    result.getMeta().put("byteLength", payload.getByteLength());
    result.getMeta().put("path", payload.getPath());
    if (payload.getContentDisposition() != null) {
      result.getMeta().put("contentDisposition", payload.getContentDisposition());
    }
    if (payload.getFilename() != null) {
      result.getMeta().put("filename", payload.getFilename());
    }
    // Fixture bytes themselves are returned on GET …/binary (not invented JSON rows).
  }

  private void executeMutation(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result)
      throws PSPipelineIrException {
    IPSPipelineSqlAdapter adapter = adapterFor(resource);
    String mutation = PSPipelineSqlPlanner.resolveMutationOperation(resource, req);
    List<PSPipelineSqlPlan> plans = planMutation(resource, req, mutation);
    String txMode = resource.getTransactionMode();
    int affected = adapter.updateAll(plans, txMode);
    result.setOperation(mutation);
    result.setAffectedRows(affected);
    result.setRowCount(0);
    result.getMeta().put("planCount", plans.size());
    result.getMeta().put(
        "transactionMode",
        txMode != null && !txMode.isBlank()
            ? txMode.trim().toLowerCase(Locale.ROOT)
            : "none");
    if (datasourceAdapterResolver != null) {
      recordDatasourceMeta(resource, result);
    }
  }

  /**
   * Surface the allow-listed datasource id bound to the tank on the result metadata. Only
   * recorded when a datasource resolver is configured, so legacy single-adapter executions
   * carry no routing claim.
   */
  private static void recordDatasourceMeta(
      PipelineResourceIr resource, PipelineExecuteResult result) {
    BackendTankStageIr tank =
        resource.getStages() != null ? resource.getStages().getBackendTank() : null;
    if (tank != null && tank.isDatasourceAdapter()) {
      result.getMeta().put("datasourceId", tank.getDatasourceId().trim());
    }
  }

  private static List<PSPipelineSqlPlan> planMutation(
      PipelineResourceIr resource, PipelineExecuteRequest req, String mutation)
      throws PSPipelineIrException {
    if (PipelineExecuteRequest.OP_INSERT.equals(mutation)) {
      return PSPipelineSqlPlanner.planInserts(resource, req);
    }
    if (PipelineExecuteRequest.OP_UPDATE.equals(mutation)) {
      return PSPipelineSqlPlanner.planUpdates(resource, req);
    }
    if (PipelineExecuteRequest.OP_DELETE.equals(mutation)) {
      return PSPipelineSqlPlanner.planDeletes(resource, req);
    }
    throw new PSPipelineIrException("Unsupported mutation operation: " + mutation);
  }

  private void publishTrace(
      String appName,
      String resourceName,
      String operation,
      PipelineExecuteRequest req,
      StageClock clock,
      String error) {
    if (appName == null || appName.isBlank()) {
      return;
    }
    PipelineRequestTrace trace = new PipelineRequestTrace();
    trace.setAppName(appName);
    trace.setResourceName(resourceName);
    trace.setCapturedAt(Instant.now().toString());
    trace.setTracingEnabled(true);
    trace.setOperation(operation);
    trace.setTotalDurationMs(clock.totalMs());
    trace.setStages(clock.stages);
    trace.setRequestParams(PSPipelineRequestTraceSanitizer.sanitizeParams(req.getParams()));
    if (error != null && !error.isBlank()) {
      trace.setError(error);
    }
    traceStore.put(appName, trace);
  }

  /** NanoTime stage stopwatch used only when application tracing is enabled. */
  private static final class StageClock {
    private final List<PipelineRequestTraceStage> stages = new ArrayList<>();
    private final long started = System.nanoTime();
    private long mark = started;

    void mark() {
      mark = System.nanoTime();
    }

    void stage(String name, String status, String detail) {
      long now = System.nanoTime();
      long durationMs = Math.max(0L, (now - mark) / 1_000_000L);
      stages.add(new PipelineRequestTraceStage(name, durationMs, status, detail));
      mark = now;
    }

    long totalMs() {
      return Math.max(0L, (System.nanoTime() - started) / 1_000_000L);
    }
  }

  /**
   * Slice D XSL-compatibility: application-owned result-page stylesheets resolve under {@code
   * <irStore>/<appName>/}. A {@code null} root keeps the previous bundled-only behavior (app-owned
   * URIs fail closed with "stylesheet not found").
   */
  private Path xslSandboxRoot() {
    return irService.getStoreBaseDir();
  }

  /** Page tank stage of a resource, or {@code null} when the resource has none. */
  private static PageTankStageIr pageTankStage(PipelineResourceIr resource) {
    return resource.getStages() != null ? resource.getStages().getPageTank() : null;
  }

  /** True when the resource opts into JSON Schema contract validation (#8405). */
  private static boolean jsonSchemaEnabled(PipelineResourceIr resource) {
    PageTankStageIr stage = pageTankStage(resource);
    return stage != null && stage.isJsonSchemaEnabled();
  }

  /**
   * Validate submitted request rows (or the params document when no rows were submitted) against
   * the resource's opt-in JSON Schema contract. No-op unless the contract is enabled.
   */
  private void validateJsonSchemaRequest(PipelineResourceIr resource, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    if (!jsonSchemaEnabled(resource)) {
      return;
    }
    // QUERY params carry WHERE filter values, not document rows — validating them against a
    // row schema would fail every parameterized query closed. Request documents only exist
    // on mutation resources (rows, or a params-only single-object body).
    if (PipelineResourceIr.KIND_QUERY.equalsIgnoreCase(resource.getKind())) {
      return;
    }
    List<Object> instances = new ArrayList<>();
    if (req.getRows() != null && !req.getRows().isEmpty()) {
      instances.addAll(req.getRows());
    } else if (req.getParams() != null && !req.getParams().isEmpty()) {
      instances.add(req.getParams());
    }
    PSPipelineJsonSchemaValidator.validateRows(
        pageTankStage(resource), resolveJsonSchemaText(resource), instances, "request");
  }

  /** Validate projected result rows against the opt-in JSON Schema contract. */
  private void validateJsonSchemaResponse(PipelineResourceIr resource, PipelineExecuteResult result)
      throws PSPipelineIrException {
    // No early return on empty rows: validateRows still parses and sanity-checks the schema,
    // so an enabled-but-broken contract fails closed even when zero rows come back.
    if (!jsonSchemaEnabled(resource) || result.getRows() == null) {
      return;
    }
    PSPipelineJsonSchemaValidator.validateRows(
        pageTankStage(resource),
        resolveJsonSchemaText(resource),
        new ArrayList<>(result.getRows()),
        "response");
  }

  /**
   * Resolve the configured schema text: inline {@code jsonSchema} wins; otherwise {@code
   * jsonSchemaRef} names a file under the IR store base dir (traversal-guarded, size-capped).
   * Returns {@code null} when neither is configured — the validator then fails closed because the
   * contract is enabled.
   */
  private String resolveJsonSchemaText(PipelineResourceIr resource) throws PSPipelineIrException {
    PageTankStageIr stage = pageTankStage(resource);
    if (stage == null) {
      return null;
    }
    if (stage.getJsonSchema() != null && !stage.getJsonSchema().isBlank()) {
      return stage.getJsonSchema();
    }
    String ref = stage.getJsonSchemaRef();
    if (ref == null || ref.isBlank()) {
      return null;
    }
    // Traversal-guarded, symlink-contained, size-capped load shared with save-time MAP-08 (#8529).
    return PSPipelineJsonSchemaRefLoader.load(irService.getStoreBaseDir(), ref);
  }

  private void applyResultPageHtml(
      PipelineResourceIr resource,
      PipelineExecuteRequest req,
      PipelineExecuteResult result,
      StageClock clock)
      throws PSPipelineIrException {
    PipelineResultPageIr page = resource.getResultPage();
    if (PSPipelineXslMerge.wantsJson(req)) {
      result.getMeta().put("contentType", "application/json");
      result.getMeta().put("resultPageApplied", false);
      result.getMeta().put("presentation", PipelineResultPageIr.PRESENTATION_NONE);
      return;
    }
    if (PSPipelineXslMerge.wantsXml(req)) {
      result.setXml(PSPipelineXslMerge.rowsToXml(result.getRows()));
      result.getMeta().put("contentType", "text/xml");
      result.getMeta().put("resultPageApplied", false);
      result.getMeta().put("presentation", PipelineResultPageIr.PRESENTATION_NONE);
      if (clock != null) {
        clock.stage("resultPage", "skipped", "xml");
      }
      return;
    }
    if (!PSPipelineXslMerge.shouldApplyXsl(page, req)) {
      if (PSPipelineXslMerge.wantsHtml(req)) {
        result.setXml(PSPipelineXslMerge.rowsToXml(result.getRows()));
        result.getMeta().put("contentType", "application/xml");
        result.getMeta().put("resultPageApplied", false);
        result.getMeta().put("presentation", PipelineResultPageIr.PRESENTATION_NONE);
      }
      return;
    }
    String html =
        PSPipelineXslMerge.merge(
            result.getAppName(), page, result.getRows(), xslSandboxRoot());
    result.setHtml(html);
    result.getMeta().put("contentType", page.resolvedMimeType());
    result.getMeta().put("resultPageApplied", true);
    result.getMeta().put("requestExtension", page.resolvedRequestExtension());
    result.getMeta().put("presentation", PipelineResultPageIr.PRESENTATION_HTML);
    if (clock != null) {
      clock.stage("resultPage", "ok", page.resolvedMimeType());
    }
  }

  private static boolean isQueryCachingEnabled(PipelineResourceIr resource) {
    if (resource == null || resource.getStages() == null) {
      return false;
    }
    CacheStageIr cache = resource.getStages().getCache();
    return cache != null && cache.isPresent() && cache.isEnabled();
  }

  private static QueryCacheKey buildQueryCacheKey(
      String appName, PipelineResourceIr resource, PipelineExecuteRequest req) {
    int fingerprint =
        Objects.hash(
            resource.getKind(),
            resource.getStages(),
            resource.getWebhookHooks(),
            resource.getHooks(),
            resource.getResultPage());
    Map<String, Object> rawParams = req.getParams();
    Map<String, Object> typedParams =
        rawParams != null ? Collections.unmodifiableMap(new LinkedHashMap<>(rawParams)) : Map.of();
    List<Object> extraVals = new ArrayList<>();
    CacheStageIr cache = resource.getStages().getCache();
    if (cache != null && cache.getAdditionalKeys() != null) {
      for (String key : cache.getAdditionalKeys()) {
        extraVals.add(rawParams != null ? rawParams.get(key) : null);
      }
    }
    // Trusted request-context bindings (#8351) select rows just like params do: two requests
    // with different user/header/cookie/CMS-status context must never share a cached result.
    // Full immutable map copies key the cache (no 32-bit hash collision surface).
    return new QueryCacheKey(
        appName != null ? appName : "",
        resource.getName(),
        fingerprint,
        typedParams,
        Collections.unmodifiableList(extraVals),
        immutableCopy(req.getUserContext()),
        immutableCopy(req.getHeaders()),
        immutableCopy(req.getCookies()),
        immutableCopy(req.getCmsItemStatus()));
  }

  private static Map<String, Object> immutableCopy(Map<String, Object> map) {
    return map != null ? Collections.unmodifiableMap(new LinkedHashMap<>(map)) : Map.of();
  }

  private static List<Map<String, Object>> copyRows(List<Map<String, Object>> rows) {
    if (rows == null) {
      return new ArrayList<>();
    }
    List<Map<String, Object>> copy = new ArrayList<>(rows.size());
    for (Map<String, Object> row : rows) {
      @SuppressWarnings("unchecked")
      Map<String, Object> rowCopy =
          row != null ? (Map<String, Object>) deepCopyValue(row) : null;
      copy.add(rowCopy);
    }
    return copy;
  }

  /**
   * Deep copy of a JSON-shaped value (maps/lists copied recursively; scalars immutable). Cached
   * nested documents (#8405) must not share mutable children with caller-visible rows.
   */
  private static Object deepCopyValue(Object value) {
    if (value instanceof Map<?, ?> map) {
      Map<String, Object> copy = new LinkedHashMap<>();
      for (Map.Entry<?, ?> e : map.entrySet()) {
        copy.put(String.valueOf(e.getKey()), deepCopyValue(e.getValue()));
      }
      return copy;
    }
    if (value instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list.size());
      for (Object item : list) {
        copy.add(deepCopyValue(item));
      }
      return copy;
    }
    return value;
  }

  private void registerCacheDependencies(
      String appName, PipelineResourceIr resource, QueryCacheKey cacheKey) {
    String selfTarget = (appName != null ? appName : "") + ":" + resource.getName();
    addCacheDependency(selfTarget, cacheKey);
    CacheStageIr cache =
        resource.getStages() != null ? resource.getStages().getCache() : null;
    if (cache != null && cache.getDependencies() != null) {
      for (String dep : cache.getDependencies()) {
        if (dep != null && !dep.isBlank()) {
          String trimmed = dep.trim();
          int sep = trimmed.indexOf('/');
          String normalized =
              sep > 0
                  ? trimmed.substring(0, sep) + ":" + trimmed.substring(sep + 1)
                  : trimmed;
          addCacheDependency(normalized, cacheKey);
        }
      }
    }
  }

  private void addCacheDependency(String target, QueryCacheKey cacheKey) {
    cacheDependencies.compute(
        target,
        (k, existing) -> {
          Set<QueryCacheKey> set = existing != null ? existing : ConcurrentHashMap.newKeySet();
          set.add(cacheKey);
          return set;
        });
  }

  private void invalidateCacheForMutation(String appName, String resourceName) {
    synchronized (queryCache) {
      String target = (appName != null ? appName : "") + ":" + resourceName;
      Set<QueryCacheKey> keys = cacheDependencies.remove(target);
      if (keys != null && !keys.isEmpty()) {
        for (QueryCacheKey k : keys) {
          queryCache.remove(k);
        }
        cacheDependencies.values().forEach(set -> set.removeAll(keys));
        cacheDependencies.values().removeIf(Set::isEmpty);
      }
    }
  }

  private static void applyPagerSort(PipelineExecuteResult result, PipelineResourceIr resource) {
    PagerStageIr pager = resource.getStages() != null ? resource.getStages().getPager() : null;
    if (pager == null || pager.getSort() == null || pager.getSort().isEmpty()) {
      return;
    }
    List<Map<String, Object>> rows = result.getRows();
    if (rows == null || rows.size() < 2) {
      return;
    }
    List<Map<String, Object>> sorted = new ArrayList<>(rows);
    Comparator<Map<String, Object>> cmp = null;
    for (PagerSortIr spec : pager.getSort()) {
      if (spec == null || spec.getColumn() == null || spec.getColumn().isBlank()) {
        continue;
      }
      String col = spec.getColumn().trim();
      int dot = col.lastIndexOf('.');
      String shortCol = dot >= 0 && dot + 1 < col.length() ? col.substring(dot + 1) : col;
      Comparator<Map<String, Object>> step =
          (a, b) -> {
            Object va = lookupSortValue(a, col, shortCol);
            Object vb = lookupSortValue(b, col, shortCol);
            int c = compareSortValues(va, vb);
            return spec.isAscending() ? c : -c;
          };
      cmp = cmp == null ? step : cmp.thenComparing(step);
    }
    if (cmp != null) {
      sorted.sort(cmp);
      result.setRows(sorted);
    }
  }

  private static Object lookupSortValue(Map<String, Object> row, String col, String shortCol) {
    if (row == null) {
      return null;
    }
    if (row.containsKey(col)) {
      return row.get(col);
    }
    if (row.containsKey(shortCol)) {
      return row.get(shortCol);
    }
    for (Map.Entry<String, Object> e : row.entrySet()) {
      if (e.getKey() != null
          && (e.getKey().equalsIgnoreCase(col) || e.getKey().equalsIgnoreCase(shortCol))) {
        return e.getValue();
      }
    }
    return null;
  }

  @SuppressWarnings("unchecked")
  private static int compareSortValues(Object a, Object b) {
    if (a == b) {
      return 0;
    }
    if (a == null) {
      return -1;
    }
    if (b == null) {
      return 1;
    }
    if (a instanceof Number na && b instanceof Number nb) {
      return Double.compare(na.doubleValue(), nb.doubleValue());
    }
    if (a instanceof Comparable<?> ca && a.getClass().equals(b.getClass())) {
      return ((Comparable<Object>) ca).compareTo(b);
    }
    return String.valueOf(a).compareToIgnoreCase(String.valueOf(b));
  }

  /**
   * PAG-03: slice a paged query read and expose paging metadata (counts + page links) on the
   * result. No-op when the request carries neither {@code page} nor {@code pageSize} (unpaged
   * reads keep every row and no block). Pager-stage caps apply when the resource carries a
   * native pager stage: effective size honors {@code maxRowsPerPage} and page count honors
   * {@code maxPages}; the link window honors {@code maxPageLinks} (all pages otherwise).
   */
  private static void applyPaging(
      PipelineExecuteResult result, PipelineResourceIr resource, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    Integer requestedPage = req.getPage();
    Integer requestedSize = req.getPageSize();
    if (requestedPage == null && requestedSize == null) {
      return;
    }
    PagerStageIr pager = resource.getStages() != null ? resource.getStages().getPager() : null;
    boolean pagerPresent = pager != null && pager.isPresent();
    int pagerSize = pagerPresent ? pager.getMaxRowsPerPage() : -1;
    int pagerMaxPages = pagerPresent ? pager.getMaxPages() : -1;
    int pagerMaxLinks = pagerPresent ? pager.getMaxPageLinks() : -1;

    List<Map<String, Object>> rows = result.getRows() != null ? result.getRows() : List.of();
    int totalCount = rows.size();
    int pageSize = resolvePagingSize(requestedSize, pagerSize, totalCount);
    int totalPages = resolvePagingPages(totalCount, pageSize, pagerMaxPages);
    int page = clampPagingPage(requestedPage, totalPages);
    // Overflow-safe bounds (Codex P2, #7937): pageSize up to Integer.MAX_VALUE must not
    // wrap the slice math; every bound is capped by totalCount (a list size).
    long servedLimit = Math.min((long) totalCount, (long) totalPages * (long) pageSize);
    long fromLong = Math.min((long) (page - 1) * (long) pageSize, servedLimit);
    long toLong = Math.min(fromLong + (long) pageSize, servedLimit);
    int from = (int) fromLong;
    int to = (int) toLong;
    result.setRows(new ArrayList<>(rows.subList(from, to)));
    result.setPaging(buildPagingMeta(page, pageSize, totalCount, totalPages, pagerMaxLinks));
  }

  /**
   * Fail-closed paging shape check shared by the pre-hook gate and the slicing helpers:
   * explicit {@code page}/{@code pageSize} must be {@code >= 1}. Absent values mean
   * unpaged/defaulted, never invalid.
   */
  private static void validatePagingRequest(PipelineExecuteRequest req)
      throws PSPipelineIrException {
    if (req.getPage() != null && req.getPage() < 1) {
      throw new PSPipelineIrException("Pipeline paging page must be >= 1");
    }
    if (req.getPageSize() != null && req.getPageSize() < 1) {
      throw new PSPipelineIrException("Pipeline paging pageSize must be >= 1");
    }
  }

  /** Fail-closed page/pageSize resolution: explicit values must be {@code >= 1}. */
  private static int resolvePagingSize(Integer requestedSize, int pagerSize, int totalCount)
      throws PSPipelineIrException {
    if (requestedSize != null && requestedSize < 1) {
      throw new PSPipelineIrException("Pipeline paging pageSize must be >= 1");
    }
    int pageSize;
    if (requestedSize != null) {
      pageSize = requestedSize;
    } else if (pagerSize > 0) {
      pageSize = pagerSize;
    } else {
      pageSize = totalCount;
    }
    if (pageSize < 1) {
      // Empty result defaulting its size: one empty page, totals still reported.
      pageSize = 1;
    }
    if (pagerSize > 0) {
      pageSize = Math.min(pageSize, pagerSize);
    }
    return pageSize;
  }

  /** Fail-closed page resolution: explicit values must be {@code >= 1}; past-end clamps. */
  private static int clampPagingPage(Integer requestedPage, int totalPages)
      throws PSPipelineIrException {
    if (requestedPage != null && requestedPage < 1) {
      throw new PSPipelineIrException("Pipeline paging page must be >= 1");
    }
    int page = requestedPage != null ? requestedPage : 1;
    return Math.min(Math.max(page, 1), Math.max(totalPages, 1));
  }

  private static int resolvePagingPages(int totalCount, int pageSize, int pagerMaxPages) {
    // Long arithmetic: pageSize near Integer.MAX_VALUE must not wrap the count (Codex P2).
    long totalPagesLong =
        totalCount == 0 ? 0 : (totalCount + (long) pageSize - 1) / (long) pageSize;
    int totalPages = (int) Math.min(totalPagesLong, totalCount);
    if (pagerMaxPages > 0) {
      totalPages = Math.min(totalPages, pagerMaxPages);
    }
    return totalPages;
  }

  /** Counts plus page-number links; the window honors the pager {@code maxPageLinks}. */
  private static PipelinePagingMeta buildPagingMeta(
      int page, int pageSize, int totalCount, int totalPages, int pagerMaxLinks) {
    PipelinePagingMeta paging = new PipelinePagingMeta();
    paging.setPage(page);
    paging.setPageSize(pageSize);
    paging.setTotalCount(totalCount);
    paging.setTotalPages(totalPages);
    if (totalPages < 1) {
      return paging;
    }
    paging.setFirst(1);
    paging.setLast(totalPages);
    paging.setPrev(page > 1 ? page - 1 : null);
    paging.setNext(page < totalPages ? page + 1 : null);
    int window = pagerMaxLinks > 0 ? pagerMaxLinks : totalPages;
    int start = Math.max(1, Math.min(page - window / 2, totalPages - window + 1));
    int end = Math.min(totalPages, start + window - 1);
    List<Integer> pages = new ArrayList<>();
    for (int p = start; p <= end; p++) {
      pages.add(p);
    }
    paging.setPages(pages);
    return paging;
  }

  private static List<Map<String, Object>> applyHttpFilterGroup(
      PipelineResourceIr resource, List<Map<String, Object>> rows, PipelineExecuteRequest req)
      throws PSPipelineIrException {
    SelectorStageIr selector =
        resource.getStages() != null ? resource.getStages().getSelector() : null;
    FilterGroupIr group = selector != null ? selector.getFilterGroup() : null;
    if (!PSPipelineFilterGroup.isPresent(group)) {
      return rows;
    }
    return PSPipelineFilterGroup.filterRows(group, rows, req);
  }
}
