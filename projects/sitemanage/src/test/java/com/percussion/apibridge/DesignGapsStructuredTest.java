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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.DesignGap;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** REST-GAPS-01: designGaps are structured {code,message} on migrated Developer DTOs. */
@Tag("UnitTest")
class DesignGapsStructuredTest {

  @Test
  void contentTypeDesignGaps_retireShippedFeatureCodes() {
    List<DesignGap> gaps = ContentTypeAdaptor.contentTypeDesignGaps(true);
    Set<String> codes = gapCodes(gaps);
    for (String retired :
        List.of(
            "CT_FIELD_RULE_EXPR",
            "CT_ITEM_EXITS",
            "CT_CREATE_DELETE",
            "CT_FIELD_CREATE_DELETE",
            "CT_SHARED_FIELD_INCLUSION",
            "CT_ICON_STRATEGY",
            "CT_SEARCH_INDEXING",
            "CT_IMPORT_EXPORT")) {
      assertFalse(
          codes.contains(retired), () -> "shipped-feature gap still emitted: " + retired);
    }
    assertFalse(
        codes.contains("CT_FIELD_LABELS_WRITE"),
        "local field display labels are writable on PUT detail");
    assertGapsWellFormed(gaps);
  }

  private static Set<String> gapCodes(List<DesignGap> gaps) {
    return gaps.stream().map(DesignGap::getCode).collect(Collectors.toSet());
  }

  private static String gapMessage(List<DesignGap> gaps, String code) {
    return gaps.stream()
        .filter(g -> code.equals(g.getCode()))
        .map(DesignGap::getMessage)
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing gap " + code + ": " + gaps));
  }

  private static void assertGapMessageContains(
      List<DesignGap> gaps, String code, String... fragments) {
    String message = gapMessage(gaps, code);
    String lowered = message.toLowerCase();
    for (String fragment : fragments) {
      assertTrue(
          lowered.contains(fragment.toLowerCase()),
          () -> code + " message missing <" + fragment + ">: " + message);
    }
  }

  private static void assertGapsWellFormed(List<DesignGap> gaps) {
    for (DesignGap g : gaps) {
      assertNotNull(g.getCode());
      assertFalse(g.getCode().isBlank());
      assertNotNull(g.getMessage());
      assertFalse(g.getMessage().isBlank());
    }
  }

  @Test
  void contentTypeDesignGaps_keepGenuineRemainderCodes() {
    List<DesignGap> gaps = ContentTypeAdaptor.contentTypeDesignGaps(true);
    assertEquals(
        Set.of("CT_WF_TEMPLATE_ASSOC_SEMANTICS", "CT_TEMPLATE_ASSOC_SAVE_ORDER"),
        gapCodes(gaps));
    assertGapMessageContains(
        gaps, "CT_WF_TEMPLATE_ASSOC_SEMANTICS", "full replace", "omit", "clears");
    assertGapMessageContains(
        gaps, "CT_TEMPLATE_ASSOC_SAVE_ORDER", "separate design write", "committed");
    assertFalse(gapCodes(gaps).contains("CT_CONTROL_RESOLUTION"));
    assertGapsWellFormed(gaps);
  }

  @Test
  void contentTypeDesignGaps_addsControlResolutionWhenUnresolved() {
    List<DesignGap> gaps = ContentTypeAdaptor.contentTypeDesignGaps(false);
    assertEquals(
        Set.of(
            "CT_WF_TEMPLATE_ASSOC_SEMANTICS",
            "CT_TEMPLATE_ASSOC_SAVE_ORDER",
            "CT_CONTROL_RESOLUTION"),
        gapCodes(gaps));
    assertTrue(
        gaps.stream().anyMatch(g -> "CT_CONTROL_RESOLUTION".equals(g.getCode())),
        () -> gaps.toString());
  }

