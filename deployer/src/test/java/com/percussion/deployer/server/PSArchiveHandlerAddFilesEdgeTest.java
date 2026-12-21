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
package com.percussion.deployer.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.deployer.objectstore.PSArchive;
import com.percussion.deployer.objectstore.PSArchiveInfoTest;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyFile;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSDeployableObject;
import com.percussion.deployer.server.dependencies.PSAclDefDependencyHandler;
import com.percussion.deployer.server.dependencies.PSContentTypeDependencyHandler;
import com.percussion.deployer.server.dependencies.PSSupportFileDependencyHandler;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Characterization coverage for the extracted {@link PSArchiveHandler#addFiles(PSDependency,
 * Iterator)} helpers (#8599): argument validation, read-only rejection, missing file skipping,
 * generated {@code dpl_} file relocation with collision handling, and type-specific temp names.
 */
class PSArchiveHandlerAddFilesEdgeTest {

  @TempDir Path tempDir;

  @Test
  void addFiles_rejectsInvalidArguments() throws Exception {
    Path archiveFile = tempDir.resolve("validation.ppkg");
    PSArchive archive = newWriteArchive(archiveFile);
    PSArchiveHandler handler = new PSArchiveHandler(archive);
    try {
      PSDeployableElement dep =
          new PSDeployableElement(
              PSDependency.TYPE_SHARED,
              "6",
              "WorkflowDef",
              "Workflow Definition",
              "Default Workflow",
              false,
              false,
              false);
      PSDependencyFile depFile =
          new PSDependencyFile(
              PSDependencyFile.TYPE_DBMS_DATA, tempDir.resolve("missing.xml").toFile());

      assertThrows(
          IllegalArgumentException.class,
          () -> handler.addFiles(null, List.of(depFile).iterator()));
      assertThrows(IllegalArgumentException.class, () -> handler.addFiles(dep, null));
      assertThrows(
          IllegalArgumentException.class,
          () -> handler.addFiles(dep, List.<PSDependencyFile>of().iterator()));
    } finally {
      handler.close();
    }
  }

  @Test
  void addFiles_rejectsReadOnlyArchive() throws Exception {
    Path archiveFile = tempDir.resolve("read-only.ppkg");
    PSDeployableElement dep =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "6",
            "WorkflowDef",
            "Workflow Definition",
            "Default Workflow",
            false,
            false,
            false);
    Path dataFile = tempDir.resolve("definition.xml");
    Files.writeString(dataFile, "<xml/>");
    PSDependencyFile depFile =
        new PSDependencyFile(PSDependencyFile.TYPE_DBMS_DATA, dataFile.toFile());

    PSArchive writerArchive = newWriteArchive(archiveFile);
    PSArchiveHandler writer = new PSArchiveHandler(writerArchive);
    writer.addFiles(dep, List.of(depFile).iterator());
    writer.close();

    PSArchive readOnly = new PSArchive(archiveFile.toFile());
    try {
      PSArchiveHandler reader = new PSArchiveHandler(readOnly);
      assertThrows(
          IllegalStateException.class,
          () -> reader.addFiles(dep, List.of(depFile).iterator()));
    } finally {
      if (!readOnly.isClosed()) {
        readOnly.close();
      }
    }
  }

  @Test
  void addFiles_skipsMissingDependencyFileWithoutManifestEntry() throws Exception {
    Path archiveFile = tempDir.resolve("missing.ppkg");
    PSDeployableElement dep =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "6",
            "WorkflowDef",
            "Workflow Definition",
            "Default Workflow",
            false,
            false,
            false);
    PSDependencyFile missing =
        new PSDependencyFile(
            PSDependencyFile.TYPE_DBMS_DATA, tempDir.resolve("does-not-exist.xml").toFile());

    PSArchive writerArchive = newWriteArchive(archiveFile);
    PSArchiveHandler writer = new PSArchiveHandler(writerArchive);
    writer.addFiles(dep, List.of(missing).iterator());
    writer.close();

    PSArchive reopened = new PSArchive(archiveFile.toFile());
    try {
      PSArchiveHandler reader = new PSArchiveHandler(reopened);
      assertFalse(reader.hasDependencyFiles(dep));
      assertFalse(reader.getFiles(dep).hasNext());
      reader.close();
    } finally {
      if (!reopened.isClosed()) {
        reopened.close();
      }
    }
  }

  @Test
  void addFiles_relocatesGeneratedFilesWithCollisionSuffix() throws Exception {
    Path archiveFile = tempDir.resolve("generated.ppkg");
    Path dirA = Files.createDirectories(tempDir.resolve("a"));
    Path dirB = Files.createDirectories(tempDir.resolve("b"));
    Path first = dirA.resolve("dpl_object.xml");
    Path second = dirB.resolve("dpl_object.xml");
    Files.writeString(first, "<first/>");
    Files.writeString(second, "<second/>");

    PSDeployableObject dep =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "6",
            PSContentTypeDependencyHandler.DEPENDENCY_TYPE,
            "Content Type",
            "Content Type",
            false,
            false,
            false);
    List<PSDependencyFile> files =
        new ArrayList<>(
            List.of(
                new PSDependencyFile(PSDependencyFile.TYPE_DBMS_SCHEMA, first.toFile()),
                new PSDependencyFile(PSDependencyFile.TYPE_DBMS_SCHEMA, second.toFile())));

    PSArchive writerArchive = newWriteArchive(archiveFile);
    PSArchiveHandler writer = new PSArchiveHandler(writerArchive);
    writer.addFiles(dep, files.iterator());
    writer.close();

    PSArchive reopened = new PSArchive(archiveFile.toFile());
    try {
      PSArchiveHandler reader = new PSArchiveHandler(reopened);
      assertTrue(reader.hasDependencyFiles(dep));
      Set<String> contents = readAllContents(reader, dep);
      assertEquals(Set.of("<first/>", "<second/>"), contents);
      reader.close();
    } finally {
      if (!reopened.isClosed()) {
        reopened.close();
      }
    }
  }

  @Test
  void addFiles_relocatesAclGeneratedFileUsingParentTempExtension() throws Exception {
    Path archiveFile = tempDir.resolve("acl.ppkg");
    Path source = tempDir.resolve("dpl_acl.xml");
    Files.writeString(source, "<acl/>");

    PSDeployableObject parent =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "7",
            PSContentTypeDependencyHandler.DEPENDENCY_TYPE,
            "Content Type",
            "Parent Type",
            false,
            false,
            false);
    PSDeployableObject aclDep =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "8",
            PSAclDefDependencyHandler.DEPENDENCY_TYPE,
            "ACL Definition",
            "Acl Def",
            false,
            false,
            false);
    parent.setDependencies(List.of(aclDep).iterator());
    PSDependencyFile depFile =
        new PSDependencyFile(PSDependencyFile.TYPE_DBMS_DATA, source.toFile());

    PSArchive writerArchive = newWriteArchive(archiveFile);
    PSArchiveHandler writer = new PSArchiveHandler(writerArchive);
    writer.addFiles(aclDep, List.of(depFile).iterator());
    writer.close();

    PSArchive reopened = new PSArchive(archiveFile.toFile());
    try {
      PSArchiveHandler reader = new PSArchiveHandler(reopened);
      assertTrue(reader.hasDependencyFiles(aclDep));
      assertEquals(Set.of("<acl/>"), readAllContents(reader, aclDep));
      reader.close();
    } finally {
      if (!reopened.isClosed()) {
        reopened.close();
      }
    }
  }

  @Test
  void addFiles_relocatesSupportFileGeneratedTmpWithEmptyTempExtension() throws Exception {
    Path archiveFile = tempDir.resolve("support.ppkg");
    Path source = tempDir.resolve("dpl_support.tmp");
    Files.writeString(source, "<support/>");

    PSDeployableObject dep =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "9",
            PSSupportFileDependencyHandler.DEPENDENCY_TYPE,
            "Support File",
            "Support File",
            false,
            false,
            false);
    PSDependencyFile depFile =
        new PSDependencyFile(PSDependencyFile.TYPE_SUPPORT_FILE, source.toFile());

    PSArchive writerArchive = newWriteArchive(archiveFile);
    PSArchiveHandler writer = new PSArchiveHandler(writerArchive);
    writer.addFiles(dep, List.of(depFile).iterator());
    writer.close();

    PSArchive reopened = new PSArchive(archiveFile.toFile());
    try {
      PSArchiveHandler reader = new PSArchiveHandler(reopened);
      assertTrue(reader.hasDependencyFiles(dep));
      assertEquals(Set.of("<support/>"), readAllContents(reader, dep));
      reader.close();
    } finally {
      if (!reopened.isClosed()) {
        reopened.close();
      }
    }
  }

  private static PSArchive newWriteArchive(Path archiveFile) throws Exception {
    return new PSArchive(archiveFile.toFile(), PSArchiveInfoTest.getArchiveInfo(false));
  }

  private static Set<String> readAllContents(PSArchiveHandler reader, PSDependency dep)
      throws Exception {
    Set<String> contents = new HashSet<>();
    Iterator<PSDependencyFile> restored = reader.getFiles(dep);
    while (restored.hasNext()) {
      PSDependencyFile file = restored.next();
      try (InputStream in = reader.getFileData(file)) {
        contents.add(new String(in.readAllBytes(), StandardCharsets.UTF_8));
      }
    }
    return contents;
  }
}
