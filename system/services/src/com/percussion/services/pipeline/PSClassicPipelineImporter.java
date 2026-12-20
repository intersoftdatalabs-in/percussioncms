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

import com.percussion.design.objectstore.IPSReplacementValue;
import com.percussion.design.objectstore.PSAcl;
import com.percussion.design.objectstore.PSAclEntry;
import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSDataEncryptor;
import com.percussion.design.objectstore.PSNotifier;
import com.percussion.design.objectstore.PSRecipient;
import com.percussion.design.objectstore.PSCgiVariable;
import com.percussion.design.objectstore.PSContentItemStatus;
import com.percussion.design.objectstore.PSCookie;
import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSUserContext;
import com.percussion.design.objectstore.PSBackEndDataTank;
import com.percussion.design.objectstore.PSBackEndJoin;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSDataMapper;
import com.percussion.design.objectstore.PSDataMapping;
import com.percussion.design.objectstore.PSDataSelector;
import com.percussion.design.objectstore.PSDataSet;
import com.percussion.design.objectstore.PSDataSynchronizer;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionCallSet;
import com.percussion.design.objectstore.PSHtmlParameter;
import com.percussion.design.objectstore.PSLiteral;
import com.percussion.design.objectstore.PSNamedReplacementValue;
import com.percussion.design.objectstore.PSPageDataTank;
import com.percussion.design.objectstore.PSPipe;
import com.percussion.design.objectstore.PSQueryPipe;
import com.percussion.design.objectstore.PSRequestor;
import com.percussion.design.objectstore.PSResourceCacheSettings;
import com.percussion.design.objectstore.PSResultPage;
import com.percussion.design.objectstore.PSResultPageSet;
import com.percussion.design.objectstore.PSResultPager;
import com.percussion.design.objectstore.PSSingleHtmlParameter;
import com.percussion.design.objectstore.PSSortedColumn;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUpdateColumn;
import com.percussion.design.objectstore.PSUpdatePipe;
import com.percussion.design.objectstore.PSUnknownDocTypeException;
import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.design.objectstore.PSWhereClause;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.CacheStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.PagerSortIr;
import com.percussion.services.pipeline.model.PagerStageIr;
import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineAppMeta;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import com.percussion.services.pipeline.xsl.PSPipelineResultPagePath;
import com.percussion.util.PSCollection;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Document;
import org.xml.sax.SAXException;

/**
 * Imports a classic XML Application ({@link PSApplication} / objectstore) into pipeline IR.
 *
 * <p>Subset only: app meta + datasets with query/update pipe stage inventory (tanks, mapper,
 * selector, pager, updater flags) and path-safe classic result-page inspect. Content Editor pipes
 * are labeled but not deeply expanded (Slice A scope).
 */
public final class PSClassicPipelineImporter {

  private PSClassicPipelineImporter() {}

  /**
   * Parse classic application XML and convert to IR.
   *
   * @param xml classic {@code PSXApplication} document stream (not closed by this method)
   * @return IR document, never {@code null}
   */
  public static PipelineIrDocument importFromXml(InputStream xml) throws PSPipelineIrException {
    Objects.requireNonNull(xml, "xml");
    try {
      Document doc = PSXmlDocumentBuilder.createXmlDocument(xml, false);
      PSApplication app = new PSApplication(doc);
      return importFromApplication(app);
    } catch (PSUnknownDocTypeException | PSUnknownNodeTypeException | SAXException | IOException e) {
      throw new PSPipelineIrException("Failed to parse classic application XML", e);
    } catch (RuntimeException e) {
      throw new PSPipelineIrException("Failed to import classic application XML", e);
    }
  }

  /**
   * Convert an already-loaded objectstore application to IR.
   *
   * @param app classic application, never {@code null}
   * @return IR document, never {@code null}
   */
  public static PipelineIrDocument importFromApplication(PSApplication app) {
    Objects.requireNonNull(app, "app");
    PipelineIrDocument ir = new PipelineIrDocument();
    ir.setIrVersion(PipelineIrDocument.CURRENT_IR_VERSION);
    ir.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    ir.setApp(mapAppMeta(app));
    List<PipelineResourceIr> resources = new ArrayList<>();
    PSCollection dataSets = app.getDataSets();
    if (dataSets != null) {
      for (Object o : dataSets) {
        if (o instanceof PSDataSet ds) {
          resources.add(mapDataSet(ds));
        }
      }
    }
    ir.setResources(resources);
    return ir;
  }

