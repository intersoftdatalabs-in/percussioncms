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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSItemDefinition;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.rest.contenttypes.ContentTypeDesignLockException;
import com.percussion.rest.contenttypes.ContentTypeFieldSet;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Child field-set authoring on content types (CD-03, parent #1690): create, update display
 * metadata (label, errorLabel, repeatability/count, parent-mapper sequence), rename, and delete.
 */
@Tag("UnitTest")
class ContentTypeAdaptorFieldSetTest {

  private IPSContentDesignWs designWs;
  private IPSSystemDesignWs systemDesign;
  private PSItemDefManager itemDefManager;
  private ContentTypeAdaptor adaptor;
  private ContentTypeLocalFieldColumnSchema columnSchema;
  private IPSGuid guid;

  @BeforeEach
  void setUp() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
    designWs = mock(IPSContentDesignWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    itemDefManager = mock(PSItemDefManager.class);
    columnSchema = mock(ContentTypeLocalFieldColumnSchema.class);
    adaptor =
        new ContentTypeAdaptor(designWs, itemDefManager, systemDesign, () -> true, columnSchema);
    guid = new PSGuid(PSTypeEnum.NODEDEF, 311L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void createChildFieldSetOnDef_createsComplexChildWithMetadata() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setLabel("Kids");
    body.setErrorLabel("Kids error");
    body.setRepeatability("oneOrMore");

    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, body);

    assertSame(child, def.getFieldSet().get("kid"));
    assertEquals(PSFieldSet.TYPE_COMPLEX_CHILD, child.getType());
    assertEquals(PSField.TYPE_LOCAL, child.getSourceType());
    assertEquals(PSFieldSet.REPEATABILITY_ONE_OR_MORE, child.getRepeatability());
    PSDisplayMapper parentMapper = def.getDisplayMapper("percPage");
    PSDisplayMapping container = ContentTypeAdaptor.findParentContainerMapping(parentMapper, "kid");
    assertNotNull(container);
    assertEquals("Kids:", container.getUISet().getLabel().getText());
    assertEquals("Kids error", container.getUISet().getErrorLabel().getText());
    assertNotNull(container.getDisplayMapper());
    assertEquals("kid", container.getDisplayMapper().getFieldSetRef());
    PSField seed = child.findFieldByName("rx_kid", false);
    assertNotNull(seed, "initial local field seeded");
    assertEquals(PSField.TYPE_LOCAL, seed.getType());
    assertNotNull(container.getDisplayMapper().getMapping("rx_kid"), "seed field mapped");
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals(1, sets.size());
    assertEquals("kid", sets.get(0).getName());
    assertEquals("Kids:", sets.get(0).getLabel());
    assertEquals("Kids error", sets.get(0).getErrorLabel());
    assertEquals("oneOrMore", sets.get(0).getRepeatability());
    assertEquals(Integer.valueOf(0), sets.get(0).getSequence());
  }

  @Test
  void createChildFieldSet_seedsExplicitInitialFieldAndAvoidsNameCollisions() {
    PSItemDefinition def = stubDefinition();
    ContentTypeField existing = new ContentTypeField();
    existing.setName("rx_kid");
    ContentTypeAdaptor.addPersistableLocalField(def, existing);

    ContentTypeFieldSet defaulted = new ContentTypeFieldSet();
    defaulted.setName("kid");
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, defaulted);
    assertNotNull(child.findFieldByName("rx_kid_1", false), "collision-safe default seed");

    ContentTypeFieldSet explicit = new ContentTypeFieldSet();
    explicit.setName("other");
    explicit.setInitialFieldName("rx_custom");
    PSFieldSet other = ContentTypeAdaptor.createChildFieldSetOnDef(def, explicit);
    assertNotNull(other.findFieldByName("rx_custom", false));

    ContentTypeFieldSet duplicateSeed = new ContentTypeFieldSet();
    duplicateSeed.setName("third");
    duplicateSeed.setInitialFieldName("rx_custom");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, duplicateSeed));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void createChildFieldSet_invalidOrConflictingInitialFieldLeavesDefUntouched() {
    PSItemDefinition def = stubDefinition();
    PSDisplayMapper parentMapper = def.getDisplayMapper("percPage");
    ContentTypeField existing = new ContentTypeField();
    existing.setName("rx_taken");
    ContentTypeAdaptor.addPersistableLocalField(def, existing);
    int parentSizeBefore = def.getFieldSet().getAllFields().length;
    int mapperSizeBefore = parentMapper.size();

    ContentTypeFieldSet invalid = new ContentTypeFieldSet();
    invalid.setName("kid");
    invalid.setInitialFieldName("bad name");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, invalid));
    assertNull(def.getFieldSet().get("kid"));
    assertEquals(parentSizeBefore, def.getFieldSet().getAllFields().length);
    assertEquals(mapperSizeBefore, parentMapper.size());

    ContentTypeFieldSet conflict = new ContentTypeFieldSet();
    conflict.setName("kid");
    conflict.setInitialFieldName("rx_taken");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, conflict));
    assertEquals(409, ex.getResponse().getStatus());
    assertNull(def.getFieldSet().get("kid"));
    assertEquals(parentSizeBefore, def.getFieldSet().getAllFields().length);
    assertEquals(mapperSizeBefore, parentMapper.size());

    ContentTypeFieldSet sameAsSet = new ContentTypeFieldSet();
    sameAsSet.setName("kid");
    sameAsSet.setInitialFieldName("kid");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, sameAsSet));
    assertNull(def.getFieldSet().get("kid"));
  }

  @Test
  void createChildFieldSet_countRepeatabilityNeedsPositiveCount() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setRepeatability("count");
    assertThrows(
        IllegalArgumentException.class, () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, body));

    body.setCount(0);
    assertThrows(
        IllegalArgumentException.class, () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, body));

    body.setCount(3);
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, body);
    assertEquals(PSFieldSet.REPEATABILITY_COUNT, child.getRepeatability());
    assertEquals(3, child.getCount());
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals("count", sets.get(0).getRepeatability());
    assertEquals(Integer.valueOf(3), sets.get(0).getCount());
  }

  @Test
  void createChildFieldSet_countOnlyBodyImpliesCountRepeatability() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setCount(2);
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, body);
    assertEquals(PSFieldSet.REPEATABILITY_COUNT, child.getRepeatability());
    assertEquals(2, child.getCount());
  }

  @Test
  void createChildFieldSet_duplicateNamesAre409() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet first = new ContentTypeFieldSet();
    first.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, first);

    ContentTypeFieldSet duplicate = new ContentTypeFieldSet();
    duplicate.setName("KID");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, duplicate));
    assertEquals(409, ex.getResponse().getStatus());

    PSField existing = new PSField(PSField.TYPE_LOCAL, "rx_note", null);
    def.getFieldSet().add(existing);
    ContentTypeFieldSet fieldCollision = new ContentTypeFieldSet();
    fieldCollision.setName("rx_note");
    WebApplicationException fieldEx =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, fieldCollision));
    assertEquals(409, fieldEx.getResponse().getStatus());

    ContentTypeFieldSet parentCollision = new ContentTypeFieldSet();
    parentCollision.setName("percPage");
    WebApplicationException parentEx =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, parentCollision));
    assertEquals(409, parentEx.getResponse().getStatus());
  }

  @Test
  void createChildFieldSet_invalidInputIs400() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet badName = new ContentTypeFieldSet();
    badName.setName("has space");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, badName));

    ContentTypeFieldSet badRepeat = new ContentTypeFieldSet();
    badRepeat.setName("kid");
    badRepeat.setRepeatability("sometimes");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, badRepeat));

    ContentTypeFieldSet blankLabel = new ContentTypeFieldSet();
    blankLabel.setName("kid");
    blankLabel.setLabel("  ");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, blankLabel));
    assertNull(def.getFieldSet().get("kid"));
  }

  @Test
  void createChildFieldSet_sequenceOrdersParentContainerMappings() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet alpha = new ContentTypeFieldSet();
    alpha.setName("alpha");
    ContentTypeFieldSet beta = new ContentTypeFieldSet();
    beta.setName("beta");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, alpha);
    ContentTypeAdaptor.createChildFieldSetOnDef(def, beta);

    ContentTypeFieldSet mid = new ContentTypeFieldSet();
    mid.setName("mid");
    mid.setSequence(1);
    ContentTypeAdaptor.createChildFieldSetOnDef(def, mid);

    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals(3, sets.size());
    assertEquals("alpha", sets.get(0).getName());
    assertEquals("mid", sets.get(1).getName());
    assertEquals("beta", sets.get(2).getName());
    assertEquals(Integer.valueOf(0), sets.get(0).getSequence());
    assertEquals(Integer.valueOf(1), sets.get(1).getSequence());
    assertEquals(Integer.valueOf(2), sets.get(2).getSequence());
    assertEquals(
        List.of("alpha", "mid", "beta"), ContentTypeAdaptor.toChildFieldSetNames(def));
    PSDisplayMapper parentMapper = def.getDisplayMapper("percPage");
    assertEquals(3, parentMapper.size());
    assertEquals("mid", parentMapper.get(1).getFieldRef());
  }

  @Test
  void createChildFieldSet_sequenceOutOfRangeIs400() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setSequence(1);
    assertThrows(
        IllegalArgumentException.class, () -> ContentTypeAdaptor.createChildFieldSetOnDef(def, body));
  }

  @Test
  void updateChildFieldSetMetadata_updatesOnlySuppliedProps() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    create.setLabel("Kids");
    create.setErrorLabel("Kids error");
    create.setRepeatability("oneOrMore");
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, create);

    ContentTypeFieldSet patch = new ContentTypeFieldSet();
    patch.setLabel("Children");
    ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, patch);
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals("Children:", sets.get(0).getLabel());
    assertEquals("Kids error", sets.get(0).getErrorLabel());
    assertEquals("oneOrMore", sets.get(0).getRepeatability());

    ContentTypeFieldSet clearError = new ContentTypeFieldSet();
    clearError.setErrorLabel("   ");
    ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, clearError);
    sets = ContentTypeAdaptor.toFieldSets(def);
    assertNull(sets.get(0).getErrorLabel());

    ContentTypeFieldSet count = new ContentTypeFieldSet();
    count.setRepeatability("count");
    count.setCount(2);
    ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, count);
    assertEquals(PSFieldSet.REPEATABILITY_COUNT, child.getRepeatability());
    assertEquals(2, child.getCount());

    ContentTypeFieldSet zeroOrMore = new ContentTypeFieldSet();
    zeroOrMore.setRepeatability("zeroOrMore");
    ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, zeroOrMore);
    assertEquals(PSFieldSet.REPEATABILITY_ZERO_OR_MORE, child.getRepeatability());

    ContentTypeFieldSet blankLabel = new ContentTypeFieldSet();
    blankLabel.setLabel(" ");
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, blankLabel));
    ContentTypeFieldSet badSeq = new ContentTypeFieldSet();
    badSeq.setSequence(-1);
    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.applyChildFieldSetMetadata(def, child, badSeq));
  }

  @Test
  void updateChildFieldSetMetadata_sequenceReordersContainers() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet alpha = new ContentTypeFieldSet();
    alpha.setName("alpha");
    ContentTypeFieldSet beta = new ContentTypeFieldSet();
    beta.setName("beta");
    PSFieldSet alphaSet = ContentTypeAdaptor.createChildFieldSetOnDef(def, alpha);
    ContentTypeAdaptor.createChildFieldSetOnDef(def, beta);

    ContentTypeFieldSet move = new ContentTypeFieldSet();
    move.setSequence(1);
    ContentTypeAdaptor.applyChildFieldSetMetadata(def, alphaSet, move);
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals("beta", sets.get(0).getName());
    assertEquals("alpha", sets.get(1).getName());
  }

  @Test
  void renameChildFieldSetOnDef_renamesSetContainerNestedMapperAndDefaultLabels() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    child.add(new PSField(PSField.TYPE_LOCAL, "rx_note", null));
    PSDisplayMapping container =
        ContentTypeAdaptor.findParentContainerMapping(def.getDisplayMapper("percPage"), "kid");
    container.getDisplayMapper().add(new PSDisplayMapping("rx_note", new PSUISet()));

    ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "kid2");

    assertNull(def.getFieldSet().get("kid"));
    assertSame(child, def.getFieldSet().get("kid2"));
    assertEquals("kid2", child.getName());
    PSDisplayMapping renamedContainer =
        ContentTypeAdaptor.findParentContainerMapping(def.getDisplayMapper("percPage"), "kid2");
    assertNotNull(renamedContainer);
    assertSame(container, renamedContainer);
    assertNull(ContentTypeAdaptor.findParentContainerMapping(def.getDisplayMapper("percPage"), "kid"));
    assertEquals("kid2", renamedContainer.getDisplayMapper().getFieldSetRef());
    assertNotNull(renamedContainer.getDisplayMapper().get(0));
    assertEquals("kid2:", renamedContainer.getUISet().getLabel().getText());
    assertEquals("kid2:", renamedContainer.getUISet().getErrorLabel().getText());
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals(1, sets.size());
    assertEquals("kid2", sets.get(0).getName());
  }

  @Test
  void renameChildFieldSetOnDef_keepsCustomLabels() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    create.setLabel("Custom");
    create.setErrorLabel("Custom error");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "kid2");
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals("Custom:", sets.get(0).getLabel());
    assertEquals("Custom error", sets.get(0).getErrorLabel());
  }

  @Test
  void renameChildFieldSetOnDef_conflictsAndUnknownAndInvalid() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet first = new ContentTypeFieldSet();
    first.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, first);
    ContentTypeFieldSet second = new ContentTypeFieldSet();
    second.setName("other");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, second);

    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "other"));
    assertEquals(409, conflict.getResponse().getStatus());

    WebApplicationException unknown =
        assertThrows(
            WebApplicationException.class,
            () -> ContentTypeAdaptor.renameChildFieldSetOnDef(def, "ghost", "kid2"));
    assertEquals(404, unknown.getResponse().getStatus());

    assertThrows(
        IllegalArgumentException.class,
        () -> ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "bad name"));

    // Renaming to itself is a no-op and retains the set.
    ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "kid");
    assertNotNull(def.getFieldSet().get("kid"));
  }

  @Test
  void renameChildFieldSetOnDef_caseOnlyRenameAllowed() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    ContentTypeAdaptor.renameChildFieldSetOnDef(def, "kid", "Kid");
    assertNotNull(def.getFieldSet().get("Kid"));
    assertNull(def.getFieldSet().get("kid"));
    assertEquals("Kid", ContentTypeAdaptor.toFieldSets(def).get(0).getName());
  }

  @Test
  void deleteChildFieldSetOnDef_removesSetContainerAndMemberMappings() {
    PSItemDefinition def = stubDefinition();
    ContentTypeFieldSet kid = new ContentTypeFieldSet();
    kid.setName("kid");
    PSFieldSet child = ContentTypeAdaptor.createChildFieldSetOnDef(def, kid);
    child.add(new PSField(PSField.TYPE_LOCAL, "rx_note", null));
    PSDisplayMapping container =
        ContentTypeAdaptor.findParentContainerMapping(def.getDisplayMapper("percPage"), "kid");
    container.getDisplayMapper().add(new PSDisplayMapping("rx_note", new PSUISet()));
    ContentTypeFieldSet other = new ContentTypeFieldSet();
    other.setName("other");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, other);

    assertTrue(ContentTypeAdaptor.deleteChildFieldSetOnDef(def, "kid"));

    assertNull(def.getFieldSet().get("kid"));
    assertNotNull(def.getFieldSet().get("other"));
    PSDisplayMapper parentMapper = def.getDisplayMapper("percPage");
    assertNull(ContentTypeAdaptor.findParentContainerMapping(parentMapper, "kid"));
    assertNotNull(ContentTypeAdaptor.findParentContainerMapping(parentMapper, "other"));
    List<ContentTypeFieldSet> sets = ContentTypeAdaptor.toFieldSets(def);
    assertEquals(1, sets.size());
    assertEquals("other", sets.get(0).getName());
    assertTrue(!ContentTypeAdaptor.deleteChildFieldSetOnDef(def, "ghost"));
  }

  @Test
  void createChildFieldSet_savesUnderHeldLock() throws Exception {
    stubHeldLock();
    PSItemDefinition def = stubDefinition();
    stubLockedLoad(def);
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setLabel("Kids");
    ContentTypeDetail out = adaptor.createChildFieldSet(null, "311", body);
    assertNotNull(out);
    verify(columnSchema)
        .ensureChildTable(eq("PERCPAGE_KID"), eq("RX_KID"), eq("text"), eq("50"));
    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
    assertNotNull(def.getFieldSet().get("kid"));
  }

  @Test
  void createChildFieldSet_conflictWhenLockNotHeld() throws Exception {
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of());
    PSItemDefinition def = stubDefinition();
    stubLockedLoad(def);
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    assertThrows(
        ContentTypeDesignLockException.class,
        () -> adaptor.createChildFieldSet(null, "311", body));
    verify(designWs, never()).saveContentTypes(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void createChildFieldSet_forbiddenWhenNotAdmin() {
    ContentTypeAdaptor denied =
        new ContentTypeAdaptor(designWs, itemDefManager, systemDesign, () -> false);
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.createChildFieldSet(null, "311", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void updateChildFieldSet_unknownSetIs404AndSaves() throws Exception {
    stubHeldLock();
    PSItemDefinition def = stubDefinition();
    stubLockedLoad(def);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateChildFieldSet(null, "311", "ghost", new ContentTypeFieldSet()));
    assertEquals(404, ex.getResponse().getStatus());

    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    ContentTypeFieldSet patch = new ContentTypeFieldSet();
    patch.setLabel("Kids");
    ContentTypeDetail out = adaptor.updateChildFieldSet(null, "311", "kid", patch);
    assertNotNull(out);
    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
  }

  @Test
  void renameChildFieldSet_savesUnderHeldLockAndUnknownIs404() throws Exception {
    stubHeldLock();
    PSItemDefinition def = stubDefinition();
    stubLockedLoad(def);
    WebApplicationException unknown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.renameChildFieldSet(null, "311", "ghost", "kid2"));
    assertEquals(404, unknown.getResponse().getStatus());

    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    ContentTypeDetail out = adaptor.renameChildFieldSet(null, "311", "kid", "kid2");
    assertNotNull(out);
    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
  }

  @Test
  void deleteChildFieldSet_savesUnderHeldLockAndUnknownIs404() throws Exception {
    stubHeldLock();
    PSItemDefinition def = stubDefinition();
    stubLockedLoad(def);
    WebApplicationException unknown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.deleteChildFieldSet(null, "311", "ghost"));
    assertEquals(404, unknown.getResponse().getStatus());

    ContentTypeFieldSet create = new ContentTypeFieldSet();
    create.setName("kid");
    ContentTypeAdaptor.createChildFieldSetOnDef(def, create);
    assertEquals(Boolean.TRUE, adaptor.deleteChildFieldSet(null, "311", "kid"));
    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
    assertNull(def.getFieldSet().get("kid"));
  }

  @Test
  void adaptorMethods_validateTargetAndSetNames() {
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.createChildFieldSet(null, "  ", new ContentTypeFieldSet()));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.createChildFieldSet(null, "31*", new ContentTypeFieldSet()));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.createChildFieldSet(null, "311", null));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.deleteChildFieldSet(null, "311", "  "));
    WebApplicationException traversal =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.deleteChildFieldSet(null, "311", "../kid"));
    assertEquals(404, traversal.getResponse().getStatus());
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.renameChildFieldSet(null, "311", "kid", "bad name"));
  }

  private void stubHeldLock() throws Exception {
    PSObjectSummary held = new PSObjectSummary(guid, "percPage");
    held.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(held));
  }

  private void stubLockedLoad(PSItemDefinition def) throws Exception {
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
  }

  private PSItemDefinition stubDefinition() {
    PSFieldSet parent = new PSFieldSet("percPage");
    PSDisplayMapper mapper = new PSDisplayMapper("percPage");
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getName()).thenReturn("percPage");
    when(def.getLabel()).thenReturn("Page");
    when(def.getDescription()).thenReturn("");
    when(def.isEnabled()).thenReturn(true);
    when(def.isHidden()).thenReturn(false);
    when(def.getAppName()).thenReturn("rx_cePage");
    when(def.getEditorUrl()).thenReturn("/Rhythmyx/rx_cePage/percPage.html");
    when(def.getTypeId()).thenReturn(311);
    when(def.getFieldSet()).thenReturn(parent);
    when(def.getComplexChildren()).thenAnswer(inv -> complexChildren(parent));
    when(def.getDisplayMapper("percPage")).thenReturn(mapper);
    when(def.getTypeTables()).thenReturn(List.of(new PSBackEndTable("PERCPAGE")));
    when(def.getContentEditor()).thenReturn(null);
    return def;
  }

  private static List<PSFieldSet> complexChildren(PSFieldSet parent) {
    List<PSFieldSet> out = new ArrayList<>();
    Iterator<?> members = parent.getAll();
    while (members.hasNext()) {
      Object member = members.next();
      if (member instanceof PSFieldSet fs && fs.getType() == PSFieldSet.TYPE_COMPLEX_CHILD) {
        out.add(fs);
      }
    }
    return out;
  }
}
