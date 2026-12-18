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
package com.percussion.design.objectstore.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSAcl;
import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSApplicationFlow;
import com.percussion.design.objectstore.PSCommandHandlerStylesheets;
import com.percussion.design.objectstore.PSContentEditorSharedDef;
import com.percussion.design.objectstore.PSParam;
import com.percussion.design.objectstore.PSSharedFieldGroup;
import com.percussion.design.objectstore.PSStylesheet;
import com.percussion.design.objectstore.PSUrlRequest;
import com.percussion.error.PSNotFoundException;
import com.percussion.error.PSNotLockedException;
import com.percussion.security.PSSecurityToken;
import com.percussion.services.notification.PSNotificationHelper;
import com.percussion.util.PSCollection;
import com.percussion.utils.io.PathUtils;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;
import org.w3c.dom.Document;

/**
 * Behavior-preservation tests for the complexity reduction refactor of {@link
 * PSServerXmlObjectStore} (issue #8325): application file saves, application save, shared def
 * loading and shared def saving.
 */
@DisplayName("PSServerXmlObjectStore complexity refactor behavior (#8325)")
class PSServerXmlObjectStoreRefactorTest {

  @TempDir Path tmp;

  @AfterEach
  void clearThreadRxDir() {
    PathUtils.unsetThreadOnlyRxDir(tmp.toFile());
  }

  @Test
  void saveApplicationFileWithoutLocking_createsNestedFileAndRespectsOverwrite() throws Exception {
    StoreFixture fx = fixture();
    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanReadApplication(anyString(), any(), anyBoolean());
    fx.addAppSummary("TestApp", 1, "apps/TestApp");
    stubStreams(fx.handler);
    PSSecurityToken tok = mock(PSSecurityToken.class);

    try (MockedStatic<PSNotificationHelper> notify = mockStatic(PSNotificationHelper.class)) {
      boolean existed =
          store.saveApplicationFileWithoutLocking(
              "TestApp",
              new File("nested" + File.separator + "test.txt"),
              new ByteArrayInputStream("hello".getBytes(StandardCharsets.UTF_8)),
              false,
              tok,
              false);
      assertFalse(existed);
      File saved = tmp.resolve("apps").resolve("TestApp").resolve("nested").resolve("test.txt").toFile();
      assertEquals("hello", Files.readString(saved.toPath()));

      boolean existedNoOverwrite =
          store.saveApplicationFileWithoutLocking(
              "TestApp",
              new File("nested" + File.separator + "test.txt"),
              new ByteArrayInputStream("ignored".getBytes(StandardCharsets.UTF_8)),
              false,
              tok,
              false);
      assertTrue(existedNoOverwrite);
      assertEquals("hello", Files.readString(saved.toPath()));

      boolean existedOverwrite =
          store.saveApplicationFileWithoutLocking(
              "TestApp",
              new File("nested" + File.separator + "test.txt"),
              new ByteArrayInputStream("updated".getBytes(StandardCharsets.UTF_8)),
              true,
              tok,
              false);
      assertTrue(existedOverwrite);
      assertEquals("updated", Files.readString(saved.toPath()));
      notify.verify(() -> PSNotificationHelper.notifyFile(any(File.class)), org.mockito.Mockito.times(2));
    }
  }

  @Test
  void saveApplicationFileWithoutLocking_createsFolderAndRejectsInvalidTargets() throws Exception {
    StoreFixture fx = fixture();
    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanReadApplication(anyString(), any(), anyBoolean());
    fx.addAppSummary("TestApp", 1, "apps/TestApp");
    PSSecurityToken tok = mock(PSSecurityToken.class);

    File folder = new File("made" + File.separator + "folder");
    assertFalse(
        store.saveApplicationFileWithoutLocking("TestApp", folder, null, false, tok, true));
    assertTrue(tmp.resolve("apps").resolve("TestApp").resolve("made").resolve("folder").toFile().isDirectory());
    assertTrue(
        store.saveApplicationFileWithoutLocking("TestApp", folder, null, false, tok, true));

    assertThrows(
        IllegalArgumentException.class,
        () -> store.saveApplicationFileWithoutLocking("", new File("a"), null, false, tok, false));
    assertThrows(
        IllegalArgumentException.class,
        () -> store.saveApplicationFileWithoutLocking("TestApp", null, null, false, tok, false));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            store.saveApplicationFileWithoutLocking(
                "TestApp", new File("a"), null, false, null, false));
    assertThrows(
        PSNotFoundException.class,
        () ->
            store.saveApplicationFileWithoutLocking(
                "MissingApp",
                new File("a"),
                new ByteArrayInputStream(new byte[0]),
                false,
                tok,
                false));

