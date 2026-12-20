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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.pipelines.ApplicationBundleExport;
import com.percussion.rest.pipelines.ApplicationDetail;
import com.percussion.rest.pipelines.ApplicationExport;
import com.percussion.rest.pipelines.ApplicationSummary;
import com.percussion.rest.pipelines.ApplicationValidationResult;
import com.percussion.rest.pipelines.IPipelinesAdaptor;
import com.percussion.rest.pipelines.PipelineApplicationUpdateRequest;
import com.percussion.rest.pipelines.PipelineBinaryResource;
import com.percussion.rest.pipelines.PipelineCacheConfig;
import com.percussion.rest.pipelines.PipelineCreateRequest;
import com.percussion.rest.pipelines.PipelineDatasourceBackend;
import com.percussion.rest.pipelines.PipelinePageDataTank;
import com.percussion.rest.pipelines.PipelineResourceCopyRequest;
import com.percussion.rest.pipelines.PipelineResourceRequest;
import com.percussion.rest.pipelines.PipelineSelector;
import com.percussion.rest.pipelines.PipelineSqlBackendTank;
import com.percussion.rest.pipelines.PipelineFilterGroup;
import com.percussion.rest.pipelines.PipelineResultPage;
import com.percussion.rest.pipelines.PipelineSchemaCatalogEntry;
import com.percussion.rest.pipelines.PipelineHttpBackendTank;
import com.percussion.rest.pipelines.PipelineHttpDiagnostics;
import com.percussion.rest.pipelines.PipelineNotifierTestResult;
import com.percussion.rest.pipelines.PipelineHook;
import com.percussion.rest.pipelines.PipelineHooks;
import com.percussion.rest.pipelines.PipelineHookParam;
import com.percussion.rest.pipelines.PipelineTestInvokeRequest;
import com.percussion.rest.pipelines.PipelineTestInvokeResult;
import com.percussion.rest.pipelines.PipelineMapper;
import com.percussion.rest.pipelines.PipelineOpenApiPublishResult;
import com.percussion.rest.pipelines.PipelinePager;
import com.percussion.rest.pipelines.PipelineSecuritySettings;
import com.percussion.rest.pipelines.PipelineTracingSettings;
import com.percussion.rest.pipelines.PipelineTransactionMode;
import com.percussion.rest.pipelines.PipelineUpdater;
import com.percussion.rest.pipelines.PipelineWebhookHooks;
import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link IPipelinesAdaptor}. Required for ApplicationContext load after
 * constructor injection on {@code PipelinesResource}.
 */
@Component
@Lazy
public class TestPipelinesAdaptor implements IPipelinesAdaptor {

  @Override
  public List<ApplicationSummary> listApplications(
      URI baseUri, String nameFilter, int limit, int offset) {
    return List.of();
  }

