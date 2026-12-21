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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSCloneOverrideField;
import com.percussion.design.objectstore.PSConditionalEffect;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionParamValue;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.extension.PSExtensionRef;
import com.percussion.rest.relationshiptypes.RelationshipType;
import com.percussion.rest.relationshiptypes.RelationshipTypeCloneOverride;
import com.percussion.rest.relationshiptypes.RelationshipTypeEffect;
import com.percussion.rest.relationshiptypes.RelationshipTypeEffectCondition;
import com.percussion.rest.relationshiptypes.RelationshipTypeProperty;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * SY-03 Admin POST create / PUT update / DELETE user relationship types via {@code
 * IPSSystemDesignWs}. Admin only; system types are 409.
 */
@Tag("UnitTest")
class RelationshipTypeAdaptorWriteTest {

  private IPSSystemDesignWs designWs;
  private RelationshipTypeAdaptor adaptor;
  private final Map<String, PSRelationshipConfig> store = new HashMap<>();
  private final AtomicInteger nextId = new AtomicInteger(100);

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");

    designWs = mock(IPSSystemDesignWs.class);
    adaptor = new RelationshipTypeAdaptor(designWs, () -> true);

    when(designWs.findRelationshipTypes(any(), isNull()))
        .thenAnswer(
            inv -> {
              String name = inv.getArgument(0);
              List<IPSCatalogSummary> out = new ArrayList<>();
              for (PSRelationshipConfig cfg : store.values()) {
                if (cfg == null) {
                  continue;
                }
                if (name == null
                    || name.isBlank()
                    || name.equalsIgnoreCase(cfg.getName())) {
                  out.add(toSummary(cfg));
                }
              }
              return out;
            });

    when(designWs.loadRelationshipTypes(anyList(), anyBoolean(), anyBoolean(), any(), any()))
        .thenAnswer(
            inv -> {
              List<IPSGuid> ids = inv.getArgument(0);
              List<PSRelationshipConfig> out = new ArrayList<>();
              for (IPSGuid id : ids) {
                for (PSRelationshipConfig cfg : store.values()) {
                  if (cfg.isAssinedId() && cfg.getGUID().equals(id)) {
                    out.add(cfg);
                    break;
                  }
                }
              }
              return out;
            });

    when(designWs.createRelationshipTypes(anyList(), anyList(), any(), any()))
        .thenAnswer(
            inv -> {
              List<String> names = inv.getArgument(0);
              List<String> categories = inv.getArgument(1);
              List<PSRelationshipConfig> created = new ArrayList<>();
              for (int i = 0; i < names.size(); i++) {
                PSRelationshipConfig cfg =
                    new PSRelationshipConfig(
                        names.get(i),
                        PSRelationshipConfig.RS_TYPE_USER,
                        categories.get(i));
                cfg.setId(nextId.getAndIncrement());
                store.put(cfg.getName().toLowerCase(), cfg);
                created.add(cfg);
              }
              return created;
            });

    doAnswer(
            inv -> {
              List<PSRelationshipConfig> configs = inv.getArgument(0);
              for (PSRelationshipConfig cfg : configs) {
                if (cfg != null && cfg.getName() != null) {
                  store.put(cfg.getName().toLowerCase(), cfg);
                }
              }
              return null;
            })
        .when(designWs)
        .saveRelationshipTypes(anyList(), anyBoolean(), any(), any());

