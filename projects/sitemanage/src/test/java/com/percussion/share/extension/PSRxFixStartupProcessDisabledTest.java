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

package com.percussion.share.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * DISABLED selection for the RxFix startup process (#9906): {@code startupProcessManager.DISABLED}
 * is now a typed writable Configuration Catalog key, so the startup consumer must honor it —
 * DISABLED wins when a fix simple name appears in both RXFIX and DISABLED, matching is by simple
 * class name (the catalog validator restricts both lists to simple names for the same reason).
 */
@Tag("UnitTest")
class PSRxFixStartupProcessDisabledTest {

  @Test
  void disabledWinsWhenFixIsInBothLists() {
    List<String> fixes = List.of("PSFixAcls", "PSFixFormUrl");
    List<String> disabled = List.of("PSFixAcls");

    assertFalse(
        PSRxFixStartupProcess.isStartupFixEnabled("PSFixAcls", fixes, disabled),
        "a fix listed in DISABLED must not run even when RXFIX also lists it");
    assertTrue(
        PSRxFixStartupProcess.isStartupFixEnabled("PSFixFormUrl", fixes, disabled),
        "a fix listed only in RXFIX still runs");
  }

  @Test
  void selectionRequiresRxfixListingAndToleratesAbsentDisabled() {
    assertFalse(
        PSRxFixStartupProcess.isStartupFixEnabled("PSFixAcls", List.of(), List.of()),
        "nothing runs when RXFIX is empty (the shipped-selection behavior)");
    assertFalse(
        PSRxFixStartupProcess.isStartupFixEnabled(
            "PSFixAcls", List.of("PSFixAcls"), List.of("PSFixAcls")),
        "DISABLED-only suppression is exact-name based");
    assertTrue(
        PSRxFixStartupProcess.isStartupFixEnabled(
            "PSFixAcls", List.of("PSFixAcls"), List.of()),
        "empty DISABLED keeps the pre-#9906 RXFIX-only behavior");
    assertTrue(
        PSRxFixStartupProcess.isStartupFixEnabled("PSFixAcls", List.of("PSFixAcls"), null),
        "an absent DISABLED property behaves as an empty list");
    assertFalse(
        PSRxFixStartupProcess.isStartupFixEnabled(null, List.of("PSFixAcls"), List.of()));
    assertFalse(
        PSRxFixStartupProcess.isStartupFixEnabled("PSFixAcls", null, List.of()));
  }

  @Test
  void shippedDefaultsSelectNoDisabledFix() {
    // The shipped system/config lists are disjoint, so wiring DISABLED changes nothing for a
    // default installation: every RXFIX entry stays selected, every DISABLED entry stays out.
    List<String> fixes =
        List.of(
            "PSFixBrokenRelationships",
            "PSFixNextNumberTable",
            "PSFixInvalidFolderRelationships",
            "PSFixOrphanedContentChangeEvents",
            "PSFixPageCatalog",
            "PSFixAcls",
            "PSFixFormUrl",
            "PSFixWidgetVisibility");
    List<String> disabled =
        List.of(
            "PSFixZerosInRelationshipProperties",
            "PSFixOrphanedManagedLinks",
            "PSFixStaleDataForContentTypes");

    for (String fix : fixes) {
      assertTrue(
          PSRxFixStartupProcess.isStartupFixEnabled(fix, fixes, disabled), fix);
    }
    for (String fix : disabled) {
      assertFalse(
          PSRxFixStartupProcess.isStartupFixEnabled(fix, fixes, disabled), fix);
    }
    assertTrue(
        PSRxFixStartupProcess.parseNameList("PSFixAcls , PSFixFormUrl")
            .equals(List.of("PSFixAcls", "PSFixFormUrl")),
        "hand-edited spacing around commas must not leak into simple-name matching");
    assertTrue(PSRxFixStartupProcess.parseNameList(null).isEmpty());
    assertTrue(PSRxFixStartupProcess.parseNameList("").isEmpty());
    assertTrue(
        PSRxFixStartupProcess.parseNameList("PSFixAcls,").equals(List.of("PSFixAcls")));
    assertEquals("RXFIX", PSRxFixStartupProcess.getPropName());
    assertEquals("DISABLED", PSRxFixStartupProcess.getDisabledPropName());
  }
}
