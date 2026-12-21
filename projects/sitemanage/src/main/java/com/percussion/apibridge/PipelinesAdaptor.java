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

package com.percussion.apibridge;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSDataSelector;
import com.percussion.design.objectstore.PSDataSet;
import com.percussion.design.objectstore.PSPipe;
import com.percussion.design.objectstore.PSAclEntry;
import com.percussion.design.objectstore.PSLockedException;
import com.percussion.design.objectstore.PSQueryPipe;
import com.percussion.design.objectstore.PSRequestor;
import com.percussion.design.objectstore.PSResourceCacheSettings;
import com.percussion.design.objectstore.PSResultPager;
import com.percussion.design.objectstore.PSSortedColumn;
import com.percussion.design.objectstore.PSUnknownDocTypeException;
import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.design.objectstore.server.IPSLockerId;
import com.percussion.design.objectstore.server.PSApplicationSummary;
import com.percussion.design.objectstore.server.PSServerXmlObjectStore;
import com.percussion.design.objectstore.server.PSXmlObjectStoreLockerId;
import com.percussion.error.PSNonUniqueException;
import com.percussion.error.PSNotFoundException;
import com.percussion.error.PSNotLockedException;
import com.percussion.rest.DesignGap;
import com.percussion.rest.databaseexplorer.DatabaseExplorerColumn;
import com.percussion.rest.databaseexplorer.DatabaseExplorerTable;
import com.percussion.rest.pipelines.ApplicationDataSetSummary;
import com.percussion.rest.pipelines.ApplicationDetail;
import com.percussion.rest.pipelines.ApplicationExport;
import com.percussion.rest.pipelines.ApplicationBundleExport;
import com.percussion.rest.pipelines.ApplicationSummary;
import com.percussion.rest.pipelines.ApplicationValidationProblem;
import com.percussion.rest.pipelines.ApplicationValidationResult;
import com.percussion.rest.pipelines.IPipelinesAdaptor;
import com.percussion.rest.pipelines.PipelineAclEntry;
import com.percussion.rest.pipelines.PipelineApplicationUpdateRequest;
import com.percussion.rest.pipelines.PipelineBinaryResource;
import com.percussion.rest.pipelines.PipelineCacheConfig;
import com.percussion.rest.pipelines.PipelineCreateRequest;
import com.percussion.rest.pipelines.PipelineDatasourceBackend;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.rest.pipelines.PipelineFilterGroup;
import com.percussion.rest.pipelines.PipelineFunctionDescriptor;
import com.percussion.rest.pipelines.PipelinePageDataTank;
import com.percussion.rest.pipelines.PipelineResourceCopyRequest;
import com.percussion.rest.pipelines.PipelineResourceFromTableRequest;
import com.percussion.rest.pipelines.PipelineResourceRequest;
import com.percussion.rest.pipelines.PipelineResultPage;
import com.percussion.rest.pipelines.PipelineSchemaCatalogEntry;
import com.percussion.rest.pipelines.PipelineSelector;
import com.percussion.rest.pipelines.PipelineSqlBackendJoin;
import com.percussion.rest.pipelines.PipelineSqlBackendTable;
import com.percussion.rest.pipelines.PipelineSqlBackendTank;
import com.percussion.rest.pipelines.PipelineHttpBackendTank;
import com.percussion.rest.pipelines.PipelineHttpDiagnostics;
import com.percussion.rest.pipelines.PipelineNotifierTestResult;
import com.percussion.rest.pipelines.PipelineTestInvokeRequest;
import com.percussion.rest.pipelines.PipelineTestInvokeResult;
import com.percussion.rest.pipelines.PipelineMapper;
import com.percussion.rest.pipelines.PipelineMapperEntry;
import com.percussion.rest.pipelines.PipelineMapperGuessRequest;
import com.percussion.rest.pipelines.PipelineOpenApiPublishResult;
import com.percussion.rest.pipelines.PipelineOpenApiGenerator;
import com.percussion.rest.pipelines.PipelinePager;
import com.percussion.rest.pipelines.PipelinePagerSort;
import com.percussion.rest.pipelines.PipelineNotifierRecipient;
import com.percussion.rest.pipelines.PipelineSecuritySettings;
import com.percussion.rest.pipelines.PipelineTracingSettings;
import com.percussion.rest.pipelines.PipelineTransactionMode;
import com.percussion.rest.pipelines.PipelineUpdater;
import com.percussion.rest.pipelines.PipelineHook;
import com.percussion.rest.pipelines.PipelineHooks;
import com.percussion.rest.pipelines.PipelineHookParam;
import com.percussion.rest.pipelines.PipelineWebhookHooks;
import com.percussion.security.PSAuthorizationException;
import com.percussion.security.PSSecurityToken;
import com.percussion.security.io.PSPathInjectionGuard;
import com.percussion.server.PSRequest;
import com.percussion.conn.PSServerException;
import com.percussion.design.objectstore.PSSystemValidationException;
import com.percussion.server.PSServer;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.core.Response;
import java.util.function.BooleanSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import com.percussion.services.pipeline.IPSPipelineIrService;
import com.percussion.services.pipeline.IPSPipelineRuntimeService;
import com.percussion.services.pipeline.PSPipelineFilterGroup;
import com.percussion.services.pipeline.PSPipelineFunctionCatalog;
import com.percussion.services.pipeline.PSPipelineUdfRegistry;
import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.PSPipelineIrJsonCodec;
import com.percussion.services.pipeline.PSPipelineJsonSchemaBootstrap;
import com.percussion.services.pipeline.PSPipelineJsonSchemaRefLoader;
import com.percussion.services.pipeline.PSPipelineJsonSchemaValidator;
import com.percussion.services.pipeline.PSPipelineMappingEvaluator;
import com.percussion.services.pipeline.PSPipelineIrServiceLocator;
import com.percussion.services.pipeline.PSPipelineRuntimeService;
import com.percussion.services.pipeline.PSPipelineRuntimeServiceLocator;
import com.percussion.services.pipeline.binary.PSPipelineBinaryPath;
import com.percussion.services.pipeline.xsl.PSPipelineResultPagePath;
import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpHeaders;
import com.percussion.services.pipeline.http.PSPipelineHttpHostAllowList;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.CacheStageIr;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PagerSortIr;
import com.percussion.services.pipeline.model.PagerStageIr;
import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineAppMeta;
import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineBinaryResourceIr;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.hooks.PSPipelineHooksValidator;
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineNotifierDelivery;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.PipelineWebhookHooksIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSJdbcPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import com.percussion.services.pipeline.model.WhereClauseIr;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.util.PSCollection;
import com.percussion.utils.server.IPSCgiVariables;
import com.percussion.utils.jdbc.IPSConnectionInfo;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import com.percussion.utils.jdbc.PSConnectionInfo;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.xml.PSXmlDocumentBuilder;
import com.percussion.server.PSInternalRequest;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.ws.rs.WebApplicationException;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Supplier;
import javax.naming.NamingException;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;
import tools.jackson.databind.ObjectMapper;

/**
 * Lists classic XML Applications (pipeline packages) visible to the current security token,
 * Admin start/stop via {@link PSServer}, Admin validation/problems via {@link
 * CollectingApplicationValidator}, read-only Pipeline IR via {@link IPSPipelineIrService}, and
 * thin IR execute via {@link IPSPipelineRuntimeService}, native HTTP backend tank persist, and
 * OpenAPI 3 generation from IR resources.
 *
 * <p>Uses {@link PSServerXmlObjectStore} for summaries; mapping/filter/limit are pure helpers so
 * they can be unit-tested without the object-store singleton. Execute never calls classic {@code
 * PSQueryHandler}. IR GET never persists native IR or classic import results. Start/stop peer
 * console {@code start application} / {@code stop application}. Validation peers {@code
 * PSValidatorAdapter#validateApplication}.
 */
@PSSiteManageBean
public class PipelinesAdaptor implements IPipelinesAdaptor {

  private static final Logger log = LogManager.getLogger(PipelinesAdaptor.class);

  /** Default page size when callers pass non-positive limit. */
  public static final int DEFAULT_LIMIT = 500;

  /** Hard cap to avoid unbounded payloads on large servers. */
  public static final int MAX_LIMIT = 1000;

  /** Classic {@code PSPageDataTank} action-type XML field name cap (parity). */
  static final int MAX_PAGE_TANK_XML_FIELD_LEN = 255;

  /** Inline JSON Schema contract cap (#8405): generous for hand-authored contracts. */
  static final int MAX_PAGE_TANK_JSON_SCHEMA_LEN = 65536;

  /** App-file JSON Schema reference cap (#8405). */
  static final int MAX_PAGE_TANK_JSON_SCHEMA_REF_LEN = 255;

  /** Schema catalog entry cap (PDT-05): bounds the app/server file walk on large installs. */
  static final int MAX_SCHEMA_CATALOG_ENTRIES = 500;

  /** File extensions cataloged as available schema definitions (PDT-05). */
  private static final java.util.Set<String> SCHEMA_CATALOG_EXTENSIONS =
      java.util.Set.of(".dtd", ".xsd", ".json", ".xml");

  /** Exact normalized SQL join-type tokens mapped to their canonical IR join type. */
  private static final Map<String, String> SQL_JOIN_TYPE_ALIASES =
      Map.ofEntries(
          Map.entry("INNER", BackendJoinIr.TYPE_INNER),
          Map.entry("INNERJOIN", BackendJoinIr.TYPE_INNER),
          Map.entry("INNER_JOIN", BackendJoinIr.TYPE_INNER),
          Map.entry("LEFT", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFTOUTER", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFT_OUTER", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFT_OUTER_JOIN", BackendJoinIr.TYPE_LEFT),
          Map.entry("RIGHT", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHTOUTER", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHT_OUTER", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHT_OUTER_JOIN", BackendJoinIr.TYPE_RIGHT),
          Map.entry("FULL", BackendJoinIr.TYPE_FULL),
          Map.entry("FULLOUTER", BackendJoinIr.TYPE_FULL),
          Map.entry("FULL_OUTER", BackendJoinIr.TYPE_FULL),
          Map.entry("FULL_OUTER_JOIN", BackendJoinIr.TYPE_FULL));

  static final String ADMIN_REQUIRED =
      "Admin role required to start, stop, enable, disable, validate, import or export applications, persist HTTP backend tanks, persist selector or Page Data Tank authoring, persist filter groups, persist binary resources, persist result pages, or manage request tracing";

  static final String HIDDEN_NOT_ALLOWED =
      "Hidden applications cannot be started, stopped, enabled, disabled, validated, or documented via this API";

  static final String DISABLED_NOT_ALLOWED = "Application is disabled";

  private final Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader;
  private final Supplier<IPSPipelineRuntimeService> runtimeSupplier;
  private final Supplier<IPSPipelineIrService> irSupplier;
  private final BiFunction<String, PSSecurityToken, PSApplication> applicationLoader;
  private final BooleanSupplier adminChecker;
  private final ApplicationLifecycleOps lifecycleOps;
  private final ApplicationDetailLoader detailLoader;
  private final ApplicationValidationOps validationOps;
  private final ApplicationPersistOps persistOps;
  private final Supplier<Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>> datasourceCatalog;
  private final DatasourceConnectionProbe connectionProbe;
  private final ApplicationBundleIo bundleIo;
  private final TableMetadataReader tableMetadataReader;

  /**
   * Notifier test dispatch (#8550). Production SMTP dispatcher by default; tests replace it with
   * a fake-sender dispatcher via {@link #setNotifierDispatcherForTest}.
   */
  private PSPipelineNotifierDispatcher notifierDispatcher = new PSPipelineNotifierDispatcher();

  /** Package-visible for unit tests. */
  void setNotifierDispatcherForTest(PSPipelineNotifierDispatcher dispatcher) {
    this.notifierDispatcher =
        dispatcher != null ? dispatcher : new PSPipelineNotifierDispatcher();
  }

  /**
   * Extension manager lookup for pipeline UDF discovery (#8551, FN-02). Production uses the
   * running server's manager (null in headless test JVMs); tests inject a fake via {@link
   * #setExtensionManagerSupplierForTest}.
   */
  private Supplier<IPSExtensionManager> extensionManagerSupplier =
      () -> PSServer.getExtensionManager(null);

  /** Package-visible for unit tests. */
  void setExtensionManagerSupplierForTest(Supplier<IPSExtensionManager> supplier) {
    this.extensionManagerSupplier =
        supplier != null ? supplier : () -> PSServer.getExtensionManager(null);
  }

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public PipelinesAdaptor() {
    this(
        tok -> PSServerXmlObjectStore.getInstance().getApplicationSummaryObjects(tok, false),
        defaultRuntimeSupplier(),
        PSPipelineIrServiceLocator::getPipelineIrService,
        PipelinesAdaptor::loadApplicationObject,
        null,
        null,
        null,
        null);
  }

  /** Package-visible for unit tests that inject a fake summary source. */
  PipelinesAdaptor(Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader) {
    this(
        summaryLoader,
        defaultRuntimeSupplier(),
        PSPipelineIrServiceLocator::getPipelineIrService,
        PipelinesAdaptor::loadApplicationObject,
        null,
        null,
        null,
        null);
  }

  /**
   * Package-visible for unit tests that inject summary source and/or runtime service without the
   * static locator.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier) {
    this(
        summaryLoader,
        runtimeSupplier,
        PSPipelineIrServiceLocator::getPipelineIrService,
        PipelinesAdaptor::loadApplicationObject,
        null,
        null,
        null,
        null);
  }

  /**
   * Package-visible for unit tests covering IR read with injected IR service and optional classic
   * application loader (no object-store / locator singletons).
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader) {
    this(summaryLoader, runtimeSupplier, irSupplier, applicationLoader, null, null, null, null);
  }

  /**
   * Package-visible for unit tests covering Admin start/stop with injected collaborators (no {@link
   * PSServer} / object-store singletons). Uses production IR loaders.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader) {
    this(
        summaryLoader,
        runtimeSupplier,
        PSPipelineIrServiceLocator::getPipelineIrService,
        PipelinesAdaptor::loadApplicationObject,
        adminChecker,
        lifecycleOps,
        detailLoader,
        null);
  }

  /**
   * Full package-visible constructor for tests that inject IR and Admin lifecycle collaborators.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        null);
  }

  /**
   * Package-visible for unit tests covering Admin validation with injected collaborators (no object
   * store / validator singletons). Uses production IR loaders.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps) {
    this(
        summaryLoader,
        runtimeSupplier,
        PSPipelineIrServiceLocator::getPipelineIrService,
        PipelinesAdaptor::loadApplicationObject,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps);
  }

  /** Canonical constructor; unused collaborators fall back to production locators. */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps,
        null);
  }

  /**
   * Full canonical constructor; unused collaborators fall back to production locators. {@code
   * persistOps} defaults to the object-store lock/save/release path.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps,
      ApplicationPersistOps persistOps) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps,
        persistOps,
        null,
        null);
  }

  /**
   * Full canonical constructor for tests that inject the persist path and the bundle file seam.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps,
      ApplicationPersistOps persistOps,
      ApplicationBundleIo bundleIo) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps,
        persistOps,
        null,
        null,
        bundleIo);
  }

  /**
   * Canonical constructor with datasource-write collaborators. {@code datasourceCatalog} resolves
   * allow-listed JDBC catalog ids (defaults to server.properties); {@code connectionProbe} opens
   * a JDBC connection for the test (defaults to the production datasource manager path). {@code
   * bundleIo} stages/reads auxiliary bundle files (defaults to the object-store / RxDir path).
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps,
      ApplicationPersistOps persistOps,
      Supplier<Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>> datasourceCatalog,
      DatasourceConnectionProbe connectionProbe) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps,
        persistOps,
        datasourceCatalog,
        connectionProbe,
        null);
  }

  /**
   * Full canonical constructor with the auxiliary-file bundle seam. {@code bundleIo} defaults to
   * the object-store / RxDir path when {@code null}.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps,
      ApplicationPersistOps persistOps,
      Supplier<Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>> datasourceCatalog,
      DatasourceConnectionProbe connectionProbe,
      ApplicationBundleIo bundleIo) {
    this(
        summaryLoader,
        runtimeSupplier,
        irSupplier,
        applicationLoader,
        adminChecker,
        lifecycleOps,
        detailLoader,
        validationOps,
        persistOps,
        datasourceCatalog,
        connectionProbe,
        bundleIo,
        null);
  }

  /**
   * Full canonical constructor with the JDBC table-metadata seam. {@code tableMetadataReader}
   * reads columns and unique key sets (primary key plus unique indexes) for an allow-listed
   * datasource table; {@code null} uses the production JDBC {@code DatabaseMetaData} reader.
   */
  PipelinesAdaptor(
      Function<PSSecurityToken, PSApplicationSummary[]> summaryLoader,
      Supplier<IPSPipelineRuntimeService> runtimeSupplier,
      Supplier<IPSPipelineIrService> irSupplier,
      BiFunction<String, PSSecurityToken, PSApplication> applicationLoader,
      BooleanSupplier adminChecker,
      ApplicationLifecycleOps lifecycleOps,
      ApplicationDetailLoader detailLoader,
      ApplicationValidationOps validationOps,
      ApplicationPersistOps persistOps,
      Supplier<Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>> datasourceCatalog,
      DatasourceConnectionProbe connectionProbe,
      ApplicationBundleIo bundleIo,
      TableMetadataReader tableMetadataReader) {
    this.summaryLoader = summaryLoader;
    this.runtimeSupplier =
        runtimeSupplier != null ? runtimeSupplier : defaultRuntimeSupplier();
    this.irSupplier =
        irSupplier != null ? irSupplier : PSPipelineIrServiceLocator::getPipelineIrService;
    this.applicationLoader =
        applicationLoader != null ? applicationLoader : PipelinesAdaptor::loadApplicationObject;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.lifecycleOps = lifecycleOps != null ? lifecycleOps : new DefaultApplicationLifecycleOps();
    this.detailLoader = detailLoader != null ? detailLoader : this::loadDetailFromObjectStore;
    this.validationOps =
        validationOps != null ? validationOps : this::validateApplicationFromObjectStore;
    this.persistOps = persistOps != null ? persistOps : new DefaultApplicationPersistOps();
    this.datasourceCatalog =
        datasourceCatalog != null
            ? datasourceCatalog
            : DatabaseExplorerAdaptor::loadDatasourcesFromServerProperties;
    this.connectionProbe =
        connectionProbe != null ? connectionProbe : PipelinesAdaptor::probeDatasourceConnection;
    this.bundleIo = bundleIo != null ? bundleIo : new DefaultApplicationBundleIo();
    this.tableMetadataReader =
        tableMetadataReader != null
            ? tableMetadataReader
            : this::readTableMetadataFromDatasource;
  }

  /**
   * Auxiliary-file bundle file access for export/import. The production path bridges the classic
   * object store (enumeration) and the RxDir application directory (bytes); unit tests inject an
   * in-memory fake.
   */
  interface ApplicationBundleIo {

    /**
     * Reads every auxiliary file under the application's own root directory.
     *
     * @param appName trusted catalog application name
     * @param appRoot catalog request root (application directory name); blank means design-only
     * @param tok current security token (callers already enforced Admin + catalog visibility)
     * @return app-root-relative {@code /}-separated path to bytes (zip order), never {@code null}
     */
    Map<String, byte[]> readBundleFiles(String appName, String appRoot, PSSecurityToken tok)
        throws Exception;

    /**
     * True when the application's root directory already exists on disk. The import path treats
     * an existing directory as a 409: staging must never write into (or roll back) a directory
     * it did not create.
     */
    boolean directoryExists(String requestRoot) throws Exception;

    /**
     * Pre-stages bundled auxiliary files under the fresh application's root directory (created
     * when absent) so the classic save that follows resolves them. The directory must not
     * already exist (callers check {@link #directoryExists} first); a race loser fails with
     * {@link java.nio.file.FileAlreadyExistsException}. Files are created, never overwritten.
     *
     * @param requestRoot application directory name, must be non-blank when files are present
     * @param files app-root-relative {@code /}-separated path to bytes
     * @return handle that removes exactly the staged files (never throws)
     */
    StagedBundleFiles stageBundleFiles(String requestRoot, Map<String, byte[]> files)
        throws Exception;
  }

  /** Enumerates auxiliary files for bundle export (object-store bridge, injectable). */
  interface BundleObjectStore {

    /** Lists files relative to the application's own root directory. */
    Iterator<File> listFiles(String appName) throws Exception;
  }

  /** Handle for staged bundle files; rollback removes exactly what staging wrote. */
  interface StagedBundleFiles {

    /** Removes the staged files and prunes directories staging created. Never throws. */
    void rollback();
  }

  /**
   * JDBC connection probe for a CMS datasource name.
   *
   * @return {@code null} when a JDBC connection opens; otherwise a short named failure reason
   *     (never a JDBC URL or credentials)
   */
  interface DatasourceConnectionProbe {
    String probe(String cmsDatasourceName);
  }

  /**
   * Columns plus unique key column sets (primary key and unique indexes) for one allow-listed
   * datasource table. Used by mapper Guess (live backend column derivation), create-from-table,
   * and updater key-column unique-index validation (BDT-06/UPD-03).
   */
  record TableMetadata(List<String> columns, List<List<String>> uniqueKeys) {}

  /** Reads live JDBC table metadata for an allow-listed datasource (injectable for tests). */
  interface TableMetadataReader {

    /**
     * @param datasourceId allow-listed catalog id
     * @param table physical table or view name
     * @param schema optional schema; {@code null} uses the datasource origin
     * @return metadata, or {@code null} when the table does not exist
     */
    TableMetadata read(String datasourceId, String table, String schema);
  }

  /**
   * Production JDBC metadata reader: resolves the allow-listed datasource connection, then reads
   * columns, primary-key columns, and unique-index column sets ({@code DatabaseMetaData}).
   */
  private TableMetadata readTableMetadataFromDatasource(
      String datasourceId, String table, String schema) {
    DatabaseExplorerAdaptor.ConfiguredDatasource configured =
        datasourceCatalog.get().get(datasourceId);
    if (configured == null) {
      return null;
    }
    IPSConnectionInfo info =
        configured.repository() ? null : new PSConnectionInfo(configured.cmsDatasourceName());
    try (Connection conn = PSConnectionHelper.getDbConnection(info)) {
      if (conn == null) {
        return null;
      }
      PSConnectionDetail detail = PSConnectionHelper.getConnectionDetail(info);
      String catalogName =
          detail != null && StringUtils.isNotBlank(detail.getDatabase())
              ? detail.getDatabase()
              : null;
      String effectiveSchema =
          schema != null && !schema.isBlank()
              ? schema
              : detail != null && StringUtils.isNotBlank(detail.getOrigin())
                  ? detail.getOrigin()
                  : null;
      return readTableMetadataFromConnection(conn, catalogName, effectiveSchema, table);
    } catch (SQLException | NamingException | RuntimeException e) {
      log.debug("Pipeline table metadata read failed: {}", e.toString());
      throw new WebApplicationException(
          "Unable to read JDBC metadata for table " + table, 400);
    }
  }

  /**
   * Read columns and unique key sets for one table from an open connection. Returns {@code null}
   * when the table is unknown. Unique key sets combine the primary key with every unique index;
   * drivers that reject index metadata for views yield empty key sets rather than failing.
   */
  static TableMetadata readTableMetadataFromConnection(
      Connection conn, String catalogName, String schema, String table) throws SQLException {
    DatabaseExplorerTable resolved =
        DatabaseExplorerAdaptor.resolveTable(conn, catalogName, schema, table);
    if (resolved == null) {
      return null;
    }
    String effectiveSchema = firstNonBlank(resolved.getSchema(), schema);
    String canonicalName = resolved.getName();
    List<DatabaseExplorerColumn> cols =
        DatabaseExplorerAdaptor.listColumnsFromMeta(
            conn, catalogName, effectiveSchema, canonicalName);
    if (cols == null) {
      return null;
    }
    List<String> columns = columnNames(cols);
    DatabaseMetaData meta = conn.getMetaData();
    List<List<String>> uniqueKeys = new ArrayList<>();
    addUniqueKeyIfPresent(
        uniqueKeys,
        readPrimaryKeyColumns(meta, catalogName, effectiveSchema, canonicalName));
    for (List<String> indexKey :
        readUniqueIndexColumns(meta, catalogName, effectiveSchema, canonicalName)) {
      addUniqueKeyIfPresent(uniqueKeys, indexKey);
    }
    return new TableMetadata(columns, uniqueKeys);
  }

  private static String firstNonBlank(String preferred, String fallback) {
    if (StringUtils.isNotBlank(preferred)) {
      return preferred.trim();
    }
    return StringUtils.isNotBlank(fallback) ? fallback.trim() : null;
  }

  private static List<String> columnNames(List<DatabaseExplorerColumn> cols) {
    List<String> out = new ArrayList<>();
    for (DatabaseExplorerColumn c : cols) {
      if (c != null && StringUtils.isNotBlank(c.getName())) {
        out.add(c.getName().trim());
      }
    }
    return out;
  }

  private static List<String> readPrimaryKeyColumns(
      DatabaseMetaData meta, String catalogName, String schema, String table) {
    Map<Integer, String> ordered = new TreeMap<>();
    try (ResultSet rs = meta.getPrimaryKeys(catalogName, schema, table)) {
      while (rs != null && rs.next()) {
        String col = rs.getString("COLUMN_NAME");
        if (StringUtils.isNotBlank(col)) {
          ordered.put((int) rs.getShort("KEY_SEQ"), col.trim());
        }
      }
    } catch (SQLException e) {
      log.debug("Primary-key metadata unavailable for {}: {}", table, e.toString());
    }
    return new ArrayList<>(ordered.values());
  }

  private static List<List<String>> readUniqueIndexColumns(
      DatabaseMetaData meta, String catalogName, String schema, String table) {
    Map<String, List<String>> byIndex = new LinkedHashMap<>();
    try (ResultSet rs = meta.getIndexInfo(catalogName, schema, table, true, false)) {
      while (rs != null && rs.next()) {
        collectUniqueIndexColumn(byIndex, rs);
      }
    } catch (SQLException e) {
      log.debug("Unique-index metadata unavailable for {}: {}", table, e.toString());
    }
    List<List<String>> out = new ArrayList<>();
    for (List<String> key : byIndex.values()) {
      if (!key.isEmpty()) {
        out.add(key);
      }
    }
    return out;
  }

  private static void collectUniqueIndexColumn(
      Map<String, List<String>> byIndex, ResultSet rs) throws SQLException {
    String indexName = rs.getString("INDEX_NAME");
    String col = rs.getString("COLUMN_NAME");
    if (StringUtils.isBlank(indexName) || StringUtils.isBlank(col)) {
      return;
    }
    // Table-statistics rows have a null index name (already skipped); NON_UNIQUE
    // rows are plain indexes, not uniqueness constraints.
    if (rs.getBoolean("NON_UNIQUE")) {
      return;
    }
    byIndex.computeIfAbsent(indexName.trim(), k -> new ArrayList<>()).add(col.trim());
  }

  private static void addUniqueKeyIfPresent(List<List<String>> keys, List<String> candidate) {
    if (candidate == null || candidate.isEmpty()) {
      return;
    }
    if (!containsCaseInsensitiveKeySet(keys, candidate)) {
      keys.add(candidate);
    }
  }

  private static boolean containsCaseInsensitiveKeySet(
      List<List<String>> keys, List<String> candidate) {
    Set<String> want = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
    want.addAll(candidate);
    for (List<String> existing : keys) {
      Set<String> have = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
      have.addAll(existing);
      if (have.equals(want)) {
        return true;
      }
    }
    return false;
  }

  private static PSApplication loadApplicationObject(String name, PSSecurityToken tok) {
    try {
      // fixupCeFields=false: IR import only; avoid CE field rewrite cost
      return PSServerXmlObjectStore.getInstance().getApplicationObject(name, tok, false);
    } catch (PSNotFoundException | PSAuthorizationException e) {
      return null;
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException("Failed to load application for pipeline IR", e);
    }
  }

  @Override
  public List<ApplicationSummary> listApplications(
      URI baseUri, String nameFilter, int limit, int offset) {
    // baseUri reserved for HATEOAS link building (interface contract)
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for application catalog");
    }
    PSSecurityToken tok = req.getSecurityToken();
    PSApplicationSummary[] sums = summaryLoader.apply(tok);
    return mapFilterSortLimit(sums, nameFilter, limit, offset);
  }

  @Override
  public ApplicationDetail getApplication(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for application detail");
    }
    PSSecurityToken tok = req.getSecurityToken();
    // Resolve only against the object-store catalog so the name passed to
    // getApplicationObject is never the raw path param (java/path-injection).
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    return detailLoader.load(name, tok);
  }

  @Override
  public PipelineIrDocument getPipelineIr(URI baseUri, String idOrName) {
    // baseUri reserved for HATEOAS link building (interface contract)
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline IR");
    }
    PSSecurityToken tok = req.getSecurityToken();
    // Resolve only against the object-store catalog so the name passed to IR loaders
    // is never the raw path param (java/path-injection).
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      Optional<PipelineIrDocument> nativeIr = irSupplier.get().load(name);
      if (nativeIr.isPresent()) {
        return nativeIr.get();
      }
      PSApplication app = applicationLoader.apply(name, tok);
      if (app == null) {
        return null;
      }
      // Classic import is read-only for this endpoint — do not save native IR.
      return irSupplier.get().importClassicApplication(app);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to load pipeline IR";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline IR not found", 404);
      }
      // Import/decode failures are client-visible validation problems; no path echo.
      throw new WebApplicationException(msg, 400);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.warn("Unexpected failure loading pipeline IR for {}", name, e);
      throw e;
    }
  }

  @Override
  public Map<String, Object> getOpenApi(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    PipelineIrDocument ir = getPipelineIr(baseUri, resolved.name);
    if (ir == null) {
      return null;
    }
    if (ir.getApp() != null && StringUtils.isBlank(ir.getApp().getName())) {
      ir.getApp().setName(resolved.name);
    }
    return PipelineOpenApiGenerator.toSpec(ir);
  }

  @Override
  public PipelineOpenApiPublishResult publishOpenApi(URI baseUri, String idOrName, String format) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    String normalizedFormat;
    try {
      normalizedFormat = PipelineOpenApiGenerator.normalizeFormat(format);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "OpenAPI format must be yaml or json", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    PipelineIrDocument ir = getPipelineIr(baseUri, resolved.name);
    if (ir == null) {
      return null;
    }
    if (ir.getApp() != null && StringUtils.isBlank(ir.getApp().getName())) {
      ir.getApp().setName(resolved.name);
    }
    Map<String, Object> spec = PipelineOpenApiGenerator.toSpec(ir);
    boolean json = PipelineOpenApiGenerator.FORMAT_JSON.equals(normalizedFormat);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7496,
    // same FP class as #7495/#6759) — file names, never filesystem joins; the
    // directory join below uses Path.resolve.
    String fileName = json ? "openapi.json" : "openapi.yaml";
    String body = serializeOpenApiSnapshot(spec, json);
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    writeOpenApiSnapshot(resolved.name, fileName, bytes);
    PipelineOpenApiPublishResult out = new PipelineOpenApiPublishResult();
    out.setAppName(resolved.name);
    out.setFileName(fileName);
    out.setFormat(normalizedFormat);
    out.setResourceCount(
        ir.getResources() != null
            ? (int) ir.getResources().stream().filter(Objects::nonNull).count()
            : 0);
    out.setSizeBytes(bytes.length);
    return out;
  }

  /** Serialize the generated OpenAPI graph to YAML or pretty-printed JSON text. */
  private static String serializeOpenApiSnapshot(Map<String, Object> spec, boolean json) {
    try {
      return json
          ? new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(spec)
          : PipelineOpenApiGenerator.toYaml(spec);
    } catch (Exception e) {
      throw new WebApplicationException("Failed to serialize OpenAPI snapshot", 500);
    }
  }

  /**
   * Write snapshot bytes to {@code <storeRoot>/<app>/<fileName>} via temp + move. Fail-closed
   * when the IR service is not file-backed or the write fails; never echoes file content.
   */
  private void writeOpenApiSnapshot(String appName, String fileName, byte[] bytes) {
    IPSPipelineIrService irService = irSupplier.get();
    Path baseDir = irService != null ? irService.getStoreBaseDir() : null;
    if (baseDir == null) {
      throw new WebApplicationException(
          "Pipeline IR store is not file-backed; cannot publish OpenAPI snapshot", 500);
    }
    // appName is safe-name validated by the caller; startsWith is defense in depth.
    Path appDir = baseDir.resolve(appName).normalize();
    if (!appDir.startsWith(baseDir)) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    try {
      Files.createDirectories(appDir);
      Path target = appDir.resolve(fileName);
      // Unique temp file per request: concurrent publishes for the same app/format
      // must not share one scratch path (crossed bytes / second-move 500).
      Path tmp = Files.createTempFile(appDir, fileName + "-", ".tmp");
      try {
        Files.write(tmp, bytes);
        try {
          Files.move(
              tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException atomicFailed) {
          Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        }
      } catch (IOException e) {
        try {
          Files.deleteIfExists(tmp);
        } catch (IOException cleanupFailed) {
          log.warn(
              "Unable to delete OpenAPI publish scratch file for {}", appName, cleanupFailed);
        }
        throw e;
      }
    } catch (IOException e) {
      throw new WebApplicationException(
          "Failed to publish OpenAPI snapshot for " + appName, 500);
    }
  }

  @Override
  public PipelineExecuteResult execute(
      URI baseUri, String appName, String resourceName, PipelineExecuteRequest request) {
    // baseUri reserved for HATEOAS link building (interface contract)
    if (StringUtils.isBlank(appName) || !isSafeApplicationName(appName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    if (StringUtils.isBlank(resourceName) || !isSafeResourceName(resourceName.trim())) {
      throw new WebApplicationException("Invalid pipeline resource name", 400);
    }
    String safeApp = appName.trim();
    String safeResource = resourceName.trim();
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    populateTrustedContext(req);
    enforceActiveGate(safeApp);
    try {
      return runtimeSupplier.get().execute(safeApp, safeResource, req);
    } catch (PSPipelineIrException e) {
      throw toExecuteFailure(e, "Pipeline execute failed");
    }
  }

  /**
   * Map a runtime/security failure to the contract HTTP status: 404 not found, 503 fail-closed
   * activation gate, 403 fail-closed ACL/transport gate, otherwise 400 planner/validation.
   */
  private WebApplicationException toExecuteFailure(PSPipelineIrException e, String fallback) {
    String msg = e.getMessage() != null ? e.getMessage() : fallback;
    // Generic 404 bodies: do not echo raw path params (name probing).
    if (isNotFoundMessage(msg)) {
      return new WebApplicationException("Pipeline application or resource not found", 404);
    }
    int status = executionFailureStatus(msg);
    if (status != 400) {
      return new WebApplicationException(msg, status);
    }
    // Planner/validation failures are client errors; keep message (no path echo).
    return new WebApplicationException(msg, 400);
  }

  /** Stable status mapping for the fail-closed activation/security gate messages. */
  static int executionFailureStatus(String message) {
    if (message == null) {
      return 400;
    }
    String m = message.toLowerCase(Locale.ROOT);
    if (m.contains("application is disabled")
        || m.contains("application is not active")
        || m.contains("application is stopped")) {
      return 503;
    }
    if (m.contains("permission denied")
        || m.contains("not authorized")
        || m.contains("secure transport required")
        || m.contains("key strength is insufficient")) {
      return 403;
    }
    return 400;
  }

  /**
   * Fail-closed APP-06 activation gate for catalog-known classic applications: disabled or
   * stopped applications answer 503 on execute / test invoke. Native-only IR apps (not in the
   * catalog) are gated by {@code PipelineAppMeta.enabled} in the runtime service.
   */
  private void enforceActiveGate(String safeApp) {
    PSRequest psReq;
    try {
      psReq = PSSecurityFilter.getCurrentRequest();
    } catch (RuntimeException e) {
      throw new WebApplicationException(
          PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, Response.Status.SERVICE_UNAVAILABLE);
    }
    if (psReq == null) {
      return;
    }
    try {
      PSSecurityToken tok = psReq.getSecurityToken();
      PSApplicationSummary[] sums = summaryLoader.apply(tok);
      PSApplicationSummary summary = findSummaryByName(safeApp, sums);
      if (summary != null) {
        if (!summary.isEnabled()) {
          throw new WebApplicationException(
              PSPipelineRuntimeService.ERR_APP_DISABLED, Response.Status.SERVICE_UNAVAILABLE);
        }
        if (!lifecycleOps.isActive(summary.getName())) {
          throw new WebApplicationException(
              PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, Response.Status.SERVICE_UNAVAILABLE);
        }
        return;
      }
      // Non-admin callers (or hidden apps) are omitted from the design catalog. Resolve the gate
      // without design-read visibility: active apps pass; stopped classic apps fail closed; unknown
      // apps fall through to the runtime 404 and native-only IR apps rely on the runtime IR
      // enabled gate.
      if (lifecycleOps.isActive(safeApp)) {
        return;
      }
      if (!hasNativeIr(safeApp)) {
        return;
      }
      if (lifecycleOps.isDefined(safeApp)) {
        throw new WebApplicationException(
            PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, Response.Status.SERVICE_UNAVAILABLE);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.warn(
          "Unable to resolve application activation gate for {}: {}",
          safeApp,
          e.getMessage());
      throw new WebApplicationException(
          PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, Response.Status.SERVICE_UNAVAILABLE);
    }
  }

  private boolean hasNativeIr(String safeApp) {
    IPSPipelineIrService ir = irSupplier.get();
    if (ir == null) {
      return false;
    }
    try {
      return ir.load(safeApp).isPresent();
    } catch (PSPipelineIrException e) {
      log.warn("Unable to check native IR existence for {}: {}", safeApp, e.getMessage());
      return false;
    }
  }

  @Override
  public PipelineTestInvokeResult testInvoke(
      URI baseUri, String appName, String resourceName, PipelineTestInvokeRequest request) {
    // baseUri builds the trace link; validation mirrors execute (no path echo on errors).
    String safeApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    PipelineTestInvokeRequest req = request != null ? request : new PipelineTestInvokeRequest();
    IPSPipelineRuntimeService runtime = runtimeSupplier.get();
    enforceActiveGate(safeApp);
    // Load once and execute the same snapshot: the confirm gate and the runtime must see the
    // same resource (Codex P1: a reload between gate and execute could run an UPDATE the gate
    // never approved). Load failures fail closed here — never fall through to execute.
    PipelineIrDocument doc = loadNativeDocForTest(safeApp);
    PipelineResourceIr resource = doc.findResource(safeResource);
    if (resource == null) {
      throw new WebApplicationException("Pipeline application or resource not found", 404);
    }
    requireExplicitConfirmForTestInvoke(doc, resource, req);
    PipelineExecuteRequest exec = toTestInvokeExecuteRequest(req);
    try {
      PipelineExecuteResult result = runtime.execute(doc, resource, exec);
      PipelineTestInvokeResult out = new PipelineTestInvokeResult();
      out.setResult(result);
      if (isCurrentUserAdmin()) {
        out.setTrace(runtime.getLastTrace(safeApp));
      }
      out.setTraceUri(testInvokeTraceUri(baseUri, safeApp));
      return out;
    } catch (PSPipelineIrException e) {
      throw toExecuteFailure(e, "Pipeline test invoke failed");
    }
  }

  /**
   * Test invoke is read-only unless the caller passes {@code confirm=true}: update-kind resources
   * and resources/apps with webhooks, lifecycle hooks, or a configured notifier fail closed with
   * 400 in this fixed order.
   */
  private static void requireExplicitConfirmForTestInvoke(
      PipelineIrDocument doc, PipelineResourceIr resource, PipelineTestInvokeRequest req) {
    if (PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())
        && !Boolean.TRUE.equals(req.getConfirm())) {
      throw new WebApplicationException(
          "Test invoke on an update-kind resource requires explicit confirm=true;"
              + " without it test invoke is read-only and nothing executes",
          400);
    }
    if (!Boolean.TRUE.equals(req.getConfirm()) && hasConfiguredWebhooks(resource)) {
      throw new WebApplicationException(
          "Test invoke on a resource with webhook hooks requires explicit confirm=true;"
              + " without it test invoke is read-only and webhooks never fire",
          400);
    }
    if (!Boolean.TRUE.equals(req.getConfirm()) && hasConfiguredHooks(resource)) {
      throw new WebApplicationException(
          "Test invoke on a resource with lifecycle hooks requires explicit confirm=true;"
              + " without it test invoke is read-only and hooks never run",
          400);
    }
    if (!Boolean.TRUE.equals(req.getConfirm()) && hasConfiguredNotifier(doc)) {
      throw new WebApplicationException(
          "Test invoke on an application with a configured notifier requires explicit confirm=true;"
              + " without it test invoke is read-only and no notification is sent",
          400);
    }
  }

  /** Maps a test-invoke body to the runtime execute request and stamps trusted context. */
  private PipelineExecuteRequest toTestInvokeExecuteRequest(PipelineTestInvokeRequest req) {
    PipelineExecuteRequest exec = new PipelineExecuteRequest();
    exec.setParams(req.getParams());
    exec.setRows(req.getRows());
    exec.setOperation(req.getOperation());
    exec.setKeyColumns(req.getKeyColumns());
    exec.setPage(req.getPage());
    exec.setPageSize(req.getPageSize());
    populateTrustedContext(exec);
    return exec;
  }

  /**
   * Populate the server-trusted request context (#8351, VAL-03..VAL-05) on an execute request.
   * The four context maps are <strong>always overwritten</strong> from the authenticated session
   * and the live servlet request — any client-supplied {@code userContext}/{@code headers}/
   * {@code cookies}/{@code cmsItemStatus} body fields are discarded, so a caller cannot spoof a
   * USER_CONTEXT/HEADER/COOKIE/CMS_ITEM_STATUS binding. Failures degrade to empty maps (the
   * planner/evaluator then apply their missing-value rules); context building never fails execute.
   * Credential headers ({@code Authorization}, {@code Cookie}, ...) are excluded from headers.
   */
  void populateTrustedContext(PipelineExecuteRequest req) {
    if (req == null) {
      return;
    }
    req.setUserContext(new LinkedHashMap<>());
    req.setHeaders(new LinkedHashMap<>());
    req.setCookies(new LinkedHashMap<>());
    req.setCmsItemStatus(new LinkedHashMap<>());
    // APP-09: transport trust is always derived from the live request, never the wire body.
    req.setSecureTransport(Boolean.FALSE);
    req.setTlsKeyBits(null);
    PSRequest psReq = null;
    try {
      psReq = PSSecurityFilter.getCurrentRequest();
    } catch (RuntimeException e) {
      log.debug("No current PSRequest while building trusted pipeline context: {}", e.getMessage());
    }
    applyTrustedUserContext(req);
    applyTrustedServletContext(req, psReq);
    applyTrustedCmsItemStatus(req, psReq);
  }

  /** VAL-04: authenticated user context from the user service. */
  private void applyTrustedUserContext(PipelineExecuteRequest req) {
    try {
      if (userService != null) {
        PSCurrentUser current = userService.getCurrentUser();
        if (current != null) {
          req.setUserContext(trustedUserContext(current));
        }
      }
    } catch (Exception e) {
      log.warn("Unable to resolve trusted user context for pipeline execute: {}", e.getMessage());
    }
  }

  /** VAL-03: headers + cookies from the live servlet request. */
  private void applyTrustedServletContext(PipelineExecuteRequest req, PSRequest psReq) {
    try {
      HttpServletRequest servletReq = psReq != null ? psReq.getServletRequest() : null;
      if (servletReq != null) {
        req.setHeaders(trustedHeaders(servletReq));
        req.setCookies(trustedCookies(servletReq));
        req.setSecureTransport(servletReq.isSecure());
        req.setTlsKeyBits(resolveTlsKeyBits(psReq, servletReq));
      }
    } catch (RuntimeException e) {
      log.warn("Unable to resolve trusted header/cookie context: {}", e.getMessage());
    }
  }

  /** VAL-05: CMS item status for the sys_contentid in scope (servlet param wins, then body params). */
  private void applyTrustedCmsItemStatus(PipelineExecuteRequest req, PSRequest psReq) {
    try {
      String contentId = psReq != null ? psReq.getParameter(IPSHtmlParameters.SYS_CONTENTID) : null;
      if (StringUtils.isBlank(contentId) && req.getParams() != null) {
        Object fromParams = firstParam(req.getParams(), IPSHtmlParameters.SYS_CONTENTID, "contentid");
        contentId = fromParams != null ? String.valueOf(fromParams) : null;
      }
      if (psReq != null && StringUtils.isNotBlank(contentId)) {
        req.setCmsItemStatus(trustedCmsItemStatus(psReq, contentId.trim()));
      }
    } catch (RuntimeException e) {
      log.warn("Unable to resolve trusted CMS item status context: {}", e.getMessage());
    }
  }

  /**
   * Server-trusted TLS key size in bits from the servlet request attribute or the classic
   * {@code HTTPS_KEYSIZE} CGI variable; {@code null} when unknown (callers enforce fail-closed).
   */
  static Integer resolveTlsKeyBits(PSRequest psReq, HttpServletRequest servletReq) {
    Object attr = null;
    if (servletReq != null) {
      attr = servletReq.getAttribute("jakarta.servlet.request.key_size");
      if (attr == null) {
        attr = servletReq.getAttribute("javax.servlet.request.key_size");
      }
    }
    Integer fromAttr = parseKeyBits(attr);
    if (fromAttr != null) {
      return fromAttr;
    }
    if (psReq != null) {
      try {
        String cgi = psReq.getCgiVariable(IPSCgiVariables.CGI_HTTPS_KEYSIZE, "");
        return parseKeyBits(cgi);
      } catch (RuntimeException e) {
        return null;
      }
    }
    return null;
  }

  private static Integer parseKeyBits(Object value) {
    if (value instanceof Number n) {
      return n.intValue();
    }
    if (value instanceof String s && StringUtils.isNotBlank(s.trim())) {
      try {
        return Integer.parseInt(s.trim());
      } catch (NumberFormatException e) {
        return null;
      }
    }
    return null;
  }

  /** Pure user-context projection (unit-testable): canonical keys plus classic {@code user/name} aliases. */
  static Map<String, Object> trustedUserContext(PSCurrentUser current) {
    Map<String, Object> out = new LinkedHashMap<>();
    if (current == null) {
      return out;
    }
    List<String> roles =
        current.getRoles() != null ? new ArrayList<>(current.getRoles()) : new ArrayList<>();
    out.put("name", current.getName());
    out.put("user/name", current.getName());
    out.put("email", current.getEmail());
    out.put("roles", roles);
    out.put("roles/rolename", roles);
    out.put("admin", current.isAdminUser());
    out.put("designer", current.isDesignerUser());
    out.put("accessibility", current.isAccessibilityUser());
    out.put("currentCommunity", current.getCurrentCommunity());
    out.put(
        "communities",
        current.getCommunities() != null
            ? new ArrayList<>(current.getCommunities())
            : new ArrayList<>());
    out.put(
        "providerType",
        current.getProviderType() != null ? String.valueOf(current.getProviderType()) : null);
    out.values().removeIf(java.util.Objects::isNull);
    return out;
  }

  /** Headers minus credential-bearing ones; first value per name (servlet {@code getHeader}). */
  static Map<String, Object> trustedHeaders(HttpServletRequest servletReq) {
    Map<String, Object> out = new LinkedHashMap<>();
    Enumeration<String> names = servletReq.getHeaderNames();
    if (names == null) {
      return out;
    }
    while (names.hasMoreElements()) {
      String name = names.nextElement();
      if (name == null) {
        continue;
      }
      String lower = name.toLowerCase(Locale.ROOT);
      if (lower.equals("authorization")
          || lower.equals("cookie")
          || lower.equals("set-cookie")
          || lower.equals("proxy-authorization")) {
        continue;
      }
      String value = servletReq.getHeader(name);
      if (value != null) {
        out.put(name, value);
      }
    }
    return out;
  }

  static Map<String, Object> trustedCookies(HttpServletRequest servletReq) {
    Map<String, Object> out = new LinkedHashMap<>();
    Cookie[] cookies = servletReq.getCookies();
    if (cookies != null) {
      for (Cookie cookie : cookies) {
        if (cookie != null && cookie.getName() != null) {
          out.put(cookie.getName(), cookie.getValue());
        }
      }
    }
    return out;
  }

  /**
   * CMS item status via the classic {@code sys_psxObjectSupport/getContentItemStatus} internal
   * request (same lookup {@code PSContentItemStatusExtractor} performs), flattened to {@code
   * TABLE.COLUMN} keys. Any failure yields an empty map.
   */
  static Map<String, Object> trustedCmsItemStatus(PSRequest psReq, String contentId) {
    Map<String, Object> out = new LinkedHashMap<>();
    try {
      Document cached = psReq.getContentItemStatus(contentId);
      Document doc = cached;
      if (doc == null) {
        Map<String, Object> params = new HashMap<>();
        params.put(IPSHtmlParameters.SYS_CONTENTID, contentId);
        PSInternalRequest internal =
            PSServer.getInternalRequest(
                "sys_psxObjectSupport/getContentItemStatus", psReq, params, false);
        if (internal != null) {
          doc = internal.getResultDoc();
          if (doc != null) {
            psReq.setContentItemStatus(contentId, doc);
          }
        }
      }
      if (doc != null) {
        out.putAll(cmsItemStatusFromDocument(doc));
      }
    } catch (Exception e) {
      log.warn("Unable to load CMS item status for pipeline context: {}", e.getMessage());
    }
    return out;
  }

  /** Flatten a {@code sys_ContentItemStatus} document (table elements with column attributes). */
  static Map<String, Object> cmsItemStatusFromDocument(Document doc) {
    Map<String, Object> out = new LinkedHashMap<>();
    if (doc == null || doc.getDocumentElement() == null) {
      return out;
    }
    NodeList tables = doc.getDocumentElement().getChildNodes();
    for (int i = 0; i < tables.getLength(); i++) {
      if (!(tables.item(i) instanceof Element tableElem)) {
        continue;
      }
      String table = tableElem.getTagName().toUpperCase(Locale.ROOT);
      NamedNodeMap attrs = tableElem.getAttributes();
      for (int a = 0; a < attrs.getLength(); a++) {
        org.w3c.dom.Attr attr = (org.w3c.dom.Attr) attrs.item(a);
        out.put(table + "." + attr.getName().toUpperCase(Locale.ROOT), attr.getValue());
      }
    }
    return out;
  }

  private static Object firstParam(Map<String, Object> params, String... names) {
    for (String name : names) {
      if (params.containsKey(name) && params.get(name) != null) {
        return params.get(name);
      }
      for (Map.Entry<String, Object> e : params.entrySet()) {
        if (e.getKey() != null && e.getKey().equalsIgnoreCase(name) && e.getValue() != null) {
          return e.getValue();
        }
      }
    }
    return null;
  }

  /**
   * True when the resource would fire an outbound webhook POST on execute — exactly the invoker's
   * fire condition ({@code PipelineWebhookHooksIr#isPresent}: a non-blank pre or post URL).
   * Unconfirmed test-invokes must never trigger them.
   */
  private static boolean hasConfiguredWebhooks(PipelineResourceIr resource) {
    return resource != null
        && resource.getWebhookHooks() != null
        && resource.getWebhookHooks().isPresent();
  }

  /**
   * True when the application would actually dispatch mail on execute — a notifier with a mail
   * server and at least one send-enabled valid recipient, exactly the runtime dispatcher's send
   * condition (#8550). Unconfirmed test-invokes must never send real notifications.
   */
  private static boolean hasConfiguredNotifier(PipelineIrDocument doc) {
    if (doc == null || doc.getApp() == null || doc.getApp().getNotifier() == null) {
      return false;
    }
    PipelineNotifierIr notifier = doc.getApp().getNotifier();
    return notifier.getServer() != null
        && !notifier.getServer().isBlank()
        && !PSPipelineNotifierDispatcher.enabledRecipients(notifier).isEmpty();
  }

  /** True when the resource has ordered pre/post lifecycle hooks (Java exits) configured. */
  private static boolean hasConfiguredHooks(PipelineResourceIr resource) {
    return resource != null
        && resource.getHooks() != null
        && resource.getHooks().isPresent();
  }

  /**
   * Load the native IR document for the test-invoke gate. Absent documents and load failures
   * fail closed (404/400) — the gate and the execute that follows share this snapshot.
   */
  private PipelineIrDocument loadNativeDocForTest(String safeApp) {
    final Optional<PipelineIrDocument> loaded;
    try {
      loaded = irSupplier.get().load(safeApp);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Pipeline test invoke failed";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
    if (loaded.isEmpty()) {
      throw new WebApplicationException("Pipeline application or resource not found", 404);
    }
    return loaded.get();
  }

  /**
   * Trace link for the test-invoke response viewer. Root-relative ({@code
   * /Rhythmyx/services/pipelines/{app}/lastTrace}) so it survives proxies and Docker
   * port-mappings that an absolute base URI would misstate (the cell serves the host port
   * while the container base URI names the internal one). The app name is safe-name
   * validated but may still contain URI-special characters (spaces, {@code #}), so it is
   * encoded as a single path segment — otherwise the browser would treat the tail as a
   * fragment. A missing base URI degrades to the services-relative link.
   */
  static String testInvokeTraceUri(URI baseUri, String safeApp) {
    String segment =
        URLEncoder.encode(safeApp, StandardCharsets.UTF_8).replace("+", "%20");
    String link = "pipelines/" + segment + "/lastTrace";
    if (baseUri == null || baseUri.getPath() == null) {
      return link;
    }
    String basePath = baseUri.getPath();
    if (!basePath.endsWith("/")) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7495,
      // same FP class as #6759/#6525) — URI path separator per RFC 3986, never a
      // filesystem join; byte-identical on all platforms by protocol.
      basePath = basePath + "/";
    }
    return basePath + link;
  }

  @Override
  public PipelineHttpBackendTank putHttpBackendTank(
      URI baseUri, String appName, String resourceName, PipelineHttpBackendTank tank) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    requireValidHttpTankBody(tank);
    String method = requireValidHttpTankMethod(tank);
    Map<String, String> headers = requireValidHttpHeaders(tank.getHttpHeaders());
    Map<String, String> params = requireValidHttpParams(tank.getHttpParams());
    String responsePath = requireValidResponsePath(tank.getResponsePath());
    PSSecurityToken tok = currentHttpTankToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateQueryResource(doc, safeResource);
      // Method/kind coupling (parent #1690): a write method is the caller's explicit declaration
      // of update intent, so a scaffolded QUERY resource is promoted to UPDATE (same rule as
      // saving the updater policy). GET on an UPDATE resource fails closed instead of silently
      // keeping a read method the runtime refuses to mutate with.
      applyHttpMethodKindCoupling(resource, method);
      attachHttpBackendTank(resource, tank.getUrl().trim(), method, headers, params, responsePath);
      ir.save(doc);
      return toHttpBackendTankResponse(resource.getStages().getBackendTank());
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist HTTP backend tank";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /**
   * Guard: the HTTP backend tank body, adapter type, and loopback URL must all be valid before
   * anything is persisted. Order matches the REST errors (body, adapterType, URL).
   */
  static void requireValidHttpTankBody(PipelineHttpBackendTank tank) {
    if (tank == null) {
      throw new WebApplicationException("HTTP backend tank body is required", 400);
    }
    if (!PSPipelineHttpAdapter.isHttpAdapterType(tank.getAdapterType())) {
      throw new WebApplicationException(
          "adapterType must be HTTP (loopback / local fixture datasource)", 400);
    }
    try {
      PSPipelineHttpUrl.requireSafe(tank.getUrl());
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid HTTP datasource URL", 400);
    }
  }

  /** Guard: normalize the HTTP tank method and fail closed with 400 when unsupported. */
  static String requireValidHttpTankMethod(PipelineHttpBackendTank tank) {
    String method = normalizeHttpTankMethod(tank.getHttpMethod());
    if (method == null) {
      throw new WebApplicationException(
          "httpMethod must be GET, POST, PUT, PATCH, or DELETE (HTTP datasource)", 400);
    }
    return method;
  }

  /** Guard: HTTP backend tank persist requires a current request security token. */
  private static PSSecurityToken currentHttpTankToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline HTTP backend persist");
    }
    return req.getSecurityToken();
  }

  /** Attaches the HTTP backend tank stage (plus identity mapper) to the resource. */
  private static void attachHttpBackendTank(
      PipelineResourceIr resource,
      String url,
      String method,
      Map<String, String> headers,
      Map<String, String> params,
      String responsePath) {
    PipelineStagesIr stages =
        resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
    BackendTankStageIr backend =
        stages.getBackendTank() != null ? stages.getBackendTank() : new BackendTankStageIr();
    backend.setPresent(true);
    backend.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    backend.setUrl(url);
    backend.setHttpMethod(method);
    backend.setHttpHeaders(headers);
    backend.setHttpParams(params);
    backend.setResponsePath(responsePath);
    stages.setBackendTank(backend);
    ensureHttpIdentityMapper(stages);
    resource.setStages(stages);
  }

  /** Convert a persisted IR HTTP backend tank stage back to the REST echo shape. */
  static PipelineHttpBackendTank toHttpBackendTankResponse(BackendTankStageIr backend) {
    PipelineHttpBackendTank saved = new PipelineHttpBackendTank();
    saved.setAdapterType(backend.getAdapterType());
    saved.setUrl(backend.getUrl());
    saved.setHttpMethod(backend.getHttpMethod());
    saved.setHttpHeaders(backend.getHttpHeaders());
    saved.setHttpParams(backend.getHttpParams());
    saved.setResponsePath(backend.getResponsePath());
    return saved;
  }

  /**
   * Normalize the operator HTTP tank method. Blank keeps the historical GET default; anything
   * outside GET / POST / PUT / PATCH / DELETE returns {@code null} so the caller fails closed
   * with a named 400. Write methods are the HTTP UPDATE authoring contract (parent #1690).
   */
  static String normalizeHttpTankMethod(String httpMethod) {
    if (StringUtils.isBlank(httpMethod)) {
      return "GET";
    }
    String method = httpMethod.trim().toUpperCase(Locale.ROOT);
    if ("GET".equals(method) || PSPipelineHttpAdapter.isHttpWriteMethod(method)) {
      return method;
    }
    return null;
  }

  /**
   * Couple the persisted tank method to the resource kind: a write method promotes a scaffolded
   * QUERY/UNKNOWN resource to UPDATE; GET on an already-UPDATE resource fails closed with 400
   * (the runtime mutates only through a write method, so a GET UPDATE resource would be stored
   * but unexecutable — the #7510 class of no-effect success).
   */
  static void applyHttpMethodKindCoupling(PipelineResourceIr resource, String method) {
    if (resource == null || method == null) {
      return;
    }
    if (PSPipelineHttpAdapter.isHttpWriteMethod(method)) {
      if (resource.getKind() == null
          || PipelineResourceIr.KIND_UNKNOWN.equals(resource.getKind())
          || PipelineResourceIr.KIND_QUERY.equals(resource.getKind())) {
        resource.setKind(PipelineResourceIr.KIND_UPDATE);
        return;
      }
      if (!PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
        String found = resource.getKind();
        throw new WebApplicationException(
            "HTTP write method applies to QUERY or UPDATE resources only"
                + " (found " + found + ")",
            400);
      }
      return;
    }
    if (PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      throw new WebApplicationException(
          "HTTP method GET cannot serve an UPDATE resource; use POST, PUT, PATCH, or DELETE",
          400);
    }
  }

  /**
   * Fail-closed HTTP header validation for the REST datasource adapter (Slice C part 2, UPD-03
   * style): rules live in {@link PSPipelineHttpHeaders#normalizeHeaders} (system-owned so persist
   * and execute agree); violations map to 400 with the named reason, and nothing is persisted.
   */
  static Map<String, String> requireValidHttpHeaders(Map<String, String> headers) {
    try {
      return PSPipelineHttpHeaders.normalizeHeaders(headers);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "HTTP backend tank headers are not allowed",
          400);
    }
  }

  /**
   * Fail-closed HTTP query-parameter validation for the REST datasource adapter (Slice C part 2,
   * UPD-03 style): rules live in {@link PSPipelineHttpHeaders#normalizeParams}; violations map to
   * 400 and nothing is persisted.
   */
  static Map<String, String> requireValidHttpParams(Map<String, String> params) {
    try {
      return PSPipelineHttpHeaders.normalizeParams(params);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "HTTP backend tank parameters are not allowed",
          400);
    }
  }

  /**
   * Fail-closed response-path validation for the REST datasource adapter (Slice C part 2, UPD-03
   * style): rules live in {@link PSPipelineHttpHeaders#normalizeResponsePath}; violations map to
   * 400 and nothing is persisted.
   */
  static String requireValidResponsePath(String responsePath) {
    try {
      return PSPipelineHttpHeaders.normalizeResponsePath(responsePath);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "HTTP backend tank responsePath is not allowed",
          400);
    }
  }

  @Override
  public PipelineDatasourceBackend putDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    String id = requireValidDatasourceBackend(backend);
    PSSecurityToken tok = currentDatasourcePersistToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreateQueryResource(doc, resource);
      attachDatasourceTank(resourceIr, id);
      ir.save(doc);
      return toDatasourceBackendResponse(id);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist datasource backend";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /**
   * Guard: validates the datasource backend body, JDBC adapter type, allow-listed datasource id
   * and live connection probe. Returns the trimmed datasource id.
   */
  private String requireValidDatasourceBackend(PipelineDatasourceBackend backend) {
    if (backend == null) {
      throw new WebApplicationException("Datasource backend body is required", 400);
    }
    if (!isDatasourceAdapterType(backend.getAdapterType())) {
      throw new WebApplicationException(
          "adapterType must be JDBC (allow-listed datasource)", 400);
    }
    String id =
        backend.getDatasourceId() != null ? backend.getDatasourceId().trim() : "";
    DatabaseExplorerAdaptor.ConfiguredDatasource configured = requireAllowListedDatasource(id);
    // Fail closed: a failed connection test is named and nothing is persisted.
    String failure = connectionProbe.probe(configured.cmsDatasourceName());
    if (failure != null) {
      throw new WebApplicationException(
          "Datasource connection test failed for '" + id + "'", Response.Status.BAD_GATEWAY);
    }
    return id;
  }

  /** Guard: datasource backend persist requires a current request security token. */
  private static PSSecurityToken currentDatasourcePersistToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline datasource persist");
    }
    return req.getSecurityToken();
  }

  /** Attaches the JDBC datasource backend stage, rejecting resources with an HTTP tank. */
  private static void attachDatasourceTank(PipelineResourceIr resourceIr, String id) {
    PipelineStagesIr stages =
        resourceIr.getStages() != null ? resourceIr.getStages() : new PipelineStagesIr();
    BackendTankStageIr tank =
        stages.getBackendTank() != null ? stages.getBackendTank() : new BackendTankStageIr();
    if (tank.isHttpAdapter()) {
      throw new WebApplicationException(
          "Resource already has an HTTP backend tank", Response.Status.CONFLICT);
    }
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    tank.setDatasourceId(id);
    stages.setBackendTank(tank);
    resourceIr.setStages(stages);
  }

  /** Converts the persisted JDBC datasource tank to the REST echo shape. */
  private static PipelineDatasourceBackend toDatasourceBackendResponse(String id) {
    PipelineDatasourceBackend saved = new PipelineDatasourceBackend();
    saved.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    saved.setDatasourceId(id);
    saved.setConnectionOk(Boolean.TRUE);
    saved.setConnectionMessage("Datasource connection test succeeded for '" + id + "'");
    return saved;
  }

  @Override
  public PipelineDatasourceBackend deleteDatasourceBackend(
      URI baseUri, String appName, String resourceName) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);

    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline datasource delete");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    String safeResource = resource;
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc == null) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      PipelineResourceIr resourceIr = doc.findResource(safeResource);
      BackendTankStageIr tank = requireDatasourceBackendTank(resourceIr);
      String removedId = clearDatasourceBinding(tank);
      ir.save(doc);

      return toRemovedDatasourceBackend(removedId);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to remove datasource backend";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Returns the resource's datasource-backed tank or fails closed with 404. */
  private static BackendTankStageIr requireDatasourceBackendTank(PipelineResourceIr resourceIr) {
    if (resourceIr == null
        || resourceIr.getStages() == null
        || resourceIr.getStages().getBackendTank() == null
        || !resourceIr.getStages().getBackendTank().isDatasourceAdapter()) {
      throw new WebApplicationException("No datasource backend configured", 404);
    }
    return resourceIr.getStages().getBackendTank();
  }

  /**
   * Clears the datasource binding on the tank (dropping the JDBC marker and presence when no
   * tables/joins remain) and returns the removed datasource id.
   */
  private static String clearDatasourceBinding(BackendTankStageIr tank) {
    String removedId = tank.getDatasourceId();
    tank.setDatasourceId(null);
    if (BackendTankStageIr.ADAPTER_JDBC.equalsIgnoreCase(
        tank.getAdapterType() != null ? tank.getAdapterType().trim() : "")) {
      tank.setAdapterType(null);
    }
    boolean hasTables = tank.getTables() != null && !tank.getTables().isEmpty();
    boolean hasJoins = tank.getJoins() != null && !tank.getJoins().isEmpty();
    if (!hasTables && !hasJoins) {
      tank.setPresent(false);
    }
    return removedId;
  }

  /** Converts the removed datasource binding to the REST echo shape. */
  private static PipelineDatasourceBackend toRemovedDatasourceBackend(String removedId) {
    PipelineDatasourceBackend removed = new PipelineDatasourceBackend();
    removed.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    removed.setDatasourceId(removedId);
    removed.setConnectionMessage("Datasource backend removed for '" + removedId + "'");
    return removed;
  }

  @Override
  public PipelineDatasourceBackend testDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    requireValidResourceName(resourceName);
    if (backend == null) {
      throw new WebApplicationException("Datasource backend body is required", 400);
    }
    if (backend.getAdapterType() != null && !isDatasourceAdapterType(backend.getAdapterType())) {
      throw new WebApplicationException(
          "adapterType must be JDBC (allow-listed datasource)", 400);
    }
    String id =
        backend.getDatasourceId() != null ? backend.getDatasourceId().trim() : "";
    DatabaseExplorerAdaptor.ConfiguredDatasource configured = requireAllowListedDatasource(id);

    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline datasource test");
    }
    String name = resolveApplicationName(app, summaryLoader.apply(req.getSecurityToken()));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }

    // Test-only: never persisted.
    String failure = connectionProbe.probe(configured.cmsDatasourceName());
    PipelineDatasourceBackend outcome = new PipelineDatasourceBackend();
    outcome.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    outcome.setDatasourceId(id);
    if (failure == null) {
      outcome.setConnectionOk(Boolean.TRUE);
      outcome.setConnectionMessage("Datasource connection test succeeded for '" + id + "'");
    } else {
      outcome.setConnectionOk(Boolean.FALSE);
      outcome.setConnectionMessage("Datasource connection test failed for '" + id + "'");
    }
    return outcome;
  }

  /**
   * Admin: persist a validated SQL backend tank (tables and ANSI joins) on one native pipeline
   * resource (create or update, parent #1690 BDT slice). Identifiers are validated fail-closed;
   * multi-table tanks require joins and single-table tanks reject them. An optional allow-listed
   * {@code datasourceId} routes execution at runtime. Resources already backed by an HTTP tank
   * are 409. Classic XML Applications are not mutated.
   */
  @Override
  public PipelineSqlBackendTank putSqlBackendTank(
      URI baseUri, String appName, String resourceName, PipelineSqlBackendTank tank) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    if (tank == null) {
      throw new WebApplicationException("SQL backend tank body is required", 400);
    }
    String adapterType = requireValidSqlAdapterType(tank.getAdapterType());
    List<BackendTableRefIr> tables = requireValidSqlTables(tank.getTables());
    List<BackendJoinIr> joins = requireValidSqlJoins(tank.getJoins(), tables, resource);
    String datasourceId = tank.getDatasourceId();
    boolean clearDatasource = datasourceId != null && datasourceId.isBlank();
    if (datasourceId != null && !datasourceId.isBlank()) {
      requireAllowListedDatasource(datasourceId.trim());
      datasourceId = datasourceId.trim();
    }

    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline SQL backend persist");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    String safeResource = resource;
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadPipelineDocumentForWrite(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreatePipelineResource(doc, safeResource);
      BackendTankStageIr backend =
          attachSqlBackendTank(
              resourceIr, adapterType, datasourceId, clearDatasource, tables, joins);
      // Multi-table UPDATE tanks require table-qualified updater keys (TXN-02): revalidate any
      // persisted updater policy against the new tank shape so a switch to multi-table fails
      // closed instead of persisting bare/ambiguous keys.
      // BDT-06 (parent #1690): also revalidate uniqueness against live JDBC metadata for the
      // NEW tank. putUpdater already does this, but a tank switch previously bypassed it, so a
      // datasource-bound tank could be persisted under updater keys that are missing or not
      // covered by a primary key / unique index on the new table.
      UpdaterStageIr existingUpdater =
          resourceIr.getStages() != null ? resourceIr.getStages().getUpdater() : null;
      if (existingUpdater != null && existingUpdater.isPresent()) {
        requireValidKeyColumns(resourceIr, existingUpdater);
        requireUniqueIndexKeyColumns(resourceIr, existingUpdater);
      }
      ir.save(doc);

      return toSqlBackendTankResponse(backend);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist SQL backend tank";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /**
   * Admin: persist selector authoring (native single-SELECT statement and/or DISTINCT flag) on
   * one native pipeline resource (parent #1690, SEL-05 / SEL-06). The statement is validated
   * against the planner before it is stored so a saved selector always plans. Classic XML
   * Applications are not mutated.
   */
  @Override
  public PipelineSelector putSelector(
      URI baseUri, String appName, String resourceName, PipelineSelector selector) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    if (selector == null) {
      throw new WebApplicationException("Selector body is required", 400);
    }
    String nativeStatement = selector.getNativeStatement();
    boolean clearNative = nativeStatement != null && nativeStatement.isBlank();
    if (nativeStatement != null && !nativeStatement.isBlank()) {
      try {
        nativeStatement = PSPipelineSqlPlanner.validateNativeSelectStatement(nativeStatement);
      } catch (PSPipelineIrException e) {
        throw new WebApplicationException(
            e.getMessage() != null ? e.getMessage() : "Invalid native statement", 400);
      }
    }

    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline selector persist");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadPipelineDocumentForWrite(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreatePipelineResource(doc, resource);
      SelectorStageIr stage =
          attachSelector(resourceIr, nativeStatement, clearNative, selector.getUnique());
      ir.save(doc);
      return toSelectorResponse(stage);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist selector";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /**
   * Apply a selector write to the resource. Native execution wins when a statement is present; a
   * cleared statement falls back to the WHERE selector when filter predicates remain, otherwise
   * to unknown. {@code unique} is the {@code DISTINCT} flag for generated selects.
   */
  private static SelectorStageIr attachSelector(
      PipelineResourceIr resourceIr, String nativeStatement, boolean clearNative, Boolean unique) {
    PipelineStagesIr stages =
        resourceIr.getStages() != null ? resourceIr.getStages() : new PipelineStagesIr();
    SelectorStageIr selector =
        stages.getSelector() != null ? stages.getSelector() : new SelectorStageIr();
    selector.setPresent(true);
    if (unique != null) {
      selector.setUnique(unique);
    }
    if (nativeStatement != null && !clearNative) {
      selector.setNativeStatement(nativeStatement);
      selector.setMethod(SelectorStageIr.METHOD_NATIVE);
    } else if (clearNative) {
      selector.setNativeStatement(null);
      boolean hasWhere =
          selector.getFilterGroup() != null
              || (selector.getWhereClauses() != null && !selector.getWhereClauses().isEmpty());
      selector.setMethod(hasWhere ? SelectorStageIr.METHOD_WHERE : SelectorStageIr.METHOD_UNKNOWN);
    }
    stages.setSelector(selector);
    resourceIr.setStages(stages);
    return selector;
  }

  /** Echo shape for a saved selector (native statement + DISTINCT flag). */
  static PipelineSelector toSelectorResponse(SelectorStageIr stage) {
    PipelineSelector out = new PipelineSelector();
    if (stage != null) {
      out.setNativeStatement(stage.getNativeStatement());
      out.setUnique(stage.isUnique());
    }
    return out;
  }

  /**
   * Admin: persist Page Data Tank authoring (schema source URL and action-type XML field) on one
   * native pipeline resource (parent #1690, PDT-01..PDT-04). Classic XML Applications are not
   * mutated.
   */
  @Override
  public PipelinePageDataTank putPageTank(
      URI baseUri, String appName, String resourceName, PipelinePageDataTank tank) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    if (tank == null) {
      throw new WebApplicationException("Page Data Tank body is required", 400);
    }
    // Per-field save semantics (null preserves, blank clears): each normalizer validates/trims
    // a non-blank value fail-closed and maps null/blank to null; the clear flags carry the
    // blank intent into attachPageTank. JSON Schema contract (#8405, PDT-03): inline schema is
    // validated at save time and the ref is a store-relative path only — absolute paths, URI
    // schemes, and parent traversal are refused here and re-guarded at execute time.
    String schemaSource = normalizeSchemaSource(tank.getSchemaSource());
    boolean clearSchema = isClearingValue(tank.getSchemaSource());
    String actionField = normalizeActionTypeXmlField(tank.getActionTypeXmlField());
    boolean clearAction = isClearingValue(tank.getActionTypeXmlField());
    String jsonSchema = normalizeInlineJsonSchema(tank.getJsonSchema());
    boolean clearJsonSchema = isClearingValue(tank.getJsonSchema());
    String jsonSchemaRef = normalizeJsonSchemaRef(tank.getJsonSchemaRef());
    boolean clearJsonSchemaRef = isClearingValue(tank.getJsonSchemaRef());
    Boolean jsonSchemaEnabled = tank.getJsonSchemaEnabled();

    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline page tank persist");
    }
    PSSecurityToken tok = req.getSecurityToken();
    PSApplicationSummary[] summaries = summaryLoader.apply(tok);
    String name = resolveApplicationName(app, summaries);
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    // PDT-05: a file schema source must name a cataloged schema (app schema file under the app
    // root, or a server DTD definition). http(s) sources stay shape-validated only, matching
    // classic PSPageDataTank loading of externally hosted DTDs.
    if (schemaSource != null && !clearSchema) {
      requireCatalogSchemaFileIfFileUrl(schemaSource, summaries, name);
    }
    try {
      return persistPageTank(
          name,
          resource,
          tok,
          schemaSource,
          clearSchema,
          actionField,
          clearAction,
          jsonSchema,
          clearJsonSchema,
          jsonSchemaRef,
          clearJsonSchemaRef,
          jsonSchemaEnabled);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist page tank";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Load the application IR, attach the page tank authoring, save, and echo the saved stage. */
  private PipelinePageDataTank persistPageTank(
      String name,
      String resource,
      PSSecurityToken tok,
      String schemaSource,
      boolean clearSchema,
      String actionField,
      boolean clearAction,
      String jsonSchema,
      boolean clearJsonSchema,
      String jsonSchemaRef,
      boolean clearJsonSchemaRef,
      Boolean jsonSchemaEnabled)
      throws PSPipelineIrException {
    IPSPipelineIrService ir = irSupplier.get();
    PipelineIrDocument doc = loadPipelineDocumentForWrite(ir, name, tok);
    PipelineResourceIr resourceIr = findOrCreatePipelineResource(doc, resource);
    PageTankStageIr stage =
        attachPageTank(
            resourceIr,
            schemaSource,
            clearSchema,
            actionField,
            clearAction,
            jsonSchema,
            clearJsonSchema,
            jsonSchemaRef,
            clearJsonSchemaRef,
            jsonSchemaEnabled);
    ir.save(doc);
    return toPageTankResponse(stage);
  }

  /**
   * Admin: list the server schema catalog for one application (parent #1690, PDT-05): schema
   * files (DTD/XSD/JSON/XML) inside the application's file tree plus server-wide schema
   * definitions under the server {@code DTD} directory. Each entry carries its ready-to-save
   * {@code file} URL for the Page Data Tank {@code schemaSource}.
   */
  @Override
  public List<PipelineSchemaCatalogEntry> listSchemaCatalog(URI baseUri, String appName) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline schema catalog");
    }
    PSSecurityToken tok = req.getSecurityToken();
    PSApplicationSummary[] summaries = summaryLoader.apply(tok);
    String name = resolveApplicationName(app, summaries);
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    Map<String, PipelineSchemaCatalogEntry> bySource = new LinkedHashMap<>();
    String appRoot = appRootOf(summaries, name);
    if (appRoot != null) {
      try {
        java.io.File appDir = ApplicationFileAdaptor.resolveAppRootDir(appRoot);
        if (appDir != null) {
          collectSchemaCatalogEntries(appDir.toPath(), "", PipelineSchemaCatalogEntry.ORIGIN_APP, bySource);
        }
      } catch (RuntimeException e) {
        log.warn("Schema catalog app walk unavailable for {}: {}", name, e.toString());
      }
    }
    java.io.File rxDir = PSServer.getRxDir();
    if (rxDir != null) {
      Path serverDtdDir = rxDir.toPath().resolve("DTD");
      if (Files.isDirectory(serverDtdDir)) {
        collectSchemaCatalogEntries(
            serverDtdDir, "DTD/", PipelineSchemaCatalogEntry.ORIGIN_SERVER, bySource);
      }
    }
    List<PipelineSchemaCatalogEntry> out = new ArrayList<>(bySource.values());
    out.sort(
        Comparator.comparing(
            PipelineSchemaCatalogEntry::getPath, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    return out;
  }

  /**
   * Admin: pipeline function catalog (#8551, SEL-07, FN-01, FN-02): allow-listed SQL functions
   * for selector predicate left operands, built-in mapper transforms, and registered custom UDFs.
   * Extension-backed UDFs are discovered from the server extension manager on each call
   * (extension discovery is a no-op when no manager is available in headless tests).
   */
  @Override
  public List<PipelineFunctionDescriptor> listFunctionCatalog(URI baseUri) {
    requireAdmin();
    List<PipelineFunctionDescriptor> out = new ArrayList<>();
    for (PSPipelineFunctionCatalog.SqlFunction fn : PSPipelineFunctionCatalog.sqlFunctions()) {
      PipelineFunctionDescriptor dto = new PipelineFunctionDescriptor();
      dto.setName(fn.name());
      dto.setKind(PipelineFunctionDescriptor.KIND_SQL_FUNCTION);
      dto.setCategory(fn.category());
      dto.setDescription(fn.description());
      dto.setMinArgs(fn.minArgs());
      dto.setMaxArgs(fn.maxArgs());
      dto.setAdapters(List.of("SQL"));
      out.add(dto);
    }
    for (String transform : PSPipelineMappingEvaluator.SUPPORTED_TRANSFORMS) {
      out.add(transformDescriptor(transform));
    }
    IPSExtensionManager manager = extensionManagerSupplier.get();
    if (manager != null) {
      try {
        PSPipelineUdfRegistry.discover(manager);
      } catch (IllegalArgumentException e) {
        log.warn("Pipeline UDF extension discovery failed: {}", e.getMessage());
      }
    }
    for (PSPipelineUdfRegistry.UdfDescriptor udf : PSPipelineUdfRegistry.list()) {
      PipelineFunctionDescriptor dto = new PipelineFunctionDescriptor();
      dto.setName(PSPipelineUdfRegistry.PREFIX + udf.name());
      dto.setKind(PipelineFunctionDescriptor.KIND_UDF);
      dto.setCategory(udf.extensionBacked() ? "UDF (extension)" : "UDF");
      dto.setDescription(udf.description());
      dto.setMinArgs(udf.minArgs());
      dto.setMaxArgs(udf.maxArgs());
      dto.setExtensionName(udf.extensionName());
      dto.setAdapters(List.of("SQL", "HTTP"));
      out.add(dto);
    }
    return out;
  }

  /** Build one catalog entry for a built-in mapper transform (FN-01). */
  private static PipelineFunctionDescriptor transformDescriptor(String transform) {
    PipelineFunctionDescriptor dto = new PipelineFunctionDescriptor();
    dto.setName(transform);
    dto.setKind(PipelineFunctionDescriptor.KIND_TRANSFORM);
    dto.setCategory("Transform");
    dto.setAdapters(List.of("SQL", "HTTP"));
    switch (transform) {
      case "identity" -> buildTransformDto(dto, 0, 0, "Pass the backend value through unchanged");
      case "upper" -> buildTransformDto(dto, 0, 0, "Upper-case the backend value");
      case "lower" -> buildTransformDto(dto, 0, 0, "Lower-case the backend value");
      case "trim" -> buildTransformDto(dto, 0, 0, "Trim surrounding whitespace");
      case "title" -> buildTransformDto(dto, 0, 0, "Title-case words");
      case "slug" -> buildTransformDto(dto, 0, 0, "Lower-case slug with hyphen separators");
      case "length" -> buildTransformDto(dto, 0, 0, "Character length of the value");
      case "default" ->
          buildTransformDto(dto, 1, 1, "Substitute the argument when the value is null or blank");
      case "prefix" -> buildTransformDto(dto, 1, 1, "Prefix the value with the argument");
      case "suffix" -> buildTransformDto(dto, 1, 1, "Suffix the value with the argument");
      case "replace" ->
          buildTransformDto(dto, 2, 2, "Replace the search argument with the replacement");
      case "coalesce" ->
          buildTransformDto(
              dto, 1, PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS,
              "First non-null/non-blank argument, else the backend value");
      case "concat" ->
          buildTransformDto(
              dto, 1, PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS,
              "Concatenate resolved arguments (use field: operands for multi-field text)");
      case "multiply" ->
          buildTransformDto(
              dto, 2, PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS,
              "Multiply numeric arguments (use field: operands for computed fields)");
      case "add" ->
          buildTransformDto(
              dto, 2, PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS,
              "Sum numeric arguments (use field: operands for computed fields)");
      case "subtract" ->
          buildTransformDto(dto, 2, 2, "Subtract the second numeric argument from the first");
      case "divide" ->
          buildTransformDto(dto, 2, 2, "Divide the first numeric argument by the second");
      default -> buildTransformDto(dto, 0, PSPipelineMappingEvaluator.MAX_TRANSFORM_ARGS, "Transform");
    }
    return dto;
  }

  private static void buildTransformDto(
      PipelineFunctionDescriptor dto, int minArgs, int maxArgs, String description) {
    dto.setMinArgs(minArgs);
    dto.setMaxArgs(maxArgs);
    dto.setDescription(description);
  }

  /** Catalog app-root directory name for a trusted application name, or {@code null}. */
  private static String appRootOf(PSApplicationSummary[] summaries, String trustedName) {
    if (summaries == null || trustedName == null) {
      return null;
    }
    for (PSApplicationSummary sum : summaries) {
      if (sum != null && trustedName.equals(sum.getName())) {
        return sum.getAppRoot();
      }
    }
    return null;
  }

  /**
   * Walk one catalog root (bounded) collecting schema files. Fail-soft: an unreadable root yields
   * the entries collected so far instead of failing the whole catalog.
   */
  private static void collectSchemaCatalogEntries(
      Path root,
      String pathPrefix,
      String origin,
      Map<String, PipelineSchemaCatalogEntry> bySource) {
    if (root == null || !Files.isDirectory(root) || bySource.size() >= MAX_SCHEMA_CATALOG_ENTRIES) {
      return;
    }
    Path realRoot;
    try {
      realRoot = root.toRealPath();
    } catch (Exception e) {
      log.warn("Schema catalog root unavailable for {}: {}", root, e.toString());
      return;
    }
    try (var walk = Files.walk(root, 8)) {
      Iterator<Path> it = walk.iterator();
      while (it.hasNext()) {
        Path p = it.next();
        if (bySource.size() >= MAX_SCHEMA_CATALOG_ENTRIES) {
          break;
        }
        if (p == null || !Files.isRegularFile(p) || !isContainedInRoot(p, realRoot)) {
          continue;
        }
        String fileName = p.getFileName() != null ? p.getFileName().toString() : "";
        String kind = schemaKindOf(fileName);
        if (kind == null) {
          continue;
        }
        String logicalPath = pathPrefix + logicalRelativePath(root, p);
        String source = schemaSourceUrlForCatalogPath(logicalPath);
        PipelineSchemaCatalogEntry entry = new PipelineSchemaCatalogEntry();
        entry.setPath(logicalPath);
        entry.setName(fileName);
        entry.setKind(kind);
        entry.setOrigin(origin);
        entry.setSchemaSource(source);
        bySource.putIfAbsent(source, entry);
      }
    } catch (Exception e) {
      log.warn("Schema catalog walk failed for {}: {}", root, e.toString());
    }
  }

  /**
   * Real-path containment for catalog walks: symlinked entries whose target escapes the walk
   * root are omitted, keeping the catalog consistent with the PUT-side catalog gate (which
   * rejects escaping links with 400).
   */
  private static boolean isContainedInRoot(Path p, Path realRoot) {
    try {
      return p.toRealPath().startsWith(realRoot);
    } catch (Exception e) {
      return false;
    }
  }

  /** Slash-separated logical relative path (portable on every platform). */
  private static String logicalRelativePath(Path root, Path p) {
    Path rel = root.relativize(p);
    StringBuilder sb = new StringBuilder();
    for (Path segment : rel) {
      if (sb.length() > 0) {
        sb.append('/');
      }
      sb.append(segment);
    }
    return sb.toString();
  }

  /** Ready-to-save {@code file} URL for a catalog path: per-segment percent-encoded URL form. */
  static String schemaSourceUrlForCatalogPath(String logicalPath) {
    if (logicalPath == null || logicalPath.isBlank()) {
      return "";
    }
    String clean = logicalPath.trim().replace('\\', '/');
    StringBuilder sb = new StringBuilder("file:///");
    boolean first = true;
    for (String segment : clean.split("/")) {
      if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
        continue;
      }
      if (!first) {
        sb.append('/');
      }
      sb.append(encodeCatalogSegment(segment));
      first = false;
    }
    return sb.toString();
  }

  /** Percent-encode one URL path segment (RFC 3986 unreserved characters pass through). */
  private static String encodeCatalogSegment(String segment) {
    StringBuilder sb = new StringBuilder();
    for (byte b : segment.getBytes(StandardCharsets.UTF_8)) {
      int c = b & 0xFF;
      boolean unreserved =
          (c >= 'A' && c <= 'Z')
              || (c >= 'a' && c <= 'z')
              || (c >= '0' && c <= '9')
              || c == '-'
              || c == '.'
              || c == '_'
              || c == '~';
      if (unreserved) {
        sb.append((char) c);
      } else {
        sb.append('%');
        sb.append(Character.toUpperCase(Character.forDigit((c >> 4) & 0xF, 16)));
        sb.append(Character.toUpperCase(Character.forDigit(c & 0xF, 16)));
      }
    }
    return sb.toString();
  }

  /** Schema kind token for a file name by extension, or {@code null} when not a schema file. */
  private static String schemaKindOf(String fileName) {
    if (fileName == null) {
      return null;
    }
    String lower = fileName.toLowerCase(Locale.ROOT);
    int dot = lower.lastIndexOf('.');
    if (dot < 0) {
      return null;
    }
    String ext = lower.substring(dot);
    if (!SCHEMA_CATALOG_EXTENSIONS.contains(ext)) {
      return null;
    }
    return switch (ext) {
      case ".dtd" -> PipelineSchemaCatalogEntry.KIND_DTD;
      case ".xsd" -> PipelineSchemaCatalogEntry.KIND_XSD;
      case ".json" -> PipelineSchemaCatalogEntry.KIND_JSON;
      default -> PipelineSchemaCatalogEntry.KIND_XML;
    };
  }

  /**
   * PDT-05 association validation: a {@code file} schema source must resolve to a cataloged
   * schema — a schema file (DTD/XSD/JSON/XML) inside the application file tree under the app
   * root, or a server {@code DTD} definition under the server {@code DTD} directory (real-path
   * contained). http(s) sources are unaffected (shape-validated only). Resolution is by portable
   * {@link Path} segment joins under guarded roots, never by string prefixing an OS separator.
   */
  private static void requireCatalogSchemaFileIfFileUrl(
      String source, PSApplicationSummary[] summaries, String trustedName) {
    URI uri = parseFileUri(source);
    if (uri == null) {
      return; // Shape validation already handled non-file and malformed sources.
    }
    List<String> segments = catalogPathSegments(uri.getPath());
    if (segments == null || schemaKindOf(segments.get(segments.size() - 1)) == null) {
      throw catalogSchemaRejection(trustedName);
    }
    // (a) Application-relative: file:///schemas/orders.json under the app root.
    if (isAppCatalogFile(summaries, trustedName, segments)) {
      return;
    }
    // (b) Server-root relative or absolute-under-server-root file.
    java.io.File rxDir = PSServer.getRxDir();
    if (rxDir != null && isRxCatalogFile(rxDir.toPath().normalize(), segments)) {
      return;
    }
    throw catalogSchemaRejection(trustedName);
  }

  /** Parse {@code source} as a file URI, or {@code null}/pathless when not applicable. */
  private static URI parseFileUri(String source) {
    URI uri;
    try {
      uri = new URI(source);
    } catch (URISyntaxException e) {
      return null; // Shape validation already rejected malformed sources fail-closed.
    }
    String scheme = uri.getScheme() != null ? uri.getScheme() : "";
    if (!"file".equalsIgnoreCase(scheme)) {
      return null;
    }
    String path = uri.getPath();
    return path == null || path.isBlank() ? null : uri;
  }

  /**
   * Split a file URI path into portable segments, or {@code null} when empty or traversing. Any
   * leading drive segment ({@code C:}) is kept so absolute Windows forms stay recognizable.
   */
  private static List<String> catalogPathSegments(String uriPath) {
    List<String> segments = new ArrayList<>();
    for (String segment : uriPath.replace('\\', '/').split("/")) {
      if (segment.isEmpty() || ".".equals(segment)) {
        continue;
      }
      if ("..".equals(segment)) {
        return null;
      }
      segments.add(segment);
    }
    return segments.isEmpty() ? null : segments;
  }

  /** True when the segments name a regular file under the trusted application's app root. */
  private static boolean isAppCatalogFile(
      PSApplicationSummary[] summaries, String trustedName, List<String> segments) {
    String appRoot = appRootOf(summaries, trustedName);
    if (appRoot == null) {
      return false;
    }
    try {
      java.io.File appFile =
          ApplicationFileAdaptor.resolveUnderAppRoot(
              appRoot, new java.io.File(String.join("/", segments)));
      java.io.File appDir = ApplicationFileAdaptor.resolveAppRootDir(appRoot);
      if (appFile == null || appDir == null || !Files.isRegularFile(appFile.toPath())) {
        return false;
      }
      // Real-path containment: a symlink inside the app tree must not escape the catalog root.
      return appFile.toPath().toRealPath().startsWith(appDir.toPath().toRealPath());
    } catch (RuntimeException | java.io.IOException e) {
      return false; // Traversal/escape/malformed segments simply miss this root.
    }
  }

  /**
   * True when the segments name a server {@code DTD} schema file: relative forms ({@code
   * DTD/sys_Lookup.dtd}) resolve under the server {@code DTD} directory, and drive-rooted
   * absolute forms must land under that same directory (real-path containment, so symlinks
   * cannot escape the catalog). Malformed segments (e.g. percent-encoded NUL) miss → 400.
   */
  private static boolean isRxCatalogFile(Path rxPath, List<String> segments) {
    Path dtdDir = rxPath.resolve("DTD");
    if (!Files.isDirectory(dtdDir)) {
      return false;
    }
    try {
      Path candidate = resolveRxCatalogCandidate(dtdDir, segments);
      return Files.isRegularFile(candidate)
          && candidate.toRealPath().startsWith(dtdDir.toRealPath());
    } catch (RuntimeException | java.io.IOException e) {
      return false;
    }
  }

  /**
   * Resolve catalog segments to a filesystem candidate: drive-anchored absolute forms start at
   * the drive root, {@code DTD}-relative forms under the server DTD dir, and other absolute forms
   * at the filesystem root (the caller's real-path containment still confines the result to the
   * DTD directory). Segments are joined with {@link Path#resolve} only — never string separators.
   */
  private static Path resolveRxCatalogCandidate(Path dtdDir, List<String> segments) {
    String first = segments.get(0);
    if (first.matches("[A-Za-z]:")) {
      // Drive-anchored absolute form (file:///C:/.../RxDir/DTD/x.dtd).
      return resolveCatalogSegments(Path.of(first + java.io.File.separator), segments, 1);
    }
    if ("DTD".equalsIgnoreCase(first)) {
      return resolveCatalogSegments(dtdDir, segments, 1);
    }
    // Unix/macOS absolute form (file:///opt/.../RxDir/DTD/x.dtd): root-anchored join.
    return resolveCatalogSegments(Path.of(java.io.File.separator), segments, 0);
  }

  /** Resolve {@code segments[from..]} under {@code start} segment-by-segment (portable join). */
  private static Path resolveCatalogSegments(Path start, List<String> segments, int from) {
    Path resolved = start;
    for (int i = from; i < segments.size(); i++) {
      resolved = resolved.resolve(segments.get(i));
    }
    return resolved;
  }

  /** Fail-closed 400 for a file schema source outside the catalog (PDT-05). */
  private static WebApplicationException catalogSchemaRejection(String trustedName) {
    return new WebApplicationException(
        "schemaSource file URL is not in the schema catalog for application '"
            + trustedName
            + "' (choose a catalog schema or use an http(s) URL)",
        400);
  }

  /** Apply a Page Data Tank write to the resource (null preserves, blank clears each field). */
  private static PageTankStageIr attachPageTank(
      PipelineResourceIr resourceIr,
      String schemaSource,
      boolean clearSchema,
      String actionField,
      boolean clearAction,
      String jsonSchema,
      boolean clearJsonSchema,
      String jsonSchemaRef,
      boolean clearJsonSchemaRef,
      Boolean jsonSchemaEnabled) {
    PipelineStagesIr stages =
        resourceIr.getStages() != null ? resourceIr.getStages() : new PipelineStagesIr();
    PageTankStageIr stage = stages.getPageTank() != null ? stages.getPageTank() : new PageTankStageIr();
    stage.setPresent(true);
    attachSchemaSourceAndActionField(stage, schemaSource, clearSchema, actionField, clearAction);
    attachJsonSchemaContract(
        stage, jsonSchema, clearJsonSchema, jsonSchemaRef, clearJsonSchemaRef, jsonSchemaEnabled);
    stages.setPageTank(stage);
    resourceIr.setStages(stages);
    return stage;
  }

  /** Apply the schema-source / action-type fields (null preserves, blank clears each field). */
  private static void attachSchemaSourceAndActionField(
      PageTankStageIr stage,
      String schemaSource,
      boolean clearSchema,
      String actionField,
      boolean clearAction) {
    if (schemaSource != null && !clearSchema) {
      stage.setSchemaSource(schemaSource);
    } else if (clearSchema) {
      stage.setSchemaSource(null);
    }
    if (actionField != null && !clearAction) {
      stage.setActionTypeXmlField(actionField);
    } else if (clearAction) {
      stage.setActionTypeXmlField(null);
    }
  }

  /** Apply the JSON Schema contract fields (null preserves, blank clears; enabled replaces). */
  private static void attachJsonSchemaContract(
      PageTankStageIr stage,
      String jsonSchema,
      boolean clearJsonSchema,
      String jsonSchemaRef,
      boolean clearJsonSchemaRef,
      Boolean jsonSchemaEnabled) {
    if (jsonSchema != null && !clearJsonSchema) {
      stage.setJsonSchema(jsonSchema);
    } else if (clearJsonSchema) {
      stage.setJsonSchema(null);
    }
    if (jsonSchemaRef != null && !clearJsonSchemaRef) {
      stage.setJsonSchemaRef(jsonSchemaRef);
    } else if (clearJsonSchemaRef) {
      stage.setJsonSchemaRef(null);
    }
    if (jsonSchemaEnabled != null) {
      stage.setJsonSchemaEnabled(jsonSchemaEnabled);
    }
  }

  /** Echo shape for a saved page tank (schema source + action-type field + JSON Schema contract). */
  static PipelinePageDataTank toPageTankResponse(PageTankStageIr stage) {
    PipelinePageDataTank out = new PipelinePageDataTank();
    if (stage != null) {
      out.setSchemaSource(stage.getSchemaSource());
      out.setActionTypeXmlField(stage.getActionTypeXmlField());
      out.setJsonSchema(stage.getJsonSchema());
      out.setJsonSchemaRef(stage.getJsonSchemaRef());
      out.setJsonSchemaEnabled(stage.isJsonSchemaEnabled());
    }
    return out;
  }

  /** True when a page tank field value is the blank "clear this field" sentinel (not null). */
  private static boolean isClearingValue(String value) {
    return value != null && value.isBlank();
  }

  /** Normalize a schema source for save: null/blank → null, otherwise shape-validated (PDT-05). */
  private static String normalizeSchemaSource(String schemaSource) {
    return schemaSource == null || schemaSource.isBlank()
        ? null
        : requireValidSchemaSource(schemaSource.trim());
  }

  /** Normalize an action-type XML field for save: null/blank → null, otherwise validated. */
  private static String normalizeActionTypeXmlField(String actionField) {
    return actionField == null || actionField.isBlank()
        ? null
        : requireValidActionTypeXmlField(actionField);
  }

  /** Normalize an inline JSON Schema for save: null/blank → null, otherwise validated (PDT-03). */
  private static String normalizeInlineJsonSchema(String jsonSchema) {
    return jsonSchema == null || jsonSchema.isBlank()
        ? null
        : requireValidInlineJsonSchema(jsonSchema);
  }

  /** Normalize a {@code jsonSchemaRef} for save: null/blank → null, otherwise validated (#8405). */
  private static String normalizeJsonSchemaRef(String jsonSchemaRef) {
    return jsonSchemaRef == null || jsonSchemaRef.isBlank()
        ? null
        : requireValidJsonSchemaRef(jsonSchemaRef.trim());
  }

  /** Validate/trims a page tank action-type XML field name (PDT-02 length cap, fail-closed). */
  private static String requireValidActionTypeXmlField(String actionField) {
    String trimmed = actionField.trim();
    if (trimmed.length() > MAX_PAGE_TANK_XML_FIELD_LEN) {
      throw new WebApplicationException(
          "actionTypeXmlField must be at most " + MAX_PAGE_TANK_XML_FIELD_LEN + " characters", 400);
    }
    return trimmed;
  }

  /**
   * Validate/trims an inline page tank JSON Schema (PDT-03 length cap + fail-closed schema
   * sanity, so a malformed contract is a save-time 400 rather than an execute-time surprise).
   */
  private static String requireValidInlineJsonSchema(String jsonSchema) {
    String trimmed = jsonSchema.trim();
    if (trimmed.length() > MAX_PAGE_TANK_JSON_SCHEMA_LEN) {
      throw new WebApplicationException(
          "jsonSchema must be at most " + MAX_PAGE_TANK_JSON_SCHEMA_LEN + " characters", 400);
    }
    try {
      PSPipelineJsonSchemaValidator.assertValidSchema(trimmed);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    }
    return trimmed;
  }

  /**
   * Validate an app-file JSON Schema reference fail-closed (#8405): a relative, portable path
   * inside the pipeline IR store. Absolute paths (Unix or Windows drive/UNC spellings), URI
   * schemes, and {@code ..} traversal segments are rejected; the runtime re-guards the resolved
   * path under the store base before reading.
   */
  static String requireValidJsonSchemaRef(String ref) {
    String value = ref.trim();
    // Any drive-prefixed form (C:\abs, C:/abs, and drive-relative C:rel) is refused: the
    // reference must stay a plain relative path inside the store on every platform.
    boolean windowsAbsolute =
        value.length() >= 2 && Character.isLetter(value.charAt(0)) && value.charAt(1) == ':';
    if (value.length() > MAX_PAGE_TANK_JSON_SCHEMA_REF_LEN
        || value.startsWith("/")
        || value.startsWith("\\")
        || windowsAbsolute
        || value.contains("://")
        || value.contains("\\")
        || value.contains("\0")) {
      throw new WebApplicationException(
          "jsonSchemaRef must be a relative path inside the pipeline store", 400);
    }
    for (String segment : value.split("[/\\\\]")) {
      if (segment.equals("..")) {
        throw new WebApplicationException(
            "jsonSchemaRef must be a relative path inside the pipeline store", 400);
      }
    }
    return value;
  }

  /**
   * Validate a page tank schema source fail-closed: an absolute, hierarchical (non-opaque)
   * http(s) or file URL without embedded credentials. Classic {@code PSPageDataTank} loads a
   * DTD/XML schema from the CMS file system or a reachable web location, so hostless HTTP URLs,
   * opaque forms such as {@code http:foo} / {@code file:relative.dtd}, and credentialed URLs are
   * rejected. A {@code file} URL must be local ({@code file:///path} or the RFC 8089
   * {@code localhost} alias); remote/UNC-style authorities such as
   * {@code file://server/share/content.dtd} (including registry-based, percent-encoded or
   * credentialed authorities and the four-slash {@code file:////server/share} form) are rejected
   * so a future consumer cannot resolve a schema off another host.
   */
  static String requireValidSchemaSource(String source) {
    URI uri;
    try {
      uri = new URI(source);
    } catch (URISyntaxException e) {
      throw new WebApplicationException("schemaSource must be an absolute http(s) or file URL", 400);
    }
    String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
    boolean allowedScheme =
        "http".equals(scheme) || "https".equals(scheme) || "file".equals(scheme);
    if (!uri.isAbsolute() || uri.isOpaque() || uri.getUserInfo() != null || !allowedScheme) {
      throw new WebApplicationException("schemaSource must be an absolute http(s) or file URL", 400);
    }
    if (("http".equals(scheme) || "https".equals(scheme))
        && (uri.getHost() == null || uri.getHost().isBlank())) {
      throw new WebApplicationException("schemaSource must be an absolute http(s) or file URL", 400);
    }
    if ("file".equals(scheme)) {
      requireLocalFileUrl(uri);
    }
    return uri.toString();
  }

  /**
   * Enforce that a {@code file} URL is local: hostless ({@code file:///path}) or the RFC 8089
   * {@code localhost} alias, with a real path. Inspects the RAW authority because
   * {@link URI#getHost()} is {@code null} for registry-based authorities (underscores,
   * percent-encoded or credentialed hosts), and rejects the four-slash UNC form
   * ({@code file:////server/share}) whose leading {@code //} lives in the path.
   */
  private static void requireLocalFileUrl(URI uri) {
    String authority = uri.getRawAuthority();
    if (authority != null && !authority.isBlank() && !"localhost".equalsIgnoreCase(authority)) {
      throw new WebApplicationException("schemaSource must be a local file URL", 400);
    }
    String path = uri.getPath();
    if (path == null || path.isBlank() || "/".equals(path)) {
      throw new WebApplicationException("schemaSource must name a file URL path", 400);
    }
    if (path.replace('\\', '/').startsWith("//")) {
      throw new WebApplicationException("schemaSource must be a local file URL", 400);
    }
  }

  /** Load native IR for write, importing the classic application (or scaffolding) when absent. */
  private PipelineIrDocument loadPipelineDocumentForWrite(
      IPSPipelineIrService ir, String name, PSSecurityToken tok) throws PSPipelineIrException {
    PipelineIrDocument doc = ir.load(name).orElse(null);
    if (doc == null) {
      PSApplication appObj = applicationLoader.apply(name, tok);
      if (appObj != null) {
        doc = ir.importClassicApplication(appObj);
      } else {
        doc = new PipelineIrDocument();
        doc.getApp().setName(name);
      }
    }
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    if (doc.getApp() == null || StringUtils.isBlank(doc.getApp().getName())) {
      doc.getApp().setName(name);
    }
    return doc;
  }

  /** Find the named pipeline resource, scaffolding it as QUERY (and normalizing UNKNOWN). */
  private static PipelineResourceIr findOrCreatePipelineResource(
      PipelineIrDocument doc, String resource) {
    PipelineResourceIr resourceIr = doc.findResource(resource);
    if (resourceIr == null) {
      resourceIr = new PipelineResourceIr();
      resourceIr.setName(resource);
      resourceIr.setKind(PipelineResourceIr.KIND_QUERY);
      doc.getResources().add(resourceIr);
    }
    if (resourceIr.getKind() == null
        || PipelineResourceIr.KIND_UNKNOWN.equals(resourceIr.getKind())) {
      resourceIr.setKind(PipelineResourceIr.KIND_QUERY);
    }
    return resourceIr;
  }

  /**
   * Attach a validated SQL backend tank to the resource. Resources already backed by an HTTP
   * tank fail closed with 409 so the SQL write never clobbers them.
   */
  private static BackendTankStageIr attachSqlBackendTank(
      PipelineResourceIr resourceIr,
      String adapterType,
      String datasourceId,
      boolean clearDatasource,
      List<BackendTableRefIr> tables,
      List<BackendJoinIr> joins) {
    PipelineStagesIr stages =
        resourceIr.getStages() != null ? resourceIr.getStages() : new PipelineStagesIr();
    BackendTankStageIr backend =
        stages.getBackendTank() != null ? stages.getBackendTank() : new BackendTankStageIr();
    if (backend.isHttpAdapter()) {
      throw new WebApplicationException(
          "Resource already has an HTTP backend tank", Response.Status.CONFLICT);
    }
    backend.setPresent(true);
    resolveAttachedAdapterType(backend, adapterType);
    applyTankDatasourceBinding(backend, datasourceId, clearDatasource);
    normalizeDanglingJdbcAdapter(backend);
    backend.setTables(tables);
    backend.setJoins(joins);
    backend.setJoinCount(joins.size());
    stages.setBackendTank(backend);
    resourceIr.setStages(stages);
    return backend;
  }

  /** Applied adapter type wins; otherwise a blank stored type defaults to SQL. */
  private static void resolveAttachedAdapterType(BackendTankStageIr backend, String adapterType) {
    if (adapterType != null) {
      backend.setAdapterType(adapterType);
    } else if (backend.getAdapterType() == null || backend.getAdapterType().isBlank()) {
      backend.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
    }
  }

  /** A non-blank datasource id binds the tank; a blank one clears the stored binding. */
  private static void applyTankDatasourceBinding(
      BackendTankStageIr backend, String datasourceId, boolean clearDatasource) {
    if (datasourceId != null && !clearDatasource) {
      backend.setDatasourceId(datasourceId);
    } else if (clearDatasource) {
      backend.setDatasourceId(null);
    }
  }

  /**
   * A JDBC adapter marker without a datasource binding routes nothing; normalize to SQL so direct
   * REST callers cannot persist a dangling JDBC adapter.
   */
  private static void normalizeDanglingJdbcAdapter(BackendTankStageIr backend) {
    String effectiveDatasourceId =
        backend.getDatasourceId() != null ? backend.getDatasourceId().trim() : "";
    if (effectiveDatasourceId.isEmpty()
        && BackendTankStageIr.ADAPTER_JDBC.equalsIgnoreCase(
            backend.getAdapterType() != null ? backend.getAdapterType().trim() : "")) {
      backend.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
    }
  }

  /**
   * Normalize the operator SQL tank adapter type. Blank preserves the stored value (fresh tanks
   * default to SQL); anything outside SQL / JDBC fails closed with a named 400.
   */
  static String requireValidSqlAdapterType(String adapterType) {
    if (adapterType == null || adapterType.isBlank()) {
      return null;
    }
    String n = adapterType.trim().toUpperCase(Locale.ROOT);
    if (BackendTankStageIr.ADAPTER_SQL.equals(n) || BackendTankStageIr.ADAPTER_JDBC.equals(n)) {
      return n;
    }
    throw new WebApplicationException(
        "adapterType must be SQL (or JDBC for a datasource-bound tank)", 400);
  }

  /**
   * Validate SQL backend tables fail-closed: at least one entry, safe-SQL table names, safe
   * aliases defaulting to the table name, and no duplicate aliases (case-insensitive).
   */
  static List<BackendTableRefIr> requireValidSqlTables(List<PipelineSqlBackendTable> tables) {
    if (tables == null || tables.isEmpty()) {
      throw new WebApplicationException("SQL backend tank requires at least one table", 400);
    }
    List<BackendTableRefIr> out = new ArrayList<>();
    Set<String> seenAliases = new HashSet<>();
    for (int i = 0; i < tables.size(); i++) {
      out.add(toBackendTableRef(tables.get(i), i, seenAliases));
    }
    return out;
  }

  /** Validate one SQL backend table row fail-closed and convert it to its IR shape. */
  static BackendTableRefIr toBackendTableRef(
      PipelineSqlBackendTable table, int index, Set<String> seenAliases) {
    if (table == null) {
      throw new WebApplicationException("SQL backend table " + (index + 1) + " is missing", 400);
    }
    String name = table.getTable() != null ? table.getTable().trim() : "";
    if (!PSPipelineSqlPlanner.isSafePipelineIdent(name)) {
      throw new WebApplicationException(
          "SQL backend table " + (index + 1) + " has an invalid table name", 400);
    }
    String alias = table.getAlias() != null ? table.getAlias().trim() : "";
    if (alias.isEmpty()) {
      alias = name;
    }
    if (!PSPipelineSqlPlanner.isSafePipelineIdent(alias)) {
      throw new WebApplicationException(
          "SQL backend table " + (index + 1) + " has an invalid alias", 400);
    }
    if (!seenAliases.add(alias.toUpperCase(Locale.ROOT))) {
      throw new WebApplicationException(
          "Duplicate SQL backend table alias '" + alias + "'", 400);
    }
    // Per-table datasource is an opaque label carried from classic import (often a JNDI
    // name such as jdbc/RhythmyxData, never a safe-SQL identifier). The planner never reads
    // it and it is never interpolated into SQL, so it round-trips unvalidated rather than
    // blocking saves on imported tanks.
    BackendTableRefIr ref = new BackendTableRefIr();
    ref.setTable(name);
    ref.setAlias(alias);
    if (table.getDatasource() != null && !table.getDatasource().isBlank()) {
      ref.setDatasource(table.getDatasource().trim());
    }
    return ref;
  }

  /**
   * Validate SQL backend join edges fail-closed: canonical INNER / LEFT / RIGHT / FULL types,
   * qualified {@code alias.column} sides whose qualifiers match a persisted table alias
   * (blank aliases already defaulted to the table name), no self-joins, and planner
   * consistency (multi-table tanks require joins, single-table tanks reject them).
   */
  static List<BackendJoinIr> requireValidSqlJoins(
      List<PipelineSqlBackendJoin> joins, List<BackendTableRefIr> tables, String resourceName) {
    List<PipelineSqlBackendJoin> edges = joins != null ? joins : List.of();
    if (tables.size() > 1 && edges.isEmpty()) {
      throw new WebApplicationException(
          "Multi-table SQL backend tanks require at least one join on resource: " + resourceName,
          400);
    }
    if (tables.size() == 1 && !edges.isEmpty()) {
      throw new WebApplicationException(
          "Single-table SQL backend tanks must not carry joins on resource: " + resourceName,
          400);
    }
    Set<String> qualifiers = new HashSet<>();
    for (BackendTableRefIr t : tables) {
      // Planner parity: joins resolve strictly by table alias (blank aliases
      // already default to the table name), never the physical table name.
      qualifiers.add(t.getAlias().toUpperCase(Locale.ROOT));
    }
    List<BackendJoinIr> out = new ArrayList<>();
    for (int i = 0; i < edges.size(); i++) {
      PipelineSqlBackendJoin edge = edges.get(i);
      if (edge == null) {
        throw new WebApplicationException("SQL backend join " + (i + 1) + " is missing", 400);
      }
      String type = requireValidSqlJoinType(edge.getJoinType(), i);
      String left = requireValidJoinSide(edge.getLeft(), qualifiers, i, "left");
      String right = requireValidJoinSide(edge.getRight(), qualifiers, i, "right");
      if (qualifierOf(left).equalsIgnoreCase(qualifierOf(right))) {
        throw new WebApplicationException(
            "SQL backend join " + (i + 1) + " cannot join a table to itself", 400);
      }
      BackendJoinIr join = new BackendJoinIr();
      join.setJoinType(type);
      join.setLeft(left);
      join.setRight(right);
      out.add(join);
    }
    requireJoinGraphConnected(tables, out, resourceName);
    return out;
  }

  /**
   * Planner parity: every backend table must be reachable from the first table through the
   * join edges (undirected), mirroring {@code PSPipelineSqlPlanner.appendMultiTableFrom}.
   * Disconnected graphs and uncovered tables fail closed at save time instead of surfacing
   * only as unexecutable tanks at runtime.
   */
  static void requireJoinGraphConnected(
      List<BackendTableRefIr> tables, List<BackendJoinIr> joins, String resourceName) {
    if (tables.size() < 2) {
      return;
    }
    Map<String, Set<String>> adjacency = buildJoinAdjacency(tables, joins);
    Set<String> visited = collectReachableAliases(adjacency, tables.get(0));
    if (visited.size() != adjacency.size()) {
      throw new WebApplicationException(
          "SQL backend joins must connect all backend tables"
              + " (disconnected join graph) on resource: "
              + resourceName,
          400);
    }
  }

  /** Undirected alias adjacency from persisted tables and join edges (both upper-cased). */
  private static Map<String, Set<String>> buildJoinAdjacency(
      List<BackendTableRefIr> tables, List<BackendJoinIr> joins) {
    Map<String, Set<String>> adjacency = new LinkedHashMap<>();
    for (BackendTableRefIr t : tables) {
      adjacency.putIfAbsent(t.getAlias().toUpperCase(Locale.ROOT), new HashSet<>());
    }
    for (BackendJoinIr join : joins) {
      String left = qualifierOf(join.getLeft()).toUpperCase(Locale.ROOT);
      String right = qualifierOf(join.getRight()).toUpperCase(Locale.ROOT);
      adjacency.computeIfAbsent(left, k -> new HashSet<>()).add(right);
      adjacency.computeIfAbsent(right, k -> new HashSet<>()).add(left);
    }
    return adjacency;
  }

  /** Depth-first reachable aliases starting from {@code startTable}'s alias. */
  private static Set<String> collectReachableAliases(
      Map<String, Set<String>> adjacency, BackendTableRefIr startTable) {
    Set<String> visited = new HashSet<>();
    List<String> frontier =
        new ArrayList<>(List.of(startTable.getAlias().toUpperCase(Locale.ROOT)));
    while (!frontier.isEmpty()) {
      String current = frontier.remove(frontier.size() - 1);
      if (!visited.add(current)) {
        continue;
      }
      Set<String> neighbors = adjacency.get(current);
      if (neighbors == null) {
        continue;
      }
      for (String neighbor : neighbors) {
        if (!visited.contains(neighbor)) {
          frontier.add(neighbor);
        }
      }
    }
    return visited;
  }

  /** Normalize a join type to its canonical form; blank means INNER, anything else is 400. */
  static String requireValidSqlJoinType(String joinType, int index) {
    if (joinType == null || joinType.isBlank()) {
      return BackendJoinIr.TYPE_INNER;
    }
    String t = joinType.trim().toUpperCase(Locale.ROOT).replace(' ', '_');
    String canonical = SQL_JOIN_TYPE_ALIASES.get(t);
    if (canonical != null) {
      return canonical;
    }
    throw new WebApplicationException(
        "SQL backend join " + (index + 1) + " has an unsupported join type", 400);
  }

  /**
   * Validate one strictly qualified {@code alias.column} join side and return it trimmed.
   * Multi-part qualifiers ({@code a.b.col}) fail closed: only a single table alias is
   * accepted, never a silently truncated prefix.
   */
  static String requireValidJoinSide(
      String side, Set<String> qualifiers, int index, String which) {
    if (side == null || side.isBlank()) {
      throw new WebApplicationException(
          "SQL backend join " + (index + 1) + " is missing its " + which + " column", 400);
    }
    String trimmed = side.trim();
    int dot = trimmed.lastIndexOf('.');
    if (dot <= 0 || dot == trimmed.length() - 1) {
      throw new WebApplicationException(
          "SQL backend join "
              + (index + 1)
              + " "
              + which
              + " column must be qualified as alias.column",
          400);
    }
    String qualifier = trimmed.substring(0, dot).trim();
    if (qualifier.indexOf('.') >= 0) {
      throw new WebApplicationException(
          "SQL backend join "
              + (index + 1)
              + " "
              + which
              + " column must use a single table alias (alias.column)",
          400);
    }
    String alias = qualifier;
    String column = trimmed.substring(dot + 1).trim();
    if (!PSPipelineSqlPlanner.isSafePipelineIdent(alias)
        || !PSPipelineSqlPlanner.isSafePipelineIdent(column)) {
      throw new WebApplicationException(
          "SQL backend join " + (index + 1) + " " + which + " column is invalid", 400);
    }
    if (!qualifiers.contains(alias.toUpperCase(Locale.ROOT))) {
      throw new WebApplicationException(
          "SQL backend join "
              + (index + 1)
              + " "
              + which
              + " references an unknown table alias '"
              + alias
              + "'",
          400);
    }
    return alias + "." + column;
  }

  /** Qualifier (alias) of a validated {@code alias.column} join side. */
  static String qualifierOf(String qualified) {
    int dot = qualified.lastIndexOf('.');
    return dot >= 0 ? qualified.substring(0, dot) : qualified;
  }

  /** Render a persisted SQL backend tank back to its REST shape. */
  static PipelineSqlBackendTank toSqlBackendTankResponse(BackendTankStageIr backend) {
    PipelineSqlBackendTank saved = new PipelineSqlBackendTank();
    saved.setAdapterType(backend.getAdapterType());
    saved.setDatasourceId(backend.getDatasourceId());
    List<PipelineSqlBackendTable> tables = new ArrayList<>();
    if (backend.getTables() != null) {
      for (BackendTableRefIr ref : backend.getTables()) {
        if (ref == null) {
          continue;
        }
        PipelineSqlBackendTable table = new PipelineSqlBackendTable();
        table.setAlias(ref.getAlias());
        table.setTable(ref.getTable());
        table.setDatasource(ref.getDatasource());
        tables.add(table);
      }
    }
    saved.setTables(tables);
    List<PipelineSqlBackendJoin> joins = new ArrayList<>();
    if (backend.getJoins() != null) {
      for (BackendJoinIr edge : backend.getJoins()) {
        if (edge == null) {
          continue;
        }
        PipelineSqlBackendJoin join = new PipelineSqlBackendJoin();
        join.setJoinType(edge.getJoinType());
        join.setLeft(edge.getLeft());
        join.setRight(edge.getRight());
        joins.add(join);
      }
    }
    saved.setJoins(joins);
    return saved;
  }

  /** True when {@code adapterType} is JDBC (or SQL) for the datasource write slice. */
  static boolean isDatasourceAdapterType(String adapterType) {
    if (adapterType == null || adapterType.isBlank()) {
      return false;
    }
    String n = adapterType.trim().toUpperCase(Locale.ROOT);
    return BackendTankStageIr.ADAPTER_JDBC.equals(n) || BackendTankStageIr.ADAPTER_SQL.equals(n);
  }

  /** Resolve an allow-listed catalog id or fail closed with 400 (never echoes URLs). */
  private DatabaseExplorerAdaptor.ConfiguredDatasource requireAllowListedDatasource(String id) {
    if (!DatabaseExplorerAdaptor.isSafeCatalogId(id)) {
      throw new WebApplicationException(DatabaseExplorerAdaptor.INVALID_DATASOURCE, 400);
    }
    DatabaseExplorerAdaptor.ConfiguredDatasource configured =
        datasourceCatalog.get().get(id);
    if (configured == null) {
      throw new WebApplicationException("Datasource '" + id + "' is not allow-listed", 400);
    }
    return configured;
  }

  /**
   * Production JDBC connection probe: opens (and closes) a connection for the CMS datasource
   * name. The repository token resolves like Database Explorer browse (null info).
   *
   * @return {@code null} when a connection opens; otherwise a short named failure reason
   */
  private static String probeDatasourceConnection(String cmsDatasourceName) {
    String name = cmsDatasourceName != null ? cmsDatasourceName : "";
    IPSConnectionInfo info =
        DatabaseExplorerAdaptor.REPOSITORY_TOKEN.equalsIgnoreCase(name)
            ? null
            : new PSConnectionInfo(name);
    try (Connection conn = PSConnectionHelper.getDbConnection(info)) {
      if (conn == null || conn.isClosed()) {
        return "no connection";
      }
      return null;
    } catch (java.sql.SQLException | javax.naming.NamingException | RuntimeException e) {
      log.debug("Pipeline datasource connection test failed: {}", e.toString());
      return e.toString();
    }
  }

  /**
   * Production SQL adapter resolver for backend-tank datasource ids (parent #1690, BDT slice).
   * The id must be in the operator allow-list ({@code databaseExplorer.allowListedDatasources},
   * the same catalog the datasource write path validates against); the adapter opens CMS
   * datasource connections through {@link PSConnectionHelper}. Unknown or disallowed ids resolve
   * to {@code null} so the runtime fails closed. Never exposes JDBC URLs or credentials.
   */
  static IPSPipelineSqlAdapter pipelineDatasourceAdapter(String datasourceId) {
    DatabaseExplorerAdaptor.ConfiguredDatasource configured =
        DatabaseExplorerAdaptor.loadDatasourcesFromServerProperties().get(datasourceId);
    if (configured == null) {
      return null;
    }
    IPSConnectionInfo info =
        configured.repository() ? null : new PSConnectionInfo(configured.cmsDatasourceName());
    return new PSJdbcPipelineSqlAdapter(
        () -> {
          try {
            return PSConnectionHelper.getDbConnection(info);
          } catch (NamingException | SQLException e) {
            throw new IllegalStateException(
                "Pipeline datasource connection failed for '" + datasourceId + "'", e);
          }
        });
  }

  /** Production runtime supplier: SQL execution routes allow-listed datasource ids. */
  static Supplier<IPSPipelineRuntimeService> defaultRuntimeSupplier() {
    return () -> DefaultPipelineRuntime.SERVICE;
  }

  /** Lazy holder: one runtime (and its query cache) per process. */
  private static final class DefaultPipelineRuntime {
    static final IPSPipelineRuntimeService SERVICE =
        PSPipelineRuntimeServiceLocator.createPipelineRuntimeService(
            PipelinesAdaptor::pipelineDatasourceAdapter);
  }

  @Override
  public PipelineWebhookHooks putWebhookHooks(
      URI baseUri, String appName, String resourceName, PipelineWebhookHooks hooks) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    String method = requireValidWebhookHooksBody(hooks);
    String pre = requireSafeWebhookUrl(hooks.getPreUrl());
    String post = requireSafeWebhookUrl(hooks.getPostUrl());
    PSSecurityToken tok = currentWebhookPersistToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreateQueryResource(doc, resource);
      PipelineWebhookHooksIr stored = attachWebhookHooks(resourceIr, method, pre, post);
      ir.save(doc);
      return toWebhookHooksResponse(stored);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist HTTP webhook hooks";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: validates the HTTP webhook hooks body and POST-only method; returns the method. */
  private static String requireValidWebhookHooksBody(PipelineWebhookHooks hooks) {
    if (hooks == null) {
      throw new WebApplicationException("HTTP webhook hooks body is required", 400);
    }
    String method = hooks.getHttpMethod();
    if (StringUtils.isNotBlank(method) && !"POST".equalsIgnoreCase(method.trim())) {
      throw new WebApplicationException("HTTP webhook supports POST only in this slice", 400);
    }
    return method;
  }

  /** Normalizes a blank webhook URL to null and validates loopback safety when present. */
  private static String requireSafeWebhookUrl(String rawUrl) {
    String url = blankToNull(rawUrl);
    if (url == null) {
      return null;
    }
    try {
      PSPipelineHttpUrl.requireSafe(url, "HTTP webhook URL");
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid HTTP webhook URL", 400);
    }
    return url;
  }

  /** Guard: webhook hooks persist requires a current request security token. */
  private static PSSecurityToken currentWebhookPersistToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline webhook persist");
    }
    return req.getSecurityToken();
  }

  /** Stores normalized HTTP webhook hooks on the resource and returns the persisted stage. */
  private static PipelineWebhookHooksIr attachWebhookHooks(
      PipelineResourceIr resource, String method, String pre, String post) {
    PipelineWebhookHooksIr stored = new PipelineWebhookHooksIr();
    stored.setPreUrl(pre);
    stored.setPostUrl(post);
    stored.setHttpMethod(
        StringUtils.isBlank(method) ? "POST" : method.trim().toUpperCase(Locale.ROOT));
    resource.setWebhookHooks(stored);
    return stored;
  }

  /** Converts the persisted webhook hooks stage back to the REST echo shape. */
  private static PipelineWebhookHooks toWebhookHooksResponse(PipelineWebhookHooksIr stored) {
    PipelineWebhookHooks saved = new PipelineWebhookHooks();
    saved.setPreUrl(stored.getPreUrl());
    saved.setPostUrl(stored.getPostUrl());
    saved.setHttpMethod(stored.getHttpMethod());
    return saved;
  }

  @Override
  public PipelineHooks getHooks(URI baseUri, String appName, String resourceName) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    PSSecurityToken tok = currentHooksToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument nativeDoc = ir.load(name).orElse(null);
      PipelineResourceIr nativeRes =
          nativeDoc != null ? nativeDoc.findResource(resource) : null;
      if (nativeRes != null && nativeRes.getHooks() != null) {
        return toHooksResponse(nativeRes.getHooks());
      }
      PSApplication classicApp = applicationLoader.apply(name, tok);
      PSDataSet classicDs = findClassicDataSet(classicApp, resource);
      if (classicDs == null) {
        // Native resource exists (saved by another stage) without persisted hooks: report
        // empty hooks rather than 404; neither native nor classic resource means not found.
        return nativeRes != null ? new PipelineHooks() : null;
      }
      PipelineIrDocument imported = ir.importClassicApplication(classicApp);
      PipelineResourceIr importedRes = imported.findResource(resource);
      return importedRes != null ? toHooksResponse(importedRes.getHooks()) : new PipelineHooks();
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to load pipeline hooks";
      if (isNotFoundMessage(msg)) {
        return null;
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  @Override
  public PipelineHooks putHooks(
      URI baseUri, String appName, String resourceName, PipelineHooks hooks) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    if (hooks == null) {
      throw new WebApplicationException("Pipeline hooks body is required", 400);
    }
    PipelineHooksIr irHooks = toHooksIr(hooks);
    try {
      PSPipelineHooksValidator.validate(irHooks);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid pipeline hooks", 400);
    }
    PSSecurityToken tok = currentHooksToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreateQueryResource(doc, resource);
      resourceIr.setHooks(irHooks);
      ir.save(doc);
      return toHooksResponse(irHooks);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist pipeline hooks";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: lifecycle hook read/write requires a current request security token. */
  private static PSSecurityToken currentHooksToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline hooks access");
    }
    return req.getSecurityToken();
  }

  /** Converts the persisted lifecycle hooks IR back to the REST echo shape. */
  private static PipelineHooks toHooksResponse(PipelineHooksIr stored) {
    PipelineHooks out = new PipelineHooks();
    if (stored == null) {
      return out;
    }
    out.setPre(toHookListResponse(stored.getPre()));
    out.setPost(toHookListResponse(stored.getPost()));
    return out;
  }

  private static List<PipelineHook> toHookListResponse(List<PipelineHookIr> hooks) {
    List<PipelineHook> out = new ArrayList<>();
    if (hooks == null) {
      return out;
    }
    for (PipelineHookIr hook : hooks) {
      if (hook == null) {
        continue;
      }
      PipelineHook dto = new PipelineHook();
      dto.setName(blankToNull(hook.getName()));
      dto.setExtensionRef(hook.getExtensionRef() != null ? hook.getExtensionRef().trim() : null);
      dto.setCondition(blankToNull(hook.getCondition()));
      dto.setOnError(hook.resolvedOnError());
      List<PipelineHookParam> params = new ArrayList<>();
      if (hook.getParameters() != null) {
        for (PipelineHookParamIr param : hook.getParameters()) {
          if (param == null) {
            continue;
          }
          PipelineHookParam p = new PipelineHookParam();
          p.setName(param.getName() != null ? param.getName().trim() : null);
          p.setValue(param.getValue());
          p.setSource(param.resolvedSource());
          p.setValueType(param.resolvedValueType());
          params.add(p);
        }
      }
      dto.setParameters(params);
      out.add(dto);
    }
    return out;
  }

  /** Normalizes a REST hooks body into validated IR hooks. */
  private static PipelineHooksIr toHooksIr(PipelineHooks body) {
    PipelineHooksIr out = new PipelineHooksIr();
    out.setPre(toHookListIr(body.getPre()));
    out.setPost(toHookListIr(body.getPost()));
    return out;
  }

  private static List<PipelineHookIr> toHookListIr(List<PipelineHook> hooks) {
    List<PipelineHookIr> out = new ArrayList<>();
    if (hooks == null) {
      return out;
    }
    for (PipelineHook dto : hooks) {
      out.add(dto == null ? null : toHookIr(dto));
    }
    return out;
  }

  private static PipelineHookIr toHookIr(PipelineHook dto) {
    PipelineHookIr hook = new PipelineHookIr();
    hook.setName(dto.getName() != null ? blankToNull(dto.getName().trim()) : null);
    hook.setExtensionRef(dto.getExtensionRef() != null ? dto.getExtensionRef().trim() : null);
    hook.setCondition(
        dto.getCondition() != null ? blankToNull(dto.getCondition().trim()) : null);
    hook.setOnError(normalizedPolicy(dto.getOnError()));
    List<PipelineHookParamIr> params = new ArrayList<>();
    if (dto.getParameters() != null) {
      for (PipelineHookParam dtoParam : dto.getParameters()) {
        params.add(dtoParam == null ? null : toHookParamIr(dtoParam));
      }
    }
    hook.setParameters(params);
    return hook;
  }

  private static PipelineHookParamIr toHookParamIr(PipelineHookParam dto) {
    PipelineHookParamIr param = new PipelineHookParamIr();
    param.setName(dto.getName() != null ? dto.getName().trim() : null);
    String normalizedSource = normalizedSource(dto.getSource());
    param.setSource(normalizedSource);
    String rawValue = dto.getValue();
    if (!PipelineHookParamIr.SOURCE_LITERAL.equals(normalizedSource) && rawValue != null) {
      rawValue = rawValue.trim();
    }
    param.setValue(rawValue);
    param.setValueType(normalizedValueType(dto.getValueType()));
    return param;
  }

  private static String normalizedPolicy(String raw) {
    return StringUtils.isBlank(raw)
        ? PipelineHookIr.ON_ERROR_FAIL
        : raw.trim().toUpperCase(Locale.ROOT);
  }

  private static String normalizedSource(String raw) {
    return StringUtils.isBlank(raw)
        ? PipelineHookParamIr.SOURCE_LITERAL
        : raw.trim().toUpperCase(Locale.ROOT);
  }

  private static String normalizedValueType(String raw) {
    return StringUtils.isBlank(raw)
        ? PipelineHookParamIr.TYPE_STRING
        : raw.trim().toUpperCase(Locale.ROOT);
  }

  @Override
  public PipelineFilterGroup putFilterGroup(
      URI baseUri, String appName, String resourceName, PipelineFilterGroup group) {
    requireAdmin();
    String app = requireValidApplicationName(appName);
    String resource = requireValidResourceName(resourceName);
    if (group == null) {
      throw new WebApplicationException("Filter group body is required", 400);
    }
    FilterGroupIr irGroup = toFilterGroupIr(group);
    requireValidFilterGroup(irGroup);
    PSSecurityToken tok = currentFilterGroupPersistToken();
    String name = resolveApplicationName(app, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resourceIr = findOrCreateQueryResource(doc, resource);
      attachFilterGroupStage(resourceIr, irGroup);
      ir.save(doc);
      return fromFilterGroupIr(irGroup);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist filter group";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: validates the normalized filter group IR before anything is persisted. */
  private static void requireValidFilterGroup(FilterGroupIr irGroup) {
    try {
      PSPipelineFilterGroup.validate(irGroup);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid filter group", 400);
    }
  }

  /** Guard: filter group persist requires a current request security token. */
  private static PSSecurityToken currentFilterGroupPersistToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline filter group persist");
    }
    return req.getSecurityToken();
  }

  /**
   * Attaches the WHERE selector stage to the resource. When a local HTTP tank is already present,
   * its URL is re-validated and the identity mapper is ensured.
   */
  private static void attachFilterGroupStage(PipelineResourceIr resource, FilterGroupIr irGroup)
      throws PSPipelineIrException {
    PipelineStagesIr stages =
        resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
    BackendTankStageIr backend = stages.getBackendTank();
    if (backend != null && backend.isHttpAdapter()) {
      if (StringUtils.isNotBlank(backend.getUrl())) {
        PSPipelineHttpUrl.requireSafe(backend.getUrl());
      }
      ensureHttpIdentityMapper(stages);
    }
    SelectorStageIr selector =
        stages.getSelector() != null ? stages.getSelector() : new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    selector.setFilterGroup(irGroup);
    selector.setWhereClauses(flattenPredicates(irGroup));
    stages.setSelector(selector);
    resource.setStages(stages);
  }

  @Override
  public PipelineMapper putMapper(
      URI baseUri, String appName, String resourceName, PipelineMapper body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    requireMapperBody(body);
    List<PipelineMapperEntry> rows =
        body.getMappings() != null ? body.getMappings() : List.of();
    MapperStageIr stage = toMapperStageIr(rows, body.getAllowEmptyDocReturn());
    PSSecurityToken tok = currentMapperToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportMapperDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateQueryResource(doc, safeResource);
      // MAP-08: validate against the resource's current backend tank and enabled JSON Schema
      // contract before anything is persisted (fail-closed 400 naming the offending row).
      requireValidMappingsAgainstTankAndSchema(
          resource, rows, ir != null ? ir.getStoreBaseDir() : null);
      attachMapperStage(resource, stage);
      ir.save(doc);
      return fromMapperStageIr(stage);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist mapper mappings";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: a missing mapper body fails closed with 400. */
  private static void requireMapperBody(PipelineMapper body) {
    if (body == null) {
      throw new WebApplicationException("Mapper body is required", 400);
    }
  }

  /** Guard: mapper persist requires a current request security token. */
  private static PSSecurityToken currentMapperToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline mapper persist");
    }
    return req.getSecurityToken();
  }

  /** Loads the native IR document, importing the classic application on first persist. */
  private PipelineIrDocument loadOrImportMapperDocument(
      IPSPipelineIrService ir, String name, PSSecurityToken tok) throws PSPipelineIrException {
    return loadOrImportPipelineDocument(ir, name, tok);
  }

  /** Attaches the mapper stage to the resource, creating the stages holder when absent. */
  private static void attachMapperStage(PipelineResourceIr resource, MapperStageIr stage) {
    PipelineStagesIr stages =
        resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
    stages.setMapper(stage);
    resource.setStages(stages);
  }

  /**
   * Normalize REST mapper rows into an IR mapper stage. Blank backend kinds default to {@code
   * OTHER}; row order is preserved. Shape validation already ran in {@link
   * PipelineMapper#requireWriteFields}; this is the normalization + conversion step.
   */
  static MapperStageIr toMapperStageIr(
      List<PipelineMapperEntry> rows, Boolean allowEmptyDocReturn) {
    MapperStageIr stage = new MapperStageIr();
    stage.setPresent(true);
    stage.setAllowEmptyDocReturn(Boolean.TRUE.equals(allowEmptyDocReturn));
    List<MappingEntryIr> entries = new ArrayList<>();
    if (rows != null) {
      for (int i = 0; i < rows.size(); i++) {
        PipelineMapperEntry row = rows.get(i);
        if (row == null) {
          continue;
        }
        entries.add(toMappingEntryIr(row, i + 1));
      }
    }
    stage.setMappings(entries);
    return stage;
  }

  /** Convert one REST mapper row to IR (trimmed fields + normalized backend kind). */
  private static MappingEntryIr toMappingEntryIr(PipelineMapperEntry row, int rowNumber) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(row.getDocumentField() != null ? row.getDocumentField().trim() : "");
    entry.setBackend(row.getBackend() != null ? row.getBackend().trim() : "");
    entry.setBackendKind(normalizeBackendKind(row.getBackendKind()));
    applyRowConditionAndTransform(entry, row, rowNumber);
    return entry;
  }

  /**
   * Validate and apply a row's MAP-05 condition + MAP-04 transform (fail closed here as well as
   * in the REST DTO checks, so direct adaptor calls cannot persist an invalid row).
   */
  private static void applyRowConditionAndTransform(
      MappingEntryIr entry, PipelineMapperEntry row, int rowNumber) {
    String condition = row.getCondition() != null ? row.getCondition().trim() : "";
    List<String> args = row.getTransformArgs() != null ? row.getTransformArgs() : List.of();
    try {
      if (!condition.isEmpty()) {
        PSPipelineMappingEvaluator.validateCondition(condition);
      }
      PSPipelineMappingEvaluator.validateTransform(row.getTransform(), args);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException("Mapping row " + rowNumber + ": " + e.getMessage(), 400);
    }
    entry.setCondition(condition.isEmpty() ? null : condition);
    String transform = PSPipelineMappingEvaluator.normalizeTransform(row.getTransform());
    entry.setTransform(transform.isEmpty() ? null : transform);
    entry.setTransformArgs(new ArrayList<>(args));
  }

  /**
   * MAP-08 save-time validation: every mapping row must agree with the resource's current backend
   * tank and (when opted in) Page Tank JSON Schema contract. Fail-closed {@code 400} messages name
   * the 1-based row. Rules, in order: duplicate document fields; document fields absent from the
   * enabled JSON Schema — inline, or {@code jsonSchemaRef}-backed when no inline schema is set
   * (#8529) — (property paths, nested or flat-leaf spellings; classic {@code @} attribute segments
   * match their bare leaf); {@code COLUMN} backends whose qualifier does not resolve to a backend
   * tank table, and — for datasource-bound tanks, mirroring UPD-03 — columns missing from live JDBC
   * metadata. Resources without a SQL tank tables list or without an enabled JSON Schema keep
   * shape-only validation, so classic-imported resources authored before either contract existed
   * still save. A configured-but-unresolvable {@code jsonSchemaRef} (missing file, store escape,
   * oversize, invalid schema) fails closed at save instead of silently skipping the check.
   */
  private void requireValidMappingsAgainstTankAndSchema(
      PipelineResourceIr resource, List<PipelineMapperEntry> rows, Path storeBaseDir) {
    if (rows == null || rows.isEmpty()) {
      return;
    }
    requireNoDuplicateDocumentFields(rows);
    requireDocumentFieldsInJsonSchema(resource, rows, storeBaseDir);
    requireBackendsInTank(resource, rows);
  }

  /** MAP-08: a document field may be mapped once per resource (exact match after trimming). */
  private static void requireNoDuplicateDocumentFields(List<PipelineMapperEntry> rows) {
    Map<String, Integer> firstRowByField = new LinkedHashMap<>();
    for (int i = 0; i < rows.size(); i++) {
      PipelineMapperEntry row = rows.get(i);
      if (row == null) {
        continue;
      }
      String field = row.getDocumentField() != null ? row.getDocumentField().trim() : "";
      if (field.isEmpty()) {
        continue; // Blank-shape rejection is owned by the REST DTO checks.
      }
      Integer first = firstRowByField.putIfAbsent(field, i + 1);
      if (first != null) {
        throw new WebApplicationException(
            "Mapping row " + (i + 1) + ": documentField '" + field + "' duplicates row " + first,
            400);
      }
    }
  }

  /** Document-field universe extracted from an inline JSON Schema contract. */
  private static final class JsonSchemaUniverse {
    final Set<String> paths = new HashSet<>();
    final Set<String> leaves = new HashSet<>();
  }

  /**
   * MAP-08: when the resource Page Tank carries an enabled JSON Schema, every mapping document
   * field must name a schema property — as a full nested path ({@code a.b}, {@code a/b}, {@code
   * $.a.b}) or, for flat fields, as a leaf property name anywhere in the schema. Inline {@code
   * jsonSchema} wins; a {@code jsonSchemaRef}-only contract is loaded from the pipeline IR store
   * with the same traversal-guarded, size-capped loader the runtime uses at execute time (#8529),
   * so ref-backed resources no longer skip document-field validation at save.
   */
  private static void requireDocumentFieldsInJsonSchema(
      PipelineResourceIr resource, List<PipelineMapperEntry> rows, Path storeBaseDir) {
    PageTankStageIr pageTank =
        resource != null && resource.getStages() != null
            ? resource.getStages().getPageTank()
            : null;
    if (pageTank == null || !pageTank.isPresent() || !pageTank.isJsonSchemaEnabled()) {
      return;
    }
    String schemaText = enabledJsonSchemaText(pageTank, storeBaseDir);
    if (schemaText == null) {
      return; // Enabled but no contract text configured: legacy shape-only validation.
    }
    JsonSchemaUniverse universe;
    try {
      universe =
          jsonSchemaUniverse(PSPipelineJsonSchemaValidator.parseSchema(schemaText));
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          "Page tank JSON Schema is invalid: " + e.getMessage(), 400);
    }
    if (universe.paths.isEmpty()) {
      return; // No property universe to validate against (free-form schema).
    }
    for (int i = 0; i < rows.size(); i++) {
      requireRowDocumentFieldInUniverse(i + 1, rows.get(i), universe);
    }
  }

  /**
   * Resolve the enabled contract text for MAP-08: inline schema wins (runtime parity); otherwise
   * a configured {@code jsonSchemaRef} is loaded fail-closed from the IR store (#8529). Returns
   * {@code null} only when neither is configured.
   */
  private static String enabledJsonSchemaText(PageTankStageIr pageTank, Path storeBaseDir) {
    if (pageTank.getJsonSchema() != null && !pageTank.getJsonSchema().isBlank()) {
      return pageTank.getJsonSchema();
    }
    String ref = pageTank.getJsonSchemaRef();
    if (ref == null || ref.isBlank()) {
      return null;
    }
    try {
      return PSPipelineJsonSchemaRefLoader.load(storeBaseDir, ref.trim());
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    }
  }

  /** MAP-08 per-row schema check: full nested path, or flat leaf name for single segments. */
  private static void requireRowDocumentFieldInUniverse(
      int rowNumber, PipelineMapperEntry row, JsonSchemaUniverse universe) {
    if (row == null) {
      return;
    }
    String field = row.getDocumentField() != null ? row.getDocumentField().trim() : "";
    if (field.isEmpty()) {
      return;
    }
    List<String> segments = normalizedDocSegments(field);
    // Separator/marker-only fields ("/", "$.", "@") name no schema property: fail closed.
    boolean accepted =
        !segments.isEmpty()
            && (universe.paths.contains(String.join(".", segments))
                || (segments.size() == 1 && universe.leaves.contains(segments.get(0))));
    if (!accepted) {
      throw new WebApplicationException(
          "Mapping row "
              + rowNumber
              + ": documentField '"
              + field
              + "' is not in the page tank JSON Schema",
          400);
    }
  }

  /** Collect property paths/leaves from a parsed JSON Schema (properties, items, combinators). */
  private static JsonSchemaUniverse jsonSchemaUniverse(Map<String, Object> root) {
    JsonSchemaUniverse universe = new JsonSchemaUniverse();
    collectSchemaProperties(root, List.of(), universe, 0);
    return universe;
  }

  private static void collectSchemaProperties(
      Object node, List<String> prefix, JsonSchemaUniverse universe, int depth) {
    if (!(node instanceof Map<?, ?> map) || depth > 32) {
      return;
    }
    Object properties = map.get("properties");
    if (properties instanceof Map<?, ?> props) {
      for (Map.Entry<?, ?> entry : props.entrySet()) {
        String key = String.valueOf(entry.getKey());
        List<String> child = new ArrayList<>(prefix);
        child.add(key);
        universe.paths.add(String.join(".", child));
        universe.leaves.add(key);
        collectSchemaProperties(entry.getValue(), child, universe, depth + 1);
      }
    }
    collectSchemaProperties(map.get("items"), prefix, universe, depth + 1);
    for (String combinator : List.of("allOf", "anyOf", "oneOf")) {
      if (map.get(combinator) instanceof List<?> subschemas) {
        for (Object sub : subschemas) {
          collectSchemaProperties(sub, prefix, universe, depth + 1);
        }
      }
    }
  }

  /**
   * Normalize a mapping document field to comparable segments: leading {@code $}/{@code /}
   * markers dropped, {@code /} and {@code .} separators split (the spellings the runtime
   * projection accepts), and classic {@code @} attribute markers stripped per segment.
   */
  private static List<String> normalizedDocSegments(String field) {
    String value = field.trim();
    if (value.startsWith("$.")) {
      value = value.substring(2);
    } else if (value.startsWith("$")) {
      value = value.substring(1);
    }
    List<String> segments = new ArrayList<>();
    for (String raw : value.split("[/.]")) {
      String segment = raw.trim();
      if (segment.startsWith("@")) {
        segment = segment.substring(1);
      }
      if (!segment.isEmpty()) {
        segments.add(segment);
      }
    }
    return segments;
  }

  /**
   * MAP-08 backend-tank validation: {@code COLUMN} backends must resolve against the resource SQL
   * backend tank — qualified backends ({@code alias.column}) must name a tank table, and when the
   * tank is datasource-bound the column must exist in live JDBC metadata (the UPD-03 precedent).
   * Unqualified backends on multi-table tanks must exist in at least one tank table. EXTENSION and
   * OTHER rows are not column-checked.
   */
  private void requireBackendsInTank(PipelineResourceIr resource, List<PipelineMapperEntry> rows) {
    BackendTankStageIr tank = resourceTank(resource);
    if (tank == null || tank.isHttpAdapter()) {
      return;
    }
    List<BackendTableRefIr> tables = tankTableRefsOrEmpty(tank);
    if (tables.isEmpty()) {
      return;
    }
    boolean live = hasLiveSqlBinding(tank);
    String datasourceId = live ? tank.getDatasourceId().trim() : null;
    // Allow-list the datasource only when a COLUMN row will actually read live metadata, so
    // EXTENSION/OTHER-only saves are not rejected for an unbound tank datasource.
    if (live && hasColumnRow(rows)) {
      requireAllowListedDatasource(datasourceId);
    }
    requireColumnBackendsInTank(rows, tables, live, datasourceId, new HashMap<>());
  }

  /** Non-blank backend tank table refs, in tank order (MAP-08 qualifier resolution set). */
  private static List<BackendTableRefIr> tankTableRefsOrEmpty(BackendTankStageIr tank) {
    List<BackendTableRefIr> tables = new ArrayList<>();
    for (BackendTableRefIr ref : tankTables(tank)) {
      if (ref != null && StringUtils.isNotBlank(ref.getTable())) {
        tables.add(ref);
      }
    }
    return tables;
  }

  /** Validate every COLUMN row backend against the tank tables (and live metadata when bound). */
  private void requireColumnBackendsInTank(
      List<PipelineMapperEntry> rows,
      List<BackendTableRefIr> tables,
      boolean live,
      String datasourceId,
      Map<String, TableMetadata> metaByTable) {
    for (int i = 0; i < rows.size(); i++) {
      PipelineMapperEntry row = rows.get(i);
      if (row == null || !MappingEntryIr.BACKEND_KIND_COLUMN.equals(normalizeBackendKind(row.getBackendKind()))) {
        continue;
      }
      String backend = row.getBackend() != null ? row.getBackend().trim() : "";
      if (backend.isEmpty()) {
        continue; // Blank-shape rejection is owned by the REST DTO checks.
      }
      requireBackendRowInTank(i + 1, backend, tables, live, datasourceId, metaByTable);
    }
  }

  /** True when any row carries a COLUMN backend (the only kind MAP-08 reads live metadata for). */
  private static boolean hasColumnRow(List<PipelineMapperEntry> rows) {
    for (PipelineMapperEntry row : rows) {
      if (row != null
          && MappingEntryIr.BACKEND_KIND_COLUMN.equals(normalizeBackendKind(row.getBackendKind()))) {
        return true;
      }
    }
    return false;
  }

  /** Validate one COLUMN backend against the tank tables (and live metadata when bound). */
  private void requireBackendRowInTank(
      int rowNumber,
      String backend,
      List<BackendTableRefIr> tables,
      boolean live,
      String datasourceId,
      Map<String, TableMetadata> metaByTable) {
    int dot = backend.indexOf('.');
    String qualifier = dot > 0 ? backend.substring(0, dot).trim() : "";
    String bare = dot > 0 ? backend.substring(dot + 1).trim() : backend;
    if (bare.isEmpty()) {
      throw new WebApplicationException(
          "Mapping row " + rowNumber + ": backend '" + backend + "' has no column", 400);
    }
    List<BackendTableRefIr> targets =
        qualifier.isEmpty() ? tables : List.of(resolveTankTable(rowNumber, qualifier, tables));
    if (!live) {
      return;
    }
    requireLiveColumnExists(rowNumber, qualifier, bare, targets, datasourceId, metaByTable);
  }

  /** Resolve a COLUMN backend qualifier to its unique tank table (alias or physical name). */
  private static BackendTableRefIr resolveTankTable(
      int rowNumber, String qualifier, List<BackendTableRefIr> tables) {
    BackendTableRefIr resolved = null;
    for (BackendTableRefIr ref : tables) {
      if (!qualifier.equalsIgnoreCase(effectiveTableAlias(ref))
          && !qualifier.equalsIgnoreCase(ref.getTable().trim())) {
        continue;
      }
      if (resolved != null) {
        throw new WebApplicationException(
            "Mapping row " + rowNumber + ": backend qualifier '" + qualifier + "' is ambiguous",
            400);
      }
      resolved = ref;
    }
    if (resolved == null) {
      throw new WebApplicationException(
          "Mapping row "
              + rowNumber
              + ": backend qualifier '"
              + qualifier
              + "' does not match a backend tank table",
          400);
    }
    return resolved;
  }

  /** MAP-08 live check: the bare column must exist in the resolved table(s) metadata. */
  private void requireLiveColumnExists(
      int rowNumber,
      String qualifier,
      String bare,
      List<BackendTableRefIr> targets,
      String datasourceId,
      Map<String, TableMetadata> metaByTable) {
    for (BackendTableRefIr ref : targets) {
      String table = ref.getTable().trim();
      TableMetadata meta =
          metaByTable.computeIfAbsent(
              table.toUpperCase(Locale.ROOT),
              t -> readKeyTableMetadataOrFail(datasourceId, ref.getTable().trim()));
      if (containsIgnoreCase(meta.columns(), bare)) {
        return;
      }
    }
    if (!qualifier.isEmpty()) {
      throw new WebApplicationException(
          "Mapping row "
              + rowNumber
              + ": backend column '"
              + bare
              + "' does not exist in table '"
              + targets.get(0).getTable().trim()
              + "'",
          400);
    }
    throw new WebApplicationException(
        "Mapping row "
            + rowNumber
            + ": backend column '"
            + bare
            + "' does not exist in any backend tank table",
        400);
  }

  /** Case-insensitive membership for live column lists. */
  private static boolean containsIgnoreCase(List<String> values, String wanted) {
    if (values == null) {
      return false;
    }
    for (String value : values) {
      if (value != null && value.trim().equalsIgnoreCase(wanted)) {
        return true;
      }
    }
    return false;
  }

  /** Normalize a backend kind token; blank becomes {@code OTHER}. */
  static String normalizeBackendKind(String backendKind) {
    if (StringUtils.isBlank(backendKind)) {
      return MappingEntryIr.BACKEND_KIND_OTHER;
    }
    String normalized = backendKind.trim().toUpperCase(Locale.ROOT);
    if (MappingEntryIr.BACKEND_KIND_COLUMN.equals(normalized)
        || MappingEntryIr.BACKEND_KIND_EXTENSION.equals(normalized)) {
      return normalized;
    }
    return MappingEntryIr.BACKEND_KIND_OTHER;
  }

  /** Convert a persisted IR mapper stage back to the REST echo shape. */
  static PipelineMapper fromMapperStageIr(MapperStageIr stage) {
    PipelineMapper out = new PipelineMapper();
    out.setAllowEmptyDocReturn(stage != null && stage.isAllowEmptyDocReturn());
    List<PipelineMapperEntry> rows = new ArrayList<>();
    if (stage != null && stage.getMappings() != null) {
      for (MappingEntryIr entry : stage.getMappings()) {
        if (entry != null) {
          rows.add(toMapperEntry(entry));
        }
      }
    }
    out.setMappings(rows);
    return out;
  }

  /** Convert one persisted IR mapping entry to its REST echo row, eliding blank optional fields. */
  private static PipelineMapperEntry toMapperEntry(MappingEntryIr entry) {
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField(entry.getDocumentField());
    row.setBackend(entry.getBackend());
    row.setBackendKind(entry.getBackendKind());
    if (entry.getCondition() != null && !entry.getCondition().isBlank()) {
      row.setCondition(entry.getCondition());
    }
    if (entry.getTransform() != null && !entry.getTransform().isBlank()) {
      row.setTransform(entry.getTransform());
    }
    if (entry.getTransformArgs() != null && !entry.getTransformArgs().isEmpty()) {
      row.setTransformArgs(new ArrayList<>(entry.getTransformArgs()));
    }
    return row;
  }

  @Override
  public PipelineUpdater putUpdater(
      URI baseUri, String appName, String resourceName, PipelineUpdater body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    requireUpdaterBody(body);
    UpdaterStageIr stage = toUpdaterStageIr(body);
    PSSecurityToken tok = currentUpdaterToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateUpdateResource(doc, safeResource);
      requireUpdateKindForUpdater(resource);
      requireValidKeyColumns(resource, stage);
      requireUniqueIndexKeyColumns(resource, stage);
      attachUpdaterStage(resource, stage);
      ir.save(doc);
      return fromUpdaterStageIr(stage);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist updater policy";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: a missing updater body fails closed with 400. */
  private static void requireUpdaterBody(PipelineUpdater body) {
    if (body == null) {
      throw new WebApplicationException("Updater body is required", 400);
    }
  }

  /** Guard: updater persist requires a current request security token. */
  private static PSSecurityToken currentUpdaterToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline updater persist");
    }
    return req.getSecurityToken();
  }

  /**
   * Finds the update-kind resource backing update-scoped persist, creating it when absent.
   *
   * <p>A {@code QUERY} kind is promoted to {@code UPDATE} here: the sibling Developer-chrome
   * editors (mapper, filter, result page) scaffold fresh resources as {@code QUERY}, and the
   * documented authoring order is mapper mappings first, updater keys second — on the same
   * resource. Saving an updater policy is the caller's explicit declaration of update intent,
   * and after promotion the policy takes runtime effect on the update path (so this is not
   * the no-effect success #7464 guarded against). {@code BINARY} and {@code CONTENT_EDITOR}
   * kinds are left untouched for the call-site guards to reject with 400.
   *
   * <p>HTTP-backed tanks promote at most to a state the runtime can serve (parent #1690): the
   * tank must already declare a write method (POST / PUT / PATCH / DELETE) before an updater
   * policy is saved on it. Promoting a GET/unset HTTP tank would convert a working query
   * resource into an UPDATE resource the runtime refuses to mutate (the same no-effect class as
   * #7464), so that combination fails closed with 400 instead.
   */
  private static PipelineResourceIr findOrCreateUpdateResource(
      PipelineIrDocument doc, String safeResource) {
    PipelineResourceIr resource = doc.findResource(safeResource);
    if (resource == null) {
      resource = new PipelineResourceIr();
      resource.setName(safeResource);
      resource.setKind(PipelineResourceIr.KIND_UPDATE);
      doc.getResources().add(resource);
    }
    if (hasHttpBackendTank(resource)
        && !PSPipelineHttpAdapter.isHttpWriteMethod(
            resource.getStages().getBackendTank().getHttpMethod())) {
      throw new WebApplicationException(
          "HTTP-backed resources need a write method (POST, PUT, PATCH, or DELETE)"
              + " on the HTTP datasource before saving an update policy",
          400);
    }
    if (resource.getKind() == null
        || PipelineResourceIr.KIND_UNKNOWN.equals(resource.getKind())
        || PipelineResourceIr.KIND_QUERY.equals(resource.getKind())) {
      resource.setKind(PipelineResourceIr.KIND_UPDATE);
    }
    return resource;
  }

  /**
   * True when the resource carries an HTTP/REST backend tank. Used by the transaction-mode guard:
   * HTTP mutations are single outbound calls, so SQL transaction semantics never apply (parent
   * #1690 — the runtime serves these resources through the HTTP mutation path).
   */
  private static boolean hasHttpBackendTank(PipelineResourceIr resource) {
    if (resource == null || resource.getStages() == null) {
      return false;
    }
    return resource.getStages().getBackendTank() != null
        && resource.getStages().getBackendTank().isHttpAdapter();
  }

  /**
   * Guard: updater persist only applies to update-kind resources — the runtime reads the
   * updater stage solely on the update mutation path. {@code BINARY}, {@code CONTENT_EDITOR},
   * and other incompatible kinds fail closed with 400 naming the expected UPDATE kind instead
   * of persisting a policy that would have no runtime effect. ({@code QUERY} never reaches
   * this guard via {@link #putUpdater}: {@link #findOrCreateUpdateResource} promotes it to
   * {@code UPDATE}, since saving an updater policy declares update intent.)
   */
  private static void requireUpdateKindForUpdater(PipelineResourceIr resource) {
    if (resource == null || !PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      String found = resource == null || resource.getKind() == null ? "none" : resource.getKind();
      throw new WebApplicationException(
          "Updater policy applies to update-kind resources only"
              + " (expected UPDATE, found " + found + ")",
          400);
    }
  }

  /** Attaches the updater stage to the resource, creating the stages holder when absent. */
  private static void attachUpdaterStage(PipelineResourceIr resource, UpdaterStageIr stage) {    PipelineStagesIr stages =
        resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
    stages.setUpdater(stage);
    resource.setStages(stages);
  }

  /**
   * Normalize REST updater flags into an IR updater stage. Omitted flags default to {@code
   * false}; all-false persists a fully locked resource (present, no operations allowed). Key
   * columns are carried over verbatim here and validated fail-closed by {@link
   * #requireValidKeyColumns(PipelineResourceIr, UpdaterStageIr)} once the backing resource (and
   * its mapped backend columns) is known.
   */
  static UpdaterStageIr toUpdaterStageIr(PipelineUpdater body) {
    UpdaterStageIr stage = new UpdaterStageIr();
    stage.setPresent(true);
    stage.setAllowInsert(Boolean.TRUE.equals(body.getAllowInsert()));
    stage.setAllowUpdate(Boolean.TRUE.equals(body.getAllowUpdate()));
    stage.setAllowDelete(Boolean.TRUE.equals(body.getAllowDelete()));
    stage.setKeyColumns(body.getKeyColumns());
    return stage;
  }

  /**
   * Fail-closed key-column validation (UPD-03) against the resource's known backend column
   * universe (mapper {@code COLUMN} backends, case-insensitive, mirroring execute-time {@code
   * resolveKeySpec}). Blank entries, case-insensitive duplicates, keys unknown to the resource,
   * and keys supplied when the resource has no mapped backend columns are all 400. An empty key
   * list is valid (no row-identity constraint persisted). Order is preserved; stored entries are
   * trimmed. Single-table resources may qualify keys ({@code ALIAS.COLUMN}, the classic-import
   * shape) and compare on the bare column name; multi-table tanks (TXN-02) require every key to be
   * table-qualified as {@code alias.column} (or physical table name), resolving to a mapped column
   * on that table — missing or ambiguous qualifiers fail closed with 400.
   */
  static void requireValidKeyColumns(PipelineResourceIr resource, UpdaterStageIr stage) {
    List<BackendTableRefIr> multiTables = multiTableBackendRefs(resource);
    List<String> ordered = normalizeOrderedKeyColumns(stage.getKeyColumns(), multiTables);
    if (ordered.isEmpty()) {
      stage.setKeyColumns(ordered);
      return;
    }
    if (multiTables != null) {
      requireValidMultiTableKeyColumns(resource, multiTables, ordered);
    } else {
      requireValidSingleTableKeyColumns(resource, ordered);
    }
    stage.setKeyColumns(ordered);
  }

  /**
   * Trim entries, reject blanks, and reject case-insensitive duplicates (resolved-table-scoped
   * for multi-table tanks, bare-column-scoped otherwise), preserving order.
   */
  private static List<String> normalizeOrderedKeyColumns(
      List<String> raw, List<BackendTableRefIr> multiTables) {
    List<String> ordered = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < raw.size(); i++) {
      String entry = raw.get(i) != null ? raw.get(i).trim() : "";
      if (entry.isEmpty()) {
        throw new WebApplicationException(
            "Updater keyColumns entry " + (i + 1) + " is blank", 400);
      }
      if (!seen.add(keyDedupeKey(multiTables, entry))) {
        throw new WebApplicationException(
            "Updater keyColumns entry is duplicated: " + entry, 400);
      }
      ordered.add(entry);
    }
    return ordered;
  }

  /** Case-insensitive dedupe identity for one trimmed key entry (see {@link #normalizeOrderedKeyColumns}). */
  private static String keyDedupeKey(List<BackendTableRefIr> multiTables, String entry) {
    if (multiTables == null) {
      return bareColumnName(entry).toUpperCase(Locale.ROOT);
    }
    BackendTableRefIr ref = resolveMultiTableKeyRef(multiTables, entry);
    return effectiveTableAlias(ref).toUpperCase(Locale.ROOT)
        + "."
        + bareColumnName(entry).toUpperCase(Locale.ROOT);
  }

  /** Helper: reject mapped-column mismatches for single-table keys (bare column comparison). */
  private static void requireValidSingleTableKeyColumns(
      PipelineResourceIr resource, List<String> ordered) {
    Set<String> universe = mappedBackendColumns(resource);
    if (universe.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns require mapped backend columns on this resource:"
              + " persist mapper COLUMN mappings first",
          400);
    }
    List<String> unknown = new ArrayList<>();
    for (String key : ordered) {
      if (!universe.contains(bareColumnName(key).toUpperCase(Locale.ROOT))) {
        unknown.add(key);
      }
    }
    if (!unknown.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns do not match mapped backend columns: "
              + String.join(", ", unknown),
          400);
    }
  }

  /** Helper: reject mapped-column mismatches for multi-table qualified keys. */
  private static void requireValidMultiTableKeyColumns(
      PipelineResourceIr resource, List<BackendTableRefIr> tables, List<String> ordered) {
    Map<String, Set<String>> columnsByTable = mappedBackendColumnsByTable(resource, tables);
    List<String> unknown = new ArrayList<>();
    for (String key : ordered) {
      BackendTableRefIr ref = resolveMultiTableKeyRef(tables, key);
      Set<String> cols = columnsByTable.get(effectiveTableAlias(ref).toUpperCase(Locale.ROOT));
      if (cols == null || !cols.contains(bareColumnName(key).toUpperCase(Locale.ROOT))) {
        unknown.add(key);
      }
    }
    if (!unknown.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns do not match mapped backend columns: "
              + String.join(", ", unknown),
          400);
    }
  }

  /** Non-empty backend tables when this resource carries a multi-table SQL tank, else null. */
  private static List<BackendTableRefIr> multiTableBackendRefs(PipelineResourceIr resource) {
    BackendTankStageIr tank = resourceTank(resource);
    if (tank == null || tank.isHttpAdapter()) {
      return null;
    }
    List<BackendTableRefIr> refs = new ArrayList<>();
    for (BackendTableRefIr t : tankTables(tank)) {
      if (t != null) {
        refs.add(t);
      }
    }
    return refs.size() > 1 ? refs : null;
  }

  /** Resolve a multi-table key qualifier strictly (alias first, then physical table name). */
  private static BackendTableRefIr resolveMultiTableKeyRef(
      List<BackendTableRefIr> tables, String entry) {
    String qualifier = keyQualifierSegment(entry);
    if (qualifier.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns must be qualified as alias.column for multi-table tanks: " + entry,
          400);
    }
    List<BackendTableRefIr> byAlias = matchingTables(tables, qualifier, true);
    if (byAlias.size() == 1) {
      return byAlias.get(0);
    }
    if (byAlias.size() > 1) {
      throw new WebApplicationException(
          "Updater keyColumns qualifier is ambiguous for multi-table tanks: " + entry, 400);
    }
    List<BackendTableRefIr> byTable = matchingTables(tables, qualifier, false);
    if (byTable.size() == 1) {
      return byTable.get(0);
    }
    if (byTable.size() > 1) {
      throw new WebApplicationException(
          "Updater keyColumns qualifier is ambiguous for multi-table tanks: " + entry, 400);
    }
    throw new WebApplicationException(
        "Updater keyColumns qualifier does not match a backend table: " + entry, 400);
  }

  /** Backend tables whose effective alias (or physical name) equals the qualifier. */
  private static List<BackendTableRefIr> matchingTables(
      List<BackendTableRefIr> tables, String qualifier, boolean aliasOnly) {
    List<BackendTableRefIr> out = new ArrayList<>();
    for (BackendTableRefIr ref : tables) {
      if (ref == null) {
        continue;
      }
      if (aliasOnly) {
        if (qualifier.equalsIgnoreCase(effectiveTableAlias(ref))) {
          out.add(ref);
        }
      } else if (ref.getTable() != null && qualifier.equalsIgnoreCase(ref.getTable().trim())) {
        out.add(ref);
      }
    }
    return out;
  }

  /** Qualifier segment of {@code alias.column} / {@code db.alias.column}; empty when bare. */
  private static String keyQualifierSegment(String qualified) {
    String trimmed = qualified != null ? qualified.trim() : "";
    int dot = trimmed.lastIndexOf('.');
    if (dot <= 0 || dot == trimmed.length() - 1) {
      return "";
    }
    String prefix = trimmed.substring(0, dot).trim();
    int prev = prefix.lastIndexOf('.');
    return (prev >= 0 ? prefix.substring(prev + 1) : prefix).trim();
  }

  /**
   * Mapped COLUMN backend columns attributed to each backend table alias for a multi-table tank.
   * Mappings must qualify by the tank table alias (the SQL planner resolves mapping backends by
   * alias); unqualified, unknown-alias, or ambiguous-qualifier mappings are omitted so key
   * validation fails closed rather than attributing a column to the wrong table.
   */
  private static Map<String, Set<String>> mappedBackendColumnsByTable(
      PipelineResourceIr resource, List<BackendTableRefIr> tables) {
    Map<String, Set<String>> out = new LinkedHashMap<>();
    for (BackendTableRefIr ref : tables) {
      if (ref != null) {
        out.put(effectiveTableAlias(ref).toUpperCase(Locale.ROOT), new HashSet<>());
      }
    }
    if (resource == null || resource.getStages() == null) {
      return out;
    }
    MapperStageIr mapper = resource.getStages().getMapper();
    if (mapper == null || mapper.getMappings() == null) {
      return out;
    }
    for (MappingEntryIr entry : mapper.getMappings()) {
      if (entry == null
          || !MappingEntryIr.BACKEND_KIND_COLUMN.equals(entry.getBackendKind())
          || entry.getBackend() == null
          || entry.getBackend().isBlank()) {
        continue;
      }
      String backend = entry.getBackend().trim();
      String qualifier = keyQualifierSegment(backend);
      if (qualifier.isEmpty()) {
        continue;
      }
      List<BackendTableRefIr> aliasMatches = matchingTables(tables, qualifier, true);
      if (aliasMatches.size() != 1) {
        continue;
      }
      out.computeIfAbsent(
              effectiveTableAlias(aliasMatches.get(0)).toUpperCase(Locale.ROOT),
              k -> new HashSet<>())
          .add(bareColumnName(backend).toUpperCase(Locale.ROOT));
    }
    return out;
  }

  /**
   * Bare column name for key comparison: the segment after the last {@code '.'} (classic mapper
   * backends are qualified as {@code ALIAS.COLUMN}; native backends are usually bare). Mirrors the
   * SQL planner's last-segment rule; never {@code null} for non-null input.
   */
  static String bareColumnName(String backend) {
    String trimmed = backend != null ? backend.trim() : "";
    int dot = trimmed.lastIndexOf('.');
    String bare = dot >= 0 ? trimmed.substring(dot + 1).trim() : trimmed;
    return bare.isEmpty() ? trimmed : bare;
  }

  /** Backend column names known to the resource via mapper {@code COLUMN} mappings. */
  private static Set<String> mappedBackendColumns(PipelineResourceIr resource) {
    Set<String> out = new HashSet<>();
    if (resource == null || resource.getStages() == null) {
      return out;
    }
    MapperStageIr mapper = resource.getStages().getMapper();
    if (mapper == null || mapper.getMappings() == null) {
      return out;
    }
    for (MappingEntryIr entry : mapper.getMappings()) {
      if (entry == null) {
        continue;
      }
      if (!MappingEntryIr.BACKEND_KIND_COLUMN.equals(entry.getBackendKind())) {
        continue;
      }
      if (entry.getBackend() == null || entry.getBackend().isBlank()) {
        continue;
      }
      out.add(bareColumnName(entry.getBackend()).toUpperCase(Locale.ROOT));
    }
    return out;
  }

  /** Convert a persisted IR updater stage back to the REST echo shape. */
  static PipelineUpdater fromUpdaterStageIr(UpdaterStageIr stage) {
    PipelineUpdater out = new PipelineUpdater();
    out.setAllowInsert(stage != null && stage.isAllowInsert());
    out.setAllowUpdate(stage != null && stage.isAllowUpdate());
    out.setAllowDelete(stage != null && stage.isAllowDelete());
    out.setKeyColumns(
        stage != null && stage.getKeyColumns() != null
            ? stage.getKeyColumns()
            : List.of());
    return out;
  }

  @Override
  public PipelineTransactionMode putTransactionMode(
      URI baseUri, String appName, String resourceName, PipelineTransactionMode body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    String mode = requireKnownTransactionMode(body);
    PSSecurityToken tok = currentTransactionModeToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      requireSqlBackedTransactionMode(doc, safeResource);
      PipelineResourceIr resource = findOrCreateUpdateResource(doc, safeResource);
      requireUpdateKindForTransactionMode(resource);
      resource.setTransactionMode(mode);
      ir.save(doc);
      PipelineTransactionMode saved = new PipelineTransactionMode();
      saved.setMode(mode);
      return saved;
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist transaction mode";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: a missing transaction-mode body fails closed with 400. */
  private static String requireKnownTransactionMode(PipelineTransactionMode body) {
    if (body == null) {
      throw new WebApplicationException("Transaction mode body is required", 400);
    }
    String normalized = PipelineTransactionMode.normalizeMode(body.getMode());
    if (normalized == null || normalized.isEmpty()) {
      throw new WebApplicationException(
          "Transaction mode is required (none, row, or all)", 400);
    }
    if (!PipelineTransactionMode.MODES.contains(normalized)) {
      throw new WebApplicationException(
          "Unknown transaction mode: " + body.getMode().trim() + " (allowed: none, row, all)",
          400);
    }
    return normalized;
  }

  /** Guard: transaction-mode persist requires a current request security token. */
  private static PSSecurityToken currentTransactionModeToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline transaction mode persist");
    }
    return req.getSecurityToken();
  }

  /**
   * Guard: transaction scope only applies to update-kind resources (TXN-01/TXN-02) — the runtime
   * reads the mode solely on the update mutation path. Binary, content-editor, and other
   * incompatible kinds fail closed with 400 instead of persisting dead scope data. ({@code
   * QUERY} never reaches this guard via {@link #putTransactionMode}: {@link
   * #findOrCreateUpdateResource} promotes it to {@code UPDATE}, since saving update-scoped
   * state declares update intent.)
   */
  private static void requireUpdateKindForTransactionMode(PipelineResourceIr resource) {
    if (resource == null || !PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      throw new WebApplicationException(
          "Transaction mode applies to update-kind resources only", 400);
    }
  }

  /**
   * Guard: transaction scope applies to SQL-backed UPDATE resources only. An HTTP-backed UPDATE
   * resource executes as a single outbound mutation call with no SQL transaction, so persisting a
   * mode would be dead scope data (fail closed with a named 400 instead). Checked before kind
   * promotion so a rejected save leaves the stored resource untouched.
   */
  private static void requireSqlBackedTransactionMode(
      PipelineIrDocument doc, String safeResource) {
    if (hasHttpBackendTank(doc.findResource(safeResource))) {
      throw new WebApplicationException(
          "Transaction mode applies to SQL-backed resources only"
              + " (HTTP-backed resources are not transactional)",
          400);
    }
  }

  @Override
  public PipelineBinaryResource putBinaryResource(
      URI baseUri, String appName, String resourceName, PipelineBinaryResource body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    ValidatedBinaryResource payload = validateBinaryPayload(requireBinaryResourceBody(body));
    PSSecurityToken tok = currentBinaryToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportBinaryDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateBinaryResource(doc, safeResource);
      PipelineBinaryResourceIr stored = payload.toStoredIr();
      resource.setKind(PipelineResourceIr.KIND_BINARY);
      resource.setBinary(stored);
      ir.save(doc);
      return payload.toResponse(stored);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist binary resource";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: a missing binary-resource body fails closed with 400. */
  private static PipelineBinaryResource requireBinaryResourceBody(PipelineBinaryResource body) {
    if (body == null) {
      throw new WebApplicationException("Binary resource body is required", 400);
    }
    return body;
  }

  /** Guard: binary persist requires a current request security token. */
  private static PSSecurityToken currentBinaryToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline binary persist");
    }
    return req.getSecurityToken();
  }

  /** Binary path + content-type + BIN-02 SQL binding + BIN-03 disposition validated. */
  private static final class ValidatedBinaryResource {
    private final String path;
    private final String contentType;
    private final String sqlTable;
    private final String sqlBlobColumn;
    private final String sqlKeyColumn;
    private final String sqlKeyParam;
    private final String contentDisposition;
    private final String filename;

    private ValidatedBinaryResource(
        String path,
        String contentType,
        String sqlTable,
        String sqlBlobColumn,
        String sqlKeyColumn,
        String sqlKeyParam,
        String contentDisposition,
        String filename) {
      this.path = path;
      this.contentType = contentType;
      this.sqlTable = sqlTable;
      this.sqlBlobColumn = sqlBlobColumn;
      this.sqlKeyColumn = sqlKeyColumn;
      this.sqlKeyParam = sqlKeyParam;
      this.contentDisposition = contentDisposition;
      this.filename = filename;
    }

    private PipelineBinaryResourceIr toStoredIr() {
      PipelineBinaryResourceIr stored = new PipelineBinaryResourceIr();
      stored.setPath(path);
      stored.setContentType(contentType);
      stored.setSqlTable(sqlTable);
      stored.setSqlBlobColumn(sqlBlobColumn);
      stored.setSqlKeyColumn(sqlKeyColumn);
      stored.setSqlKeyParam(sqlKeyParam);
      stored.setContentDisposition(contentDisposition);
      stored.setFilename(filename);
      return stored;
    }

    private PipelineBinaryResource toResponse(PipelineBinaryResourceIr stored) {
      PipelineBinaryResource saved = new PipelineBinaryResource();
      saved.setPath(stored.getPath());
      saved.setContentType(stored.getContentType());
      saved.setSqlTable(stored.getSqlTable());
      saved.setSqlBlobColumn(stored.getSqlBlobColumn());
      saved.setSqlKeyColumn(stored.getSqlKeyColumn());
      saved.setSqlKeyParam(stored.getSqlKeyParam());
      saved.setContentDisposition(stored.getContentDisposition());
      saved.setFilename(stored.getFilename());
      return saved;
    }
  }

  /**
   * Validates the binary path/content type, the optional BIN-02 SQL binding (all-or-nothing,
   * safe identifiers), and BIN-03 disposition/filename. Cloud/absolute/traversal values fail
   * closed; a SQL-only binding makes the fixture path optional.
   */
  private static ValidatedBinaryResource validateBinaryPayload(PipelineBinaryResource body) {
    try {
      boolean anySql =
          StringUtils.isNotBlank(body.getSqlTable())
              || StringUtils.isNotBlank(body.getSqlBlobColumn())
              || StringUtils.isNotBlank(body.getSqlKeyColumn())
              || StringUtils.isNotBlank(body.getSqlKeyParam());
      String sqlTable = null;
      String sqlBlobColumn = null;
      String sqlKeyColumn = null;
      String sqlKeyParam = null;
      if (anySql) {
        if (!body.hasSqlBinding()) {
          throw new PSPipelineIrException(
              "Binary SQL binding requires table, blob column, key column, and key param");
        }
        sqlTable = PSPipelineBinaryPath.requireSafeSqlIdentifier(body.getSqlTable(), "table");
        sqlBlobColumn =
            PSPipelineBinaryPath.requireSafeSqlIdentifier(body.getSqlBlobColumn(), "blob column", false);
        sqlKeyColumn =
            PSPipelineBinaryPath.requireSafeSqlIdentifier(body.getSqlKeyColumn(), "key column", false);
        sqlKeyParam =
            PSPipelineBinaryPath.requireSafeSqlIdentifier(body.getSqlKeyParam(), "key param", false);
      }
      String path =
          StringUtils.isBlank(body.getPath()) && anySql
              ? null
              : PSPipelineBinaryPath.requireSafe(body.getPath());
      return new ValidatedBinaryResource(
          path,
          PSPipelineBinaryPath.requireSafeContentType(body.getContentType()),
          sqlTable,
          sqlBlobColumn,
          sqlKeyColumn,
          sqlKeyParam,
          PSPipelineBinaryPath.requireSafeContentDisposition(body.getContentDisposition()),
          PSPipelineBinaryPath.requireSafeFilename(body.getFilename()));
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid binary resource path", 400);
    }
  }

  /** Loads the native binary IR document, importing the classic application on first persist. */
  private PipelineIrDocument loadOrImportBinaryDocument(
      IPSPipelineIrService ir, String name, PSSecurityToken tok) throws PSPipelineIrException {
    return loadOrImportPipelineDocument(ir, name, tok);
  }

  /**
   * Shared load-or-import: native IR document, classic import on first persist, stamped native
   * with the resolved application name.
   */
  private PipelineIrDocument loadOrImportPipelineDocument(
      IPSPipelineIrService ir, String name, PSSecurityToken tok) throws PSPipelineIrException {
    PipelineIrDocument doc = ir.load(name).orElse(null);
    if (doc == null) {
      PSApplication app = applicationLoader.apply(name, tok);
      if (app != null) {
        doc = ir.importClassicApplication(app);
      } else {
        doc = new PipelineIrDocument();
        doc.getApp().setName(name);
      }
    }
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    if (doc.getApp() == null || StringUtils.isBlank(doc.getApp().getName())) {
      doc.getApp().setName(name);
    }
    return doc;
  }

  /** Finds the binary resource backing binary persist, creating it when absent. */
  private static PipelineResourceIr findOrCreateBinaryResource(
      PipelineIrDocument doc, String safeResource) {
    PipelineResourceIr resource = doc.findResource(safeResource);
    if (resource == null) {
      resource = new PipelineResourceIr();
      resource.setName(safeResource);
      doc.getResources().add(resource);
    }
    return resource;
  }

  @Override
  public PipelineResultPage putResultPage(
      URI baseUri, String appName, String resourceName, PipelineResultPage body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    requireResultPageBody(body);
    ValidatedResultPage page = validateResultPageBody(body);
    PSSecurityToken tok = currentResultPageToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportResultPageDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateQueryResource(doc, safeResource);
      if (page.isUnbound()) {
        resource.setResultPage(null);
        ir.save(doc);
        PipelineResultPage saved = new PipelineResultPage();
        saved.setPresentation(PipelineResultPageIr.PRESENTATION_NONE);
        return saved;
      }
      PipelineResultPageIr stored = page.toStoredIr();
      resource.setResultPage(stored);
      ir.save(doc);
      return page.toResponse(stored);
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist result page";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Guard: blank or path-unsafe pipeline application names fail closed with 400. */
  private static String requireValidApplicationName(String appName) {
    if (StringUtils.isBlank(appName) || !isSafeApplicationName(appName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    return appName.trim();
  }

  /** Guard: blank or path-unsafe pipeline resource names fail closed with 400. */
  private static String requireValidResourceName(String resourceName) {
    if (StringUtils.isBlank(resourceName) || !isSafeResourceName(resourceName.trim())) {
      throw new WebApplicationException("Invalid pipeline resource name", 400);
    }
    return resourceName.trim();
  }

  /** Guard: a missing result-page body fails closed with 400. */
  private static void requireResultPageBody(PipelineResultPage body) {
    if (body == null) {
      throw new WebApplicationException("Result page body is required", 400);
    }
  }

  /** Guard: result-page persist requires a current request security token. */
  private static PSSecurityToken currentResultPageToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline result page persist");
    }
    return req.getSecurityToken();
  }

  /** Result-page binding validated against the Slice D XSL-compatibility rules. */
  private static final class ValidatedResultPage {
    private final String presentation;
    private final boolean none;
    private final String stylesheetUri;
    private final String requestExtension;
    private final String mimeType;

    private ValidatedResultPage(
        String presentation,
        boolean none,
        String stylesheetUri,
        String requestExtension,
        String mimeType) {
      this.presentation = presentation;
      this.none = none;
      this.stylesheetUri = stylesheetUri;
      this.requestExtension = requestExtension;
      this.mimeType = mimeType;
    }

    /** True when a `none` presentation carries no stylesheet, so any binding is cleared. */
    private boolean isUnbound() {
      return none && StringUtils.isBlank(stylesheetUri);
    }

    private PipelineResultPageIr toStoredIr() {
      PipelineResultPageIr stored = new PipelineResultPageIr();
      stored.setStylesheetUri(stylesheetUri);
      stored.setRequestExtension(requestExtension);
      stored.setMimeType(mimeType);
      stored.setPresentation(presentation);
      return stored;
    }

    private PipelineResultPage toResponse(PipelineResultPageIr stored) {
      PipelineResultPage saved = new PipelineResultPage();
      saved.setStylesheetUri(stored.getStylesheetUri());
      saved.setRequestExtension(stored.getRequestExtension());
      saved.setMimeType(stored.getMimeType());
      saved.setPresentation(stored.getPresentation());
      return saved;
    }
  }

  /**
   * Validates the presentation token, then normalizes the stylesheet URI, request extension, and
   * MIME type. Classic `file:`-relative stylesheet values normalize to the portable relative URI;
   * absolute/cloud/traversal values still fail closed.
   */
  private static ValidatedResultPage validateResultPageBody(PipelineResultPage body) {
    String presentation;
    try {
      presentation = PSPipelineResultPagePath.requireSafePresentation(body.getPresentation());
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid result page presentation", 400);
    }
    boolean none = PSPipelineResultPagePath.isNonePresentation(presentation);
    String stylesheetUri = null;
    String requestExtension = null;
    String mimeType = null;
    try {
      if (!none || StringUtils.isNotBlank(body.getStylesheetUri())) {
        stylesheetUri =
            PSPipelineResultPagePath.normalizeLegacyStylesheetUri(body.getStylesheetUri());
      }
      if (!none) {
        requestExtension =
            PSPipelineResultPagePath.requireSafeRequestExtension(body.getRequestExtension());
        mimeType = PSPipelineResultPagePath.requireSafeMimeType(body.getMimeType());
      } else if (StringUtils.isNotBlank(body.getRequestExtension())) {
        requestExtension =
            PSPipelineResultPagePath.tryImportedRequestExtension(body.getRequestExtension());
      }
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid result page stylesheet URI", 400);
    }
    return new ValidatedResultPage(
        presentation, none, stylesheetUri, requestExtension, mimeType);
  }

  /** Loads the native IR document, importing the classic application on first persist. */
  private PipelineIrDocument loadOrImportResultPageDocument(
      IPSPipelineIrService ir, String name, PSSecurityToken tok) throws PSPipelineIrException {
    return loadOrImportPipelineDocument(ir, name, tok);
  }

  /** Finds the query resource backing result-page persist, creating it when absent. */
  private static PipelineResourceIr findOrCreateQueryResource(
      PipelineIrDocument doc, String safeResource) {
    PipelineResourceIr resource = doc.findResource(safeResource);
    if (resource == null) {
      resource = new PipelineResourceIr();
      resource.setName(safeResource);
      resource.setKind(PipelineResourceIr.KIND_QUERY);
      doc.getResources().add(resource);
    }
    if (resource.getKind() == null
        || PipelineResourceIr.KIND_UNKNOWN.equals(resource.getKind())) {
      resource.setKind(PipelineResourceIr.KIND_QUERY);
    }
    return resource;
  }

  @Override
  public PipelineTracingSettings putTracing(
      URI baseUri, String idOrName, PipelineTracingSettings settings) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    boolean enabled = settings != null && settings.isEnabled();
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline tracing persist");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc == null) {
        PSApplication app = applicationLoader.apply(name, tok);
        if (app != null) {
          doc = ir.importClassicApplication(app);
        } else {
          doc = new PipelineIrDocument();
          doc.getApp().setName(name);
        }
      }
      doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
      if (doc.getApp() == null || StringUtils.isBlank(doc.getApp().getName())) {
        doc.getApp().setName(name);
      }
      doc.getApp().setTracingEnabled(enabled);
      ir.save(doc);
      if (!enabled) {
        runtimeSupplier.get().clearLastTrace(name);
      }
      PipelineTracingSettings saved = new PipelineTracingSettings();
      saved.setEnabled(enabled);
      return saved;
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist request tracing";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  @Override
  public PipelineTracingSettings getTracing(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline tracing read");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      PipelineTracingSettings out = new PipelineTracingSettings();
      out.setEnabled(doc != null && doc.getApp() != null && doc.getApp().isTracingEnabled());
      return out;
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to load request tracing";
      if (isNotFoundMessage(msg)) {
        return null;
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** All classic application access bits (data 0x0F + design 0x10..0x80). */
  static final int APPLICATION_ACL_VALID_MASK = 0xFF;

  /** Full design manager bits matching classic {@code PSApplication.validateAcl}. */
  static final int APPLICATION_FULL_DESIGN_MASK =
      PSAclEntry.AACE_DESIGN_DELETE
          | PSAclEntry.AACE_DESIGN_READ
          | PSAclEntry.AACE_DESIGN_UPDATE
          | PSAclEntry.AACE_DESIGN_MODIFY_ACL;

  @Override
  public PipelineSecuritySettings putSecurity(
      URI baseUri, String idOrName, PipelineSecuritySettings settings) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline security persist");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    PipelineSecuritySettings body = settings != null ? settings : new PipelineSecuritySettings();
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc == null) {
        PSApplication app = applicationLoader.apply(name, tok);
        if (app != null) {
          doc = ir.importClassicApplication(app);
        } else {
          doc = new PipelineIrDocument();
          doc.getApp().setName(name);
        }
      }
      doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
      if (doc.getApp() == null) {
        doc.setApp(new PipelineAppMeta());
      }
      if (StringUtils.isBlank(doc.getApp().getName())) {
        doc.getApp().setName(name);
      }
      applySecuritySettings(doc.getApp(), body);
      ir.save(doc);
      return toSecuritySettings(doc.getApp());
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to persist security settings";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Application not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  @Override
  public PipelineSecuritySettings getSecurity(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline security read");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc != null) {
        return toSecuritySettings(doc.getApp());
      }
      PSApplication app = applicationLoader.apply(name, tok);
      if (app == null) {
        return null;
      }
      PipelineIrDocument imported = ir.importClassicApplication(app);
      return toSecuritySettings(imported.getApp());
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to load security settings";
      if (isNotFoundMessage(msg)) {
        return null;
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  @Override
  public PipelineHttpDiagnostics getHttpDiagnostics(URI baseUri, String target) {
    requireAdmin();
    PSPipelineHttpHostAllowList allowList = PSPipelineHttpHostAllowList.resolve();
    PipelineHttpDiagnostics out = new PipelineHttpDiagnostics();
    out.setConfigured(allowList.isConfigured());
    out.setLoopbackOnly(allowList.isLoopbackOnly());
    out.setAllowedHosts(allowList.describeEntries());
    out.setInvalidEntries(allowList.getInvalidEntries());
    if (target != null && !target.isBlank()) {
      String trimmed = target.trim();
      out.setEvaluatedTarget(trimmed);
      if (trimmed.contains("://")) {
        // Full URLs go through the exact runtime guard (allow-list + global URL block-list),
        // so diagnostics can never report allowed for a target execute would reject (#8550
        // Codex round 6). requireSafe performs no network I/O.
        try {
          PSPipelineHttpUrl.requireSafe(trimmed, "HTTP URL");
          out.setEvaluatedAllowed(true);
          out.setEvaluatedReason(allowList.evaluateUrl(trimmed).reason());
        } catch (PSPipelineIrException e) {
          out.setEvaluatedAllowed(false);
          out.setEvaluatedReason(e.getMessage());
        }
      } else {
        PSPipelineHttpHostAllowList.Evaluation evaluation = allowList.evaluateHost(trimmed);
        out.setEvaluatedAllowed(evaluation.allowed());
        out.setEvaluatedReason(evaluation.reason());
      }
    }
    return out;
  }

  @Override
  public PipelineNotifierTestResult testNotifier(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline notifier test");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = ir.load(name).orElse(null);
      PipelineAppMeta meta = null;
      if (doc != null) {
        meta = doc.getApp();
      } else {
        PSApplication app = applicationLoader.apply(name, tok);
        if (app == null) {
          return null;
        }
        meta = ir.importClassicApplication(app).getApp();
      }
      PipelineNotifierIr notifier = meta != null ? meta.getNotifier() : null;
      PipelineNotifierDelivery delivery = notifierDispatcher.dispatchTest(notifier, name);
      PipelineNotifierTestResult out = new PipelineNotifierTestResult();
      out.setStatus(delivery.status());
      out.setAppName(delivery.appName());
      out.setServer(delivery.server());
      out.setRecipientCount(delivery.recipientCount());
      out.setReason(delivery.reason());
      out.setTestedAt(delivery.deliveredAt());
      return out;
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Notifier test failed";
      if (isNotFoundMessage(msg)) {
        return null;
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Pure IR meta → REST security DTO mapping (package-visible for unit tests). */
  static PipelineSecuritySettings toSecuritySettings(PipelineAppMeta meta) {
    PipelineSecuritySettings out = new PipelineSecuritySettings();
    if (meta == null) {
      return out;
    }
    out.setAcl(toSecurityAcl(meta.getAcl()));
    out.setAclMultiMembership(meta.getAclMultiMembership());
    applyEncryptorSettings(out, meta.getEncryptor());
    applyNotifierSettings(out, meta.getNotifier());
    return out;
  }

  private static List<PipelineAclEntry> toSecurityAcl(List<PipelineAclEntryIr> entries) {
    List<PipelineAclEntry> acl = new ArrayList<>();
    if (entries == null) {
      return acl;
    }
    for (PipelineAclEntryIr entry : entries) {
      if (entry != null) {
        acl.add(new PipelineAclEntry(entry.getName(), entry.getType(), entry.getAccessLevel()));
      }
    }
    return acl;
  }

  private static void applyEncryptorSettings(
      PipelineSecuritySettings out, PipelineEncryptorIr encryptor) {
    if (encryptor == null) {
      return;
    }
    out.setEncryptorRequired(encryptor.isSslRequired());
    out.setEncryptorKeyStrength(encryptor.getKeyStrength());
  }

  private static void applyNotifierSettings(
      PipelineSecuritySettings out, PipelineNotifierIr notifier) {
    if (notifier == null) {
      return;
    }
    out.setNotifierProviderType(notifier.getProviderType());
    out.setNotifierServer(notifier.getServer());
    out.setNotifierFrom(notifier.getFrom());
    out.setNotifierRecipients(toNotifierRecipients(notifier.getRecipients()));
  }

  private static List<PipelineNotifierRecipient> toNotifierRecipients(
      List<PipelineRecipientIr> recipients) {
    List<PipelineNotifierRecipient> out = new ArrayList<>();
    if (recipients == null) {
      return out;
    }
    for (PipelineRecipientIr recipient : recipients) {
      if (recipient != null) {
        out.add(new PipelineNotifierRecipient(recipient.getName(), recipient.isSendEnabled()));
      }
    }
    return out;
  }

  /**
   * Validate and apply REST security settings to IR app meta (package-visible for unit tests).
   * Fail-closed: invalid ACL/encryptor/notifier shapes throw {@link IllegalArgumentException}
   * (resource maps to 400) and leave the caller's document unmodified on failure. Callers load
   * fresh or persist only after this returns.
   */
  static void applySecuritySettings(PipelineAppMeta meta, PipelineSecuritySettings body) {
    if (meta == null) {
      throw new IllegalArgumentException("Pipeline application metadata is required");
    }
    PipelineSecuritySettings settings =
        body != null ? body : new PipelineSecuritySettings();
    List<PipelineAclEntryIr> acl = validatedAcl(settings.getAcl());
    String mergeMode = normalizeAclMultiMembership(settings.getAclMultiMembership());
    PipelineEncryptorIr encryptor = validatedEncryptor(settings);
    PipelineNotifierIr notifier = validatedNotifier(settings);

    // Apply only after every section validates (no partial mutation on 400).
    meta.setAcl(acl);
    meta.setAclMultiMembership(mergeMode);
    meta.setEncryptor(encryptor);
    meta.setNotifier(notifier);
  }

  private static List<PipelineAclEntryIr> validatedAcl(List<PipelineAclEntry> rawEntries) {
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    if (rawEntries == null) {
      return acl;
    }
    Set<String> aclNames = new HashSet<>();
    boolean hasDesignManager = false;
    for (PipelineAclEntry entry : rawEntries) {
      if (entry == null) {
        continue;
      }
      PipelineAclEntryIr ir = validatedAclEntry(entry, aclNames);
      if ((ir.getAccessLevel() & APPLICATION_FULL_DESIGN_MASK) == APPLICATION_FULL_DESIGN_MASK) {
        hasDesignManager = true;
      }
      acl.add(ir);
    }
    if (!acl.isEmpty() && !hasDesignManager) {
      throw new IllegalArgumentException(
          "Application ACL requires at least one manager entry with full design access");
    }
    return acl;
  }

  private static PipelineAclEntryIr validatedAclEntry(
      PipelineAclEntry entry, Set<String> aclNames) {
    String name = entry.getName() != null ? entry.getName().trim() : "";
    if (name.isEmpty() || name.length() > 255) {
      throw new IllegalArgumentException(
          "ACL entry name is required and must be 1-255 characters");
    }
    String type = normalizeAclType(entry.getType());
    // Classic PSAclHandler namespaces USER/GROUP/ROLE entries in separate maps.
    if (!aclNames.add(type + "\0" + name.toLowerCase(Locale.ROOT))) {
      throw new IllegalArgumentException("ACL entry names must be unique per type");
    }
    Integer rawLevel = entry.getAccessLevel();
    int level = rawLevel != null ? rawLevel : 0;
    if (level < 0 || (level & ~APPLICATION_ACL_VALID_MASK) != 0) {
      throw new IllegalArgumentException("ACL access level is invalid");
    }
    PipelineAclEntryIr ir = new PipelineAclEntryIr();
    ir.setName(name);
    ir.setType(type);
    ir.setAccessLevel(level);
    return ir;
  }

  private static PipelineEncryptorIr validatedEncryptor(PipelineSecuritySettings body) {
    if (body.getEncryptorRequired() == null) {
      return null;
    }
    int keyStrength =
        body.getEncryptorKeyStrength() != null
            ? body.getEncryptorKeyStrength()
            : PipelineEncryptorIr.DEFAULT_KEY_STRENGTH;
    if (keyStrength < 1 || keyStrength > 4096) {
      throw new IllegalArgumentException(
          "Encryptor key strength must be between 1 and 4096 bits");
    }
    PipelineEncryptorIr encryptor = new PipelineEncryptorIr();
    encryptor.setSslRequired(body.getEncryptorRequired());
    encryptor.setKeyStrength(keyStrength);
    return encryptor;
  }

  private static String normalizeAclType(String raw) {
    String type = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : PipelineAclEntryIr.TYPE_USER;
    switch (type) {
      case PipelineAclEntryIr.TYPE_USER:
      case PipelineAclEntryIr.TYPE_GROUP:
      case PipelineAclEntryIr.TYPE_ROLE:
        return type;
      default:
        throw new IllegalArgumentException("ACL entry type must be USER, GROUP, or ROLE");
    }
  }

  private static String normalizeAclMultiMembership(String raw) {
    if (StringUtils.isBlank(raw)) {
      return null;
    }
    String value = raw.trim();
    if (value.equals(PipelineAppMeta.MERGE_USE_MAX)
        || value.equals(PipelineAppMeta.MERGE_USE_MIN)
        || value.equals(PipelineAppMeta.MERGE_MERGE_MAX)
        || value.equals(PipelineAppMeta.MERGE_MERGE_MIN)) {
      return value;
    }
    throw new IllegalArgumentException("ACL multi-membership mode is invalid");
  }

  private static PipelineNotifierIr validatedNotifier(PipelineSecuritySettings body) {
    int providerType = validatedNotifierProviderType(body);
    String server = trimToEmpty(body.getNotifierServer());
    String from = trimToEmpty(body.getNotifierFrom());
    List<PipelineNotifierRecipient> rawRecipients =
        body.getNotifierRecipients() != null ? body.getNotifierRecipients() : List.of();
    if (!notifierConfigured(server, from, rawRecipients)) {
      return null;
    }
    requireValidServerAndFrom(server, from);
    List<PipelineRecipientIr> recipients = validatedRecipients(rawRecipients);
    return buildNotifier(providerType, server, from, recipients);
  }

  private static int validatedNotifierProviderType(PipelineSecuritySettings body) {
    int providerType =
        body.getNotifierProviderType() != null
            ? body.getNotifierProviderType()
            : PipelineNotifierIr.PROVIDER_SMTP;
    if (providerType != PipelineNotifierIr.PROVIDER_SMTP) {
      throw new IllegalArgumentException("Notifier provider type must be SMTP (1)");
    }
    return providerType;
  }

  private static String trimToEmpty(String value) {
    return value != null ? value.trim() : "";
  }

  private static boolean notifierConfigured(
      String server, String from, List<PipelineNotifierRecipient> recipients) {
    return !server.isEmpty() || !from.isEmpty() || !recipients.isEmpty();
  }

  private static void requireValidServerAndFrom(String server, String from) {
    if (server.isEmpty() || server.length() > 255) {
      throw new IllegalArgumentException(
          "Notifier server is required and must be 1-255 characters");
    }
    if (from.length() > 255) {
      throw new IllegalArgumentException("Notifier from must be at most 255 characters");
    }
  }

  private static List<PipelineRecipientIr> validatedRecipients(
      List<PipelineNotifierRecipient> rawRecipients) {
    List<PipelineRecipientIr> recipients = new ArrayList<>();
    Set<String> recipientNames = new HashSet<>();
    for (PipelineNotifierRecipient raw : rawRecipients) {
      if (raw != null) {
        recipients.add(toValidatedRecipient(raw, recipientNames));
      }
    }
    return recipients;
  }

  private static PipelineRecipientIr toValidatedRecipient(
      PipelineNotifierRecipient raw, Set<String> recipientNames) {
    String name = trimToEmpty(raw.getName());
    if (name.isEmpty() || name.length() > 255) {
      throw new IllegalArgumentException(
          "Notifier recipient name is required and must be 1-255 characters");
    }
    if (!recipientNames.add(name.toLowerCase(Locale.ROOT))) {
      throw new IllegalArgumentException("Notifier recipient names must be unique");
    }
    PipelineRecipientIr ir = new PipelineRecipientIr();
    ir.setName(name);
    ir.setSendEnabled(raw.getSendEnabled() == null || raw.getSendEnabled());
    return ir;
  }

  private static PipelineNotifierIr buildNotifier(
      int providerType, String server, String from, List<PipelineRecipientIr> recipients) {
    PipelineNotifierIr notifier = new PipelineNotifierIr();
    notifier.setProviderType(providerType);
    notifier.setServer(server);
    notifier.setFrom(from);
    notifier.setRecipients(recipients);
    return notifier;
  }

  @Override
  public PipelineRequestTrace getLastTrace(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline last-trace");
    }
    PSSecurityToken tok = req.getSecurityToken();
    String name = resolveApplicationName(idOrName.trim(), summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    return runtimeSupplier.get().getLastTrace(name);
  }

  @Override
  public PipelinePager getPager(URI baseUri, String appName, String resourceName) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      return loadPager(name, safeResource, tok);
    } catch (PSPipelineIrException e) {
      return mapPagerLoadFailure(e);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.warn("Unexpected failure loading pipeline pager for {}", name, e);
      throw e;
    }
  }

  /** Guard: pager read requires a current request security token. */
  private static PSSecurityToken currentPagerToken() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline pager read");
    }
    return req.getSecurityToken();
  }

  /** Loads the pager view for a resolved application/resource pair (null when absent). */
  private PipelinePager loadPager(String name, String safeResource, PSSecurityToken tok)
      throws PSPipelineIrException {
    IPSPipelineIrService ir = irSupplier.get();
    PipelineIrDocument nativeDoc = ir.load(name).orElse(null);
    PipelineResourceIr nativeRes =
        nativeDoc != null ? nativeDoc.findResource(safeResource) : null;
    PSApplication app = applicationLoader.apply(name, tok);
    PSDataSet classicDs = findClassicDataSet(app, safeResource);
    if (nativeRes == null && classicDs == null) {
      return null;
    }
    PipelinePager out = new PipelinePager();
    fillPagerStages(out, nativeRes, classicDs);
    return out;
  }

  /** Copies the native pager stage when present, else falls back to the classic pager. */
  private static void fillPagerStages(
      PipelinePager out, PipelineResourceIr nativeRes, PSDataSet classicDs) {
    if (copyNativePagerStage(out, nativeRes)) {
      return;
    }
    copyClassicPagerStage(out, classicDs);
    out.setSort(classicSortSpec(classicDs));
  }

  /** Copies the native pager stage; returns false when no present native stage exists. */
  private static boolean copyNativePagerStage(PipelinePager out, PipelineResourceIr nativeRes) {
    PagerStageIr nativePager = nativePagerOf(nativeRes);
    if (nativePager == null || !nativePager.isPresent()) {
      return false;
    }
    out.setPresent(true);
    out.setMaxRowsPerPage(nativePager.getMaxRowsPerPage());
    out.setMaxPages(nativePager.getMaxPages());
    out.setMaxPageLinks(nativePager.getMaxPageLinks());
    List<PipelinePagerSort> sort = new ArrayList<>();
    if (nativePager.getSort() != null) {
      for (PagerSortIr entry : nativePager.getSort()) {
        if (entry != null && StringUtils.isNotBlank(entry.getColumn())) {
          PipelinePagerSort s = new PipelinePagerSort();
          s.setColumn(entry.getColumn().trim());
          s.setAscending(entry.isAscending());
          sort.add(s);
        }
      }
    }
    out.setSort(sort);
    return true;
  }

  /** Reads the native pager stage holder (null when the resource carries no stages). */
  private static PagerStageIr nativePagerOf(PipelineResourceIr nativeRes) {
    if (nativeRes == null || nativeRes.getStages() == null) {
      return null;
    }
    return nativeRes.getStages().getPager();
  }

  /** Copies the classic result pager when one exists; absent classic stays not-present. */
  private static void copyClassicPagerStage(PipelinePager out, PSDataSet classicDs) {
    PSResultPager classicPager = classicDs != null ? classicDs.getResultPager() : null;
    if (classicPager == null) {
      return;
    }
    out.setPresent(true);
    out.setMaxRowsPerPage(classicPager.getMaxRowsPerPage());
    out.setMaxPages(classicPager.getMaxPages());
    out.setMaxPageLinks(classicPager.getMaxPageLinks());
  }

  /** Maps pager IR load failures: not-found reads as null, anything else fails closed. */
  private static PipelinePager mapPagerLoadFailure(PSPipelineIrException e) {
    String msg = e.getMessage() != null ? e.getMessage() : "Failed to load pipeline pager";
    if (isNotFoundMessage(msg)) {
      return null;
    }
    throw new WebApplicationException(msg, 400);
  }

  /** Exact-name classic data set lookup (matches native {@code findResource} semantics). */
  private static PSDataSet findClassicDataSet(PSApplication app, String resourceName) {
    if (app == null || resourceName == null) {
      return null;
    }
    PSCollection<?> dataSets = app.getDataSets();
    if (dataSets == null) {
      return null;
    }
    for (Object o : dataSets) {
      if (o instanceof PSDataSet ds && resourceName.equals(ds.getName())) {
        return ds;
      }
    }
    return null;
  }

  /**
   * Ordered classic sort spec for query-pipe resources (PAG-02 read). Update pipes and content
   * editors carry no selector sort; native IR stores no sort detail, so native-only resources
   * report an empty sort list.
   */
  private static List<PipelinePagerSort> classicSortSpec(PSDataSet ds) {
    List<PipelinePagerSort> sorts = new ArrayList<>();
    if (ds == null) {
      return sorts;
    }
    PSPipe pipe = ds.getPipe();
    if (!(pipe instanceof PSQueryPipe queryPipe)) {
      return sorts;
    }
    PSDataSelector selector = queryPipe.getDataSelector();
    if (selector == null) {
      return sorts;
    }
    PSCollection<?> sorted = selector.getSortedColumns();
    if (sorted == null) {
      return sorts;
    }
    for (Object o : sorted) {
      if (!(o instanceof PSSortedColumn col)) {
        continue;
      }
      String display = col.getValueText();
      if (StringUtils.isBlank(display)) {
        continue;
      }
      PipelinePagerSort sort = new PipelinePagerSort();
      sort.setColumn(display.trim());
      sort.setAscending(col.isAscending());
      sorts.add(sort);
    }
    return sorts;
  }

  @Override
  public PipelineBinaryPayload retrieveBinary(URI baseUri, String appName, String resourceName) {
    return retrieveBinary(baseUri, appName, resourceName, Map.of());
  }

  @Override
  public PipelineBinaryPayload retrieveBinary(
      URI baseUri, String appName, String resourceName, Map<String, Object> params) {
    if (StringUtils.isBlank(appName) || !isSafeApplicationName(appName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    if (StringUtils.isBlank(resourceName) || !isSafeResourceName(resourceName.trim())) {
      throw new WebApplicationException("Invalid pipeline resource name", 400);
    }
    String safeApp = appName.trim();
    String safeResource = resourceName.trim();
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    if (params != null) {
      // BIN-02: query parameters carry the SQL BLOB key (e.g. docId). Trusted context below
      // overwrites any client-supplied userContext/headers/cookies keys.
      req.getParams().putAll(params);
    }
    populateTrustedContext(req);
    enforceActiveGate(safeApp);
    try {
      return runtimeSupplier.get().retrieveBinary(safeApp, safeResource, req);
    } catch (PSPipelineIrException e) {
      throw toExecuteFailure(e, "Binary retrieve failed");
    }
  }

  static FilterGroupIr toFilterGroupIr(PipelineFilterGroup dto) {
    if (dto == null) {
      return null;
    }
    FilterGroupIr node = new FilterGroupIr();
    node.setType(dto.getType());
    node.setOp(dto.getOp());
    node.setLeftKind(dto.getLeftKind());
    node.setLeft(dto.getLeft());
    node.setOperator(dto.getOperator());
    node.setRightKind(dto.getRightKind());
    node.setRight(dto.getRight());
    node.setRightValues(dto.getRightValues());
    node.setValueType(dto.getValueType());
    node.setOmitWhenNull(Boolean.TRUE.equals(dto.getOmitWhenNull()));
    List<FilterGroupIr> children = new ArrayList<>();
    if (dto.getChildren() != null) {
      for (PipelineFilterGroup child : dto.getChildren()) {
        if (child != null) {
          children.add(toFilterGroupIr(child));
        }
      }
    }
    node.setChildren(children);
    return node;
  }

  static PipelineFilterGroup fromFilterGroupIr(FilterGroupIr node) {
    if (node == null) {
      return null;
    }
    PipelineFilterGroup dto = new PipelineFilterGroup();
    dto.setType(node.getType());
    dto.setOp(node.getOp());
    dto.setLeftKind(node.getLeftKind());
    dto.setLeft(node.getLeft());
    dto.setOperator(node.getOperator());
    dto.setRightKind(node.getRightKind());
    dto.setRight(node.getRight());
    if (node.getRightValues() != null && !node.getRightValues().isEmpty()) {
      dto.setRightValues(node.getRightValues());
    }
    dto.setValueType(node.getValueType());
    dto.setOmitWhenNull(node.isOmitWhenNull());
    if (node.getChildren() != null && !node.getChildren().isEmpty()) {
      List<PipelineFilterGroup> children = new ArrayList<>();
      for (FilterGroupIr child : node.getChildren()) {
        if (child != null) {
          children.add(fromFilterGroupIr(child));
        }
      }
      dto.setChildren(children);
    }
    return dto;
  }

  static List<WhereClauseIr> flattenPredicates(FilterGroupIr node) {
    List<WhereClauseIr> out = new ArrayList<>();
    collectPredicates(node, out);
    return out;
  }

  private static void collectPredicates(FilterGroupIr node, List<WhereClauseIr> out) {
    if (node == null) {
      return;
    }
    if (node.isPredicate()) {
      out.add(node.toWhereClause());
      return;
    }
    if (node.getChildren() != null) {
      for (FilterGroupIr child : node.getChildren()) {
        collectPredicates(child, out);
      }
    }
  }

  private static String blankToNull(String value) {
    return StringUtils.isBlank(value) ? null : value.trim();
  }

  /**
   * Identity mapper for bundled HTTP fixture fields when the resource has no mappings yet so
   * execute returns document fields (sku/name) rather than an empty mapped document.
   */
  static void ensureHttpIdentityMapper(PipelineStagesIr stages) {
    MapperStageIr mapper = stages.getMapper();
    if (mapper != null && mapper.getMappings() != null && !mapper.getMappings().isEmpty()) {
      return;
    }
    if (mapper == null) {
      mapper = new MapperStageIr();
    }
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(httpMapping("sku", "sku"), httpMapping("name", "name"), httpMapping("qty", "qty")));
    stages.setMapper(mapper);
  }

  private static MappingEntryIr httpMapping(String documentField, String backend) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(documentField);
    m.setBackend(backend);
    m.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    return m;
  }

  @Override
  public ApplicationDetail startApplication(URI baseUri, String idOrName) {
    requireAdmin();
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    if (!resolved.summary.isEnabled()) {
      throw new WebApplicationException(DISABLED_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    if (!lifecycleOps.isActive(resolved.name)) {
      try {
        lifecycleOps.start(resolved.name);
      } catch (PSNotFoundException e) {
        log.debug("Application not found on start {}: {}", resolved.name, e.toString());
        return null;
      } catch (PSAuthorizationException e) {
        throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
      } catch (PSSystemValidationException e) {
        String msg =
            StringUtils.isNotBlank(e.getMessage()) ? e.getMessage() : "Application failed validation";
        throw new WebApplicationException(msg, Response.Status.BAD_REQUEST);
      } catch (PSServerException e) {
        throw new IllegalStateException("Failed to start application", e);
      } catch (RuntimeException e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalStateException("Failed to start application", e);
      }
    }
    return detailAfterLifecycle(resolved);
  }

  @Override
  public ApplicationDetail stopApplication(URI baseUri, String idOrName) {
    requireAdmin();
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    // Idempotent when already stopped (peer console stop when not running).
    if (lifecycleOps.isActive(resolved.name)) {
      lifecycleOps.stop(resolved.name);
    }
    return detailAfterLifecycle(resolved);
  }

  @Override
  public ApplicationDetail setApplicationEnabled(URI baseUri, String idOrName, boolean enabled) {
    requireAdmin();
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    try {
      PSApplication app = applicationLoader.apply(resolved.name, resolved.token);
      if (app == null) {
        return null;
      }
      // Idempotent: no object-store write when the flag already matches (avoids lock churn and
      // a needless shutdown/start cycle from PSServer.applicationUpdated).
      if (app.isEnabled() != enabled) {
        persistOps.saveEnabledFlag(resolved.name, enabled, resolved.token);
      }
      syncNativeIrEnabled(resolved.name, enabled);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (PSNotFoundException e) {
      return null;
    } catch (PSLockedException | PSNotLockedException | PSNonUniqueException e) {
      // Held design lock or request-root race: conflict, never a lock steal.
      throw new WebApplicationException(
          "Application design is locked by another session", Response.Status.CONFLICT);
    } catch (PSSystemValidationException e) {
      String msg =
          StringUtils.isNotBlank(e.getMessage())
              ? e.getMessage()
              : "Application failed validation";
      throw new WebApplicationException(msg, Response.Status.BAD_REQUEST);
    } catch (PSAuthorizationException e) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to set enabled flag on pipeline application {}", resolved.name, e);
      throw new IllegalStateException("Failed to set enabled flag on pipeline application", e);
    }
    return detailAfterLifecycle(resolved);
  }

  /**
   * Keep native IR {@code app.enabled} in lockstep with the classic enabled flag so execute/test
   * invoke gates never go stale across disable → enable cycles (APP-06). No-op when no native IR
   * exists yet. A sync failure fails closed (the endpoint surfaces 500 rather than returning 200
   * with a stale gate).
   */
  private void syncNativeIrEnabled(String name, boolean enabled) {
    try {
      IPSPipelineIrService ir = irSupplier.get();
      if (ir == null) {
        return;
      }
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc == null) {
        return;
      }
      if (doc.getApp() == null) {
        doc.setApp(new PipelineAppMeta());
      }
      if (doc.getApp().isEnabled() != enabled) {
        doc.getApp().setEnabled(enabled);
        ir.save(doc);
      }
    } catch (PSPipelineIrException e) {
      log.error("Failed to sync native IR enabled flag for {}", name, e);
      throw new IllegalStateException("Failed to sync native IR enabled flag", e);
    }
  }

  @Override
  public boolean deleteApplication(URI baseUri, String idOrName) {
    // baseUri reserved for HATEOAS link building (interface contract)
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return false;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    // Fail closed while running: the operator stops the application first — no surprise
    // shutdown bundled into the delete.
    if (lifecycleOps.isActive(resolved.name)) {
      throw new WebApplicationException(
          "Stop the application before deleting it", Response.Status.CONFLICT);
    }
    try {
      persistOps.deleteApplication(resolved.name, resolved.token);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (PSNotFoundException e) {
      return false;
    } catch (PSLockedException | PSNotLockedException | PSNonUniqueException e) {
      // Held design lock: conflict, never a lock steal.
      throw new WebApplicationException(
          "Application design is locked by another session", Response.Status.CONFLICT);
    } catch (PSAuthorizationException e) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to delete pipeline application {}", resolved.name, e);
      throw new IllegalStateException("Failed to delete pipeline application", e);
    }
    return true;
  }

  @Override
  public ApplicationValidationResult getValidation(URI baseUri, String idOrName) {
    requireAdmin();
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    ApplicationValidationResult classic =
        validationOps.validate(resolved.name, resolved.summary, resolved.token);
    // Merge native IR structural diagnostics (MAP-08 / UI-P-07) so broken mapper-vs-tank
    // references, stale updater keys, and broken joins surface alongside classic problems.
    // A native-IR load failure never masks the classic result.
    try {
      IPSPipelineIrService ir = irSupplier.get();
      if (ir != null) {
        Optional<PipelineIrDocument> nativeIr = ir.load(resolved.name);
        if (nativeIr.isPresent()) {
          return mergeNativeIrProblems(classic, nativeIr.get());
        }
      }
    } catch (PSPipelineIrException | RuntimeException e) {
      log.debug("Native IR validation merge skipped for {}: {}", resolved.name, e.toString());
    }
    return classic;
  }

  /**
   * Append native IR structural problems to a classic validation result, recomputing counts and
   * the valid flag. Returns the classic result unchanged when there is nothing to merge.
   *
   * @param classic classic verdict, may be {@code null}
   * @param doc native IR document, may be {@code null}
   */
  static ApplicationValidationResult mergeNativeIrProblems(
      ApplicationValidationResult classic, PipelineIrDocument doc) {
    if (classic == null || doc == null) {
      return classic;
    }
    List<ApplicationValidationProblem> nativeProblems = nativeIrProblems(doc);
    if (nativeProblems.isEmpty()) {
      return classic;
    }
    List<ApplicationValidationProblem> merged = new ArrayList<>();
    if (classic.getProblems() != null) {
      merged.addAll(classic.getProblems());
    }
    merged.addAll(nativeProblems);
    return toValidationResult(classic.getId(), classic.getName(), merged);
  }

  /**
   * Structural native-IR diagnostics (MAP-08): mapper rows vs the backend tank (unknown table
   * aliases, duplicate document fields, invalid conditions/transforms), stale updater key
   * columns, broken join graphs, and unsafe native selector statements. Severity {@code ERROR}
   * for breaks the runtime planner would reject; {@code WARNING} for inventory drift
   * ({@code joinCount} mismatch). Codes are stable {@code NATIVE_IR_*} strings.
   */
  static List<ApplicationValidationProblem> nativeIrProblems(PipelineIrDocument doc) {
    List<ApplicationValidationProblem> problems = new ArrayList<>();
    if (doc == null || doc.getResources() == null) {
      return problems;
    }
    for (PipelineResourceIr resource : doc.getResources()) {
      if (resource != null) {
        validateNativeResource(resource, problems);
      }
    }
    return problems;
  }

  /** Per-resource native-IR checks, in the original mapper/updater/joins/selector order. */
  private static void validateNativeResource(
      PipelineResourceIr resource, List<ApplicationValidationProblem> problems) {
    String resourceName = resource.getName() != null ? resource.getName() : "";
    PipelineStagesIr stages = resource.getStages();
    BackendTankStageIr tank = stages != null ? stages.getBackendTank() : null;
    List<BackendTableRefIr> tables = backendTables(tank);
    Set<String> tableAliases = tableAliases(tables);
    validateNativeMapper(resource, resourceName, tank, tables, tableAliases, problems);
    validateNativeUpdaterKeys(resource, resourceName, problems);
    validateNativeJoins(resourceName, tank, tables, tableAliases, problems);
    validateNativeSelector(resource, resourceName, problems);
  }

  /** Backend tank tables, or an empty list when the tank (or its table list) is absent. */
  private static List<BackendTableRefIr> backendTables(BackendTankStageIr tank) {
    return tank != null && tank.getTables() != null ? tank.getTables() : List.of();
  }

  /** Upper-case alias / table / bare-table names a qualified backend reference may use. */
  private static Set<String> tableAliases(List<BackendTableRefIr> tables) {
    Set<String> tableAliases = new HashSet<>();
    for (BackendTableRefIr table : tables) {
      if (table != null) {
        addTableAliases(table, tableAliases);
      }
    }
    return tableAliases;
  }

  private static void addTableAliases(BackendTableRefIr table, Set<String> tableAliases) {
    if (table.getAlias() != null && !table.getAlias().isBlank()) {
      tableAliases.add(table.getAlias().trim().toUpperCase(Locale.ROOT));
    }
    if (table.getTable() != null && !table.getTable().isBlank()) {
      String tableName = table.getTable().trim();
      tableAliases.add(tableName.toUpperCase(Locale.ROOT));
      tableAliases.add(bareColumnName(tableName).toUpperCase(Locale.ROOT));
    }
  }

  /** Mapper-vs-tank checks: blank/duplicate fields, condition/transform validity, alias breaks. */
  private static void validateNativeMapper(
      PipelineResourceIr resource,
      String resourceName,
      BackendTankStageIr tank,
      List<BackendTableRefIr> tables,
      Set<String> tableAliases,
      List<ApplicationValidationProblem> problems) {
    MapperStageIr mapper =
        resource.getStages() != null ? resource.getStages().getMapper() : null;
    if (mapper == null || mapper.getMappings() == null) {
      return;
    }
    boolean aliasCheckApplies =
        tank != null && !tables.isEmpty() && !tank.isHttpAdapter();
    Set<String> seenDocumentFields = new HashSet<>();
    for (int i = 0; i < mapper.getMappings().size(); i++) {
      MappingEntryIr entry = mapper.getMappings().get(i);
      String path = "resources/" + resourceName + "/mapper[" + (i + 1) + "]";
      String documentField =
          requireMappingDocumentField(entry, i, path, resourceName, problems);
      if (documentField == null) {
        continue;
      }
      checkDuplicateDocumentField(
          documentField, seenDocumentFields, path, resourceName, problems);
      checkMappingBackendPresent(entry, i, path, resourceName, problems);
      validateMappingCondition(entry, path, resourceName, problems);
      validateMappingTransform(entry, path, resourceName, problems);
      validateMappingTankAlias(
          entry, aliasCheckApplies, tableAliases, path, resourceName, problems);
    }
  }

  /**
   * Trimmed document field for one mapper row, or {@code null} (with a problem recorded) when the
   * row is null or has no document field — the caller then skips the row, as before.
   */
  private static String requireMappingDocumentField(
      MappingEntryIr entry,
      int i,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    if (entry == null
        || entry.getDocumentField() == null
        || entry.getDocumentField().isBlank()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_MAPPER",
              path,
              resourceName,
              "Mapping row " + (i + 1) + " has no documentField"));
      return null;
    }
    return entry.getDocumentField().trim();
  }

  /** Duplicate document fields (case-insensitive) within one mapper are an error. */
  private static void checkDuplicateDocumentField(
      String documentField,
      Set<String> seenDocumentFields,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    if (!seenDocumentFields.add(documentField.toLowerCase(Locale.ROOT))) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_MAPPER",
              path,
              resourceName,
              "Duplicate mapping documentField '" + documentField + "'"));
    }
  }

  private static void checkMappingBackendPresent(
      MappingEntryIr entry,
      int i,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    if (entry.getBackend() == null || entry.getBackend().isBlank()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_MAPPER",
              path,
              resourceName,
              "Mapping row " + (i + 1) + " has no backend field"));
    }
  }

  private static void validateMappingCondition(
      MappingEntryIr entry,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    try {
      if (entry.getCondition() != null && !entry.getCondition().isBlank()) {
        PSPipelineMappingEvaluator.validateCondition(entry.getCondition());
      }
    } catch (IllegalArgumentException e) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_CONDITION",
              path,
              resourceName,
              e.getMessage()));
    }
  }

  private static void validateMappingTransform(
      MappingEntryIr entry,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    try {
      PSPipelineMappingEvaluator.validateTransform(
          entry.getTransform(), entry.getTransformArgs());
    } catch (IllegalArgumentException e) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_TRANSFORM",
              path,
              resourceName,
              e.getMessage()));
    }
  }

  /** Qualified column backends must reference a backend-tank table alias (non-HTTP tanks). */
  private static void validateMappingTankAlias(
      MappingEntryIr entry,
      boolean aliasCheckApplies,
      Set<String> tableAliases,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    if (!aliasCheckApplies
        || !MappingEntryIr.BACKEND_KIND_COLUMN.equals(entry.getBackendKind())
        || entry.getBackend() == null
        || !entry.getBackend().contains(".")) {
      return;
    }
    String alias = qualifiedAlias(entry.getBackend());
    if (alias.isEmpty() || tableAliases.contains(alias.toUpperCase(Locale.ROOT))) {
      return;
    }
    problems.add(
        nativeProblem(
            CollectingApplicationValidator.SEVERITY_ERROR,
            "NATIVE_IR_MAPPER_TANK",
            path,
            resourceName,
            "Mapping backend '" + entry.getBackend().trim() + "' references table alias '"
                + alias + "' which is not a backend tank table on resource "
                + resourceName));
  }

  /** Stale updater keys: entries that no longer match any mapped backend column (UPD-03 mirror). */
  private static void validateNativeUpdaterKeys(
      PipelineResourceIr resource,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    UpdaterStageIr updater =
        resource.getStages() != null ? resource.getStages().getUpdater() : null;
    if (updater == null || updater.getKeyColumns() == null || updater.getKeyColumns().isEmpty()) {
      return;
    }
    String path = "resources/" + resourceName + "/updater";
    Set<String> universe = mappedBackendColumns(resource);
    List<BackendTableRefIr> multiTables = multiTableBackendRefs(resource);
    Map<String, Set<String>> columnsByTable =
        multiTables != null ? mappedBackendColumnsByTable(resource, multiTables) : null;
    Set<String> seen = new HashSet<>();
    for (String rawKey : updater.getKeyColumns()) {
      String key = rawKey != null ? rawKey.trim() : "";
      if (key.isEmpty()) {
        problems.add(
            nativeProblem(
                CollectingApplicationValidator.SEVERITY_ERROR,
                "NATIVE_IR_UPDATER_KEY",
                path,
                resourceName,
                "Updater keyColumns contains a blank entry"));
        continue;
      }
      String bare = bareColumnName(key).toUpperCase(Locale.ROOT);
      if (multiTables != null) {
        validateMultiTableUpdaterKey(
            multiTables, columnsByTable, seen, key, bare, path, resourceName, problems);
        continue;
      }
      if (!seen.add(bare)) {
        problems.add(
            nativeProblem(
                CollectingApplicationValidator.SEVERITY_ERROR,
                "NATIVE_IR_UPDATER_KEY",
                path,
                resourceName,
                "Updater keyColumns entry is duplicated: " + key));
        continue;
      }
      if (!universe.contains(bare)) {
        problems.add(
            nativeProblem(
                CollectingApplicationValidator.SEVERITY_ERROR,
                "NATIVE_IR_UPDATER_KEY",
                path,
                resourceName,
                "Updater keyColumn '" + key
                    + "' does not match any mapped backend column on resource " + resourceName));
      }
    }
  }

  /** Multi-table updater-key diagnostics: qualifier required, duplicate/unknown fail closed. */
  private static void validateMultiTableUpdaterKey(
      List<BackendTableRefIr> tables,
      Map<String, Set<String>> columnsByTable,
      Set<String> seen,
      String key,
      String bare,
      String path,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    String qualifier = keyQualifierSegment(key);
    if (qualifier.isEmpty()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_UPDATER_KEY",
              path,
              resourceName,
              "Updater keyColumn '" + key
                  + "' must be qualified as alias.column for multi-table tanks"));
      return;
    }
    List<BackendTableRefIr> aliasMatches = matchingTables(tables, qualifier, true);
    List<BackendTableRefIr> tableMatches =
        aliasMatches.isEmpty() ? matchingTables(tables, qualifier, false) : List.of();
    if (aliasMatches.size() + tableMatches.size() > 1) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_UPDATER_KEY",
              path,
              resourceName,
              "Updater keyColumn '" + key + "' qualifier is ambiguous for multi-table tanks"));
      return;
    }
    List<BackendTableRefIr> matches = aliasMatches.isEmpty() ? tableMatches : aliasMatches;
    if (matches.isEmpty()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_UPDATER_KEY",
              path,
              resourceName,
              "Updater keyColumn '" + key + "' qualifier does not match a backend table"));
      return;
    }
    String alias = effectiveTableAlias(matches.get(0)).toUpperCase(Locale.ROOT);
    if (!seen.add(alias + "." + bare)) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_UPDATER_KEY",
              path,
              resourceName,
              "Updater keyColumns entry is duplicated: " + key));
      return;
    }
    Set<String> cols = columnsByTable.get(alias);
    if (cols == null || !cols.contains(bare)) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_UPDATER_KEY",
              path,
              resourceName,
              "Updater keyColumn '" + key
                  + "' does not match any mapped backend column on resource " + resourceName));
    }
  }

  /** Broken join graphs: missing edges, single-table edges, unknown aliases, translators. */
  private static void validateNativeJoins(
      String resourceName,
      BackendTankStageIr tank,
      List<BackendTableRefIr> tables,
      Set<String> tableAliases,
      List<ApplicationValidationProblem> problems) {
    if (tank == null || !tank.isPresent()) {
      return;
    }
    String path = "resources/" + resourceName + "/backendTank/joins";
    List<BackendJoinIr> joins = tank.getJoins() != null ? tank.getJoins() : List.of();
    if (hasBrokenTankShape(resourceName, tank, tables, joins, path, problems)) {
      return;
    }
    warnJoinCountMismatch(resourceName, tank, joins, path, problems);
    for (int i = 0; i < joins.size(); i++) {
      validateNativeJoinEdge(joins.get(i), i, path, resourceName, tableAliases, problems);
    }
  }

  /**
   * Tank-shape breaks that stop further join checks (declared count with no edges, multi-table
   * tank with no edges, single table with edges). Returns {@code true} when a problem was
   * recorded and edge checks must be skipped, preserving the original early-return order.
   */
  private static boolean hasBrokenTankShape(
      String resourceName,
      BackendTankStageIr tank,
      List<BackendTableRefIr> tables,
      List<BackendJoinIr> joins,
      String path,
      List<ApplicationValidationProblem> problems) {
    if (joins.isEmpty() && tank.getJoinCount() > 0) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              path,
              resourceName,
              "Backend tank declares joinCount " + tank.getJoinCount()
                  + " but has no join edges on resource " + resourceName));
      return true;
    }
    if (tables.size() > 1 && joins.isEmpty()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              path,
              resourceName,
              "Backend tank has " + tables.size()
                  + " tables but no join edges on resource " + resourceName));
      return true;
    }
    if (tables.size() == 1 && !joins.isEmpty()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              path,
              resourceName,
              "Backend tank has join edges but only one table on resource " + resourceName));
      return true;
    }
    return false;
  }

  /** Inventory drift: declared {@code joinCount} disagrees with the edge list (warning only). */
  private static void warnJoinCountMismatch(
      String resourceName,
      BackendTankStageIr tank,
      List<BackendJoinIr> joins,
      String path,
      List<ApplicationValidationProblem> problems) {
    if (tank.getJoinCount() != joins.size()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_WARNING,
              "NATIVE_IR_JOIN",
              path,
              resourceName,
              "Backend tank joinCount " + tank.getJoinCount()
                  + " does not match join edges (" + joins.size() + ") on resource "
                  + resourceName));
    }
  }

  /** One join edge: classic translators are rejected; each side must name a known table alias. */
  private static void validateNativeJoinEdge(
      BackendJoinIr join,
      int i,
      String path,
      String resourceName,
      Set<String> tableAliases,
      List<ApplicationValidationProblem> problems) {
    if (join == null) {
      return;
    }
    String joinPath = path + "[" + (i + 1) + "]";
    if (join.isTranslatorPresent()) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              joinPath,
              resourceName,
              "Join edge " + (i + 1) + " carries a classic translator the SQL planner "
                  + "rejects on resource " + resourceName));
    }
    for (String side : new String[] {join.getLeft(), join.getRight()}) {
      validateJoinSide(side, i, joinPath, resourceName, tableAliases, problems);
    }
  }

  private static void validateJoinSide(
      String side,
      int i,
      String joinPath,
      String resourceName,
      Set<String> tableAliases,
      List<ApplicationValidationProblem> problems) {
    if (side == null || side.isBlank() || !side.contains(".")) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              joinPath,
              resourceName,
              "Join edge " + (i + 1) + " side '" + side
                  + "' is not a qualified ALIAS.COLUMN reference on resource "
                  + resourceName));
      return;
    }
    String alias = qualifiedAlias(side);
    if (!alias.isEmpty() && !tableAliases.contains(alias.toUpperCase(Locale.ROOT))) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_JOIN",
              joinPath,
              resourceName,
              "Join edge " + (i + 1) + " references unknown table alias '" + alias
                  + "' on resource " + resourceName));
    }
  }

  /** Unsafe native selector statements (same fail-closed gate the planner applies at execute). */
  private static void validateNativeSelector(
      PipelineResourceIr resource,
      String resourceName,
      List<ApplicationValidationProblem> problems) {
    SelectorStageIr selector =
        resource.getStages() != null ? resource.getStages().getSelector() : null;
    if (selector == null
        || !selector.isPresent()
        || !SelectorStageIr.METHOD_NATIVE.equals(selector.getMethod())
        || selector.getNativeStatement() == null
        || selector.getNativeStatement().isBlank()) {
      return;
    }
    try {
      PSPipelineSqlPlanner.validateNativeSelectStatement(selector.getNativeStatement());
    } catch (PSPipelineIrException e) {
      problems.add(
          nativeProblem(
              CollectingApplicationValidator.SEVERITY_ERROR,
              "NATIVE_IR_SELECTOR",
              "resources/" + resourceName + "/selector",
              resourceName,
              e.getMessage()));
    }
  }

  /**
   * Table-alias segment of a qualified column reference ({@code ALIAS.COLUMN} or {@code
   * DB.ALIAS.COLUMN} → {@code ALIAS}); empty for bare columns. Mirrors the SQL planner's
   * last-segment rule.
   */
  static String qualifiedAlias(String backend) {
    String trimmed = backend != null ? backend.trim() : "";
    int dot = trimmed.lastIndexOf('.');
    if (dot < 0) {
      return "";
    }
    String prefix = trimmed.substring(0, dot).trim();
    int prev = prefix.lastIndexOf('.');
    return prev >= 0 ? prefix.substring(prev + 1).trim() : prefix;
  }

  /** Build one native IR validation problem row. */
  private static ApplicationValidationProblem nativeProblem(
      String severity, String code, String path, String resource, String message) {
    ApplicationValidationProblem problem = new ApplicationValidationProblem();
    problem.setSeverity(severity);
    problem.setCode(code);
    problem.setMessage(message);
    problem.setResource(resource);
    problem.setPath(path);
    return problem;
  }

  @Override
  public ApplicationExport exportApplication(URI baseUri, String idOrName) {
    // baseUri reserved for HATEOAS link building (interface contract)
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    PSApplication app = applicationLoader.apply(resolved.name, resolved.token);
    if (app == null) {
      return null;
    }
    ApplicationExport exported = new ApplicationExport();
    exported.setName(resolved.name);
    exported.setXml(toApplicationXml(app));
    return exported;
  }

  @Override
  public ApplicationDetail importApplication(URI baseUri, String xml) {
    // baseUri reserved for HATEOAS link building (interface contract)
    requireAdmin();
    PSApplication parsed = parseApplicationXml(xml);
    String name = validateNewApplicationName(parsed.getName());
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline import");
    }
    PSSecurityToken tok = req.getSecurityToken();
    assertApplicationNameUnique(name, summaryLoader.apply(tok));
    // Create-only: drop the exported id so the object store allocates a fresh one. Saving with
    // the source id would resolve as a rename of the existing application.
    parsed.setId(0);
    saveNewApplicationWithRollback(parsed, tok, name, null, false);
    ApplicationDetail detail = detailLoader.load(name, tok);
    if (detail == null) {
      // Fallback from the parsed design object when object-store detail is unavailable.
      detail = toDetail(parsed);
    }
    detail.setActive(lifecycleOps.isActive(name));
    return detail;
  }

  @Override
  public ApplicationBundleExport exportBundle(URI baseUri, String idOrName) {
    // baseUri reserved for HATEOAS link building (interface contract)
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    PSApplication app = applicationLoader.apply(resolved.name, resolved.token);
    if (app == null) {
      return null;
    }
    String xml = toApplicationXml(app);
    Map<String, byte[]> files;
    try {
      files =
          bundleIo.readBundleFiles(
              resolved.name, resolved.summary.getAppRoot(), resolved.token);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to export pipeline bundle for {}", resolved.name, e);
      throw new IllegalStateException("Failed to export pipeline application bundle", e);
    }
    byte[] zip;
    try {
      zip = PipelineBundleZip.buildBundle(xml, files);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.BAD_REQUEST);
    }
    return new ApplicationBundleExport(resolved.name, zip);
  }

  @Override
  public ApplicationDetail importBundle(URI baseUri, byte[] zipBytes, String nameOverride) {
    // baseUri reserved for HATEOAS link building (interface contract)
    requireAdmin();
    PipelineBundleZip.ParsedBundle bundle;
    try {
      bundle = PipelineBundleZip.parseBundle(zipBytes);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid pipeline bundle zip",
          Response.Status.BAD_REQUEST);
    }
    PSApplication parsed = parseApplicationXml(bundle.designXml());
    String xmlName = parsed.getName();
    String name =
        StringUtils.isBlank(nameOverride)
            ? validateNewApplicationName(xmlName)
            : validateNewApplicationName(nameOverride);
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline bundle import");
    }
    PSSecurityToken tok = req.getSecurityToken();
    PSApplicationSummary[] sums = summaryLoader.apply(tok);
    assertApplicationNameUnique(name, sums);
    if (!name.equals(xmlName)) {
      parsed.setName(name);
      if (Objects.equals(xmlName, parsed.getRequestRoot())) {
        parsed.setRequestRoot(name);
      }
    }
    String requestRoot = "";
    if (!bundle.files().isEmpty()) {
      requestRoot = requireBundleRequestRoot(name, parsed, sums);
      requireBundleDirectoryFresh(name, requestRoot);
    }
    // Create-only: drop the exported id so the object store allocates a fresh one. Saving with
    // the source id would resolve as a rename of the existing application.
    parsed.setId(0);
    StagedBundleFiles staged = null;
    if (!bundle.files().isEmpty()) {
      staged = stageBundleFilesOrFail(name, requestRoot, bundle.files());
    }
    saveNewApplicationWithRollback(parsed, tok, name, staged, true);
    ApplicationDetail detail = detailLoader.load(name, tok);
    if (detail == null) {
      // Fallback from the parsed design object when object-store detail is unavailable.
      detail = toDetail(parsed);
    }
    detail.setActive(lifecycleOps.isActive(name));
    return detail;
  }

  /**
   * Validates the bundle target directory: non-blank, a single portable segment (never {@code
   * .}, which resolves to the server root), and unused by any cataloged application. Called only
   * when the bundle carries auxiliary files.
   *
   * @return effective request root
   */
  private String requireBundleRequestRoot(
      String name, PSApplication parsed, PSApplicationSummary[] sums) {
    String requestRoot = parsed.getRequestRoot() != null ? parsed.getRequestRoot() : "";
    if (StringUtils.isBlank(requestRoot)) {
      throw new WebApplicationException(
          "Cannot import pipeline application '"
              + name
              + "': the bundle carries auxiliary files but the design has no request root",
          Response.Status.BAD_REQUEST);
    }
    if (!isSafeApplicationName(requestRoot) || ".".equals(requestRoot)) {
      throw new WebApplicationException(
          "Cannot import pipeline application '"
              + name
              + "': the design request root must be a single portable directory name",
          Response.Status.BAD_REQUEST);
    }
    assertRequestRootUnique(requestRoot, sums);
    return requestRoot;
  }

  /**
   * Fails closed with 409 when the application directory already exists on disk: staging must
   * never write into (or roll back) a directory it did not create.
   */
  private void requireBundleDirectoryFresh(String name, String requestRoot) {
    try {
      if (bundleIo.directoryExists(requestRoot)) {
        throw new WebApplicationException(
            "Cannot import pipeline application '"
                + name
                + "': the application directory already exists",
            Response.Status.CONFLICT);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to inspect application directory for {}", name, e);
      throw new IllegalStateException("Failed to inspect application directory", e);
    }
  }

  /** Stages bundled files, mapping staging failures to the import contract. */
  private StagedBundleFiles stageBundleFilesOrFail(
      String name, String requestRoot, Map<String, byte[]> files) {
    try {
      return bundleIo.stageBundleFiles(requestRoot, files);
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(
          "Cannot import pipeline application '" + name + "': " + e.getMessage(),
          Response.Status.BAD_REQUEST);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (FileAlreadyExistsException e) {
      // Lost a staging race after the pre-check: fail closed, nothing is overwritten.
      throw new WebApplicationException(
          "Cannot import pipeline application '"
              + name
              + "': the application directory already exists",
          Response.Status.CONFLICT);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.error("Failed to stage pipeline bundle files for {}", name, e);
      throw new IllegalStateException("Failed to stage pipeline bundle files", e);
    }
  }

  @Override
  public ApplicationDetail createApplication(URI baseUri, PipelineCreateRequest request) {
    requireAdmin();
    if (request == null) {
      throw new IllegalArgumentException("pipeline create request is required");
    }
    String name = validateNewApplicationName(request.getName());
    String requestRoot =
        StringUtils.isNotBlank(request.getRequestRoot())
            ? validateNewApplicationName(request.getRequestRoot())
            : name;
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline create");
    }
    PSSecurityToken tok = req.getSecurityToken();
    assertApplicationNameUnique(name, summaryLoader.apply(tok));
    PSApplication blank = persistOps.createEmptyApplication();
    blank.setId(0);
    blank.setName(name);
    blank.setRequestRoot(requestRoot);
    if (request.getDescription() != null) {
      blank.setDescription(request.getDescription().trim());
    }
    blank.setEnabled(Boolean.TRUE.equals(request.getEnabled()));
    try {
      persistOps.saveNewApplication(blank, tok);
    } catch (WebApplicationException | IllegalStateException e) {
      rollbackPartialImport(name, tok);
      throw mapImportSaveFailure(e, name);
    } catch (PSNonUniqueException | PSLockedException e) {
      throw new WebApplicationException("Application already exists: " + name, 409);
    } catch (PSSystemValidationException e) {
      rollbackPartialImport(name, tok);
      String msg =
          StringUtils.isNotBlank(e.getMessage())
              ? e.getMessage()
              : "Invalid pipeline application settings";
      throw new WebApplicationException(msg, Response.Status.BAD_REQUEST);
    } catch (PSAuthorizationException e) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    } catch (RuntimeException e) {
      rollbackPartialImport(name, tok);
      throw mapImportSaveFailure(e, name);
    } catch (Exception e) {
      rollbackPartialImport(name, tok);
      log.error("Failed to create pipeline application {}", name, e);
      throw new IllegalStateException("Failed to create pipeline application", e);
    }
    ApplicationDetail detail = detailLoader.load(name, tok);
    if (detail == null) {
      detail = toDetail(blank);
    }
    detail.setActive(lifecycleOps.isActive(name));
    return detail;
  }

  @Override
  public ApplicationDetail updateApplicationMetadata(
      URI baseUri, String idOrName, PipelineApplicationUpdateRequest request) {
    requireAdmin();
    if (request == null) {
      throw new WebApplicationException("Metadata body is required", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    String newDescription =
        request.getDescription() != null ? request.getDescription().trim() : null;
    String newRequestRoot =
        StringUtils.isNotBlank(request.getRequestRoot())
            ? validateNewApplicationName(request.getRequestRoot())
            : null;
    try {
      persistOps.saveApplicationMetadata(
          resolved.name, newDescription, newRequestRoot, resolved.token);
    } catch (PSNotFoundException e) {
      return null;
    } catch (Exception e) {
      throw mapMetadataUpdateFailure(e, resolved.name);
    }
    syncNativeIrMetadata(resolved.name, newDescription, newRequestRoot);
    return detailAfterLifecycle(resolved);
  }

  /**
   * Maps a classic metadata save failure to the exception the REST layer rethrows. Runtime
   * failures ({@link WebApplicationException} / {@link IllegalStateException} / other unchecked)
   * propagate unchanged; checked failures map to their contract status.
   */
  private static RuntimeException mapMetadataUpdateFailure(Exception e, String name) {
    if (e instanceof WebApplicationException || e instanceof IllegalStateException) {
      return (RuntimeException) e;
    }
    if (e instanceof PSNonUniqueException) {
      return new WebApplicationException(
          "Application request root already in use", Response.Status.CONFLICT);
    }
    if (e instanceof PSLockedException || e instanceof PSNotLockedException) {
      return new WebApplicationException(
          "Application design is locked by another session", Response.Status.CONFLICT);
    }
    if (e instanceof PSSystemValidationException) {
      String msg =
          StringUtils.isNotBlank(e.getMessage())
              ? e.getMessage()
              : "Application failed validation";
      return new WebApplicationException(msg, Response.Status.BAD_REQUEST);
    }
    if (e instanceof PSAuthorizationException) {
      return new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
    if (e instanceof RuntimeException runtime) {
      return runtime;
    }
    // A requestRoot rename onto an existing root directory surfaces from the object
    // store wrapped in PSServerException (cause PSNonUniqueException) — that is a
    // conflict, not a 500 (live #8406 QA run).
    for (Throwable cur = e; cur != null; cur = cur.getCause()) {
      if (cur instanceof PSNonUniqueException) {
        return new WebApplicationException(
            "Application request root already in use", Response.Status.CONFLICT);
      }
    }
    log.error("Failed to update pipeline application metadata {}", name, e);
    return new IllegalStateException("Failed to update pipeline application metadata", e);
  }

  /**
   * Keep native IR {@code app.description}/{@code app.requestRoot} in lockstep with the classic
   * metadata edit (APP-05). No-op when no native IR exists yet — the next import/promotion stamps
   * current classic metadata. A sync failure fails closed (500, never a stale 200 claim).
   */
  private void syncNativeIrMetadata(String name, String description, String requestRoot) {
    try {
      IPSPipelineIrService ir = irSupplier.get();
      if (ir == null) {
        return;
      }
      PipelineIrDocument doc = ir.load(name).orElse(null);
      if (doc == null) {
        return;
      }
      if (doc.getApp() == null) {
        doc.setApp(new PipelineAppMeta());
      }
      boolean changed = false;
      if (description != null && !description.equals(doc.getApp().getDescription())) {
        doc.getApp().setDescription(description);
        changed = true;
      }
      if (requestRoot != null && !requestRoot.equals(doc.getApp().getRequestRoot())) {
        doc.getApp().setRequestRoot(requestRoot);
        changed = true;
      }
      if (changed) {
        ir.save(doc);
      }
    } catch (PSPipelineIrException e) {
      log.error("Failed to sync native IR metadata for {}", name, e);
      throw new IllegalStateException("Failed to sync native IR metadata", e);
    }
  }

  @Override
  public PipelineIrDocument promoteToNativeIr(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName) || !isSafeApplicationName(idOrName.trim())) {
      throw new WebApplicationException("Invalid pipeline application name", 400);
    }
    ResolvedApp resolved = resolveForLifecycle(idOrName);
    if (resolved == null) {
      return null;
    }
    if (resolved.summary.isHidden()) {
      throw new WebApplicationException(HIDDEN_NOT_ALLOWED, Response.Status.BAD_REQUEST);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      if (ir.exists(resolved.name)) {
        throw new WebApplicationException(
            "Native IR already exists for this application", Response.Status.CONFLICT);
      }
      PipelineIrDocument doc = getPipelineIr(baseUri, resolved.name);
      if (doc == null) {
        return null;
      }
      doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
      if (doc.getApp() == null) {
        doc.setApp(new PipelineAppMeta());
      }
      if (StringUtils.isBlank(doc.getApp().getName())) {
        doc.getApp().setName(resolved.name);
      }
      ir.save(doc);
      return doc;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPipelineIrException e) {
      String msg =
          e.getMessage() != null ? e.getMessage() : "Failed to promote pipeline to Native IR";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline IR not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  @Override
  public ApplicationDetail importNativeIr(URI baseUri, String json) {
    requireAdmin();
    if (StringUtils.isBlank(json)) {
      throw new WebApplicationException("Native IR JSON is required", 400);
    }
    IPSPipelineIrService ir = irSupplier.get();
    PipelineIrDocument doc = parseNativeIrForImport(ir, json);
    String name = validateNativeIrForImport(doc);
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for pipeline IR import");
    }
    PSSecurityToken tok = req.getSecurityToken();
    assertApplicationNameUnique(name, summaryLoader.apply(tok));
    requireAbsentNativeIr(ir, name);
    prepareNativeIrImportDoc(name, doc);
    PSApplication blank = buildImportApplicationShell(doc, name);
    saveNewApplicationForImport(blank, tok, name);
    saveImportedNativeIr(ir, doc, name, tok);
    return loadDetailAfterImport(name, tok, blank);
  }

  /** Parses imported Native IR JSON, mapping parse failures to the 400 import contract. */
  private static PipelineIrDocument parseNativeIrForImport(
      IPSPipelineIrService ir, String json) {
    try {
      return ir.fromJson(json);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid Native IR JSON", 400);
    }
  }

  /** Fails closed with 409 when the native IR already exists for the validated app name. */
  private static void requireAbsentNativeIr(IPSPipelineIrService ir, String name) {
    try {
      if (ir.exists(name)) {
        throw new WebApplicationException(
            "Application already exists: " + name, Response.Status.CONFLICT);
      }
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to import Native IR", 400);
    }
  }

  /** Stamps the imported IR document as native and defaults a blank request root to the name. */
  private static void prepareNativeIrImportDoc(String name, PipelineIrDocument doc) {
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(name);
    if (StringUtils.isBlank(doc.getApp().getRequestRoot())) {
      doc.getApp().setRequestRoot(name);
    }
  }

  /** Creates the blank classic application shell mirroring imported native IR app metadata. */
  private PSApplication buildImportApplicationShell(PipelineIrDocument doc, String name) {
    PSApplication blank = persistOps.createEmptyApplication();
    blank.setId(0);
    blank.setName(name);
    blank.setRequestRoot(doc.getApp().getRequestRoot());
    if (doc.getApp().getDescription() != null) {
      blank.setDescription(doc.getApp().getDescription().trim());
    }
    blank.setEnabled(doc.getApp().isEnabled());
    return blank;
  }

  /**
   * Persists the classic shell for an imported native IR app, mapping save failures to the import
   * contract (409 duplicate, 400 validation, 403 authorization, rollback on late failures).
   */
  private void saveNewApplicationForImport(
      PSApplication blank, PSSecurityToken tok, String name) {
    try {
      persistOps.saveNewApplication(blank, tok);
    } catch (WebApplicationException | IllegalStateException e) {
      rollbackPartialImport(name, tok);
      throw mapImportSaveFailure(e, name);
    } catch (PSNonUniqueException | PSLockedException e) {
      throw new WebApplicationException("Application already exists: " + name, 409);
    } catch (PSSystemValidationException e) {
      throw rollbackAndRejectInvalidImport(e, name, tok);
    } catch (PSAuthorizationException e) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    } catch (RuntimeException e) {
      rollbackPartialImport(name, tok);
      throw mapImportSaveFailure(e, name);
    } catch (Exception e) {
      throw mapImportUnexpectedFailure(e, name, tok);
    }
  }

  /** Rolls back the partial shell and maps a validation failure to the 400 import contract. */
  private WebApplicationException rollbackAndRejectInvalidImport(
      PSSystemValidationException e, String name, PSSecurityToken tok) {
    rollbackPartialImport(name, tok);
    String msg =
        StringUtils.isNotBlank(e.getMessage())
            ? e.getMessage()
            : "Invalid pipeline application settings";
    return new WebApplicationException(msg, Response.Status.BAD_REQUEST);
  }

  /**
   * Maps an unexpected classic-shell save failure. A wrapped {@link PSNonUniqueException} is a 409
   * before rollback (a competing app owns the name/root; deleting here could remove that winner's
   * application, agy non-blocking #8406); anything else rolls back and fails with a 500.
   */
  private RuntimeException mapImportUnexpectedFailure(
      Exception e, String name, PSSecurityToken tok) {
    for (Throwable cur = e; cur != null; cur = cur.getCause()) {
      if (cur instanceof PSNonUniqueException) {
        return new WebApplicationException(
            "Application already exists: " + name, Response.Status.CONFLICT);
      }
    }
    rollbackPartialImport(name, tok);
    log.error("Failed to import Native IR pipeline application {}", name, e);
    return new IllegalStateException("Failed to import Native IR pipeline application", e);
  }

  /** Persists the native IR document, rolling the classic shell back on any save failure. */
  private void saveImportedNativeIr(
      IPSPipelineIrService ir, PipelineIrDocument doc, String name, PSSecurityToken tok) {
    try {
      ir.save(doc);
    } catch (PSPipelineIrException e) {
      // Roll the classic shell back so a retry is not a spurious 409.
      rollbackPartialImport(name, tok);
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to persist Native IR", 400);
    } catch (RuntimeException e) {
      // Unchecked save failures must not leak the classic shell either (agy BLOCK #8406).
      rollbackPartialImport(name, tok);
      throw e;
    }
  }

  /** Loads the created application detail, falling back to the shell and stamping active state. */
  private ApplicationDetail loadDetailAfterImport(
      String name, PSSecurityToken tok, PSApplication blank) {
    ApplicationDetail detail = detailLoader.load(name, tok);
    if (detail == null) {
      detail = toDetail(blank);
    }
    detail.setActive(lifecycleOps.isActive(name));
    return detail;
  }

  /**
   * Validate an imported Native IR document (APP-05) before anything persists: supported IR
   * version, safe unique application/resource names, and safe binary bindings. Returns the
   * validated application name.
   */
  private static String validateNativeIrForImport(PipelineIrDocument doc) {
    if (doc == null || doc.getApp() == null) {
      throw new WebApplicationException("Native IR app metadata is required", 400);
    }
    if (StringUtils.isBlank(doc.getIrVersion())) {
      doc.setIrVersion(PipelineIrDocument.CURRENT_IR_VERSION);
    } else if (!PipelineIrDocument.CURRENT_IR_VERSION.equals(doc.getIrVersion().trim())) {
      throw new WebApplicationException("Unsupported pipeline IR version", 400);
    }
    String name = validateNewApplicationName(doc.getApp().getName());
    if (StringUtils.isNotBlank(doc.getApp().getRequestRoot())) {
      doc.getApp().setRequestRoot(
          validateNewApplicationName(doc.getApp().getRequestRoot()));
    }
    if (doc.getResources() == null) {
      doc.setResources(new java.util.ArrayList<>());
    }
    java.util.Set<String> seen = new java.util.HashSet<>();
    for (com.percussion.services.pipeline.model.PipelineResourceIr resource :
        doc.getResources()) {
      if (resource == null) {
        throw new WebApplicationException("Native IR resource is required", 400);
      }
      String safeName = requireValidResourceName(resource.getName());
      resource.setName(safeName);
      if (!seen.add(safeName)) {
        throw new WebApplicationException("Duplicate Native IR resource name", 400);
      }
      validateNativeIrBinary(resource.getBinary());
    }
    return name;
  }

  /** Validate one imported IR binary binding (fixture path and/or BIN-02/BIN-03 fields). */
  private static void validateNativeIrBinary(
      com.percussion.services.pipeline.model.PipelineBinaryResourceIr binary) {
    if (binary == null) {
      return;
    }
    try {
      boolean anySql =
          StringUtils.isNotBlank(binary.getSqlTable())
              || StringUtils.isNotBlank(binary.getSqlBlobColumn())
              || StringUtils.isNotBlank(binary.getSqlKeyColumn())
              || StringUtils.isNotBlank(binary.getSqlKeyParam());
      if (anySql && !binary.hasSqlBinding()) {
        throw new PSPipelineIrException(
            "Binary SQL binding requires table, blob column, key column, and key param");
      }
      if (StringUtils.isNotBlank(binary.getPath())) {
        binary.setPath(PSPipelineBinaryPath.requireSafe(binary.getPath()));
      }
      if (anySql) {
        binary.setSqlTable(PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlTable(), "table"));
        binary.setSqlBlobColumn(
            PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlBlobColumn(), "blob column", false));
        binary.setSqlKeyColumn(
            PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlKeyColumn(), "key column", false));
        binary.setSqlKeyParam(
            PSPipelineBinaryPath.requireSafeSqlIdentifier(binary.getSqlKeyParam(), "key param", false));
      }
      binary.setContentDisposition(
          PSPipelineBinaryPath.requireSafeContentDisposition(binary.getContentDisposition()));
      binary.setFilename(PSPipelineBinaryPath.requireSafeFilename(binary.getFilename()));
      binary.setContentType(PSPipelineBinaryPath.requireSafeContentType(binary.getContentType()));
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid Native IR binary resource", 400);
    }
  }

  @Override
  public PipelineResourceIr createResource(
      URI baseUri, String appName, PipelineResourceRequest request) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    if (request == null) {
      throw new IllegalArgumentException("Pipeline resource request is required");
    }
    String resName = requireValidResourceName(request.getName());
    String kind = normalizeCreatableResourceKind(request.getKind());
    String requestPage = normalizeOptionalRequestPage(request.getRequestPage(), resName);
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      if (doc.findResource(resName) != null) {
        throw new WebApplicationException("Pipeline resource already exists: " + resName, 409);
      }
      PipelineResourceIr resource = new PipelineResourceIr();
      resource.setName(resName);
      resource.setKind(kind);
      if (request.getDescription() != null) {
        resource.setDescription(request.getDescription().trim());
      }
      resource.setRequestPage(requestPage);
      applyCreateBootstrap(resource, request);
      doc.getResources().add(resource);
      ir.save(doc);
      return resource;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to create pipeline resource", 400);
    }
  }

  /**
   * Apply the optional "From JSON Schema / Sample JSON" bootstrap (parent #1690 §4, #8552) to a
   * newly created resource: validates the supplied schema (or infers one from the sample document)
   * and attaches an enabled inline Page Data Tank JSON Schema contract. Blank mode keeps the
   * legacy blank resource. Unknown modes and malformed documents fail closed with 400 before
   * anything is persisted.
   */
  private static void applyCreateBootstrap(
      PipelineResourceIr resource, PipelineResourceRequest request) {
    String mode =
        request.getBootstrapMode() != null
            ? request.getBootstrapMode().trim().toUpperCase(Locale.ROOT)
            : "";
    if (mode.isEmpty() || "BLANK".equals(mode) || "NONE".equals(mode)) {
      return;
    }
    if (!"JSON_SCHEMA".equals(mode) && !"SAMPLE_JSON".equals(mode)) {
      throw new WebApplicationException(
          "bootstrapMode must be BLANK, JSON_SCHEMA, or SAMPLE_JSON", 400);
    }
    if (PipelineResourceIr.KIND_BINARY.equals(resource.getKind())) {
      throw new WebApplicationException(
          "JSON Schema bootstrap is not supported for BINARY resources", 400);
    }
    String document = request.getBootstrapDocument();
    String schemaText;
    try {
      schemaText =
          "JSON_SCHEMA".equals(mode)
              ? PSPipelineJsonSchemaBootstrap.validateInlineSchema(document)
              : PSPipelineJsonSchemaBootstrap.schemaFromSampleJson(document);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Invalid bootstrap document", 400);
    }
    PageTankStageIr pageTank = new PageTankStageIr();
    pageTank.setPresent(true);
    pageTank.setJsonSchema(requireValidInlineJsonSchema(schemaText));
    pageTank.setJsonSchemaEnabled(true);
    PipelineStagesIr stages =
        resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
    stages.setPageTank(pageTank);
    resource.setStages(stages);
  }

  /**
   * Admin: duplicate an existing native pipeline resource (UI-P-06, #8552) as an independent deep
   * copy under a new name. Duplicate target names are 409; missing source resources are 404.
   */
  @Override
  public PipelineResourceIr copyResource(
      URI baseUri,
      String appName,
      String resourceName,
      PipelineResourceCopyRequest request) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    if (request == null) {
      throw new WebApplicationException("Resource copy body is required", 400);
    }
    String newName = requireValidResourceName(request.getName());
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr source = doc.findResource(safeResource);
      if (source == null) {
        throw new WebApplicationException("Pipeline resource not found", 404);
      }
      if (doc.findResource(newName) != null) {
        throw new WebApplicationException("Pipeline resource already exists: " + newName, 409);
      }
      PipelineResourceIr copy = PSPipelineIrJsonCodec.copyResource(source);
      copy.setName(newName);
      if (request.getDescription() != null) {
        copy.setDescription(request.getDescription().trim());
      }
      copy.setRequestPage(copiedRequestPage(source, newName));
      doc.getResources().add(copy);
      ir.save(doc);
      return copy;
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to copy pipeline resource", 400);
    }
  }

  /** Request page for a duplicated resource: renamed default page, else the source page. */
  private static String copiedRequestPage(PipelineResourceIr source, String newName) {
    String page = source != null ? source.getRequestPage() : null;
    if (StringUtils.isBlank(page)
        || (source != null
            && source.getName() != null
            && page.trim().equals(source.getName().trim()))) {
      return newName;
    }
    return normalizeOptionalRequestPage(page, newName);
  }

  /**
   * Admin: create a native IR resource from a live JDBC table (§4 "From database table").
   * Introspects columns for the allow-listed datasource table, persists a SQL backend tank
   * referencing that table plus starter {@code COLUMN} mapper mappings, and returns the created
   * resource. Duplicate resource names are 409. Never echoes JDBC URLs or credentials.
   */
  @Override
  public PipelineResourceIr createResourceFromTable(
      URI baseUri, String appName, PipelineResourceFromTableRequest request) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    if (request == null) {
      throw new IllegalArgumentException("Resource body is required");
    }
    String resName = requireValidResourceName(request.getName());
    String kind = normalizeCreatableResourceKind(request.getKind());
    String datasourceId =
        request.getDatasourceId() != null ? request.getDatasourceId().trim() : "";
    if (datasourceId.isEmpty()) {
      throw new WebApplicationException("datasourceId is required", 400);
    }
    requireAllowListedDatasource(datasourceId);
    String table = request.getTable() != null ? request.getTable().trim() : "";
    if (!DatabaseExplorerAdaptor.isSafeSqlIdent(table)) {
      throw new WebApplicationException("Invalid table", 400);
    }
    String alias =
        StringUtils.isNotBlank(request.getAlias()) ? request.getAlias().trim() : table;
    if (!DatabaseExplorerAdaptor.isSafeSqlIdent(alias)) {
      throw new WebApplicationException("Invalid table alias", 400);
    }
    TableMetadata metadata = readKeyTableMetadataOrFail(datasourceId, table);
    List<String> columns = normalizedNonBlank(metadata.columns());
    if (columns.isEmpty()) {
      throw new WebApplicationException("Table has no columns: " + table, 400);
    }
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      if (doc.findResource(resName) != null) {
        throw new WebApplicationException("Pipeline resource already exists: " + resName, 409);
      }
      PipelineResourceIr resource = new PipelineResourceIr();
      resource.setName(resName);
      resource.setKind(kind);
      if (request.getDescription() != null) {
        resource.setDescription(request.getDescription().trim());
      }
      resource.setRequestPage(resName);
      PipelineStagesIr stages = new PipelineStagesIr();
      BackendTankStageIr backend = new BackendTankStageIr();
      backend.setPresent(true);
      backend.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
      backend.setDatasourceId(datasourceId);
      BackendTableRefIr ref = new BackendTableRefIr();
      ref.setAlias(alias);
      ref.setTable(table);
      backend.setTables(new ArrayList<>(List.of(ref)));
      backend.setJoins(new ArrayList<>());
      backend.setJoinCount(0);
      stages.setBackendTank(backend);
      stages.setMapper(starterMapperStage(columns, alias));
      resource.setStages(stages);
      doc.getResources().add(resource);
      ir.save(doc);
      return resource;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to create pipeline resource", 400);
    }
  }

  /** Starter mapper stage: one COLUMN row per live column mapped to a camelCase document field. */
  static MapperStageIr starterMapperStage(List<String> columns, String alias) {
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setAllowEmptyDocReturn(false);
    List<MappingEntryIr> mappings = new ArrayList<>();
    Set<String> used = new HashSet<>();
    for (String raw : columns) {
      if (StringUtils.isBlank(raw)) {
        continue;
      }
      String column = raw.trim();
      MappingEntryIr entry = new MappingEntryIr();
      entry.setDocumentField(starterDocumentField(column, used));
      entry.setBackend(alias + "." + column);
      entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      mappings.add(entry);
    }
    mapper.setMappings(mappings);
    return mapper;
  }

  /** Convert a single word into a JSON-friendly document field name (snake_case to camelCase). */
  static String starterDocumentField(String column, Set<String> used) {
    String base = toLowerCamelDocumentField(column);
    if (base.isEmpty()) {
      base = "field";
    }
    String candidate = base;
    int suffix = 2;
    while (!used.add(candidate.toLowerCase(Locale.ROOT))) {
      candidate = base + suffix;
      suffix++;
    }
    return candidate;
  }

  static String toLowerCamelDocumentField(String raw) {
    String trimmed = raw != null ? raw.trim() : "";
    if (trimmed.isEmpty()) {
      return "";
    }
    String[] parts = trimmed.split("[^A-Za-z0-9]+");
    StringBuilder sb = new StringBuilder();
    for (String part : parts) {
      if (part.isEmpty()) {
        continue;
      }
      String lower = part.toLowerCase(Locale.ROOT);
      if (sb.length() == 0) {
        sb.append(lower);
      } else {
        sb.append(Character.toUpperCase(lower.charAt(0))).append(lower.substring(1));
      }
    }
    return sb.toString();
  }

  /**
   * Admin: suggest mapper rows by name similarity ("Guess", MAP-06). Read-only preview — nothing
   * is persisted. Backend columns default to live JDBC metadata for the resource's
   * datasource-bound SQL backend tank (else the resource's existing {@code COLUMN} mappings).
   */
  @Override
  public PipelineMapper guessMapper(
      URI baseUri,
      String appName,
      String resourceName,
      PipelineMapperGuessRequest request) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    PSSecurityToken tok = currentMapperToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = doc.findResource(safeResource);
      if (resource == null) {
        throw new WebApplicationException("Pipeline resource not found", 404);
      }
      PipelineMapperGuessRequest req =
          request != null ? request : new PipelineMapperGuessRequest();
      List<String> documentFields = normalizedNonBlank(req.getDocumentFields());
      if (documentFields.isEmpty()) {
        documentFields = existingDocumentFields(resource);
      }
      if (documentFields.isEmpty()) {
        throw new WebApplicationException(
            "Guess requires candidate documentFields (none supplied or stored)", 400);
      }
      List<String> backendColumns = normalizedNonBlank(req.getBackendColumns());
      if (backendColumns.isEmpty()) {
        backendColumns = deriveBackendColumnsForGuess(resource);
      }
      if (backendColumns.isEmpty()) {
        throw new WebApplicationException(
            "Guess requires candidate backendColumns or a datasource-bound SQL backend tank",
            400);
      }
      PipelineMapper out = new PipelineMapper();
      out.setAllowEmptyDocReturn(
          resource.getStages() != null
              && resource.getStages().getMapper() != null
              && resource.getStages().getMapper().isAllowEmptyDocReturn());
      out.setMappings(suggestMapperRows(backendColumns, documentFields));
      return out;
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to guess mapper rows";
      if (isNotFoundMessage(msg)) {
        throw new WebApplicationException("Pipeline application or resource not found", 404);
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Existing mapper row document fields as Guess candidates. */
  private static List<String> existingDocumentFields(PipelineResourceIr resource) {
    List<String> out = new ArrayList<>();
    MapperStageIr mapper =
        resource != null && resource.getStages() != null
            ? resource.getStages().getMapper()
            : null;
    if (mapper == null || mapper.getMappings() == null) {
      return out;
    }
    for (MappingEntryIr entry : mapper.getMappings()) {
      if (entry != null && StringUtils.isNotBlank(entry.getDocumentField())) {
        out.add(entry.getDocumentField().trim());
      }
    }
    return out;
  }

  /**
   * Backend columns for Guess: live JDBC metadata for a datasource-bound SQL backend tank
   * (qualified {@code alias.COLUMN}), falling back to the resource's existing {@code COLUMN}
   * mapper mappings.
   */
  private List<String> deriveBackendColumnsForGuess(PipelineResourceIr resource) {
    List<String> live = liveTankBackendColumns(resource);
    if (!live.isEmpty()) {
      return live;
    }
    return existingMappedBackendColumns(resource);
  }

  /** Qualified {@code alias.COLUMN} columns from live JDBC metadata for a bound SQL tank. */
  private List<String> liveTankBackendColumns(PipelineResourceIr resource) {
    BackendTankStageIr tank = resourceTank(resource);
    if (!hasLiveSqlBinding(tank)) {
      return new ArrayList<>();
    }
    String datasourceId = tank.getDatasourceId().trim();
    requireAllowListedDatasource(datasourceId);
    List<String> out = new ArrayList<>();
    for (BackendTableRefIr ref : tankTables(tank)) {
      addTableBackendColumns(out, datasourceId, ref);
    }
    return out;
  }

  private static BackendTankStageIr resourceTank(PipelineResourceIr resource) {
    return resource != null && resource.getStages() != null
        ? resource.getStages().getBackendTank()
        : null;
  }

  private static List<BackendTableRefIr> tankTables(BackendTankStageIr tank) {
    return tank.getTables() != null ? tank.getTables() : List.of();
  }

  private void addTableBackendColumns(
      List<String> out, String datasourceId, BackendTableRefIr ref) {
    if (ref == null || StringUtils.isBlank(ref.getTable())) {
      return;
    }
    String table = ref.getTable().trim();
    if (!DatabaseExplorerAdaptor.isSafeSqlIdent(table)) {
      throw new WebApplicationException("Invalid SQL backend table name", 400);
    }
    String alias = StringUtils.isNotBlank(ref.getAlias()) ? ref.getAlias().trim() : table;
    TableMetadata meta = readKeyTableMetadataOrFail(datasourceId, table);
    for (String col : normalizedNonBlank(meta.columns())) {
      out.add(alias + "." + col);
    }
  }

  /** Existing mapper COLUMN backends as Guess candidates when no tank metadata is bound. */
  private static List<String> existingMappedBackendColumns(PipelineResourceIr resource) {
    MapperStageIr mapper =
        resource != null && resource.getStages() != null
            ? resource.getStages().getMapper()
            : null;
    if (mapper == null || mapper.getMappings() == null) {
      return new ArrayList<>();
    }
    List<String> out = new ArrayList<>();
    for (MappingEntryIr entry : mapper.getMappings()) {
      addExistingMappedBackend(out, entry);
    }
    return out;
  }

  private static void addExistingMappedBackend(List<String> out, MappingEntryIr entry) {
    if (entry == null || StringUtils.isBlank(entry.getBackend())) {
      return;
    }
    String kind = entry.getBackendKind();
    if (StringUtils.isNotBlank(kind)
        && !MappingEntryIr.BACKEND_KIND_COLUMN.equalsIgnoreCase(kind.trim())) {
      return;
    }
    String backend = entry.getBackend().trim();
    if (!out.contains(backend)) {
      out.add(backend);
    }
  }

  /**
   * Name-similarity Guess rows: each backend column whose bare name matches a document field
   * (case- and separator-insensitive; full path or last segment) yields a {@code COLUMN} row.
   * Document fields are assigned once (first match wins); unmatched columns are skipped.
   */
  static List<PipelineMapperEntry> suggestMapperRows(
      List<String> backendColumns, List<String> documentFields) {
    List<PipelineMapperEntry> out = new ArrayList<>();
    Set<String> usedDocFields = new HashSet<>();
    for (String rawBackend : backendColumns) {
      addGuessedRow(out, usedDocFields, rawBackend, documentFields);
    }
    return out;
  }

  private static void addGuessedRow(
      List<PipelineMapperEntry> out,
      Set<String> usedDocFields,
      String rawBackend,
      List<String> documentFields) {
    if (StringUtils.isBlank(rawBackend)) {
      return;
    }
    String backend = rawBackend.trim();
    String fullNorm = normalizeGuessName(backend);
    String bareNorm = normalizeGuessName(bareColumnName(backend));
    if (fullNorm.isEmpty() && bareNorm.isEmpty()) {
      return;
    }
    String matched = findGuessMatch(documentFields, usedDocFields, fullNorm, bareNorm);
    if (matched == null) {
      return;
    }
    usedDocFields.add(matched.toLowerCase(Locale.ROOT));
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField(matched);
    row.setBackend(backend);
    row.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    out.add(row);
  }

  /** Prefer full normalized equality, then the document field's last path segment. */
  private static String findGuessMatch(
      List<String> documentFields, Set<String> usedDocFields, String fullNorm, String bareNorm) {
    for (String doc : documentFields) {
      if (matchesFullGuess(doc, usedDocFields, fullNorm)) {
        return doc.trim();
      }
    }
    for (String doc : documentFields) {
      if (matchesBareGuess(doc, usedDocFields, bareNorm)) {
        return doc.trim();
      }
    }
    return null;
  }

  private static boolean isGuessCandidate(String doc, Set<String> usedDocFields) {
    if (StringUtils.isBlank(doc)) {
      return false;
    }
    return !usedDocFields.contains(doc.trim().toLowerCase(Locale.ROOT));
  }

  private static boolean matchesFullGuess(String doc, Set<String> used, String fullNorm) {
    return !fullNorm.isEmpty()
        && isGuessCandidate(doc, used)
        && fullNorm.equals(normalizeGuessName(doc));
  }

  private static boolean matchesBareGuess(String doc, Set<String> used, String bareNorm) {
    return !bareNorm.isEmpty()
        && isGuessCandidate(doc, used)
        && bareNorm.equals(normalizeGuessName(lastDocPathSegment(doc)));
  }

  /** Lowercase alphanumeric-only name token used for Guess comparison. */
  static String normalizeGuessName(String raw) {
    if (raw == null) {
      return "";
    }
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (Character.isLetterOrDigit(c)) {
        sb.append(Character.toLowerCase(c));
      }
    }
    return sb.toString();
  }

  /** Last segment of a document field path (after {@code /} or {@code .}). */
  static String lastDocPathSegment(String docField) {
    String trimmed = docField != null ? docField.trim() : "";
    int slash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('.'));
    return slash >= 0 && slash < trimmed.length() - 1
        ? trimmed.substring(slash + 1)
        : trimmed;
  }

  private static List<String> normalizedNonBlank(List<String> raw) {
    List<String> out = new ArrayList<>();
    if (raw == null) {
      return out;
    }
    for (String item : raw) {
      if (StringUtils.isNotBlank(item)) {
        String trimmed = item.trim();
        if (!out.contains(trimmed)) {
          out.add(trimmed);
        }
      }
    }
    return out;
  }

  /** Reads table metadata for a validated datasource/table or fails closed with 400. */
  private TableMetadata readKeyTableMetadataOrFail(String datasourceId, String table) {
    TableMetadata meta;
    try {
      meta = tableMetadataReader.read(datasourceId, table, null);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(
          "Unable to read JDBC metadata for table " + table, 400);
    }
    if (meta == null) {
      throw new WebApplicationException("Unable to read JDBC metadata for table " + table, 400);
    }
    return meta;
  }

  /**
   * BDT-06 / UPD-03 unique-index validation: when the resource has a datasource-bound SQL backend
   * tank, each updater key column must exist in live JDBC metadata and the key set must cover a
   * primary key or unique index on its table (a superset of a unique constraint is still unique).
   * Resources without a live SQL binding keep the mapped-column validation only.
   */
  private void requireUniqueIndexKeyColumns(PipelineResourceIr resource, UpdaterStageIr stage) {
    List<String> keys = stage.getKeyColumns();
    if (keys == null || keys.isEmpty()) {
      return;
    }
    BackendTankStageIr tank = resourceTank(resource);
    if (!hasLiveSqlBinding(tank)) {
      return;
    }
    String datasourceId = tank.getDatasourceId().trim();
    requireAllowListedDatasource(datasourceId);
    List<BackendTableRefIr> tables = tankTables(tank);
    if (tables.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns require a SQL backend table for unique-index validation", 400);
    }
    validateKeyGroups(keys, tables, datasourceId);
  }

  private static boolean hasLiveSqlBinding(BackendTankStageIr tank) {
    if (tank == null || !tank.isDatasourceAdapter()) {
      return false;
    }
    return tank.getDatasourceId() != null && !tank.getDatasourceId().trim().isEmpty();
  }

  private void validateKeyGroups(
      List<String> keys, List<BackendTableRefIr> tables, String datasourceId) {
    Map<String, BackendTableRefIr> refByAlias = new LinkedHashMap<>();
    Map<String, List<String>> keysByAlias = groupKeysByAlias(keys, tables, refByAlias);
    for (Map.Entry<String, List<String>> group : keysByAlias.entrySet()) {
      validateKeyGroup(
          group.getValue(), refByAlias.get(group.getKey()), datasourceId);
    }
  }

  private static Map<String, List<String>> groupKeysByAlias(
      List<String> keys, List<BackendTableRefIr> tables, Map<String, BackendTableRefIr> refByAlias) {
    Map<String, List<String>> keysByAlias = new LinkedHashMap<>();
    for (String rawKey : keys) {
      String entry = rawKey.trim();
      // Same qualifier extraction as multi-table key validation: the segment before the column
      // (for db.alias.column the alias segment, not the full db.alias prefix).
      String qualifier = keyQualifierSegment(entry);
      String bare = bareColumnName(entry);
      BackendTableRefIr ref = resolveKeyTable(tables, qualifier, entry);
      String alias = effectiveTableAlias(ref);
      refByAlias.putIfAbsent(alias, ref);
      keysByAlias.computeIfAbsent(alias, k -> new ArrayList<>()).add(bare);
    }
    return keysByAlias;
  }

  private void validateKeyGroup(
      List<String> keys, BackendTableRefIr ref, String datasourceId) {
    String table = ref.getTable() != null ? ref.getTable().trim() : "";
    if (!DatabaseExplorerAdaptor.isSafeSqlIdent(table)) {
      throw new WebApplicationException(
          "Invalid SQL backend table name for unique-index validation", 400);
    }
    TableMetadata meta = readKeyTableMetadataOrFail(datasourceId, table);
    requireKeysExistInTable(table, keys, meta.columns());
    requireKeysCoverUniqueIndex(table, keys, meta.uniqueKeys());
  }

  private static void requireKeysExistInTable(
      String table, List<String> keys, List<String> columns) {
    Set<String> universe = upperBareSet(columns);
    List<String> unknown = new ArrayList<>();
    for (String key : keys) {
      if (!universe.contains(bareColumnName(key))) {
        unknown.add(key);
      }
    }
    if (!unknown.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns do not exist in table "
              + table
              + ": "
              + String.join(", ", unknown),
          400);
    }
  }

  private static Set<String> upperBareSet(List<String> names) {
    Set<String> out = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
    for (String name : normalizedNonBlank(names)) {
      out.add(bareColumnName(name));
    }
    return out;
  }

  private static void requireKeysCoverUniqueIndex(
      String table, List<String> keys, List<List<String>> uniqueKeys) {
    Set<String> keySet = upperBareSet(keys);
    List<String> available = new ArrayList<>();
    for (List<String> uniqueKey : uniqueKeys) {
      if (uniqueKey == null || uniqueKey.isEmpty()) {
        continue;
      }
      available.add(String.join(", ", uniqueKey));
      if (coversUniqueKey(keySet, uniqueKey)) {
        return;
      }
    }
    String hint =
        available.isEmpty()
            ? " (no primary key or unique index found)"
            : " (unique keys: " + String.join("; ", available) + ")";
    throw new WebApplicationException(
        "Updater keyColumns are not covered by a primary key or unique index on table "
            + table
            + hint,
        400);
  }

  private static boolean coversUniqueKey(Set<String> keySet, List<String> uniqueKey) {
    Set<String> uniqueSet = upperBareSet(uniqueKey);
    return !uniqueSet.isEmpty() && keySet.containsAll(uniqueSet);
  }

  /** Resolve which backend table a key column belongs to (single-table or qualified multi). */
  private static BackendTableRefIr resolveKeyTable(
      List<BackendTableRefIr> tables, String qualifier, String entry) {
    if (tables.size() == 1) {
      BackendTableRefIr only = tables.get(0);
      // Defensive parity with the multi-table loop below: a null table ref never
      // resolves (unreachable via normal persistence, but must fail closed as 400).
      if (only != null
          && (qualifier.isEmpty()
              || qualifier.equalsIgnoreCase(effectiveTableAlias(only))
              || (only.getTable() != null
                  && qualifier.equalsIgnoreCase(only.getTable().trim())))) {
        return only;
      }
      throw new WebApplicationException(
          "Updater keyColumns qualifier does not match a backend table: " + entry, 400);
    }
    if (qualifier.isEmpty()) {
      throw new WebApplicationException(
          "Updater keyColumns must be qualified as alias.column for multi-table tanks: " + entry,
          400);
    }
    for (BackendTableRefIr ref : tables) {
      if (ref == null) {
        continue;
      }
      if (qualifier.equalsIgnoreCase(effectiveTableAlias(ref))
          || (ref.getTable() != null && qualifier.equalsIgnoreCase(ref.getTable().trim()))) {
        return ref;
      }
    }
    throw new WebApplicationException(
        "Updater keyColumns qualifier does not match a backend table: " + entry, 400);
  }

  private static String effectiveTableAlias(BackendTableRefIr ref) {
    if (ref == null) {
      return "";
    }
    return StringUtils.isNotBlank(ref.getAlias())
        ? ref.getAlias().trim()
        : ref.getTable() != null ? ref.getTable().trim() : "";
  }

  @Override
  public PipelineResourceIr updateResource(
      URI baseUri, String appName, String resourceName, PipelineResourceRequest request) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    if (request == null) {
      throw new IllegalArgumentException("Pipeline resource request is required");
    }
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = doc.findResource(safeResource);
      if (resource == null) {
        throw new WebApplicationException("Pipeline resource not found", 404);
      }
      if (StringUtils.isNotBlank(request.getName())) {
        String newName = requireValidResourceName(request.getName());
        if (!newName.equals(safeResource) && doc.findResource(newName) != null) {
          throw new WebApplicationException("Pipeline resource already exists: " + newName, 409);
        }
        resource.setName(newName);
      }
      if (request.getKind() != null) {
        resource.setKind(normalizeCreatableResourceKind(request.getKind()));
      }
      if (request.getDescription() != null) {
        resource.setDescription(request.getDescription().trim());
      }
      if (request.getRequestPage() != null) {
        resource.setRequestPage(normalizeOptionalRequestPage(request.getRequestPage(), resource.getName()));
      }
      ir.save(doc);
      return resource;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to update pipeline resource", 400);
    }
  }

  @Override
  public boolean deleteResource(URI baseUri, String appName, String resourceName) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      return false;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      boolean removed =
          doc.getResources().removeIf(r -> r != null && safeResource.equals(r.getName()));
      if (!removed) {
        return false;
      }
      ir.save(doc);
      return true;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to delete pipeline resource", 400);
    }
  }

  private static String normalizeCreatableResourceKind(String rawKind) {
    if (StringUtils.isBlank(rawKind)) {
      return PipelineResourceIr.KIND_QUERY;
    }
    String upper = rawKind.trim().toUpperCase(Locale.ROOT);
    if (PipelineResourceIr.KIND_QUERY.equals(upper)
        || PipelineResourceIr.KIND_UPDATE.equals(upper)
        || PipelineResourceIr.KIND_BINARY.equals(upper)) {
      return upper;
    }
    throw new IllegalArgumentException(
        "Resource kind must be QUERY, UPDATE, or BINARY");
  }

  private static String normalizeOptionalRequestPage(String rawPage, String fallback) {
    if (StringUtils.isBlank(rawPage)) {
      return fallback;
    }
    String trimmed = rawPage.trim();
    if (trimmed.contains("..")) {
      throw new IllegalArgumentException("requestPage must not contain path traversal");
    }
    return trimmed;
  }

  @Override
  public PipelinePager putPager(
      URI baseUri, String appName, String resourceName, PipelinePager body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    if (body == null) {
      throw new WebApplicationException("Pager body is required", 400);
    }
    validatePagerLimits(body);
    List<PagerSortIr> sortIr = toPagerSortIr(body.getSort());
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateQueryResource(doc, safeResource);
      String kind = resource.getKind();
      if (PipelineResourceIr.KIND_BINARY.equals(kind)
          || PipelineResourceIr.KIND_CONTENT_EDITOR.equals(kind)) {
        throw new WebApplicationException(
            "Pager settings are not supported on " + kind + " resources", 400);
      }
      PagerStageIr stage = new PagerStageIr();
      boolean hasValues =
          body.isPresent()
              || body.getMaxRowsPerPage() != 0
              || body.getMaxPages() != 0
              || body.getMaxPageLinks() != 0
              || !sortIr.isEmpty();
      stage.setPresent(hasValues);
      stage.setMaxRowsPerPage(body.getMaxRowsPerPage());
      stage.setMaxPages(body.getMaxPages());
      stage.setMaxPageLinks(body.getMaxPageLinks());
      stage.setSort(sortIr);
      PipelineStagesIr stages =
          resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
      stages.setPager(stage);
      resource.setStages(stages);
      ir.save(doc);
      PipelinePager out = new PipelinePager();
      copyNativePagerStage(out, resource);
      return out;
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to save pipeline pager", 400);
    }
  }

  private static void validatePagerLimits(PipelinePager body) {
    if (body.getMaxRowsPerPage() < -1 || (body.isPresent() && body.getMaxRowsPerPage() == 0)) {
      throw new IllegalArgumentException("maxRowsPerPage must be -1 (all) or >= 1");
    }
    if (body.getMaxPages() < -1 || (body.isPresent() && body.getMaxPages() == 0)) {
      throw new IllegalArgumentException("maxPages must be -1 (all) or >= 1");
    }
    if (body.getMaxPageLinks() < -1) {
      throw new IllegalArgumentException("maxPageLinks must be -1 (all) or >= 0");
    }
  }

  private static List<PagerSortIr> toPagerSortIr(List<PipelinePagerSort> sort) {
    List<PagerSortIr> out = new ArrayList<>();
    if (sort == null) {
      return out;
    }
    for (PipelinePagerSort entry : sort) {
      if (entry == null || StringUtils.isBlank(entry.getColumn())) {
        throw new IllegalArgumentException("Pager sort column must be non-blank");
      }
      out.add(new PagerSortIr(entry.getColumn().trim(), entry.isAscending()));
    }
    return out;
  }

  @Override
  public PipelineCacheConfig getCacheConfig(URI baseUri, String appName, String resourceName) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      return null;
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument nativeDoc = ir.load(name).orElse(null);
      PipelineResourceIr nativeRes =
          nativeDoc != null ? nativeDoc.findResource(safeResource) : null;
      PSApplication app = applicationLoader.apply(name, tok);
      PSDataSet classicDs = findClassicDataSet(app, safeResource);
      if (nativeRes == null && classicDs == null) {
        return null;
      }
      CacheStageIr nativeCache = presentNativeCacheStage(nativeRes);
      if (nativeCache != null) {
        return fromCacheStageIr(nativeCache);
      }
      PipelineCacheConfig classic = classicCacheConfig(classicDs);
      return classic != null ? classic : new PipelineCacheConfig();
    } catch (PSPipelineIrException e) {
      String msg = e.getMessage() != null ? e.getMessage() : "Failed to load cache config";
      if (isNotFoundMessage(msg)) {
        return null;
      }
      throw new WebApplicationException(msg, 400);
    }
  }

  /** Returns the persisted native cache stage when present, otherwise null. */
  private static CacheStageIr presentNativeCacheStage(PipelineResourceIr nativeRes) {
    if (nativeRes == null || nativeRes.getStages() == null) {
      return null;
    }
    CacheStageIr cache = nativeRes.getStages().getCache();
    return cache != null && cache.isPresent() ? cache : null;
  }

  /** Converts classic query-pipe cache settings to the REST shape (null when not cacheable). */
  private static PipelineCacheConfig classicCacheConfig(PSDataSet classicDs) {
    if (classicDs == null) {
      return null;
    }
    if (!(classicDs.getPipe() instanceof PSQueryPipe qp)) {
      return null;
    }
    PSResourceCacheSettings settings = qp.getCacheSettings();
    if (settings == null) {
      return null;
    }
    PipelineCacheConfig out = new PipelineCacheConfig();
    out.setPresent(true);
    out.setEnabled(settings.isCachingEnabled());
    out.setAdditionalKeys(classicCacheAdditionalKeys(settings));
    out.setDependencies(classicCacheDependencies(settings));
    return out;
  }

  /** Extracts non-blank display texts from the classic cache additional-key replacement values. */
  private static List<String> classicCacheAdditionalKeys(PSResourceCacheSettings settings) {
    List<String> keys = new ArrayList<>();
    var keyIt = settings.getAdditionalKeys();
    while (keyIt != null && keyIt.hasNext()) {
      Object k = keyIt.next();
      if (k instanceof com.percussion.design.objectstore.IPSReplacementValue val
          && val.getValueDisplayText() != null) {
        String t = val.getValueDisplayText().trim();
        if (!t.isEmpty()) {
          keys.add(t);
        }
      }
    }
    return keys;
  }

  /** Extracts non-blank dependency names from the classic cache settings. */
  private static List<String> classicCacheDependencies(PSResourceCacheSettings settings) {
    List<String> deps = new ArrayList<>();
    var depIt = settings.getDependencies();
    while (depIt != null && depIt.hasNext()) {
      Object d = depIt.next();
      if (d != null && StringUtils.isNotBlank(d.toString())) {
        deps.add(d.toString().trim());
      }
    }
    return deps;
  }

  @Override
  public PipelineCacheConfig putCacheConfig(
      URI baseUri, String appName, String resourceName, PipelineCacheConfig body) {
    requireAdmin();
    String trimmedApp = requireValidApplicationName(appName);
    String safeResource = requireValidResourceName(resourceName);
    if (body == null) {
      throw new WebApplicationException("Cache config body is required", 400);
    }
    List<String> keys = normalizeCacheEntries(body.getAdditionalKeys(), "additionalKeys", false);
    List<String> deps = normalizeCacheEntries(body.getDependencies(), "dependencies", true);
    PSSecurityToken tok = currentPagerToken();
    String name = resolveApplicationName(trimmedApp, summaryLoader.apply(tok));
    if (name == null) {
      throw new WebApplicationException("Application not found", 404);
    }
    try {
      IPSPipelineIrService ir = irSupplier.get();
      PipelineIrDocument doc = loadOrImportPipelineDocument(ir, name, tok);
      PipelineResourceIr resource = findOrCreateQueryResource(doc, safeResource);
      if (!PipelineResourceIr.KIND_QUERY.equals(resource.getKind())) {
        throw new WebApplicationException(
            "Cache settings require a QUERY resource (found " + resource.getKind() + ")", 400);
      }
      CacheStageIr stage = new CacheStageIr();
      stage.setPresent(true);
      stage.setEnabled(body.isEnabled());
      stage.setAdditionalKeys(keys);
      stage.setDependencies(deps);
      PipelineStagesIr stages =
          resource.getStages() != null ? resource.getStages() : new PipelineStagesIr();
      stages.setCache(stage);
      resource.setStages(stages);
      ir.save(doc);
      return fromCacheStageIr(stage);
    } catch (PSPipelineIrException e) {
      throw new WebApplicationException(
          e.getMessage() != null ? e.getMessage() : "Failed to save cache config", 400);
    }
  }

  private static List<String> normalizeCacheEntries(
      List<String> raw, String field, boolean rejectTraversal) {
    List<String> out = new ArrayList<>();
    if (raw == null) {
      return out;
    }
    for (String entry : raw) {
      if (StringUtils.isBlank(entry)) {
        throw new IllegalArgumentException(field + " entries must not be blank");
      }
      String trimmed = entry.trim();
      if (rejectTraversal && trimmed.contains("..")) {
        throw new IllegalArgumentException(field + " must not contain path traversal");
      }
      out.add(trimmed);
    }
    return out;
  }

  private static PipelineCacheConfig fromCacheStageIr(CacheStageIr stage) {
    PipelineCacheConfig out = new PipelineCacheConfig();
    out.setPresent(stage.isPresent());
    out.setEnabled(stage.isEnabled());
    out.setAdditionalKeys(new ArrayList<>(stage.getAdditionalKeys()));
    out.setDependencies(new ArrayList<>(stage.getDependencies()));
    return out;
  }

  /**
   * Parse classic {@code PSXApplication} design XML (same document as export). Malformed input is
   * {@link IllegalArgumentException} (resource maps to 400), never a null return.
   */
  static PSApplication parseApplicationXml(String xml) {
    if (StringUtils.isBlank(xml)) {
      throw new IllegalArgumentException("pipeline application design XML is required");
    }
    String trimmed = xml.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      throw new IllegalArgumentException("expected pipeline application design XML");
    }
    Document doc;
    try (StringReader reader = new StringReader(trimmed)) {
      doc = PSXmlDocumentBuilder.createXmlDocument(reader, false);
    } catch (IOException | SAXException | RuntimeException e) {
      throw new IllegalArgumentException("invalid pipeline application design XML", e);
    }
    Element root = doc == null ? null : doc.getDocumentElement();
    if (root == null || !"PSXApplication".equals(root.getNodeName())) {
      throw new IllegalArgumentException("invalid pipeline application design XML");
    }
    try {
      PSApplication app = new PSApplication(doc);
      if (StringUtils.isBlank(app.getName())) {
        throw new IllegalArgumentException("pipeline application design XML is missing name");
      }
      return app;
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (PSUnknownDocTypeException | PSUnknownNodeTypeException | RuntimeException e) {
      throw new IllegalArgumentException("invalid pipeline application design XML", e);
    }
  }

  /**
   * Application names become object-store directory names. Beyond the single-segment rule ({@link
   * #isSafeApplicationName}), reject Windows-invalid filename characters and controls so an
   * imported name stays portable across the Windows/Linux/macOS install base.
   */
  static String validateNewApplicationName(String newName) {
    if (StringUtils.isBlank(newName)) {
      throw new IllegalArgumentException("application name is required");
    }
    String trimmed = newName.trim();
    if (!isSafeApplicationName(trimmed)) {
      throw new IllegalArgumentException("application name must not contain path separators");
    }
    for (int i = 0; i < trimmed.length(); i++) {
      char c = trimmed.charAt(i);
      if (c <= 31
          || c == 127
          || c == '"'
          || c == ':'
          || c == '*'
          || c == '?'
          || c == '<'
          || c == '>'
          || c == '|') {
        throw new IllegalArgumentException(
            "application name contains an invalid character for portable installs");
      }
    }
    return trimmed;
  }

  /**
   * Case-insensitive uniqueness against the application catalog. Duplicate names are 409 so
   * clients can distinguish them from 400 invalid-name failures. Hidden applications still
   * reserve their names (no replace, no lock steal).
   */
  static void assertApplicationNameUnique(String name, PSApplicationSummary[] sums) {
    if (sums == null) {
      return;
    }
    for (PSApplicationSummary sum : sums) {
      if (sum != null && name.equalsIgnoreCase(StringUtils.defaultString(sum.getName()))) {
        throw new WebApplicationException("Application already exists: " + name, 409);
      }
    }
  }

  /**
   * Case-insensitive request-root uniqueness against the application catalog. A bundle import
   * stages files into the request-root directory before the classic save, so a root that
   * belongs to another application is a 409 — staging into a live application's directory
   * (or a server directory such as {@code rxconfig}) would mix or clobber foreign files.
   */
  static void assertRequestRootUnique(String requestRoot, PSApplicationSummary[] sums) {
    if (sums == null) {
      return;
    }
    for (PSApplicationSummary sum : sums) {
      if (sum != null
          && requestRoot.equalsIgnoreCase(StringUtils.defaultString(sum.getAppRoot()))) {
        throw new WebApplicationException(
            "Application directory already in use: " + requestRoot, 409);
      }
    }
  }

  /**
   * Saves a brand-new application with bundle-aware rollback: staged auxiliary files are removed
   * and a partial catalog row is deleted before the mapped failure propagates, so a failed
   * create-only import never leaves a broken row or orphaned files behind. A {@code null} staged
   * handle skips file rollback (plain XML import path). {@code bundle} selects the bundle import
   * contract for mapped failures.
   */
  private void saveNewApplicationWithRollback(
      PSApplication parsed, PSSecurityToken tok, String name, StagedBundleFiles staged,
      boolean bundle) {
    try {
      persistOps.saveNewApplication(parsed, tok);
    } catch (WebApplicationException | IllegalStateException e) {
      // A late server-init failure (e.g. design files the import cannot supply) can leave the
      // catalog row behind — roll it back, then map a missing-file chain to a named 400 so the
      // import fails closed instead of 500 + partial create.
      rollbackImportArtifacts(name, tok, staged);
      throw mapImportSaveFailure(e, name, bundle);
    } catch (PSNonUniqueException | PSLockedException e) {
      // Request-root in use or a held design lock: conflict, never an overwrite (no replace).
      if (staged != null) {
        staged.rollback();
      }
      throw new WebApplicationException("Application already exists: " + name, 409);
    } catch (PSSystemValidationException e) {
      rollbackImportArtifacts(name, tok, staged);
      String msg =
          StringUtils.isNotBlank(e.getMessage())
              ? e.getMessage()
              : "Invalid pipeline application design XML";
      throw new WebApplicationException(msg, Response.Status.BAD_REQUEST);
    } catch (PSAuthorizationException e) {
      if (staged != null) {
        staged.rollback();
      }
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    } catch (RuntimeException e) {
      rollbackImportArtifacts(name, tok, staged);
      throw mapImportSaveFailure(e, name, bundle);
    } catch (Exception e) {
      rollbackImportArtifacts(name, tok, staged);
      log.error("Failed to import pipeline application {}", name, e);
      throw new IllegalStateException("Failed to import pipeline application", e);
    }
  }

  /** Rolls back staged bundle files (when present) plus a partial catalog row. Never throws. */
  private void rollbackImportArtifacts(String name, PSSecurityToken tok, StagedBundleFiles staged) {
    if (staged != null) {
      staged.rollback();
    }
    rollbackPartialImport(name, tok);
  }

  /**
   * Maps a late {@code saveNewApplication} failure to the import contract. A missing design-file
   * chain (server init throws {@code IllegalArgumentException("file does not exist: ...")} when
   * the fresh application directory lacks files the design XML references) is a named 400 — the
   * import can never succeed as-is. Anything else propagates unchanged. The bundle path names
   * files missing from the bundle; the XML path points at the bundle endpoint.
   */
  static RuntimeException mapImportSaveFailure(RuntimeException e, String name, boolean bundle) {
    String missing = findMissingDesignFileDetail(e);
    if (missing == null) {
      return e;
    }
    String hint =
        bundle
            ? "the design references files that are not present in the bundle ("
                + missing
                + ")."
            : "the design references files that are not present ("
                + missing
                + "). Auxiliary-file transfer is not supported by POST /pipelines/import;"
                + " use POST /pipelines/importBundle for designs with auxiliary files.";
    return new WebApplicationException(
        "Cannot import pipeline application '" + name + "': " + hint,
        Response.Status.BAD_REQUEST);
  }

  /** XML-import contract: points designs with auxiliary files at the bundle endpoint. */
  static RuntimeException mapImportSaveFailure(RuntimeException e, String name) {
    return mapImportSaveFailure(e, name, false);
  }

  /**
   * Walks the cause chain for a missing design-file signal: a {@link PSSystemValidationException}
   * (validation/init path) or the {@code "file does not exist: ..."} {@link
   * IllegalArgumentException} the server throws while initializing the fresh application
   * directory. Returns the detail to name in the 400, or {@code null} when the failure is
   * unrelated.
   */
  static String findMissingDesignFileDetail(Throwable t) {
    for (Throwable cur = t; cur != null; cur = cur.getCause()) {
      if (cur instanceof PSSystemValidationException) {
        return StringUtils.isNotBlank(cur.getMessage())
            ? cur.getMessage()
            : "the application failed server initialization";
      }
      if (cur instanceof IllegalArgumentException
          && cur.getMessage() != null
          && cur.getMessage().contains("file does not exist")) {
        return cur.getMessage();
      }
    }
    return null;
  }

  /**
   * Best-effort rollback of a partial create: when the failed save already added the catalog row,
   * delete it so a retry is not a spurious 409 (and the catalog never shows a broken row). Never
   * throws — rollback problems are logged and the original failure propagates.
   */
  private void rollbackPartialImport(String name, PSSecurityToken tok) {
    PSApplicationSummary[] sums;
    try {
      sums = summaryLoader.apply(tok);
    } catch (RuntimeException e) {
      log.warn(
          "Failed to re-read application catalog while rolling back pipeline import {}", name, e);
      return;
    }
    boolean partial = false;
    if (sums != null) {
      for (PSApplicationSummary sum : sums) {
        if (sum != null && name.equalsIgnoreCase(StringUtils.defaultString(sum.getName()))) {
          partial = true;
          break;
        }
      }
    }
    if (!partial) {
      return;
    }
    try {
      persistOps.deleteApplication(name, tok);
    } catch (UnsupportedOperationException e) {
      log.warn("Rollback of partial pipeline import {} is not supported by the persist layer", name);
    } catch (RuntimeException e) {
      log.warn("Failed to roll back partial pipeline import {}", name, e);
    } catch (Exception e) {
      log.warn("Failed to roll back partial pipeline import {}", name, e);
    }
  }

  /** Classic {@code PSXApplication} design XML for a loaded application ({@link PSApplication#toXml}). */
  static String toApplicationXml(PSApplication app) {
    if (app == null) {
      throw new IllegalArgumentException("application is required");
    }
    try {
      Document xml = app.toXml();
      if (xml == null) {
        throw new IllegalStateException("Failed to serialize pipeline application design XML");
      }
      return PSXmlDocumentBuilder.toString(xml);
    } catch (IllegalStateException | IllegalArgumentException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new IllegalStateException("Failed to serialize pipeline application design XML", e);
    }
  }

  private ResolvedApp resolveForLifecycle(String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    if (req == null) {
      throw new IllegalStateException("No current request for application lifecycle");
    }
    PSSecurityToken tok = req.getSecurityToken();
    PSApplicationSummary[] sums = summaryLoader.apply(tok);
    String name = resolveApplicationName(idOrName.trim(), sums);
    if (name == null) {
      return null;
    }
    PSApplicationSummary match = findSummaryByName(name, sums);
    if (match == null) {
      return null;
    }
    return new ResolvedApp(name, match, tok);
  }

  private ApplicationDetail detailAfterLifecycle(ResolvedApp resolved) {
    ApplicationDetail detail = detailLoader.load(resolved.name, resolved.token);
    if (detail == null) {
      // Fallback from trusted catalog summary when object-store detail is unavailable.
      detail = toDetailFromSummary(resolved.summary);
    }
    detail.setActive(lifecycleOps.isActive(resolved.name));
    return detail;
  }

  private ApplicationDetail loadDetailFromObjectStore(String name, PSSecurityToken tok) {
    try {
      // fixupCeFields=false: catalog/detail only; avoid CE field rewrite cost
      PSApplication app =
          PSServerXmlObjectStore.getInstance().getApplicationObject(name, tok, false);
      if (app == null) {
        return null;
      }
      ApplicationDetail detail = toDetail(app);
      detail.setActive(lifecycleOps.isActive(name));
      return detail;
    } catch (PSNotFoundException | PSAuthorizationException e) {
      // Expected miss / no design access → resource maps null to generic 404
      log.debug("Application not found or not visible {}: {}", name, e.toString());
      return null;
    } catch (RuntimeException e) {
      log.warn("Unexpected failure loading application detail for {}", name, e);
      throw e;
    } catch (Exception e) {
      // Checked object-store failures (e.g. PSServerException) surface as 500 via resource
      log.warn("Failed to load application detail for {}", name, e);
      throw new IllegalStateException("Failed to load application detail", e);
    }
  }

  private ApplicationValidationResult validateApplicationFromObjectStore(
      String name, PSApplicationSummary summary, PSSecurityToken tok) {
    try {
      PSApplication app =
          PSServerXmlObjectStore.getInstance().getApplicationObject(name, tok, false);
      if (app == null) {
        return null;
      }
      CollectingApplicationValidator validator = new CollectingApplicationValidator(null);
      validator.validateApplication(app);
      return toValidationResult(app.getId(), app.getName(), validator.getProblems());
    } catch (PSNotFoundException | PSAuthorizationException e) {
      log.debug("Application not found or not visible for validation {}: {}", name, e.toString());
      return null;
    } catch (PSSystemValidationException e) {
      // Collecting validator should not throw; treat residual throw as a single ERROR problem.
      ApplicationValidationProblem problem = new ApplicationValidationProblem();
      problem.setSeverity(CollectingApplicationValidator.SEVERITY_ERROR);
      problem.setCode(Integer.toString(e.getErrorCode()));
      String msg = e.getMessage();
      problem.setMessage(StringUtils.isNotBlank(msg) ? msg : "Application failed validation");
      return toValidationResult(summary.getId(), name, List.of(problem));
    } catch (RuntimeException e) {
      log.warn("Unexpected failure validating application {}", name, e);
      throw e;
    } catch (Exception e) {
      log.warn("Failed to validate application {}", name, e);
      throw new IllegalStateException("Failed to validate application", e);
    }
  }

  /** Package-visible for unit tests. */
  static ApplicationValidationResult toValidationResult(
      Integer id, String name, List<ApplicationValidationProblem> problems) {
    List<ApplicationValidationProblem> safe =
        problems != null ? new ArrayList<>(problems) : new ArrayList<>();
    int errors = 0;
    int warnings = 0;
    for (ApplicationValidationProblem p : safe) {
      if (p == null) {
        continue;
      }
      if (CollectingApplicationValidator.SEVERITY_WARNING.equalsIgnoreCase(p.getSeverity())) {
        warnings++;
      } else {
        errors++;
      }
    }
    ApplicationValidationResult result = new ApplicationValidationResult();
    result.setId(id);
    result.setName(name);
    result.setProblems(safe);
    result.setErrorCount(errors);
    result.setWarningCount(warnings);
    result.setValid(errors == 0);
    return result;
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      // Unexpected authz failures must surface as 500, not a misleading 403.
      log.warn("Unexpected failure during Admin check", e);
      throw new WebApplicationException(
          "Admin authorization check failed", Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.warn("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }

  /** True when the runtime reports missing IR app or resource (not validation failures). */
  static boolean isNotFoundMessage(String message) {
    if (message == null) {
      return false;
    }
    String m = message.toLowerCase(Locale.ROOT);
    return m.contains("pipeline ir not found")
        || m.contains("resource not found in ir")
        || m.contains("binary fixture not found")
        || m.contains("binary resource not found")
        || m.contains("result page stylesheet not found");
  }

  /**
   * Application names become object-store directory names. Reject path traversal and separators so
   * a user-supplied {@code idOrName} cannot escape the apps root ({@code java/path-injection}).
   */
  static boolean isSafeApplicationName(String name) {
    if (StringUtils.isBlank(name)) {
      return false;
    }
    // Single path component only — matches CodeQL path-injection sanitizer patterns.
    return !name.contains("..")
        && name.indexOf('/') < 0
        && name.indexOf('\\') < 0
        && name.indexOf('\0') < 0;
  }

  /**
   * Resource names are IR identifiers (not filesystem paths). Same single-segment rules as
   * application names to reject traversal / separators in the path param.
   */
  static boolean isSafeResourceName(String name) {
    return isSafeApplicationName(name);
  }

  /**
   * Resolve numeric id or application name against the catalog summary list.
   *
   * <p>Always returns {@link PSApplicationSummary#getName()} from a matching summary (trusted
   * object-store catalog value), never the raw user string. Unknown / unsafe input yields {@code
   * null}.
   */
  static String resolveApplicationName(String idOrName, PSApplicationSummary[] sums) {
    if (!isSafeApplicationName(idOrName) || sums == null) {
      return null;
    }
    if (StringUtils.isNumeric(idOrName)) {
      int id = Integer.parseInt(idOrName);
      for (PSApplicationSummary sum : sums) {
        if (sum != null && sum.getId() == id) {
          String trusted = sum.getName();
          return isSafeApplicationName(trusted) ? trusted : null;
        }
      }
      return null;
    }
    for (PSApplicationSummary sum : sums) {
      if (sum != null && idOrName.equalsIgnoreCase(sum.getName())) {
        String trusted = sum.getName();
        return isSafeApplicationName(trusted) ? trusted : null;
      }
    }
    return null;
  }

  static PSApplicationSummary findSummaryByName(String name, PSApplicationSummary[] sums) {
    if (name == null || sums == null) {
      return null;
    }
    for (PSApplicationSummary sum : sums) {
      if (sum != null && name.equals(sum.getName())) {
        return sum;
      }
    }
    return null;
  }

  /** Package-visible for unit tests. */
  static ApplicationDetail toDetail(PSApplication app) {
    ApplicationDetail d = new ApplicationDetail();
    d.setId(app.getId());
    d.setName(app.getName());
    d.setDescription(app.getDescription());
    d.setEnabled(app.isEnabled());
    d.setHidden(app.isHidden());
    d.setAppRoot(app.getRequestRoot());
    if (app.getApplicationType() != null) {
      d.setAppType(app.getApplicationType().name());
    }
    d.setVersion(app.getVersion());

    List<ApplicationDataSetSummary> sets = new ArrayList<>();
    PSCollection dataSets = app.getDataSets();
    if (dataSets != null) {
      for (Object o : dataSets) {
        if (!(o instanceof PSDataSet ds)) {
          continue;
        }
        ApplicationDataSetSummary s = new ApplicationDataSetSummary();
        s.setName(ds.getName());
        s.setDescription(ds.getDescription());
        PSRequestor req = ds.getRequestor();
        if (req != null) {
          s.setRequestPage(req.getRequestPage());
        }
        s.setKind(ds instanceof PSContentEditor ? "CONTENT_EDITOR" : "DATASET");
        sets.add(s);
      }
    }
    sets.sort(
        Comparator.comparing(
            ApplicationDataSetSummary::getName,
            Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    d.setDataSets(sets);
    d.setDesignGaps(defaultDesignGaps());
    return d;
  }

  static ApplicationDetail toDetailFromSummary(PSApplicationSummary sum) {
    ApplicationDetail d = new ApplicationDetail();
    d.setId(sum.getId());
    d.setName(sum.getName());
    d.setDescription(sum.getDescription());
    d.setEnabled(sum.isEnabled());
    d.setHidden(sum.isHidden());
    d.setAppRoot(sum.getAppRoot());
    if (sum.getAppType() != null) {
      d.setAppType(sum.getAppType().name());
    }
    d.setVersion(sum.getVersion());
    d.setDataSets(List.of());
    d.setDesignGaps(defaultDesignGaps());
    return d;
  }

  /**
   * Remaining design gaps after IR <strong>read</strong>, Admin start/stop, Admin enable/disable,
   * validation/problems, classic XML export/import, and classic auxiliary-file bundle
   * export/import ship. Pipe IR graph editing remains a later slice.
   */
  static List<DesignGap> defaultDesignGaps() {
    // Validation/problems read ships via GET …/validation — do not claim it unsupported.
    // Classic XML export/import ships via GET …/export + POST /import — same rule.
    // Classic bundle export/import ships via GET …/exportBundle + POST /importBundle — same rule.
    // Admin enable/disable ships via PUT …/enabled — same rule.
    return List.of(
        DesignGap.of(
            "PIPE_IR_GRAPH_WRITE_UNSUPPORTED",
            "Pipe IR graph editor / classic XML write not supported (native HTTP backend tank"
                + " persist is PUT …/backendTank; webhook hooks are PUT …/webhookHooks; nested"
                + " filter groups are PUT …/filterGroup; mapper mappings are PUT …/mapper)"));
  }

  /** Pure mapping path used by production and unit tests (no object-store singleton). */
  static List<ApplicationSummary> mapFilterSortLimit(
      PSApplicationSummary[] sums, String nameFilter, int limit, int offset) {
    int safeLimit = limit <= 0 ? DEFAULT_LIMIT : Math.min(limit, MAX_LIMIT);
    int safeOffset = Math.max(0, offset);
    String q = StringUtils.isBlank(nameFilter) ? null : nameFilter.trim().toLowerCase(Locale.ROOT);

    List<ApplicationSummary> out = new ArrayList<>();
    if (sums != null) {
      for (PSApplicationSummary sum : sums) {
        if (sum == null) {
          continue;
        }
        try {
          ApplicationSummary dto = toSummary(sum);
          if (q != null && !matchesNameFilter(dto, q)) {
            continue;
          }
          out.add(dto);
        } catch (Exception e) {
          log.debug("Skipping application summary {}: {}", sum.getName(), e.getMessage());
        }
      }
    }
    out.sort(
        Comparator.comparing(
            ApplicationSummary::getName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    if (safeOffset >= out.size()) {
      return List.of();
    }
    int end = Math.min(out.size(), safeOffset + safeLimit);
    return new ArrayList<>(out.subList(safeOffset, end));
  }

  static boolean matchesNameFilter(ApplicationSummary dto, String qLower) {
    String name = dto.getName() != null ? dto.getName().toLowerCase(Locale.ROOT) : "";
    String desc = dto.getDescription() != null ? dto.getDescription().toLowerCase(Locale.ROOT) : "";
    return name.contains(qLower) || desc.contains(qLower);
  }

  static ApplicationSummary toSummary(PSApplicationSummary sum) {
    ApplicationSummary dto = new ApplicationSummary();
    dto.setId(sum.getId());
    dto.setName(sum.getName());
    dto.setDescription(sum.getDescription());
    dto.setEnabled(sum.isEnabled());
    dto.setActive(sum.isActive());
    dto.setAppRoot(sum.getAppRoot());
    if (sum.getAppType() != null) {
      dto.setAppType(sum.getAppType().name());
    }
    dto.setVersion(sum.getVersion());
    dto.setEmpty(sum.isEmpty());
    dto.setHidden(sum.isHidden());
    return dto;
  }

  private static final class ResolvedApp {
    final String name;
    final PSApplicationSummary summary;
    final PSSecurityToken token;

    ResolvedApp(String name, PSApplicationSummary summary, PSSecurityToken token) {
      this.name = name;
      this.summary = summary;
      this.token = token;
    }
  }

  /** Start/stop/active peers of {@link PSServer} — injectable for unit tests. */
  interface ApplicationLifecycleOps {
    boolean isActive(String appName);

    /**
     * True when the object store catalog defines this classic application (including hidden apps
     * and apps the caller cannot design-read). Used by the fail-closed activation gate for callers
     * omitted from the design catalog.
     */
    default boolean isDefined(String appName) {
      return PSServerXmlObjectStore.getInstance().isApplicationDefined(appName);
    }

    void start(String appName) throws Exception;

    boolean stop(String appName);
  }

  /** Load detail by trusted catalog name — injectable for unit tests. */
  @FunctionalInterface
  interface ApplicationDetailLoader {
    ApplicationDetail load(String name, PSSecurityToken token);
  }

  /** Run object-store validation by trusted catalog name — injectable for unit tests. */
  @FunctionalInterface
  interface ApplicationValidationOps {
    ApplicationValidationResult validate(
        String name, PSApplicationSummary summary, PSSecurityToken token);
  }

  /**
   * Persist classic applications — injectable for unit tests. The production path locks with the
   * caller's session/user, saves with validation, and releases the lock. It never overrides
   * another holder's lock (no lock steal).
   */
  interface ApplicationPersistOps {
    /** Construct an empty classic application with default ACLs. */
    default PSApplication createEmptyApplication() {
      return PSServerXmlObjectStore.getInstance().createEmptyApplication();
    }

    /** Persist a brand-new classic application from import XML. */
    void saveNewApplication(PSApplication app, PSSecurityToken token) throws Exception;

    /**
     * Persist the classic enabled flag on an existing application. Default throws: production
     * supplies the object-store lock/load/mutate/save/release path.
     */
    default void saveEnabledFlag(String name, boolean enabled, PSSecurityToken token)
        throws Exception {
      throw new UnsupportedOperationException("saveEnabledFlag not implemented");
    }

    /**
     * Persist description/requestRoot on an existing application (APP-05). {@code null} preserves
     * the stored value; a blank description clears it; a blank requestRoot preserves it. Default
     * throws: production supplies the object-store lock/load/mutate/save/release path.
     */
    default void saveApplicationMetadata(
        String name, String description, String requestRoot, PSSecurityToken token)
        throws Exception {
      throw new UnsupportedOperationException("saveApplicationMetadata not implemented");
    }

    /**
     * Delete an existing classic application with a caller-held lock. Default throws: production
     * supplies the object-store lock/delete/release path (peer {@code
     * PSServerXmlObjectStore#deleteApplication}). Implementations throw {@link
     * com.percussion.error.PSNotFoundException} when the application does not exist so the
     * adaptor maps it to 404.
     */
    default void deleteApplication(String name, PSSecurityToken token) throws Exception {
      throw new UnsupportedOperationException("deleteApplication not implemented");
    }
  }

  private static final class DefaultApplicationLifecycleOps implements ApplicationLifecycleOps {
    @Override
    public boolean isActive(String appName) {
      return PSServer.isApplicationActive(appName);
    }

    @Override
    public void start(String appName) throws Exception {
      PSServer.startApplication(appName);
    }

    @Override
    public boolean stop(String appName) {
      return PSServer.shutdownApplication(appName);
    }
  }

  private final class DefaultApplicationPersistOps implements ApplicationPersistOps {
    @Override
    public void saveNewApplication(PSApplication app, PSSecurityToken tok) throws Exception {
      String session = currentSession();
      String user = currentUser();
      if (StringUtils.isBlank(session) || StringUtils.isBlank(user)) {
        throw new WebApplicationException(
            "session and user are required for application import",
            Response.Status.CONFLICT);
      }
      IPSLockerId lockId = new PSXmlObjectStoreLockerId(user, true, session);
      PSServerXmlObjectStore store = PSServerXmlObjectStore.getInstance();
      // Acquire-only: a held lock surfaces as PSLockedException (409), never an override.
      store.getApplicationLock(lockId, app.getName(), 30);
      try {
        store.saveApplication(app, lockId, tok, true);
      } finally {
        try {
          store.releaseApplicationLock(lockId, app.getName());
        } catch (RuntimeException e) {
          log.warn("Failed to release import lock for {}", app.getName(), e);
        }
      }
    }

    @Override
    public void saveEnabledFlag(String name, boolean enabled, PSSecurityToken tok)
        throws Exception {
      String session = currentSession();
      String user = currentUser();
      if (StringUtils.isBlank(session) || StringUtils.isBlank(user)) {
        throw new WebApplicationException(
            "session and user are required to enable or disable the application",
            Response.Status.CONFLICT);
      }
      IPSLockerId lockId = new PSXmlObjectStoreLockerId(user, true, session);
      PSServerXmlObjectStore store = PSServerXmlObjectStore.getInstance();
      // Acquire-only: a held lock surfaces as PSLockedException (409), never an override.
      store.getApplicationLock(lockId, name, 30);
      try {
        PSApplication app = applicationLoader.apply(name, tok);
        if (app == null) {
          throw new PSNotFoundException("Pipeline application not found: " + name);
        }
        app.setEnabled(enabled);
        // Validated save: the server applies classic lifecycle (shutdown + start-if-enabled,
        // peer PSServer.applicationUpdated).
        store.saveApplication(app, lockId, tok, true);
      } finally {
        try {
          store.releaseApplicationLock(lockId, name);
        } catch (RuntimeException e) {
          log.warn("Failed to release enable/disable lock for {}", name, e);
        }
      }
    }

    @Override
    public void saveApplicationMetadata(
        String name, String description, String requestRoot, PSSecurityToken tok)
        throws Exception {
      String session = currentSession();
      String user = currentUser();
      if (StringUtils.isBlank(session) || StringUtils.isBlank(user)) {
        throw new WebApplicationException(
            "session and user are required to edit the application metadata",
            Response.Status.CONFLICT);
      }
      IPSLockerId lockId = new PSXmlObjectStoreLockerId(user, true, session);
      PSServerXmlObjectStore store = PSServerXmlObjectStore.getInstance();
      // Acquire-only: a held lock surfaces as PSLockedException (409), never an override.
      store.getApplicationLock(lockId, name, 30);
      try {
        PSApplication app = applicationLoader.apply(name, tok);
        if (app == null) {
          throw new PSNotFoundException("Pipeline application not found: " + name);
        }
        if (description != null) {
          app.setDescription(description);
        }
        if (StringUtils.isNotBlank(requestRoot)) {
          app.setRequestRoot(requestRoot.trim());
        }
        // Validated save: peer saveEnabledFlag lifecycle handling.
        store.saveApplication(app, lockId, tok, true);
      } finally {
        try {
          store.releaseApplicationLock(lockId, name);
        } catch (RuntimeException e) {
          log.warn("Failed to release metadata-edit lock for {}", name, e);
        }
      }
    }

    @Override
    public void deleteApplication(String name, PSSecurityToken tok) throws Exception {
      String session = currentSession();
      String user = currentUser();
      if (StringUtils.isBlank(session) || StringUtils.isBlank(user)) {
        throw new WebApplicationException(
            "session and user are required to delete the application",
            Response.Status.CONFLICT);
      }
      IPSLockerId lockId = new PSXmlObjectStoreLockerId(user, true, session);
      PSServerXmlObjectStore store = PSServerXmlObjectStore.getInstance();
      // Acquire-only: a held lock surfaces as PSLockedException (409), never an override.
      store.getApplicationLock(lockId, name, 30);
      try {
        boolean deleted = store.deleteApplication(name, lockId, tok);
        if (!deleted) {
          // Resolved from the catalog but gone from the object store (rename/remove race).
          throw new PSNotFoundException("Pipeline application not found: " + name);
        }
      } finally {
        try {
          store.releaseApplicationLock(lockId, name);
        } catch (RuntimeException e) {
          log.warn("Failed to release delete lock for {}", name, e);
        }
      }
    }
  }

  static final class DefaultApplicationBundleIo implements ApplicationBundleIo {

    private final Supplier<File> rxDirSupplier;
    private final BundleObjectStore store;

    DefaultApplicationBundleIo() {
      this(PSServer::getRxDir, DefaultApplicationBundleIo::listObjectStoreFiles);
    }

    /** Test seam: explicit RxDir root plus file enumeration (no singletons). */
    DefaultApplicationBundleIo(Supplier<File> rxDirSupplier, BundleObjectStore store) {
      this.rxDirSupplier = rxDirSupplier;
      this.store = store;
    }

    private static Iterator<File> listObjectStoreFiles(String appName) throws Exception {
      return PSServerXmlObjectStore.getInstance().getApplicationFiles(appName);
    }

    @Override
    public Map<String, byte[]> readBundleFiles(String appName, String appRoot, PSSecurityToken tok)
        throws Exception {
      Map<String, byte[]> out = new LinkedHashMap<>();
      if (StringUtils.isBlank(appRoot)) {
        return out;
      }
      File appDir = resolveBundleAppDir(appRoot);
      if (isRxDir(appDir)) {
        throw new WebApplicationException(
            "Pipeline bundle export is not supported for the server root directory",
            Response.Status.BAD_REQUEST);
      }
      if (!appDir.isDirectory()) { // codeql[java/path-injection]
        // No on-disk application directory: design-only bundle.
        return out;
      }
      long total = 0;
      Iterator<File> listed = store.listFiles(appName);
      while (listed != null && listed.hasNext()) {
        File entry = listed.next();
        if (entry == null) {
          continue;
        }
        // Server-platform separators become the ZIP-spec '/' form; the zip-slip gate validates.
        String rel =
            PipelineBundleZip.requireBundleRelativePath(
                entry.getPath().replace(File.separatorChar, '/'));
        File target = PSPathInjectionGuard.requireUnderBase(appDir, rel);
        if (target.isDirectory()) { // codeql[java/path-injection]
          continue;
        }
        // Mirror buildBundle: the design document occupies one entry slot.
        if (out.size() + 2 > PipelineBundleZip.MAX_ENTRIES) {
          throw new IllegalStateException(
              "Pipeline bundle carries too many files (max "
                  + PipelineBundleZip.MAX_ENTRIES
                  + ")");
        }
        byte[] bytes = readBoundedFile(target.toPath(), rel);
        total += bytes.length;
        if (total > PipelineBundleZip.MAX_TOTAL_BYTES) {
          throw new IllegalStateException(
              "Pipeline bundle is too large (max "
                  + PipelineBundleZip.MAX_TOTAL_BYTES
                  + " bytes)");
        }
        out.put(rel, bytes);
      }
      return out;
    }

    @Override
    public boolean directoryExists(String requestRoot) throws Exception {
      if (StringUtils.isBlank(requestRoot)) {
        return false;
      }
      try {
        return resolveBundleAppDir(requestRoot).exists(); // codeql[java/path-injection]
      } catch (IllegalArgumentException e) {
        return false;
      }
    }

    @Override
    public StagedBundleFiles stageBundleFiles(String requestRoot, Map<String, byte[]> files)
        throws Exception {
      if (StringUtils.isBlank(requestRoot)) {
        throw new IllegalArgumentException("pipeline bundle request root is required");
      }
      File appDir = resolveBundleAppDir(requestRoot);
      if (isRxDir(appDir)) {
        throw new IllegalArgumentException(
            "pipeline bundle request root must not be the server directory");
      }
      if (appDir.exists()) { // codeql[java/path-injection]
        throw new FileAlreadyExistsException(
            "pipeline bundle application directory already exists: " + requestRoot);
      }
      List<Path> createdDirs = new ArrayList<>();
      try {
        // Atomic singular create: a staging race loser fails here with
        // FileAlreadyExistsException before anything is recorded for rollback, so rollback
        // can never prune the winner's directory. (The parent RxDir always exists —
        // request roots are single segments — so the plural form is unnecessary here.)
        Files.createDirectory(appDir.toPath()); // codeql[java/path-injection]
      } catch (FileAlreadyExistsException e) {
        throw new FileAlreadyExistsException(
            "pipeline bundle application directory already exists: " + requestRoot);
      }
      createdDirs.add(appDir.toPath());
      List<Path> written = new ArrayList<>();
      try {
        for (Map.Entry<String, byte[]> entry : files.entrySet()) {
          String rel = PipelineBundleZip.requireBundleRelativePath(entry.getKey());
          // Containment is enforced by the guard (modeled sanitizer barrier); entries were
          // already gate-validated, so resolution cannot escape the app dir.
          File target = PSPathInjectionGuard.requireUnderBase(appDir, rel);
          Path parent = target.toPath().getParent();
          if (parent != null) {
            recordMissingAncestors(parent, createdDirs);
            Files.createDirectories(parent); // codeql[java/path-injection]
          }
          byte[] bytes = entry.getValue() != null ? entry.getValue() : new byte[0];
          Files.write( // codeql[java/path-injection]
              target.toPath(), bytes, StandardOpenOption.CREATE_NEW);
          written.add(target.toPath());
        }
      } catch (Exception e) {
        rollbackStaged(written, createdDirs);
        throw e;
      }
      List<Path> stagedWritten = List.copyOf(written);
      List<Path> stagedCreated = List.copyOf(createdDirs);
      return () -> rollbackStaged(stagedWritten, stagedCreated);
    }

    /** Resolves the on-disk application directory, contained under RxDir. */
    private File resolveBundleAppDir(String appRoot) {
      File rxDir = rxDirSupplier != null ? rxDirSupplier.get() : null;
      if (rxDir == null) {
        throw new IllegalStateException("Pipeline bundle staging requires a server RxDir");
      }
      return PSPathInjectionGuard.requireUnderBase(rxDir, appRoot);
    }

    /** True when the resolved directory is the RxDir itself (request root {@code "."}). */
    private boolean isRxDir(File appDir) {
      File rxDir = rxDirSupplier != null ? rxDirSupplier.get() : null;
      if (rxDir == null) {
        return false;
      }
      try {
        return appDir.getCanonicalFile().equals(rxDir.getCanonicalFile());
      } catch (IOException e) {
        return false;
      }
    }

    /** Records ancestors of {@code dir} that do not exist yet (deepest last). */
    private static void recordMissingAncestors(Path dir, List<Path> createdDirs) {
      List<Path> missing = new ArrayList<>();
      Path cursor = dir;
      while (cursor != null && Files.notExists(cursor)) { // codeql[java/path-injection]
        missing.add(cursor);
        cursor = cursor.getParent();
      }
      for (int i = missing.size() - 1; i >= 0; i--) {
        createdDirs.add(missing.get(i));
      }
    }

    /** Bounded file read: oversized on-disk files fail closed instead of exhausting memory. */
    private static byte[] readBoundedFile(Path target, String rel) throws IOException {
      try (InputStream in = Files.newInputStream(target)) { // codeql[java/path-injection]
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        long count = 0;
        int read;
        while ((read = in.read(chunk)) != -1) {
          count += read;
          if (count > PipelineBundleZip.MAX_ENTRY_BYTES) {
            throw new IllegalStateException("Pipeline bundle file is too large: " + rel);
          }
          buf.write(chunk, 0, read);
        }
        return buf.toByteArray();
      }
    }

    /**
     * Removes exactly the staged files (deepest first) and prunes directories staging created
     * (deepest first). Directories that gained unrelated content are left alone. Never throws.
     */
    private static void rollbackStaged(List<Path> written, List<Path> createdDirs) {
      for (int i = written.size() - 1; i >= 0; i--) {
        try {
          Files.deleteIfExists(written.get(i)); // codeql[java/path-injection]
        } catch (Exception e) {
          log.warn("Unable to remove staged pipeline bundle file {}", written.get(i), e);
        }
      }
      List<Path> ordered = new ArrayList<>(createdDirs);
      ordered.sort((a, b) -> Integer.compare(b.getNameCount(), a.getNameCount()));
      for (Path dir : ordered) {
        try {
          Files.deleteIfExists(dir); // codeql[java/path-injection]
        } catch (Exception e) {
          log.warn("Unable to prune staged pipeline bundle directory {}", dir, e);
        }
      }
    }
  }

  static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }
}
