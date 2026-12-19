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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.rx.services.deployer.PSPkgUiResponse.PSPkgUiResponseType;
import com.percussion.server.PSRequest;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Unit tests for the #8549 Package Builder REST endpoints in {@link PSPackageService}. */
class PSPackageServiceBuilderEndpointsTest {

  @TempDir Path tempDir;

  private PSPackageService service;
  private FakeCatalog catalog;
  private File archiveFile;

  @BeforeEach
  void setUp() throws Exception {
    service = new PSPackageService();
    service.setAdminVerifier(() -> {});
    catalog = new FakeCatalog();
    catalog.types.add(new PSPackageBuilderObjectType("ContentEditor", "Content Type"));
    catalog.types.add(new PSPackageBuilderObjectType("Workflow", "Workflow"));
    catalog.objectsByType.put(
        "Workflow",
        List.of(new PSPackageBuilderObject("Workflow", "Workflow", "1", "Default Workflow")));
    catalog.elements.put("Workflow:1", workflowElement());
    archiveFile = tempDir.resolve("qa.builder.ppkg").toFile();
    Files.write(archiveFile.toPath(), "built-ppkg-bytes".getBytes(StandardCharsets.UTF_8));
    PSPackageBuilder builder = new PSPackageBuilder(catalog, descriptor -> archiveFile);
    service.setPackageBuilderForTest(builder);
  }

  @Test
  void builderTypes_andObjects_returnCatalogData() {
    Response typesResponse = service.getBuilderTypes();
    assertEquals(200, typesResponse.getStatus());
    String typesJson = assertInstanceOf(String.class, typesResponse.getEntity());
    assertTrue(typesJson.contains("\"objectType\":\"ContentEditor\""));
    assertTrue(typesJson.contains("\"objectTypeName\":\"Content Type\""));
    assertTrue(typesJson.contains("\"objectType\":\"Workflow\""));

    Response objectsResponse = service.getBuilderObjects("Workflow");
    assertEquals(200, objectsResponse.getStatus());
    String objectsJson = assertInstanceOf(String.class, objectsResponse.getEntity());
    assertTrue(objectsJson.contains("\"objectId\":\"1\""));
    assertTrue(objectsJson.contains("\"displayName\":\"Default Workflow\""));

    Response blank = service.getBuilderObjects(" ");
    assertEquals(400, blank.getStatus());

    Response unknown = service.getBuilderObjects("BogusType");
    assertEquals(404, unknown.getStatus());
  }

  @Test
  void resolveBuilderDependencies_returnsPreviewAndValidatesBody() {
    Response response =
        service.postResolveBuilderDependencies(
            "{\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}");
    assertEquals(200, response.getStatus());
    String previewJson = assertInstanceOf(String.class, response.getEntity());
    assertTrue(previewJson.contains("\"requested\""));
    assertTrue(previewJson.contains("\"resolved\""));
    assertTrue(previewJson.contains("\"missing\":[]"));
    assertTrue(previewJson.contains("\"objectType\":\"WorkflowDef\""));
    assertTrue(catalog.populated);

    Response blank = service.postResolveBuilderDependencies(" ");
    assertEquals(400, blank.getStatus());
    assertTrue(entityMessage(blank).contains("required"));

    Response malformed = service.postResolveBuilderDependencies("{bad json");
    assertEquals(400, malformed.getStatus());

    Response emptySelection = service.postResolveBuilderDependencies("{\"objects\":[]}");
    assertEquals(400, emptySelection.getStatus());
    assertTrue(entityMessage(emptySelection).contains("at least one"));
  }

  @Test
  void buildPackage_streamsArchiveWithContentDispositionAndDeletesTempFile() throws Exception {
    Response response =
        service.postBuildPackage(
            "{\"name\":\"qa.builder\",\"publisher\":\"QA\",\"version\":\"1.0.0\","
                // mkd-code-review[paths.hardcoded_sep]: escaped-quote JSON request fixture, not an OS path (#8549).
                + "\"description\":\"Proof package\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}");

    assertEquals(200, response.getStatus());
    String disposition = response.getHeaderString("Content-Disposition");
    assertNotNull(disposition);
    assertTrue(disposition.contains("attachment"));
    assertTrue(disposition.contains("qa.builder.ppkg"));
    StreamingOutput stream = assertInstanceOf(StreamingOutput.class, response.getEntity());
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    stream.write(out);
    assertArrayEquals("built-ppkg-bytes".getBytes(StandardCharsets.UTF_8), out.toByteArray());
    assertFalse(archiveFile.exists(), "temp archive deleted after streaming");
  }

