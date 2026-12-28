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
package com.percussion.pathmanagement.web.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.designmanagement.service.impl.PSFileSystemService;
import com.percussion.pathmanagement.data.PSDeleteFolderCriteria;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.impl.PSFileSystemPathItemService;
import com.percussion.pathmanagement.service.impl.PSWebResourcesPathItemService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.PSFolderPathUtils;
import com.percussion.share.data.IPSItemSummary.Category;
import com.percussion.ui.service.IPSListViewHelper;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Hermetic tests for the Design / web_resources file-system path services. Replaces the legacy
 * Cactus/live-CMS tests (PSServer rx dir + Spring-injected webResourcesService) with a real {@link
 * PSFileSystemService} rooted at a JUnit {@link TempDir}, and a mocked {@link PSItemDefManager}
 * for file icon lookups.
 *
 * <p>Adjudicates and restores the two previously disabled tests: {@code
 * testFindChildren_ThemesChildren} and {@code testFindChildren_SubFolderIsNamedWebResources}.
 */
class PSDesignPathItemServiceTest {

  @TempDir Path tempDir;

  private PSFileSystemService fileSystemService;
  private PSWebResourcesPathItemService pathService;
  private File webResourcesRoot;
  private File themesDir;

  @BeforeEach
  void setUp() throws Exception {
    webResourcesRoot = Files.createDirectories(tempDir.resolve("web_resources")).toFile();
    themesDir = new File(webResourcesRoot, "themes");
    assertTrue(themesDir.mkdirs());
    fileSystemService = new PSFileSystemService(webResourcesRoot.getAbsolutePath());

    var itemDefManager = mock(PSItemDefManager.class);
    when(itemDefManager.getRxFileIconProperties()).thenReturn(new Properties());
    when(itemDefManager.getSysFileIconProperties()).thenReturn(new Properties());
    when(itemDefManager.getFullIconPath(any(), anyBoolean()))
        .thenReturn("/sys_resources/images/file.gif");

    var folderHelper = folderHelper();
    pathService = new PSWebResourcesPathItemService(folderHelper, fileSystemService, mock(IPSListViewHelper.class));
    setItemDefManager(pathService, itemDefManager);
  }

  @Test
  void testFindChildren_WebResourcesChildren() throws Exception {
    createThemeDir("percussion");

    List<PSPathItem> items = pathService.findChildren("/");

    assertEquals(1, items.size());
    validateFolderItem(
        items.get(0),
        "themes",
        "/themes/",
        "//Design/web_resources/themes",
        "//Design/web_resources");
  }

  /**
   * Regression for the Erlang/Codex [P2] on PR #9355: production configures {@code
   * includes=[themes]} (sitemanage-beans.xml), but normalizing CMS {@code "/"} to {@code ""} bypassed
   * the root includes filter, exposing every web_resources child. With includes set and an excluded
   * root child present, the root listing must still contain only {@code themes}; listings below the
   * root remain unfiltered.
   */
  @Test
  void testFindChildren_RootAppliesIncludesFilter() throws Exception {
    fileSystemService.setIncludes(List.of("themes"));
    createThemeDir("percussion");
    createThemeDir("other-theme");
    Files.createDirectories(webResourcesRoot.toPath().resolve("excluded-dir"));
    Files.writeString(webResourcesRoot.toPath().resolve("excluded.txt"), "x", StandardCharsets.UTF_8);

    List<PSPathItem> items = pathService.findChildren("/");

    assertEquals(1, items.size());
    validateFolderItem(
        items.get(0),
        "themes",
        "/themes/",
        "//Design/web_resources/themes",
        "//Design/web_resources");

    // Below the root there is no includes filtering.
    List<PSPathItem> themesItems = pathService.findChildren("/themes/");
    assertEquals(2, themesItems.size());
  }

  @Test
  void testDeleteFolder_RootIsRejectedAndRootSurvives() throws Exception {
    createThemeDir("percussion");

    var criteria = new PSDeleteFolderCriteria();
    criteria.setPath("/");

    // "/" normalizes to the filesystem root at the service layer; deleting it
    // must be rejected instead of resolving to (and removing) web_resources.
    assertThrows(IllegalArgumentException.class, () -> pathService.deleteFolder(criteria));
    assertTrue(Files.isDirectory(webResourcesRoot.toPath()));
    assertTrue(Files.isDirectory(themesDir.toPath()));
  }

  /** Restored from the previously disabled ThemesChildren test. */
  @Test
  void testFindChildren_ThemesChildren() throws Exception {
    createThemeDir("/percussion");

    List<PSPathItem> pathItems = pathService.findChildren("/themes/");

    assertNotNull(pathItems);
    assertEquals(1, pathItems.size());
    validateFolderItem(
        pathItems.get(0),
        "percussion",
        "/themes/percussion/",
        "//Design/web_resources/themes/percussion",
        "//Design/web_resources/themes");
  }

