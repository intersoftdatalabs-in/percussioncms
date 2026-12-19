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

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.deployer.objectstore.PSArchive;
import com.percussion.deployer.objectstore.PSArchiveInfo;
import com.percussion.deployer.objectstore.PSArchiveInfoTest;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyFile;
import com.percussion.deployer.objectstore.PSDeployableObject;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Verifies stored dependency files are recorded in the archive manifest and readable (#8549). */
class PSArchiveHandlerManifestTest {

  @TempDir Path tempDir;

  @Test
  void addFiles_recordsManifestEntriesReadableAfterReopen() throws Exception {
    File archiveFile = tempDir.resolve("manifest-test.ppkg").toFile();
    Path dataFile = tempDir.resolve("default.workflowDef");
    byte[] payload = "<PSXDependencyData/>".getBytes(StandardCharsets.UTF_8);
    Files.write(dataFile, payload);

    PSDeployableObject dep =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "6",
            "WorkflowDef",
            "Workflow Definition",
            "Default Workflow",
            false,
            false,
            false);
    PSDependencyFile depFile = new PSDependencyFile(PSDependencyFile.TYPE_DBMS_DATA, dataFile.toFile());

    PSArchive archive = new PSArchive(archiveFile, PSArchiveInfoTest.getArchiveInfo(false));
    PSArchiveHandler writer = new PSArchiveHandler(archive);
    writer.addFiles(dep, List.of(depFile).iterator());
    writer.close();

    PSArchive reopened = new PSArchive(archiveFile);
    try {
      PSArchiveHandler reader = new PSArchiveHandler(reopened);
      assertTrue(reader.hasDependencyFiles(dep));
      Iterator<PSDependencyFile> files = reader.getFiles(dep);
      assertTrue(files.hasNext());
      PSDependencyFile restored = files.next();
      assertFalse(files.hasNext());
      try (InputStream in = reader.getFileData(restored)) {
        assertArrayEquals(payload, in.readAllBytes());
      }
      reader.close();
    } finally {
      if (!reopened.isClosed()) {
        reopened.close();
      }
    }
  }
}
