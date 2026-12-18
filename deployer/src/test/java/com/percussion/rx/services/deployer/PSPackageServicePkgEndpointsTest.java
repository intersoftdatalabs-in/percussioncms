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
package com.percussion.rx.services.deployer;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.deployer.objectstore.PSDescriptorTest;
import com.percussion.deployer.objectstore.PSExportDescriptor;
import com.percussion.deployer.server.IPSPackageInstaller;
import com.percussion.rx.services.deployer.PSPackageExport.ExportResult;
import com.percussion.rx.services.deployer.PSPackageExport.PSPackageExportException;
import com.percussion.rx.services.deployer.PSPackageExport.PSPackageNotFoundException;
import com.percussion.rx.services.deployer.PSPkgUiResponse.PSPkgUiResponseType;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.pkginfo.IPSPkgInfoService;
import com.percussion.services.pkginfo.data.PSPkgElement;
import com.percussion.services.pkginfo.data.PSPkgInfo;
import com.percussion.xml.PSXmlDocumentBuilder;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.ContentDisposition;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;

/** Unit tests for the #8398 package upload/install, element inspection, and export endpoints. */
class PSPackageServicePkgEndpointsTest {

  @TempDir Path tempDir;

  private PSPackageService service;

  @BeforeEach
  void setUp() {
    service = new PSPackageService();
    service.setAdminVerifier(() -> {});
  }

  @Test
  void installPackage_validatesUploadInstallsAndDeletesTempFile() throws Exception {
    Path uploadDir = tempDir.resolve("uploads");
    service.setPackageTempDirSupplierForTest(() -> uploadDir);
    AtomicReference<File> installedFile = new AtomicReference<>();
    IPSPackageInstaller installer = mock(IPSPackageInstaller.class);
    org.mockito.Mockito.doAnswer(
            invocation -> {
              installedFile.set(invocation.getArgument(0));
              assertTrue(installedFile.get().exists());
              return null;
            })
        .when(installer)
        .installPackage(any(File.class));
    service.setPackageInstallerForTest(installer);

    Response response = service.postInstallPackage(List.of(attachment("perc.Test.ppkg", zipBytes())));

    assertEquals(200, response.getStatus());
    PSPkgUiResponse body = assertInstanceOf(PSPkgUiResponse.class, response.getEntity());
    assertEquals(PSPkgUiResponseType.SUCCESS, body.getType());
    assertTrue(body.getMessage().contains("perc.Test"));
    verify(installer).installPackage(any(File.class));
    assertFalse(installedFile.get().exists(), "temp upload file must be deleted after install");
  }

  @Test
  void installPackage_rejectsNonPpkgPathAndInvalidContent() throws Exception {
    IPSPackageInstaller installer = mock(IPSPackageInstaller.class);
    service.setPackageInstallerForTest(installer);
    service.setPackageTempDirSupplierForTest(() -> tempDir.resolve("uploads"));

    Response nonPpkg =
        service.postInstallPackage(List.of(attachment("notes.txt", zipBytes())));
    assertEquals(400, nonPpkg.getStatus());
    assertTrue(entityMessage(nonPpkg).contains("Only .ppkg"));

    Response traversal =
        service.postInstallPackage(List.of(attachment("../evil.ppkg", zipBytes())));
    assertEquals(400, traversal.getStatus());
    assertTrue(entityMessage(traversal).contains("path"));

    Response badZip =
        service.postInstallPackage(
            List.of(attachment("bad.ppkg", "not-zip".getBytes(StandardCharsets.UTF_8))));
    assertEquals(400, badZip.getStatus());
    assertTrue(entityMessage(badZip).contains("not a valid .ppkg"));

    Response empty = service.postInstallPackage(List.of());
    assertEquals(400, empty.getStatus());
    verify(installer, never()).installPackage(any(File.class));
  }

  @Test
  void installPackage_mapsInstallerFailureAndAuthorizationFailure() {
    IPSPackageInstaller failing = mock(IPSPackageInstaller.class);
    try {
      org.mockito.Mockito.doThrow(new RuntimeException("bad archive"))
          .when(failing)
          .installPackage(any(File.class));
    } catch (Exception e) {
      throw new AssertionError(e);
    }
    service.setPackageInstallerForTest(failing);
    service.setPackageTempDirSupplierForTest(() -> tempDir.resolve("uploads"));
    Response failed = service.postInstallPackage(List.of(attachment("p.ppkg", zipBytes())));
    assertEquals(500, failed.getStatus());
    assertTrue(entityMessage(failed).contains("Failed to install package"));

    service.setAdminVerifier(() -> {
      throw new SecurityException("denied");
    });
    Response forbidden = service.postInstallPackage(List.of(attachment("p.ppkg", zipBytes())));
    assertEquals(403, forbidden.getStatus());
  }

