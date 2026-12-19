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

package com.percussion.services.pipeline.http;

import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.PSPipelineMappingEvaluator;
import com.percussion.services.pipeline.PSPipelineNestedJson;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.HttpMutationResult;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Loopback-only HTTP GET adapter: bundled classpath fixture or live loopback HttpClient fetch.
 *
 * <p>Redirects are refused (open-redirect / SSRF fail-closed). Cloud hosts, userinfo, and
 * non-http(s) schemes are rejected by {@link PSPipelineHttpUrl}.
 */
public class PSPipelineHttpAdapter implements IPSPipelineHttpAdapter {

  static final String BUNDLED_RESOURCE = "pipeline-http-fixture.json";
  static final int MAX_BODY_BYTES = 1_000_000;
  /** HTTP methods an UPDATE resource may declare (parent #1690). */
  static final Set<String> WRITE_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");
  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);

  private static final HttpClient HTTP =
      HttpClient.newBuilder()
          .followRedirects(HttpClient.Redirect.NEVER)
          .connectTimeout(CONNECT_TIMEOUT)
          .build();

  @Override
  public List<Map<String, Object>> query(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    BackendTankStageIr tank = resource.getStages() != null ? resource.getStages().getBackendTank() : null;
    if (tank == null || !tank.isHttpAdapter()) {
      throw new PSPipelineIrException("Resource is not an HTTP backend tank");
    }
    URL safe = PSPipelineHttpUrl.requireSafe(tank.getUrl());
    String method = tank.getHttpMethod();
    if (method != null
        && !method.isBlank()
        && !"GET".equalsIgnoreCase(method.trim())) {
      throw new PSPipelineIrException(
          "HTTP datasource query path supports GET only"
              + " (UPDATE resources mutate with POST, PUT, PATCH, or DELETE)");
    }
    // Fail-closed for every HTTP execute (not only loopback fetch): persist-time validation is
    // bypassable via direct IR file edits, and the bundled fixture path never reaches the wire.
    Map<String, String> params = PSPipelineHttpHeaders.normalizeParams(tank.getHttpParams());
    Map<String, String> headers = PSPipelineHttpHeaders.normalizeHeaders(tank.getHttpHeaders());
    String responsePath = PSPipelineHttpHeaders.normalizeResponsePath(tank.getResponsePath());
    String body =
        PSPipelineHttpUrl.isBundledFixture(safe)
            ? readBundledFixture()
            : fetchLoopback(safe, params, headers);
    Object selected = PSPipelineHttpResponsePath.select(parseDocument(body), responsePath);
    List<Map<String, Object>> raw = toRows(selected);
    if (raw.isEmpty()) {
      // MAP-07 empty-document policy (classic PSDataMapper semantics): return the empty
      // document when allowed; otherwise mimic one row of mapped nulls for processing.
      return emptyDocReturnRows(resource, request);
    }
    return mapRows(resource, raw, request);
  }

  /**
   * HTTP-backed UPDATE execute (parent #1690): send the configured write method with the JSON
   * mutation body to the loopback endpoint and report the affected-row count.
   *
   * <p>The updater policy is the authority for allowed operations — {@link
   * PSPipelineSqlPlanner#resolveMutationOperation} fails closed exactly as it does for the SQL
   * mutation path (insert / update / delete policy + explicit operation when several are
   * allowed). The bundled classpath fixture serves writes synthetically (no wire traffic, one
   * affected row per submitted row) so the documented local fixture round-trips like the GET
   * fixture does. Live calls re-validate the URL, refuse redirects, and cap the response body.
   */
  @Override
  public HttpMutationResult mutate(PipelineResourceIr resource, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    BackendTankStageIr tank =
        resource.getStages() != null ? resource.getStages().getBackendTank() : null;
    if (tank == null || !tank.isHttpAdapter()) {
      throw new PSPipelineIrException("Resource is not an HTTP backend tank");
    }
    URL safe = PSPipelineHttpUrl.requireSafe(tank.getUrl());
    String method = requireWriteMethod(tank.getHttpMethod());
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    String operation = PSPipelineSqlPlanner.resolveMutationOperation(resource, req);
    Map<String, String> params = PSPipelineHttpHeaders.normalizeParams(tank.getHttpParams());
    Map<String, String> headers = PSPipelineHttpHeaders.normalizeHeaders(tank.getHttpHeaders());
    String body = mutationBody(operation, req, resolveMutationKeyColumns(resource, req));
    int submitted = submittedRowCount(req);
    if (PSPipelineHttpUrl.isBundledFixture(safe)) {
      return new HttpMutationResult(operation, method, 200, submitted, true);
    }
    HttpResponse<byte[]> response = sendMutation(safe, method, params, headers, body);
    int status = response.statusCode();
    if (status >= 300 && status < 400) {
      throw new PSPipelineIrException(
          "HTTP datasource mutation redirect refused (open redirect / SSRF fail-closed): "
              + PSPipelineHttpUrl.redact(safe)
              + " status "
              + status);
    }
    if (status < 200 || status >= 300) {
      throw new PSPipelineIrException(
          "HTTP datasource mutation failed: "
              + PSPipelineHttpUrl.redact(safe)
              + " status "
              + status);
    }
    byte[] responseBody = response.body() != null ? response.body() : new byte[0];
    if (responseBody.length > MAX_BODY_BYTES) {
      throw new PSPipelineIrException(
          "HTTP datasource mutation body exceeds "
              + MAX_BODY_BYTES
              + " bytes from "
              + PSPipelineHttpUrl.redact(safe));
    }
    int affected = affectedRows(new String(responseBody, StandardCharsets.UTF_8), submitted);
    return new HttpMutationResult(operation, method, status, affected, false);
  }

  /** True when the tank method is one of the HTTP write methods UPDATE resources accept. */
  public static boolean isHttpWriteMethod(String method) {
    return method != null && WRITE_METHODS.contains(method.trim().toUpperCase(Locale.ROOT));
  }

  /**
   * Fail-closed write-method guard: an UPDATE resource must declare POST, PUT, PATCH, or DELETE.
   * A blank method keeps the GET default, which can never serve a mutation.
   */
  static String requireWriteMethod(String configured) throws PSPipelineIrException {
    String method = configured == null ? "" : configured.trim().toUpperCase(Locale.ROOT);
    if (method.isEmpty()) {
      throw new PSPipelineIrException(
          "HTTP UPDATE resources require a write method (POST, PUT, PATCH, or DELETE);"
              + " the datasource method is unset");
    }
    if (!WRITE_METHODS.contains(method)) {
      throw new PSPipelineIrException(
          "HTTP UPDATE resources require a write method (POST, PUT, PATCH, or DELETE); found "
              + configured.trim());
    }
    return method;
  }

  /**
   * Row-identity columns for the outbound mutation body: request keys win; otherwise the saved
   * updater-policy keys apply (the documented contract, matching the SQL mutation path).
   */
  public static List<String> resolveMutationKeyColumns(
      PipelineResourceIr resource, PipelineExecuteRequest req) {
    if (req.getKeyColumns() != null && !req.getKeyColumns().isEmpty()) {
      return req.getKeyColumns();
    }
    if (resource.getStages() != null
        && resource.getStages().getUpdater() != null
        && resource.getStages().getUpdater().getKeyColumns() != null) {
      return resource.getStages().getUpdater().getKeyColumns();
    }
    return List.of();
  }

  /** JSON mutation body shared with the SQL mutation shape: operation, keyColumns, rows, params. */
  public static String mutationBody(
      String operation, PipelineExecuteRequest req, List<String> keyColumns) {
    JSONObject body = new JSONObject();
    body.put("operation", operation);
    if (keyColumns != null && !keyColumns.isEmpty()) {
      JSONArray keys = new JSONArray();
      keyColumns.forEach(keys::put);
      body.put("keyColumns", keys);
    }
    JSONArray rows = new JSONArray();
    if (req.getRows() != null) {
      for (Map<String, Object> row : req.getRows()) {
        if (row != null) {
          rows.put(new JSONObject(row));
        }
      }
    }
    body.put("rows", rows);
    if (req.getParams() != null && !req.getParams().isEmpty()) {
      body.put("params", new JSONObject(req.getParams()));
    }
    return body.toString();
  }

  /**
   * Rows the caller submitted: the row count, or 1 when the request carries only a params map
   * (single-object mutation body), else 0.
   */
  static int submittedRowCount(PipelineExecuteRequest req) {
    int rows = 0;
    if (req.getRows() != null) {
      for (Map<String, Object> row : req.getRows()) {
        if (row != null) {
          rows++;
        }
      }
    }
    if (rows > 0) {
      return rows;
    }
    return req.getParams() != null && !req.getParams().isEmpty() ? 1 : 0;
  }

  /**
   * Affected-row count from the endpoint response: an {@code affectedRows} numeric member wins,
   * otherwise the submitted row count stands in (classic REST write endpoints that answer
   * {@code 204} or with no body). Never negative.
   */
  static int affectedRows(String responseBody, int submitted) {
    int fallback = Math.max(0, submitted);
    if (responseBody == null || responseBody.isBlank()) {
      return fallback;
    }
    String trimmed = responseBody.trim();
    if (!trimmed.startsWith("{")) {
      return fallback;
    }
    try {
      JSONObject body = new JSONObject(trimmed);
      Object value = body.opt("affectedRows");
      if (value instanceof Number number) {
        return Math.max(0, number.intValue());
      }
    } catch (JSONException e) {
      // Non-JSON or odd body: the submitted row count is the contract fallback.
      return fallback;
    }
    return fallback;
  }

  static HttpResponse<byte[]> sendMutation(
      URL validated,
      String method,
      Map<String, String> params,
      Map<String, String> headers,
      String body)
      throws PSPipelineIrException {
    URI requestUri = PSPipelineHttpUrl.toRequestUri(validated, params);
    Map<String, String> safeHeaders = PSPipelineHttpHeaders.normalizeHeaders(headers);
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(requestUri) // codeql[java/ssrf]
            .timeout(REQUEST_TIMEOUT)
            .method(
                method,
                HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
    if (!hasHeader(safeHeaders, "content-type")) {
      builder.header("Content-Type", "application/json");
    }
    applyHeaders(builder, safeHeaders);
    try {
      return HTTP.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new PSPipelineIrException(
          "HTTP datasource mutation interrupted: " + PSPipelineHttpUrl.redact(validated), e);
    } catch (IOException e) {
      throw new PSPipelineIrException(
          "HTTP datasource mutation failed: " + PSPipelineHttpUrl.redact(validated), e);
    }
  }

  static boolean hasHeader(Map<String, String> headers, String name) {
    if (headers == null || name == null) {
      return false;
    }
    for (String key : headers.keySet()) {
      if (key != null && name.equalsIgnoreCase(key.trim())) {
        return true;
      }
    }
    return false;
  }

  static String readBundledFixture() throws PSPipelineIrException {
    try (InputStream in = PSPipelineHttpAdapter.class.getResourceAsStream(BUNDLED_RESOURCE)) {
      if (in == null) {
        throw new PSPipelineIrException("Bundled HTTP pipeline fixture is missing");
      }
      byte[] bytes = in.readAllBytes();
      if (bytes.length > MAX_BODY_BYTES) {
        throw new PSPipelineIrException("Bundled HTTP pipeline fixture exceeds size limit");
      }
      return new String(bytes, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new PSPipelineIrException("Failed to read bundled HTTP pipeline fixture", e);
    }
  }

  static String fetchLoopback(
      URL validated, Map<String, String> params, Map<String, String> headers)
      throws PSPipelineIrException {
    URI requestUri = PSPipelineHttpUrl.toRequestUri(validated, params);
    // Defense-in-depth: persist-time validation is bypassable via direct IR file edits, so
    // re-validate before anything goes on the wire (fail-closed, same allow-list).
    Map<String, String> safeHeaders = PSPipelineHttpHeaders.normalizeHeaders(headers);
    HttpRequest.Builder builder =
        HttpRequest.newBuilder(requestUri) // codeql[java/ssrf]
            .timeout(REQUEST_TIMEOUT)
            .GET();
    applyHeaders(builder, safeHeaders);
    HttpRequest request = builder.build();
    HttpResponse<byte[]> response;
    try {
      response = HTTP.send(request, HttpResponse.BodyHandlers.ofByteArray());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new PSPipelineIrException(
          "HTTP datasource request interrupted: " + PSPipelineHttpUrl.redact(validated), e);
    } catch (IOException e) {
      throw new PSPipelineIrException(
          "HTTP datasource request failed: " + PSPipelineHttpUrl.redact(validated), e);
    }
    int status = response.statusCode();
    if (status >= 300 && status < 400) {
      throw new PSPipelineIrException(
          "HTTP datasource redirect refused (open redirect / SSRF fail-closed): "
              + PSPipelineHttpUrl.redact(validated)
              + " status "
              + status);
    }
    if (status != 200) {
      throw new PSPipelineIrException(
          "HTTP datasource request failed: "
              + PSPipelineHttpUrl.redact(validated)
              + " status "
              + status);
    }
    byte[] body = response.body() != null ? response.body() : new byte[0];
    if (body.length > MAX_BODY_BYTES) {
      throw new PSPipelineIrException(
          "HTTP datasource body exceeds " + MAX_BODY_BYTES + " bytes from "
              + PSPipelineHttpUrl.redact(validated));
    }
    return new String(body, StandardCharsets.UTF_8);
  }

  public static List<Map<String, Object>> parseRows(String json) throws PSPipelineIrException {
    return toRows(parseDocument(json));
  }

  /**
   * Parse the body into a JSON document ({@link JSONArray} or {@link JSONObject}).
   *
   * @throws PSPipelineIrException when the body is blank or is not JSON
   */
  static Object parseDocument(String json) throws PSPipelineIrException {
    if (json == null || json.isBlank()) {
      throw new PSPipelineIrException("HTTP datasource JSON is empty");
    }
    String trimmed = json.trim();
    try {
      if (trimmed.startsWith("[")) {
        return new JSONArray(trimmed);
      }
      return new JSONObject(trimmed);
    } catch (JSONException e) {
      throw new PSPipelineIrException("HTTP datasource body is not JSON", e);
    }
  }

  /**
   * Project a selected records node into rows. Arrays become one row per object element; a {@code
   * rows} member selects the collection; a single object becomes one document row. An empty
   * array, empty {@code rows} member, or empty object yields an empty row list — the caller
   * applies the mapper {@code allowEmptyDocReturn} policy ({@link #emptyDocReturnRows}) instead
   * of failing the execute. A non-object/non-array node still fails closed.
   */
  static List<Map<String, Object>> toRows(Object selected) throws PSPipelineIrException {
    if (selected instanceof JSONArray array) {
      return arrayToRows(array);
    }
    if (selected instanceof JSONObject obj) {
      if (obj.has("rows") && obj.get("rows") instanceof JSONArray rows) {
        return arrayToRows(rows);
      }
      Map<String, Object> single = objectToRow(obj);
      return single.isEmpty() ? List.of() : List.of(single);
    }
    throw new PSPipelineIrException("HTTP datasource records node is not a JSON object or array");
  }

  /**
   * MAP-07 empty-document policy for an empty HTTP result (parent #1690), mirroring classic
   * {@code PSDataMapper.allowEmptyDocReturn} semantics: with a mapper stage present and {@code
   * allowEmptyDocReturn=true} the empty document (no rows) is returned; with {@code false} (the
   * classic default) one row of mapped nulls is mimicked for processing (transforms still run,
   * so a {@code default} transform substitutes its argument; conditions evaluate against the
   * all-null row). Without a mapper stage there is no policy to honor and the empty document is
   * returned.
   *
   * <p>Also applied by the runtime service when an HTTP filter group drops every row, so the
   * policy holds at final document shaping for both adapters.
   *
   * @throws PSPipelineIrException when a mapping condition or transform is invalid at runtime
   */
  public static List<Map<String, Object>> emptyDocReturnRows(PipelineResourceIr resource)
      throws PSPipelineIrException {
    return emptyDocReturnRows(resource, PipelineExecuteRequest.empty());
  }

  /**
   * Request-aware empty-document policy (#8551): transform arguments may reference Value-system
   * request context operands (FN-03/VAL-07).
   */
  public static List<Map<String, Object>> emptyDocReturnRows(
      PipelineResourceIr resource, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    MapperStageIr mapper =
        resource.getStages() != null ? resource.getStages().getMapper() : null;
    if (mapper == null || !mapper.isPresent() || mapper.isAllowEmptyDocReturn()) {
      return List.of();
    }
    List<MappingEntryIr> mappings = mapper.getMappings() != null ? mapper.getMappings() : List.of();
    Map<String, Object> forced = new LinkedHashMap<>();
    for (MappingEntryIr m : mappings) {
      if (m == null || m.getDocumentField() == null || m.getDocumentField().isBlank()) {
        continue;
      }
      try {
        if (!PSPipelineMappingEvaluator.matchesCondition(m.getCondition(), Map.of())) {
          // Fail closed on tampered transforms even for suppressed fields.
          PSPipelineMappingEvaluator.validateTransform(m.getTransform(), m.getTransformArgs());
          continue;
        }
        putDocumentValue(
            forced,
            m.getDocumentField().trim(),
            PSPipelineMappingEvaluator.applyTransform(
                m.getTransform(), m.getTransformArgs(), null, Map.of(), req));
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Invalid mapper condition/transform on resource " + resource.getName()
                + ": " + e.getMessage(),
            e);
      }
    }
    return List.of(forced);
  }

  private static List<Map<String, Object>> arrayToRows(JSONArray array) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (int i = 0; i < array.length(); i++) {
      Object el = array.opt(i);
      if (el instanceof JSONObject obj) {
        Map<String, Object> row = objectToRow(obj);
        if (!row.isEmpty()) {
          out.add(row);
        }
      }
    }
    return out;
  }

  private static Map<String, Object> objectToRow(JSONObject obj) {
    Map<String, Object> row = new LinkedHashMap<>();
    for (String name : obj.keySet()) {
      row.put(name, jsonValue(obj.opt(name)));
    }
    return row;
  }

  /**
   * Convert a parsed JSON node into plain {@code Map}/{@code List}/scalar values (#8405): nested
   * backend documents stay structured so nested backend paths ({@code a/b/c}, {@code $.a.b.c})
   * can traverse them, instead of collapsing to a JSON string. Scalars and {@code null} pass
   * through unchanged, preserving the previous flat-row values.
   */
  private static Object jsonValue(Object val) {
    if (val == null || val == JSONObject.NULL) {
      return null;
    }
    if (val instanceof JSONObject obj) {
      return objectToRow(obj);
    }
    if (val instanceof JSONArray array) {
      List<Object> list = new ArrayList<>(array.length());
      for (int i = 0; i < array.length(); i++) {
        list.add(jsonValue(array.opt(i)));
      }
      return list;
    }
    return val;
  }

  static List<Map<String, Object>> mapRows(PipelineResourceIr resource, List<Map<String, Object>> raw)
      throws PSPipelineIrException {
    return mapRows(resource, raw, PipelineExecuteRequest.empty());
  }

  /**
   * Request-aware row mapping (#8551): transform arguments may reference Value-system request
   * context operands (FN-03/VAL-07) alongside source-row {@code field:} operands.
   */
  static List<Map<String, Object>> mapRows(
      PipelineResourceIr resource, List<Map<String, Object>> raw, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    MapperStageIr mapper = resource.getStages() != null ? resource.getStages().getMapper() : null;
    List<MappingEntryIr> mappings =
        mapper != null && mapper.isPresent() && mapper.getMappings() != null
            ? mapper.getMappings()
            : List.of();
    if (mappings.isEmpty()) {
      return raw;
    }
    List<Map<String, Object>> out = new ArrayList<>();
    MapperSummary summary = new MapperSummary();
    for (Map<String, Object> src : raw) {
      MapperRowResult rowResult = mapRow(resource, src, mappings, req);
      summary.merge(rowResult);
      if (!rowResult.dest().isEmpty()) {
        out.add(rowResult.dest());
      }
    }
    return resolveMappedRows(raw, out, summary);
  }

  /** Aggregate per-row mapper flags used to decide the classic raw-row fallback. */
  private static final class MapperSummary {
    boolean anyValue;
    boolean conditionSuppressed;
    boolean transformApplied;

    void merge(MapperRowResult row) {
      anyValue = anyValue || row.anyValue();
      conditionSuppressed = conditionSuppressed || row.conditionSuppressed();
      transformApplied = transformApplied || row.transformApplied();
    }
  }

  private record MapperRowResult(
      Map<String, Object> dest,
      boolean anyValue,
      boolean conditionSuppressed,
      boolean transformApplied) {}

  private record MappingResult(
      Object value, boolean conditionSuppressed, boolean transformApplied) {}

  /** Map one source row through every mapping row. */
  private static MapperRowResult mapRow(
      PipelineResourceIr resource,
      Map<String, Object> src,
      List<MappingEntryIr> mappings,
      PipelineExecuteRequest req)
      throws PSPipelineIrException {
    Map<String, Object> dest = new LinkedHashMap<>();
    Map<String, Object> context = conditionContext(src, mappings);
    boolean anyValue = false;
    boolean conditionSuppressed = false;
    boolean transformApplied = false;
    for (MappingEntryIr m : mappings) {
      if (m == null || m.getDocumentField() == null || m.getDocumentField().isBlank()) {
        continue;
      }
      MappingResult result = applyOneMapping(resource, m, src, context, req);
      conditionSuppressed = conditionSuppressed || result.conditionSuppressed();
      transformApplied = transformApplied || result.transformApplied();
      if (result.conditionSuppressed()) {
        continue;
      }
      putDocumentValue(dest, m.getDocumentField().trim(), result.value());
      if (result.value() != null
          && !(result.value() instanceof String s && s.isBlank())) {
        anyValue = true;
      }
    }
    return new MapperRowResult(dest, anyValue, conditionSuppressed, transformApplied);
  }

  /** Apply one mapping row's condition + transform to its backend value. */
  private static MappingResult applyOneMapping(
      PipelineResourceIr resource,
      MappingEntryIr m,
      Map<String, Object> src,
      Map<String, Object> context,
      PipelineExecuteRequest req)
      throws PSPipelineIrException {
    Object value = lookupBackend(src, m.getBackend());
    try {
      if (!PSPipelineMappingEvaluator.matchesCondition(m.getCondition(), context)) {
        // Blank conditions always match, so reaching here means a real condition suppressed this
        // field — even when the backend value is null/absent (e.g. a "field exists" condition).
        // Fail closed on tampered transforms even for suppressed rows.
        PSPipelineMappingEvaluator.validateTransform(m.getTransform(), m.getTransformArgs());
        return new MappingResult(value, true, false);
      }
      value =
          PSPipelineMappingEvaluator.applyTransform(
              m.getTransform(), m.getTransformArgs(), value, context, req);
      String normalized = PSPipelineMappingEvaluator.normalizeTransform(m.getTransform());
      boolean applied =
          !normalized.isEmpty() && !"none".equals(normalized) && !"identity".equals(normalized);
      return new MappingResult(value, false, applied);
    } catch (IllegalArgumentException e) {
      throw new PSPipelineIrException(
          "Invalid mapper condition/transform on resource " + resource.getName() + ": "
              + e.getMessage(),
          e);
    }
  }

  /**
   * Final row shaping: a condition-suppressed result never falls back to raw rows. Classic XML
   * mapper columns (e.g. link/@url) that do not match HTTP JSON keys keep the fetched document
   * fields instead of an all-null mapped document; a successful non-identity transform whose
   * result is null is still an intentional mapped value and suppresses the raw fallback.
   */
  private static List<Map<String, Object>> resolveMappedRows(
      List<Map<String, Object>> raw,
      List<Map<String, Object>> out,
      MapperSummary summary) {
    if (summary.conditionSuppressed) {
      return out;
    }
    return (!summary.anyValue && !summary.transformApplied) || out.isEmpty() ? raw : out;
  }

  /**
   * Condition subject context for one HTTP source row: the row itself plus case variants of
   * every source key, plus — for every mapping — its backend (as written and its last {@code
   * .} segment) and document-field aliases bound (put-if-absent, so real source keys win) to
   * that mapping's backend value. Binding the document-field alias to the backend value (not
   * to a lookup of the document field itself) keeps conditions naming the document field
   * correct when it differs from the backend key.
   */
  private static Map<String, Object> conditionContext(
      Map<String, Object> src, List<MappingEntryIr> mappings) {
    Map<String, Object> context = new LinkedHashMap<>(src);
    putSourceKeyVariants(context, src);
    for (MappingEntryIr m : mappings) {
      if (m != null) {
        putMappingAliases(context, src, m);
      }
    }
    return context;
  }

  private static void putSourceKeyVariants(
      Map<String, Object> context, Map<String, Object> src) {
    for (Map.Entry<String, Object> e : src.entrySet()) {
      if (e.getKey() == null) {
        continue;
      }
      context.putIfAbsent(e.getKey().toLowerCase(Locale.ROOT), e.getValue());
      context.putIfAbsent(e.getKey().toUpperCase(Locale.ROOT), e.getValue());
    }
  }

  private static void putMappingAliases(
      Map<String, Object> context, Map<String, Object> src, MappingEntryIr mapping) {
    Object value = lookupBackend(src, mapping.getBackend());
    for (String alias : mappingAliases(mapping)) {
      context.putIfAbsent(alias, value);
      context.putIfAbsent(alias.toLowerCase(Locale.ROOT), value);
      context.putIfAbsent(alias.toUpperCase(Locale.ROOT), value);
    }
  }

  private static List<String> mappingAliases(MappingEntryIr mapping) {
    List<String> aliases = new ArrayList<>();
    String backend = mapping.getBackend() != null ? mapping.getBackend().trim() : "";
    addBackendAliases(aliases, backend);
    if (mapping.getDocumentField() != null && !mapping.getDocumentField().isBlank()) {
      aliases.add(mapping.getDocumentField().trim());
    }
    // Nested-path spellings (#8405): conditions may name a.b.c for a/b/c fields and vice versa.
    String backendDot = PSPipelineNestedJson.dotJoinedPath(backend);
    if (backendDot != null) {
      aliases.add(backendDot);
    }
    String documentDot = PSPipelineNestedJson.dotJoinedPath(mapping.getDocumentField());
    if (documentDot != null) {
      aliases.add(documentDot);
    }
    return aliases;
  }

  private static void addBackendAliases(List<String> aliases, String backend) {
    if (backend.isBlank()) {
      return;
    }
    aliases.add(backend);
    int dot = backend.lastIndexOf('.');
    if (dot >= 0 && dot < backend.length() - 1) {
      aliases.add(backend.substring(dot + 1));
    }
  }

  /**
   * Write a mapped value into a destination document row (#8405): nested-JSON document fields
   * ({@code a/b/c}, {@code $.a.b.c}) nest under their parent path; every other spelling (flat
   * keys, classic {@code @} paths) keeps the legacy verbatim flat key.
   */
  private static void putDocumentValue(Map<String, Object> dest, String documentField, Object value) {
    if (PSPipelineNestedJson.isNestedJsonPath(documentField)) {
      PSPipelineNestedJson.putNested(dest, PSPipelineNestedJson.parsePath(documentField), value);
    } else {
      dest.put(documentField, value);
    }
  }

  private static Object lookupBackend(Map<String, Object> src, String backend) {
    if (src == null || backend == null || backend.isBlank()) {
      return null;
    }
    String key = backend.trim();
    if (src.containsKey(key)) {
      return src.get(key);
    }
    // Nested backend path (#8405): traverse structured source documents. Runs before the
    // legacy last-segment fallback so "a.b.c" means a->b->c when the document has that
    // shape, while classic "TABLE.COLUMN" backends (no such nested map) still fall through.
    List<String> backendPath = PSPipelineNestedJson.parsePath(key);
    if (backendPath.size() >= 2) {
      Object nested = PSPipelineNestedJson.findNested(src, backendPath);
      if (nested != PSPipelineNestedJson.ABSENT) {
        return nested;
      }
    }
    for (Map.Entry<String, Object> e : src.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(key)) {
        return e.getValue();
      }
    }
    int dot = key.lastIndexOf('.');
    String tail = dot >= 0 && dot < key.length() - 1 ? key.substring(dot + 1) : key;
    if (!tail.equals(key) && src.containsKey(tail)) {
      return src.get(tail);
    }
    for (Map.Entry<String, Object> e : src.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(tail)) {
        return e.getValue();
      }
    }
    return null;
  }

  /**
   * Apply operator-configured headers to the request builder. Configured headers replace
   * same-name defaults (notably Accept): appends would leave the generic preference advertised
   * at full weight. Shared wire-safe predicates (same as persist): direct IR edits cannot
   * smuggle values the wire would reject.
   */
  static void applyHeaders(HttpRequest.Builder builder, Map<String, String> safeHeaders)
      throws PSPipelineIrException {
    boolean hasAccept = false;
    for (Map.Entry<String, String> header : safeHeaders.entrySet()) {
      if (header != null
          && header.getKey() != null
          && "accept".equalsIgnoreCase(header.getKey().trim())) {
        hasAccept = true;
        break;
      }
    }
    if (!hasAccept) {
      builder.header("Accept", "application/json, text/plain;q=0.9, */*;q=0.1");
    }
    for (Map.Entry<String, String> header : safeHeaders.entrySet()) {
      if (header == null || header.getKey() == null || header.getValue() == null) {
        continue;
      }
      String name = header.getKey().trim();
      String value = header.getValue().trim();
      if (name.isEmpty() || value.isEmpty()) {
        continue;
      }
      if (!PSPipelineHttpHeaders.isAsciiHeaderName(name)
          || !PSPipelineHttpHeaders.isAsciiHeaderValue(value)) {
        throw new PSPipelineIrException(
            "HTTP datasource header is not a valid ASCII token: " + name);
      }
      try {
        builder.header(name, value);
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException("HTTP datasource header is not allowed: " + name, e);
      }
    }
  }

  /** True when {@code adapterType} is HTTP or REST (case-insensitive). */
  public static boolean isHttpAdapterType(String adapterType) {
    if (adapterType == null || adapterType.isBlank()) {
      return false;
    }
    String n = adapterType.trim().toUpperCase(Locale.ROOT);
    return "HTTP".equals(n) || "REST".equals(n);
  }
}