    doAnswer(
            inv -> {
              List<IPSGuid> ids = inv.getArgument(0);
              store
                  .entrySet()
                  .removeIf(
                      e -> {
                        PSRelationshipConfig cfg = e.getValue();
                        if (cfg == null || !cfg.isAssinedId()) {
                          return false;
                        }
                        for (IPSGuid id : ids) {
                          if (cfg.getGUID().equals(id)) {
                            return true;
                          }
                        }
                        return false;
                      });
              return null;
            })
        .when(designWs)
        .deleteRelationshipTypes(anyList(), anyBoolean(), any(), any());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void create_persistsUserTypeAndRoundTrips() throws Exception {
    RelationshipType body = userBody("MyUserRel");
    body.setLabel("My User Rel");
    body.setDescription("created via REST");

    RelationshipType out = adaptor.createRelationshipType(body);

    assertEquals("MyUserRel", out.getName());
    assertEquals("My User Rel", out.getLabel());
    assertEquals("created via REST", out.getDescription());
    assertTrue(out.isUserType());
    assertFalse(out.isSystemType());
    assertEquals(PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY, out.getCategory());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertNotNull(fetched);
    assertEquals("My User Rel", fetched.getLabel());

    ArgumentCaptor<List> namesCap = ArgumentCaptor.forClass(List.class);
    ArgumentCaptor<List> catsCap = ArgumentCaptor.forClass(List.class);
    verify(designWs).createRelationshipTypes(namesCap.capture(), catsCap.capture(), any(), any());
    assertEquals(List.of("MyUserRel"), namesCap.getValue());
    assertEquals(
        List.of(PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY), catsCap.getValue());
  }

  @Test
  void create_acceptsCategoryLabel() {
    RelationshipType body = userBody("MyUserRel");
    body.setCategory("Active Assembly");
    RelationshipType out = adaptor.createRelationshipType(body);
    assertEquals(PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY, out.getCategory());
  }

  @Test
  void create_copyFromSystemCopiesMutableFields() {
    PSRelationshipConfig system =
        new PSRelationshipConfig(
            "ActiveAssembly",
            PSRelationshipConfig.RS_TYPE_SYSTEM,
            PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY);
    system.setId(1);
    system.setLabel("Active Assembly");
    system.setDescription("system desc");
    PSExtensionRef ref = new PSExtensionRef("Java/global/percussion/generic/sys_Literal");
    system.setEffects(
        List.of(new PSConditionalEffect(new PSExtensionCall(ref, new PSExtensionParamValue[0])))
            .iterator());
    store.put(system.getName().toLowerCase(), system);

    RelationshipType body = new RelationshipType();
    body.setName("CopiedRel");
    body.setCopyFrom("ActiveAssembly");

    RelationshipType out = adaptor.createRelationshipType(body);

    assertEquals("CopiedRel", out.getName());
    assertTrue(out.isUserType());
    assertFalse(out.isSystemType());
    assertEquals("Active Assembly", out.getLabel());
    assertEquals("system desc", out.getDescription());
    assertEquals(PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY, out.getCategory());
  }

