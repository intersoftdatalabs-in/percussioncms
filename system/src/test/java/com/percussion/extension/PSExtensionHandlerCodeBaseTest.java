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
package com.percussion.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.nio.file.Path;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Adjudication test for issue #9438 ({@code paths.hardcoded_sep} in {@link
 * PSExtensionHandler#getCodeBase}): the logical extension context segments, extension name and
 * version resolve onto the filesystem under the handler code root using platform separators.
 */
@Tag("UnitTest")
class PSExtensionHandlerCodeBaseTest {

  @Test
  void resolveCodeBaseMapsLogicalContextSegmentsOntoFilesystem(@TempDir Path root) {
    PSExtensionRef ref = new PSExtensionRef("Java", "console/recipes/", "myExt");

    Path expected =
        root.resolve("console").resolve("recipes").resolve("myExt").resolve("3");

    assertEquals(
        expected.toFile(), PSExtensionHandler.resolveCodeBase(root.toFile(), ref, 3));
  }

  @Test
  void resolveCodeBaseIsIndependentOfContextTrailingSlash(@TempDir Path root) {
    PSExtensionRef withSlash = new PSExtensionRef("Java", "user/sub/", "extA");
    PSExtensionRef withoutSlash = new PSExtensionRef("Java", "user/sub", "extA");

    assertEquals(
        PSExtensionHandler.resolveCodeBase(root.toFile(), withSlash, 1),
        PSExtensionHandler.resolveCodeBase(root.toFile(), withoutSlash, 1));
    assertEquals(
        root.resolve("user").resolve("sub").resolve("extA").resolve("1").toFile(),
        PSExtensionHandler.resolveCodeBase(root.toFile(), withSlash, 1));
  }

  @Test
  void getCodeBaseResolvesUnderHandlerRootWithDefVersion(@TempDir Path root) throws Exception {
    Properties init = new Properties();
    init.setProperty(IPSExtensionHandler.INIT_PARAM_CONFIG_FILENAME, "Extensions.xml");
    init.setProperty(IPSExtensionDef.INIT_PARAM_VERSION, "7");

    PSExtensionDef def =
        new PSExtensionDef(
            new PSExtensionRef("Java", "user/sub/", "extA"),
            List.of(IPSExtensionHandler.class.getName()).iterator(),
            null,
            init,
            null);

    TestHandler handler = new TestHandler();
    handler.init(def, root.toFile());
    try {
      Path canonicalRoot = root.toFile().getCanonicalFile().toPath();
      Path expected = canonicalRoot.resolve("user").resolve("sub").resolve("extA").resolve("7");

      assertEquals(expected.toFile(), handler.getCodeBase(def));
      assertFalse(
          handler.getCodeBase(def).getPath().endsWith("/"),
          "code base must not carry a separator suffix");
    } finally {
      handler.shutdown();
    }
  }

  /** Minimal concrete handler used to exercise {@link PSExtensionHandler#getCodeBase}. */
  private static final class TestHandler extends PSExtensionHandler {
    @Override
    public String getName() {
      return "testHandler";
    }

    @Override
    protected IPSExtension loadExtension(PSExtensionRef ref) throws PSExtensionException {
      return null;
    }
  }
}
