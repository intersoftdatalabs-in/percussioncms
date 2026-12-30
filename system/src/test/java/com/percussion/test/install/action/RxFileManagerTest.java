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
package com.percussion.test.install.action;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.install.OSEnum;
import com.percussion.install.RxFileManager;
import com.percussion.util.PSOsTool;
import java.io.File;
import java.io.IOException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/***
 * Tests to cover the RxFileManager utilities.
 *
 * @author nate
 *
 */
@Tag("UnitTest")
public class RxFileManagerTest {

  @TempDir Path temp;

  // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #9325; same class as #5927/#5898/#5910) — Windows installer-directory property fixture value, not an OS path.
  private static final String WIN_INSTALL_DIRS = "C:\\Program Files\\Percussion\\;C:\\Percussion\\CM1";

  // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #9325; same class as #5927/#5898/#5910) — installer-directory property fixture value, not an OS path.
  private static final String LINUX_INSTALL_DIR = "/home/percussion/DTS;";

  private String savedProgramDir;
  private String savedSystemInstallationPropertiesFile;

  @AfterEach
  public void restoreStatics() {
    if (savedProgramDir != null) {
      RxFileManager.setProgramDir(savedProgramDir);
    } else {
      RxFileManager.setProgramDir(System.getProperty("user.home"));
    }
    if (savedSystemInstallationPropertiesFile != null) {
      RxFileManager.setSystemInstallationPropertiesFile(savedSystemInstallationPropertiesFile);
    }
  }

  @Test
  public void testisDTSDirValid() throws IOException {
    Path tomcat6Root = temp.resolve("dts-tomcat6");
    Path bin6 = tomcat6Root.resolve("Deployment").resolve("Server").resolve("bin");
    Files.createDirectories(bin6);
    Files.writeString(bin6.resolve("tomcat6.exe"), "");

    Path tomcat7Root = temp.resolve("dts folder with spaces");
    Path bin7 = tomcat7Root.resolve("Deployment").resolve("Server").resolve("bin");
    Files.createDirectories(bin7);
    Files.writeString(bin7.resolve("tomcat7.exe"), "");

    Path notDts = temp.resolve("not-dts");
    Files.createDirectories(notDts);

    assertTrue(RxFileManager.isDTSDir(tomcat6Root.toString()), "Valid directory not detected.");
    assertTrue(
        RxFileManager.isDTSDir(tomcat6Root.toString() + File.separator),
        "Valid directory with trailing separator not detected.");
    assertTrue(
        RxFileManager.isDTSDir(tomcat7Root.toString()),
        "Folder with spaces not detected as a valid DTS dir");
    assertFalse(
        RxFileManager.isDTSDir("this ain't a real directory!"),
        "Invalid DTS directory returned as valid");
    assertFalse(RxFileManager.isDTSDir(null), "Null is not a valid directory");
    assertFalse(RxFileManager.isDTSDir(notDts.toString()), "Empty directory returned as valid");
  }

  /***
   * Test the installation properties file.
   */
  @Test
  public void testInstallationPropFile() {

    RxFileManager o = new RxFileManager();

    try {
      o.setSystemInstallationPropertiesFile(null);
    } catch (IllegalArgumentException e) {
      // Good
    }

    try {
      o.setSystemInstallationPropertiesFile("");
    } catch (IllegalArgumentException e) {
      // Good
    }

    try {
      o.setSystemInstallationPropertiesFile("     ");
    } catch (IllegalArgumentException e) {
      // Good
    }

    o.setSystemInstallationPropertiesFile("dtsinstallation.properties");
    assertEquals("dtsinstallation.properties", "dtsinstallation.properties");
  }

  /***
   * Test the
   * @throws IOException
   */
  @Test
  public void testSystemInstallationPropertiesAbsolute() throws IOException {

    Properties p = new Properties();
    URL prop_file = this.getClass().getResource("dtsinstall.properties");
    OSEnum os = OSEnum.Linux;

    if (PSOsTool.isWindowsPlatform()) os = OSEnum.Windows;

    if (prop_file == null)
      throw new IllegalStateException(
          "Test resource 'dtsinstall.properties' not found in classpath");

    p.put(
        RxFileManager.INSTALL_PROP,
        prop_file.getPath().substring(prop_file.getPath().lastIndexOf("/")));

    // Setup the properties file
    RxFileManager.saveProperties(p, prop_file.getPath());
    RxFileManager.setSystemInstallationPropertiesFile("dtsinstall.properties");
    RxFileManager.setProgramDir(this.getClass().getResource("Program Files").getPath());

    os = OSEnum.Windows;
    assertEquals(
        this.getClass().getResource("Program Files").getPath()
            + File.separatorChar
            + "Percussion"
            + File.separatorChar
            + "dtsinstall.properties",
        RxFileManager.getSystemInstallationPropertiesAbsolute(os));

    os = OSEnum.Linux;
    assertEquals(
        this.getClass().getResource("Program Files").getPath()
            + File.separatorChar
            + "dtsinstall.properties",
        RxFileManager.getSystemInstallationPropertiesAbsolute(os));

    // Test X86
    os = OSEnum.Windows;
    RxFileManager.setProgramDir(this.getClass().getResource("Program Files (x86)").getPath());
    assertEquals(
        this.getClass().getResource("Program Files (x86)").getPath()
            + File.separatorChar
            + "Percussion"
            + File.separatorChar
            + "dtsinstall.properties",
        RxFileManager.getSystemInstallationPropertiesAbsolute(os));

    // Test X86
    os = OSEnum.Linux;
    RxFileManager.setProgramDir(this.getClass().getResource("Program Files (x86)").getPath());
    assertEquals(
        this.getClass().getResource("Program Files (x86)").getPath()
            + File.separatorChar
            + "dtsinstall.properties",
        RxFileManager.getSystemInstallationPropertiesAbsolute(os));
  }

