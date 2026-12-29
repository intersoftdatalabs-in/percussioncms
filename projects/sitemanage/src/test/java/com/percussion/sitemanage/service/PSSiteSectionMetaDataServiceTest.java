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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.sitemanage.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.sitemanage.service.impl.PSSiteSectionMetaDataService;
import com.percussion.webservices.content.IPSContentWs;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link
 * PSSiteSectionMetaDataService} over a mocked folder helper / content WS. Pins the {@code
 * .system} category path composition, guard rails (section must start with {@code //}, category
 * must not contain the separator, item id must not be blank), category listing tolerance, item
 * lookup empty-vs-delegate, section reverse lookup filtering, and exception wrapping.
 */
@Tag("UnitTest")
class PSSiteSectionMetaDataServiceTest {

  private static final String SECTION = "//Sites/Demo/Home";
  private static final String CATEGORY_PATH = SECTION + "/.system/Templates";

  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSContentWs contentWs;

  private PSSiteSectionMetaDataService service;
  private PSSiteSectionMetaDataService.SectionPath section;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    service = new PSSiteSectionMetaDataService(folderHelper, contentWs);
    section = new PSSiteSectionMetaDataService.SectionPath(SECTION);
    when(folderHelper.pathSeparator()).thenReturn("/");
    // These answers call folderHelper.pathSeparator(); tests that restub concatPath must use
    // doReturn(...).when(...) so Mockito does not execute this answer during stubbing capture.
    when(folderHelper.concatPath(anyString(), anyString(), anyString()))
        .thenAnswer(
            inv -> {
              Object[] args = inv.getArguments();
              StringBuilder sb = new StringBuilder((String) args[0]);
              for (int i = 1; i < args.length; i++) {
                // CMS logical paths always use "/"; pathSeparator() is stubbed to "/" above.
                sb.append(folderHelper.pathSeparator()).append((String) args[i]);
              }
              return sb.toString();
            });
    when(folderHelper.concatPath(anyString(), anyString()))
        .thenAnswer(
            inv ->
                inv.getArgument(0, String.class)
                    + folderHelper.pathSeparator()
                    + inv.getArgument(1, String.class));
  }

  @Test
  void constructorRejectsNullFolderHelper() {
    assertThrows(NullPointerException.class, () -> new PSSiteSectionMetaDataService(null, contentWs));
  }

  @Test
  void addItemComposesSystemCategoryPathAndDelegates() throws Exception {
    service.addItem(section, "Templates", "101");
    verify(folderHelper).addItem(CATEGORY_PATH, "101");
  }

  @Test
  void addItemRejectsBlankItemIdBeforeDelegating() throws Exception {
    assertThrows(IllegalArgumentException.class, () -> service.addItem(section, "Templates", " "));
    // sectionToPath already ran (concat), but the item must never reach the helper.
    verify(folderHelper, org.mockito.Mockito.never()).addItem(anyString(), anyString());
  }

  @Test
  void addItemRejectsSectionWithoutLeadingDoubleSlash() {
    var bad = new PSSiteSectionMetaDataService.SectionPath("Sites/Demo");
    assertThrows(IllegalArgumentException.class, () -> service.addItem(bad, "Templates", "101"));
  }

  @Test
  void addItemRejectsCategoryContainingSeparator() {
    assertThrows(
        IllegalArgumentException.class, () -> service.addItem(section, "Bad/Category", "101"));
  }

  @Test
  void addItemWrapsHelperFailureWithCause() throws Exception {
    doThrow(new Exception("db down")).when(folderHelper).addItem(anyString(), anyString());
    var ex =
        assertThrows(
            IPSSiteSectionMetaDataService.PSSiteSectionMetaDataServiceException.class,
            () -> service.addItem(section, "Templates", "101"));
    assertEquals("db down", ex.getCause().getMessage());
    assertTrue(ex.getMessage().contains("Templates"), ex.getMessage());
  }

  @Test
  void removeItemDelegatesAsNonPurge() throws Exception {
    service.removeItem(section, "Templates", "101");
    verify(folderHelper).removeItem(CATEGORY_PATH, "101", false);
  }

  @Test
  void containCategoryFolderReflectsContentLookup() {
    doReturn(SECTION + "/.system").when(folderHelper).concatPath(SECTION, ".system");
    when(contentWs.getIdByPath(SECTION + "/.system")).thenReturn(mock(com.percussion.utils.guid.IPSGuid.class));
    assertTrue(service.containCategoryFolder(section));

    when(contentWs.getIdByPath(anyString())).thenReturn(null);
    assertFalse(service.containCategoryFolder(section));
  }

  @Test
  void containCategoryFolderIsFalseForNullSectionPath() {
    var empty = new PSSiteSectionMetaDataService.SectionPath(null);
    assertFalse(service.containCategoryFolder(empty));
  }

  @Test
  void findCategoriesMapsChildPathsToNames() throws Exception {
    doReturn(SECTION + "/.system").when(folderHelper).concatPath(SECTION, ".system");
    when(folderHelper.findChildren(SECTION + "/.system"))
        .thenReturn(List.of(SECTION + "/.system/Templates", SECTION + "/.system/PageCatalog"));
    when(folderHelper.name(anyString()))
        .thenAnswer(inv -> inv.getArgument(0, String.class).substring(inv.getArgument(0, String.class).lastIndexOf('/') + 1));

    assertEquals(List.of("Templates", "PageCatalog"), service.findCategories(section));
  }

  @Test
  void findCategoriesReturnsEmptyWhenHelperFails() throws Exception {
    doReturn(SECTION + "/.system").when(folderHelper).concatPath(SECTION, ".system");
    when(folderHelper.findChildren(anyString())).thenThrow(new Exception("no folder"));
    assertTrue(service.findCategories(section).isEmpty());
  }

  @Test
  void findItemsReturnsEmptyWhenPathPointsToNothing() throws Exception {
    when(folderHelper.pathTarget(CATEGORY_PATH))
        .thenReturn(new IPSFolderHelper.PathTarget(CATEGORY_PATH));
    assertTrue(service.findItems(section, "Templates").isEmpty());
    verify(folderHelper).pathTarget(CATEGORY_PATH);
  }

  @Test
  void findItemsDelegatesWhenPathExists() throws Exception {
    IPSItemSummary item = mock(IPSItemSummary.class);
    var folderItem = mock(IPSItemSummary.class);
    when(folderItem.getCategory()).thenReturn(IPSItemSummary.Category.FOLDER);
    // Build the target before stubbing: its constructor calls getCategory() on the mock,
    // which would trip UnfinishedStubbing if evaluated inside thenReturn(...).
    var target = new IPSFolderHelper.PathTarget(CATEGORY_PATH, folderItem);
    when(folderHelper.pathTarget(CATEGORY_PATH)).thenReturn(target);
    when(folderHelper.findItems(CATEGORY_PATH)).thenReturn(List.of(item));

    assertEquals(List.of(item), service.findItems(section, "Templates"));
  }

  @Test
  void findSectionsFiltersToSystemCategorySuffixAndStripsIt() throws Exception {
    doReturn(".system/Templates").when(folderHelper).concatPath(".system", "Templates");
    when(folderHelper.findPaths("101"))
        .thenReturn(
            List.of(
                "//Sites/A/.system/Templates",
                "//Sites/B/other",
                "//Sites/C/.system/TemplatesExtra",
                "//Sites/D/.system/Templates"));

    var sections = service.findSections("Templates", "101");
    assertEquals(
        List.of("//Sites/A", "//Sites/D"),
        sections.stream().map(s -> ((PSSiteSectionMetaDataService.SectionPath) s).getFolderPath()).toList());
  }

  @Test
  void findSectionsWrapsHelperFailure() throws Exception {
    when(folderHelper.findPaths(anyString())).thenThrow(new Exception("index down"));
    var ex =
        assertThrows(
            IPSSiteSectionMetaDataService.PSSiteSectionMetaDataServiceException.class,
            () -> service.findSections("Templates", "101"));
    assertTrue(ex.getMessage().contains("101"), ex.getMessage());
  }

  @Test
  void removeCategoryDeletesComposedPathAndWrapsFailure() throws Exception {
    service.removeCategory(section, "Templates");
    verify(folderHelper).deleteFolder(CATEGORY_PATH);

    doThrow(new Exception("locked")).when(folderHelper).deleteFolder(anyString());
    var ex =
        assertThrows(
            IPSSiteSectionMetaDataService.PSSiteSectionMetaDataServiceException.class,
            () -> service.removeCategory(section, "Templates"));
    assertTrue(ex.getMessage().contains("Templates"), ex.getMessage());
  }

  @Test
  void sectionPathEqualityHashAndStringForm() {
    var a = new PSSiteSectionMetaDataService.SectionPath(SECTION);
    var b = new PSSiteSectionMetaDataService.SectionPath(SECTION);
    assertEquals(a, b);
    assertEquals(a.hashCode(), b.hashCode());
    assertEquals(0, new PSSiteSectionMetaDataService.SectionPath(null).hashCode());
    assertTrue(a.toString().contains(SECTION), a.toString());
    a.setFolderPath("//Sites/Other");
    assertEquals("//Sites/Other", a.getFolderPath());
  }
}