  private static PipelineAppMeta mapAppMeta(PSApplication app) {
    PipelineAppMeta meta = new PipelineAppMeta();
    meta.setId(app.getId());
    meta.setName(app.getName());
    meta.setDescription(app.getDescription());
    meta.setRequestRoot(app.getRequestRoot());
    meta.setEnabled(app.isEnabled());
    meta.setHidden(app.isHidden());
    if (app.getApplicationType() != null) {
      meta.setAppType(app.getApplicationType().name());
    }
    meta.setVersion(app.getVersion());
    mapAppAcl(app, meta);
    mapAppEncryptor(app, meta);
    mapAppNotifier(app, meta);
    return meta;
  }

  /**
   * Classic application ACL → IR ACL entries plus multi-membership token (APP-09 / §5.11, parent
   * #1690). Absent ACL leaves the IR ACL empty (unrestricted).
   */
  private static void mapAppAcl(PSApplication app, PipelineAppMeta meta) {
    PSAcl acl = app.getAcl();
    if (acl == null) {
      return;
    }
    meta.setAcl(mapAclEntries(acl.getEntries()));
    meta.setAclMultiMembership(aclMultiMembership(acl));
  }

  private static List<PipelineAclEntryIr> mapAclEntries(PSCollection aclEntries) {
    List<PipelineAclEntryIr> entries = new ArrayList<>();
    if (aclEntries == null) {
      return entries;
    }
    for (Object o : aclEntries) {
      if (o instanceof PSAclEntry entry) {
        entries.add(mapAclEntry(entry));
      }
    }
    return entries;
  }

  private static PipelineAclEntryIr mapAclEntry(PSAclEntry entry) {
    PipelineAclEntryIr ir = new PipelineAclEntryIr();
    ir.setName(entry.getName());
    ir.setType(aclEntryType(entry));
    ir.setAccessLevel(entry.getAccessLevel());
    return ir;
  }

  private static String aclEntryType(PSAclEntry entry) {
    if (entry.isRole()) {
      return PipelineAclEntryIr.TYPE_ROLE;
    }
    if (entry.isGroup()) {
      return PipelineAclEntryIr.TYPE_GROUP;
    }
    return PipelineAclEntryIr.TYPE_USER;
  }

  private static String aclMultiMembership(PSAcl acl) {
    if (acl.isAccessForMultiMembershipMergedMaximum()) {
      return PipelineAppMeta.MERGE_MERGE_MAX;
    }
    if (acl.isAccessForMultiMembershipMergedMinimum()) {
      return PipelineAppMeta.MERGE_MERGE_MIN;
    }
    if (acl.isAccessForMultiMembershipMaximum()) {
      return PipelineAppMeta.MERGE_USE_MAX;
    }
    if (acl.isAccessForMultiMembershipMinimum()) {
      return PipelineAppMeta.MERGE_USE_MIN;
    }
    return null;
  }

  /** Classic {@code PSDataEncryptor} → IR encryptor policy (null when absent). */
  private static void mapAppEncryptor(PSApplication app, PipelineAppMeta meta) {
    PSDataEncryptor encryptor = app.getDataEncryptor();
    if (encryptor == null) {
      return;
    }
    PipelineEncryptorIr ir = new PipelineEncryptorIr();
    ir.setSslRequired(encryptor.isSSLRequired());
    ir.setKeyStrength(encryptor.getKeyStrength());
    meta.setEncryptor(ir);
  }

  /** Classic {@code PSNotifier} → IR notifier config (null when absent). */
  private static void mapAppNotifier(PSApplication app, PipelineAppMeta meta) {
    PSNotifier notifier = app.getNotifier();
    if (notifier == null) {
      return;
    }
    PipelineNotifierIr ir = new PipelineNotifierIr();
    ir.setProviderType(notifier.getProviderType());
    ir.setServer(notifier.getServer());
    ir.setFrom(notifier.getFrom());
    List<PipelineRecipientIr> recipients = new ArrayList<>();
    PSCollection classicRecipients = notifier.getRecipients();
    if (classicRecipients != null) {
      for (Object o : classicRecipients) {
        if (!(o instanceof PSRecipient recipient)) {
          continue;
        }
        PipelineRecipientIr r = new PipelineRecipientIr();
        r.setName(recipient.getName());
        r.setSendEnabled(recipient.isSendEnabled());
        recipients.add(r);
      }
    }
    ir.setRecipients(recipients);
    meta.setNotifier(ir);
  }

