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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.hooks.IPSPipelineLifecycleExit;
import com.percussion.services.pipeline.hooks.PSPipelineBuiltinExits;
import com.percussion.services.pipeline.hooks.PSPipelineDefaultHookInvoker;
import com.percussion.services.pipeline.hooks.PSPipelineHookCondition;
import com.percussion.services.pipeline.hooks.PSPipelineHookExecutor;
import com.percussion.services.pipeline.hooks.PSPipelineHookParameterResolver;
import com.percussion.services.pipeline.hooks.PSPipelineHooksValidator;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Unit tests for lifecycle hooks: conditions, named params, validation, executor, built-ins. */
@DisplayName("Pipeline lifecycle hooks model / runtime pieces (HOK-01..06, CND-03)")
class PSPipelineLifecycleHooksTest {

  /** Public nested Java exit used to verify class-name resolution by the default invoker. */
  public static class RecordingExit implements IPSPipelineLifecycleExit {
    @Override
    public void execute(com.percussion.services.pipeline.hooks.PipelineHookInvocation invocation) {
      if (invocation.getResult() != null) {
        invocation
            .getResult()
            .getMeta()
            .put("classExitName", invocation.getParameters().get("name"));
      }
    }
  }

  @Test
  @DisplayName("condition evaluator: blank always matches; comparisons, exists, meta, quotes")
  void condition_evaluatesComparisonsExistsAndMeta() {
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("TYPE", "locale");
    params.put("COUNT", 3);
    Map<String, Object> meta = Map.of("adapterType", "HTTP");

    assertTrue(PSPipelineHookCondition.matches(null, params, null));
    assertTrue(PSPipelineHookCondition.matches("   ", params, null));
    assertTrue(PSPipelineHookCondition.matches("TYPE == locale", params, null));
    assertTrue(PSPipelineHookCondition.matches("TYPE == 'locale'", params, null));
    assertTrue(PSPipelineHookCondition.matches("TYPE != \"workflow\"", params, null));
    assertTrue(PSPipelineHookCondition.matches("COUNT >= 3", params, null));
    assertTrue(PSPipelineHookCondition.matches("COUNT < 3.5", params, null));
    assertTrue(PSPipelineHookCondition.matches("TYPE contains cal", params, null));
    assertTrue(PSPipelineHookCondition.matches("TYPE exists", params, null));
    assertTrue(PSPipelineHookCondition.matches("MISSING notExists", params, null));
    assertTrue(PSPipelineHookCondition.matches("param.TYPE == locale", params, null));
    assertTrue(PSPipelineHookCondition.matches("meta.adapterType == HTTP", params, meta));

    assertFalse(PSPipelineHookCondition.matches("TYPE == workflow", params, null));
    assertFalse(PSPipelineHookCondition.matches("MISSING == x", params, null));
    assertFalse(PSPipelineHookCondition.matches("MISSING != x", params, null));
    assertFalse(PSPipelineHookCondition.matches("meta.adapterType == HTTP", params, null));
    assertFalse(PSPipelineHookCondition.matches("COUNT > 10", params, null));
    assertFalse(PSPipelineHookCondition.matches("TYPE exists", null, null));
  }