  @Test
  void getPackageElements_returnsTypedElementsAnd404ForUnknown() throws Exception {
    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    PSPkgInfo info = mock(PSPkgInfo.class);
    var guid = new PSGuid(1L, PSTypeEnum.PACKAGE_INFO, 7L);
    when(pkgInfoService.findPkgInfo("perc.Test")).thenReturn(info);
    when(info.getPackageDescriptorName()).thenReturn("perc.Test");
    when(info.getGuid()).thenReturn(guid);
    PSPkgElement element = new PSPkgElement();
    element.setObjectGuid(new PSGuid(1L, PSTypeEnum.TEMPLATE, 42L));
    element.setVersion(3L);
    when(pkgInfoService.findPkgElements(guid)).thenReturn(List.of(element));
    service.setPkgInfoServiceForTest(pkgInfoService);

    Response response = service.getPackageElements("perc.Test");
    assertEquals(200, response.getStatus());
    PSPackageElements body = assertInstanceOf(PSPackageElements.class, response.getEntity());
    assertEquals("perc.Test", body.getPackageName());
    assertEquals(1, body.getElements().size());
    PSPackageElement dto = body.getElements().get(0);
    assertEquals("Template", dto.getTypeName());
    assertEquals(3L, dto.getVersion());
    assertTrue(dto.getObjectGuid() != null && !dto.getObjectGuid().isBlank());

    Response blank = service.getPackageElements(" ");
    assertEquals(400, blank.getStatus());
    Response missing = service.getPackageElements("missing.pkg");
    assertEquals(404, missing.getStatus());
  }

  @Test
  void exportPackage_streamsArchiveWithContentDispositionAnd404ForUnknown() throws Exception {
    Path descDir = Files.createDirectories(tempDir.resolve("descriptors"));
    Path configDir = Files.createDirectories(tempDir.resolve("config"));
    Path pkgDir = Files.createDirectories(tempDir.resolve("packages"));
    Path archiveDir = Files.createDirectories(tempDir.resolve("archives"));
    PSExportDescriptor descriptor = PSDescriptorTest.getExportDescriptor(false);
    descriptor.setName("perc.Test");
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    try (FileOutputStream out = new FileOutputStream(descDir.resolve("perc.Test.xml").toFile())) {
      PSXmlDocumentBuilder.write(doc, out);
    }

    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    PSPkgInfo info = mock(PSPkgInfo.class);
    when(pkgInfoService.findPkgInfo("perc.Test")).thenReturn(info);
    when(info.getLastAction()).thenReturn(PSPkgInfo.PackageAction.INSTALL_CREATE);
    byte[] archiveBytes = "fake-ppkg-archive".getBytes(StandardCharsets.UTF_8);
    PSPackageExport exporter =
        new PSPackageExport(
            pkgInfoService,
            descDir,
            List.of(pkgDir),
            configDir,
            d -> {
              File out = archiveDir.resolve(d.getName() + ".ppkg").toFile();
              Files.write(out.toPath(), archiveBytes);
              return out;
            });
    service.setPackageExporterForTest(exporter);

    Response response = service.getExportPackage("perc.Test");
    assertEquals(200, response.getStatus());
    String disposition = response.getHeaderString("Content-Disposition");
    assertTrue(disposition.contains("attachment"));
    assertTrue(disposition.contains("perc.Test.ppkg"));
    StreamingOutput stream =
        assertInstanceOf(StreamingOutput.class, response.getEntity());
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    stream.write(out);
    assertArrayEquals(archiveBytes, out.toByteArray());
    assertFalse(archiveDir.resolve("perc.Test.ppkg").toFile().exists(), "temp archive cleaned");

    Response missing = service.getExportPackage("unknown.pkg");
    assertEquals(404, missing.getStatus());
    Response blank = service.getExportPackage(" ");
    assertEquals(400, blank.getStatus());
  }

  @Test
  void exportPackage_mapsExportFailureTo500() throws Exception {
    Path descDir = Files.createDirectories(tempDir.resolve("fail-descriptors"));
    PSExportDescriptor descriptor = PSDescriptorTest.getExportDescriptor(false);
    descriptor.setName("perc.Test");
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    try (FileOutputStream out = new FileOutputStream(descDir.resolve("perc.Test.xml").toFile())) {
      PSXmlDocumentBuilder.write(doc, out);
    }
    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    PSPkgInfo info = mock(PSPkgInfo.class);
    when(pkgInfoService.findPkgInfo("perc.Test")).thenReturn(info);
    when(info.getLastAction()).thenReturn(PSPkgInfo.PackageAction.INSTALL_CREATE);
    PSPackageExport exporter =
        new PSPackageExport(
            pkgInfoService,
            descDir,
            List.of(tempDir.resolve("pkg")),
            tempDir.resolve("config"),
            d -> {
              throw new IllegalStateException("job failed");
            });
    service.setPackageExporterForTest(exporter);
    Response response = service.getExportPackage("perc.Test");
    assertEquals(500, response.getStatus());
    assertTrue(entityMessage(response).contains("job failed"));
  }

