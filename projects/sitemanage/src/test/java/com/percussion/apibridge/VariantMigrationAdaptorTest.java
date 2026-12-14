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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.admintools.VariantSelection;
import com.percussion.rest.admintools.VariantSummary;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.ui.PSVariantMigrationBean;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Admin gating + selection validation for the Variant Migration tool (#8176). */
@Tag("UnitTest")
class VariantMigrationAdaptorTest {

  private static final List<String> ADMIN = List.of("Admin");

  private static final class FakeEngine implements VariantMigrationAdaptor.VariantMigrationEngine {
    List<VariantSelection> lastSelections;
    List<VariantSummary> list = List.of();
    List<VariantSummary> converted = List.of();

    @Override
    public List<VariantSummary> list() {
      return list;
    }

    @Override
    public List<VariantSummary> convert(List<VariantSelection> selections) {
      lastSelections = new ArrayList<>(selections);
      return converted;
    }
  }

  private FakeEngine engine;
  private VariantMigrationAdaptor adaptor;

  @BeforeEach
  void setUp() {
    engine = new FakeEngine();
    adaptor = new VariantMigrationAdaptor(engine, () -> ADMIN);
  }

  @Test
  void listDelegatesToEngine() {
    VariantSummary summary = new VariantSummary();
    summary.setName("Variant A");
    engine.list = List.of(summary);
    assertSame(engine.list, adaptor.listVariants());
  }

  @Test
  void convertDelegatesSelections() {
    List<VariantSelection> selections = List.of(new VariantSelection("Variant A", "Template A"));
    List<VariantSummary> converted = List.of(new VariantSummary());
    engine.converted = converted;
    assertSame(converted, adaptor.convert(selections));
    assertEquals(selections, engine.lastSelections);
  }

  @Test
  void emptySelectionIsRejectedBeforeEngine() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.convert(List.of()));
    assertThrows(IllegalArgumentException.class, () -> adaptor.convert(null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.convert(java.util.Collections.singletonList(null)));
    assertEquals(null, engine.lastSelections, "engine must not run for an empty selection");
  }

  @Test
  void nonAdminIsForbidden() {
    VariantMigrationAdaptor nonAdmin =
        new VariantMigrationAdaptor(engine, () -> List.of("Designer"));
    assertThrows(SecurityException.class, nonAdmin::listVariants);
    assertThrows(
        SecurityException.class,
        () -> nonAdmin.convert(List.of(new VariantSelection("Variant A", null))));
  }

  @Test
  void assemblyExceptionSurfacesAsIllegalState() {
    VariantMigrationAdaptor failing =
        new VariantMigrationAdaptor(
            new VariantMigrationAdaptor.VariantMigrationEngine() {
              @Override
              public List<VariantSummary> list() throws PSAssemblyException {
                throw new PSAssemblyException(0, "boom");
              }

              @Override
              public List<VariantSummary> convert(List<VariantSelection> selections)
                  throws PSAssemblyException {
                throw new PSAssemblyException(0, "boom");
              }
            },
            () -> ADMIN);
    assertThrows(IllegalStateException.class, failing::listVariants);
    assertThrows(
        IllegalStateException.class,
        () -> failing.convert(List.of(new VariantSelection("Variant A", null))));
  }

  @Test
  void engineSortedIsNullSafeAndNumeric() {
    assertEquals(List.of(), VariantMigrationAdaptor.PSVariantMigrationEngine.sorted(null));
    assertEquals(
        List.of(301, 302, 305),
        VariantMigrationAdaptor.PSVariantMigrationEngine.sorted(List.of(305, 301, 302)));
  }

  @Test
  void engineToSummariesMapsAllFieldsAndIsNullSafe() {
    PSVariantMigrationBean.Variant variant =
        new PSVariantMigrationBean.Variant("legacy.variant", "../rxs/legacy", "P.xsl");
    variant.getContenttypes().add(302);
    variant.getContenttypes().add(301);
    variant.setProcessed(true);
    variant.setNewtemplatename("legacy.variant_v1");
    variant.getErrors().add("boom");

    List<VariantSummary> summaries =
        VariantMigrationAdaptor.PSVariantMigrationEngine.toSummaries(List.of(variant));
    assertEquals(1, summaries.size());
    VariantSummary summary = summaries.get(0);
    assertEquals("legacy.variant", summary.getName());
    assertEquals("../rxs/legacy", summary.getResource());
    assertEquals("P.xsl", summary.getStylesheet());
    assertEquals(List.of(301, 302), summary.getContentTypes());
    assertTrue(summary.isProcessed());
    assertEquals("legacy.variant_v1", summary.getNewTemplateName());
    assertEquals(List.of("boom"), summary.getErrors());

    assertEquals(
        List.of(), VariantMigrationAdaptor.PSVariantMigrationEngine.toSummaries(null));
  }

  @Test
  void engineApplySelectionsValidatesAndAppliesTemplateName() {
    PSVariantMigrationBean.Variant variant =
        new PSVariantMigrationBean.Variant("legacy.variant", "../rxs/legacy", "P.xsl");
    Map<String, PSVariantMigrationBean.Variant> byName = new LinkedHashMap<>();
    byName.put(variant.getName(), variant);

    VariantMigrationAdaptor.PSVariantMigrationEngine.applySelections(
        byName, List.of(new VariantSelection(" legacy.variant ", "  Custom Template ")));
    assertTrue(Boolean.TRUE.equals(variant.getSelected()));
    assertEquals("Custom Template", variant.getNewtemplatename());

    assertThrows(
        IllegalArgumentException.class,
        () ->
            VariantMigrationAdaptor.PSVariantMigrationEngine.applySelections(
                byName, List.of(new VariantSelection("Unknown", null))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            VariantMigrationAdaptor.PSVariantMigrationEngine.applySelections(
                byName, List.of(new VariantSelection("  ", null))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            VariantMigrationAdaptor.PSVariantMigrationEngine.applySelections(
                byName, Collections.singletonList(null)));
  }

  @Test
  void engineApplySelectionsLeavesComputedNameWhenBlank() {
    PSVariantMigrationBean.Variant variant =
        new PSVariantMigrationBean.Variant("legacy.variant", "../rxs/legacy", "P.xsl");
    Map<String, PSVariantMigrationBean.Variant> byName = Map.of("legacy.variant", variant);
    VariantMigrationAdaptor.PSVariantMigrationEngine.applySelections(
        byName, List.of(new VariantSelection("legacy.variant", "   ")));
    assertTrue(Boolean.TRUE.equals(variant.getSelected()));
    assertNull(variant.getNewtemplatename());
  }
}