  @Test
  @DisplayName("condition parser rejects malformed expressions fail-closed")
  void condition_rejectsMalformedSyntax() {
    assertThrows(
        IllegalArgumentException.class, () -> PSPipelineHookCondition.validate("TYPE ~= locale"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineHookCondition.validate("TYPE == 'unterminated"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineHookCondition.validate("TYPE == locale extra"));
    assertThrows(
        IllegalArgumentException.class, () -> PSPipelineHookCondition.validate("1BAD == x"));
    assertThrows(IllegalArgumentException.class, () -> PSPipelineHookCondition.validate("TYPE == "));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineHookCondition.validate("cms.BOGUS.COLUMN == x"));
    assertThrows(
        IllegalArgumentException.class, () -> PSPipelineHookCondition.validate("cms.CONTENTSTATUS == x"));
  }

  @Test
  @DisplayName("condition evaluator supports Value-system subjects (#8552)")
  void condition_evaluatesValueSystemSubjects() {
    PipelineExecuteRequest request = PipelineExecuteRequest.empty();
    request.setUserContext(
        Map.of("name", "nate", "roles", List.of("Admin", "Translations_Team")));
    request.setHeaders(Map.of("X-QA-Role", "editor"));
    request.setCookies(Map.of("perc_qa", "on"));
    request.setCmsItemStatus(
        Map.of("CONTENTSTATUS.CREATEDBY", "nate", "STATES.STATENAME", "Live"));

    assertTrue(PSPipelineHookCondition.matches("user.name == nate", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches("user.roles contains Admin", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches(
            "user.roles contains Translations", Map.of(), null, request));
    assertFalse(
        PSPipelineHookCondition.matches("user.roles contains Guest", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches("header.X-QA-Role == editor", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches(
            "header.HTTP_X_QA_ROLE == editor", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches("cookie.perc_qa == on", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches(
            "cms.CONTENTSTATUS.CREATEDBY == nate", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches(
            "cms.STATES.STATENAME == Live", Map.of(), null, request));
    assertFalse(
        PSPipelineHookCondition.matches("user.name == nate", Map.of(), null, null));
    assertTrue(
        PSPipelineHookCondition.matches("user.roles exists", Map.of(), null, request));
    assertTrue(
        PSPipelineHookCondition.matches("cookie.missing notExists", Map.of(), null, request));
  }

  @Test
  @DisplayName("named parameters resolve typed literals and request-param values")
  void parameterResolver_resolvesTypedNamedValues() throws Exception {
    Map<String, Object> request = new LinkedHashMap<>();
    request.put("rawNumber", "42");
    request.put("rawBool", "TRUE");
    request.put("typed", 7);

    PipelineHookParamIr label = new PipelineHookParamIr("label", "hello");
    PipelineHookParamIr count =
        new PipelineHookParamIr("count", "12");
    count.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    PipelineHookParamIr flag = new PipelineHookParamIr("flag", "true");
    flag.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    PipelineHookParamIr reqNum = new PipelineHookParamIr("reqNum", "rawNumber");
    reqNum.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    reqNum.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    PipelineHookParamIr reqBool = new PipelineHookParamIr("reqBool", "rawBool");
    reqBool.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    reqBool.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    PipelineHookParamIr reqMissing = new PipelineHookParamIr("reqMissing", "nope");
    reqMissing.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);

    Map<String, Object> resolved =
        PSPipelineHookParameterResolver.resolve(
            List.of(label, count, flag, reqNum, reqBool, reqMissing), request);

    assertEquals("hello", resolved.get("label"));
    assertEquals(12L, resolved.get("count"));
    assertEquals(Boolean.TRUE, resolved.get("flag"));
    assertEquals(42L, resolved.get("reqNum"));
    assertEquals(Boolean.TRUE, resolved.get("reqBool"));
    assertTrue(resolved.containsKey("reqMissing"));
    assertNull(resolved.get("reqMissing"));
  }

  @Test
  @DisplayName("parameter resolver rejects bad coercions and duplicate names")
  void parameterResolver_rejectsBadValues() throws Exception {
    PipelineHookParamIr badNumber = new PipelineHookParamIr("n", "abc");
    badNumber.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHookParameterResolver.resolve(List.of(badNumber), Map.of()));
    assertTrue(ex.getMessage().contains("not numeric"), ex.getMessage());

    PipelineHookParamIr badBool = new PipelineHookParamIr("b", "yes");
    badBool.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHookParameterResolver.resolve(List.of(badBool), Map.of()));

    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineHookParameterResolver.resolve(
                List.of(new PipelineHookParamIr("a", "1"), new PipelineHookParamIr("a", "2")),
                Map.of()));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHookParameterResolver.resolve(List.of(new PipelineHookParamIr("", "x")), Map.of()));

    PipelineHookParamIr nullNumber = new PipelineHookParamIr("n", null);
    nullNumber.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHookParameterResolver.resolve(List.of(nullNumber), Map.of()));
    PipelineHookParamIr nullBoolean = new PipelineHookParamIr("b", null);
    nullBoolean.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHookParameterResolver.resolve(List.of(nullBoolean), Map.of()));

    Map<String, Object> missing = new java.util.HashMap<>();
    missing.put("absent", null);
    PipelineHookParamIr missingRequestNumber = new PipelineHookParamIr("r", "absent");
    missingRequestNumber.setSource(PipelineHookParamIr.SOURCE_REQUEST_PARAM);
    missingRequestNumber.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    assertNull(
        PSPipelineHookParameterResolver.resolve(List.of(missingRequestNumber), missing).get("r"));
  }

  @Test
  @DisplayName("named parameters resolve Value-system sources and DATE values (#8552)")
  void parameterResolver_resolvesValueSystemSourcesAndDate() throws Exception {
    PipelineExecuteRequest request = PipelineExecuteRequest.empty();
    request.setParams(Map.of("createdAt", "2026-02-03"));
    request.setUserContext(
        Map.of("name", "nate", "roles", List.of("Admin", "Translations_Team")));
    request.setHeaders(Map.of("X-QA-Role", "editor"));
    request.setCookies(Map.of("perc_qa", "on"));
    request.setCmsItemStatus(
        Map.of("CONTENTSTATUS.CREATEDBY", "nate", "STATES.STATENAME", "Live"));

    PipelineHookParamIr user = sourceParam("userName", "name", "USER_CONTEXT");
    PipelineHookParamIr header = sourceParam("role", "HTTP_X_QA_ROLE", "HEADER");
    PipelineHookParamIr cookie = sourceParam("qaCookie", "perc_qa", "COOKIE");
    PipelineHookParamIr cms =
        sourceParam("createdBy", "CONTENTSTATUS.CREATEDBY", "CMS_ITEM_STATUS");
    PipelineHookParamIr dateLiteral = new PipelineHookParamIr("stamp", "2026-01-15T10:30:00Z");
    dateLiteral.setValueType(PipelineHookParamIr.TYPE_DATE);
    PipelineHookParamIr dateParam = sourceParam("createdAt", "createdAt", "REQUEST_PARAM");
    dateParam.setValueType(PipelineHookParamIr.TYPE_DATE);
    PipelineHookParamIr missing = sourceParam("missingUser", "noSuchKey", "USER_CONTEXT");

    Map<String, Object> resolved =
        PSPipelineHookParameterResolver.resolve(
            List.of(user, header, cookie, cms, dateLiteral, dateParam, missing),
            request.getParams(),
            request);

    assertEquals("nate", resolved.get("userName"));
    assertEquals("editor", resolved.get("role"));
    assertEquals("on", resolved.get("qaCookie"));
    assertEquals("nate", resolved.get("createdBy"));
    assertEquals(
        java.sql.Timestamp.from(java.time.Instant.parse("2026-01-15T10:30:00Z")),
        resolved.get("stamp"));
    assertEquals(
        java.sql.Timestamp.valueOf("2026-02-03 00:00:00"), resolved.get("createdAt"));
    assertTrue(resolved.containsKey("missingUser"));
    assertNull(resolved.get("missingUser"));

    PipelineHookParamIr badCms = sourceParam("bad", "BOGUS.COLUMN", "CMS_ITEM_STATUS");
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineHookParameterResolver.resolve(
                List.of(badCms), request.getParams(), request));
    PipelineHookParamIr badDate = new PipelineHookParamIr("badDate", "not-a-date");
    badDate.setValueType(PipelineHookParamIr.TYPE_DATE);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHookParameterResolver.resolve(List.of(badDate), Map.of()));
  }

  @Test
  @DisplayName("validator accepts Value-system sources and DATE, rejects bad shapes (#8552)")
  void validator_acceptsValueSystemSourcesAndDate() throws Exception {
    PipelineHooksIr valid = new PipelineHooksIr();
    PipelineHookIr hook = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    hook.setCondition("user.roles contains Admin");
    PipelineHookParamIr user = sourceParam("userName", "name", "USER_CONTEXT");
    PipelineHookParamIr header = sourceParam("role", "X-QA-Role", "HEADER");
    PipelineHookParamIr cookie = sourceParam("qaCookie", "perc_qa", "COOKIE");
    PipelineHookParamIr cms =
        sourceParam("createdBy", "CONTENTSTATUS.CREATEDBY", "CMS_ITEM_STATUS");
    PipelineHookParamIr date = new PipelineHookParamIr("stamp", "2026-01-15");
    date.setValueType(PipelineHookParamIr.TYPE_DATE);
    hook.setParameters(List.of(user, header, cookie, cms, date));
    valid.setPost(List.of(hook));
    PSPipelineHooksValidator.validate(valid);

    PipelineHookIr blankHeader = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    blankHeader.setParameters(List.of(sourceParam("role", " ", "HEADER")));
    assertInvalid(blankHeader);
    PipelineHookIr badCms = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    badCms.setParameters(List.of(sourceParam("createdBy", "BOGUS.COLUMN", "CMS_ITEM_STATUS")));
    assertInvalid(badCms);
    PipelineHookIr badDate = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    PipelineHookParamIr badDateParam = new PipelineHookParamIr("when", "not-a-date");
    badDateParam.setValueType(PipelineHookParamIr.TYPE_DATE);
    badDate.setParameters(List.of(badDateParam));
    assertInvalid(badDate);
    PipelineHookIr badCondition = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    badCondition.setCondition("cms.BOGUS.COLUMN == x");
    assertInvalid(badCondition);
  }

  @Test
  @DisplayName("executor resolves Value-system params and gates hooks by Value-system conditions")
  void executor_resolvesValueSystemParamsAndConditions() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("valueHooksApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setUserContext(Map.of("name", "nate", "roles", List.of("Admin")));
    req.setHeaders(Map.of("X-QA-Role", "editor"));
    PipelineHookContextFixture fixture = new PipelineHookContextFixture(doc, res, req);
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName("valueHooksApp");

    PSPipelineHookExecutor executor = new PSPipelineHookExecutor();

    // Post-hook stamps createdBy from USER_CONTEXT and a Date value when the role gate matches.
    PipelineHookIr stamp = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    stamp.setCondition("user.roles contains Admin");
    PipelineHookParamIr createdBy = sourceParam("createdBy", "name", "USER_CONTEXT");
    PipelineHookParamIr stampDate = new PipelineHookParamIr("stampDate", "2026-01-15");
    stampDate.setValueType(PipelineHookParamIr.TYPE_DATE);
    stamp.setParameters(List.of(createdBy, stampDate));
    // A second post-hook conditioned on a header that does not match stays skipped (no failure).
    PipelineHookIr skipped = hookWithRef(PSPipelineBuiltinExits.REF_FAIL);
    skipped.setCondition("header.X-QA-Role == nobody");
    executor.runPost(List.of(stamp, skipped), fixture.context, result, null);
    assertEquals("nate", result.getMeta().get("hook.createdBy"));
    assertTrue(result.getMeta().get("hook.stampDate") instanceof java.sql.Timestamp);
    assertTrue(
        result.getMeta().keySet().stream().noneMatch(k -> k.startsWith("hook.message")),
        "skipped FAIL hook must not run: " + result.getMeta());
    assertTrue(
        fixture.context.getHookTrace().stream().anyMatch(t -> t.contains("skipped (condition)")),
        "skipped hook trace recorded: " + fixture.context.getHookTrace());

    // Pre-hook writes a Value-system parameter into request params (Scenario P2 createdBy).
    PipelineHookIr setCreatedBy = hookWithRef(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    setCreatedBy.setCondition("header.X-QA-Role == editor");
    setCreatedBy.setParameters(List.of(sourceParam("createdBy", "name", "USER_CONTEXT")));
    executor.runPre(List.of(setCreatedBy), fixture.context, null);
    assertEquals("nate", req.getParams().get("createdBy"));
  }

  private static PipelineHookParamIr sourceParam(String name, String value, String source) {
    PipelineHookParamIr param = new PipelineHookParamIr(name, value);
    param.setSource(source);
    return param;
  }

  @Test
  @DisplayName("validator rejects blank/unsafe refs, bad policies, conditions, params")
  void validator_acceptsValidAndRejectsInvalid() throws Exception {
    PipelineHooksIr valid = new PipelineHooksIr();
    PipelineHookIr ok = new PipelineHookIr();
    ok.setExtensionRef(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    ok.setCondition("TYPE == locale");
    ok.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    PipelineHookParamIr p = new PipelineHookParamIr("mode", "run");
    ok.setParameters(List.of(p));
    valid.setPre(List.of(ok));
    PSPipelineHooksValidator.validate(valid);

    assertInvalid(hookWithRef(""));
    assertInvalid(hookWithRef("../bad"));
    assertInvalid(hookWithRef("a//b"));
    PipelineHookIr badPolicy = hookWithRef("builtin/pipeline/sys_fail");
    badPolicy.setOnError("IGNORE");
    assertInvalid(badPolicy);
    PipelineHookIr badCond = hookWithRef("builtin/pipeline/sys_fail");
    badCond.setCondition("TYPE ~= x");
    assertInvalid(badCond);
    PipelineHookIr dupParams = hookWithRef("builtin/pipeline/sys_setRequestParam");
    dupParams.setParameters(
        List.of(new PipelineHookParamIr("a", "1"), new PipelineHookParamIr("a", "2")));
    assertInvalid(dupParams);
    PipelineHookIr badSource = hookWithRef("builtin/pipeline/sys_setRequestParam");
    PipelineHookParamIr badSourceParam = new PipelineHookParamIr("a", "1");
    badSourceParam.setSource("BOGUS");
    badSource.setParameters(List.of(badSourceParam));
    assertInvalid(badSource);
    PipelineHookIr badNumber = hookWithRef("builtin/pipeline/sys_setRequestParam");
    PipelineHookParamIr badNumberParam = new PipelineHookParamIr("a", "abc");
    badNumberParam.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    badNumber.setParameters(List.of(badNumberParam));
    assertInvalid(badNumber);
    PipelineHookIr nullNumber = hookWithRef("builtin/pipeline/sys_setRequestParam");
    PipelineHookParamIr nullNumberParam = new PipelineHookParamIr("a", null);
    nullNumberParam.setValueType(PipelineHookParamIr.TYPE_NUMBER);
    nullNumber.setParameters(List.of(nullNumberParam));
    assertInvalid(nullNumber);
    PipelineHookIr nullBoolean = hookWithRef("builtin/pipeline/sys_setRequestParam");
    PipelineHookParamIr nullBooleanParam = new PipelineHookParamIr("a", null);
    nullBooleanParam.setValueType(PipelineHookParamIr.TYPE_BOOLEAN);
    nullBoolean.setParameters(List.of(nullBooleanParam));
    assertInvalid(nullBoolean);
    PipelineHooksIr nullHook = new PipelineHooksIr();
    List<PipelineHookIr> pre = new ArrayList<>();
    pre.add(null);
    nullHook.setPre(pre);
    assertThrows(PSPipelineIrException.class, () -> PSPipelineHooksValidator.validate(nullHook));
  }

  private static PipelineHookIr hookWithRef(String ref) {
    PipelineHookIr hook = new PipelineHookIr();
    hook.setExtensionRef(ref);
    return hook;
  }

  private static void assertInvalid(PipelineHookIr hook) {
    PipelineHooksIr hooks = new PipelineHooksIr();
    hooks.setPre(List.of(hook));
    assertThrows(PSPipelineIrException.class, () -> PSPipelineHooksValidator.validate(hooks));
  }

  @Test
  @DisplayName("executor sees request/meta map replacements made by an earlier hook")
  void executor_readsReplacedRequestAndMetaMapsBetweenHooks() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("replaceApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    PipelineHookContextFixture fixture = new PipelineHookContextFixture(doc, res, req);
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName("replaceApp");

    Map<String, IPSPipelineLifecycleExit> exits = new LinkedHashMap<>();
    exits.put(
        "test/replaceParams",
        inv -> {
          Map<String, Object> next = new LinkedHashMap<>(inv.getRequest().getParams());
          next.put("flag", "yes");
          inv.getRequest().setParams(next);
        });
    exits.put(
        "test/replaceMeta",
        inv -> {
          Map<String, Object> next = new LinkedHashMap<>(inv.getResult().getMeta());
          next.put("adapterType", "HTTP");
          inv.getResult().setMeta(next);
        });
    exits.put(
        "test/alpha",
        inv -> {
          if (inv.getResult() != null) {
            inv.getResult().getMeta().put("alphaRan", true);
          }
        });
    PSPipelineHookExecutor executor =
        new PSPipelineHookExecutor(new PSPipelineDefaultHookInvoker(exits));

    PipelineHookIr setParams = hookWithRef("test/replaceParams");
    PipelineHookIr dependentPre = hookWithRef("test/alpha");
    dependentPre.setCondition("flag exists");
    List<String> preStages = new ArrayList<>();
    executor.runPre(
        List.of(setParams, dependentPre),
        fixture.context,
        (name, status, detail) -> preStages.add(name + ":" + status + ":" + detail));
    assertEquals(List.of("preHook:ok:test/replaceParams", "preHook:ok:test/alpha"), preStages);

    PipelineHookIr replaceMeta = hookWithRef("test/replaceMeta");
    PipelineHookIr dependentPost = hookWithRef("test/alpha");
    dependentPost.setCondition("meta.adapterType == HTTP");
    executor.runPost(List.of(replaceMeta, dependentPost), fixture.context, result, null);
    assertEquals(Boolean.TRUE, result.getMeta().get("alphaRan"));
  }

  @Test
  @DisplayName("default invoker resolves a Java exit class implementing IPSPipelineLifecycleExit")
  void defaultInvoker_resolvesClassImplementingExit() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("classExitApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineHookContextFixture fixture =
        new PipelineHookContextFixture(doc, res, PipelineExecuteRequest.empty());
    PipelineExecuteResult result = new PipelineExecuteResult();
    PipelineHookIr hook = hookWithRef(RecordingExit.class.getName());
    new PSPipelineDefaultHookInvoker()
        .invoke(
            new com.percussion.services.pipeline.hooks.PipelineHookInvocation(
                "post", hook, Map.of("name", "resolved"), fixture.context, result));
    assertEquals("resolved", result.getMeta().get("classExitName"));
  }

  @Test
  @DisplayName("built-in exits: set request param, mark result, fail with message")
  void builtins_behavePerContract() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("hookApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    PipelineHookContextFixture fixture = new PipelineHookContextFixture(doc, res, req);
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName("hookApp");

    PSPipelineDefaultHookInvoker invoker = new PSPipelineDefaultHookInvoker();
    PipelineHookIr setParam = hookWithRef(PSPipelineBuiltinExits.REF_SET_REQUEST_PARAM);
    setParam.setParameters(List.of(new PipelineHookParamIr("mode", "run")));
    invoker.invoke(
        new com.percussion.services.pipeline.hooks.PipelineHookInvocation(
            "pre", setParam, Map.of("mode", "run"), fixture.context, null));
    assertEquals("run", req.getParams().get("mode"));
    assertTrue(fixture.context.getHookTrace().stream().anyMatch(t -> t.contains(REF_NAME_SET)));

    PipelineHookIr mark = hookWithRef(PSPipelineBuiltinExits.REF_MARK_RESULT);
    mark.setParameters(List.of(new PipelineHookParamIr("tag", "post-ok")));
    invoker.invoke(
        new com.percussion.services.pipeline.hooks.PipelineHookInvocation(
            "post", mark, Map.of("tag", "post-ok"), fixture.context, result));
    assertEquals("post-ok", result.getMeta().get("hook.tag"));

    PipelineHookIr fail = hookWithRef(PSPipelineBuiltinExits.REF_FAIL);
    fail.setParameters(List.of(new PipelineHookParamIr("message", "boom")));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                invoker.invoke(
                    new com.percussion.services.pipeline.hooks.PipelineHookInvocation(
                        "pre", fail, Map.of("message", "boom"), fixture.context, null)));
    assertTrue(ex.getMessage().contains("sys_fail: boom"), ex.getMessage());

    PSPipelineIrException wrongPhase =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                invoker.invoke(
                    new com.percussion.services.pipeline.hooks.PipelineHookInvocation(
                        "post", setParam, Map.of("mode", "run"), fixture.context, result)));
    assertTrue(wrongPhase.getMessage().contains("pre hooks only"), wrongPhase.getMessage());
  }

  private static final String REF_NAME_SET = "sys_setRequestParam";

  @Test
  @DisplayName("executor: ordered pre/post hooks, condition skip, param resolution, traces")
  void executor_runsOrderedConditionally() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("execApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineExecuteRequest req = PipelineExecuteRequest.ofParams(Map.of("runMode", "yes"));
    PipelineHookContextFixture fixture = new PipelineHookContextFixture(doc, res, req);
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setAppName("execApp");

    List<String> invocations = new ArrayList<>();
    Map<String, IPSPipelineLifecycleExit> exits = new LinkedHashMap<>();
    exits.put(
        "test/alpha",
        inv ->
            invocations.add(
                "alpha:" + inv.getPhase() + ":" + inv.getParameters().get("mode")));
    exits.put(
        "test/beta",
        inv -> {
          invocations.add("beta:" + inv.getPhase());
          if (inv.getResult() != null) {
            inv.getResult().getMeta().put("betaRan", true);
          }
        });
    PSPipelineHookExecutor executor =
        new PSPipelineHookExecutor(new PSPipelineDefaultHookInvoker(exits));

    PipelineHookIr pre = hookWithRef("test/alpha");
    PipelineHookParamIr modeParam = new PipelineHookParamIr("mode", "literal-mode");
    pre.setParameters(List.of(modeParam));
    pre.setCondition("runMode == yes");
    PipelineHookIr skipped = hookWithRef("test/beta");
    skipped.setCondition("runMode == no");

    List<String> stageLabels = new ArrayList<>();
    executor.runPre(
        List.of(pre, skipped),
        fixture.context,
        (name, status, detail) -> stageLabels.add(name + ":" + status + ":" + detail));
    assertEquals(List.of("alpha:pre:literal-mode"), invocations);

    PipelineHookIr post = hookWithRef("test/beta");
    executor.runPost(List.of(post), fixture.context, result, null);
    assertEquals(List.of("alpha:pre:literal-mode", "beta:post"), invocations);
    assertEquals(Boolean.TRUE, result.getMeta().get("betaRan"));
    assertEquals(2, stageLabels.size());
    assertEquals("preHook:ok:test/alpha", stageLabels.get(0));
    assertEquals("preHook:skipped:test/beta", stageLabels.get(1));
    assertTrue(
        fixture.context.getHookTrace().stream()
            .anyMatch(t -> t.equals("pre:hook test/alpha ok")));
    assertTrue(
        fixture.context.getHookTrace().stream()
            .anyMatch(t -> t.contains("pre:hook test/beta skipped (condition)")));
    assertTrue(
        fixture.context.getHookTrace().stream().anyMatch(t -> t.equals("post:hook test/beta ok")));
  }

  @Test
  @DisplayName("executor: FAIL fails the pipeline; CONTINUE records trace and continues")
  void executor_appliesErrorPolicy() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("policyApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("R");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    PipelineHookContextFixture fixture =
        new PipelineHookContextFixture(doc, res, PipelineExecuteRequest.empty());
    PipelineExecuteResult result = new PipelineExecuteResult();
    PSPipelineHookExecutor executor = new PSPipelineHookExecutor();

    PipelineHookIr fail = hookWithRef(PSPipelineBuiltinExits.REF_FAIL);
    fail.setParameters(List.of(new PipelineHookParamIr("message", "kaboom")));
    PSPipelineIrException ex =
        assertThrows(PSPipelineIrException.class, () -> executor.runPre(List.of(fail), fixture.context, null));
    assertTrue(ex.getMessage().contains("pre lifecycle hook"), ex.getMessage());
    assertTrue(ex.getMessage().contains("sys_fail: kaboom"), ex.getMessage());

    PipelineHookIr continueHook = hookWithRef(PSPipelineBuiltinExits.REF_FAIL);
    continueHook.setParameters(List.of(new PipelineHookParamIr("message", "soft")));
    continueHook.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    List<String> stageLabels = new ArrayList<>();
    executor.runPre(
        List.of(continueHook),
        fixture.context,
        (name, status, detail) -> stageLabels.add(name + ":" + status + ":" + detail));
    assertTrue(
        fixture.context.getHookTrace().stream()
            .anyMatch(t -> t.contains("error continued: builtin/pipeline/sys_fail: soft")));
    assertEquals(List.of("preHook:continued:builtin/pipeline/sys_fail"), stageLabels);

    // Post hook failure fails unless CONTINUE is declared.
    List<String> postStages = new ArrayList<>();
    executor.runPost(
        List.of(continueHook),
        fixture.context,
        result,
        (name, status, detail) -> postStages.add(name + ":" + status + ":" + detail));
    assertEquals(List.of("postHook:continued:builtin/pipeline/sys_fail"), postStages);
  }

  private static final class PipelineHookContextFixture {
    final com.percussion.services.pipeline.hooks.PipelineHookContext context;

    PipelineHookContextFixture(
        PipelineIrDocument doc, PipelineResourceIr res, PipelineExecuteRequest req) {
      this.context =
          new com.percussion.services.pipeline.hooks.PipelineHookContext(doc, res, req);
    }
  }
}