  private static PipelineResourceIr mapDataSet(PSDataSet ds) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(ds.getName());
    res.setDescription(ds.getDescription());
    res.setTransactionMode(transactionMode(ds));
    PSRequestor req = ds.getRequestor();
    if (req != null) {
      res.setRequestPage(req.getRequestPage());
    }

    if (ds instanceof PSContentEditor) {
      res.setKind(PipelineResourceIr.KIND_CONTENT_EDITOR);
      // CE pipe DNA is out of Slice A import depth; still import path-safe result pages.
      res.setStages(new PipelineStagesIr());
      List<PipelineResultPageIr> importedPages = mapResultPages(ds.getOutputResultPages());
      res.setResultPages(importedPages);
      res.setResultPage(firstHtmlApplyPage(importedPages));
      return res;
    }

    PSPipe pipe = ds.getPipe();
    PipelineStagesIr stages = new PipelineStagesIr();
    if (pipe != null) {
      res.setPipeName(pipe.getName());
      res.setHooks(mapPipeHooks(pipe));
      stages.setBackendTank(mapBackendTank(pipe.getBackEndDataTank()));
      stages.setMapper(mapMapper(pipe.getDataMapper()));
      if (pipe instanceof PSQueryPipe queryPipe) {
        res.setKind(PipelineResourceIr.KIND_QUERY);
        stages.setSelector(mapSelector(queryPipe.getDataSelector()));
        stages.setCache(mapCache(queryPipe.getCacheSettings()));
      } else if (pipe instanceof PSUpdatePipe updatePipe) {
        res.setKind(PipelineResourceIr.KIND_UPDATE);
        stages.setUpdater(mapUpdater(updatePipe.getDataSynchronizer()));
      } else {
        res.setKind(PipelineResourceIr.KIND_UNKNOWN);
      }
    } else {
      res.setKind(PipelineResourceIr.KIND_UNKNOWN);
    }

