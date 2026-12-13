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
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemField;
import com.percussion.cms.objectstore.PSItemPropertiesDisplayTitleClear;
import com.percussion.cms.objectstore.PSTextValue;
import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.IPSPathService.PSPathNotFoundServiceException;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.folders.ItemProperties;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Field;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.UnexpectedRollbackException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class FolderAdaptorSaveItemPropertiesTest {

  @Mock private IPSPathService pathService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSSiteSectionService sectionService;
  @Mock private IPSManagedNavService navSrv;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSPageService pageService;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSPageDaoHelper pageDaoHelper;
  @Mock private IPSPageDao pageDao;
  @Mock private IPSContentWs contentService;
  @Mock private IPSRenderAssemblyBridge asmBridge;
  @Mock private IPSUserService userService;
  @Mock private IPSRedirectService redirectService;
  @Mock private IPSSiteDataService siteDataService;
  @Mock private IPSRecentService recentService;

  private FolderAdaptor adaptor;
  private final URI base = URI.create("http://localhost/rest");

  @BeforeEach
  void setUp() throws Exception {
    adaptor =
        new FolderAdaptor(
            pathService,
            folderHelper,
            sectionService,
            navSrv,
            idMapper,
            pageService,
            templateService,
            pageDaoHelper,
            pageDao,
            contentService,
            asmBridge,
            userService,
            redirectService,
            siteDataService,
            recentService);
    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);
  }

  @Test
  void saveItemPropertiesThrowsNotAuthorizedWhenUserIsNotAdmin() {
    when(userService.isAdminUser("admin1")).thenReturn(false);
    assertThrows(
        NotAuthorizedException.class,
        () -> adaptor.saveItemProperties(base, "/Assets/src/item", "n", "t"));
  }

  @Test
  void saveItemPropertiesMapsMissingSourceToFolderNotFound() throws Exception {
    when(folderHelper.findItem("//Folders/$System$/Assets/missing/item"))
        .thenThrow(new PSPathNotFoundServiceException("missing"));
    assertThrows(
        FolderNotFoundException.class,
        () -> adaptor.saveItemProperties(base, "/Assets/missing/item", "n", "t"));
  }

  @Test
  void saveItemPropertiesRejectsBlankNameAs400() {
    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.saveItemProperties(base, "/Assets/src/item", "  ", "t"));
    assertEquals(
        jakarta.ws.rs.core.Response.Status.BAD_REQUEST.getStatusCode(),
        thrown.getResponse().getStatus());
  }

  @Test
  void saveItemPropertiesPersistsNameAndDisplayTitle() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percSimpleTextAsset");
    source.setName("old");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSItemStatus status = mock(PSItemStatus.class);
    when(contentService.prepareForEdit(guid)).thenReturn(status);
    PSCoreItem core = mock(PSCoreItem.class);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(contentService.getIdByPath("//Folders/$System$/Assets/src")).thenReturn(guid);
    when(contentService.saveItems(anyList(), eq(false), eq(false), eq(guid)))
        .thenReturn(List.of(guid));

    ItemProperties saved =
        adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", "qa-title");

    assertEquals("qa-name", saved.getName());
    assertEquals("qa-title", saved.getDisplayTitle());
    verify(core).setTextField("sys_title", "qa-name");
    verify(core).setTextField("displaytitle", "qa-title");
    verify(contentService).releaseFromEdit(status, false);
    assertFalse(PSItemPropertiesDisplayTitleClear.isActive());
  }

  @Test
  void saveItemPropertiesClearsEmptyDisplayTitleAndKeepsTheName() throws Exception {
    PSCoreItem core = stubSavableItemCore();
    AtomicBoolean sawClear = new AtomicBoolean();
    when(contentService.saveItems(anyList(), eq(false), eq(false), any()))
        .thenAnswer(
            invocation -> {
              sawClear.set(PSItemPropertiesDisplayTitleClear.isActive());
              return List.of(new PSLegacyGuid(101, 1));
            });

    ItemProperties saved =
        adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", "  ");

    assertEquals("qa-name", saved.getName());
    assertEquals("", saved.getDisplayTitle());
    assertTrue(sawClear.get());
    assertFalse(PSItemPropertiesDisplayTitleClear.isActive());
    verify(core).setTextField("sys_title", "qa-name");
    verify(core).setTextField("displaytitle", "");
  }

  @Test
  void saveItemPropertiesOmitsDisplayTitleWhenItIsNull() throws Exception {
    PSCoreItem core = stubSavableItemCore();
    AtomicBoolean sawClear = new AtomicBoolean(true);
    when(contentService.saveItems(anyList(), eq(false), eq(false), any()))
        .thenAnswer(
            invocation -> {
              sawClear.set(PSItemPropertiesDisplayTitleClear.isActive());
              return List.of(new PSLegacyGuid(101, 1));
            });

    adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", null);

    assertFalse(sawClear.get());
    assertFalse(PSItemPropertiesDisplayTitleClear.isActive());
    verify(core).setTextField("sys_title", "qa-name");
    verify(core, never()).setTextField(eq("displaytitle"), any());
  }

  @Test
  void clearScopeClosesWhenTheSaveFails() throws Exception {
    stubSavableItemCore();
    when(contentService.saveItems(anyList(), eq(false), eq(false), any()))
        .thenThrow(new RuntimeException("save failed"));

    assertThrows(
        BackendException.class,
        () -> adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", ""));
    assertFalse(PSItemPropertiesDisplayTitleClear.isActive());
  }

  @Test
  void saveItemPropertiesResolvesItemInsideRequiresNew() throws Exception {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    TransactionStatus txStatus = mock(TransactionStatus.class);
    AtomicBoolean inNewTx = new AtomicBoolean(false);
    when(tm.getTransaction(any(TransactionDefinition.class)))
        .thenAnswer(
            invocation -> {
              TransactionDefinition def = invocation.getArgument(0);
              assertEquals(
                  TransactionDefinition.PROPAGATION_REQUIRES_NEW, def.getPropagationBehavior());
              inNewTx.set(true);
              return txStatus;
            });
    Field txField = FolderAdaptor.class.getDeclaredField("transactionManager");
    txField.setAccessible(true);
    txField.set(adaptor, tm);

    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percSimpleTextAsset");
    source.setName("old");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item"))
        .thenAnswer(
            invocation -> {
              assertTrue(inNewTx.get(), "findItem must run inside REQUIRES_NEW");
              return source;
            });
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSItemStatus status = mock(PSItemStatus.class);
    when(contentService.prepareForEdit(guid)).thenReturn(status);
    PSCoreItem core = mock(PSCoreItem.class);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(contentService.getIdByPath("//Folders/$System$/Assets/src")).thenReturn(guid);
    when(contentService.saveItems(anyList(), eq(false), eq(false), eq(guid)))
        .thenReturn(List.of(guid));

    adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", "qa-title");

    verify(tm, atLeastOnce()).commit(txStatus);
    verify(core).setTextField("displaytitle", "qa-title");
  }

  @Test
  void saveItemPropertiesDoesNotSucceedWhenFieldWriteRollsBack() throws Exception {
    // Commits: 1 resolve, 2 preview load, 3 field save. The save commit is the one that must fail.
    transactionManagerRollingBackOnCommit(3);
    stubSavableItem();

    BackendException thrown =
        assertThrows(
            BackendException.class,
            () -> adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", "qa-title"));

    assertInstanceOf(UnexpectedRollbackException.class, thrown.getCause());
    verify(contentService).saveItems(anyList(), eq(false), eq(false), any());
    verify(contentService).releaseFromEdit(any(PSItemStatus.class), eq(false));
  }

  private PlatformTransactionManager transactionManagerRollingBackOnCommit(int failingCommit)
      throws Exception {
    PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
    TransactionStatus txStatus = mock(TransactionStatus.class);
    AtomicInteger commits = new AtomicInteger();
    when(tm.getTransaction(any(TransactionDefinition.class)))
        .thenAnswer(
            invocation -> {
              TransactionDefinition def = invocation.getArgument(0);
              assertEquals(
                  TransactionDefinition.PROPAGATION_REQUIRES_NEW, def.getPropagationBehavior());
              return txStatus;
            });
    doAnswer(
            invocation -> {
              if (commits.incrementAndGet() == failingCommit) {
                throw new UnexpectedRollbackException("rollback-only");
              }
              return null;
            })
        .when(tm)
        .commit(any(TransactionStatus.class));
    Field txField = FolderAdaptor.class.getDeclaredField("transactionManager");
    txField.setAccessible(true);
    txField.set(adaptor, tm);
    return tm;
  }

  private void stubSavableItem() throws Exception {
    stubSavableItemCore();
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(contentService.saveItems(anyList(), eq(false), eq(false), eq(guid)))
        .thenReturn(List.of(guid));
  }

  private PSCoreItem stubSavableItemCore() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percSimpleTextAsset");
    source.setName("old");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSItemStatus status = mock(PSItemStatus.class);
    when(contentService.prepareForEdit(guid)).thenReturn(status);
    PSCoreItem core = mock(PSCoreItem.class);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(contentService.getIdByPath("//Folders/$System$/Assets/src")).thenReturn(guid);
    return core;
  }

  @Test
  void getItemPropertiesReturnsNameFromSummary() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percSimpleTextAsset");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    when(core.getFieldByName("displaytitle")).thenReturn(null);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");
    assertEquals("listed", loaded.getName());
  }

  @Test
  void getItemPropertiesReadsDisplayTitleTextNotObjectIdentity() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percFileAsset");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    PSItemField field = mock(PSItemField.class);
    PSTextValue stored = new PSTextValue("Home banner");
    when(field.getValue()).thenReturn(stored);
    when(core.getFieldByName("displaytitle")).thenReturn(field);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertEquals("Home banner", loaded.getDisplayTitle());
  }

  @Test
  void getItemPropertiesReadsABlankDisplayTitleAsEmpty() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percFileAsset");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    PSItemField field = mock(PSItemField.class);
    when(field.getValue()).thenReturn(new PSTextValue("  "));
    when(core.getFieldByName("displaytitle")).thenReturn(field);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertNull(loaded.getDisplayTitle());
  }

  @Test
  void getItemPropertiesEnrichesFullMetadataForPages() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percPage");
    source.setLabel("Page");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    PSItemField titleField = mock(PSItemField.class);
    when(titleField.getValue()).thenReturn(new PSTextValue("Home page"));
    when(core.getFieldByName("displaytitle")).thenReturn(titleField);
    PSItemField summaryField = mock(PSItemField.class);
    when(summaryField.getValue()).thenReturn(new PSTextValue("Welcome home"));
    when(core.getFieldByName("page_summary")).thenReturn(summaryField);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    com.percussion.share.data.PSItemProperties rich =
        new com.percussion.share.data.PSItemProperties();
    rich.setWorkflow("Default Workflow");
    rich.setStatus("Live");
    rich.setLastModifier("editor1");
    rich.setLastModifiedDate("2026-01-02T03:04:05.000+0000");
    rich.setLastPublishedDate("2026-01-03T03:04:05.000+0000");
    rich.setScheduledPublishDate("2026-02-01T00:00:00.000+0000");
    rich.setScheduledUnpublishDate("2026-03-01T00:00:00.000+0000");
    when(folderHelper.findItemProperties("//Folders/$System$/Assets/src/item"))
        .thenReturn(rich);
    // Static component-summary backend is unavailable in unit tests; the seam lets
    // the positive checkout/author mapping be verified behaviorally (#8113).
    FolderAdaptor spyAdaptor = spy(adaptor);
    com.percussion.cms.objectstore.PSComponentSummary comp =
        mock(com.percussion.cms.objectstore.PSComponentSummary.class);
    when(comp.getCheckoutUserName()).thenReturn("editor2");
    when(comp.getContentCreatedBy()).thenReturn("author1");
    java.util.Date created = new java.util.Date(1767225600000L);
    when(comp.getContentCreatedDate()).thenReturn(created);
    // Lenient: the fallback read only happens when the rich lookup has no modifier.
    lenient().when(comp.getContentLastModifier()).thenReturn("comp-mod");
    doReturn(comp).when(spyAdaptor).loadComponentSummary(anyInt());

    ItemProperties loaded = spyAdaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertEquals("Home page", loaded.getDisplayTitle());
    assertEquals("percPage", loaded.getContentType());
    assertEquals("Page", loaded.getContentTypeLabel());
    assertEquals("Default Workflow", loaded.getWorkflow());
    assertEquals("Live", loaded.getState());
    assertEquals("Welcome home", loaded.getSummary());
    assertEquals("editor2", loaded.getCheckoutUser());
    assertEquals("author1", loaded.getAuthor());
    assertEquals(
        com.percussion.share.dao.PSDateUtils.getDateToString(created),
        loaded.getCreatedDate());
    // Rich lookup wins for the modifier; the component summary is the fallback.
    assertEquals("editor1", loaded.getLastModifier());
    // Pages have no binary size.
    assertNull(loaded.getSize());
  }

  @Test
  void getItemPropertiesFallsBackToComponentSummaryModifier() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percPage");
    source.setLabel("Page");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    when(core.getFieldByName("displaytitle")).thenReturn(null);
    when(core.getFieldByName("page_summary")).thenReturn(null);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    com.percussion.share.data.PSItemProperties rich =
        new com.percussion.share.data.PSItemProperties();
    rich.setWorkflow("Default Workflow");
    rich.setStatus("Live");
    when(folderHelper.findItemProperties("//Folders/$System$/Assets/src/item"))
        .thenReturn(rich);
    FolderAdaptor spyAdaptor = spy(adaptor);
    com.percussion.cms.objectstore.PSComponentSummary comp =
        mock(com.percussion.cms.objectstore.PSComponentSummary.class);
    when(comp.getCheckoutUserName()).thenReturn("");
    when(comp.getContentCreatedBy()).thenReturn(null);
    when(comp.getContentCreatedDate()).thenReturn(null);
    when(comp.getContentLastModifier()).thenReturn("comp-mod");
    doReturn(comp).when(spyAdaptor).loadComponentSummary(anyInt());

    ItemProperties loaded = spyAdaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("comp-mod", loaded.getLastModifier());
    assertNull(loaded.getCheckoutUser());
    assertNull(loaded.getAuthor());
    assertNull(loaded.getCreatedDate());
  }

  @Test
  void getItemPropertiesDegradesWhenRichLookupFails() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percPage");
    source.setLabel("Page");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    when(core.getFieldByName("displaytitle")).thenReturn(null);
    when(core.getFieldByName("page_summary")).thenReturn(null);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(folderHelper.findItemProperties("//Folders/$System$/Assets/src/item"))
        .thenThrow(new RuntimeException("workflow store down"));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertNull(loaded.getDisplayTitle());
    assertEquals("percPage", loaded.getContentType());
    assertNull(loaded.getWorkflow());
    assertNull(loaded.getState());
    assertNull(loaded.getSummary());
  }

  @Test
  void saveItemPropertiesEnrichesSavedMetadataForRenamedItem() throws Exception {
    PSCoreItem core = stubSavableItemCore();
    PSDataItemSummary savedSummary = new PSDataItemSummary();
    savedSummary.setId("1-101-7");
    savedSummary.setType("percPage");
    savedSummary.setLabel("Page");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/qa-name"))
        .thenReturn(savedSummary);
    com.percussion.share.data.PSItemProperties rich =
        new com.percussion.share.data.PSItemProperties();
    rich.setWorkflow("Default Workflow");
    rich.setStatus("Live");
    when(folderHelper.findItemProperties("//Folders/$System$/Assets/src/qa-name"))
        .thenReturn(rich);
    PSItemField summaryField = mock(PSItemField.class);
    when(summaryField.getValue()).thenReturn(new PSTextValue("Saved summary"));
    // Lenient: the save flow also probes other core fields (e.g. sys_workflowid).
    lenient().when(core.getFieldByName("page_summary")).thenReturn(summaryField);

    ItemProperties saved =
        adaptor.saveItemProperties(base, "/Assets/src/item", "qa-name", "qa-title");

    assertEquals("qa-name", saved.getName());
    assertEquals("qa-title", saved.getDisplayTitle());
    assertEquals("percPage", saved.getContentType());
    assertEquals("Page", saved.getContentTypeLabel());
    assertEquals("Default Workflow", saved.getWorkflow());
    assertEquals("Live", saved.getState());
    assertEquals("Saved summary", saved.getSummary());
  }

  @Test
  void getItemPropertiesReadsFileAssetSize() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percFileAsset");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    when(core.getFieldByName("displaytitle")).thenReturn(null);
    PSItemField binaryField = mock(PSItemField.class);
    when(binaryField.getValue())
        .thenReturn(new com.percussion.cms.objectstore.PSBinaryValue(new byte[2048]));
    when(core.getFieldByName("item_file_attachment")).thenReturn(binaryField);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(contentService.loadItems(anyList(), eq(true), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertEquals("2048", loaded.getSize());
    assertEquals("percFileAsset", loaded.getContentType());
  }

  @Test
  void getItemPropertiesReadsImageAssetSize() throws Exception {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percImageAsset");
    source.setName("listed");
    when(folderHelper.findItem("//Folders/$System$/Assets/src/item")).thenReturn(source);
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    PSCoreItem core = mock(PSCoreItem.class);
    when(core.getFieldByName("displaytitle")).thenReturn(null);
    PSItemField binaryField = mock(PSItemField.class);
    when(binaryField.getValue())
        .thenReturn(new com.percussion.cms.objectstore.PSBinaryValue(new byte[4096]));
    when(core.getFieldByName("img")).thenReturn(binaryField);
    when(contentService.loadItems(anyList(), eq(false), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));
    when(contentService.loadItems(anyList(), eq(true), eq(false), eq(false), eq(false)))
        .thenReturn(Collections.singletonList(core));

    ItemProperties loaded = adaptor.getItemProperties(base, "/Assets/src/item");

    assertEquals("listed", loaded.getName());
    assertEquals("4096", loaded.getSize());
  }
}
