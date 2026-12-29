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
package com.percussion.extension;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.content.PSMimeContentAdapter;
import com.percussion.error.PSNotFoundException;
import com.percussion.utils.collections.PSIteratorUtils;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.MalformedURLException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit tests for the PSExtensionManager class.
 *
 * <p>Adjudicated under #9373 (parent #4530, batch 4). The original tests used hard-coded {@code
 * /temp/...} paths, a legacy {@code build/classes} file, and renamed the compiled class on disk so
 * the extension classloader would load its copy. The restored tests keep everything under a {@link
 * TempDir}, read the extension class bytes from the classpath, and verify that the installed
 * resource is persisted under the extension code base. The server-based Cactus interface (unused)
 * was dropped.
 */
public class PSExtensionManagerTest {

  /**
   * Make sure the error handling relating to init() and shutdown() works as specified.
   */
  @Test
  public void testInitAndShutdownErrors(@TempDir Path tempDir) throws Exception {
    PSExtensionManager mgr = new PSExtensionManager();

    boolean didThrow = false;
    try {
      mgr.init(null, null);
    } catch (IllegalArgumentException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught init(null, null)");

    didThrow = false;
    try {
      mgr.init(tempDir.toFile(), null);
    } catch (IllegalArgumentException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught init(File, null)");

    didThrow = false;
    try {
      mgr.init(null, new Properties());
    } catch (IllegalArgumentException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught init(null, Properties)");

    didThrow = false;
    try {
      mgr.init(tempDir.resolve("extmgr").toFile(), new Properties());
    } catch (IllegalArgumentException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught init(File, Properties) without required props");

    // make sure shutdown is idempotent
    mgr.shutdown();

    // make sure no methods can be called when it's shut down
    didThrow = false;
    try {
      mgr.getExtensionHandlerNames();
    } catch (IllegalStateException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught uninitialized call to getExtensionHandlerNames()");

    didThrow = false;
    try {
      Iterator<PSExtensionRef> i = mgr.getExtensionNames(null, null, null, null);
      assertTrue(!i.hasNext());
    } catch (IllegalStateException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught uninitialized call to getExtensionNames()");

    didThrow = false;
    try {
      mgr.startExtensionHandler("nonexistenthandler");
    } catch (IllegalStateException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught uninitialized call to startExtensionHandler()");

    didThrow = false;
    try {
      mgr.stopExtensionHandler("nonexistenthandler");
    } catch (IllegalStateException e) {
      didThrow = true;
    }
    assertTrue(didThrow, "caught uninitialized call to stopExtensionHandler()");
  }

  /**
   * Init the manager and install, then prepare, a dummy extension.
   */
  @Test
  public void testInstall(@TempDir Path tempDir) throws Exception {
    // INIT EXTENSION MANAGER
    File configRoot = Files.createDirectories(tempDir.resolve("extmgr")).toFile();
    File configFile = new File(configRoot, IPSExtensionHandler.DEFAULT_CONFIG_FILENAME);
    configFile.delete();
    PSExtensionManager mgr = new PSExtensionManager();
    Properties initProps = new Properties();
    initProps.setProperty(
        IPSExtensionHandler.INIT_PARAM_CONFIG_FILENAME, IPSExtensionHandler.DEFAULT_CONFIG_FILENAME);
    mgr.init(configRoot, initProps);

    try {
      assertTrue(configFile.exists());
      assertTrue(configFile.length() > 0L);

      // make sure that the built-in extension handlers are represented
      PSExtensionRef javaRef = PSExtensionRef.handlerRef("Java");
      if (!mgr.exists(javaRef)) {
        Iterator<String> javaInterfaces =
            PSIteratorUtils.iterator(IPSExtensionHandler.class.getName());

        Properties javaInitParams = new Properties();
        javaInitParams.setProperty("className", PSJavaExtensionHandler.class.getName());
        javaInitParams.setProperty(
            IPSExtensionHandler.INIT_PARAM_CONFIG_FILENAME,
            IPSExtensionHandler.DEFAULT_CONFIG_FILENAME);
        javaInitParams.setProperty(IPSExtensionDef.INIT_PARAM_REENTRANT, "yes");
        javaInitParams.setProperty(IPSExtensionDef.INIT_PARAM_SCRIPTABLE, "no");
        javaInitParams.setProperty(IPSExtensionDef.INIT_PARAM_DESCRIPTION, "Java handler");

        IPSExtensionDef javaDef =
            new PSExtensionDef(javaRef, javaInterfaces, null, javaInitParams, null);

        mgr.installExtension(javaDef, PSIteratorUtils.emptyIterator());
      }

      assertTrue(!mgr.getExtensionNames(null, null, null, null).hasNext());

      // INSTALL DUMMY EXTENSION
      PSExtensionRef dummyRef = new PSExtensionRef("Java", "TopContext/SubContext", "dummy");
      assertTrue(!mgr.exists(dummyRef));
      IPSExtensionDef def = createTestingDef(dummyRef);

      // read the extension class bytes from the classpath instead of legacy build/classes
      byte[] classBytes = readTestingExtensionClass();
      assertTrue(classBytes.length > 0);

      PSMimeContentAdapter classContent =
          new PSMimeContentAdapter(new ByteArrayInputStream(classBytes), null, null, null, -1);
      classContent.setName("com/percussion/extension/PSTestingExtension.class");
      Iterator<?> resources = PSIteratorUtils.iterator(classContent);
      mgr.installExtension(def, resources, null);

      // the class resource must be persisted under the extension code base
      File installedClass =
          new File(mgr.getCodeBase(def), "com/percussion/extension/PSTestingExtension.class");
      assertTrue(installedClass.isFile(), "installed extension class resource should exist");
      assertArrayEquals(classBytes, Files.readAllBytes(installedClass.toPath()));

      // MAKE SURE EXTENSION SHOWS UP IN APPROPRIATE PLACES
      testCataloging(mgr, dummyRef);

      // PREPARE EXTENSION. The extension class is on this JVM's classpath (perc-system), so
      // PSExtensionClassLoader's parent-first delegation returns that class.
      IPSExtension ext = mgr.prepareExtension(def.getRef(), null);
      assertEquals("com.percussion.extension.PSTestingExtension", ext.getClass().getName());
      assertTrue(ext instanceof PSTestingExtension);

      // remove the extension
      mgr.removeExtension(def.getRef());

      // make sure it can't be loaded
      boolean didThrow = false;
      try {
        IPSExtension removed = mgr.prepareExtension(def.getRef(), null);
        removed = null;
      } catch (PSNotFoundException e) {
        didThrow = true;
      }
      assertTrue(didThrow);
    } finally {
      mgr.shutdown();
    }
  }

  private static byte[] readTestingExtensionClass() throws IOException {
    ClassLoader loader = PSTestingExtension.class.getClassLoader();
    try (InputStream in =
        loader.getResourceAsStream("com/percussion/extension/PSTestingExtension.class")) {
      assertNotNull(in, "PSTestingExtension.class must be on the test classpath");
      return in.readAllBytes();
    }
  }

  private void testCataloging(IPSExtensionManager mgr, PSExtensionRef ref) throws Exception {
    assertTrue(mgr.exists(ref), "mgr.exists(ref)?");

    Iterator<?> matrix = generateCatalogingMatrix(ref);
    int rowsChecked = 0;
    while (matrix.hasNext()) {
      CatalogParams params = (CatalogParams) matrix.next();
      Iterator<?> exts =
          mgr.getExtensionNames(params.hnd, params.cxt, params.ifc, params.ext);
      testCataloging(exts, ref);
      rowsChecked++;
    }
    assertTrue(rowsChecked > 0);
  }

  private void testCataloging(Iterator<?> i, PSExtensionRef ref) {
    assertTrue(i.hasNext());
    assertTrue(i.next().equals(ref));
    assertFalse(i.hasNext());
  }

  /**
   * Generates a testing matrix.
   */
  private Iterator<?> generateCatalogingMatrix(PSExtensionRef ref) {
    Collection<CatalogParams> matrix = new ArrayList<>();
    String[] handlers = new String[] {null, "%", ref.getHandlerName()};

    String[] contexts = new String[] {null, ref.getContext()};

    String[] interfaces = new String[] {null, "%", "com.percussion.extension.IPSExtension"};

    String[] extensions = new String[] {null, "%", ref.getExtensionName()};

    for (int h = 0; h < handlers.length; h++) {
      for (int c = 0; c < contexts.length; c++) {
        for (int i = 0; i < interfaces.length; i++) {
          for (int e = 0; e < extensions.length; e++) {
            matrix.add(
                new CatalogParams(handlers[h], contexts[c], interfaces[i], extensions[e]));
          }
        }
      }
    }

    return matrix.iterator();
  }

  class CatalogParams {
    public CatalogParams(String handler, String context, String intface, String extension) {
      hnd = handler;
      cxt = context;
      ifc = intface;
      ext = extension;
    }

    public String hnd;
    public String cxt;
    public String ifc;
    public String ext;
  }

  /**
   * Creates a def for PSTestingExtension, but does not load the class.
   */
  public static IPSExtensionDef createTestingDef(PSExtensionRef ref) throws MalformedURLException {
    Iterator<String> interfaces = PSIteratorUtils.iterator("com.percussion.extension.IPSExtension");

    Iterator<URL> resourceURLs =
        PSIteratorUtils.iterator(new URL("file:com/percussion/extension/PSTestingExtension.class"));

    Properties initParams = new Properties();
    initParams.setProperty("className", "com.percussion.extension.PSTestingExtension");

    return new PSExtensionDef(ref, interfaces, resourceURLs, initParams, null);
  }
}