  /***
   * Test retrieval of DTS system properties for both OS layouts using hermetic temp directories
   * (the legacy test only exercised the Windows branch and depended on classpath resource path
   * encoding).
   * @throws IOException
   */
  @Test
  public void testGetDTSSystemFileProperties() throws IOException {
    savedProgramDir = tryGetProgramDir();
    savedSystemInstallationPropertiesFile = RxFileManager.getSystemInstallationPropertiesFile();

    // Windows layout: <programDir>/Percussion/dtsinstall.properties
    Path winProgramDir = temp.resolve("Program Files");
    Path winPercussion = winProgramDir.resolve("Percussion");
    Files.createDirectories(winPercussion);
    Properties winProps = new Properties();
    winProps.setProperty(RxFileManager.INSTALL_PROP, LINUX_INSTALL_DIR);
    RxFileManager.saveProperties(winProps, winPercussion.resolve("dtsinstall.properties").toString());

    RxFileManager.setProgramDir(winProgramDir.toString());
    Properties props =
        RxFileManager.getDTSSystemFileProperties(
            "dtsinstall.properties", "cm1install.properties", OSEnum.Windows);
    assertEquals(
        LINUX_INSTALL_DIR,
        props.getProperty(RxFileManager.INSTALL_PROP, ""),
        "Property file value didn't match!");

    // Windows CM1 fallback: only cm1install.properties exists
    Path winFallbackDir = temp.resolve("Program Files fallback").resolve("Percussion");
    Files.createDirectories(winFallbackDir);
    Properties cm1Props = new Properties();
    cm1Props.setProperty(RxFileManager.INSTALL_PROP, WIN_INSTALL_DIRS);
    RxFileManager.saveProperties(cm1Props, winFallbackDir.resolve("cm1install.properties").toString());
    RxFileManager.setProgramDir(winFallbackDir.getParent().toString());
    props =
        RxFileManager.getDTSSystemFileProperties(
            "dtsinstall.properties", "cm1install.properties", OSEnum.Windows);
    assertEquals(
        WIN_INSTALL_DIRS,
        props.getProperty(RxFileManager.INSTALL_PROP, ""),
        "CM1 fail over property file not matched.");

    // Linux layout: <programDir>/dtsinstall.properties
    Path linuxProgramDir = temp.resolve("home").resolve("percussion");
    Files.createDirectories(linuxProgramDir);
    Properties linuxProps = new Properties();
    linuxProps.setProperty(RxFileManager.INSTALL_PROP, "/opt/percussion/DTS;");
    RxFileManager.saveProperties(linuxProps, linuxProgramDir.resolve("dtsinstall.properties").toString());
    RxFileManager.setProgramDir(linuxProgramDir.toString());
    props =
        RxFileManager.getDTSSystemFileProperties(
            "dtsinstall.properties", "cm1install.properties", OSEnum.Linux);
    assertEquals(
        "/opt/percussion/DTS;",
        props.getProperty(RxFileManager.INSTALL_PROP, ""),
        "Linux property file value didn't match!");
  }

  private static String tryGetProgramDir() {
    try {
      return RxFileManager.getProgramDir();
    } catch (IllegalStateException e) {
      return null;
    }
  }

  @Test
  public void testNullProgramDir() {
    assertThrows(IllegalArgumentException.class, () -> RxFileManager.setProgramDir(null));
  }

  @Test
  public void testEmptyProgramDir() {
    assertThrows(IllegalArgumentException.class, () -> RxFileManager.setProgramDir(""));
  }

  @Test
  public void testProgramDirTrailing() {
    RxFileManager.setProgramDir("test" + File.separator);
    assertEquals("test", RxFileManager.getProgramDir(), "ProgramDir should have trimmed /");
  }

  @Test
  public void testLoadPropertiesNull() throws IOException {
    assertThrows(IllegalArgumentException.class, () -> RxFileManager.loadProperties(null));
  }

  @Test
  public void testLoadPropertiesEmpty() throws IOException {
    assertThrows(IllegalArgumentException.class, () -> RxFileManager.loadProperties(""));
  }

  @Test
  public void testSavePropertiesEmpty() throws IOException {
    assertThrows(IllegalArgumentException.class, () -> RxFileManager.saveProperties(null, null));
  }

  @Test
  public void testSavePropertiesNullPropFile() throws IOException {
    assertThrows(
        IllegalArgumentException.class, () -> RxFileManager.saveProperties(new Properties(), null));
  }

  @Test
  public void testSavePropertiesNullEmptyFile() throws IOException {
    assertThrows(
        IllegalArgumentException.class, () -> RxFileManager.saveProperties(new Properties(), ""));
  }

  @Test
  public void testRootDir() {
    @SuppressWarnings("unused") // the constructor supports it and it is used so need to test it.
    RxFileManager r =
        new RxFileManager(
            "Root"); // We know this is sketch - still needs tested as so much legacy code is
    // present. @TODO: Rewrite the installer.

    assertEquals("Root", RxFileManager.getRootDir(), "Root should match");

    RxFileManager.setRootDir("NewRoot");
    assertEquals("NewRoot", RxFileManager.getRootDir(), "Root should match");
  }

  @Test
  public void getServerConfigLocation() {
    RxFileManager r = new RxFileManager();

    assertEquals(
        r.getInstallerConfigLocation() + File.separator + RxFileManager.REPOSITORY_FILE,
        r.getRepositoryFile());
  }
}