  @Test
  void create_duplicateIs409() {
    seedUser("MyUserRel");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createRelationshipType(userBody("MyUserRel")));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createRelationshipTypes(anyList(), anyList(), any(), any());
  }

  @Test
  void create_blankNameThrows400() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.createRelationshipType(null));
    RelationshipType blank = new RelationshipType();
    blank.setName("  ");
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.createRelationshipType(blank));
    assertTrue(ex.getMessage().contains("name is required"));
  }

  @Test
  void create_missingCategoryThrows() {
    RelationshipType body = new RelationshipType();
    body.setName("MyUserRel");
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.createRelationshipType(body));
    assertTrue(ex.getMessage().contains("category"));
  }

  @Test
  void create_nonAdminIs403() {
    RelationshipTypeAdaptor denied = new RelationshipTypeAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.createRelationshipType(userBody("MyUserRel")));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void update_mutatesLabelDescriptionAndFlags() {
    seedUser("MyUserRel");
    RelationshipType body = new RelationshipType();
    body.setLabel("Updated Label");
    body.setDescription("updated desc");
    body.setAllowCloning(false);
    body.setUseOwnerRevision(true);
    body.setUseDependentRevision(false);
    body.setUserProperties(List.of(new RelationshipTypeProperty("custom", "v1")));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", body);

    assertEquals("Updated Label", out.getLabel());
    assertEquals("updated desc", out.getDescription());
    assertFalse(out.isAllowCloning());
    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals("Updated Label", fetched.getLabel());
    assertTrue(
        fetched.getUserProperties().stream()
            .anyMatch(p -> "custom".equals(p.getName()) && "v1".equals(p.getValue())));
  }

  @Test
  void update_systemTypeIs409() {
    PSRelationshipConfig system =
        new PSRelationshipConfig(
            "ActiveAssembly",
            PSRelationshipConfig.RS_TYPE_SYSTEM,
            PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY);
    system.setId(1);
    store.put(system.getName().toLowerCase(), system);

    RelationshipType body = new RelationshipType();
    body.setLabel("Nope");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateRelationshipType("ActiveAssembly", body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveRelationshipTypes(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_cloneOverridesRoundTripAndClear() {
    seedUser("MyUserRel");
    RelationshipType body = new RelationshipType();
    body.setLabel("With overrides");
    RelationshipTypeCloneOverride row = new RelationshipTypeCloneOverride();
    row.setFieldName("sys_title");
    row.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    row.setExtensionParams(List.of("cloned"));
    body.setCloneOverrides(List.of(row));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", body);
    assertEquals(1, out.getCloneOverrides().size());
    assertEquals("sys_title", out.getCloneOverrides().get(0).getFieldName());
    assertEquals(
        "Java/global/percussion/generic/sys_Literal",
        out.getCloneOverrides().get(0).getExtensionRef());
    assertEquals(List.of("cloned"), out.getCloneOverrides().get(0).getExtensionParams());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals(1, fetched.getCloneOverrides().size());
    assertEquals("sys_title", fetched.getCloneOverrides().get(0).getFieldName());
    assertFalse(
        fetched.getDesignGaps().stream().anyMatch(g -> g.getMessage().toLowerCase().contains("cloning field")));

    RelationshipType leave = new RelationshipType();
    leave.setLabel("still there");
    RelationshipType left = adaptor.updateRelationshipType("MyUserRel", leave);
    assertEquals(1, left.getCloneOverrides().size());
    assertEquals("sys_title", left.getCloneOverrides().get(0).getFieldName());

    RelationshipType clear = new RelationshipType();
    clear.setCloneOverrides(List.of());
    RelationshipType cleared = adaptor.updateRelationshipType("MyUserRel", clear);
    assertTrue(cleared.getCloneOverrides().isEmpty());
    assertTrue(adaptor.findRelationshipType("MyUserRel").getCloneOverrides().isEmpty());
  }

  @Test
  void update_clearCloneOverridesFlagClearsWhenListOmitted() {
    seedUser("MyUserRel");
    RelationshipType body = new RelationshipType();
    RelationshipTypeCloneOverride row = new RelationshipTypeCloneOverride();
    row.setFieldName("sys_title");
    row.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    body.setCloneOverrides(List.of(row));
    adaptor.updateRelationshipType("MyUserRel", body);
    assertEquals(1, adaptor.findRelationshipType("MyUserRel").getCloneOverrides().size());

    RelationshipType flag = new RelationshipType();
    flag.setClearCloneOverrides(true);
    RelationshipType cleared = adaptor.updateRelationshipType("MyUserRel", flag);
    assertTrue(cleared.getCloneOverrides().isEmpty());
    assertTrue(adaptor.findRelationshipType("MyUserRel").getCloneOverrides().isEmpty());
  }

  @Test
  void update_cloneOverridesInvalidIs400() {
    seedUser("MyUserRel");
    RelationshipType missingName = new RelationshipType();
    RelationshipTypeCloneOverride row = new RelationshipTypeCloneOverride();
    row.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    missingName.setCloneOverrides(List.of(row));
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.updateRelationshipType("MyUserRel", missingName));
    assertTrue(missing.getMessage().contains("fieldName"));

    RelationshipType badRef = new RelationshipType();
    RelationshipTypeCloneOverride bad = new RelationshipTypeCloneOverride();
    bad.setFieldName("sys_title");
    bad.setExtensionRef("not-a-ref");
    badRef.setCloneOverrides(List.of(bad));
    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.updateRelationshipType("MyUserRel", badRef));
    assertTrue(invalid.getMessage().toLowerCase().contains("extensionref"));
  }

  @Test
  void update_cloneOverridesNonAdminIs403() {
    seedUser("MyUserRel");
    RelationshipTypeAdaptor denied = new RelationshipTypeAdaptor(designWs, () -> false);
    RelationshipType body = new RelationshipType();
    RelationshipTypeCloneOverride row = new RelationshipTypeCloneOverride();
    row.setFieldName("sys_title");
    row.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    body.setCloneOverrides(List.of(row));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.updateRelationshipType("MyUserRel", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void update_effectConditionsAndExecutionContextsRoundTripAndClear() {
    seedUserWithEffect("MyUserRel");
    RelationshipType body = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    RelationshipTypeEffectCondition cond = new RelationshipTypeEffectCondition();
    cond.setVariable("sys_title");
    cond.setOperator("=");
    cond.setValue("yes");
    effect.setConditions(List.of(cond));
    effect.setExecutionContexts(List.of("PreConstruction", "PostWorkflow"));
    body.setEffects(List.of(effect));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", body);
    assertEquals(1, out.getEffects().size());
    assertEquals(1, out.getEffects().get(0).getConditions().size());
    assertEquals("sys_title", out.getEffects().get(0).getConditions().get(0).getVariable());
    assertEquals("yes", out.getEffects().get(0).getConditions().get(0).getValue());
    assertEquals(
        List.of("PreConstruction", "PostWorkflow"),
        out.getEffects().get(0).getExecutionContexts());
    assertTrue(out.getDesignGaps() == null || out.getDesignGaps().isEmpty());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals(1, fetched.getEffects().get(0).getConditions().size());
    assertEquals(
        List.of("PreConstruction", "PostWorkflow"),
        fetched.getEffects().get(0).getExecutionContexts());

    RelationshipType leave = new RelationshipType();
    leave.setLabel("still there");
    RelationshipType left = adaptor.updateRelationshipType("MyUserRel", leave);
    assertEquals(1, left.getEffects().get(0).getConditions().size());

    RelationshipType clear = new RelationshipType();
    RelationshipTypeEffect clearFx = new RelationshipTypeEffect();
    clearFx.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    clearFx.setClearConditions(true);
    clearFx.setClearExecutionContexts(true);
    clear.setEffects(List.of(clearFx));
    RelationshipType cleared = adaptor.updateRelationshipType("MyUserRel", clear);
    assertTrue(cleared.getEffects().get(0).getConditions().isEmpty());
    assertTrue(cleared.getEffects().get(0).getExecutionContexts().isEmpty());
  }

  @Test
  void update_unknownEffectMatchIs400() {
    seedUserWithEffect("MyUserRel");
    RelationshipType body = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setExtensionRef("Java/global/percussion/generic/does_not_exist");
    effect.setExecutionContexts(List.of("PreConstruction"));
    body.setEffects(List.of(effect));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateRelationshipType("MyUserRel", body));
    assertTrue(ex.getMessage().toLowerCase().contains("match not found"));
  }

  @Test
  void update_effectFunctionParamsRoundTripEditAndClear() {
    seedUserWithEffect("MyUserRel");
    RelationshipType body = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    effect.setFunctionParams(List.of("p1", "p2"));
    body.setEffects(List.of(effect));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", body);
    assertEquals(List.of("p1", "p2"), out.getEffects().get(0).getFunctionParams());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals(List.of("p1", "p2"), fetched.getEffects().get(0).getFunctionParams());

    // Omitted functionParams leaves stored params unchanged.
    RelationshipType leave = new RelationshipType();
    leave.setLabel("still there");
    RelationshipType left = adaptor.updateRelationshipType("MyUserRel", leave);
    assertEquals(List.of("p1", "p2"), left.getEffects().get(0).getFunctionParams());

    // Empty list clears.
    RelationshipType clear = new RelationshipType();
    RelationshipTypeEffect clearFx = new RelationshipTypeEffect();
    clearFx.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    clearFx.setFunctionParams(List.of());
    clear.setEffects(List.of(clearFx));
    RelationshipType cleared = adaptor.updateRelationshipType("MyUserRel", clear);
    assertTrue(cleared.getEffects().get(0).getFunctionParams().isEmpty());
  }

  @Test
  void update_addEffectCreatesAndRemoveEffectDeletes() {
    seedUserWithEffect("MyUserRel");
    RelationshipType add = new RelationshipType();
    RelationshipTypeEffect added = new RelationshipTypeEffect();
    added.setAddEffect(true);
    added.setExtensionRef("Java/global/percussion/generic/sys_CopyField");
    added.setActivationEndPoint("either");
    added.setFunctionParams(List.of("fn1"));
    RelationshipTypeEffectCondition cond = new RelationshipTypeEffectCondition();
    cond.setVariable("sys_title");
    cond.setOperator("=");
    cond.setValue("yes");
    added.setConditions(List.of(cond));
    added.setExecutionContexts(List.of("PreConstruction"));
    add.setEffects(List.of(added));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", add);
    assertEquals(2, out.getEffects().size());
    RelationshipTypeEffect created =
        out.getEffects().stream()
            .filter(e -> "Java/global/percussion/generic/sys_CopyField".equals(e.getExtensionRef()))
            .findFirst()
            .orElseThrow();
    assertEquals("either", created.getActivationEndPoint());
    assertEquals(List.of("fn1"), created.getFunctionParams());
    assertEquals(1, created.getConditions().size());
    assertEquals(List.of("PreConstruction"), created.getExecutionContexts());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals(2, fetched.getEffects().size());

    RelationshipType remove = new RelationshipType();
    RelationshipTypeEffect removed = new RelationshipTypeEffect();
    removed.setRemoveEffect(true);
    removed.setExtensionRef("Java/global/percussion/generic/sys_CopyField");
    remove.setEffects(List.of(removed));
    RelationshipType afterRemove = adaptor.updateRelationshipType("MyUserRel", remove);
    assertEquals(1, afterRemove.getEffects().size());
    assertEquals(
        "Java/global/percussion/generic/sys_Literal",
        afterRemove.getEffects().get(0).getExtensionRef());
  }

  @Test
  void update_addEffectWithoutRefIs400AndDuplicateAddIs400() {
    seedUserWithEffect("MyUserRel");
    RelationshipType noRef = new RelationshipType();
    RelationshipTypeEffect add = new RelationshipTypeEffect();
    add.setAddEffect(true);
    noRef.setEffects(List.of(add));
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.updateRelationshipType("MyUserRel", noRef));
    assertTrue(missing.getMessage().toLowerCase().contains("extensionref"));

    RelationshipType dup = new RelationshipType();
    RelationshipTypeEffect first = new RelationshipTypeEffect();
    first.setAddEffect(true);
    first.setExtensionRef("Java/global/percussion/generic/sys_CopyField");
    RelationshipTypeEffect second = new RelationshipTypeEffect();
    second.setAddEffect(true);
    second.setExtensionRef("Java/global/percussion/generic/sys_CopyField");
    dup.setEffects(List.of(first, second));
    IllegalArgumentException dupe =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateRelationshipType("MyUserRel", dup));
    assertTrue(dupe.getMessage().toLowerCase().contains("duplicate"));
  }

  @Test
  void update_removeEffectUnknownMatchIs400() {
    seedUserWithEffect("MyUserRel");
    RelationshipType body = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setRemoveEffect(true);
    effect.setExtensionRef("Java/global/percussion/generic/does_not_exist");
    body.setEffects(List.of(effect));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateRelationshipType("MyUserRel", body));
    assertTrue(ex.getMessage().toLowerCase().contains("match not found"));
  }

  @Test
  void update_cloneOverrideConditionsRoundTripOmitPreservesAndClearDrops() {
    seedUser("MyUserRel");
    RelationshipType withRules = new RelationshipType();
    RelationshipTypeCloneOverride row = new RelationshipTypeCloneOverride();
    row.setFieldName("sys_title");
    row.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    row.setExtensionParams(List.of("cloned"));
    RelationshipTypeEffectCondition cond = new RelationshipTypeEffectCondition();
    cond.setVariable("sys_title");
    cond.setOperator("=");
    cond.setValue("yes");
    row.setConditions(List.of(cond));
    withRules.setCloneOverrides(List.of(row));

    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", withRules);
    assertEquals(1, out.getCloneOverrides().size());
    assertEquals(1, out.getCloneOverrides().get(0).getConditions().size());
    assertEquals(
        "sys_title", out.getCloneOverrides().get(0).getConditions().get(0).getVariable());

    RelationshipType fetched = adaptor.findRelationshipType("MyUserRel");
    assertEquals(1, fetched.getCloneOverrides().get(0).getConditions().size());

    // Legacy row without conditions carries stored rules across the list replace.
    RelationshipType legacy = new RelationshipType();
    RelationshipTypeCloneOverride legacyRow = new RelationshipTypeCloneOverride();
    legacyRow.setFieldName("sys_title");
    legacyRow.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    legacyRow.setExtensionParams(List.of("cloned"));
    legacy.setCloneOverrides(List.of(legacyRow));
    RelationshipType kept = adaptor.updateRelationshipType("MyUserRel", legacy);
    assertEquals(1, kept.getCloneOverrides().get(0).getConditions().size());

    // Explicit empty list (or clearConditions) drops the rules.
    RelationshipType clear = new RelationshipType();
    RelationshipTypeCloneOverride clearRow = new RelationshipTypeCloneOverride();
    clearRow.setFieldName("sys_title");
    clearRow.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    clearRow.setExtensionParams(List.of("cloned"));
    clearRow.setConditions(List.of());
    clear.setCloneOverrides(List.of(clearRow));
    RelationshipType cleared = adaptor.updateRelationshipType("MyUserRel", clear);
    assertTrue(cleared.getCloneOverrides().get(0).getConditions().isEmpty());
  }

  @Test
  void update_effectConditionsInvalidIs400() {
    seedUserWithEffect("MyUserRel");
    RelationshipType missingVar = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    RelationshipTypeEffectCondition cond = new RelationshipTypeEffectCondition();
    cond.setOperator("=");
    cond.setValue("x");
    effect.setConditions(List.of(cond));
    missingVar.setEffects(List.of(effect));
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.updateRelationshipType("MyUserRel", missingVar));
    assertTrue(missing.getMessage().contains("variable"));

    RelationshipType badCtx = new RelationshipType();
    RelationshipTypeEffect fx = new RelationshipTypeEffect();
    fx.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    fx.setExecutionContexts(List.of("NotAContext"));
    badCtx.setEffects(List.of(fx));
    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.updateRelationshipType("MyUserRel", badCtx));
    assertTrue(invalid.getMessage().toLowerCase().contains("executioncontexts"));
  }

  @Test
  void update_effectConditionsNonAdminIs403() {
    seedUserWithEffect("MyUserRel");
    RelationshipTypeAdaptor denied = new RelationshipTypeAdaptor(designWs, () -> false);
    RelationshipType body = new RelationshipType();
    RelationshipTypeEffect effect = new RelationshipTypeEffect();
    effect.setExtensionRef("Java/global/percussion/generic/sys_Literal");
    effect.setExecutionContexts(List.of("PreConstruction"));
    body.setEffects(List.of(effect));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.updateRelationshipType("MyUserRel", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void update_unknownReturnsNull() {
    RelationshipType body = new RelationshipType();
    body.setLabel("x");
    assertEquals(null, adaptor.updateRelationshipType("missing", body));
  }

  @Test
  void delete_removesUserType() {
    seedUser("MyUserRel");
    assertTrue(adaptor.deleteRelationshipType("MyUserRel"));
    assertEquals(null, adaptor.findRelationshipType("MyUserRel"));
  }

  @Test
  void delete_systemTypeIs409() {
    PSRelationshipConfig system =
        new PSRelationshipConfig(
            "ActiveAssembly",
            PSRelationshipConfig.RS_TYPE_SYSTEM,
            PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY);
    system.setId(1);
    store.put(system.getName().toLowerCase(), system);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.deleteRelationshipType("ActiveAssembly"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).deleteRelationshipTypes(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void delete_unknownReturnsFalse() {
    assertFalse(adaptor.deleteRelationshipType("missing"));
  }

  @Test
  void paramTextsEqual_retainsDynamicTypesOnTextIdenticalSave() {
    PSExtensionParamValue[] stored = {
      new PSExtensionParamValue(new DynamicValue("fn1")),
      new PSExtensionParamValue(new PSTextLiteral("plain"))
    };
    assertTrue(
        RelationshipTypeAdaptor.paramTextsEqual(stored, java.util.List.of("fn1", "plain")));
    assertFalse(
        RelationshipTypeAdaptor.paramTextsEqual(stored, java.util.List.of("fn1", "changed")));
    assertFalse(RelationshipTypeAdaptor.paramTextsEqual(stored, java.util.List.of("fn1")));
    assertFalse(
        RelationshipTypeAdaptor.paramTextsEqual(stored, java.util.Arrays.asList("fn1", null)));
  }

  @Test
  void update_effectParamsRetainDynamicTypesWhenUnchanged() throws Exception {
    seedUser("MyUserRel");
    PSRelationshipConfig cfg = store.get("myuserrel");
    PSExtensionRef ref = new PSExtensionRef("Java/global/percussion/generic/sys_Literal");
    PSExtensionCall call =
        new PSExtensionCall(ref, new PSExtensionParamValue[] {new PSExtensionParamValue(new DynamicValue("fn1"))});
    cfg.setEffects(java.util.List.of(new PSConditionalEffect(call)).iterator());

    // Unrelated label save round-trips the literal text; the stored dynamic type survives.
    RelationshipType labelOnly = new RelationshipType();
    labelOnly.setLabel("relabeled");
    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", labelOnly);
    assertEquals(java.util.List.of("fn1"), out.getEffects().get(0).getFunctionParams());

    PSRelationshipConfig reloaded = store.get("myuserrel");
    java.util.Iterator<?> it = reloaded.getEffects();
    PSConditionalEffect effect = (PSConditionalEffect) it.next();
    assertTrue(effect.getEffect().getParamValues()[0].getValue() instanceof DynamicValue);
  }

  @Test
  void overrideConditionsMatch_retainsStoredRulesWhenTextIdentical() {
    PSCloneOverrideField field =
        new PSCloneOverrideField(
            "sys_title",
            new PSExtensionCall(
                new PSExtensionRef("Java/global/percussion/generic/sys_Literal"),
                new PSExtensionParamValue[0]));
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSRule> rules =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSRule.class);
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSConditional> conds =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSConditional.class);
    conds.add(
        new com.percussion.design.objectstore.PSConditional(
            new DynamicValue("sys_title"), "=", new PSTextLiteral("yes"), "OR"));
    rules.add(new com.percussion.design.objectstore.PSRule(conds));
    field.setRules(rules);

    RelationshipTypeEffectCondition same = new RelationshipTypeEffectCondition();
    same.setVariable("sys_title");
    same.setOperator("=");
    same.setValue("yes");
    same.setBooleanOperator("OR");
    assertTrue(
        RelationshipTypeAdaptor.overrideConditionsMatch(field, java.util.List.of(same)));

    RelationshipTypeEffectCondition changed = new RelationshipTypeEffectCondition();
    changed.setVariable("sys_title");
    changed.setOperator("=");
    changed.setValue("no");
    changed.setBooleanOperator("OR");
    assertFalse(
        RelationshipTypeAdaptor.overrideConditionsMatch(field, java.util.List.of(changed)));

    // Null connector normalizes to AND, matching PSConditional#setBoolean defaulting.
    com.percussion.design.objectstore.PSConditional andCond =
        new com.percussion.design.objectstore.PSConditional(
            new PSTextLiteral("a"), "=", new PSTextLiteral("1"), null);
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSConditional> andConds =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSConditional.class);
    andConds.add(andCond);
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSRule> andRules =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSRule.class);
    andRules.add(new com.percussion.design.objectstore.PSRule(andConds));
    PSCloneOverrideField andField =
        new PSCloneOverrideField(
            "sys_title",
            new PSExtensionCall(
                new PSExtensionRef("Java/global/percussion/generic/sys_Literal"),
                new PSExtensionParamValue[0]));
    andField.setRules(andRules);
    RelationshipTypeEffectCondition andDto = new RelationshipTypeEffectCondition();
    andDto.setVariable("a");
    andDto.setOperator("=");
    andDto.setValue("1");
    assertTrue(
        RelationshipTypeAdaptor.overrideConditionsMatch(andField, java.util.List.of(andDto)));
  }

  @Test
  void update_cloneConditionsRetainDynamicOperandsWhenUnchanged() {
    seedUser("MyUserRel");
    PSRelationshipConfig cfg = store.get("myuserrel");
    PSCloneOverrideField field =
        new PSCloneOverrideField(
            "sys_title",
            new PSExtensionCall(
                new PSExtensionRef("Java/global/percussion/generic/sys_Literal"),
                new PSExtensionParamValue[0]));
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSRule> rules =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSRule.class);
    com.percussion.util.PSCollection<com.percussion.design.objectstore.PSConditional> conds =
        new com.percussion.util.PSCollection<>(com.percussion.design.objectstore.PSConditional.class);
    conds.add(
        new com.percussion.design.objectstore.PSConditional(
            new DynamicValue("sys_title"), "=", new PSTextLiteral("yes"), "AND"));
    rules.add(new com.percussion.design.objectstore.PSRule(conds));
    field.setRules(rules);
    com.percussion.design.objectstore.PSCloneOverrideFieldList list =
        new com.percussion.design.objectstore.PSCloneOverrideFieldList();
    list.add(field);
    cfg.setCloneOverrideFieldList(list);

    // Unrelated save carries the same literal texts; the dynamic operand type survives.
    RelationshipType labelOnly = new RelationshipType();
    labelOnly.setLabel("relabeled");
    RelationshipType out = adaptor.updateRelationshipType("MyUserRel", labelOnly);
    assertEquals(1, out.getCloneOverrides().size());
    assertEquals(1, out.getCloneOverrides().get(0).getConditions().size());

    PSCloneOverrideField reloaded =
        (PSCloneOverrideField) store.get("myuserrel").getCloneOverrideFieldList().get(0);
    com.percussion.design.objectstore.PSRule reloadedRule =
        (com.percussion.design.objectstore.PSRule) reloaded.getRules().get(0);
    com.percussion.design.objectstore.PSConditional reloadedCond =
        (com.percussion.design.objectstore.PSConditional)
            reloadedRule.getConditionalRules().next();
    assertTrue(reloadedCond.getVariable() instanceof DynamicValue);
  }

  /** Non-literal replacement value: same display text as a literal, distinct runtime type. */
  static class DynamicValue implements com.percussion.design.objectstore.IPSReplacementValue {
    private static final long serialVersionUID = 1L;
    private final String text;

    DynamicValue(String text) {
      this.text = text;
    }

    @Override
    public String getValueType() {
      return "dynamic";
    }

    @Override
    public String getValueDisplayText() {
      return text;
    }

    @Override
    public String getValueText() {
      return text;
    }

    @Override
    public Object clone() {
      return new DynamicValue(text);
    }
  }

  @Test
  void resolveCategoryCode_mapsLabelAndCode() {
    assertEquals(
        PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY,
        RelationshipTypeAdaptor.resolveCategoryCode("Active Assembly"));
    assertEquals(
        PSRelationshipConfig.CATEGORY_TRANSLATION,
        RelationshipTypeAdaptor.resolveCategoryCode("rs_translation"));
    assertEquals(null, RelationshipTypeAdaptor.resolveCategoryCode("nope"));
  }

  private void seedUser(String name) {
    PSRelationshipConfig cfg =
        new PSRelationshipConfig(
            name,
            PSRelationshipConfig.RS_TYPE_USER,
            PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY);
    cfg.setId(nextId.getAndIncrement());
    cfg.setLabel(name);
    store.put(cfg.getName().toLowerCase(), cfg);
  }

  private void seedUserWithEffect(String name) {
    seedUser(name);
    PSRelationshipConfig cfg = store.get(name.toLowerCase());
    PSExtensionRef ref = new PSExtensionRef("Java/global/percussion/generic/sys_Literal");
    PSConditionalEffect effect =
        new PSConditionalEffect(new PSExtensionCall(ref, new PSExtensionParamValue[0]));
    cfg.setEffects(List.of(effect).iterator());
  }

  private static RelationshipType userBody(String name) {
    RelationshipType t = new RelationshipType();
    t.setName(name);
    t.setCategory(PSRelationshipConfig.CATEGORY_ACTIVE_ASSEMBLY);
    return t;
  }

  private static IPSCatalogSummary toSummary(PSRelationshipConfig cfg) {
    return new PSObjectSummary(cfg.getGUID(), cfg.getName());
  }
}