  @Override
  public ApplicationDetail getApplication(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public PipelineIrDocument getPipelineIr(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public Map<String, Object> getOpenApi(URI baseUri, String idOrName) {
    Map<String, Object> spec = new LinkedHashMap<>();
    spec.put("openapi", "3.0.3");
    Map<String, Object> info = new LinkedHashMap<>();
    info.put("title", "stub pipeline");
    info.put("version", "1.0");
    spec.put("info", info);
    spec.put("paths", new LinkedHashMap<String, Object>());
    return spec;
  }

  @Override
  public PipelineOpenApiPublishResult publishOpenApi(URI baseUri, String idOrName, String format) {
    PipelineOpenApiPublishResult out = new PipelineOpenApiPublishResult();
    out.setAppName(idOrName);
    String fmt = "json".equalsIgnoreCase(format) ? "json" : "yaml";
    out.setFormat(fmt);
    out.setFileName("openapi." + fmt);
    out.setResourceCount(0);
    out.setSizeBytes(0L);
    return out;
  }

  @Override
  public PipelineExecuteResult execute(
      URI baseUri, String appName, String resourceName, PipelineExecuteRequest request) {
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName(appName);
    result.setResourceName(resourceName);
    result.setOperation("stub");
    result.setRowCount(0);
    result.setAffectedRows(0);
    return result;
  }

  @Override
  public ApplicationDetail startApplication(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ApplicationDetail stopApplication(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ApplicationDetail setApplicationEnabled(URI baseUri, String idOrName, boolean enabled) {
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName(idOrName);
    detail.setEnabled(enabled);
    return detail;
  }

  @Override
  public boolean deleteApplication(URI baseUri, String idOrName) {
    return false;
  }

  @Override
  public ApplicationValidationResult getValidation(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public PipelineHttpBackendTank putHttpBackendTank(
      URI baseUri, String appName, String resourceName, PipelineHttpBackendTank tank) {
    PipelineHttpBackendTank out = tank != null ? tank : new PipelineHttpBackendTank();
    if (out.getAdapterType() == null) {
      out.setAdapterType("HTTP");
    }
    return out;
  }

  @Override
  public PipelineTestInvokeResult testInvoke(
      URI baseUri, String appName, String resourceName, PipelineTestInvokeRequest request) {
    PipelineTestInvokeResult out = new PipelineTestInvokeResult();
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName(appName);
    result.setResourceName(resourceName);
    result.setOperation("stub-test-invoke");
    result.setRowCount(0);
    result.setAffectedRows(0);
    out.setResult(result);
    out.setTraceUri("pipelines/" + resourceName + "/lastTrace");
    return out;
  }

  @Override
  public PipelineDatasourceBackend putDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend) {
    PipelineDatasourceBackend out = backend != null ? backend : new PipelineDatasourceBackend();
    if (out.getAdapterType() == null) {
      out.setAdapterType("JDBC");
    }
    if (out.getConnectionOk() == null) {
      out.setConnectionOk(Boolean.TRUE);
    }
    return out;
  }

  @Override
  public PipelineDatasourceBackend deleteDatasourceBackend(
      URI baseUri, String appName, String resourceName) {
    PipelineDatasourceBackend out = new PipelineDatasourceBackend();
    out.setAdapterType("JDBC");
    return out;
  }

  @Override
  public PipelineDatasourceBackend testDatasourceBackend(
      URI baseUri, String appName, String resourceName, PipelineDatasourceBackend backend) {
    PipelineDatasourceBackend out = backend != null ? backend : new PipelineDatasourceBackend();
    if (out.getAdapterType() == null) {
      out.setAdapterType("JDBC");
    }
    if (out.getConnectionOk() == null) {
      out.setConnectionOk(Boolean.TRUE);
    }
    if (out.getConnectionMessage() == null) {
      out.setConnectionMessage("stub connection test");
    }
    return out;
  }

  @Override
  public PipelineSqlBackendTank putSqlBackendTank(
      URI baseUri, String appName, String resourceName, PipelineSqlBackendTank tank) {
    PipelineSqlBackendTank out = tank != null ? tank : new PipelineSqlBackendTank();
    if (out.getAdapterType() == null) {
      out.setAdapterType("SQL");
    }
    return out;
  }

  @Override
  public PipelineSelector putSelector(
      URI baseUri, String appName, String resourceName, PipelineSelector selector) {
    return selector != null ? selector : new PipelineSelector();
  }

  @Override
  public PipelinePageDataTank putPageTank(
      URI baseUri, String appName, String resourceName, PipelinePageDataTank tank) {
    return tank != null ? tank : new PipelinePageDataTank();
  }

  @Override
  public List<PipelineSchemaCatalogEntry> listSchemaCatalog(URI baseUri, String appName) {
    return List.of();
  }

  @Override
  public List<com.percussion.rest.pipelines.PipelineFunctionDescriptor> listFunctionCatalog(
      URI baseUri) {
    return List.of();
  }

  @Override
  public PipelineWebhookHooks putWebhookHooks(
      URI baseUri, String appName, String resourceName, PipelineWebhookHooks hooks) {
    PipelineWebhookHooks out = hooks != null ? hooks : new PipelineWebhookHooks();
    if (out.getHttpMethod() == null) {
      out.setHttpMethod("POST");
    }
    return out;
  }

  @Override
  public PipelineHooks getHooks(URI baseUri, String appName, String resourceName) {
    return new PipelineHooks();
  }

  @Override
  public PipelineHooks putHooks(
      URI baseUri, String appName, String resourceName, PipelineHooks hooks) {
    PipelineHooks out = hooks != null ? hooks : new PipelineHooks();
    if (out.getPre() == null) {
      out.setPre(List.of());
    }
    if (out.getPost() == null) {
      out.setPost(List.of());
    }
    for (PipelineHook hook : out.getPre()) {
      if (hook != null) {
        normalizeHook(hook);
      }
    }
    for (PipelineHook hook : out.getPost()) {
      if (hook != null) {
        normalizeHook(hook);
      }
    }
    return out;
  }

  private static void normalizeHook(PipelineHook hook) {
    if (hook.getOnError() == null || hook.getOnError().isBlank()) {
      hook.setOnError("FAIL");
    }
    if (hook.getParameters() == null) {
      hook.setParameters(List.of());
    }
    for (PipelineHookParam param : hook.getParameters()) {
      if (param != null) {
        if (param.getSource() == null || param.getSource().isBlank()) {
          param.setSource("LITERAL");
        }
        if (param.getValueType() == null || param.getValueType().isBlank()) {
          param.setValueType("STRING");
        }
      }
    }
  }

  @Override
  public PipelineFilterGroup putFilterGroup(
      URI baseUri, String appName, String resourceName, PipelineFilterGroup group) {
    PipelineFilterGroup out = group != null ? group : new PipelineFilterGroup();
    if (out.getType() == null) {
      out.setType("GROUP");
    }
    if (out.getOp() == null) {
      out.setOp("AND");
    }
    return out;
  }

  @Override
  public PipelineMapper putMapper(
      URI baseUri, String appName, String resourceName, PipelineMapper body) {
    PipelineMapper out = body != null ? body : new PipelineMapper();
    if (out.getAllowEmptyDocReturn() == null) {
      out.setAllowEmptyDocReturn(Boolean.FALSE);
    }
    return out;
  }

  @Override
  public PipelineUpdater putUpdater(
      URI baseUri, String appName, String resourceName, PipelineUpdater body) {
    PipelineUpdater out = body != null ? body : new PipelineUpdater();
    if (out.getAllowInsert() == null) {
      out.setAllowInsert(Boolean.FALSE);
    }
    if (out.getAllowUpdate() == null) {
      out.setAllowUpdate(Boolean.FALSE);
    }
    if (out.getAllowDelete() == null) {
      out.setAllowDelete(Boolean.FALSE);
    }
    if (out.getKeyColumns() == null) {
      out.setKeyColumns(List.of());
    }
    return out;
  }

  @Override
  public PipelineTransactionMode putTransactionMode(
      URI baseUri, String appName, String resourceName, PipelineTransactionMode body) {
    PipelineTransactionMode out = body != null ? body : new PipelineTransactionMode();
    if (out.getMode() == null) {
      out.setMode(PipelineTransactionMode.MODE_NONE);
    }
    return out;
  }

  @Override
  public PipelineBinaryResource putBinaryResource(
      URI baseUri, String appName, String resourceName, PipelineBinaryResource body) {
    PipelineBinaryResource out = body != null ? body : new PipelineBinaryResource();
    if (out.getPath() == null) {
      out.setPath("pipeline-binary-fixture");
    }
    if (out.getContentType() == null) {
      out.setContentType("application/octet-stream");
    }
    return out;
  }

  @Override
  public PipelineResultPage putResultPage(
      URI baseUri, String appName, String resourceName, PipelineResultPage body) {
    PipelineResultPage out = body != null ? body : new PipelineResultPage();
    if (out.isRawPresentation()) {
      out.setPresentation("none");
      return out;
    }
    if (out.getStylesheetUri() == null) {
      out.setStylesheetUri("pipeline-xsl-result-fixture");
    }
    if (out.getRequestExtension() == null) {
      out.setRequestExtension(".html");
    }
    if (out.getMimeType() == null) {
      out.setMimeType("text/html");
    }
    if (out.getPresentation() == null) {
      out.setPresentation("html");
    }
    return out;
  }

  @Override
  public PipelineBinaryPayload retrieveBinary(URI baseUri, String appName, String resourceName) {
    return new PipelineBinaryPayload(
        "text/plain", "PIPE-BIN-FIXTURE\n".getBytes(java.nio.charset.StandardCharsets.UTF_8),
        "pipeline-binary-fixture");
  }

  @Override
  public PipelineTracingSettings putTracing(
      URI baseUri, String idOrName, PipelineTracingSettings settings) {
    PipelineTracingSettings out = settings != null ? settings : new PipelineTracingSettings();
    return out;
  }

  @Override
  public PipelineTracingSettings getTracing(URI baseUri, String idOrName) {
    return new PipelineTracingSettings();
  }

  @Override
  public PipelineSecuritySettings putSecurity(
      URI baseUri, String idOrName, PipelineSecuritySettings settings) {
    return settings != null ? settings : new PipelineSecuritySettings();
  }

  @Override
  public PipelineSecuritySettings getSecurity(URI baseUri, String idOrName) {
    return new PipelineSecuritySettings();
  }

  @Override
  public PipelineHttpDiagnostics getHttpDiagnostics(URI baseUri, String target) {
    PipelineHttpDiagnostics out = new PipelineHttpDiagnostics();
    out.setConfigured(false);
    out.setLoopbackOnly(true);
    if (target != null && !target.isBlank()) {
      out.setEvaluatedTarget(target);
      out.setEvaluatedAllowed(target.contains("127.0.0.1") || target.contains("localhost"));
      out.setEvaluatedReason("loopback only (test stub)");
    }
    return out;
  }

  @Override
  public PipelineNotifierTestResult testNotifier(URI baseUri, String idOrName) {
    PipelineNotifierTestResult out = new PipelineNotifierTestResult();
    out.setStatus("skipped");
    out.setAppName(idOrName);
    out.setRecipientCount(0);
    out.setReason("notifier not configured (test stub)");
    return out;
  }

  @Override
  public PipelineRequestTrace getLastTrace(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public PipelinePager getPager(URI baseUri, String appName, String resourceName) {
    return null;
  }

  @Override
  public ApplicationExport exportApplication(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ApplicationBundleExport exportBundle(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ApplicationDetail importBundle(URI baseUri, byte[] zipBytes, String nameOverride) {
    return null;
  }

  @Override
  public ApplicationDetail importApplication(URI baseUri, String xml) {
    return null;
  }

  @Override
  public ApplicationDetail createApplication(URI baseUri, PipelineCreateRequest request) {
    return null;
  }

  @Override
  public ApplicationDetail updateApplicationMetadata(
      URI baseUri, String idOrName, PipelineApplicationUpdateRequest request) {
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName(idOrName);
    if (request != null) {
      detail.setDescription(request.getDescription());
      // ApplicationDetail.appRoot carries the classic request root (peer toDetail mapping).
      detail.setAppRoot(request.getRequestRoot());
    }
    return detail;
  }

  @Override
  public com.percussion.services.pipeline.model.PipelineIrDocument promoteToNativeIr(
      URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ApplicationDetail importNativeIr(URI baseUri, String json) {
    return null;
  }

  @Override
  public com.percussion.services.pipeline.model.PipelineResourceIr createResource(
      URI baseUri, String appName, PipelineResourceRequest request) {
    return null;
  }

  @Override
  public com.percussion.services.pipeline.model.PipelineResourceIr copyResource(
      URI baseUri,
      String appName,
      String resourceName,
      PipelineResourceCopyRequest request) {
    return null;
  }

  @Override
  public com.percussion.services.pipeline.model.PipelineResourceIr createResourceFromTable(
      URI baseUri, String appName, com.percussion.rest.pipelines.PipelineResourceFromTableRequest request) {
    return null;
  }

  @Override
  public PipelineMapper guessMapper(
      URI baseUri,
      String appName,
      String resourceName,
      com.percussion.rest.pipelines.PipelineMapperGuessRequest request) {
    PipelineMapper out = new PipelineMapper();
    out.setAllowEmptyDocReturn(Boolean.FALSE);
    return out;
  }

  @Override
  public com.percussion.services.pipeline.model.PipelineResourceIr updateResource(
      URI baseUri, String appName, String resourceName, PipelineResourceRequest request) {
    return null;
  }

  @Override
  public boolean deleteResource(URI baseUri, String appName, String resourceName) {
    return false;
  }

  @Override
  public PipelinePager putPager(
      URI baseUri, String appName, String resourceName, PipelinePager body) {
    return body != null ? body : new PipelinePager();
  }

  @Override
  public PipelineCacheConfig getCacheConfig(URI baseUri, String appName, String resourceName) {
    return new PipelineCacheConfig();
  }

  @Override
  public PipelineCacheConfig putCacheConfig(
      URI baseUri, String appName, String resourceName, PipelineCacheConfig body) {
    return body != null ? body : new PipelineCacheConfig();
  }
}