    stages.setPageTank(mapPageTank(ds.getPageDataTank()));
    stages.setPager(mapPager(ds.getResultPager(), pipe));
    List<PipelineResultPageIr> importedPages = mapResultPages(ds.getOutputResultPages());
    res.setResultPages(importedPages);
    res.setResultPage(firstHtmlApplyPage(importedPages));
    res.setStages(stages);
    return res;
  }

  /**
   * Classic pipe exits → ordered lifecycle hooks (parent #1690, HOK-01/HOK-02): input data
   * extensions map to pre hooks, result data extensions map to post hooks. Named parameters carry
   * positional names {@code param0..n}; classic HTML-parameter bindings become {@code
   * REQUEST_PARAM} sources, literals stay {@code LITERAL}. Classic exits have no per-exit condition
   * or error policy, so hooks import with blank condition and {@code FAIL} policy. Empty/absent
   * exits return {@code null} so imported documents stay lean.
   */
  private static PipelineHooksIr mapPipeHooks(PSPipe pipe) {
    if (pipe == null) {
      return null;
    }
    PipelineHooksIr hooks = new PipelineHooksIr();
    hooks.setPre(mapExtensionCalls(pipe.getInputDataExtensions()));
    hooks.setPost(mapExtensionCalls(pipe.getResultDataExtensions()));
    return hooks.isPresent() ? hooks : null;
  }

  private static List<PipelineHookIr> mapExtensionCalls(PSExtensionCallSet calls) {
    List<PipelineHookIr> out = new ArrayList<>();
    if (calls == null) {
      return out;
    }
    for (int i = 0; i < calls.size(); i++) {
      Object o = calls.get(i);
      if (!(o instanceof PSExtensionCall call)) {
        continue;
      }
      PipelineHookIr hook = new PipelineHookIr();
      var ref = call.getExtensionRef();
      if (ref != null) {
        hook.setExtensionRef(ref.getFQN());
      }
      hook.setParameters(mapExtensionCallParams(call));
      hook.setCondition(null);
      hook.setOnError(PipelineHookIr.ON_ERROR_FAIL);
      out.add(hook);
    }
    return out;
  }

  private static List<PipelineHookParamIr> mapExtensionCallParams(PSExtensionCall call) {
    List<PipelineHookParamIr> params = new ArrayList<>();
    var values = call.getParamValues();
    if (values == null) {
      return params;
    }
    for (int i = 0; i < values.length; i++) {
      if (values[i] != null) {
        params.add(mapExtensionCallParam(i, values[i]));
      }
    }
    return params;
  }

  private static PipelineHookParamIr mapExtensionCallParam(
      int index, com.percussion.design.objectstore.PSExtensionParamValue value) {
    IPSReplacementValue rv = value.getValue();
    PipelineHookParamIr param = new PipelineHookParamIr();
    param.setName("param" + index);
    if (value.isHtmlParameter()) {
      param.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
      String name =
          rv instanceof PSNamedReplacementValue named
              ? named.getName()
              : (rv != null ? rv.getValueText() : null);
      param.setValue(name);
    } else {
      param.setSource(PipelineHookParamIr.SOURCE_LITERAL);
      String text =
          rv instanceof PSTextLiteral literal
              ? literal.getText()
              : (rv != null ? rv.getValueText() : null);
      param.setValue(text);
    }
    return param;
  }

  private static String transactionMode(PSDataSet ds) {
    if (ds.isTransactionForAllRows()) {
      return "all";
    }
    if (ds.isTransactionForRow()) {
      return "row";
    }
    return "none";
  }

  private static PageTankStageIr mapPageTank(PSPageDataTank tank) {
    PageTankStageIr stage = new PageTankStageIr();
    if (tank == null) {
      return stage;
    }
    stage.setPresent(true);
    URL schema = tank.getSchemaSource();
    if (schema != null) {
      stage.setSchemaSource(schema.toExternalForm());
    }
    stage.setActionTypeXmlField(emptyToNull(tank.getActionTypeXmlField()));
    return stage;
  }

  private static BackendTankStageIr mapBackendTank(PSBackEndDataTank tank) {
    BackendTankStageIr stage = new BackendTankStageIr();
    if (tank == null) {
      return stage;
    }
    stage.setPresent(true);
    List<BackendTableRefIr> tables = new ArrayList<>();
    PSCollection tcol = tank.getTables();
    if (tcol != null) {
      for (Object o : tcol) {
        if (o instanceof PSBackEndTable t) {
          BackendTableRefIr ref = new BackendTableRefIr();
          ref.setAlias(t.getAlias());
          ref.setTable(t.getTable());
          ref.setDatasource(StringUtils.defaultString(t.getDataSource()));
          tables.add(ref);
        }
      }
    }
    stage.setTables(tables);
    List<BackendJoinIr> joinEdges = new ArrayList<>();
    PSCollection joins = tank.getJoins();
    if (joins != null) {
      for (Object o : joins) {
        if (o instanceof PSBackEndJoin j) {
          joinEdges.add(mapJoin(j));
        }
      }
    }
    stage.setJoins(joinEdges);
    stage.setJoinCount(joinEdges.size());
    return stage;
  }

  private static BackendJoinIr mapJoin(PSBackEndJoin join) {
    BackendJoinIr edge = new BackendJoinIr();
    if (join.isFullOuterJoin()) {
      edge.setJoinType(BackendJoinIr.TYPE_FULL);
    } else if (join.isLeftOuterJoin()) {
      edge.setJoinType(BackendJoinIr.TYPE_LEFT);
    } else if (join.isRightOuterJoin()) {
      edge.setJoinType(BackendJoinIr.TYPE_RIGHT);
    } else {
      edge.setJoinType(BackendJoinIr.TYPE_INNER);
    }
    edge.setLeft(backendColumnRef(join.getLeftColumn()));
    edge.setRight(backendColumnRef(join.getRightColumn()));
    edge.setTranslatorPresent(join.getTranslator() != null);
    return edge;
  }

  /** Classic {@link PSBackEndColumn} → {@code alias.column} or bare column name. */
  private static String backendColumnRef(PSBackEndColumn col) {
    if (col == null) {
      return null;
    }
    String alias = col.getTable() != null ? col.getTable().getAlias() : null;
    String column = col.getColumn();
    if (StringUtils.isNotBlank(alias) && StringUtils.isNotBlank(column)) {
      return alias + "." + column;
    }
    return column;
  }

  private static MapperStageIr mapMapper(PSDataMapper mapper) {
    MapperStageIr stage = new MapperStageIr();
    if (mapper == null) {
      return stage;
    }
    stage.setPresent(true);
    stage.setAllowEmptyDocReturn(mapper.allowsEmptyDocReturn());
    List<MappingEntryIr> mappings = new ArrayList<>();
    for (int i = 0; i < mapper.size(); i++) {
      Object o = mapper.get(i);
      if (o instanceof PSDataMapping mapping) {
        mappings.add(mapMapping(mapping));
      }
    }
    stage.setMappings(mappings);
    return stage;
  }

  private static MappingEntryIr mapMapping(PSDataMapping mapping) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(mapping.getXmlField());
    Object be = mapping.getBackEndMapping();
    if (be instanceof PSBackEndColumn col) {
      entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      String alias = col.getTable() != null ? col.getTable().getAlias() : null;
      String column = col.getColumn();
      if (StringUtils.isNotBlank(alias) && StringUtils.isNotBlank(column)) {
        entry.setBackend(alias + "." + column);
      } else {
        entry.setBackend(column);
      }
    } else if (be instanceof PSExtensionCall call) {
      entry.setBackendKind(MappingEntryIr.BACKEND_KIND_EXTENSION);
      entry.setBackend(call.getValueDisplayText());
    } else if (be != null) {
      entry.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
      entry.setBackend(String.valueOf(be));
    }
    return entry;
  }

  private static SelectorStageIr mapSelector(PSDataSelector selector) {
    SelectorStageIr stage = new SelectorStageIr();
    if (selector == null) {
      return stage;
    }
    stage.setPresent(true);
    stage.setUnique(selector.isSelectUnique());
    if (selector.isSelectByNativeStatement()) {
      stage.setMethod(SelectorStageIr.METHOD_NATIVE);
      stage.setNativeStatement(selector.getNativeStatement());
    } else if (selector.isSelectByWhereClause()) {
      stage.setMethod(SelectorStageIr.METHOD_WHERE);
    } else {
      stage.setMethod(SelectorStageIr.METHOD_UNKNOWN);
    }
    PSCollection wheres = selector.getWhereClauses();
    List<WhereClauseIr> whereIr = new ArrayList<>();
    if (wheres != null) {
      for (Object o : wheres) {
        if (o instanceof PSWhereClause clause) {
          whereIr.add(mapWhereClause(clause));
        }
      }
    }
    stage.setWhereClauses(whereIr);
    PSCollection sorts = selector.getSortedColumns();
    stage.setSortedColumnCount(sorts != null ? sorts.size() : 0);
    return stage;
  }

  private static WhereClauseIr mapWhereClause(PSWhereClause clause) {
    WhereClauseIr ir = new WhereClauseIr();
    ir.setOmitWhenNull(clause.isOmittedWhenNull());
    ir.setOperator(clause.getOperator());
    String bool = clause.getBoolean();
    if (StringUtils.isNotBlank(bool)) {
      ir.setBooleanOp(bool.trim().toUpperCase(java.util.Locale.ROOT));
    }
    mapReplacement(clause.getVariable(), ir, true);
    mapReplacement(clause.getValue(), ir, false);
    return ir;
  }

  /**
   * Map a classic replacement value onto left or right of a where-clause IR entry.
   *
   * @param value classic replacement, may be {@code null}
   * @param ir target clause
   * @param left {@code true} for variable/left side; {@code false} for value/right side
   */
  private static void mapReplacement(IPSReplacementValue value, WhereClauseIr ir, boolean left) {
    if (value == null) {
      applyReplacement(ir, left, new ReplacementMapping(WhereClauseIr.KIND_OTHER, null, null));
      return;
    }
    applyReplacement(ir, left, resolveReplacement(value, ir, left));
  }

  private static void applyReplacement(
      WhereClauseIr ir, boolean left, ReplacementMapping mapping) {
    if (left) {
      ir.setLeftKind(mapping.kind());
      ir.setLeft(mapping.text());
      return;
    }
    ir.setRightKind(mapping.kind());
    ir.setRight(mapping.text());
    if (mapping.valueType() != null) {
      ir.setValueType(mapping.valueType());
    }
  }

  /**
   * Resolve kind/text/valueType for a non-null classic replacement, preserving the original
   * concrete-class precedence (concrete named replacements, literals, then value-type fallback).
   */
  private static ReplacementMapping resolveReplacement(
      IPSReplacementValue value, WhereClauseIr ir, boolean left) {
    if (value instanceof PSBackEndColumn col) {
      return columnMapping(col);
    }
    ReplacementMapping concreteNamed = concreteNamedMapping(value, ir, left);
    if (concreteNamed != null) {
      return concreteNamed;
    }
    ReplacementMapping literal = literalMapping(value);
    if (literal != null) {
      return literal;
    }
    ReplacementMapping fallbackNamed = fallbackNamedMapping(value);
    if (fallbackNamed != null) {
      return fallbackNamed;
    }
    return new ReplacementMapping(WhereClauseIr.KIND_OTHER, value.getValueText(), null);
  }

  private static ReplacementMapping columnMapping(PSBackEndColumn col) {
    String alias = col.getTable() != null ? col.getTable().getAlias() : null;
    String column = col.getColumn();
    String text =
        StringUtils.isNotBlank(alias) && StringUtils.isNotBlank(column)
            ? alias + "." + column
            : column;
    return new ReplacementMapping(WhereClauseIr.KIND_COLUMN, text, null);
  }

  private static ReplacementMapping concreteNamedMapping(
      IPSReplacementValue value, WhereClauseIr ir, boolean left) {
    if (value instanceof PSUserContext) {
      // VAL-04: authenticated user attribute (user/name, roles/rolename, ...).
      return namedMapping(WhereClauseIr.KIND_USER_CONTEXT, namedText(value));
    }
    if (value instanceof PSCgiVariable) {
      // VAL-03: CGI variables surface as HTTP headers in the native runtime;
      // HTTP_X_QA_TYPE normalizes to the X-QA-Type header name (#8351).
      return headerMapping(namedText(value));
    }
    if (value instanceof PSCookie) {
      return namedMapping(WhereClauseIr.KIND_COOKIE, namedText(value));
    }
    if (value instanceof PSContentItemStatus) {
      // VAL-05: TABLE.COLUMN over CONTENTSTATUS/WORKFLOWAPPS/STATES.
      return namedMapping(WhereClauseIr.KIND_CMS_ITEM_STATUS, namedText(value));
    }
    if (value instanceof PSSingleHtmlParameter) {
      return namedMapping(WhereClauseIr.KIND_PARAM, namedText(value));
    }
    if (value instanceof PSHtmlParameter) {
      // VAL-08: a multi-valued HTML parameter under IN/NOT IN imports as a COLLECTION source;
      // scalar comparisons keep the classic PARAM binding.
      return htmlParameterMapping(ir, left, namedText(value));
    }
    return null;
  }

  private static String namedText(IPSReplacementValue value) {
    return ((PSNamedReplacementValue) value).getName();
  }

  private static ReplacementMapping namedMapping(String kind, String text) {
    return new ReplacementMapping(kind, text, null);
  }

  private static ReplacementMapping headerMapping(String name) {
    return namedMapping(
        WhereClauseIr.KIND_HEADER, PSPipelineValueCoercion.normalizeCgiHeaderName(name));
  }

  private static ReplacementMapping htmlParameterMapping(
      WhereClauseIr ir, boolean left, String name) {
    String op =
        ir.getOperator() != null
            ? ir.getOperator().trim().toUpperCase(java.util.Locale.ROOT)
            : "";
    boolean collection =
        !left && (WhereClauseIr.OP_IN.equals(op) || WhereClauseIr.OP_NOT_IN.equals(op));
    return namedMapping(
        collection ? WhereClauseIr.KIND_COLLECTION : WhereClauseIr.KIND_PARAM, name);
  }

  private static ReplacementMapping literalMapping(IPSReplacementValue value) {
    if (value instanceof PSTextLiteral lit) {
      return new ReplacementMapping(WhereClauseIr.KIND_LITERAL, lit.getText(), null);
    }
    if (value instanceof PSNumericLiteral numeric) {
      // Canonical plain value (#8351 agy BLOCK 2): getValueText() applies the classic
      // DecimalFormat (grouping/pattern), which strict NUMBER coercion would reject.
      String text =
          numeric.getNumber() != null
              ? numeric.getNumber().toPlainString()
              : value.getValueText();
      return new ReplacementMapping(WhereClauseIr.KIND_LITERAL, text, WhereClauseIr.TYPE_NUMBER);
    }
    if (value instanceof PSDateLiteral dateLiteral) {
      // Canonical ISO instant (#8351 agy BLOCK 2): getValueText() applies the classic
      // FastDateFormat (e.g. MM/dd/yyyy), which strict DATE coercion cannot parse.
      String text =
          dateLiteral.getDate() != null
              ? java.time.Instant.ofEpochMilli(dateLiteral.getDate().getTime()).toString()
              : value.getValueText();
      return new ReplacementMapping(WhereClauseIr.KIND_LITERAL, text, WhereClauseIr.TYPE_DATE);
    }
    if (value instanceof PSLiteral) {
      // NumericDate/other literals: display/value text from replacement interface
      return new ReplacementMapping(WhereClauseIr.KIND_LITERAL, value.getValueText(), null);
    }
    return null;
  }

  /**
   * Value-type fallback for named replacements whose concrete class is not one of the classic
   * typed subclasses above. A missing value type falls through to the {@code OTHER} mapping.
   */
  private static ReplacementMapping fallbackNamedMapping(IPSReplacementValue value) {
    if (!(value instanceof PSNamedReplacementValue named)) {
      return null;
    }
    String valueType = value.getValueType();
    if (valueType == null) {
      return null;
    }
    return switch (valueType) {
      case "HtmlParameter", "SingleHtmlParameter" ->
          namedMapping(WhereClauseIr.KIND_PARAM, named.getName());
      case "UserContext" ->
          namedMapping(WhereClauseIr.KIND_USER_CONTEXT, named.getName());
      case "CgiVariable" -> headerMapping(named.getName());
      case "Cookie" -> namedMapping(WhereClauseIr.KIND_COOKIE, named.getName());
      case "ContentItemStatus" ->
          namedMapping(WhereClauseIr.KIND_CMS_ITEM_STATUS, named.getName());
      default -> null;
    };
  }

  private record ReplacementMapping(String kind, String text, String valueType) {}

  /**
   * Map classic {@link PSResultPageSet} onto IR inspect pages. Unsafe stylesheet URIs ({@code ..},
   * absolute {@code file:/} paths, cloud URLs) are skipped so one bad page does not fail the
   * application import.
   */
  private static List<PipelineResultPageIr> mapResultPages(PSResultPageSet pageSet) {
    List<PipelineResultPageIr> out = new ArrayList<>();
    if (pageSet == null) {
      return out;
    }
    PSCollection pages = pageSet.getResultPages();
    if (pages == null) {
      return out;
    }
    for (Object o : pages) {
      if (o instanceof PSResultPage page) {
        out.addAll(mapResultPage(page));
      }
    }
    return out;
  }

  private static List<PipelineResultPageIr> mapResultPage(PSResultPage page) {
    List<PipelineResultPageIr> out = new ArrayList<>();
    String stylesheet = PSPipelineResultPagePath.tryImportedStylesheetUri(page.getStyleSheet());
    if (stylesheet == null) {
      return out;
    }
    String mime = null;
    if (page.getMimeType() != null) {
      mime = PSPipelineResultPagePath.tryImportedMimeType(page.getMimeType().getValueText());
    }
    java.util.Collection<?> extensions = page.getExtensions();
    if (extensions == null || extensions.isEmpty()) {
      out.add(newResultPageIr(null, mime, stylesheet));
      return out;
    }
    for (Object ext : extensions) {
      if (ext == null) {
        continue;
      }
      String requestExtension = PSPipelineResultPagePath.tryImportedRequestExtension(String.valueOf(ext));
      if (requestExtension == null) {
        continue;
      }
      out.add(newResultPageIr(requestExtension, mime, stylesheet));
    }
    if (out.isEmpty()) {
      out.add(newResultPageIr(null, mime, stylesheet));
    }
    return out;
  }

  private static PipelineResultPageIr newResultPageIr(
      String requestExtension, String mimeType, String stylesheetUri) {
    PipelineResultPageIr ir = new PipelineResultPageIr();
    ir.setRequestExtension(requestExtension);
    ir.setMimeType(mimeType);
    ir.setStylesheetUri(stylesheetUri);
    return ir;
  }

  /**
   * First imported page that is eligible for native HTML apply ({@code .html}/{@code .htm} + {@code
   * text/html} defaults). Inspect-only XML/JSON pages are not copied onto {@code resultPage}.
   */
  private static PipelineResultPageIr firstHtmlApplyPage(List<PipelineResultPageIr> pages) {
    if (pages == null) {
      return null;
    }
    for (PipelineResultPageIr page : pages) {
      if (page == null || !page.isPresent()) {
        continue;
      }
      try {
        PSPipelineResultPagePath.requireSafeStylesheetUri(page.getStylesheetUri());
        PSPipelineResultPagePath.requireSafeRequestExtension(page.getRequestExtension());
        PSPipelineResultPagePath.requireSafeMimeType(page.getMimeType());
        return page;
      } catch (PSPipelineIrException ignored) {
        // inspect-only (non-HTML extension or mime)
      }
    }
    return null;
  }

  private static PagerStageIr mapPager(PSResultPager pager, PSPipe pipe) {
    PagerStageIr stage = new PagerStageIr();
    if (pager != null) {
      stage.setPresent(true);
      stage.setMaxRowsPerPage(pager.getMaxRowsPerPage());
      stage.setMaxPages(pager.getMaxPages());
      stage.setMaxPageLinks(pager.getMaxPageLinks());
    }
    List<PagerSortIr> sortIr = extractPagerSorts(pipe);
    if (sortIr != null) {
      stage.setSort(sortIr);
    }
    return stage;
  }

  /**
   * Ordered pager sorts from a query pipe's data selector, or {@code null} when the pipe has no
   * sorted columns (preserving the stage's default empty sort list). A non-empty sorted-columns
   * collection yields a (possibly empty after filtering) list, exactly as the inline mapping did.
   */
  private static List<PagerSortIr> extractPagerSorts(PSPipe pipe) {
    if (!(pipe instanceof PSQueryPipe qp) || qp.getDataSelector() == null) {
      return null;
    }
    PSCollection sorts = qp.getDataSelector().getSortedColumns();
    if (sorts == null || sorts.isEmpty()) {
      return null;
    }
    List<PagerSortIr> sortIr = new ArrayList<>();
    for (int i = 0; i < sorts.size(); i++) {
      PagerSortIr sort = toPagerSortIr(sorts.get(i));
      if (sort != null) {
        sortIr.add(sort);
      }
    }
    return sortIr;
  }

  private static PagerSortIr toPagerSortIr(Object entry) {
    if (!(entry instanceof PSSortedColumn col)) {
      return null;
    }
    String colText = col.getValueText();
    if (colText == null || colText.isBlank()) {
      return null;
    }
    return new PagerSortIr(colText, col.isAscending());
  }

  private static CacheStageIr mapCache(PSResourceCacheSettings settings) {
    CacheStageIr stage = new CacheStageIr();
    if (settings == null) {
      return stage;
    }
    stage.setPresent(true);
    stage.setEnabled(settings.isCachingEnabled());
    stage.setAdditionalKeys(extractCacheAdditionalKeys(settings));
    stage.setDependencies(extractCacheDependencies(settings));
    return stage;
  }

  private static List<String> extractCacheAdditionalKeys(PSResourceCacheSettings settings) {
    List<String> keys = new ArrayList<>();
    var keyIt = settings.getAdditionalKeys();
    while (keyIt != null && keyIt.hasNext()) {
      String text = cacheKeyText(keyIt.next());
      if (text != null) {
        keys.add(text);
      }
    }
    return keys;
  }

  private static String cacheKeyText(Object entry) {
    if (!(entry instanceof IPSReplacementValue val) || val.getValueDisplayText() == null) {
      return null;
    }
    String text = val.getValueDisplayText().trim();
    return text.isEmpty() ? null : text;
  }

  private static List<String> extractCacheDependencies(PSResourceCacheSettings settings) {
    List<String> deps = new ArrayList<>();
    var depIt = settings.getDependencies();
    while (depIt != null && depIt.hasNext()) {
      String text = cacheDependencyText(depIt.next());
      if (text != null) {
        deps.add(text);
      }
    }
    return deps;
  }

  private static String cacheDependencyText(Object entry) {
    if (entry == null) {
      return null;
    }
    String text = entry.toString().trim();
    return text.isEmpty() ? null : text;
  }

  private static UpdaterStageIr mapUpdater(PSDataSynchronizer sync) {
    UpdaterStageIr stage = new UpdaterStageIr();
    if (sync == null) {
      return stage;
    }
    stage.setPresent(true);
    stage.setAllowInsert(sync.isInsertingAllowed());
    stage.setAllowUpdate(sync.isUpdatingAllowed());
    stage.setAllowDelete(sync.isDeletingAllowed());
    PSCollection cols = sync.getUpdateColumns();
    stage.setUpdateColumnCount(cols != null ? cols.size() : 0);
    stage.setKeyColumns(extractKeyColumnNames(cols));
    return stage;
  }

  /**
   * Ordered backend key column names from classic update columns (UPD-02). Only entries flagged
   * {@code isKey} contribute; updateable-only columns are identity-neutral. Null-safe: malformed
   * entries are skipped, never failing the import.
   */
  private static List<String> extractKeyColumnNames(PSCollection cols) {
    List<String> keys = new ArrayList<>();
    if (cols == null) {
      return keys;
    }
    for (int i = 0; i < cols.size(); i++) {
      Object entry = cols.get(i);
      if (!(entry instanceof PSUpdateColumn update)) {
        continue;
      }
      if (!update.isKey()) {
        continue;
      }
      PSBackEndColumn backend = update.getColumn();
      if (backend == null || StringUtils.isBlank(backend.getColumn())) {
        continue;
      }
      keys.add(backend.getColumn().trim());
    }
    return keys;
  }

  private static String emptyToNull(String s) {
    return StringUtils.isBlank(s) ? null : s;
  }
}