  @Test
  void exportPackage_rejectsTraversalPackageNamesAndUnsafeDescriptorNames() throws Exception {
    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    PSPkgInfo info = mock(PSPkgInfo.class);
    when(pkgInfoService.findPkgInfo("../escape")).thenReturn(info);
    when(pkgInfoService.findPkgInfo("pkg.cfg")).thenReturn(info);
    when(info.getLastAction()).thenReturn(PSPkgInfo.PackageAction.INSTALL_CREATE);
    PSPackageExport exporter =
        new PSPackageExport(
            pkgInfoService,
            tempDir.resolve("descriptors"),
            List.of(tempDir.resolve("packages")),
            tempDir.resolve("config"),
            d -> {
              throw new IllegalStateException("must not run");
            });
    assertThrows(IllegalArgumentException.class, () -> exporter.export("../escape"));

    Path descDir = Files.createDirectories(tempDir.resolve("unsafe-descriptors"));
    PSExportDescriptor descriptor = PSDescriptorTest.getExportDescriptor(false);
    descriptor.setName("../evil");
    descriptor.setConfigDefFile("../evil_configDef.xml");
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    try (FileOutputStream out = new FileOutputStream(descDir.resolve("pkg.cfg.xml").toFile())) {
      PSXmlDocumentBuilder.write(doc, out);
    }
    PSPackageExport unsafeExporter =
        new PSPackageExport(
            pkgInfoService,
            descDir,
            List.of(tempDir.resolve("packages")),
            tempDir.resolve("config"),
            d -> {
              throw new IllegalStateException("must not run");
            });
    PSPackageExportException ex =
        assertThrows(PSPackageExportException.class, () -> unsafeExporter.export("pkg.cfg"));
    assertTrue(ex.getMessage().contains("invalid for export"));
  }

  @Test
  void exportFilename_sanitizesDisallowedCharacters() {
    assertEquals("perc.Test.ppkg", PSPackageExport.exportFilename("perc.Test"));
    assertEquals("a_b_c.ppkg", PSPackageExport.exportFilename("a/b:c"));
    assertEquals("package.ppkg", PSPackageExport.exportFilename(null));
  }

  @Test
  void exporter_throwsNotFoundWhenPackageMissingAndRejectsBlank() throws Exception {
    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    when(pkgInfoService.findPkgInfo("missing")).thenReturn(null);
    PSPackageExport exporter =
        new PSPackageExport(
            pkgInfoService,
            tempDir,
            List.of(),
            tempDir,
            d -> Files.createFile(tempDir.resolve(d.getName() + ".ppkg")).toFile());
    assertThrows(PSPackageNotFoundException.class, () -> exporter.export("missing"));
    assertThrows(IllegalArgumentException.class, () -> exporter.export(" "));
  }

  @Test
  void exporter_requiresConfigFileWhenDescriptorReferencesOne() throws Exception {
    Path descDir = Files.createDirectories(tempDir.resolve("d"));
    PSExportDescriptor descriptor = PSDescriptorTest.getExportDescriptor(false);
    descriptor.setName("pkg.cfg");
    descriptor.setConfigDefFile("pkg.cfg_configDef.xml");
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    try (FileOutputStream out = new FileOutputStream(descDir.resolve("pkg.cfg.xml").toFile())) {
      PSXmlDocumentBuilder.write(doc, out);
    }
    IPSPkgInfoService pkgInfoService = mock(IPSPkgInfoService.class);
    PSPkgInfo info = mock(PSPkgInfo.class);
    when(pkgInfoService.findPkgInfo("pkg.cfg")).thenReturn(info);
    when(info.getLastAction()).thenReturn(PSPkgInfo.PackageAction.INSTALL_CREATE);
    PSPackageExport exporter =
        new PSPackageExport(
            pkgInfoService,
            descDir,
            List.of(),
            Files.createDirectories(tempDir.resolve("cfg")),
            d -> {
              File out = Files.createFile(tempDir.resolve(d.getName() + ".ppkg")).toFile();
              return out;
            });
    PSPackageExportException ex =
        assertThrows(PSPackageExportException.class, () -> exporter.export("pkg.cfg"));
    assertTrue(ex.getMessage().contains("Configuration file"));
  }

  private static Attachment attachment(String filename, byte[] content) {
    Attachment attachment = mock(Attachment.class);
    String disposition =
        "form-data; name=" + '"' + "file" + '"' + "; filename=" + '"' + filename + '"';
    when(attachment.getContentDisposition()).thenReturn(new ContentDisposition(disposition));
    when(attachment.getObject(InputStream.class))
        .thenAnswer(invocation -> new ByteArrayInputStream(content));
    return attachment;
  }

  private static byte[] zipBytes() {
    return new byte[] {0x50, 0x4B, 0x03, 0x04, 1, 2, 3};
  }

  private static String entityMessage(Response response) {
    PSPkgUiResponse body = assertInstanceOf(PSPkgUiResponse.class, response.getEntity());
    assertEquals(PSPkgUiResponseType.FAILURE, body.getType());
    return body.getMessage();
  }
}
