/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Tests the custom control manager.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test mixed {@code
 * tempFolder.getAbsolutePath() + RESOURCE_PATH} for some files with CWD-relative (and on Unix,
 * root-anchored) paths for others, so it wrote outside the temp directory and could not run
 * hermetically. The restored test builds the whole Rhythmyx layout under {@code @TempDir}, writes
 * minimal valid control XSL fixtures, and asserts the same import/touch/control behavior.
 */
public class PSCustomControlManagerTest {

  @Test
  public void testAll(@TempDir Path tempFolder) throws Exception {
    Path sysStylesheetsDir = tempFolder.resolve(Path.of(PSCustomControlManager.SYS_STYLESHEETS_DIR));
    Files.createDirectories(sysStylesheetsDir);

    Path importsFile =
        tempFolder.resolve(Path.of(PSCustomControlManager.CUSTOM_CONTROL_IMPORTS_FILE));
    Files.writeString(importsFile, CONTROL_IMPORTS_CONTENT, StandardCharsets.UTF_8);

    String touchXsl =
        "<xsl:stylesheet xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\"/>";
    Path activeEdit = sysStylesheetsDir.resolve("activeEdit.xsl");
    Files.writeString(activeEdit, touchXsl, StandardCharsets.UTF_8);
    long activeEditMod = System.currentTimeMillis() - 60_000L;
    assertTrue(activeEdit.toFile().setLastModified(activeEditMod));

    Path singleFieldEdit = sysStylesheetsDir.resolve("singleFieldEdit.xsl");
    Files.writeString(singleFieldEdit, touchXsl, StandardCharsets.UTF_8);
    long singleFieldEditMod = System.currentTimeMillis() - 60_000L;
    assertTrue(singleFieldEdit.toFile().setLastModified(singleFieldEditMod));

    Path controlsDir = tempFolder.resolve(Path.of(PSCustomControlManager.CUSTOM_CONTROLS_DIR));
    Files.createDirectories(controlsDir);
    Files.writeString(
        controlsDir.resolve("control1.xsl"), controlXsl("control1"), StandardCharsets.UTF_8);
    Files.writeString(
        controlsDir.resolve("control2.xsl"), controlXsl("control2"), StandardCharsets.UTF_8);

    // get custom control manager, initialize
    PSCustomControlManager ctrlMgr = PSCustomControlManager.getInstance();
    ctrlMgr.init(tempFolder.toFile());

    // touch files should have been modified
    assertTrue(activeEdit.toFile().lastModified() > activeEditMod);
    assertTrue(singleFieldEdit.toFile().lastModified() > singleFieldEditMod);

    // initially two imports
    Set<String> imports = ctrlMgr.getImports();
    assertEquals(2, imports.size());
    String ctrlFile1Path = PSCustomControlManager.CUSTOM_CONTROLS_DIR + "/control1.xsl";
    String ctrlFile2Path = PSCustomControlManager.CUSTOM_CONTROLS_DIR + "/control2.xsl";
    assertTrue(imports.contains(ctrlMgr.createImport(ctrlFile1Path)));
    assertTrue(imports.contains(ctrlMgr.createImport(ctrlFile2Path)));

    // check multiple calls to init
    assertThrows(IllegalStateException.class, () -> ctrlMgr.init(tempFolder.toFile()));

    // create temporary control file
    String ctrl3Name = "control3.xsl";
    // mkd-code-review[paths.hardcoded_sep]: CMS logical import path for createImport (production
    // writeImports joins CUSTOM_CONTROLS_DIR with '/'), not an OS filesystem path (#9372, cf. #5927).
    String ctrlFile3Path = PSCustomControlManager.CUSTOM_CONTROLS_DIR + '/' + ctrl3Name;
    Path ctrlFile3 = controlsDir.resolve(ctrl3Name);
    Files.writeString(ctrlFile3, controlXsl("control3"), StandardCharsets.UTF_8);

    // create temporary non-control file
    String nonControlName = "file.xml";
    // mkd-code-review[paths.hardcoded_sep]: CMS logical import path for createImport (production
    // writeImports joins CUSTOM_CONTROLS_DIR with '/'), not an OS filesystem path (#9372, cf. #5927).
    String filePath = PSCustomControlManager.CUSTOM_CONTROLS_DIR + '/' + nonControlName;
    Path file = controlsDir.resolve(nonControlName);
    Files.writeString(file, "<file/>", StandardCharsets.UTF_8);

    // should be three control files
    List<File> ctrlFiles = ctrlMgr.getControlFiles();
    assertEquals(3, ctrlFiles.size());
    assertTrue(ctrlFiles.contains(controlsDir.resolve("control1.xsl").toFile()));
    assertTrue(ctrlFiles.contains(controlsDir.resolve("control2.xsl").toFile()));
    assertTrue(ctrlFiles.contains(ctrlFile3.toFile()));

    ctrlMgr.writeImports();

    // should be three imports
    imports = ctrlMgr.getImports();
    assertEquals(3, imports.size());
    assertTrue(imports.contains(ctrlMgr.createImport(ctrlFile3Path)));
    assertFalse(imports.contains(ctrlMgr.createImport(filePath)));

    // remove third control file, non-control file
    Files.delete(ctrlFile3);
    Files.delete(file);

    ctrlMgr.writeImports();

    // third control import should not be there
    imports = ctrlMgr.getImports();
    assertEquals(2, imports.size());
    assertFalse(imports.contains(ctrlMgr.createImport(ctrlFile3Path)));

    // test get control from file with one control
    assertNotNull(ctrlMgr.getControl("control1"));

    // test non-existent control
    assertNull(ctrlMgr.getControl("foo"));

    // test get control file
    assertNotNull(ctrlMgr.getControlFile("control1"));
    assertNull(ctrlMgr.getControlFile("foo"));
  }

  private static String controlXsl(String name) {
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        + "<xsl:stylesheet version=\"1.1\" xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\"\n"
        + "  xmlns:psxctl=\"urn:percussion.com/control\">\n"
        + "  <psxctl:ControlMeta name=\""
        + name
        + "\" dimension=\"single\" choiceset=\"none\"/>\n"
        + "</xsl:stylesheet>\n";
  }

  /** The initial custom control imports file content. */
  private static final String CONTROL_IMPORTS_CONTENT =
      "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n"
          + "<xsl:stylesheet version=\"1.1\" "
          + "xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\" "
          + "xmlns:psxctl=\"urn:percussion.com/control\" "
          + "xmlns=\"http://www.w3.org/1999/xhtml\" "
          + "exclude-result-prefixes=\"psxi18n\" "
          + "xmlns:psxi18n=\"urn:www.percussion.com/i18n\" >\n"
          + "</xsl:stylesheet>";
}
