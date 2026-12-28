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
package com.percussion.widgetbuilder.utils.xform;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.pagemanagement.data.PSResourceDefinitionGroup;
import com.percussion.pagemanagement.data.PSResourceDefinitionGroup.PSFileResource;
import com.percussion.pagemanagement.data.PSResourceDefinitionGroup.PSFileResource.PSFileResourceType;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.widgetbuilder.utils.PSWidgetPackageBuilderException;
import com.percussion.widgetbuilder.utils.PSWidgetPackageSpec;
import java.io.File;
import java.io.StringReader;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.io.IOUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Hermetic behavioral tests for {@link PSResourceFileTransformer} (Batch G, #9327), replacing the
 * migration placeholder. Input groups are marshalled with the same serializer the transformer
 * uses, so the test exercises the real XML round-trip.
 */
class PSResourceFileTransformerTest {

  @TempDir Path tempDir;

  private static PSWidgetPackageSpec spec() {
    // prefix "acme", title "My Widget" -> widgetName "myWidget", full name "acmeMyWidget".
    var spec =
        new PSWidgetPackageSpec("acme", "https://example.com", "My Widget", "desc", "1.0.0", "8.2.0");
    return spec;
  }

  private static String groupXmlWithExistingFile() {
    var group = new PSResourceDefinitionGroup();
    var existing = new PSFileResource();
    existing.setId("existing-file");
    existing.setFile("css/existing.css");
    existing.setType(PSFileResourceType.css);
    group.setFileResources(new ArrayList<>(List.of(existing)));
    return PSSerializerUtils.marshal(group);
  }

  private static List<String> dependencyIds(PSFileResource resource) {
    if (resource.getDependencies() == null) {
      return List.of();
    }
    return resource.getDependencies().stream().map(d -> d.getDependeeId()).toList();
  }

  @Test
  void handleFileOnlyMatchesResourcesConfigDirectories() {
    var transformer = new PSResourceFileTransformer();

    var inResources =
        tempDir
            .resolve("sys__UserDependency--rxconfig_Resources_main")
            .resolve("resources.xml")
            .toFile();
    assertTrue(transformer.handleFile(inResources));

    var elsewhere = tempDir.resolve("other").resolve("resources.xml").toFile();
    assertFalse(transformer.handleFile(elsewhere));

    assertFalse(transformer.handleFile(new File("resources.xml")));
  }

  @Test
  void transformPathReturnsFileUnchanged() throws Exception {
    var transformer = new PSResourceFileTransformer();
    var file = tempDir.resolve("resources.xml").toFile();
    assertEquals(file, transformer.transformPath(file, spec()));
  }

  @Test
  void transformFileAppendsCssAndJsWithChainedDependencies() throws Exception {
    var transformer = new PSResourceFileTransformer();
    var packageSpec = spec();
    packageSpec.setCssFiles(List.of("css/site.css", "css/theme.min.css"));
    packageSpec.setJsFiles(List.of("js/app.js", "js/app.js"));

    var transformed =
        transformer.transformFile(
            new File("resources.xml"), new StringReader(groupXmlWithExistingFile()), packageSpec);
    var group =
        PSSerializerUtils.unmarshal(IOUtils.toString(transformed), PSResourceDefinitionGroup.class);

    var files = group.getFileResources();
    assertEquals(5, files.size());

    // Pre-existing entry is untouched.
    assertEquals("existing-file", files.get(0).getId());
    assertEquals("css/existing.css", files.get(0).getFile());

    // CSS entries: dots in the file name become dashes in the generated id; the
    // first CSS file has no dependee, later ones chain to the previous file.
    var css1 = files.get(1);
    assertEquals(PSFileResourceType.css, css1.getType());
    assertEquals("css/site.css", css1.getFile());
    assertEquals("acme-myWidget-site-css", css1.getId());
    assertEquals(List.of(), dependencyIds(css1));

    var css2 = files.get(2);
    assertEquals(PSFileResourceType.css, css2.getType());
    assertEquals("acme-myWidget-theme-min-css", css2.getId());
    assertEquals(List.of("acmeMyWidget.acme-myWidget-site-css"), dependencyIds(css2));

    // JS entries: the first depends on jQuery, later ones chain; a repeated path
    // gets a suffixed unique id.
    var js1 = files.get(3);
    assertEquals(PSFileResourceType.javascript, js1.getType());
    assertEquals("acme-myWidget-app-js", js1.getId());
    assertEquals(List.of("percSystem.jquery"), dependencyIds(js1));

    var js2 = files.get(4);
    assertEquals("js/app.js", js2.getFile());
    assertEquals("acme-myWidget-app-js-1", js2.getId());
    assertEquals(List.of("acmeMyWidget.acme-myWidget-app-js"), dependencyIds(js2));
  }

  @Test
  void transformFileWithNoPackageFilesPreservesExistingResources() throws Exception {
    var transformer = new PSResourceFileTransformer();

    var transformed =
        transformer.transformFile(
            new File("resources.xml"), new StringReader(groupXmlWithExistingFile()), spec());
    var group =
        PSSerializerUtils.unmarshal(IOUtils.toString(transformed), PSResourceDefinitionGroup.class);

    assertEquals(1, group.getFileResources().size());
    assertEquals("existing-file", group.getFileResources().get(0).getId());
  }

  @Test
  void transformFileWrapsMalformedXmlWithFileName() {
    var transformer = new PSResourceFileTransformer();

    var ex =
        assertThrows(
            PSWidgetPackageBuilderException.class,
            () ->
                transformer.transformFile(
                    new File("broken.xml"), new StringReader("<not-resources"), spec()));

    assertTrue(ex.getMessage().contains("broken.xml"), ex.getMessage());
  }
}