  /** Restored from the previously disabled SubFolderIsNamedWebResources test. */
  @Test
  void testFindChildren_SubFolderIsNamedWebResources() throws Exception {
    createThemeDir("/web_resources");
    createThemeDir("/percussion");

    List<PSPathItem> pathItems = pathService.findChildren("/themes/");

    assertNotNull(pathItems);
    assertEquals(2, pathItems.size());
    PSPathItem named = pathItems.stream()
        .filter(i -> "web_resources".equals(i.getName()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("web_resources child missing"));
    validateFolderItem(
        named,
        "web_resources",
        "/themes/web_resources/",
        "//Design/web_resources/themes/web_resources",
        "//Design/web_resources/themes");
  }

  @Test
  void testFind_PathEndsAlwaysWithSlash() throws Exception {
    createThemeDir("/percussion");
    createThemeFile("/percussion/perc_theme.test.css", 20);

    PSPathItem folder = pathService.find("/themes/percussion/");
    assertNotNull(folder);
    assertTrue(folder.getPath().endsWith("/"), "Folder path should end with a slash");
    assertEquals("percussion", folder.getName());
    assertEquals(PSFileSystemPathItemService.FILE_SYSTEM_FOLDER_TYPE, folder.getType());

    PSPathItem file = pathService.find("/themes/percussion/perc_theme.test.css");
    assertNotNull(file);
    assertTrue(file.getPath().endsWith("/"), "File path should end with a slash");
    assertEquals("perc_theme.test.css", file.getName());
    assertEquals(PSFileSystemPathItemService.FILE_SYSTEM_FILE_TYPE, file.getType());
  }

  @Test
  void testGetParentPath_folderPaths() {
    assertParent("/", "/");
    assertParent("/web_resources", "/");
    assertParent("/web_resources/", "/");
    assertParent("/web_resources/themes", "/web_resources/");
    assertParent("/web_resources/themes/", "/web_resources/");
    assertParent("/web_resources/themes/percussion", "/web_resources/themes/");
    assertParent("/web_resources/themes/percussion/custom-theme", "/web_resources/themes/percussion/");
  }

  @Test
  void testGetParentPath_filePaths() {
    assertParent("/web_resources/themes/percussion/custom-theme/perc-theme.css", "/web_resources/themes/percussion/custom-theme/");
    assertParent("/web_resources/themes/percussion/custom-theme/perc-theme.png", "/web_resources/themes/percussion/custom-theme/");
  }

  @Test
  void testFoldernameAvailable() {
    String[] filesInFolder =
        new String[] {
          "percussion",
          "custom-theme",
          "themes",
          "web_resources",
          "css-themes",
          "perc-theme.css",
          "perc-theme.png",
          "rss_logo.png",
          "ui-bg_flat_10_000000_40x100.png"
        };

    assertTrue(fileSystemService.foldernameAvailable("custom-theme-2", filesInFolder));
    assertTrue(fileSystemService.foldernameAvailable("new-theme", filesInFolder));
    assertTrue(fileSystemService.foldernameAvailable("percussion-new-theme", filesInFolder));
    assertFalse(fileSystemService.foldernameAvailable("PeRcUsSiOn", filesInFolder));
    assertFalse(fileSystemService.foldernameAvailable("css-THEMES", filesInFolder));
    assertFalse(fileSystemService.foldernameAvailable("perc-theme.png", filesInFolder));
  }

  @Test
  void testGetNewFolderName() {
    assertEquals("New-Folder", fileSystemService.getNewFolderName(new String[] {"percussion"}));
    assertEquals(
        "New-Folder 1",
        fileSystemService.getNewFolderName(new String[] {"New-Folder", "percussion"}));
    assertEquals(
        "New-Folder 2",
        fileSystemService.getNewFolderName(new String[] {"New-Folder", "New-Folder 1", "percussion"}));
    assertEquals(
        "New-Folder 5",
        fileSystemService.getNewFolderName(
            new String[] {"New-Folder", "New-Folder 1", "New-Folder 4", "percussion"}));
  }

  @Test
  void testAddFolder_pathFromFile() throws Exception {
    createThemeFile("fileUnderThemes.css", 10);

    File newFolder = fileSystemService.addFolder("themes/fileUnderThemes.css");

    assertTrue(newFolder.exists());
    assertEquals(themesDir.getPath(), newFolder.getParent());
    assertEquals("New-Folder", newFolder.getName());

    createThemeDir("folderUnderThemes");
    createThemeFile("/folderUnderThemes/newFile.css", 10);

    File second = fileSystemService.addFolder("themes/folderUnderThemes/newFile.css");
    assertTrue(second.exists());
    assertEquals(
        Path.of(themesDir.getPath(), "folderUnderThemes").toString(), second.getParent());
    assertEquals("New-Folder", second.getName());
  }

  @Test
  void testAddFolder() throws Exception {
    createThemeDir("folderUnderThemes");

    File newFolder = fileSystemService.addFolder("themes/folderUnderThemes/");

    assertTrue(newFolder.exists());
    assertEquals(new File(themesDir, "folderUnderThemes").getPath(), newFolder.getParent());
    assertEquals("New-Folder", newFolder.getName());

    File second = fileSystemService.addFolder("themes/folderUnderThemes/");
    assertTrue(second.exists());
    assertEquals("New-Folder 1", second.getName());
  }

  @Test
  void testDeleteFile_fileDoesNotExistNoExceptionThrown() {
    assertDoesNotThrow(
        () -> fileSystemService.deleteFile("themes/folderUnderThemes/nonExistingFile.css"));
  }

  @Test
  void testDeleteFile() throws Exception {
    createThemeDir("folderUnderThemes");
    createThemeFile("/folderUnderThemes/newFile.css", 10);

    fileSystemService.deleteFile("themes/folderUnderThemes/newFile.css");

    assertFalse(fileSystemService.getFile("themes/folderUnderThemes/newFile.css").exists());
  }

  @Test
  void testIsReservedName() {
    List<String> notReservedNames =
        List.of(
            "newFolder",
            "aux1",
            "CoM99",
            "PRN-10",
            "Themes",
            "web_resources",
            "LPT100",
            "percussion",
            "custom-theme");
    for (String name : notReservedNames) {
      assertFalse(fileSystemService.isReservedFilename(name), name + " should not be reserved");
    }

    List<String> reservedNames =
        List.of(
            ".", "..", "CON", "PRN", "AUX", "CLOCK$", "NUL", "COM0", "COM1", "COM2", "COM3",
            "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT0", "LPT1", "LPT2", "LPT3",
            "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9");
    for (String name : reservedNames) {
      assertTrue(fileSystemService.isReservedFilename(name), name + " should be reserved");
    }
  }

  @Test
  void testContainsInvalidCharacters() {
    List<String> validNames =
        List.of(
            "New@Folder",
            "Custom$theme",
            "custom-themes.css",
            "silver.jpg",
            "emerald",
            "web_resources&",
            "LPT100",
            "percussion",
            "custom-theme");
    for (String name : validNames) {
      assertFalse(fileSystemService.containsInvalidChars(name), name + " should be valid");
    }

    List<String> invalidNames =
        List.of("/the new theme", "\\hello", "new Folder?", "hi*all", "hello:world");
    for (String name : invalidNames) {
      assertTrue(fileSystemService.containsInvalidChars(name), name + " should be invalid");
    }
  }

  private void assertParent(String path, String expected) {
    assertEquals(
        expected,
        fileSystemService.getParentFolder(path),
        "Unexpected parent folder for " + path);
  }

  private void validateFolderItem(
      PSPathItem item,
      String name,
      String path,
      String folderPath,
      String folderPaths) throws Exception {
    assertEquals(name, item.getName());
    assertEquals(path, item.getPath());
    assertEquals(PSFileSystemPathItemService.FILE_SYSTEM_FOLDER_TYPE, item.getType());
    assertEquals(folderPath, item.getFolderPath());
    assertNotNull(item.getFolderPaths());
    assertEquals(1, item.getFolderPaths().size());
    assertEquals(folderPaths, item.getFolderPaths().get(0));
    assertFalse(item.isLeaf());
    assertFalse(item.isRevisionable());
    assertEquals("/Rhythmyx/sys_resources/images/finderFolder.png", item.getIcon());
    assertEquals(Category.SYSTEM, item.getCategory());
    String relative = path.startsWith("/") ? path.substring(1) : path;
    assertEquals(
        Integer.toString(fileSystemService.getFile(relative).getPath().hashCode()),
        item.getId());
  }

  private File createThemeFile(String fileName, int fileSize) throws IOException {
    Path file = themesDir.toPath().resolve(stripLeadingSlash(fileName));
    Files.createDirectories(file.getParent());
    Files.writeString(file, "a".repeat(fileSize), StandardCharsets.UTF_8);
    return file.toFile();
  }

  private File createThemeDir(String name) {
    File dir = new File(themesDir, stripLeadingSlash(name));
    assertTrue(dir.mkdirs() || dir.isDirectory());
    return dir;
  }

  private static String stripLeadingSlash(String name) {
    return name.startsWith("/") ? name.substring(1) : name;
  }

  private static IPSFolderHelper folderHelper() {
    var folderHelper = mock(IPSFolderHelper.class);
    when(folderHelper.concatPath(anyString(), any(String.class)))
        .thenAnswer(
            invocation -> {
              String start = invocation.getArgument(0);
              String end = invocation.getArgument(1);
              if (end == null || end.isEmpty()) {
                return start;
              }
              return PSFolderPathUtils.concatPath(start, end);
            });
    return folderHelper;
  }

  private static void setItemDefManager(PSFileSystemPathItemService service, PSItemDefManager mgr)
      throws Exception {
    Field field = PSFileSystemPathItemService.class.getDeclaredField("itemDefManager");
    field.setAccessible(true);
    field.set(service, mgr);
  }
}