  @Test
  void buildPackage_mapsValidationAndSecurityAndJobFailures() {
    Response badName =
        service.postBuildPackage(
            "{\"name\":\"../evil\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}");
    assertEquals(400, badName.getStatus());
    assertTrue(entityMessage(badName).contains("Package name"));

    Response noObjects =
        service.postBuildPackage("{\"name\":\"qa.builder\",\"objects\":[]}");
    assertEquals(400, noObjects.getStatus());
    assertTrue(entityMessage(noObjects).contains("at least one"));

    Response missing =
        service.postBuildPackage(
            "{\"name\":\"qa.builder\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"404\"}]}");
    assertEquals(400, missing.getStatus());
    assertTrue(entityMessage(missing).contains("not found"));

    PSPackageBuilder failingBuilder =
        new PSPackageBuilder(
            catalog,
            descriptor -> {
              throw new IllegalStateException("job failed");
            });
    service.setPackageBuilderForTest(failingBuilder);
    Response jobFailure =
        service.postBuildPackage(
            "{\"name\":\"qa.builder\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}");
    assertEquals(500, jobFailure.getStatus());
    assertTrue(entityMessage(jobFailure).contains("job failed"));

    service.setAdminVerifier(
        () -> {
          throw new SecurityException("denied");
        });
    assertEquals(403, service.getBuilderTypes().getStatus());
    assertEquals(403, service.getBuilderObjects("Workflow").getStatus());
    assertEquals(
        403,
        service
            .postResolveBuilderDependencies(
                "{\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}")
            .getStatus());
    assertEquals(
        403,
        service
            .postBuildPackage(
                "{\"name\":\"qa.builder\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}")
            .getStatus());
  }

  private static PSDeployableElement workflowElement() {
    PSDeployableElement workflow =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "1",
            "Workflow",
            "Workflow",
            "Default Workflow",
            false,
            false,
            false,
            false);
    var wfDef =
        new com.percussion.deployer.objectstore.PSDeployableObject(
            PSDependency.TYPE_LOCAL,
            "def-1",
            "WorkflowDef",
            "Workflow Definition",
            "Default Workflow Definition",
            false,
            false,
            false);
    workflow.setDependencies(List.of(wfDef).iterator());
    return workflow;
  }

  private static String entityMessage(Response response) {
    PSPkgUiResponse body = assertInstanceOf(PSPkgUiResponse.class, response.getEntity());
    assertEquals(PSPkgUiResponseType.FAILURE, body.getType());
    return body.getMessage();
  }

  private static class FakeCatalog implements PSPackageBuilder.Catalog {
    final List<PSPackageBuilderObjectType> types = new java.util.ArrayList<>();
    final Map<String, List<PSPackageBuilderObject>> objectsByType = new LinkedHashMap<>();
    final Map<String, PSDeployableElement> elements = new LinkedHashMap<>();
    boolean populated;

    @Override
    public List<PSPackageBuilderObjectType> listTypes() {
      return types;
    }

    @Override
    public boolean isDeployableType(String objectType) {
      return types.stream().anyMatch(t -> t.getObjectType().equals(objectType));
    }

    @Override
    public List<PSPackageBuilderObject> listObjects(PSRequest request, String objectType) {
      return objectsByType.getOrDefault(objectType, List.of());
    }

    @Override
    public PSDeployableElement resolveDeployableElement(
        PSRequest request, String objectType, String objectId) {
      return elements.get(objectType + ":" + objectId);
    }

    @Override
    public void populateDependencies(PSRequest request, List<PSDeployableElement> elements) {
      populated = true;
    }
  }
}