  @Test
  void templateDesignGaps_dropContentTypeAssocWhenShipped() {
    assertTrue(
        TemplateAdaptor.TEMPLATE_DESIGN_GAPS.stream()
            .noneMatch(g -> "TPL_CONTENT_TYPE_ASSOC".equals(g.getCode())),
        () -> TemplateAdaptor.TEMPLATE_DESIGN_GAPS.toString());
    assertEquals(0, TemplateAdaptor.TEMPLATE_DESIGN_GAPS.size());
  }

  @Test
  void slotDesignGaps_dropAssocGuidsOnlyWhenShipped() {
    assertTrue(
        SlotsAdaptor.SLOT_DESIGN_GAPS.stream()
            .noneMatch(g -> "SLOT_ASSOC_GUIDS_ONLY".equals(g.getCode())),
        () -> SlotsAdaptor.SLOT_DESIGN_GAPS.toString());
    assertEquals(0, SlotsAdaptor.SLOT_DESIGN_GAPS.size());
  }

  @Test
  void sharedFieldControlPropertyDesignGaps_matchGroupRemainingWork() {
    // SF_SPA_EDITOR retired (#6126): the SPA shared-field editor (group
    // create/save/delete, nested field add/delete, control-property + choice
    // save on detail) has shipped, so only the system-def catalog split remains.
    assertEquals(1, SharedFieldsAdaptor.CONTROL_PROPERTY_DESIGN_GAPS.size());
    assertEquals(
        "SF_SYSTEM_DEF_SEPARATE",
        SharedFieldsAdaptor.CONTROL_PROPERTY_DESIGN_GAPS.get(0).getCode());
    assertTrue(
        SharedFieldsAdaptor.CONTROL_PROPERTY_DESIGN_GAPS.stream()
            .noneMatch(g -> "SF_SPA_EDITOR".equals(g.getCode())),
        () -> SharedFieldsAdaptor.CONTROL_PROPERTY_DESIGN_GAPS.toString());
  }

  @Test
  void systemDefControlPropertyDesignGaps_dropStylesheetAndAppFlow() {
    assertTrue(SystemDefAdaptor.CONTROL_PROPERTY_DESIGN_GAPS.isEmpty());
    assertEquals(
        SystemDefAdaptor.CONTROL_PROPERTY_DESIGN_GAPS, SystemDefAdaptor.STYLESHEET_DESIGN_GAPS);
    assertEquals(
        SystemDefAdaptor.CONTROL_PROPERTY_DESIGN_GAPS,
        SystemDefAdaptor.APPLICATION_FLOW_DESIGN_GAPS);
  }

  @Test
  void sharedFieldGroupDesignGaps_useSystemDefSeparateCode() {
    assertEquals(1, SharedFieldsAdaptor.DESIGN_GAPS.size());
    assertEquals(SharedFieldsAdaptor.DESIGN_GAPS, SharedFieldsAdaptor.CONTROL_PROPERTY_DESIGN_GAPS);
    DesignGap gap = SharedFieldsAdaptor.DESIGN_GAPS.get(0);
    assertEquals("SF_SYSTEM_DEF_SEPARATE", gap.getCode());
    assertGapMessageContains(SharedFieldsAdaptor.DESIGN_GAPS, "SF_SYSTEM_DEF_SEPARATE", "System def");
    assertGapsWellFormed(SharedFieldsAdaptor.DESIGN_GAPS);
  }

  @Test
  void systemDefDesignGaps_useSharedFieldsSeparateCode() {
    assertEquals(1, SystemDefAdaptor.DESIGN_GAPS.size());
    assertEquals(
        "SYS_SHARED_FIELDS_SEPARATE", SystemDefAdaptor.DESIGN_GAPS.get(0).getCode());
    assertGapMessageContains(
        SystemDefAdaptor.DESIGN_GAPS, "SYS_SHARED_FIELDS_SEPARATE", "Shared field groups");
    assertGapsWellFormed(SystemDefAdaptor.DESIGN_GAPS);
  }

