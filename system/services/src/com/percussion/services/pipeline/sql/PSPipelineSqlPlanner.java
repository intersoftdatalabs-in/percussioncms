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

package com.percussion.services.pipeline.sql;

import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.PSPipelineMappingEvaluator;
import com.percussion.services.pipeline.PSPipelineNestedJson;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.PSPipelineFilterGroup;
import com.percussion.services.pipeline.PSPipelineFunctionCatalog;
import com.percussion.services.pipeline.PSPipelineValueCoercion;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Builds parameterized {@link PSPipelineSqlPlan} instances from pipeline IR resources.
 *
 * <p><strong>Security defaults:</strong>
 *
 * <ul>
 *   <li>Request values are always bound as JDBC parameters — never concatenated into SQL.
 *   <li>Generated identifiers (table/column) are restricted to {@code [A-Za-z_][A-Za-z0-9_]*}.
 *   <li>Native SQL (selector {@code nativeStatement}) is an escape hatch: single {@code SELECT}
 *       only, named {@code :param} placeholders; multi-statement and non-SELECT rejected.
 *   <li>QUERY multi-table SELECT uses IR join edges ({@code backendTank.joins}) with ANSI JOIN
 *       ({@code INNER}/{@code LEFT}/{@code RIGHT}/{@code FULL OUTER}). Join edges with classic
 *       translators, disconnected graphs, or multi-table tanks without edges are rejected.
 *   <li>Single-table INSERT/UPDATE/DELETE keep the legacy bare-column shape. Multi-table
 *       UPDATE resources fan out mapped {@code alias.column} writes across every backend tank
 *       table in deterministic join order using table-qualified updater keys (TXN-02); DELETE
 *       plans run in reverse join order. The runtime hands the whole ordered batch to {@link
 *       IPSPipelineSqlAdapter#updateAll(List, String)} so {@code transactionMode=all} rolls back
 *       every table on any failure.
 * </ul>
 */
public final class PSPipelineSqlPlanner {

  private static final Pattern SAFE_IDENT = Pattern.compile("^[A-Za-z_][A-Za-z0-9_]*$");
  // SEL-06: named tokens only. The lookbehind keeps the second colon of a ::cast from being
  // mistaken for a :param token (":int" part of "::int") at plan time.
  private static final Pattern NAMED_PARAM =
      Pattern.compile("(?<![A-Za-z0-9_:]):([A-Za-z_][A-Za-z0-9_]*)");

  /** Sentinel distinguishing "not resolved" from a resolved {@code null} key value. */
  private static final Object NOT_RESOLVED = new Object();

  /** Relational operators allowed in generated WHERE (case-insensitive match after normalize). */
  private static final Set<String> BINARY_OPS =
      Set.of("=", "<>", "!=", "<", "<=", ">", ">=", "LIKE", "NOT LIKE");

  private static final Set<String> UNARY_OPS = Set.of("IS NULL", "IS NOT NULL");

  /** Classic / canonical join-type spellings (upper-case) mapped to canonical TYPE_* values. */
  private static final Map<String, String> JOIN_TYPE_ALIASES =
      Map.ofEntries(
          Map.entry("INNER", BackendJoinIr.TYPE_INNER),
          Map.entry("INNERJOIN", BackendJoinIr.TYPE_INNER),
          Map.entry("LEFT", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFTOUTER", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFT_OUTER", BackendJoinIr.TYPE_LEFT),
          Map.entry("LEFT OUTER", BackendJoinIr.TYPE_LEFT),
          Map.entry("RIGHT", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHTOUTER", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHT_OUTER", BackendJoinIr.TYPE_RIGHT),
          Map.entry("RIGHT OUTER", BackendJoinIr.TYPE_RIGHT),
          Map.entry("FULL", BackendJoinIr.TYPE_FULL),
          Map.entry("FULLOUTER", BackendJoinIr.TYPE_FULL),
          Map.entry("FULL_OUTER", BackendJoinIr.TYPE_FULL),
          Map.entry("FULL OUTER", BackendJoinIr.TYPE_FULL));

  /**
   * Mutation/DDL keywords rejected in native SELECT outside string literals. INTO is included
   * because SELECT ... INTO creates a table (T-SQL/Postgres) or writes a server file (MySQL
   * OUTFILE/DUMPFILE) even though the statement starts with SELECT, which breaks the read-only
   * single-SELECT contract.
   */
  private static final List<String> UNSAFE_NATIVE_KEYWORDS =
      List.of(
          "INSERT",
          "UPDATE",
          "DELETE",
          "DROP",
          "ALTER",
          "TRUNCATE",
          "MERGE",
          "EXEC",
          "EXECUTE",
          "CALL",
          "INTO");

  /**
   * Rejection message when join inventory is present without executable join edges (legacy IR) or
   * multi-table tank has no graph. Keep stable for tests and API clients.
   */
  public static final String JOIN_PRODUCT_LIMIT_MESSAGE =
      "Product limit: multi-table join SQL requires backendTank.joins edges"
          + " (joinCount alone is not enough). Provide join graph IR, use a single backend table,"
          + " or the selector nativeStatement escape hatch for hand-authored SELECT with joins.";

  /** Rejection when a join edge carries a classic extension translator. */
  public static final String JOIN_TRANSLATOR_LIMIT_MESSAGE =
      "Product limit: join edges with classic translators are not supported by the generated"
          + " planner; use selector nativeStatement for translated join predicates.";

  private PSPipelineSqlPlanner() {}

  /**
   * Plan a QUERY resource.
   *
   * <p>Strategy:
   *
   * <ol>
   *   <li>If selector uses {@code nativeStatement}, compile named-parameter SELECT.
   *   <li>Else build projection from single backend table + COLUMN mapper mappings; WHERE from
   *       selector where-clause IR when present, otherwise request params that match mapped columns
   *       / JSON field names (equality only).
   * </ol>
   */
  public static PSPipelineSqlPlan planQuery(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    Objects.requireNonNull(request, "request");
    if (!PipelineResourceIr.KIND_QUERY.equals(resource.getKind())) {
      throw new PSPipelineIrException(
          "Resource kind is not QUERY: " + resource.getKind() + " (" + resource.getName() + ")");
    }

    SelectorStageIr selector =
        resource.getStages() != null ? resource.getStages().getSelector() : null;
    if (isNativeSelector(selector)) {
      return planNativeSelect(selector.getNativeStatement(), request);
    }

    return planGeneratedSelect(resource, request);
  }

  /** True when the selector uses the nativeStatement escape hatch instead of generated SQL. */
  private static boolean isNativeSelector(SelectorStageIr selector) {
    return selector != null
        && selector.isPresent()
        && SelectorStageIr.METHOD_NATIVE.equals(selector.getMethod())
        && selector.getNativeStatement() != null
        && !selector.getNativeStatement().isBlank();
  }

  /**
   * Resolve the mutation operation for an UPDATE resource from request + updater flags.
   *
   * <p>If {@code request.operation} is set, it must be allowed by the updater. If omitted and
   * exactly one of insert/update/delete is allowed, that operation is chosen. If multiple are
   * allowed and operation is omitted, a clear API error is raised.
   *
   * @return one of {@link PipelineExecuteRequest#OP_INSERT}, {@link
   *     PipelineExecuteRequest#OP_UPDATE}, {@link PipelineExecuteRequest#OP_DELETE}
   */
  public static String resolveMutationOperation(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    Objects.requireNonNull(request, "request");
    UpdaterStageIr updater = requirePresentUpdater(resource);
    boolean ins = updater.isAllowInsert();
    boolean upd = updater.isAllowUpdate();
    boolean del = updater.isAllowDelete();
    if (!ins && !upd && !del) {
      throw new PSPipelineIrException(
          "UPDATE resource allows none of insert/update/delete: " + resource.getName());
    }

    String op = request.getOperation();
    if (op != null && !op.isBlank()) {
      return resolveRequestedOperation(op, ins, upd, del, resource.getName());
    }
    return resolveSoleAllowedOperation(ins, upd, del, resource.getName());
  }

  /** Resolve an explicit request operation against the updater allow-flags (exact messages). */
  private static String resolveRequestedOperation(
      String op, boolean ins, boolean upd, boolean del, String resourceName)
      throws PSPipelineIrException {
    String normalized = op.trim().toLowerCase(Locale.ROOT);
    switch (normalized) {
      case PipelineExecuteRequest.OP_INSERT:
        if (!ins) {
          throw new PSPipelineIrException(
              "UPDATE resource does not allow insert (updater.allowInsert=false): "
                  + resourceName);
        }
        return PipelineExecuteRequest.OP_INSERT;
      case PipelineExecuteRequest.OP_UPDATE:
        if (!upd) {
          throw new PSPipelineIrException(
              "UPDATE resource does not allow update (updater.allowUpdate=false): "
                  + resourceName);
        }
        return PipelineExecuteRequest.OP_UPDATE;
      case PipelineExecuteRequest.OP_DELETE:
        if (!del) {
          throw new PSPipelineIrException(
              "UPDATE resource does not allow delete (updater.allowDelete=false): "
                  + resourceName);
        }
        return PipelineExecuteRequest.OP_DELETE;
      default:
        throw new PSPipelineIrException(
            "Unknown mutation operation '"
                + op
                + "' (expected insert, update, or delete): "
                + resourceName);
    }
  }

  /** Resolve the operation when the request omits it: exactly one allow-flag must be set. */
  private static String resolveSoleAllowedOperation(
      boolean ins, boolean upd, boolean del, String resourceName) throws PSPipelineIrException {
    int allowed = (ins ? 1 : 0) + (upd ? 1 : 0) + (del ? 1 : 0);
    if (allowed > 1) {
      throw new PSPipelineIrException(
          "UPDATE resource allows multiple mutations; request.operation is required"
              + " (insert/update/delete): "
              + resourceName);
    }
    if (ins) {
      return PipelineExecuteRequest.OP_INSERT;
    }
    if (upd) {
      return PipelineExecuteRequest.OP_UPDATE;
    }
    return PipelineExecuteRequest.OP_DELETE;
  }

  /**
   * Plan INSERT statements when updater allows insert and request has rows (or params as a single
   * row).
   */
  public static List<PSPipelineSqlPlan> planInserts(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    Objects.requireNonNull(request, "request");
    requireInsertUpdater(resource);

    MutationInputs inputs = requireMutationInputs(resource, "insert");
    List<Map<String, Object>> rows = mutationRows(request, "Insert");

    List<PSPipelineSqlPlan> plans = new ArrayList<>();
    boolean[] emitted = new boolean[rows.size()];
    for (TableTarget target : inputs.tables()) {
      if (target.mappings.isEmpty()) {
        continue;
      }
      for (int r = 0; r < rows.size(); r++) {
        Map<String, Object> row = rows.get(r);
        Map<String, Object> context = mutationConditionContext(row, inputs.mappings());
        PSPipelineSqlPlan plan =
            buildInsertPlanOrNull(
                resource, target.table, target.mappings, row, context, request);
        if (plan != null) {
          plans.add(plan);
          emitted[r] = true;
        }
      }
    }
    for (int r = 0; r < emitted.length; r++) {
      if (!emitted[r]) {
        throw new PSPipelineIrException("Insert row has no values matching mapped columns");
      }
    }
    return plans;
  }

  /** INSERT guard: UPDATE kind plus a present updater that allows insert (exact messages). */
  private static void requireInsertUpdater(PipelineResourceIr resource)
      throws PSPipelineIrException {
    if (!PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      throw new PSPipelineIrException(
          "Resource kind is not UPDATE: " + resource.getKind() + " (" + resource.getName() + ")");
    }
    UpdaterStageIr updater =
        resource.getStages() != null ? resource.getStages().getUpdater() : null;
    if (updater == null || !updater.isPresent() || !updater.isAllowInsert()) {
      throw new PSPipelineIrException(
          "UPDATE resource does not allow insert (updater.allowInsert=false): "
              + resource.getName());
    }
  }

  /**
   * Build one INSERT plan: mapped columns present (non-null) on the row, in mapping order.
   *
   * <p>Mapping {@code condition} / {@code transform} rows are evaluated consistently with QUERY
   * post-projection (MAP-03..05): a false condition omits the mapped column (tampered transforms
   * still fail closed), and a true condition writes the transformed value. Transform and condition
   * evaluation uses the same row/alias context as the query projection, so Value-system operands
   * and row predicates behave identically in write direction.
   */
  private static PSPipelineSqlPlan buildInsertPlanOrNull(
      PipelineResourceIr resource,
      String table,
      List<ColumnMapping> mappings,
      Map<String, Object> row,
      Map<String, Object> context,
      PipelineExecuteRequest request)
      throws PSPipelineIrException {
    List<String> cols = new ArrayList<>();
    List<Object> values = new ArrayList<>();
    for (ColumnMapping m : mappings) {
      Object written = mutationMappedValue(resource, m, row, context, request);
      if (written != null) {
        cols.add(m.column);
        values.add(written);
      }
    }
    if (cols.isEmpty()) {
      return null;
    }
    StringBuilder sql = new StringBuilder("INSERT INTO ").append(quoteIdent(table)).append(" (");
    appendQuotedColumnList(sql, cols);
    sql.append(") VALUES (");
    appendBindPlaceholders(sql, cols.size());
    sql.append(')');
    return new PSPipelineSqlPlan(
        PSPipelineSqlPlan.Kind.UPDATE, sql.toString(), values, "insert:" + table);
  }

  /** Append quoted column names joined by {@code ", "}. */
  private static void appendQuotedColumnList(StringBuilder sql, List<String> cols) {
    for (int i = 0; i < cols.size(); i++) {
      if (i > 0) {
        sql.append(", ");
      }
      sql.append(quoteIdent(cols.get(i)));
    }
  }

  /** Append {@code count} JDBC bind placeholders joined by {@code ", "}. */
  private static void appendBindPlaceholders(StringBuilder sql, int count) {
    for (int i = 0; i < count; i++) {
      if (i > 0) {
        sql.append(", ");
      }
      sql.append('?');
    }
  }

  /**
   * Plan UPDATE statements when updater allows update.
   *
   * <p>Each row produces {@code UPDATE table SET col=? ... WHERE key=? AND ...}. Key columns come
   * from {@code request.keyColumns} first, then the resource's persisted {@code updater.keyColumns},
   * then — when neither supplies keys — from {@code request.params} keys that map to columns
   * (params supply shared WHERE values applied to every row). SET columns are mapped
   * columns present on the row that are not keys.
   *
   * <p>Multi-table UPDATE tanks (TXN-02) emit one plan per written table in deterministic join
   * order, resolving keys per table from table-qualified key entries. A table with SET values but
   * no key entries fails closed.
   */
  public static List<PSPipelineSqlPlan> planUpdates(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    Objects.requireNonNull(request, "request");
    UpdaterStageIr updater = requirePresentUpdater(resource);
    if (!updater.isAllowUpdate()) {
      throw new PSPipelineIrException(
          "UPDATE resource does not allow update (updater.allowUpdate=false): "
              + resource.getName());
    }

    MutationInputs inputs = requireMutationInputs(resource, "update");

    KeySpec keys =
        resolveKeySpec(inputs, request, persistedUpdaterKeys(updater), "Update");
    List<Map<String, Object>> rows = mutationRows(request, "Update");

    List<PSPipelineSqlPlan> plans = new ArrayList<>();
    boolean[] emitted = new boolean[rows.size()];
    for (TableTarget target : inputs.tables()) {
      if (target.mappings.isEmpty()) {
        continue;
      }
      List<Integer> tableKeyIndexes = keys.indexesForTable(inputs.multiTable(), target);
      for (int r = 0; r < rows.size(); r++) {
        Map<String, Object> row = rows.get(r);
        List<String> setCols = new ArrayList<>();
        List<Object> setValues = new ArrayList<>();
        Map<String, Object> context = mutationConditionContext(row, inputs.mappings());
        collectUpdateSetColumns(
            resource,
            target,
            keys,
            inputs.multiTable(),
            row,
            context,
            request,
            setCols,
            setValues);
        if (setCols.isEmpty()) {
          continue;
        }
        if (tableKeyIndexes.isEmpty()) {
          throw new PSPipelineIrException(
              "Update table '" + target.table
                  + "' has no key columns for WHERE: table-qualified keyColumns required");
        }
        WhereClause where = resolveExplicitKeyWhere(row, keys, tableKeyIndexes, "Update");
        plans.add(buildUpdatePlan(target.table, setCols, setValues, where));
        emitted[r] = true;
      }
    }
    for (int r = 0; r < emitted.length; r++) {
      if (!emitted[r]) {
        throw new PSPipelineIrException(
            "Update row has no SET values (non-key mapped columns required)");
      }
    }
    return plans;
  }

  /**
   * Collect non-key mapped SET columns present on a row for one target table. Mapping conditions
   * and transforms are evaluated exactly like INSERT and QUERY projection: a false condition
   * omits the SET column, a true condition binds the transformed value.
   */
  private static void collectUpdateSetColumns(
      PipelineResourceIr resource,
      TableTarget target,
      KeySpec keys,
      boolean multiTable,
      Map<String, Object> row,
      Map<String, Object> context,
      PipelineExecuteRequest request,
      List<String> setCols,
      List<Object> setValues)
      throws PSPipelineIrException {
    for (ColumnMapping m : target.mappings) {
      if (keys.isKeyColumn(multiTable, target, m)) {
        continue;
      }
      Object written = mutationMappedValue(resource, m, row, context, request);
      if (written != null) {
        setCols.add(m.column);
        setValues.add(written);
      }
    }
  }

  /**
   * Resolve one mapping's write-direction value (MAP-03..05, #8552): evaluate the mapping
   * condition against the row context, omit the column when false (still validating a tampered
   * transform fail-closed), then resolve the row value and apply the mapping transform with the
   * same request-aware evaluator QUERY post-projection uses. Returns {@code null} when the column
   * is omitted. Null row values keep the legacy absent/null skip.
   */
  private static Object mutationMappedValue(
      PipelineResourceIr resource,
      ColumnMapping m,
      Map<String, Object> row,
      Map<String, Object> context,
      PipelineExecuteRequest request)
      throws PSPipelineIrException {
    try {
      boolean applies = PSPipelineMappingEvaluator.matchesCondition(m.entry.getCondition(), context);
      if (!applies) {
        // Fail closed on tampered transforms even for suppressed columns.
        PSPipelineMappingEvaluator.validateTransform(
            m.entry.getTransform(), m.entry.getTransformArgs());
        return null;
      }
      Object value = findValue(row, m);
      if (value == null) {
        // Validate tampered transforms even when the row omits the value.
        PSPipelineMappingEvaluator.validateTransform(
            m.entry.getTransform(), m.entry.getTransformArgs());
        return null;
      }
      return PSPipelineMappingEvaluator.applyTransform(
          m.entry.getTransform(), m.entry.getTransformArgs(), value, context, request);
    } catch (IllegalArgumentException e) {
      throw new PSPipelineIrException(
          "Invalid mapper condition/transform on resource " + resource.getName() + ": "
              + e.getMessage(),
          e);
    }
  }

  /**
   * Condition/transform context for one write-direction input row: the row itself plus case
   * variants of every row key, and per-mapping document/json/column/backend aliases bound to the
   * value resolved by {@link #findValue} (put-if-absent so real row keys win). Mirrors the QUERY
   * {@link #conditionContext} contract so mapping predicates/transforms behave the same in both
   * directions.
   */
  private static Map<String, Object> mutationConditionContext(
      Map<String, Object> row, List<ColumnMapping> mappings) {
    Map<String, Object> context = new LinkedHashMap<>();
    if (row != null) {
      context.putAll(row);
      for (Map.Entry<String, Object> e : row.entrySet()) {
        if (e.getKey() == null) {
          continue;
        }
        context.putIfAbsent(e.getKey().toLowerCase(Locale.ROOT), e.getValue());
        context.putIfAbsent(e.getKey().toUpperCase(Locale.ROOT), e.getValue());
      }
    }
    if (mappings == null) {
      return context;
    }
    for (ColumnMapping m : mappings) {
      Object value = findValue(row, m);
      String dotJoined = PSPipelineNestedJson.dotJoinedPath(m.documentField);
      String[] aliases = {
        m.jsonField,
        m.column,
        m.entry.getBackend(),
        m.documentField,
        dotJoined,
        qualifiedMappingKey(m)
      };
      for (String alias : aliases) {
        if (alias == null || alias.isBlank()) {
          continue;
        }
        String trimmed = alias.trim();
        context.putIfAbsent(trimmed, value);
        context.putIfAbsent(trimmed.toLowerCase(Locale.ROOT), value);
        context.putIfAbsent(trimmed.toUpperCase(Locale.ROOT), value);
      }
    }
    return context;
  }

  /**
   * Plan DELETE statements when updater allows delete.
   *
   * <p>WHERE is built from {@code request.keyColumns} first, then persisted
   * {@code updater.keyColumns}, then mapped columns present on each row / shared
   * {@code params}. Unrestricted deletes (empty WHERE) are rejected. Multi-table DELETE fan-out
   * emits plans in reverse join order (children before parents) with per-table keys.
   */
  public static List<PSPipelineSqlPlan> planDeletes(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    Objects.requireNonNull(request, "request");
    UpdaterStageIr updater = requirePresentUpdater(resource);
    if (!updater.isAllowDelete()) {
      throw new PSPipelineIrException(
          "UPDATE resource does not allow delete (updater.allowDelete=false): "
              + resource.getName());
    }

    MutationInputs inputs = requireMutationInputs(resource, "delete");

    KeySpec keys = resolveDeleteKeys(inputs, request, updater);
    List<Map<String, Object>> rows = mutationRows(request, "Delete");

    List<PSPipelineSqlPlan> plans = new ArrayList<>();
    boolean[] emitted = new boolean[rows.size()];
    for (int t = inputs.tables().size() - 1; t >= 0; t--) {
      TableTarget target = inputs.tables().get(t);
      if (target.mappings.isEmpty()) {
        continue;
      }
      List<Integer> tableKeyIndexes = keys.indexesForTable(inputs.multiTable(), target);
      for (int r = 0; r < rows.size(); r++) {
        WhereClause where =
            resolveDeleteWhereForTable(rows.get(r), target, keys, tableKeyIndexes);
        if (where == null) {
          continue;
        }
        plans.add(buildDeletePlan(target.table, where));
        emitted[r] = true;
      }
    }
    for (int r = 0; r < emitted.length; r++) {
      if (!emitted[r]) {
        throw new PSPipelineIrException(
            "Delete requires a non-empty WHERE (keyColumns, params, or row key values): "
                + resource.getName());
      }
    }
    return plans;
  }

  /**
   * Shared UPDATE-resource guard for mutation planners: kind must be UPDATE and a present updater
   * stage must exist. The allow-flag check stays in the caller so each operation keeps its exact
   * rejection message.
   */
  private static UpdaterStageIr requirePresentUpdater(PipelineResourceIr resource)
      throws PSPipelineIrException {
    if (!PipelineResourceIr.KIND_UPDATE.equals(resource.getKind())) {
      throw new PSPipelineIrException(
          "Resource kind is not UPDATE: " + resource.getKind() + " (" + resource.getName() + ")");
    }
    UpdaterStageIr updater =
        resource.getStages() != null ? resource.getStages().getUpdater() : null;
    if (updater == null || !updater.isPresent()) {
      throw new PSPipelineIrException(
          "UPDATE resource has no updater stage: " + resource.getName());
    }
    return updater;
  }

  /**
   * Shared backend-table + COLUMN-mapping resolution for mutation planners. Backend tanks with
   * multiple connected join-linked tables are supported (TXN-02) and ordered deterministically by
   * join attachment from the root table; each mapping is associated with its table target.
   */
  private static MutationInputs requireMutationInputs(PipelineResourceIr resource, String opLabel)
      throws PSPipelineIrException {
    BackendTankStageIr tank = requireBackendTank(resource);
    List<BackendTableRefIr> rawTables = tank.getTables();
    if (rawTables == null || rawTables.isEmpty()) {
      throw new PSPipelineIrException(
          "Pipeline SQL planner mutations require at least one backend table. Resource: "
              + resource.getName());
    }
    List<BackendJoinIr> joins = tank.getJoins() != null ? tank.getJoins() : List.of();
    validateJoinShape(rawTables, joins, tank, resource.getName());
    List<TableTarget> tables = orderedMutationTables(rawTables, joins, resource.getName());
    List<ColumnMapping> mappings = columnMappings(resource);
    if (mappings.isEmpty()) {
      throw new PSPipelineIrException(
          "UPDATE resource has no COLUMN mappings for " + opLabel + ": " + resource.getName());
    }
    boolean multiTable = tables.size() > 1;
    associateMutationMappings(tables, mappings, multiTable, resource.getName());
    return new MutationInputs(tables, mappings, multiTable);
  }

  /** Resolve mutation table targets in deterministic join-attachment order (root table first). */
  private static List<TableTarget> orderedMutationTables(
      List<BackendTableRefIr> rawTables, List<BackendJoinIr> joins, String resourceName)
      throws PSPipelineIrException {
    List<BackendTableRefIr> nonNull = nonNullBackendTables(rawTables, resourceName);
    List<TableTarget> out = new ArrayList<>();
    if (nonNull.size() == 1) {
      BackendTableRefIr only = nonNull.get(0);
      out.add(new TableTarget(tableName(only), tableAlias(only)));
      return out;
    }
    Map<String, BackendTableRefIr> byAlias = indexBackendTablesByAlias(rawTables, resourceName);
    List<ResolvedJoin> resolved = resolveJoinEdges(joins, byAlias, resourceName);
    Map<String, BackendTableRefIr> ordered =
        attachTablesInJoinOrder(byAlias, resolved, resourceName);
    for (BackendTableRefIr ref : ordered.values()) {
      out.add(new TableTarget(tableName(ref), tableAlias(ref)));
    }
    return out;
  }

  /** Non-null backend table refs; fail-closed when none remain after null filtering. */
  private static List<BackendTableRefIr> nonNullBackendTables(
      List<BackendTableRefIr> rawTables, String resourceName) throws PSPipelineIrException {
    List<BackendTableRefIr> nonNull = new ArrayList<>();
    for (BackendTableRefIr t : rawTables) {
      if (t != null) {
        nonNull.add(t);
      }
    }
    if (nonNull.isEmpty()) {
      throw new PSPipelineIrException(
          "Pipeline SQL planner mutations require at least one backend table. Resource: "
              + resourceName);
    }
    return nonNull;
  }

  /**
   * Attach every backend table to the join-ordered map by repeatedly sweeping the unresolved join
   * edges from the root table outward. Fail-closed on a disconnected graph or on tables the join
   * graph never reaches.
   */
  private static Map<String, BackendTableRefIr> attachTablesInJoinOrder(
      Map<String, BackendTableRefIr> byAlias, List<ResolvedJoin> resolved, String resourceName)
      throws PSPipelineIrException {
    BackendTableRefIr root = byAlias.values().iterator().next();
    String rootAlias = tableAlias(root);
    Map<String, BackendTableRefIr> ordered = new LinkedHashMap<>();
    Set<String> included = new LinkedHashSet<>();
    String rootKey = rootAlias.toUpperCase(Locale.ROOT);
    included.add(rootKey);
    ordered.put(rootKey, root);
    List<ResolvedJoin> remaining = new ArrayList<>(resolved);
    while (!remaining.isEmpty()) {
      if (!attachReachableJoins(remaining, byAlias, included, ordered)) {
        throw new PSPipelineIrException(
            "Disconnected join graph: cannot attach remaining join edges from root table '"
                + rootAlias
                + "' on resource: "
                + resourceName);
      }
    }
    if (included.size() != byAlias.size()) {
      throw new PSPipelineIrException(
          "Join graph does not include all backend tables on resource: " + resourceName);
    }
    return ordered;
  }

  /**
   * One attachment sweep over {@code remaining}: edges touching the included set pull their other
   * endpoint in (in edge order), and edges with both endpoints already included are dropped.
   * Returns whether any edge was consumed.
   */
  private static boolean attachReachableJoins(
      List<ResolvedJoin> remaining,
      Map<String, BackendTableRefIr> byAlias,
      Set<String> included,
      Map<String, BackendTableRefIr> ordered) {
    boolean progress = false;
    Iterator<ResolvedJoin> it = remaining.iterator();
    while (it.hasNext()) {
      ResolvedJoin j = it.next();
      String leftKey = j.leftAlias.toUpperCase(Locale.ROOT);
      String rightKey = j.rightAlias.toUpperCase(Locale.ROOT);
      boolean leftIn = included.contains(leftKey);
      boolean rightIn = included.contains(rightKey);
      if (leftIn && rightIn) {
        it.remove();
        progress = true;
        continue;
      }
      if (leftIn) {
        included.add(rightKey);
        ordered.put(rightKey, byAlias.get(rightKey));
        it.remove();
        progress = true;
      } else if (rightIn) {
        included.add(leftKey);
        ordered.put(leftKey, byAlias.get(leftKey));
        it.remove();
        progress = true;
      }
    }
    return progress;
  }

  /**
   * Associate mapper COLUMN mappings with their backend table targets. Single-table resources keep
   * legacy behavior (all mappings bind the sole table, qualifier ignored). Multi-table resources
   * require each mapping backend to be qualified with a known table alias.
   */
  private static void associateMutationMappings(
      List<TableTarget> tables,
      List<ColumnMapping> mappings,
      boolean multiTable,
      String resourceName)
      throws PSPipelineIrException {
    if (!multiTable) {
      tables.get(0).mappings.addAll(mappings);
      return;
    }
    Map<String, TableTarget> byAlias = new LinkedHashMap<>();
    for (TableTarget t : tables) {
      byAlias.put(t.aliasUpper, t);
    }
    for (ColumnMapping m : mappings) {
      if (m.tableAlias == null) {
        throw new PSPipelineIrException(
            "Multi-table UPDATE resource mappings must qualify backend columns as alias.column: "
                + resourceName);
      }
      TableTarget target = byAlias.get(m.tableAlias.toUpperCase(Locale.ROOT));
      if (target == null) {
        throw new PSPipelineIrException(
            "Mapping backend '"
                + m.entry.getBackend()
                + "' references unknown table alias '"
                + m.tableAlias
                + "' on resource: "
                + resourceName);
      }
      target.mappings.add(m);
    }
  }

  /**
   * Shared WHERE-key resolution for a mutation row over a subset of resolved key entries: one
   * ordered pass preserving key order. Fail-closed on a missing key value exactly as before.
   */
  private static WhereClause resolveExplicitKeyWhere(
      Map<String, Object> row, KeySpec keys, List<Integer> keyIndexes, String rowLabel)
      throws PSPipelineIrException {
    List<String> whereCols = new ArrayList<>();
    List<Object> whereValues = new ArrayList<>();
    for (int i : keyIndexes) {
      String keyCol = keys.orderedKeyColumns.get(i);
      ColumnMapping keyMapping = keys.orderedKeyMappings.get(i);
      String keyRef = keys.orderedKeyRefs.get(i);
      Object kv = resolveKeyValue(row, keyCol, keyMapping, keys.sharedParams, keyRef);
      if (kv == null
          && !hasKeyPresent(row, keyCol, keyMapping, keys.sharedParams, keyRef)) {
        throw new PSPipelineIrException(
            rowLabel + " row missing key column value for WHERE: " + keyCol);
      }
      whereCols.add(keyCol);
      whereValues.add(kv);
    }
    return new WhereClause(whereCols, whereValues);
  }

  /**
   * DELETE key resolution: explicit request/persisted/param keys resolve through the shared
   * key-spec core, otherwise an empty spec signals row-present WHERE resolution per row.
   */
  private static KeySpec resolveDeleteKeys(
      MutationInputs inputs, PipelineExecuteRequest request, UpdaterStageIr updater)
      throws PSPipelineIrException {
    List<String> persistedKeys = persistedUpdaterKeys(updater);
    if (hasExplicitKeys(request, persistedKeys)) {
      return resolveKeySpec(inputs, request, persistedKeys, "Delete");
    }
    return new KeySpec(
        List.of(), List.of(), List.of(), List.of(), Set.of(), Map.of());
  }

  /**
   * DELETE WHERE for one table + row: explicit table keys via the shared core, else row-present
   * mapped columns for that table. Returns {@code null} when this row carries no WHERE basis for
   * the table (caller decides whether the overall row is empty).
   */
  private static WhereClause resolveDeleteWhereForTable(
      Map<String, Object> row,
      TableTarget target,
      KeySpec keys,
      List<Integer> tableKeyIndexes)
      throws PSPipelineIrException {
    if (!keys.orderedKeyColumns.isEmpty()) {
      if (!tableKeyIndexes.isEmpty()) {
        return resolveExplicitKeyWhere(row, keys, tableKeyIndexes, "Delete");
      }
      if (hasAnyMappedColumn(target, row)) {
        throw new PSPipelineIrException(
            "Delete table '"
                + target.table
                + "' has no key columns for WHERE: table-qualified keyColumns required");
      }
      return null;
    }
    return rowPresentWhere(target, row);
  }

  /** WHERE from mapped columns present on this row for one table (legacy DELETE fallback). */
  private static WhereClause rowPresentWhere(TableTarget target, Map<String, Object> row) {
    List<String> whereCols = new ArrayList<>();
    List<Object> whereValues = new ArrayList<>();
    for (ColumnMapping m : target.mappings) {
      if (!containsKeyForMapping(row, m)) {
        continue;
      }
      whereCols.add(m.column);
      whereValues.add(findValue(row, m));
    }
    if (whereCols.isEmpty()) {
      return null;
    }
    return new WhereClause(whereCols, whereValues);
  }

  /** True when the row carries any mapped column value for the given table target. */
  private static boolean hasAnyMappedColumn(TableTarget target, Map<String, Object> row) {
    for (ColumnMapping m : target.mappings) {
      if (containsKeyForMapping(row, m)) {
        return true;
      }
    }
    return false;
  }

  /** Build one UPDATE plan from resolved SET columns/values and a WHERE clause. */
  private static PSPipelineSqlPlan buildUpdatePlan(
      String table,
      List<String> setCols,
      List<Object> setValues,
      WhereClause where) {
    StringBuilder sql = new StringBuilder("UPDATE ").append(quoteIdent(table)).append(" SET ");
    appendEqualsList(sql, setCols, ", ");
    sql.append(" WHERE ");
    appendEqualsList(sql, where.columns(), " AND ");

    List<Object> binds = new ArrayList<>(setValues.size() + where.values().size());
    binds.addAll(setValues);
    binds.addAll(where.values());
    return new PSPipelineSqlPlan(
        PSPipelineSqlPlan.Kind.UPDATE, sql.toString(), binds, "update:" + table);
  }

  /** Build one DELETE plan from an already-resolved WHERE clause. */
  private static PSPipelineSqlPlan buildDeletePlan(String table, WhereClause where) {
    StringBuilder sql =
        new StringBuilder("DELETE FROM ").append(quoteIdent(table)).append(" WHERE ");
    appendEqualsList(sql, where.columns(), " AND ");
    return new PSPipelineSqlPlan(
        PSPipelineSqlPlan.Kind.UPDATE, sql.toString(), where.values(), "delete:" + table);
  }

  /** Append {@code "col" = ?} entries joined by the given separator. */
  private static void appendEqualsList(StringBuilder sql, List<String> cols, String separator) {
    for (int i = 0; i < cols.size(); i++) {
      if (i > 0) {
        sql.append(separator);
      }
      sql.append(quoteIdent(cols.get(i))).append(" = ?");
    }
  }

  /** One backend table target for mutation fan-out, with its associated COLUMN mappings. */
  private static final class TableTarget {
    final String table;
    final String alias;
    final String aliasUpper;
    final List<ColumnMapping> mappings = new ArrayList<>();

    TableTarget(String table, String alias) {
      this.table = table;
      this.alias = alias;
      this.aliasUpper = alias.toUpperCase(Locale.ROOT);
    }
  }

  /** Backend tables + COLUMN-mapping context shared by the mutation planners. */
  private static final class MutationInputs {
    private final List<TableTarget> tables;
    private final List<ColumnMapping> mappings;
    private final boolean multiTable;

    MutationInputs(
        List<TableTarget> tables, List<ColumnMapping> mappings, boolean multiTable) {
      this.tables = tables;
      this.mappings = mappings;
      this.multiTable = multiTable;
    }

    List<TableTarget> tables() {
      return tables;
    }

    List<ColumnMapping> mappings() {
      return mappings;
    }

    boolean multiTable() {
      return multiTable;
    }
  }

  /** Resolved WHERE columns + bind values for one mutation row. */
  private static final class WhereClause {
    private final List<String> columns;
    private final List<Object> values;

    WhereClause(List<String> columns, List<Object> values) {
      this.columns = columns;
      this.values = values;
    }

    List<String> columns() {
      return columns;
    }

    List<Object> values() {
      return values;
    }
  }

  private static boolean hasExplicitKeys(
      PipelineExecuteRequest request, List<String> persistedKeys) {
    return (request.getKeyColumns() != null && !request.getKeyColumns().isEmpty())
        || (persistedKeys != null && !persistedKeys.isEmpty())
        || (request.getParams() != null && !request.getParams().isEmpty());
  }

  /**
   * Persisted updater key columns for row identity (UPD-02), never {@code null}. Empty means the
   * writer supplied no keys; execute then falls back to request-supplied keys or mapped params.
   */
  private static List<String> persistedUpdaterKeys(UpdaterStageIr updater) {
    if (updater == null) {
      return List.of();
    }
    List<String> keys = updater.getKeyColumns();
    return keys != null ? keys : List.of();
  }

  private static List<Map<String, Object>> mutationRows(
      PipelineExecuteRequest request, String label) throws PSPipelineIrException {
    List<Map<String, Object>> rows = new ArrayList<>();
    if (request.getRows() != null && !request.getRows().isEmpty()) {
      rows.addAll(request.getRows());
    } else if (request.getParams() != null && !request.getParams().isEmpty()) {
      rows.add(new LinkedHashMap<>(request.getParams()));
    } else {
      throw new PSPipelineIrException(label + " requires request.rows or request.params");
    }
    return rows;
  }

  /**
   * Resolve the ordered WHERE key columns for a mutation.
   *
   * <p>Precedence: {@code request.keyColumns} &gt; persisted updater {@code keyColumns} &gt;
   * mapped {@code request.params}. Request and persisted entries must each match a mapped column;
   * unknown entries fail closed. When none resolve, the mutation is rejected (unrestricted
   * mutation guard).
   *
   * <p>Multi-table resources (TXN-02) require table-qualified explicit keys ({@code
   * alias.column}) and resolve each key to its owning table; ambiguous bare keys/mapped params
   * fail closed.
   */
  private static KeySpec resolveKeySpec(
      MutationInputs inputs,
      PipelineExecuteRequest request,
      List<String> persistedKeys,
      String label)
      throws PSPipelineIrException {
    List<String> ordered = new ArrayList<>();
    Set<String> keyIds = new HashSet<>();
    List<ColumnMapping> keyMappings = new ArrayList<>();
    List<String> refs = new ArrayList<>();
    List<String> tableKeys = new ArrayList<>();
    Map<String, Object> shared = sharedParamsOf(request);

    if (request.getKeyColumns() != null && !request.getKeyColumns().isEmpty()) {
      collectKeyColumns(
          request.getKeyColumns(),
          inputs,
          label + " keyColumns",
          ordered,
          keyIds,
          keyMappings,
          refs,
          tableKeys,
          false);
    } else if (persistedKeys != null && !persistedKeys.isEmpty()) {
      List<String> rawPersisted = persistedKeys;
      if (!inputs.multiTable()) {
        rawPersisted = new ArrayList<>(persistedKeys.size());
        for (String key : persistedKeys) {
          rawPersisted.add(bareKeyName(key));
        }
      }
      collectKeyColumns(
          rawPersisted,
          inputs,
          label + " persisted updater keyColumns",
          ordered,
          keyIds,
          keyMappings,
          refs,
          tableKeys,
          true);
    } else {
      resolveSharedParamKeys(
          inputs, label, shared, ordered, keyIds, keyMappings, refs, tableKeys);
    }

    requireNonEmptyKeys(ordered, label);
    return new KeySpec(ordered, keyMappings, refs, tableKeys, keyIds, shared);
  }

  /** Shared params for key resolution and WHERE binds, never {@code null}. */
  private static Map<String, Object> sharedParamsOf(PipelineExecuteRequest request) {
    return request.getParams() != null ? request.getParams() : Map.of();
  }

  /**
   * Persisted updater keys (UPD-02): the configured identity used when the request supplies no
   * keys. Entries must match current mappings — fail closed on drift. Single-table stored entries
   * may be qualified (ALIAS.COLUMN, the classic-import shape) and match on the bare column name;
   * multi-table entries keep their table qualifier. Persisted keys are backend identifiers, so
   * they bind backend-column-only: a key colliding with another mapping's document/json alias
   * must resolve to its own column, never the alias owner.
   */
  private static ResolvedKeyMatch resolveKeyMatch(
      MutationInputs inputs,
      String key,
      String errorPrefix,
      boolean backendColumnsOnly)
      throws PSPipelineIrException {
    if (!inputs.multiTable()) {
      ColumnMapping match =
          backendColumnsOnly
              ? findMappingForBackendColumn(inputs.mappings(), key)
              : findMappingForParam(inputs.mappings(), key);
      if (match == null) {
        throw new PSPipelineIrException(
            errorPrefix + " entry does not match a mapped column: " + key);
      }
      return new ResolvedKeyMatch(match, null);
    }
    KeyParts parts = splitKeyParts(key);
    if (parts.qualifier == null) {
      throw new PSPipelineIrException(
          errorPrefix
              + " entry must be table-qualified as alias.column for multi-table resources: "
              + key);
    }
    List<TableTarget> targets = findTargetsForQualifier(inputs.tables(), parts.qualifier);
    if (targets.isEmpty()) {
      throw new PSPipelineIrException(
          errorPrefix + " entry does not match a mapped column: " + key);
    }
    if (targets.size() > 1) {
      throw new PSPipelineIrException(
          errorPrefix + " entry has an ambiguous table qualifier '" + parts.qualifier + "': "
              + key);
    }
    TableTarget target = targets.get(0);
    ColumnMapping match = findMappingInTarget(target, parts.column, backendColumnsOnly);
    if (match == null) {
      throw new PSPipelineIrException(
          errorPrefix + " entry does not match a mapped column: " + key);
    }
    return new ResolvedKeyMatch(match, target.aliasUpper);
  }

  /** Shared-params keys that map to columns become WHERE keys (deduped by table+column). */
  private static void resolveSharedParamKeys(
      MutationInputs inputs,
      String label,
      Map<String, Object> shared,
      List<String> ordered,
      Set<String> keyIds,
      List<ColumnMapping> keyMappings,
      List<String> refs,
      List<String> tableKeys)
      throws PSPipelineIrException {
    for (Map.Entry<String, Object> e : shared.entrySet()) {
      String paramKey = e.getKey();
      if (paramKey == null || paramKey.isBlank()) {
        continue;
      }
      ResolvedKeyMatch resolved = resolveParamKeyMatch(inputs, label, paramKey.trim());
      if (resolved == null) {
        continue;
      }
      String keyId =
          inputs.multiTable()
              ? resolved.tableKey + "." + resolved.mapping.column.toUpperCase(Locale.ROOT)
              : resolved.mapping.column.toUpperCase(Locale.ROOT);
      if (keyIds.add(keyId)) {
        ordered.add(resolved.mapping.column);
        keyMappings.add(resolved.mapping);
        refs.add(paramKey.trim());
        tableKeys.add(resolved.tableKey);
      }
    }
  }

  /** Match one shared-params key against mapped columns (multi-table ambiguity fails closed). */
  private static ResolvedKeyMatch resolveParamKeyMatch(
      MutationInputs inputs, String label, String paramKey) throws PSPipelineIrException {
    if (!inputs.multiTable()) {
      ColumnMapping match = findMappingForParam(inputs.mappings(), paramKey);
      return match != null ? new ResolvedKeyMatch(match, null) : null;
    }
    KeyParts parts = splitKeyParts(paramKey);
    if (parts.qualifier != null) {
      List<TableTarget> targets = findTargetsForQualifier(inputs.tables(), parts.qualifier);
      if (targets.size() > 1) {
        throw new PSPipelineIrException(
            label
                + " mapped param key has an ambiguous table qualifier '"
                + parts.qualifier
                + "': "
                + paramKey);
      }
      if (targets.isEmpty()) {
        return null;
      }
      TableTarget target = targets.get(0);
      ColumnMapping match = findMappingInTarget(target, parts.column, false);
      return match != null ? new ResolvedKeyMatch(match, target.aliasUpper) : null;
    }
    List<ResolvedKeyMatch> matches = new ArrayList<>();
    for (TableTarget target : inputs.tables()) {
      ColumnMapping match = findMappingForParam(target.mappings, paramKey);
      if (match != null) {
        matches.add(new ResolvedKeyMatch(match, target.aliasUpper));
      }
    }
    if (matches.isEmpty()) {
      return null;
    }
    if (matches.size() > 1) {
      throw new PSPipelineIrException(
          label
              + " mapped param key is ambiguous across tables '"
              + paramKey
              + "'; qualify as alias.column");
    }
    return matches.get(0);
  }

  /** Unrestricted-mutation guard: at least one key column must have resolved. */
  private static void requireNonEmptyKeys(List<String> ordered, String label)
      throws PSPipelineIrException {
    if (ordered.isEmpty()) {
      throw new PSPipelineIrException(
          label
              + " requires keyColumns or mapped params for WHERE (unrestricted mutation rejected): "
              + "provide request.keyColumns, persisted updater keyColumns,"
              + " or request.params matching mapped columns");
    }
  }

  /**
   * Collect validated key columns from a raw key list (request or persisted), matching each entry
   * to a mapped column case-insensitively and deduplicating. Unknown entries fail closed.
   *
   * <p>When {@code backendColumnsOnly} is set (persisted updater keys), entries match backend
   * columns only — never document/json aliases — so a persisted key colliding with another
   * mapping's alias still binds its own column. Request keys keep the full 3-namespace match.
   */
  private static void collectKeyColumns(
      List<String> rawKeys,
      MutationInputs inputs,
      String errorPrefix,
      List<String> ordered,
      Set<String> keyIds,
      List<ColumnMapping> orderedMappings,
      List<String> orderedRefs,
      List<String> orderedTableKeys,
      boolean backendColumnsOnly)
      throws PSPipelineIrException {
    for (String raw : rawKeys) {
      if (raw == null || raw.isBlank()) {
        continue;
      }
      String key = raw.trim();
      ResolvedKeyMatch resolved =
          resolveKeyMatch(inputs, key, errorPrefix, backendColumnsOnly);
      String keyId =
          inputs.multiTable()
              ? resolved.tableKey + "." + resolved.mapping.column.toUpperCase(Locale.ROOT)
              : resolved.mapping.column.toUpperCase(Locale.ROOT);
      if (keyIds.add(keyId)) {
        ordered.add(resolved.mapping.column);
        orderedMappings.add(resolved.mapping);
        orderedRefs.add(key);
        orderedTableKeys.add(resolved.tableKey);
      }
    }
  }

  /** Split a table-qualified key reference into qualifier + column (last-segment rule). */
  private static KeyParts splitKeyParts(String raw) {
    String trimmed = raw != null ? raw.trim() : "";
    int dot = trimmed.lastIndexOf('.');
    if (dot <= 0 || dot == trimmed.length() - 1) {
      return new KeyParts(null, trimmed);
    }
    String prefix = trimmed.substring(0, dot).trim();
    int prev = prefix.lastIndexOf('.');
    String qualifier = (prev >= 0 ? prefix.substring(prev + 1) : prefix).trim();
    String column = trimmed.substring(dot + 1).trim();
    return new KeyParts(qualifier.isEmpty() ? null : qualifier, column);
  }

  /** Resolve a key qualifier against table aliases first, then physical table names. */
  private static List<TableTarget> findTargetsForQualifier(
      List<TableTarget> tables, String qualifier) {
    if (qualifier == null || qualifier.isBlank()) {
      return List.of();
    }
    String q = qualifier.trim();
    List<TableTarget> byAlias = new ArrayList<>();
    for (TableTarget t : tables) {
      if (t.alias.equalsIgnoreCase(q)) {
        byAlias.add(t);
      }
    }
    if (!byAlias.isEmpty()) {
      return byAlias;
    }
    List<TableTarget> byTable = new ArrayList<>();
    for (TableTarget t : tables) {
      if (t.table.equalsIgnoreCase(q)) {
        byTable.add(t);
      }
    }
    return byTable;
  }

  /** Match a column reference inside one table target (request vs backend-only namespace). */
  private static ColumnMapping findMappingInTarget(
      TableTarget target, String columnRef, boolean backendColumnsOnly) {
    if (columnRef == null) {
      return null;
    }
    for (ColumnMapping m : target.mappings) {
      if (columnRef.equalsIgnoreCase(m.column)) {
        return m;
      }
      if (!backendColumnsOnly
          && (columnRef.equalsIgnoreCase(m.jsonField)
              || (m.documentField != null && columnRef.equalsIgnoreCase(m.documentField))
              || matchesFlatKeyIgnoreCase(columnRef, m))) {
        return m;
      }
    }
    return null;
  }

  /**
   * Backend-column-only mapping lookup for persisted updater keys. Persisted keys are backend
   * identifiers (save-time {@code requireValidKeyColumns} validates them against the
   * backend-column universe only), so they must bind the mapping that owns the column — never a
   * sibling mapping whose document/json alias happens to collide with the key. Case-insensitive,
   * mirroring the request-key matcher.
   */
  private static ColumnMapping findMappingForBackendColumn(
      List<ColumnMapping> mappings, String backendColumn) {
    if (backendColumn == null) {
      return null;
    }
    for (ColumnMapping m : mappings) {
      if (backendColumn.equalsIgnoreCase(m.column)) {
        return m;
      }
    }
    return null;
  }

  /**
   * Bare column name for persisted-key comparison: the segment after the last {@code '.'}
   * (classic-imported keys are stored qualified as {@code ALIAS.COLUMN}; native keys are usually
   * bare). Mirrors save-time {@code PipelinesAdaptor.bareColumnName} and the planner's {@code
   * parseBackendColumn} last-segment rule; never {@code null} for non-null input.
   */
  private static String bareKeyName(String backend) {
    String trimmed = backend != null ? backend.trim() : "";
    int dot = trimmed.lastIndexOf('.');
    String bare = dot >= 0 ? trimmed.substring(dot + 1).trim() : trimmed;
    return bare.isEmpty() ? trimmed : bare;
  }

  /**
   * Resolve the WHERE bind value for a key column through the key's owning mapping (the mapping
   * that supplied the column at key-resolution time). Row lookup uses the owning mapping's
   * backend column / json alias only — never a fresh 3-namespace re-resolution of the key name,
   * which can select an unrelated mapping whose document/json alias collides with the key.
   * Qualified key references try the row under {@code alias.column} first, then the owning
   * mapping's row forms, and only then shared params under the qualified ref — the row always
   * wins over shared params (pre-PR precedence; a shared entry must never retarget a mutation
   * to a different row). Shared params then fall back by the owning mapping's qualified {@code
   * alias.column} form (so a key declared by physical table name, e.g. {@code SH_PARENT.ID},
   * still resolves a value supplied under the table alias, e.g. {@code P.ID}), then by backend
   * column name, then the owning mapping's json alias.
   */
  private static Object resolveKeyValue(
      Map<String, Object> row,
      String keyCol,
      ColumnMapping keyMapping,
      Map<String, Object> sharedParams,
      String keyRef) {
    Object resolved = resolveQualifiedRef(row, keyRef);
    if (resolved != NOT_RESOLVED) {
      return resolved;
    }
    resolved = resolveMappingRowValue(row, keyMapping);
    if (resolved != NOT_RESOLVED) {
      return resolved;
    }
    resolved = resolveQualifiedRef(sharedParams, keyRef);
    if (resolved != NOT_RESOLVED) {
      return resolved;
    }
    resolved = resolveMappingQualifiedSharedParam(sharedParams, keyMapping);
    if (resolved != NOT_RESOLVED) {
      return resolved;
    }
    // Shared params (case-insensitive)
    resolved = findPresentParamIgnoreCase(sharedParams, keyCol);
    if (resolved != NOT_RESOLVED) {
      return resolved;
    }
    resolved = resolveMappingSharedParam(sharedParams, keyMapping);
    return resolved != NOT_RESOLVED ? resolved : null;
  }

  /** Qualified {@code alias.column} value from {@code map}, or {@link #NOT_RESOLVED}. */
  private static Object resolveQualifiedRef(Map<String, Object> map, String keyRef) {
    if (!hasQualifiedRef(keyRef) || !containsKeyExactOrIgnoreCase(map, keyRef)) {
      return NOT_RESOLVED;
    }
    return valueForKeyExactOrIgnoreCase(map, keyRef);
  }

  /** Row value resolved through the owning mapping, or {@link #NOT_RESOLVED}. */
  private static Object resolveMappingRowValue(
      Map<String, Object> row, ColumnMapping keyMapping) {
    if (keyMapping == null) {
      return NOT_RESOLVED;
    }
    Object fromRow = findValue(row, keyMapping);
    return fromRow != null || containsKeyForMapping(row, keyMapping) ? fromRow : NOT_RESOLVED;
  }

  /** Case-insensitive shared-param value (including present-null), or {@link #NOT_RESOLVED}. */
  private static Object findPresentParamIgnoreCase(Map<String, Object> sharedParams, String key) {
    Object value = findParamIgnoreCase(sharedParams, key);
    return value != null || containsKeyIgnoreCase(sharedParams, key) ? value : NOT_RESOLVED;
  }

  /**
   * Shared-param fallback through the owning mapping's qualified {@code alias.column} form, or
   * {@link #NOT_RESOLVED}. Mirrors the row-side qualified lookup in {@link #findValue} so a
   * physical-table-qualified key ref (e.g. {@code SH_PARENT.ID}) resolves a shared value supplied
   * under the table alias ({@code P.ID}).
   */
  private static Object resolveMappingQualifiedSharedParam(
      Map<String, Object> sharedParams, ColumnMapping keyMapping) {
    if (keyMapping == null) {
      return NOT_RESOLVED;
    }
    String qualified = qualifiedMappingKey(keyMapping);
    return qualified != null
        ? findPresentParamIgnoreCase(sharedParams, qualified)
        : NOT_RESOLVED;
  }

  /** Shared-param fallback through the owning mapping's json/nested alias, or NOT_RESOLVED. */
  private static Object resolveMappingSharedParam(
      Map<String, Object> sharedParams, ColumnMapping keyMapping) {
    if (keyMapping == null) {
      return NOT_RESOLVED;
    }
    Object byJson = findPresentParamIgnoreCase(sharedParams, keyMapping.jsonField);
    if (byJson != NOT_RESOLVED) {
      return byJson;
    }
    // Nested params (#8405): a shared params body may carry the key as a nested
    // document ({address:{city:…}}) rather than a flat leaf key.
    if (keyMapping.documentPath.size() >= 2) {
      Object nested = PSPipelineNestedJson.findNested(sharedParams, keyMapping.documentPath);
      if (nested != PSPipelineNestedJson.ABSENT) {
        return nested;
      }
    }
    return NOT_RESOLVED;
  }

  /**
   * Presence twin of {@link #resolveKeyValue(Map, String, ColumnMapping, Map, String)}: same
   * owning mapping for the row check so a colliding alias owner's row key cannot satisfy presence
   * for the wrong value.
   */
  private static boolean hasKeyPresent(
      Map<String, Object> row,
      String keyCol,
      ColumnMapping keyMapping,
      Map<String, Object> sharedParams,
      String keyRef) {
    if (hasQualifiedRef(keyRef)
        && (containsKeyExactOrIgnoreCase(row, keyRef)
            || containsKeyExactOrIgnoreCase(sharedParams, keyRef))) {
      return true;
    }
    if (keyMapping != null && containsKeyForMapping(row, keyMapping)) {
      return true;
    }
    if (containsKeyIgnoreCase(sharedParams, keyCol)) {
      return true;
    }
    String qualified = keyMapping != null ? qualifiedMappingKey(keyMapping) : null;
    if (qualified != null && containsKeyExactOrIgnoreCase(sharedParams, qualified)) {
      return true;
    }
    if (keyMapping != null && containsKeyIgnoreCase(sharedParams, keyMapping.jsonField)) {
      return true;
    }
    return keyMapping != null
        && keyMapping.documentPath.size() >= 2
        && PSPipelineNestedJson.findNested(sharedParams, keyMapping.documentPath)
            != PSPipelineNestedJson.ABSENT;
  }

  /** True when a key reference carries a {@code qualifier.column} shape. */
  private static boolean hasQualifiedRef(String keyRef) {
    if (keyRef == null) {
      return false;
    }
    int dot = keyRef.lastIndexOf('.');
    return dot > 0 && dot < keyRef.length() - 1;
  }

  private static boolean containsKeyExactOrIgnoreCase(Map<String, Object> map, String name) {
    if (map.containsKey(name)) {
      return true;
    }
    for (String k : map.keySet()) {
      if (k != null && k.equalsIgnoreCase(name)) {
        return true;
      }
    }
    return false;
  }

  private static Object valueForKeyExactOrIgnoreCase(Map<String, Object> map, String name) {
    if (map.containsKey(name)) {
      return map.get(name);
    }
    for (Map.Entry<String, Object> e : map.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(name)) {
        return e.getValue();
      }
    }
    return null;
  }

  private static boolean containsKeyForMapping(Map<String, Object> row, ColumnMapping m) {
    if (row == null) {
      return false;
    }
    if (m.documentPath.size() >= 2
        && PSPipelineNestedJson.findNested(row, m.documentPath)
            != PSPipelineNestedJson.ABSENT) {
      return true;
    }
    String qualified = qualifiedMappingKey(m);
    if (qualified != null && containsKeyExactOrIgnoreCase(row, qualified)) {
      return true;
    }
    if (row.containsKey(m.column) || row.containsKey(m.jsonField)) {
      return true;
    }
    for (String flatKey : flatRowKeys(m)) {
      if (row.containsKey(flatKey)) {
        return true;
      }
    }
    for (String k : row.keySet()) {
      if (k != null
          && (k.equalsIgnoreCase(m.column)
              || k.equalsIgnoreCase(m.jsonField)
              || matchesFlatKeyIgnoreCase(k, m))) {
        return true;
      }
    }
    return false;
  }

  private static final class KeyParts {
    final String qualifier; // nullable
    final String column;

    KeyParts(String qualifier, String column) {
      this.qualifier = qualifier;
      this.column = column;
    }
  }

  private static final class ResolvedKeyMatch {
    final ColumnMapping mapping;
    final String tableKey; // target alias upper-case for multi-table; null for single-table

    ResolvedKeyMatch(ColumnMapping mapping, String tableKey) {
      this.mapping = mapping;
      this.tableKey = tableKey;
    }
  }

  private static final class KeySpec {
    final List<String> orderedKeyColumns;
    /** Owning mapping per ordered key column (parallel to {@link #orderedKeyColumns}). */
    final List<ColumnMapping> orderedKeyMappings;
    /** Raw key reference per ordered key (may be table-qualified). */
    final List<String> orderedKeyRefs;
    /** Target alias upper-case per ordered key (null for single-table). */
    final List<String> orderedKeyTableKeys;
    final Set<String> keyIds;
    final Map<String, Object> sharedParams;

    KeySpec(
        List<String> orderedKeyColumns,
        List<ColumnMapping> orderedKeyMappings,
        List<String> orderedKeyRefs,
        List<String> orderedKeyTableKeys,
        Set<String> keyIds,
        Map<String, Object> sharedParams) {
      this.orderedKeyColumns = orderedKeyColumns;
      this.orderedKeyMappings =
          orderedKeyMappings != null ? orderedKeyMappings : List.of();
      this.orderedKeyRefs = orderedKeyRefs != null ? orderedKeyRefs : List.of();
      this.orderedKeyTableKeys =
          orderedKeyTableKeys != null ? orderedKeyTableKeys : List.of();
      this.keyIds = keyIds != null ? keyIds : Set.of();
      this.sharedParams = sharedParams != null ? sharedParams : Map.of();
    }

    /** Ordered indexes of key entries that apply to one table target. */
    List<Integer> indexesForTable(boolean multiTable, TableTarget target) {
      List<Integer> out = new ArrayList<>();
      for (int i = 0; i < orderedKeyColumns.size(); i++) {
        if (!multiTable) {
          out.add(i);
          continue;
        }
        String tableKey = i < orderedKeyTableKeys.size() ? orderedKeyTableKeys.get(i) : null;
        if (tableKey != null && tableKey.equals(target.aliasUpper)) {
          out.add(i);
        }
      }
      return out;
    }

    /** True when the mapping column is a resolved key column for the target table. */
    boolean isKeyColumn(boolean multiTable, TableTarget target, ColumnMapping m) {
      String col = m.column.toUpperCase(Locale.ROOT);
      String keyId = multiTable ? target.aliasUpper + "." + col : col;
      return keyIds.contains(keyId);
    }
  }

  /**
   * Validate the native selector SQL escape hatch (parent #1690, SEL-05). This is the single
   * source of truth shared by execution ({@link #planNativeSelect}) and the save-time authoring
   * endpoint so a persisted statement always plans: non-blank, one statement (no semicolon),
   * {@code SELECT} or {@code WITH} only, and no mutation/DDL keyword outside string literals.
   *
   * @param nativeSql candidate statement, may be {@code null}
   * @return the trimmed statement
   * @throws PSPipelineIrException when the statement is blank, multi-statement, not a query, or
   *     contains an unsafe keyword
   */
  public static String validateNativeSelectStatement(String nativeSql)
      throws PSPipelineIrException {
    if (nativeSql == null || nativeSql.isBlank()) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch requires a non-blank SELECT statement");
    }
    String trimmed = nativeSql.trim();
    if (trimmed.indexOf(';') >= 0) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch rejects multi-statement / semicolon SQL");
    }
    String upper = trimmed.toUpperCase(Locale.ROOT);
    if (!upper.startsWith("SELECT") && !upper.startsWith("WITH")) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch allows only SELECT/WITH statements (got: "
              + firstToken(trimmed)
              + ")");
    }
    // Reject obvious mutation/DDL keywords as whole words outside string literals
    // (e.g. WHERE name = 'EXEC sp' must not false-positive on EXEC inside quotes).
    String upperOutsideLiterals = stripSqlStringLiterals(trimmed).toUpperCase(Locale.ROOT);
    if (containsUnsafeNativeKeyword(upperOutsideLiterals)) {
      throw new PSPipelineIrException("Native SQL escape hatch rejected unsafe keyword in statement");
    }
    // SEL-06 token guard (parent #1690): values enter only as named :param binds converted to
    // JDBC parameters at plan time. Classic PSXPARAM tokens, ${...} interpolation, and positional
    // ? placeholders would bypass that binding path (or stay unbound), so reject them at save.
    if (upperOutsideLiterals.contains("PSXPARAM")) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch rejects PSXPARAM tokens; use named :param tokens");
    }
    if (upperOutsideLiterals.contains("${")) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch rejects ${} interpolation; use named :param tokens");
    }
    if (upperOutsideLiterals.indexOf('?') >= 0) {
      throw new PSPipelineIrException(
          "Native SQL escape hatch rejects positional ? placeholders; use named :param tokens");
    }
    return trimmed;
  }

  /** True when any unsafe native keyword appears as a whole word outside string literals. */
  private static boolean containsUnsafeNativeKeyword(String upperOutsideLiterals) {
    for (String word : UNSAFE_NATIVE_KEYWORDS) {
      if (containsWord(upperOutsideLiterals, word)) {
        return true;
      }
    }
    return false;
  }

  private static PSPipelineSqlPlan planNativeSelect(String nativeSql, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    String trimmed = validateNativeSelectStatement(nativeSql);

    List<Object> binds = new ArrayList<>();
    Map<String, Object> params =
        request.getParams() != null ? request.getParams() : Map.of();
    // SEL-06: bind :param tokens only outside single-quoted literals. A colon token inside a
    // literal (e.g. title = ':sku') is text, not a placeholder, and must not consume a bind.
    boolean[] inLiteral = sqlLiteralMask(trimmed);
    StringBuilder jdbc = new StringBuilder(trimmed.length());
    int i = 0;
    while (i < trimmed.length()) {
      if (inLiteral[i]) {
        jdbc.append(trimmed.charAt(i));
        i++;
        continue;
      }
      int segmentEnd = i;
      while (segmentEnd < trimmed.length() && !inLiteral[segmentEnd]) {
        segmentEnd++;
      }
      jdbc.append(
          replaceNamedParams(trimmed.substring(i, segmentEnd), params, binds));
      i = segmentEnd;
    }

    return new PSPipelineSqlPlan(
        PSPipelineSqlPlan.Kind.QUERY, jdbc.toString(), binds, "nativeSelect");
  }

  /** Replace named tokens in one outside-literal segment, appending binds in textual order. */
  private static String replaceNamedParams(
      String segment, Map<String, Object> params, List<Object> binds)
      throws PSPipelineIrException {
    Matcher m = NAMED_PARAM.matcher(segment);
    StringBuffer jdbc = new StringBuffer();
    while (m.find()) {
      String name = m.group(1);
      Object value = findParamIgnoreCase(params, name);
      if (value == null && !params.containsKey(name) && findParamKey(params, name) == null) {
        // allow explicit null if key present under different case handled above
        if (!containsKeyIgnoreCase(params, name)) {
          throw new PSPipelineIrException("Missing request param for native SQL placeholder :" + name);
        }
      }
      binds.add(value);
      m.appendReplacement(jdbc, "?");
    }
    m.appendTail(jdbc);
    return jdbc.toString();
  }

  /**
   * Per-character mask of single-quoted SQL literals (including the quote characters and {@code
   * ''} escapes), mirroring {@link #stripSqlStringLiterals} semantics.
   */
  private static boolean[] sqlLiteralMask(String sql) {
    boolean[] mask = new boolean[sql.length()];
    boolean inString = false;
    for (int i = 0; i < sql.length(); i++) {
      char c = sql.charAt(i);
      if (c == '\'') {
        mask[i] = true;
        if (isEscapedApostrophe(sql, i, inString)) {
          mask[i + 1] = true;
          i++;
          continue;
        }
        inString = !inString;
        continue;
      }
      mask[i] = inString;
    }
    return mask;
  }

  private static PSPipelineSqlPlan planGeneratedSelect(
      PipelineResourceIr resource, PipelineExecuteRequest request) throws PSPipelineIrException {
    BackendTankStageIr tank = requireBackendTank(resource);
    List<BackendTableRefIr> tables = requireBackendTables(tank, resource);
    List<BackendJoinIr> joins =
        tank.getJoins() != null ? tank.getJoins() : List.of();
    validateJoinShape(tables, joins, tank, resource.getName());

    List<ColumnMapping> mappings = columnMappings(resource);
    requireColumnMappings(mappings, resource);
    List<TransformFieldDependency> dependencies = collectTransformFieldDependencies(mappings);

    SelectorStageIr selector =
        resource.getStages() != null ? resource.getStages().getSelector() : null;
    boolean distinct = selector != null && selector.isUnique();
    boolean multiTable = !joins.isEmpty();

    StringBuilder sql = new StringBuilder("SELECT ");
    // Hidden transform dependency columns would change SQL DISTINCT cardinality; when they
    // exist, distinctness is applied to the final document rows in post-projection instead.
    if (distinct && dependencies.isEmpty()) {
      sql.append("DISTINCT ");
    }
    appendProjection(sql, mappings, multiTable, dependencies);

    FromClause from = appendFromClause(sql, tables, joins, multiTable, resource.getName());

    List<Object> binds = new ArrayList<>();
    Map<String, Object> params =
        request.getParams() != null ? request.getParams() : Map.of();

    boolean whereStarted =
        appendSelectorWhere(
            sql, binds, selector, mappings, params, request, resource.getName(), multiTable);
    appendDeferredJoinEquals(sql, from.deferredJoinEquals, whereStarted);

    return new PSPipelineSqlPlan(PSPipelineSqlPlan.Kind.QUERY, sql.toString(), binds, from.planLabel);
  }

  private static final class FromClause {
    final String planLabel;
    final List<QualifiedColumn> deferredJoinEquals;

    FromClause(String planLabel, List<QualifiedColumn> deferredJoinEquals) {
      this.planLabel = planLabel;
      this.deferredJoinEquals = deferredJoinEquals;
    }
  }

  private static List<BackendTableRefIr> requireBackendTables(
      BackendTankStageIr tank, PipelineResourceIr resource) throws PSPipelineIrException {
    List<BackendTableRefIr> tables = tank.getTables();
    if (tables == null || tables.isEmpty()) {
      throw new PSPipelineIrException(
          "Pipeline SQL planner requires at least one backend table. Resource: "
              + resource.getName());
    }
    return tables;
  }

  private static void validateJoinShape(
      List<BackendTableRefIr> tables,
      List<BackendJoinIr> joins,
      BackendTankStageIr tank,
      String resourceName)
      throws PSPipelineIrException {
    // Multi-table without edges, or legacy joinCount without edges → reject.
    if (tables.size() > 1 && joins.isEmpty()) {
      throw new PSPipelineIrException(JOIN_PRODUCT_LIMIT_MESSAGE + " Resource: " + resourceName);
    }
    if (joins.isEmpty() && tank.getJoinCount() > 0) {
      throw new PSPipelineIrException(JOIN_PRODUCT_LIMIT_MESSAGE + " Resource: " + resourceName);
    }
    // Single table with stray join edges is invalid.
    if (tables.size() == 1 && !joins.isEmpty()) {
      throw new PSPipelineIrException(
          "Backend tank has join edges but only one table; remove joins or add tables. Resource: "
              + resourceName);
    }
  }

  private static void requireColumnMappings(List<ColumnMapping> mappings, PipelineResourceIr resource)
      throws PSPipelineIrException {
    if (mappings.isEmpty()) {
      throw new PSPipelineIrException(
          "QUERY resource has no COLUMN mappings to project: " + resource.getName());
    }
  }

  /**
   * Hidden alias prefix for backend columns projected only to satisfy {@code field:} transform
   * operands (#8551). Post-projection strips these keys before returning document rows.
   */
  static final String TRANSFORM_FIELD_ALIAS_PREFIX = "__pf_";

  /** One hidden projection required by a mapper transform's {@code field:} operand. */
  private record TransformFieldDependency(QualifiedColumn column, String alias, String fieldName) {}

  /**
   * Collect backend columns referenced by transform {@code field:} operands that are not already
   * mapped columns, so generated SELECTs project them for in-memory transform evaluation without
   * exposing them as document fields (#8551 codex review round 1).
   */
  private static List<TransformFieldDependency> collectTransformFieldDependencies(
      List<ColumnMapping> mappings) throws PSPipelineIrException {
    if (mappings == null || mappings.isEmpty()) {
      return List.of();
    }
    Set<String> taken = new HashSet<>();
    Set<String> mappedAliases = new HashSet<>();
    for (ColumnMapping m : mappings) {
      taken.add(m.jsonField.toLowerCase(Locale.ROOT));
      addMappingAliases(mappedAliases, m);
    }
    Map<String, TransformFieldDependency> byKey = new LinkedHashMap<>();
    for (ColumnMapping m : mappings) {
      collectMappingFieldDependencies(m, mappedAliases, taken, byKey);
    }
    return new ArrayList<>(byKey.values());
  }

  /** Collect hidden field dependencies referenced by one mapping's transform arguments. */
  private static void collectMappingFieldDependencies(
      ColumnMapping m,
      Set<String> mappedAliases,
      Set<String> taken,
      Map<String, TransformFieldDependency> byKey)
      throws PSPipelineIrException {
    if (m.entry == null || m.entry.getTransformArgs() == null) {
      return;
    }
    for (String arg : m.entry.getTransformArgs()) {
      String field = transformFieldOperand(arg);
      // A field: operand may name an existing mapping alias (document field, JSON field, bare
      // column, qualified backend) — that mapping already projects the value and the
      // post-projection context binds the alias, so no hidden column is needed.
      if (field == null || mappedAliases.contains(field.toLowerCase(Locale.ROOT))) {
        continue;
      }
      QualifiedColumn qc = parseBackendColumn(field);
      String key = backendColumnKey(qc);
      if (byKey.containsKey(key)) {
        continue;
      }
      String alias = uniqueDependencyAlias(qc, taken);
      byKey.put(key, new TransformFieldDependency(qc, alias, field));
    }
  }

  /** Lower-case dedupe key for a hidden dependency backend column ({@code alias.column}). */
  private static String backendColumnKey(QualifiedColumn qc) {
    return (qc.tableAlias != null ? qc.tableAlias.toLowerCase(Locale.ROOT) + "." : "")
        + qc.column.toLowerCase(Locale.ROOT);
  }

  /** Allocate a collision-free hidden projection alias and reserve it in {@code taken}. */
  private static String uniqueDependencyAlias(QualifiedColumn qc, Set<String> taken) {
    String base =
        TRANSFORM_FIELD_ALIAS_PREFIX
            + (qc.tableAlias != null ? qc.tableAlias.toLowerCase(Locale.ROOT) + "_" : "")
            + qc.column.toLowerCase(Locale.ROOT);
    String alias = base;
    int suffix = 2;
    while (taken.contains(alias.toLowerCase(Locale.ROOT))) {
      alias = base + "_" + suffix++;
    }
    taken.add(alias.toLowerCase(Locale.ROOT));
    return alias;
  }

  /** Record every alias that resolves an existing mapping in the post-projection context. */
  private static void addMappingAliases(Set<String> aliases, ColumnMapping m) {
    String dotJoined = PSPipelineNestedJson.dotJoinedPath(m.documentField);
    for (String alias : new String[] {m.jsonField, m.column, m.entry.getBackend(), m.documentField, dotJoined}) {
      if (alias != null && !alias.isBlank()) {
        aliases.add(alias.trim().toLowerCase(Locale.ROOT));
      }
    }
  }

  /** Extract the field name from a {@code field:NAME} transform argument token, else null. */
  private static String transformFieldOperand(String arg) {
    if (arg == null) {
      return null;
    }
    String token = arg.trim();
    if (token.length() > 6 && token.regionMatches(true, 0, "field:", 0, 6)) {
      String field = token.substring(6).trim();
      return field.isEmpty() ? null : field;
    }
    return null;
  }

  private static void appendProjection(
      StringBuilder sql,
      List<ColumnMapping> mappings,
      boolean multiTable,
      List<TransformFieldDependency> dependencies)
      throws PSPipelineIrException {
    boolean first = true;
    for (ColumnMapping m : mappings) {
      if (!first) {
        sql.append(", ");
      }
      first = false;
      sql.append(columnSql(m, multiTable)).append(" AS ").append(quoteIdent(m.jsonField));
    }
    for (TransformFieldDependency dep : dependencies) {
      if (!first) {
        sql.append(", ");
      }
      first = false;
      String colSql =
          multiTable && dep.column().tableAlias != null
              ? qualifiedColumnSql(dep.column())
              : quoteIdent(dep.column().column);
      sql.append(colSql).append(" AS ").append(quoteIdent(dep.alias()));
    }
  }

  private static FromClause appendFromClause(
      StringBuilder sql,
      List<BackendTableRefIr> tables,
      List<BackendJoinIr> joins,
      boolean multiTable,
      String resourceName)
      throws PSPipelineIrException {
    if (!multiTable) {
      String table = tableName(tables.get(0));
      sql.append(" FROM ").append(quoteIdent(table));
      return new FromClause("generatedSelect:" + table, List.of());
    }
    List<QualifiedColumn> deferredJoinEquals = appendMultiTableFrom(sql, tables, joins, resourceName);
    String planLabel = "generatedSelect:join:" + tables.size() + "t/" + joins.size() + "j";
    return new FromClause(planLabel, deferredJoinEquals);
  }

  private static boolean appendSelectorWhere(
      StringBuilder sql,
      List<Object> binds,
      SelectorStageIr selector,
      List<ColumnMapping> mappings,
      Map<String, Object> params,
      PipelineExecuteRequest request,
      String resourceName,
      boolean multiTable)
      throws PSPipelineIrException {
    List<WhereClauseIr> irClauses =
        selector != null && selector.getWhereClauses() != null
            ? selector.getWhereClauses()
            : List.of();
    if (selector != null && PSPipelineFilterGroup.isPresent(selector.getFilterGroup())) {
      return appendWhereFromFilterGroup(
          sql, binds, selector.getFilterGroup(), request, resourceName, multiTable);
    }
    if (!irClauses.isEmpty()) {
      return appendWhereFromIr(sql, binds, irClauses, request, resourceName, multiTable);
    }
    if (!params.isEmpty()) {
      return appendWhereFromRequestParams(sql, binds, mappings, params, multiTable);
    }
    return false;
  }

  /**
   * Emit {@code FROM t0 a0 JOIN t1 a1 ON ...} for a connected join graph. Returns equality
   * predicates for join edges that connect already-included tables (cycles), to fold into WHERE.
   */
  private static List<QualifiedColumn> appendMultiTableFrom(
      StringBuilder sql,
      List<BackendTableRefIr> tables,
      List<BackendJoinIr> joins,
      String resourceName)
      throws PSPipelineIrException {
    Map<String, BackendTableRefIr> byAlias = indexBackendTablesByAlias(tables, resourceName);
    List<ResolvedJoin> resolved = resolveJoinEdges(joins, byAlias, resourceName);

    // Root = first table in tank order.
    BackendTableRefIr root = byAlias.values().iterator().next();
    String rootAlias = tableAlias(root);
    sql.append(" FROM ");
    appendTableRef(sql, root);

    Set<String> included = new LinkedHashSet<>();
    included.add(rootAlias.toUpperCase(Locale.ROOT));

    List<ResolvedJoin> remaining = new ArrayList<>(resolved);
    List<ResolvedJoin> deferred = new ArrayList<>();
    attachRemainingJoins(sql, byAlias, rootAlias, resourceName, included, remaining, deferred);

    if (included.size() != byAlias.size()) {
      throw new PSPipelineIrException(
          "Join graph does not include all backend tables on resource: " + resourceName);
    }

    // Cycle edges (both tables already in FROM): fold into WHERE as equality pairs.
    return deferredJoinPairs(deferred);
  }

  /** Index backend tables by upper-case alias, rejecting duplicates (exact messages). */
  private static Map<String, BackendTableRefIr> indexBackendTablesByAlias(
      List<BackendTableRefIr> tables, String resourceName) throws PSPipelineIrException {
    Map<String, BackendTableRefIr> byAlias = new LinkedHashMap<>();
    for (BackendTableRefIr t : tables) {
      if (t == null) {
        continue;
      }
      String alias = tableAlias(t);
      String key = alias.toUpperCase(Locale.ROOT);
      if (byAlias.containsKey(key)) {
        throw new PSPipelineIrException(
            "Duplicate backend table alias '" + alias + "' on resource: " + resourceName);
      }
      byAlias.put(key, t);
    }
    if (byAlias.isEmpty()) {
      throw new PSPipelineIrException(
          "Pipeline SQL planner requires at least one backend table. Resource: " + resourceName);
    }
    return byAlias;
  }

  /** Resolve every non-null join edge, rejecting translator edges (exact messages). */
  private static List<ResolvedJoin> resolveJoinEdges(
      List<BackendJoinIr> joins, Map<String, BackendTableRefIr> byAlias, String resourceName)
      throws PSPipelineIrException {
    List<ResolvedJoin> resolved = new ArrayList<>();
    for (BackendJoinIr edge : joins) {
      if (edge == null) {
        continue;
      }
      if (edge.isTranslatorPresent()) {
        throw new PSPipelineIrException(
            JOIN_TRANSLATOR_LIMIT_MESSAGE + " Resource: " + resourceName);
      }
      resolved.add(resolveJoin(edge, byAlias, resourceName));
    }
    if (resolved.isEmpty()) {
      throw new PSPipelineIrException(
          JOIN_PRODUCT_LIMIT_MESSAGE + " Resource: " + resourceName);
    }
    return resolved;
  }

  /** Attach edges pass by pass until none remain; fail when a pass makes no progress. */
  private static void attachRemainingJoins(
      StringBuilder sql,
      Map<String, BackendTableRefIr> byAlias,
      String rootAlias,
      String resourceName,
      Set<String> included,
      List<ResolvedJoin> remaining,
      List<ResolvedJoin> deferred)
      throws PSPipelineIrException {
    while (!remaining.isEmpty()) {
      boolean progress = attachOneJoinPass(sql, byAlias, included, remaining, deferred);
      if (!progress) {
        throw new PSPipelineIrException(
            "Disconnected join graph: cannot attach remaining join edges from root table '"
                + rootAlias
                + "' on resource: "
                + resourceName);
      }
    }
  }

  /**
   * One pass over the remaining edges in order. Edges handled this pass are removed from {@code
   * remaining}; tables introduced take effect immediately for later edges in the same pass.
   */
  private static boolean attachOneJoinPass(
      StringBuilder sql,
      Map<String, BackendTableRefIr> byAlias,
      Set<String> included,
      List<ResolvedJoin> remaining,
      List<ResolvedJoin> deferred)
      throws PSPipelineIrException {
    boolean progress = false;
    Iterator<ResolvedJoin> it = remaining.iterator();
    while (it.hasNext()) {
      ResolvedJoin j = it.next();
      if (tryAttachJoinEdge(sql, j, byAlias, included, deferred)) {
        it.remove();
        progress = true;
      }
    }
    return progress;
  }

  /**
   * Attach one edge when exactly one endpoint is new (ANSI JOIN), or defer it when both endpoints
   * are already included (cycle edge). Returns false when neither endpoint is included yet.
   */
  private static boolean tryAttachJoinEdge(
      StringBuilder sql,
      ResolvedJoin j,
      Map<String, BackendTableRefIr> byAlias,
      Set<String> included,
      List<ResolvedJoin> deferred)
      throws PSPipelineIrException {
    String leftKey = j.leftAlias.toUpperCase(Locale.ROOT);
    String rightKey = j.rightAlias.toUpperCase(Locale.ROOT);
    boolean leftIn = included.contains(leftKey);
    boolean rightIn = included.contains(rightKey);
    if (leftIn && rightIn) {
      deferred.add(j);
      return true;
    }
    if (leftIn) {
      appendAnsiJoin(sql, j.joinType, byAlias.get(rightKey), j);
      included.add(rightKey);
      return true;
    }
    if (rightIn) {
      // Introduce left table; flip outer-join direction to preserve semantics.
      String flipped = flipJoinType(j.joinType);
      ResolvedJoin flippedJoin =
          new ResolvedJoin(flipped, j.rightAlias, j.rightColumn, j.leftAlias, j.leftColumn);
      appendAnsiJoin(sql, flipped, byAlias.get(leftKey), flippedJoin);
      included.add(leftKey);
      return true;
    }
    return false;
  }

  /** Flatten deferred cycle edges into ordered left/right qualified-column pairs. */
  private static List<QualifiedColumn> deferredJoinPairs(List<ResolvedJoin> deferred) {
    List<QualifiedColumn> deferredMarker = new ArrayList<>();
    for (ResolvedJoin d : deferred) {
      deferredMarker.add(new QualifiedColumn(d.leftAlias, d.leftColumn));
      deferredMarker.add(new QualifiedColumn(d.rightAlias, d.rightColumn));
    }
    return deferredMarker;
  }

  private static void appendDeferredJoinEquals(
      StringBuilder sql, List<QualifiedColumn> deferredPairs, boolean whereAlreadyStarted) {
    if (deferredPairs == null || deferredPairs.isEmpty()) {
      return;
    }
    // pairs: (left0, right0, left1, right1, ...)
    List<String> parts = new ArrayList<>();
    for (int i = 0; i + 1 < deferredPairs.size(); i += 2) {
      QualifiedColumn left = deferredPairs.get(i);
      QualifiedColumn right = deferredPairs.get(i + 1);
      parts.add(qualifiedColumnSql(left) + " = " + qualifiedColumnSql(right));
    }
    if (parts.isEmpty()) {
      return;
    }
    if (whereAlreadyStarted) {
      sql.append(" AND ");
    } else {
      sql.append(" WHERE ");
    }
    sql.append(String.join(" AND ", parts));
  }

  private static ResolvedJoin resolveJoin(
      BackendJoinIr edge, Map<String, BackendTableRefIr> byAlias, String resourceName)
      throws PSPipelineIrException {
    QualifiedColumn left = parseBackendColumn(edge.getLeft() != null ? edge.getLeft() : "");
    QualifiedColumn right = parseBackendColumn(edge.getRight() != null ? edge.getRight() : "");
    if (left.tableAlias == null || right.tableAlias == null) {
      throw new PSPipelineIrException(
          "Join edge columns must be qualified as alias.column on resource: " + resourceName);
    }
    String leftKey = left.tableAlias.toUpperCase(Locale.ROOT);
    String rightKey = right.tableAlias.toUpperCase(Locale.ROOT);
    if (!byAlias.containsKey(leftKey) || !byAlias.containsKey(rightKey)) {
      throw new PSPipelineIrException(
          "Join edge references unknown table alias (left="
              + left.tableAlias
              + ", right="
              + right.tableAlias
              + ") on resource: "
              + resourceName);
    }
    if (leftKey.equals(rightKey)) {
      throw new PSPipelineIrException(
          "Join edge cannot join a table to itself on resource: " + resourceName);
    }
    String type = normalizeJoinType(edge.getJoinType());
    return new ResolvedJoin(type, left.tableAlias, left.column, right.tableAlias, right.column);
  }

  private static String normalizeJoinType(String raw) throws PSPipelineIrException {
    if (raw == null || raw.isBlank()) {
      return BackendJoinIr.TYPE_INNER;
    }
    // Accept classic-style names too (see JOIN_TYPE_ALIASES).
    String canonical = JOIN_TYPE_ALIASES.get(raw.trim().toUpperCase(Locale.ROOT));
    if (canonical == null) {
      throw new PSPipelineIrException("Unsupported join type: " + raw);
    }
    return canonical;
  }

  private static String flipJoinType(String type) {
    if (BackendJoinIr.TYPE_LEFT.equals(type)) {
      return BackendJoinIr.TYPE_RIGHT;
    }
    if (BackendJoinIr.TYPE_RIGHT.equals(type)) {
      return BackendJoinIr.TYPE_LEFT;
    }
    return type; // INNER / FULL are symmetric
  }

  private static void appendAnsiJoin(
      StringBuilder sql, String joinType, BackendTableRefIr newTable, ResolvedJoin on)
      throws PSPipelineIrException {
    if (newTable == null) {
      throw new PSPipelineIrException("Join introduces unknown table");
    }
    sql.append(' ').append(ansiJoinKeyword(joinType)).append(' ');
    appendTableRef(sql, newTable);
    sql.append(" ON ")
        .append(quoteIdent(on.leftAlias))
        .append('.')
        .append(quoteIdent(on.leftColumn))
        .append(" = ")
        .append(quoteIdent(on.rightAlias))
        .append('.')
        .append(quoteIdent(on.rightColumn));
  }

  private static String ansiJoinKeyword(String joinType) throws PSPipelineIrException {
    return switch (joinType) {
      case BackendJoinIr.TYPE_INNER -> "INNER JOIN";
      case BackendJoinIr.TYPE_LEFT -> "LEFT OUTER JOIN";
      case BackendJoinIr.TYPE_RIGHT -> "RIGHT OUTER JOIN";
      case BackendJoinIr.TYPE_FULL -> "FULL OUTER JOIN";
      default -> throw new PSPipelineIrException("Unsupported join type: " + joinType);
    };
  }

  private static void appendTableRef(StringBuilder sql, BackendTableRefIr t)
      throws PSPipelineIrException {
    String table = tableName(t);
    String alias = tableAlias(t);
    sql.append(quoteIdent(table)).append(' ').append(quoteIdent(alias));
  }

  private static String tableName(BackendTableRefIr t) throws PSPipelineIrException {
    String table = t.getTable();
    if (table == null || table.isBlank()) {
      table = t.getAlias();
    }
    return requireSafeIdent(table, "table");
  }

  private static String tableAlias(BackendTableRefIr t) throws PSPipelineIrException {
    String alias = t.getAlias();
    if (alias == null || alias.isBlank()) {
      alias = t.getTable();
    }
    return requireSafeIdent(alias, "table alias");
  }

  private static final class ResolvedJoin {
    final String joinType;
    final String leftAlias;
    final String leftColumn;
    final String rightAlias;
    final String rightColumn;

    ResolvedJoin(
        String joinType,
        String leftAlias,
        String leftColumn,
        String rightAlias,
        String rightColumn) {
      this.joinType = joinType;
      this.leftAlias = leftAlias;
      this.leftColumn = leftColumn;
      this.rightAlias = rightAlias;
      this.rightColumn = rightColumn;
    }
  }

  private static final class QualifiedColumn {
    final String tableAlias; // nullable
    final String column;

    QualifiedColumn(String tableAlias, String column) {
      this.tableAlias = tableAlias;
      this.column = column;
    }
  }

  /**
   * Build parenthesized WHERE from a nested filter group (AND/OR trees).
   *
   * @return true when a WHERE clause was appended
   */
  private static boolean appendWhereFromFilterGroup(
      StringBuilder sql,
      List<Object> binds,
      FilterGroupIr group,
      PipelineExecuteRequest request,
      String resourceName,
      boolean multiTable)
      throws PSPipelineIrException {
    PSPipelineFilterGroup.validate(group);
    PredicateFrag frag = compileFilterNode(group, request, resourceName, multiTable);
    if (frag == null || frag.sql == null || frag.sql.isBlank()) {
      return false;
    }
    sql.append(" WHERE ").append(frag.sql);
    binds.addAll(frag.binds);
    return true;
  }

  private static PredicateFrag compileFilterNode(
      FilterGroupIr node,
      PipelineExecuteRequest request,
      String resourceName,
      boolean multiTable)
      throws PSPipelineIrException {
    if (node == null) {
      return null;
    }
    if (node.isPredicate()) {
      return compileWherePredicate(node.toWhereClause(), request, resourceName, multiTable);
    }
    List<String> parts = new ArrayList<>();
    List<Object> allBinds = new ArrayList<>();
    String joiner = node.normalizedOp();
    if (node.getChildren() != null) {
      for (FilterGroupIr child : node.getChildren()) {
        PredicateFrag frag = compileFilterNode(child, request, resourceName, multiTable);
        if (frag == null) {
          continue;
        }
        parts.add(frag.sql);
        allBinds.addAll(frag.binds);
      }
    }
    if (parts.isEmpty()) {
      return null;
    }
    if (parts.size() == 1) {
      return new PredicateFrag(parts.get(0), allBinds, joiner);
    }
    String joined = "(" + String.join(" " + joiner + " ", parts) + ")";
    return new PredicateFrag(joined, allBinds, joiner);
  }

  /**
   * Build WHERE from selector where-clause IR (classic import / native IR). Values are always JDBC
   * binds; identifiers are validated.
   *
   * @return true when a WHERE clause was appended
   */
  private static boolean appendWhereFromIr(
      StringBuilder sql,
      List<Object> binds,
      List<WhereClauseIr> clauses,
      PipelineExecuteRequest request,
      String resourceName,
      boolean multiTable)
      throws PSPipelineIrException {
    List<String> parts = new ArrayList<>();
    // Connector after each emitted part (classic: boolean on a clause joins it to the next).
    List<String> trailingConnectors = new ArrayList<>();
    for (WhereClauseIr clause : clauses) {
      if (clause == null) {
        continue;
      }
      PredicateFrag frag = compileWherePredicate(clause, request, resourceName, multiTable);
      if (frag == null) {
        // omitWhenNull skipped this predicate — do not consume its boolean either
        continue;
      }
      parts.add(frag.sql);
      binds.addAll(frag.binds);
      trailingConnectors.add(frag.booleanOpAfter);
    }
    if (parts.isEmpty()) {
      return false;
    }
    sql.append(" WHERE ");
    for (int i = 0; i < parts.size(); i++) {
      if (i > 0) {
        // Use the previous clause's boolean as the join to this clause
        sql.append(' ').append(trailingConnectors.get(i - 1)).append(' ');
      }
      sql.append(parts.get(i));
    }
    return true;
  }

  /**
   * @return null when predicate should be omitted (omitWhenNull + missing/null param)
   */
  private static PredicateFrag compileWherePredicate(
      WhereClauseIr clause,
      PipelineExecuteRequest request,
      String resourceName,
      boolean multiTable)
      throws PSPipelineIrException {
    String op = requireClauseOperator(clause, resourceName);
    LeftOperand left = leftOperand(clause, multiTable, resourceName);
    String bool = normalizedBooleanOp(clause, resourceName);

    if (UNARY_OPS.contains(op)) {
      return new PredicateFrag(left.sql() + " " + op, left.binds(), bool);
    }

    boolean collectionOp = PSPipelineValueCoercion.isCollectionOperator(op);
    requireSupportedOperator(clause.getOperator(), collectionOp, resourceName);

    // SQL uses <> for inequality
    String sqlOp = "!=".equals(op) ? "<>" : op;

    String rightKind = predicateRightKind(clause);
    PredicateFrag columnFrag =
        compileColumnRightPredicate(
            clause, rightKind, collectionOp, sqlOp, left.sql(), bool, multiTable, resourceName);
    if (columnFrag != null) {
      return withLeftBinds(columnFrag, left.binds());
    }
    if (WhereClauseIr.KIND_COLLECTION.equals(rightKind)
        && !collectionOp) {
      throw new PSPipelineIrException(
          "Where-clause IR COLLECTION right side requires IN or NOT IN on resource: "
              + resourceName);
    }
    if (isBindableValueKind(rightKind)) {
      return withLeftBinds(
          compileBindablePredicate(
              clause, request, rightKind, collectionOp, sqlOp, left.sql(), bool, resourceName),
          left.binds());
    }
    throw new PSPipelineIrException(
        "Where-clause IR right side kind not executable ("
            + rightKind
            + ") on resource: "
            + resourceName
            + " — use nativeStatement for OTHER kinds");
  }

  private static String requireClauseOperator(WhereClauseIr clause, String resourceName)
      throws PSPipelineIrException {
    String opRaw = clause.getOperator();
    if (opRaw == null || opRaw.isBlank()) {
      throw new PSPipelineIrException(
          "Where-clause IR missing operator on resource: " + resourceName);
    }
    return normalizeOperator(opRaw);
  }

  /** Compiled predicate left operand with any leading JDBC binds (function literal arguments). */
  private record LeftOperand(String sql, List<Object> binds) {}

  /** Prepend left-operand binds ahead of a predicate's right-hand binds. */
  private static PredicateFrag withLeftBinds(PredicateFrag frag, List<Object> leftBinds) {
    if (frag == null || leftBinds == null || leftBinds.isEmpty()) {
      return frag;
    }
    List<Object> combined = new ArrayList<>(leftBinds.size() + frag.binds.size());
    combined.addAll(leftBinds);
    combined.addAll(frag.binds);
    return new PredicateFrag(frag.sql, combined, frag.booleanOpAfter);
  }

  /**
   * Compile the predicate left operand: a backend column, or an allow-listed SQL function
   * expression over a column (SEL-07/FN-01). The function name comes from the allow-list, the
   * column is quoted through {@link #backendColumnSql}, and literal arguments are bound as JDBC
   * parameters by {@link PSPipelineFunctionCatalog#toSql(SqlFunctionCall, String, List)}, so no
   * raw authored text reaches SQL.
   */
  private static LeftOperand leftOperand(
      WhereClauseIr clause, boolean multiTable, String resourceName)
      throws PSPipelineIrException {
    String leftKind =
        clause.getLeftKind() != null
            ? clause.getLeftKind().trim().toUpperCase(Locale.ROOT)
            : "";
    if (WhereClauseIr.KIND_COLUMN.equals(leftKind)) {
      return new LeftOperand(
          backendColumnSql(clause.getLeft() != null ? clause.getLeft() : "", multiTable),
          List.of());
    }
    if (WhereClauseIr.KIND_FUNCTION.equals(leftKind)) {
      PSPipelineFunctionCatalog.SqlFunctionCall call;
      try {
        call = PSPipelineFunctionCatalog.parseExpression(clause.getLeft());
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Where-clause SQL function is invalid on resource: "
                + resourceName
                + ": "
                + e.getMessage(),
            e);
      }
      List<Object> binds = new ArrayList<>();
      String sql =
          PSPipelineFunctionCatalog.toSql(
              call, backendColumnSql(call.column(), multiTable), binds);
      return new LeftOperand(sql, binds);
    }
    throw new PSPipelineIrException(
        "Where-clause IR left side must be COLUMN or FUNCTION (got "
            + clause.getLeftKind()
            + ") on resource: "
            + resourceName
            + " — use nativeStatement for non-column predicates");
  }

  private static String normalizedBooleanOp(WhereClauseIr clause, String resourceName)
      throws PSPipelineIrException {
    String bool =
        clause.getBooleanOp() != null && !clause.getBooleanOp().isBlank()
            ? clause.getBooleanOp().trim().toUpperCase(Locale.ROOT)
            : WhereClauseIr.BOOL_AND;
    if (!WhereClauseIr.BOOL_AND.equals(bool) && !WhereClauseIr.BOOL_OR.equals(bool)) {
      throw new PSPipelineIrException(
          "Where-clause IR booleanOp must be AND or OR (got " + bool + "): " + resourceName);
    }
    return bool;
  }

  private static void requireSupportedOperator(
      String opRaw, boolean collectionOp, String resourceName) throws PSPipelineIrException {
    String normalized = normalizeOperator(opRaw);
    if (!collectionOp && !BINARY_OPS.contains(normalized)) {
      throw new PSPipelineIrException(
          "Where-clause IR operator not supported by generated planner: "
              + opRaw
              + " on resource: "
              + resourceName
              + " (supported: =, <>, !=, <, <=, >, >=, LIKE, NOT LIKE, IN, NOT IN, IS NULL,"
              + " IS NOT NULL)");
    }
  }

  private static String predicateRightKind(WhereClauseIr clause) {
    return clause.getRightKind() != null
        ? clause.getRightKind().trim().toUpperCase(Locale.ROOT)
        : WhereClauseIr.KIND_OTHER;
  }

  private static PredicateFrag compileColumnRightPredicate(
      WhereClauseIr clause,
      String rightKind,
      boolean collectionOp,
      String sqlOp,
      String leftSql,
      String bool,
      boolean multiTable,
      String resourceName)
      throws PSPipelineIrException {
    if (!WhereClauseIr.KIND_COLUMN.equals(rightKind)) {
      return null;
    }
    if (collectionOp) {
      throw new PSPipelineIrException(
          "Where-clause IR IN/NOT IN cannot use a COLUMN right side on resource: "
              + resourceName);
    }
    String rightSql =
        backendColumnSql(clause.getRight() != null ? clause.getRight() : "", multiTable);
    return new PredicateFrag(leftSql + " " + sqlOp + " " + rightSql, List.of(), bool);
  }

  /**
   * PARAM / LITERAL / USER_CONTEXT / HEADER / COOKIE / CMS_ITEM_STATUS / COLLECTION operands:
   * resolve the trusted operand and bind every element as a JDBC parameter — values are never
   * concatenated into SQL text (#8351). Typed literals coerce via {@code valueType}.
   *
   * @return null when omitWhenNull skipped a missing operand
   */
  private static PredicateFrag compileBindablePredicate(
      WhereClauseIr clause,
      PipelineExecuteRequest request,
      String rightKind,
      boolean collectionOp,
      String sqlOp,
      String leftSql,
      String bool,
      String resourceName)
      throws PSPipelineIrException {
    boolean hasDeclaredValues =
        WhereClauseIr.KIND_COLLECTION.equals(rightKind)
            && clause.getRightValues() != null
            && !clause.getRightValues().isEmpty();
    if ((clause.getRight() == null || clause.getRight().isBlank())
        && !WhereClauseIr.KIND_LITERAL.equals(rightKind)
        && !hasDeclaredValues) {
      throw new PSPipelineIrException(
          "Where-clause IR "
              + rightKind
              + " right side missing name on resource: "
              + resourceName);
    }
    // Blank LITERAL + omitWhenNull skips the predicate before coercion (#8351 agy round 3):
    // a blank NUMBER/DATE literal would otherwise fail coercion instead of being omitted,
    // mirroring the in-memory evaluator. Blank without omit keeps the legacy bind.
    if (WhereClauseIr.KIND_LITERAL.equals(rightKind)
        && clause.isOmitWhenNull()
        && (clause.getRight() == null || clause.getRight().isBlank())) {
      return null;
    }
    List<Object> values = PSPipelineValueCoercion.resolveValues(clause, request);
    if (values.isEmpty()) {
      if (clause.isOmitWhenNull()) {
        return null;
      }
      throw new PSPipelineIrException(
          "Missing value for where-clause IR "
              + rightKind
              + " placeholder: "
              + clause.getRight()
              + " (resource: "
              + resourceName
              + ")");
    }
    if (collectionOp) {
      String placeholders = String.join(", ", values.stream().map(v -> "?").toList());
      return new PredicateFrag(
          leftSql + " " + sqlOp + " (" + placeholders + ")", values, bool);
    }
    return new PredicateFrag(leftSql + " " + sqlOp + " ?", List.of(values.get(0)), bool);
  }

  private static boolean isBindableValueKind(String rightKind) {
    return WhereClauseIr.KIND_PARAM.equals(rightKind)
        || WhereClauseIr.KIND_LITERAL.equals(rightKind)
        || WhereClauseIr.KIND_USER_CONTEXT.equals(rightKind)
        || WhereClauseIr.KIND_HEADER.equals(rightKind)
        || WhereClauseIr.KIND_COOKIE.equals(rightKind)
        || WhereClauseIr.KIND_CMS_ITEM_STATUS.equals(rightKind)
        || WhereClauseIr.KIND_COLLECTION.equals(rightKind);
  }

  private static String normalizeOperator(String opRaw) {
    String t = opRaw.trim().replaceAll("\\s+", " ");
    String upper = t.toUpperCase(Locale.ROOT);
    // Preserve symbolic ops; upper-case word ops
    if ("!=".equals(t) || "<>".equals(t) || "=".equals(t) || "<".equals(t) || ">".equals(t)
        || "<=".equals(t) || ">=".equals(t)) {
      return t;
    }
    return upper;
  }

  /**
   * @return true when a WHERE clause was appended
   */
  private static boolean appendWhereFromRequestParams(
      StringBuilder sql,
      List<Object> binds,
      List<ColumnMapping> mappings,
      Map<String, Object> params,
      boolean multiTable) {
    List<String> whereParts = new ArrayList<>();
    // Deduplicate by mapped column so case variants of the same param (TYPE vs type) do not
    // produce duplicate WHERE "TYPE" = ? AND "TYPE" = ? with conflicting binds.
    Set<String> usedColumns = new HashSet<>();
    for (Map.Entry<String, Object> e : params.entrySet()) {
      ColumnMapping match = findMappingForParam(mappings, e.getKey());
      if (match == null) {
        // Unknown params are ignored for generated WHERE (hooks may use them); only mapped cols
        // become filters.
        continue;
      }
      String colKey =
          (match.tableAlias != null ? match.tableAlias + "." : "")
              + match.column.toUpperCase(Locale.ROOT);
      if (!usedColumns.add(colKey)) {
        continue;
      }
      whereParts.add(columnSql(match, multiTable) + " = ?");
      binds.add(e.getValue());
    }
    if (whereParts.isEmpty()) {
      return false;
    }
    sql.append(" WHERE ");
    sql.append(String.join(" AND ", whereParts));
    return true;
  }

  private static final class PredicateFrag {
    final String sql;
    final List<Object> binds;
    /** Boolean connector that joins this fragment to the next (classic clause boolean). */
    final String booleanOpAfter;

    PredicateFrag(String sql, List<Object> binds, String booleanOpAfter) {
      this.sql = sql;
      this.binds = binds;
      this.booleanOpAfter = booleanOpAfter;
    }
  }

  private static BackendTankStageIr requireBackendTank(PipelineResourceIr resource)
      throws PSPipelineIrException {
    if (resource.getStages() == null
        || resource.getStages().getBackendTank() == null
        || !resource.getStages().getBackendTank().isPresent()) {
      throw new PSPipelineIrException("Resource missing backend tank: " + resource.getName());
    }
    return resource.getStages().getBackendTank();
  }

  private static List<ColumnMapping> columnMappings(PipelineResourceIr resource)
      throws PSPipelineIrException {
    List<MappingEntryIr> mappings = mapperMappings(resource);
    if (mappings == null) {
      return List.of();
    }
    // Collect eligible mappings first, then assign SQL aliases in two passes (#8405):
    // non-nested fields reserve their leaf aliases first, so a nested mapping declared earlier
    // (author/id before id) disambiguates around the flat field instead of renaming it to
    // id_2 in the projected document. Declaration order is preserved in the result.
    List<PendingColumn> pending = collectPendingColumns(mappings);
    String[] assigned = assignUniqueAliases(pending);
    return buildColumnMappings(pending, assigned);
  }

  private static List<MappingEntryIr> mapperMappings(PipelineResourceIr resource) {
    MapperStageIr mapper =
        resource.getStages() != null ? resource.getStages().getMapper() : null;
    if (mapper == null || !mapper.isPresent()) {
      return null;
    }
    return mapper.getMappings();
  }

  private static List<PendingColumn> collectPendingColumns(List<MappingEntryIr> mappings)
      throws PSPipelineIrException {
    List<PendingColumn> pending = new ArrayList<>();
    for (MappingEntryIr entry : mappings) {
      if (!isEligibleColumnMapping(entry)) {
        continue;
      }
      QualifiedColumn qc = parseBackendColumn(entry.getBackend());
      String baseAlias = jsonFieldFromDocument(entry.getDocumentField(), qc.column);
      pending.add(
          new PendingColumn(
              entry,
              qc,
              baseAlias,
              PSPipelineNestedJson.isNestedJsonPath(entry.getDocumentField())));
    }
    return pending;
  }

  private static boolean isEligibleColumnMapping(MappingEntryIr entry) {
    if (entry == null) {
      return false;
    }
    String kind = entry.getBackendKind();
    if (kind != null
        && !kind.isBlank()
        && !MappingEntryIr.BACKEND_KIND_COLUMN.equalsIgnoreCase(kind)) {
      return false;
    }
    String backend = entry.getBackend();
    return backend != null && !backend.isBlank();
  }

  private static String[] assignUniqueAliases(List<PendingColumn> pending) {
    String[] assigned = new String[pending.size()];
    Set<String> taken = new HashSet<>();
    for (int pass = 0; pass < 2; pass++) {
      assignAliasesForPass(pending, assigned, taken, pass == 1);
    }
    return assigned;
  }

  private static void assignAliasesForPass(
      List<PendingColumn> pending, String[] assigned, Set<String> taken, boolean nestedPass) {
    for (int i = 0; i < pending.size(); i++) {
      PendingColumn p = pending.get(i);
      if (p.nested() != nestedPass) {
        continue;
      }
      assigned[i] = uniqueJsonAlias(p.baseAlias(), taken);
      taken.add(assigned[i].toLowerCase(Locale.ROOT));
    }
  }

  private static List<ColumnMapping> buildColumnMappings(
      List<PendingColumn> pending, String[] assigned) {
    List<ColumnMapping> out = new ArrayList<>(pending.size());
    for (int i = 0; i < pending.size(); i++) {
      PendingColumn p = pending.get(i);
      out.add(
          new ColumnMapping(
              p.qc().tableAlias, p.qc().column, assigned[i], p.entry().getDocumentField(), p.entry()));
    }
    return out;
  }

  static String columnFromBackend(String backend) throws PSPipelineIrException {
    return parseBackendColumn(backend).column;
  }

  static QualifiedColumn parseBackendColumn(String backend) throws PSPipelineIrException {
    String b = backend.trim();
    int dot = b.lastIndexOf('.');
    if (dot >= 0) {
      // Prefer last segment as column; previous segment as table alias (alias.col or *.alias.col).
      String col = b.substring(dot + 1).trim();
      String prefix = b.substring(0, dot).trim();
      int prev = prefix.lastIndexOf('.');
      String alias = prev >= 0 ? prefix.substring(prev + 1).trim() : prefix;
      return new QualifiedColumn(
          requireSafeIdent(alias, "table alias"), requireSafeIdent(col, "column"));
    }
    return new QualifiedColumn(null, requireSafeIdent(b, "column"));
  }

  private static String backendColumnSql(String backend, boolean multiTable)
      throws PSPipelineIrException {
    QualifiedColumn qc = parseBackendColumn(backend);
    if (multiTable && qc.tableAlias != null) {
      return qualifiedColumnSql(qc);
    }
    return quoteIdent(qc.column);
  }

  private static String columnSql(ColumnMapping m, boolean multiTable) {
    if (multiTable && m.tableAlias != null) {
      return quoteIdent(m.tableAlias) + "." + quoteIdent(m.column);
    }
    return quoteIdent(m.column);
  }

  private static String qualifiedColumnSql(QualifiedColumn qc) {
    if (qc.tableAlias != null) {
      return quoteIdent(qc.tableAlias) + "." + quoteIdent(qc.column);
    }
    return quoteIdent(qc.column);
  }

  static String jsonFieldFromDocument(String documentField, String fallbackColumn) {
    if (documentField == null || documentField.isBlank()) {
      return fallbackColumn;
    }
    // Nested JSON paths (#8405: a/b/c, $.a.b.c, a.b.c) alias by leaf segment, exactly
    // like the legacy slash/@ stripping for classic fields (link/@url -> url); the
    // nested projection step regroups the leaf under its parent path afterwards.
    String leaf = PSPipelineNestedJson.leafSegment(documentField);
    if (leaf != null && !leaf.isBlank() && SAFE_IDENT.matcher(leaf).matches()) {
      return leaf;
    }
    // Legacy fallback for classic XML paths whose parent segments are not nested-JSON
    // segments (hyphens, namespace colons, XPath predicates): the pre-#8405 rule looked
    // only at the text after the last slash. Preserved verbatim for compatibility.
    String s = documentField.trim();
    int slash = s.lastIndexOf('/');
    if (slash >= 0) {
      s = s.substring(slash + 1);
    }
    if (s.startsWith("@")) {
      s = s.substring(1);
    }
    if (s.isBlank() || !SAFE_IDENT.matcher(s).matches()) {
      return fallbackColumn;
    }
    return s;
  }

  /** Disambiguate a repeated SQL alias ({@code c} → {@code c_2}, {@code c_3}, …). */
  private static String uniqueJsonAlias(String jsonField, Set<String> takenLowerCase) {
    if (jsonField == null) {
      return null;
    }
    if (!takenLowerCase.contains(jsonField.toLowerCase(java.util.Locale.ROOT))) {
      return jsonField;
    }
    for (int n = 2; ; n++) {
      String candidate = jsonField + "_" + n;
      if (!takenLowerCase.contains(candidate.toLowerCase(java.util.Locale.ROOT))) {
        return candidate;
      }
    }
  }

  private static ColumnMapping findMappingForParam(List<ColumnMapping> mappings, String paramKey) {
    if (paramKey == null) {
      return null;
    }
    for (ColumnMapping m : mappings) {
      if (paramKey.equalsIgnoreCase(m.column)
          || paramKey.equalsIgnoreCase(m.jsonField)
          || (m.documentField != null && paramKey.equalsIgnoreCase(m.documentField))
          || matchesFlatKeyIgnoreCase(paramKey, m)) {
        return m;
      }
    }
    return null;
  }

  /**
   * Resolve a mapping's value on an UPDATE/INSERT/DELETE input row (MAP-02/#8405).
   *
   * <p>Nested extraction runs first for multi-segment document fields: a row body such as {@code
   * {"address":{"city":"…"}} "} (or the {@code @} spelling {@code Properties/@Type}) yields the
   * leaf through {@link PSPipelineNestedJson#findNested}. Flat spellings remain fully
   * backward-compatible and are consulted next, in legacy precedence order: qualified {@code
   * alias.column}, backend column, JSON (leaf) alias, then the document field as written and its
   * dot-joined path — each exact, then case-insensitive.
   */
  private static Object findValue(Map<String, Object> row, ColumnMapping m) {
    if (row == null) {
      return null;
    }
    if (m.documentPath.size() >= 2) {
      Object nested = PSPipelineNestedJson.findNested(row, m.documentPath);
      if (nested != PSPipelineNestedJson.ABSENT) {
        return nested;
      }
    }
    ResolvedRowValue exact = findValueByExactKey(row, m);
    if (exact.found()) {
      return exact.value();
    }
    ResolvedRowValue ignoreCase = findValueIgnoreCase(row, m);
    return ignoreCase.found() ? ignoreCase.value() : null;
  }

  /**
   * Exact-key phase of {@link #findValue} (legacy precedence: qualified {@code alias.column}
   * exact-or-ignore-case, then backend column, JSON (leaf) alias, then flat document spellings).
   * A present-{@code null} hit is a find, not a miss, so it stops the precedence chain.
   */
  private static ResolvedRowValue findValueByExactKey(Map<String, Object> row, ColumnMapping m) {
    String qualified = qualifiedMappingKey(m);
    if (qualified != null && containsKeyExactOrIgnoreCase(row, qualified)) {
      return ResolvedRowValue.found(valueForKeyExactOrIgnoreCase(row, qualified));
    }
    if (row.containsKey(m.column)) {
      return ResolvedRowValue.found(row.get(m.column));
    }
    if (row.containsKey(m.jsonField)) {
      return ResolvedRowValue.found(row.get(m.jsonField));
    }
    for (String flatKey : flatRowKeys(m)) {
      if (row.containsKey(flatKey)) {
        return ResolvedRowValue.found(row.get(flatKey));
      }
    }
    return ResolvedRowValue.notFound();
  }

  /** Case-insensitive scan phase of {@link #findValue}: backend column, JSON alias, flat keys. */
  private static ResolvedRowValue findValueIgnoreCase(
      Map<String, Object> row, ColumnMapping m) {
    for (Map.Entry<String, Object> e : row.entrySet()) {
      if (e.getKey() != null
          && (e.getKey().equalsIgnoreCase(m.column)
              || e.getKey().equalsIgnoreCase(m.jsonField)
              || matchesFlatKeyIgnoreCase(e.getKey(), m))) {
        return ResolvedRowValue.found(e.getValue());
      }
    }
    return ResolvedRowValue.notFound();
  }

  /**
   * Outcome of one {@link #findValue} lookup phase: {@code found} distinguishes a present-{@code
   * null} row value (which stops the legacy precedence chain) from a miss.
   */
  private record ResolvedRowValue(Object value, boolean found) {
    static ResolvedRowValue found(Object value) {
      return new ResolvedRowValue(value, true);
    }

    static ResolvedRowValue notFound() {
      return new ResolvedRowValue(null, false);
    }
  }

  /** Flat spellings of a mapping on an input row: document field as written, then dot-joined. */
  private static List<String> flatRowKeys(ColumnMapping m) {
    List<String> keys = new ArrayList<>();
    if (m.documentField != null && !m.documentField.isBlank()) {
      keys.add(m.documentField.trim());
    }
    String dotJoined = PSPipelineNestedJson.dotJoinedPath(m.documentField);
    if (dotJoined != null && !keys.contains(dotJoined)) {
      keys.add(dotJoined);
    }
    if (!m.documentPath.isEmpty()) {
      String slashJoined = String.join("/", m.documentPath);
      if (!keys.contains(slashJoined)) {
        keys.add(slashJoined);
      }
    }
    return keys;
  }

  private static boolean matchesFlatKeyIgnoreCase(String key, ColumnMapping m) {
    for (String flatKey : flatRowKeys(m)) {
      if (key.equalsIgnoreCase(flatKey)) {
        return true;
      }
    }
    // A param/request key written as a nested path in any spelling (a/b/c, $.a.b.c, a.b.c)
    // addresses the same mapping.
    return m.documentPath.size() >= 2
        && PSPipelineNestedJson.parsePath(key).equals(m.documentPath);
  }

  /** {@code alias.column} form for a qualified mapping, else {@code null}. */
  private static String qualifiedMappingKey(ColumnMapping m) {
    return m.tableAlias != null ? m.tableAlias + "." + m.column : null;
  }

  private static Object findParamIgnoreCase(Map<String, Object> params, String name) {
    String key = findParamKey(params, name);
    return key != null ? params.get(key) : null;
  }

  private static String findParamKey(Map<String, Object> params, String name) {
    if (params.containsKey(name)) {
      return name;
    }
    for (String k : params.keySet()) {
      if (k != null && k.equalsIgnoreCase(name)) {
        return k;
      }
    }
    return null;
  }

  private static boolean containsKeyIgnoreCase(Map<String, Object> params, String name) {
    return findParamKey(params, name) != null;
  }

  /**
   * Planner identifier shape for generated SQL (parent #1690, BDT slice):
   * {@code [A-Za-z_][A-Za-z0-9_]*}. Save-time authoring endpoints validate against this
   * predicate so persisted tanks always plan (fail-closed parity).
   */
  public static boolean isSafePipelineIdent(String ident) {
    return ident != null && SAFE_IDENT.matcher(ident).matches();
  }

  private static String requireSafeIdent(String ident, String label) throws PSPipelineIrException {
    if (ident == null || !SAFE_IDENT.matcher(ident).matches()) {
      throw new PSPipelineIrException(
          "Unsafe or missing SQL " + label + " identifier: " + ident);
    }
    return ident;
  }

  /** Quote identifier with double-quotes (ANSI / H2). Ident already validated. */
  static String quoteIdent(String ident) {
    // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #7521, cf. #6759/#6730) —
    // double-quote is ANSI SQL identifier quoting, never an OS path join; File.separator/Path
    // would corrupt generated SQL on every platform.
    return "\"" + ident + "\"";
  }

  private static boolean containsWord(String upperSql, String word) {
    Pattern p = Pattern.compile("\\b" + word + "\\b");
    return p.matcher(upperSql).find();
  }

  /**
   * Removes single-quoted SQL string literals (including {@code ''} escapes) so keyword checks do
   * not false-positive on values such as {@code 'EXEC sp'}.
   */
  static String stripSqlStringLiterals(String sql) {
    if (sql == null || sql.isEmpty()) {
      return sql == null ? "" : sql;
    }
    StringBuilder out = new StringBuilder(sql.length());
    boolean inString = false;
    for (int i = 0; i < sql.length(); i++) {
      char c = sql.charAt(i);
      if (c == '\'') {
        if (isEscapedApostrophe(sql, i, inString)) {
          // doubled quote inside a literal is an escaped apostrophe: consume it, stay inside
          i++;
          continue;
        }
        inString = !inString;
        continue;
      }
      if (!inString) {
        out.append(c);
      }
    }
    return out.toString();
  }

  /** True when position {@code i} is the first of a doubled quote inside a string literal. */
  private static boolean isEscapedApostrophe(String sql, int i, boolean inString) {
    return inString && i + 1 < sql.length() && sql.charAt(i + 1) == '\'';
  }

  private static String firstToken(String sql) {
    String[] parts = sql.trim().split("\\s+", 2);
    return parts.length > 0 ? parts[0] : "";
  }

  /**
   * SQL mapper post-projection (MAP-04/MAP-05, parent #1690): apply per-mapping conditions and
   * safe built-in transforms to JDBC rows <em>after</em> the generated/native SELECT runs, so
   * transforms never reach SQL text. A false condition omits that document field from the row; a
   * true condition (or none) writes the transformed value under the mapping's JSON field.
   *
   * <p>Rows are returned unchanged (same list) when the mapper stage is absent or no mapping
   * carries a condition or non-identity transform. Mappings whose JSON field is absent from a row
   * (native-statement aliases that do not match the mapper) are skipped, preserving native
   * columns. Malformed conditions/transforms fail closed.
   *
   * @throws PSPipelineIrException when a condition or transform is invalid at runtime
   */
  public static List<Map<String, Object>> applyMapperPostProjection(
      PipelineResourceIr resource, List<Map<String, Object>> rows) throws PSPipelineIrException {
    return applyMapperPostProjection(resource, rows, PipelineExecuteRequest.empty());
  }

  /**
   * Request-aware post-projection (#8551): mapper transform arguments may reference request
   * parameters and server-trusted context (Value-system operands, FN-03/VAL-07).
   */
  public static List<Map<String, Object>> applyMapperPostProjection(
      PipelineResourceIr resource,
      List<Map<String, Object>> rows,
      PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    if (rows == null || rows.isEmpty()) {
      return rows;
    }
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    List<ColumnMapping> mappings = columnMappings(resource);
    if (!hasAnyConditionOrTransform(mappings)) {
      return rows;
    }
    MapperPostProjectionState state = mapperPostProjectionState(resource, mappings);
    List<Map<String, Object>> out = new ArrayList<>(rows.size());
    for (Map<String, Object> row : rows) {
      projectMapperRow(resource, row, mappings, state, req, out);
    }
    return out;
  }

  /** True when any mapping carries a condition or non-identity transform. */
  private static boolean hasAnyConditionOrTransform(List<ColumnMapping> mappings) {
    for (ColumnMapping m : mappings) {
      if (hasConditionOrTransform(m.entry)) {
        return true;
      }
    }
    return false;
  }

  /** Synthetic aliases and distinct-document state for one post-projection pass. */
  private static final class MapperPostProjectionState {
    final Map<String, String> syntheticAliases;
    final boolean distinctDocuments;
    final Set<Map<String, Object>> seenDocuments = new LinkedHashSet<>();

    MapperPostProjectionState(Map<String, String> syntheticAliases, boolean distinctDocuments) {
      this.syntheticAliases = syntheticAliases;
      this.distinctDocuments = distinctDocuments;
    }
  }

  /** Resolve hidden dependency aliases and distinct-document policy for one projection pass. */
  private static MapperPostProjectionState mapperPostProjectionState(
      PipelineResourceIr resource, List<ColumnMapping> mappings) throws PSPipelineIrException {
    SelectorStageIr selector =
        resource.getStages() != null ? resource.getStages().getSelector() : null;
    // Native SQL was not modified to project hidden dependencies: never interpret or strip
    // synthetic aliases there, and resolve field: operands from the real native row keys.
    List<TransformFieldDependency> dependencies =
        isNativeSelector(selector) ? List.of() : collectTransformFieldDependencies(mappings);
    Map<String, String> syntheticAliases = new LinkedHashMap<>();
    for (TransformFieldDependency dep : dependencies) {
      syntheticAliases.put(dep.alias().toLowerCase(Locale.ROOT), dep.fieldName());
    }
    boolean distinctDocuments =
        selector != null && selector.isUnique() && !dependencies.isEmpty();
    return new MapperPostProjectionState(syntheticAliases, distinctDocuments);
  }

  /** Project one JDBC row: apply conditioned mappings, strip synthetic aliases, drop if empty. */
  private static void projectMapperRow(
      PipelineResourceIr resource,
      Map<String, Object> row,
      List<ColumnMapping> mappings,
      MapperPostProjectionState state,
      PipelineExecuteRequest request,
      List<Map<String, Object>> out)
      throws PSPipelineIrException {
    Map<String, Object> dest = new LinkedHashMap<>(row);
    Map<String, Object> context = conditionContext(row, mappings, state.syntheticAliases);
    for (ColumnMapping m : mappings) {
      if (hasConditionOrTransform(m.entry)) {
        applyConditionedMapping(resource, row, dest, context, m, request);
      }
    }
    // Hidden dependency projections never leak into the document (exact generated aliases
    // only — authored fields that happen to share the prefix are preserved).
    if (!state.syntheticAliases.isEmpty()) {
      dest.keySet()
          .removeIf(
              k ->
                  k != null
                      && state.syntheticAliases.containsKey(k.toLowerCase(Locale.ROOT)));
    }
    // A row whose every field was condition-suppressed carries no document
    // fields: drop it (mirroring HTTP mapRows) so an all-suppressed result
    // is truly empty and the allowEmptyDocReturn policy applies upstream.
    // Passthrough native columns keep dest non-empty and the row survives.
    if (!dest.isEmpty() && (!state.distinctDocuments || state.seenDocuments.add(dest))) {
      out.add(dest);
    }
  }

  /**
   * Apply one conditioned/transformed mapping to {@code dest} for one row (extracted from
   * {@link #applyMapperPostProjection} to keep each method's complexity reviewable).
   *
   * @throws PSPipelineIrException when the mapping condition/transform is invalid at runtime
   */
  private static void applyConditionedMapping(
      PipelineResourceIr resource,
      Map<String, Object> row,
      Map<String, Object> dest,
      Map<String, Object> context,
      ColumnMapping m,
      PipelineExecuteRequest request)
      throws PSPipelineIrException {
    String actualKey = findRowKey(row, m.jsonField, m.column, m.entry.getBackend());
    if (actualKey == null) {
      return;
    }
    Object value = row.get(actualKey);
    boolean applies;
    Object transformed;
    try {
      applies = PSPipelineMappingEvaluator.matchesCondition(m.entry.getCondition(), context);
      if (applies) {
        transformed =
            PSPipelineMappingEvaluator.applyTransform(
                m.entry.getTransform(), m.entry.getTransformArgs(), value, context, request);
      } else {
        // Fail closed on tampered transforms even for suppressed rows.
        PSPipelineMappingEvaluator.validateTransform(
            m.entry.getTransform(), m.entry.getTransformArgs());
        transformed = value;
      }
    } catch (IllegalArgumentException e) {
      throw new PSPipelineIrException(
          "Invalid mapper condition/transform on resource " + resource.getName()
              + ": " + e.getMessage(),
          e);
    }
    // Only a key that IS this mapping's JSON field (possibly a case variant
    // from JDBC labels) is owned by this mapping. A backend-column key on a
    // native-statement row is a passthrough/native column: never delete it
    // (it may be another mapping's field), just add/omit the JSON field.
    boolean jsonFieldKey = actualKey.equalsIgnoreCase(m.jsonField);
    if (!applies) {
      if (jsonFieldKey) {
        dest.remove(actualKey);
      }
    } else {
      if (jsonFieldKey && !actualKey.equals(m.jsonField)) {
        dest.remove(actualKey);
      }
      dest.put(m.jsonField, transformed);
    }
  }

  /**
   * The classic forced null row for the {@code allowEmptyDocReturn=false} policy (MAP-07): one
   * row carrying every mapped JSON field with a {@code null} value (transforms still run, so a
   * {@code default} transform substitutes its argument; conditions evaluate against the all-null
   * row). Returns {@code null} when the resource has no {@code COLUMN} mappings to null-fill.
   *
   * @throws PSPipelineIrException when a condition or transform is invalid at runtime
   */
  public static Map<String, Object> forcedEmptyRow(PipelineResourceIr resource)
      throws PSPipelineIrException {
    return forcedEmptyRow(resource, PipelineExecuteRequest.empty());
  }

  /** Request-aware forced-null row (#8551): transform args may reference request context. */
  public static Map<String, Object> forcedEmptyRow(
      PipelineResourceIr resource, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    List<ColumnMapping> mappings = columnMappings(resource);
    if (mappings.isEmpty()) {
      return null;
    }
    Map<String, Object> dest = new LinkedHashMap<>();
    for (ColumnMapping m : mappings) {
      try {
        if (!PSPipelineMappingEvaluator.matchesCondition(m.entry.getCondition(), Map.of())) {
          // Fail closed on tampered transforms even for suppressed fields.
          PSPipelineMappingEvaluator.validateTransform(
              m.entry.getTransform(), m.entry.getTransformArgs());
          continue;
        }
        Object transformed =
            PSPipelineMappingEvaluator.applyTransform(
                m.entry.getTransform(), m.entry.getTransformArgs(), null, Map.of(), req);
        if (m.nestedJson) {
          PSPipelineNestedJson.putNested(dest, m.documentPath, transformed);
        } else {
          dest.put(m.jsonField, transformed);
        }
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Invalid mapper condition/transform on resource " + resource.getName()
                + ": " + e.getMessage(),
            e);
      }
    }
    return dest;
  }

  /**
   * Nested JSON document projection for SQL query results (PDT-02/MAP-02, #8405): regroup each
   * nested-path mapping's leaf value under its parent path so {@code a/b/c} (or {@code $.a.b.c})
   * projects to {@code {"a":{"b":{"c":value}}}} instead of a flat {@code "c"} key.
   *
   * <p>Run after {@link #applyMapperPostProjection} (conditions/transforms stay on flat leaf keys,
   * then regroup). Rows are returned unchanged (same list) when no mapping carries a nested-JSON
   * document field — classic {@code @} paths and flat fields keep their legacy shape, and
   * unmapped passthrough columns survive flat at the top level. A nested mapping whose leaf key is
   * absent from a native-statement row is skipped (mirroring the post-projection ownership rule);
   * a present {@code null} leaf still projects.
   *
   * @throws PSPipelineIrException never in practice (kept symmetric with the post-projection step)
   */
  public static List<Map<String, Object>> applyNestedDocumentProjection(
      PipelineResourceIr resource, List<Map<String, Object>> rows) throws PSPipelineIrException {
    Objects.requireNonNull(resource, "resource");
    if (rows == null || rows.isEmpty()) {
      return rows;
    }
    List<ColumnMapping> nested =
        columnMappings(resource).stream().filter(m -> m.nestedJson).toList();
    if (nested.isEmpty()) {
      return rows;
    }
    List<Map<String, Object>> out = new ArrayList<>(rows.size());
    for (Map<String, Object> row : rows) {
      if (row == null) {
        continue;
      }
      out.add(projectNestedRow(row, nested));
    }
    return out;
  }

  /** Project one row: snapshot every nested mapping's value, drop its alias key, then nest. */
  private static Map<String, Object> projectNestedRow(
      Map<String, Object> row, List<ColumnMapping> nested) {
    Map<String, Object> dest = new LinkedHashMap<>(row);
    Map<ColumnMapping, Object> values = snapshotNestedProjectionValues(row, nested, dest);
    // Phase 2 (projection): nest the snapshotted values.
    for (Map.Entry<ColumnMapping, Object> e : values.entrySet()) {
      PSPipelineNestedJson.putNested(dest, e.getKey().documentPath, e.getValue());
    }
    return dest;
  }

  /**
   * Phase 1 (ownership) of nested projection: resolve every mapping against the ORIGINAL row
   * and drop only the mapping's own JSON-alias key from {@code dest}. Backend-column keys on
   * native rows stay passthrough (mirroring applyConditionedMapping), and no removal can steal
   * a nested node an earlier mapping just created (b/c then a/b) or a column two mappings
   * share.
   */
  private static Map<ColumnMapping, Object> snapshotNestedProjectionValues(
      Map<String, Object> row, List<ColumnMapping> nested, Map<String, Object> dest) {
    Map<ColumnMapping, Object> values = new LinkedHashMap<>();
    for (ColumnMapping m : nested) {
      String actualKey = nestedProjectionActualKey(row, m);
      if (actualKey == null) {
        continue;
      }
      values.put(m, row.get(actualKey));
      if (actualKey.equalsIgnoreCase(m.jsonField)) {
        dest.remove(actualKey);
      }
    }
    return values;
  }

  /**
   * Row key holding a nested mapping's flat leaf value, or {@code null} when absent.
   * Conditioned/transformed mappings were already materialized (or suppressed) by
   * applyMapperPostProjection under their JSON alias; a backend-column passthrough key must
   * never resurrect a condition-suppressed nested field here.
   */
  private static String nestedProjectionActualKey(Map<String, Object> row, ColumnMapping m) {
    return hasConditionOrTransform(m.entry)
        ? (row.containsKey(m.jsonField)
            ? m.jsonField
            : findCaseInsensitiveKey(row, m.jsonField))
        : findRowKey(row, m.jsonField, m.column, m.entry.getBackend());
  }

  /** True when a mapping carries a condition or a non-identity transform. */
  private static boolean hasConditionOrTransform(MappingEntryIr entry) {
    if (entry == null) {
      return false;
    }
    if (entry.getCondition() != null && !entry.getCondition().isBlank()) {
      return true;
    }
    String transform = PSPipelineMappingEvaluator.normalizeTransform(entry.getTransform());
    if (!transform.isEmpty() && !transform.equals("none") && !transform.equals("identity")) {
      return true;
    }
    // Stray args on an identity transform still fail closed at runtime (validateTransform
    // rejects them), symmetric with the HTTP adapter.
    return entry.getTransformArgs() != null && !entry.getTransformArgs().isEmpty();
  }

  /** Exact row key for {@code name} (case-insensitive fallback), or {@code null}. */
  private static String findCaseInsensitiveKey(Map<String, Object> row, String name) {
    if (name == null) {
      return null;
    }
    if (row.containsKey(name)) {
      return name;
    }
    for (String key : row.keySet()) {
      if (key != null && key.equalsIgnoreCase(name)) {
        return key;
      }
    }
    return null;
  }

  /** First row key matching any candidate (exact, then case-insensitive), or {@code null}. */
  private static String findRowKey(
      Map<String, Object> row, String jsonField, String column, String backend) {
    List<String> candidates = new ArrayList<>();
    for (String candidate : new String[] {jsonField, column, backend}) {
      if (candidate != null && !candidate.isBlank() && !candidates.contains(candidate.trim())) {
        candidates.add(candidate.trim());
      }
    }
    for (String candidate : candidates) {
      if (row.containsKey(candidate)) {
        return candidate;
      }
    }
    for (String candidate : candidates) {
      for (String key : row.keySet()) {
        if (key != null && key.equalsIgnoreCase(candidate)) {
          return key;
        }
      }
    }
    return null;
  }

  /**
   * Condition subject context for one SQL row: the row itself plus case variants of every row
   * key (JDBC labels vary by database, and hook-condition subjects resolve case-sensitively),
   * plus — for every mapping — its JSON field, bare column, qualified backend, and document
   * field aliases bound (put-if-absent, so real row keys win) to the single value resolved
   * for that mapping. Binding each alias to the mapping's resolved value keeps conditions
   * correct when the SELECT aliases a column as the JSON field and the backend name is absent.
   */
  private static Map<String, Object> conditionContext(
      Map<String, Object> row,
      List<ColumnMapping> mappings,
      Map<String, String> syntheticAliases) {
    Map<String, Object> context = new LinkedHashMap<>(row);
    for (Map.Entry<String, Object> e : row.entrySet()) {
      if (e.getKey() == null) {
        continue;
      }
      context.putIfAbsent(e.getKey().toLowerCase(Locale.ROOT), e.getValue());
      context.putIfAbsent(e.getKey().toUpperCase(Locale.ROOT), e.getValue());
      String fieldName = syntheticAliases.get(e.getKey().toLowerCase(Locale.ROOT));
      if (fieldName != null) {
        context.putIfAbsent(fieldName, e.getValue());
        context.putIfAbsent(fieldName.toLowerCase(Locale.ROOT), e.getValue());
        context.putIfAbsent(fieldName.toUpperCase(Locale.ROOT), e.getValue());
      }
    }
    for (ColumnMapping m : mappings) {
      String actualKey = findRowKey(row, m.jsonField, m.column, m.entry.getBackend());
      Object value = actualKey != null ? row.get(actualKey) : null;
      String dotJoined = PSPipelineNestedJson.dotJoinedPath(m.documentField);
      String[] aliases = {m.jsonField, m.column, m.entry.getBackend(), m.documentField, dotJoined};
      for (String alias : aliases) {
        if (alias == null || alias.isBlank()) {
          continue;
        }
        String trimmed = alias.trim();
        context.putIfAbsent(trimmed, value);
        context.putIfAbsent(trimmed.toLowerCase(Locale.ROOT), value);
        context.putIfAbsent(trimmed.toUpperCase(Locale.ROOT), value);
      }
    }
    return context;
  }

  private record PendingColumn(
      MappingEntryIr entry, QualifiedColumn qc, String baseAlias, boolean nested) {}

  private static final class ColumnMapping {
    final String tableAlias; // nullable
    final String column;
    final String jsonField;
    final String documentField;
    final MappingEntryIr entry;
    /** Normalized document-field path segments (#8405); empty when the field does not parse. */
    final List<String> documentPath;
    /** True for nested-JSON document fields eligible for nested projection (no {@code @}). */
    final boolean nestedJson;

    ColumnMapping(
        String tableAlias,
        String column,
        String jsonField,
        String documentField,
        MappingEntryIr entry) {
      this.tableAlias = tableAlias;
      this.column = column;
      this.jsonField = jsonField;
      this.documentField = documentField;
      this.entry = entry;
      this.documentPath = PSPipelineNestedJson.parsePath(documentField);
      this.nestedJson = PSPipelineNestedJson.isNestedJsonPath(documentField);
    }
  }
}