    File folderTarget = tmp.resolve("apps").resolve("TestApp").resolve("folderTarget").toFile();
    assertTrue(folderTarget.mkdirs());
    assertThrows(
        PSNotFoundException.class,
        () ->
            store.saveApplicationFileWithoutLocking(
                "TestApp",
                new File("folderTarget"),
                new ByteArrayInputStream(new byte[0]),
                false,
                tok,
                false));
  }

  @Test
  void saveApplicationFile_checksLockBeforeWriting() throws Exception {
    StoreFixture fx = fixture();
    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanReadApplication(anyString(), any(), anyBoolean());
    fx.addAppSummary("TestApp", 1, "apps/TestApp");
    stubStreams(fx.handler);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    IPSLockerId lockId = mock(IPSLockerId.class);

    doReturn(false).when(store).isApplicationLocked(any(), anyString());
    assertThrows(
        PSNotLockedException.class,
        () ->
            store.saveApplicationFile(
                "TestApp",
                new File("locked.txt"),
                new ByteArrayInputStream("x".getBytes(StandardCharsets.UTF_8)),
                true,
                lockId,
                tok));

    doReturn(true).when(store).isApplicationLocked(any(), anyString());
    doNothing().when(store).getApplicationLock(any(), anyString(), anyInt());
    try (MockedStatic<PSNotificationHelper> notify = mockStatic(PSNotificationHelper.class)) {
      store.saveApplicationFile(
          "TestApp",
          new File("locked.txt"),
          new ByteArrayInputStream("x".getBytes(StandardCharsets.UTF_8)),
          true,
          lockId,
          tok);
    }
    verify(store).getApplicationLock(lockId, "TestApp-locked.txt", 30);
    assertTrue(tmp.resolve("apps").resolve("TestApp").resolve("locked.txt").toFile().isFile());
  }

  @Test
  void saveApplication_writesXmlAndNotifiesListeners() throws Exception {
    StoreFixture fx = fixture();
    PSApplication app = mock(PSApplication.class);
    when(app.getName()).thenReturn("TestApp");
    when(app.getId()).thenReturn(1);
    when(app.getRequestRoot()).thenReturn("apps/TestApp");
    when(app.getAcl()).thenReturn(new PSAcl());
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(doc.createElement("application"));
    when(app.toXml()).thenReturn(doc);
    fx.sums.addSummary(app, false);

    File appFile = tmp.resolve("apps").resolve("TestApp").resolve("TestApp.xml").toFile();
    when(fx.handler.getApplicationFile("TestApp")).thenReturn(appFile);
    stubStreams(fx.handler);

    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanSaveApplication(any(), any());
    doReturn(true).when(store).isApplicationLocked(any(), anyString());
    doNothing().when(store).getApplicationLock(any(), anyString(), anyInt());
    IPSLockerId lockId = mock(IPSLockerId.class);
    PSSecurityToken tok = mock(PSSecurityToken.class);

    store.saveApplication(app, lockId, tok, false);

    assertTrue(appFile.isFile());
    assertTrue(appFile.length() > 0);
    verify(fx.handler).notifyApplicationListeners(app, false, false);
    verify(fx.handler).releaseOutputStream(any(OutputStream.class), eq(appFile));
  }

  @Test
  void saveApplication_refreshesSummaryEnabledOnNonRenameSave() throws Exception {
    // #8406: an enable flip saved without rename must refresh the cached
    // summary, or activation gates keep answering "disabled" for the app.
    StoreFixture fx = fixture();
    PSApplication app = mock(PSApplication.class);
    when(app.getName()).thenReturn("TestApp");
    when(app.getId()).thenReturn(1);
    when(app.getRequestRoot()).thenReturn("apps/TestApp");
    when(app.getAcl()).thenReturn(new PSAcl());
    when(app.isEnabled()).thenReturn(false);
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(doc.createElement("application"));
    when(app.toXml()).thenReturn(doc);
    fx.sums.addSummary(app, false);
    assertFalse(fx.sums.getSummary("TestApp").isEnabled());

    File appFile = tmp.resolve("apps").resolve("TestApp").resolve("TestApp.xml").toFile();
    when(fx.handler.getApplicationFile("TestApp")).thenReturn(appFile);
    stubStreams(fx.handler);

    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanSaveApplication(any(), any());
    doReturn(true).when(store).isApplicationLocked(any(), anyString());
    doNothing().when(store).getApplicationLock(any(), anyString(), anyInt());
    IPSLockerId lockId = mock(IPSLockerId.class);
    PSSecurityToken tok = mock(PSSecurityToken.class);

    when(app.isEnabled()).thenReturn(true);
    store.saveApplication(app, lockId, tok, false);

    assertTrue(fx.sums.getSummary("TestApp").isEnabled());
  }

  @Test
  void saveApplication_renamesApplicationRootAndOldFile() throws Exception {
    StoreFixture fx = fixture();
    Path appsDir = tmp.resolve("apps");
    Path oldRoot = appsDir.resolve("OldApp");
    Files.createDirectories(oldRoot);
    Files.writeString(oldRoot.resolve("marker.txt"), "old-content");
    Path objectsDir = tmp.resolve("objects");
    Files.createDirectories(objectsDir);
    File oldAppFile = objectsDir.resolve("OldApp.xml").toFile();
    Files.writeString(oldAppFile.toPath(), "<old/>");
    File newAppFile = objectsDir.resolve("NewApp.xml").toFile();

    PSApplication oldApp = mock(PSApplication.class);
    when(oldApp.getName()).thenReturn("OldApp");
    when(oldApp.getId()).thenReturn(1);
    when(oldApp.getRequestRoot()).thenReturn("apps/OldApp");
    when(oldApp.getAcl()).thenReturn(new PSAcl());
    fx.sums.addSummary(oldApp, false);

    PSApplication newApp = mock(PSApplication.class);
    when(newApp.getName()).thenReturn("NewApp");
    when(newApp.getId()).thenReturn(1);
    when(newApp.getRequestRoot()).thenReturn("apps/NewApp");
    when(newApp.getAcl()).thenReturn(new PSAcl());
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(doc.createElement("application"));
    when(newApp.toXml()).thenReturn(doc);

    when(fx.handler.getApplicationFile("NewApp")).thenReturn(newAppFile);
    when(fx.handler.getApplicationFile("OldApp")).thenReturn(oldAppFile);
    stubStreams(fx.handler);

    PSServerXmlObjectStore store = spy(fx.store);
    doNothing().when(store).checkCanSaveApplication(any(), any());
    doReturn(true).when(store).isApplicationLocked(any(), anyString());
    doNothing().when(store).getApplicationLock(any(), anyString(), anyInt());
    IPSLockerId lockId = mock(IPSLockerId.class);
    PSSecurityToken tok = mock(PSSecurityToken.class);

    store.saveApplication(newApp, lockId, tok, false);

    assertTrue(newAppFile.isFile());
    assertFalse(oldAppFile.exists());
    assertFalse(Files.exists(oldRoot));
    assertTrue(tmp.resolve("apps").resolve("NewApp").resolve("marker.txt").toFile().isFile());
    assertNotNull(fx.sums.getSummary("NewApp"));
    verify(fx.handler).removeVirtualAppDirectory("apps/OldApp");
    verify(fx.handler).notifyApplicationListeners(newApp, false, false);
  }

  @Test
  void getContentEditorSharedDef_mergesFilesCachesAndRebuildsOnChanges() throws Exception {
    StoreFixture fx = fixture();
    byte[] xml = sharedDefTemplate();
    Path sharedDir = sharedDir();
    Path a = sharedDir.resolve("a.xml");
    Path b = sharedDir.resolve("b.xml");
    Files.write(a, xml);
    Files.write(b, xml);
    stubStreams(fx.handler);

    PSContentEditorSharedDef first = fx.store.getContentEditorSharedDef();
    assertNotNull(first);
    assertEquals(Set.of("a.xml", "b.xml"), groupFilenames(first));

    PSContentEditorSharedDef cached = fx.store.getContentEditorSharedDef();
    assertSame(first, cached);

    Files.writeString(a, "\n<!-- changed -->", StandardOpenOption.APPEND);
    PSContentEditorSharedDef rebuilt = fx.store.getContentEditorSharedDef();
    assertNotSame(first, rebuilt);
    assertEquals(Set.of("a.xml", "b.xml"), groupFilenames(rebuilt));

    Files.delete(b);
    PSContentEditorSharedDef afterDelete = fx.store.getContentEditorSharedDef();
    assertNotNull(afterDelete);
    assertEquals(Set.of("a.xml"), groupFilenames(afterDelete));
  }

  @Test
  void getContentEditorSharedDef_returnsEmptyDefWhenNoSharedFilesExist() throws Exception {
    StoreFixture fx = fixture();
    PSContentEditorSharedDef def = fx.store.getContentEditorSharedDef();
    assertNotNull(def);
    assertFalse(def.getFieldGroups().hasNext());
  }

  @Test
  void saveContentEditorSharedDefFile_groupsByFilenameAndDeletesStaleFiles() throws Exception {
    StoreFixture fx = fixture();
    stubStreams(fx.handler);
    Path sharedDir = sharedDir();
    Files.writeString(sharedDir.resolve("stale.xml"), "<stale/>");

    PSContentEditorSharedDef def = sharedDefFromTemplate();
    Iterator<PSSharedFieldGroup> groups = def.getFieldGroups();
    while (groups.hasNext()) {
      groups.next().setFilename("groups.xml");
    }
    PSUrlRequest request =
        new PSUrlRequest("req", "http://example.test/", new PSCollection<>(PSParam.class));
    PSApplicationFlow flow = new PSApplicationFlow("handler", request);
    flow.setFilename("flow.xml");
    PSCommandHandlerStylesheets sheets =
        new PSCommandHandlerStylesheets("handler", new PSStylesheet(request));
    sheets.setFilename("styles.xml");
    def.setApplicationFlow(flow);
    def.setStylesheetSet(sheets);

    fx.store.saveContentEditorSharedDefFile(def);

    assertTrue(Files.exists(sharedDir.resolve("flow.xml")));
    assertTrue(Files.exists(sharedDir.resolve("styles.xml")));
    assertTrue(Files.exists(sharedDir.resolve("groups.xml")));
    assertFalse(Files.exists(sharedDir.resolve("stale.xml")));
    assertTrue(Files.readString(sharedDir.resolve("flow.xml")).contains("PSXApplicationFlow"));
    assertTrue(
        Files.readString(sharedDir.resolve("styles.xml")).contains("PSXCommandHandlerStylesheets"));
  }

  @Test
  void saveContentEditorSharedDefFile_rejectsMissingFilenamesAndNullDef() throws Exception {
    StoreFixture fx = fixture();
    assertThrows(
        IllegalArgumentException.class, () -> fx.store.saveContentEditorSharedDefFile(null));

    PSContentEditorSharedDef noFlowFilename = new PSContentEditorSharedDef();
    PSUrlRequest request =
        new PSUrlRequest("req", "http://example.test/", new PSCollection<>(PSParam.class));
    noFlowFilename.setApplicationFlow(new PSApplicationFlow("handler", request));
    IllegalArgumentException flowEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> fx.store.saveContentEditorSharedDefFile(noFlowFilename));
    assertTrue(flowEx.getMessage().contains("application flow"));

    PSContentEditorSharedDef noSheetFilename = new PSContentEditorSharedDef();
    noSheetFilename.setStylesheetSet(
        new PSCommandHandlerStylesheets("handler", new PSStylesheet(request)));
    IllegalArgumentException sheetEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> fx.store.saveContentEditorSharedDefFile(noSheetFilename));
    assertTrue(sheetEx.getMessage().contains("stylesheets"));

    PSContentEditorSharedDef noGroupFilename = sharedDefFromTemplate();
    Iterator<PSSharedFieldGroup> groups = noGroupFilename.getFieldGroups();
    while (groups.hasNext()) {
      groups.next().setFilename(null);
    }
    IllegalArgumentException groupEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> fx.store.saveContentEditorSharedDefFile(noGroupFilename));
    assertTrue(groupEx.getMessage().contains("field group"));
  }

  private StoreFixture fixture() throws Exception {
    Path rx = tmp;
    Files.createDirectories(sharedDir());
    Files.createDirectories(rx.resolve("apps").resolve("TestApp"));
    PathUtils.setThreadOnlyRxDir(rx.toFile());

    PSXmlObjectStoreHandler handler = mock(PSXmlObjectStoreHandler.class);
    PSApplicationSummaryCollection sums = new PSApplicationSummaryCollection();
    Field sumsField = PSXmlObjectStoreHandler.class.getDeclaredField("m_appSums");
    sumsField.setAccessible(true);
    sumsField.set(handler, sums);

    Constructor<PSServerXmlObjectStore> ctor =
        PSServerXmlObjectStore.class.getDeclaredConstructor(PSXmlObjectStoreHandler.class);
    ctor.setAccessible(true);
    return new StoreFixture(ctor.newInstance(handler), handler, sums);
  }

  private Path sharedDir() {
    return tmp.resolve("rxconfig")
        .resolve("Server")
        .resolve("ContentEditors")
        .resolve("shared");
  }

  private static void stubStreams(PSXmlObjectStoreHandler handler) throws Exception {
    when(handler.lockOutputStream(any(File.class)))
        .thenAnswer(
            invocation -> {
              File file = invocation.getArgument(0);
              return new FileOutputStream(file);
            });
    doAnswer(
            invocation -> {
              OutputStream out = invocation.getArgument(0);
              out.close();
              return null;
            })
        .when(handler)
        .releaseOutputStream(any(OutputStream.class), any(File.class));
    when(handler.lockInputStream(any(File.class)))
        .thenAnswer(
            invocation -> {
              File file = invocation.getArgument(0);
              return new FileInputStream(file);
            });
    doAnswer(
            invocation -> {
              InputStream in = invocation.getArgument(0);
              in.close();
              return null;
            })
        .when(handler)
        .releaseInputStream(any(InputStream.class), any(File.class));
  }

  private static byte[] sharedDefTemplate() throws Exception {
    try (InputStream in =
        PSServerXmlObjectStoreRefactorTest.class.getResourceAsStream(
            "/com/percussion/design/objectstore/rxs_ct_shared.xml")) {
      assertNotNull(in, "shared def template resource missing");
      return in.readAllBytes();
    }
  }

  private static PSContentEditorSharedDef sharedDefFromTemplate() throws Exception {
    try (InputStream in = new ByteArrayInputStream(sharedDefTemplate())) {
      Document doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
      return new PSContentEditorSharedDef(doc);
    }
  }

  private static Set<String> groupFilenames(PSContentEditorSharedDef def) {
    Set<String> names = new HashSet<>();
    Iterator<PSSharedFieldGroup> groups = def.getFieldGroups();
    while (groups.hasNext()) {
      names.add(groups.next().getFilename());
    }
    return names;
  }

  private static final class StoreFixture {
    final PSServerXmlObjectStore store;
    final PSXmlObjectStoreHandler handler;
    final PSApplicationSummaryCollection sums;

    StoreFixture(
        PSServerXmlObjectStore store,
        PSXmlObjectStoreHandler handler,
        PSApplicationSummaryCollection sums) {
      this.store = store;
      this.handler = handler;
      this.sums = sums;
    }

    void addAppSummary(String name, int id, String root) {
      PSApplication app = mock(PSApplication.class);
      when(app.getName()).thenReturn(name);
      when(app.getId()).thenReturn(id);
      when(app.getRequestRoot()).thenReturn(root);
      when(app.getAcl()).thenReturn(new PSAcl());
      sums.addSummary(app, false);
    }
  }
}