  @Test
  void controlDesignGaps_useSystemReadonlyCode() {
    assertEquals(1, ControlAdaptor.DESIGN_GAPS.size());
    assertEquals("CTL_SYSTEM_READONLY", ControlAdaptor.DESIGN_GAPS.get(0).getCode());
    assertGapMessageContains(ControlAdaptor.DESIGN_GAPS, "CTL_SYSTEM_READONLY", "read-only");
    assertGapsWellFormed(ControlAdaptor.DESIGN_GAPS);
  }

  @Test
  void localesDesignGaps_useRuntimeOnlyCode() {
    assertEquals(1, LocalesAdaptor.DESIGN_GAPS.size());
    assertEquals("LOC_FORMAT_CHAIN_RUNTIME_ONLY", LocalesAdaptor.DESIGN_GAPS.get(0).getCode());
    assertGapMessageContains(
        LocalesAdaptor.DESIGN_GAPS, "LOC_FORMAT_CHAIN_RUNTIME_ONLY", "Format resolution chain");
    assertGapsWellFormed(LocalesAdaptor.DESIGN_GAPS);
  }

  @Test
  void serverConfigDesignGaps_useCreateUnsupportedCode() {
    assertEquals(1, ServerConfigAdaptor.DESIGN_GAPS.size());
    assertEquals("CFG_CREATE_UNSUPPORTED", ServerConfigAdaptor.DESIGN_GAPS.get(0).getCode());
    assertGapMessageContains(
        ServerConfigAdaptor.DESIGN_GAPS,
        "CFG_CREATE_UNSUPPORTED",
        "Configuration create is not supported");
    assertGapsWellFormed(ServerConfigAdaptor.DESIGN_GAPS);
  }

  @Test
  void pipelinesDesignGaps_useGraphWriteUnsupportedCode() {
    List<DesignGap> gaps = PipelinesAdaptor.defaultDesignGaps();
    assertEquals(1, gaps.size());
    assertEquals("PIPE_IR_GRAPH_WRITE_UNSUPPORTED", gaps.get(0).getCode());
    assertGapMessageContains(
        gaps, "PIPE_IR_GRAPH_WRITE_UNSUPPORTED", "graph editor", "classic XML write");
    assertGapsWellFormed(gaps);
  }

  @Test
  void applicationFileAndRelationshipTypeDesignGaps_areEmptyCatalogs() {
    assertTrue(ApplicationFileAdaptor.DESIGN_GAPS.isEmpty());
    assertTrue(RelationshipTypeAdaptor.DESIGN_GAPS.isEmpty());
  }

  @Test
  void searchDesignGaps_useViewsSeparateCatalogCode() {
    assertEquals(1, SearchAdaptor.DESIGN_GAPS.size());
    assertEquals("SR_VIEWS_SEPARATE_CATALOG", SearchAdaptor.DESIGN_GAPS.get(0).getCode());
    assertGapMessageContains(
        SearchAdaptor.DESIGN_GAPS, "SR_VIEWS_SEPARATE_CATALOG", "Views are a separate catalog");
    assertGapsWellFormed(SearchAdaptor.DESIGN_GAPS);
  }

  @Test
  void viewDesignGaps_usePackagedImmutableAndSeparateCatalogCodes() {
    assertEquals(2, ViewAdaptor.DESIGN_GAPS.size());
    assertEquals(
        Set.of("VW_PACKAGED_IMMUTABLE", "VW_SEARCHES_SEPARATE_CATALOG"),
        gapCodes(ViewAdaptor.DESIGN_GAPS));
    assertGapMessageContains(
        ViewAdaptor.DESIGN_GAPS, "VW_PACKAGED_IMMUTABLE", "Inbox-family", "sys_cxViews");
    assertGapMessageContains(
        ViewAdaptor.DESIGN_GAPS,
        "VW_SEARCHES_SEPARATE_CATALOG",
        "Searches are a separate catalog");
    assertGapsWellFormed(ViewAdaptor.DESIGN_GAPS);
  }
}
