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
package com.percussion.rxfix.dbfixes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.percussion.rxfix.IPSFix;
import com.percussion.rxfix.PSRxFix;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Sweep catalog for #8234: every fix module registered in {@link PSRxFix} must be explicitly
 * classified for preview behavior. Any newly registered module fails this test until its preview
 * write paths are audited (and behaviorally tested when it can mutate rows).
 *
 * <p>Audited but unregistered modules: {@link PSFixNavigation} refuses to run ({@code
 * UnsupportedOperationException}), {@link PSFixContentStatusHistoryWFInfo} guards its UPDATE behind
 * {@code preview == false}, and {@link PSFixOrphanedData} skips processing in preview.
 */
@Tag("UnitTest")
class PSRxFixPreviewSafetyCatalogTest {

  enum PreviewContract {
    /** Module has behavioral preview zero-write tests in {@link PSRxFixPreviewNoWriteTest}. */
    BEHAVIORALLY_PROVEN_ZERO_WRITE,
    /** Preview path audited: every UPDATE/INSERT/DELETE is guarded by the preview flag. */
    AUDITED_PREVIEW_GUARDED
  }

  private static final Map<Class<? extends IPSFix>, PreviewContract> PREVIEW_CATALOG =
      Map.ofEntries(
          entry(PSFixNextNumberTable.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixContentStatusHistory.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixOrphanedSlots.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixBrokenRelationships.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixInvalidFolders.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixOrphanedFolders.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixInvalidFolderRelationships.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixDanglingAssociations.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixCommunityVisibilityForViews.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixTranslationRelationships.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixInvalidSysTitle.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(
              PSFixAllowedSitePropertiesWithBadSites.class,
              PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixOrphanedContentChangeEvents.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixZerosInRelationshipProperties.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixOrphanedManagedLinks.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixStaleDataForContentTypes.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixPageCatalog.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixAcls.class, PreviewContract.AUDITED_PREVIEW_GUARDED),
          entry(PSFixFormUrl.class, PreviewContract.BEHAVIORALLY_PROVEN_ZERO_WRITE),
          entry(PSFixWidgetVisibility.class, PreviewContract.BEHAVIORALLY_PROVEN_ZERO_WRITE));

  private RxFixPreviewTestSupport.ConnectionOverride connectionOverride;

  @BeforeEach
  void setUp() throws Exception {
    connectionOverride =
        RxFixPreviewTestSupport.installConnectionHelper(
            new RxFixPreviewTestSupport.H2DatasourceManager(
                "jdbc:h2:mem:rxfix_catalog", null));
  }

  @AfterEach
  void tearDown() throws Exception {
    if (connectionOverride != null) {
      connectionOverride.close();
    }
  }

  @Test
  void everyRegisteredFixModuleHasPreviewCatalogEntry() {
    Set<Class<? extends IPSFix>> registered =
        new PSRxFix().getEntries().stream()
            .map(PSRxFix.Entry::getFix)
            .collect(Collectors.toSet());

    assertEquals(20, registered.size(), "registered RxFix module set changed; re-audit catalog");
    assertEquals(PREVIEW_CATALOG.keySet(), registered);
    assertEquals(
        PreviewContract.BEHAVIORALLY_PROVEN_ZERO_WRITE,
        PREVIEW_CATALOG.get(PSFixFormUrl.class));
    assertEquals(
        PreviewContract.BEHAVIORALLY_PROVEN_ZERO_WRITE,
        PREVIEW_CATALOG.get(PSFixWidgetVisibility.class));
  }

  @Test
  void catalogEntriesAreConcretePreviewAwareFixModules() throws Exception {
    for (Class<? extends IPSFix> fixClass : PREVIEW_CATALOG.keySet()) {
      assertFalse(Modifier.isAbstract(fixClass.getModifiers()), fixClass.getName());
      Constructor<? extends IPSFix> ctor = fixClass.getDeclaredConstructor();
      assertFalse(Modifier.isPrivate(ctor.getModifiers()), fixClass.getName());
      Method fixMethod = fixClass.getMethod("fix", boolean.class);
      assertEquals(
          fixClass,
          fixMethod.getDeclaringClass(),
          fixClass.getName() + " must override fix(boolean preview)");
    }
  }

  private static Map.Entry<Class<? extends IPSFix>, PreviewContract> entry(
      Class<? extends IPSFix> fixClass, PreviewContract contract) {
    return Map.entry(fixClass, contract);
  }
}
