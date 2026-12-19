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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSDeployableObject;
import com.percussion.deployer.objectstore.PSExportDescriptor;
import com.percussion.rx.services.deployer.PSPackageBuilder.BuildSpec;
import com.percussion.rx.services.deployer.PSPackageBuilder.PSPackageBuilderException;
import com.percussion.rx.services.deployer.PSPackageBuilder.PSPackageBuilderNotFoundException;
import com.percussion.rx.services.deployer.PSPackageBuilder.PSPackageBuilderValidationException;
import com.percussion.rx.services.deployer.PSPackageBuilder.Selection;
import com.percussion.server.PSRequest;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;

/** Unit tests for the #8549 Package Builder catalog, preview, validation, and export assembly. */
class PSPackageBuilderTest {

  @TempDir Path tempDir;

  @Test
  void listTypes_returnsCatalogTypesAndWrapsFailures() throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    catalog.types.add(new PSPackageBuilderObjectType("ContentEditor", "Content Type"));
    catalog.types.add(new PSPackageBuilderObjectType("Workflow", "Workflow"));
    PSPackageBuilder builder = builder(catalog, d -> tempFile("out.ppkg"));

    List<PSPackageBuilderObjectType> types = builder.listTypes();
    assertEquals(2, types.size());
    assertEquals("ContentEditor", types.get(0).getObjectType());

    FakeCatalog failing = new FakeCatalog() {
      @Override
      public List<PSPackageBuilderObjectType> listTypes() {
        throw new IllegalStateException("catalog down");
      }
    };
    PSPackageBuilder broken = builder(failing, d -> tempFile("out.ppkg"));
    PSPackageBuilderException ex =
        assertThrows(PSPackageBuilderException.class, broken::listTypes);
    assertTrue(ex.getMessage().contains("catalog down"));
  }

  @Test
  void listObjects_validatesTypeAndReturnsObjects() throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    catalog.objectsByType.put(
        "Workflow",
        List.of(
            new PSPackageBuilderObject("Workflow", "Workflow", "1", "Default Workflow")));
    PSPackageBuilder builder = builder(catalog, d -> tempFile("out.ppkg"));

    List<PSPackageBuilderObject> objects = builder.listObjects(null, " Workflow ");
    assertEquals(1, objects.size());
    assertEquals("Default Workflow", objects.get(0).getDisplayName());

    assertThrows(
        PSPackageBuilderValidationException.class, () -> builder.listObjects(null, " "));
    assertThrows(
        PSPackageBuilderNotFoundException.class, () -> builder.listObjects(null, "BogusType"));
  }

  @Test
  void previewDependencies_flattensTreeAndReportsMissingObjects() throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    PSDeployableElement workflow = workflowElement("1", "Default Workflow");
    catalog.elements.put("Workflow:1", workflow);
    PSPackageBuilder builder = builder(catalog, d -> tempFile("out.ppkg"));

    PSPackageBuilderDependencyPreview preview =
        builder.previewDependencies(
            null,
            List.of(
                new Selection("Workflow", "1"),
                new Selection("Workflow", "1"),
                new Selection("Workflow", "999")));

    assertTrue(catalog.populated, "catalog dependency resolution should run");
    assertEquals(2, preview.getRequested().size(), "duplicate selection is de-duplicated");
    assertEquals(1, preview.getMissing().size());
    assertEquals("999", preview.getMissing().get(0).getObjectId());
    assertTrue(
        preview.getWarnings().stream().anyMatch(w -> w.contains("Workflow/999")),
        "missing selection produces a warning");

    assertTrue(preview.getResolved().size() >= 3);
    assertEquals("Workflow", preview.getResolved().get(0).getObjectType());
    assertTrue(
        preview.getResolved().get(0).isIncluded(),
        "selected design object is included before dependency resolution");
    assertTrue(catalog.lastPopulatedIncluded, "catalog sees selected root included");
    assertTrue(
        preview.getResolved().stream()
            .anyMatch(d -> d.getObjectType().equals("RoleDef") && !d.isIncluded()),
        "excluded shared dependency is reported as not included");
    assertTrue(
        preview.getResolved().stream()
            .anyMatch(d -> d.getObjectType().equals("WorkflowDef") && d.isIncluded()));
  }

  @Test
  void previewDependencies_traversesDuplicateOccurrenceSubtreeWithoutDuplicateRows()
      throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    PSDeployableElement root1 = workflowElement("1", "Workflow One");
    PSDeployableElement nestedSameAsRoot2 =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "2",
            "Workflow",
            "Workflow",
            "Workflow Two",
            false,
            false,
            false,
            false);
    nestedSameAsRoot2.setDependencies(List.<PSDependency>of().iterator());
    PSDeployableObject role =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "role-extra",
            "RoleDef",
            "Role Definition",
            "Extra Role",
            false,
            false,
            false);
    root1.setDependencies(List.<PSDependency>of(nestedSameAsRoot2).iterator());
    PSDeployableElement root2 =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED, "2", "Workflow", "Workflow", "Workflow Two", false, false, false, false);
    root2.setDependencies(List.<PSDependency>of(role).iterator());
    catalog.elements.put("Workflow:1", root1);
    catalog.elements.put("Workflow:2", root2);
    PSPackageBuilder builder = builder(catalog, d -> tempFile("out.ppkg"));

    PSPackageBuilderDependencyPreview preview =
        builder.previewDependencies(
            null, List.of(new Selection("Workflow", "1"), new Selection("Workflow", "2")));

    long workflowRows =
        preview.getResolved().stream().filter(d -> d.getObjectType().equals("Workflow")).count();
    assertEquals(2, workflowRows, "duplicate dependency rows are de-duplicated");
    assertTrue(
        preview.getResolved().stream()
            .anyMatch(d -> d.getObjectType().equals("RoleDef") && d.getDependencyId().equals("role-extra")),
        "subtree under the duplicate occurrence is still traversed");
    assertTrue(
        preview.getResolved().stream()
            .filter(d -> d.getObjectType().equals("Workflow") && d.getDependencyId().equals("2"))
            .allMatch(PSPackageBuilderDependency::isIncluded),
        "selected root inclusion wins over an earlier excluded dependency occurrence");
  }

  @Test
  void previewDependencies_rejectsEmptyAndOversizedSelections() {
    PSPackageBuilder builder = builder(new FakeCatalog(), d -> tempFile("out.ppkg"));
    assertThrows(
        PSPackageBuilderValidationException.class, () -> builder.previewDependencies(null, null));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> builder.previewDependencies(null, List.of()));

    List<Selection> tooMany = new ArrayList<>();
    for (int i = 0; i <= PSPackageBuilder.MAX_SELECTION_OBJECTS; i++) {
      tooMany.add(new Selection("Workflow", String.valueOf(i)));
    }
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> builder.previewDependencies(null, tooMany));
  }

  @Test
  void buildPackage_createsDescriptorAndReturnsArchive() throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    PSDeployableElement workflow = workflowElement("1", "Default Workflow");
    catalog.elements.put("Workflow:1", workflow);
    AtomicReference<PSExportDescriptor> captured = new AtomicReference<>();
    File archive = tempFile("qa.builder.ppkg");
    PSPackageBuilder builder =
        builder(
            catalog,
            d -> {
              captured.set(d);
              return archive;
            });

    PSPackageExport.ExportResult result =
        builder.buildPackage(
            null,
            new BuildSpec(
                "qa.builder",
                "QA",
                "2.3.4",
                "Builder proof package",
                List.of(new Selection("Workflow", "1"))));

    assertEquals("qa.builder.ppkg", result.getFilename());
    assertEquals(archive, result.getArchiveFile());
    assertTrue(catalog.populated, "build must resolve dependencies before export");
    assertTrue(catalog.lastPopulatedIncluded, "build resolves dependencies with root included");
    PSExportDescriptor descriptor = captured.get();
    assertNotNull(descriptor);
    assertEquals("qa.builder", descriptor.getName());
    assertTrue(descriptor.getId().matches("\\d+"), "descriptor id must be numeric for re-import");
    assertEquals("QA", descriptor.getPublisherName());
    assertEquals("2.3.4", descriptor.getVersion());
    assertEquals("Builder proof package", descriptor.getDescription());
    assertEquals(1, countPackages(descriptor));

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    PSExportDescriptor parsed = new PSExportDescriptor(doc.getDocumentElement());
    assertEquals("qa.builder", parsed.getName());
    assertEquals("2.3.4", parsed.getVersion());
    assertEquals(1, countPackages(parsed));
    assertEquals("Default Workflow", parsed.getPackages().next().getDisplayName());
  }

  @Test
  void buildPackage_defaultsVersionWhenBlank() throws Exception {
    FakeCatalog catalog = new FakeCatalog();
    catalog.elements.put("Workflow:1", workflowElement("1", "Default Workflow"));
    AtomicReference<PSExportDescriptor> captured = new AtomicReference<>();
    PSPackageBuilder builder =
        builder(
            catalog,
            d -> {
              captured.set(d);
              return tempFile("out.ppkg");
            });

    builder.buildPackage(
        null,
        new BuildSpec("qa.builder", " ", " ", " ", List.of(new Selection("Workflow", "1"))));

    assertEquals("1.0.0", captured.get().getVersion());
    assertEquals("", captured.get().getPublisherName());
    assertEquals("", captured.get().getDescription());
  }

  @Test
  void buildPackage_rejectsInvalidMetadataAndMissingObjects() {
    FakeCatalog catalog = new FakeCatalog();
    catalog.elements.put("Workflow:1", workflowElement("1", "Default Workflow"));
    PSPackageBuilder builder = builder(catalog, d -> tempFile("out.ppkg"));
    List<Selection> one = List.of(new Selection("Workflow", "1"));

    for (String badName :
        new String[] {
          "", " ", "../evil", "a/b", "a:b", "a b", "bad..name", "name.dot.",
          "CON", "con.example", "NUL.pkg", "COM1", "lpt9.foo"
        }) {
      assertThrows(
          PSPackageBuilderValidationException.class,
          () -> builder.buildPackage(null, new BuildSpec(badName, "QA", "1.0.0", "", one)),
          "bad name should be rejected: " + badName);
    }
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> builder.buildPackage(null, new BuildSpec("qa.builder", "QA", "1.x", "", one)));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> builder.buildPackage(null, new BuildSpec("qa.builder", "QA", "1.0.0", "", List.of())));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () ->
            builder.buildPackage(
                null,
                new BuildSpec("qa.builder", "QA", "1.0.0", "", List.of(new Selection("Workflow", "9")))));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> builder.buildPackage(null, null));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () ->
            builder.buildPackage(
                null,
                new BuildSpec("qa.builder", "QA", "1.0.0", "", List.of(new Selection("Workflow", "bad\u0000id")))));
  }

  @Test
  void buildPackage_surfacesRunnerFailureAndEmptyArchive() {
    FakeCatalog catalog = new FakeCatalog();
    catalog.elements.put("Workflow:1", workflowElement("1", "Default Workflow"));
    List<Selection> one = List.of(new Selection("Workflow", "1"));
    BuildSpec spec = new BuildSpec("qa.builder", "QA", "1.0.0", "", one);

    PSPackageBuilder failing =
        builder(
            catalog,
            d -> {
              throw new IllegalStateException("export job exploded");
            });
    PSPackageBuilderException ex =
        assertThrows(PSPackageBuilderException.class, () -> failing.buildPackage(null, spec));
    assertTrue(ex.getMessage().contains("export job exploded"));

    PSPackageBuilder empty =
        builder(catalog, d -> tempFile("empty.ppkg", new byte[0]));
    PSPackageBuilderException emptyEx =
        assertThrows(PSPackageBuilderException.class, () -> empty.buildPackage(null, spec));
    assertTrue(emptyEx.getMessage().contains("produced no archive"));
  }

  @Test
  void parseRequests_validateJsonAndFields() throws Exception {
    List<Selection> selections =
        PSPackageBuilder.parseSelectionsRequest(
            "{\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"},{\"type\":\"Slot\",\"id\":\"s\"}]}");
    assertEquals(2, selections.size());
    assertEquals("Slot", selections.get(1).getType());

    BuildSpec spec =
        PSPackageBuilder.parseBuildRequest(
            "{\"name\":\"qa.builder\",\"publisher\":\"QA\",\"version\":\"1.0.0\","
                // mkd-code-review[paths.hardcoded_sep]: escaped-quote JSON request fixture, not an OS path (#8549).
                + "\"description\":\"Desc\",\"objects\":[{\"type\":\"Workflow\",\"id\":\"1\"}]}");
    assertEquals("qa.builder", spec.getName());
    assertEquals("QA", spec.getPublisher());
    assertEquals("1.0.0", spec.getVersion());
    assertEquals("Desc", spec.getDescription());
    assertEquals(1, spec.getObjects().size());

    assertThrows(PSPackageBuilderValidationException.class, () -> PSPackageBuilder.parseBuildRequest(""));
    assertThrows(
        PSPackageBuilderValidationException.class, () -> PSPackageBuilder.parseBuildRequest("not-json"));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> PSPackageBuilder.parseBuildRequest("[]"));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> PSPackageBuilder.parseBuildRequest("{\"name\":42}"));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> PSPackageBuilder.parseSelectionsRequest("{\"objects\":{}}"));
    assertThrows(
        PSPackageBuilderValidationException.class,
        () -> PSPackageBuilder.parseSelectionsRequest("{\"objects\":[{\"type\":\"Workflow\"}]}"));

    // JSON providers can emit numeric-looking dependency ids as numbers
    List<Selection> numericIds =
        PSPackageBuilder.parseSelectionsRequest(
            "{\"objects\":[{\"type\":\"Workflow\",\"id\":6}]}");
    assertEquals("6", numericIds.get(0).getId());
  }

  private PSPackageBuilder builder(
      PSPackageBuilder.Catalog catalog, PSPackageBuilder.ExportJobRunner runner) {
    return new PSPackageBuilder(catalog, runner);
  }

  private File tempFile(String name) throws Exception {
    return tempFile(name, new byte[] {1, 2, 3});
  }

  private File tempFile(String name, byte[] content) throws Exception {
    Path path = tempDir.resolve(name);
    Files.write(path, content);
    return path.toFile();
  }

  private static PSDeployableElement workflowElement(String id, String name) {
    PSDeployableElement workflow =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED, id, "Workflow", "Workflow", name, false, false, false, false);
    PSDeployableObject workflowDef =
        new PSDeployableObject(
            PSDependency.TYPE_LOCAL,
            "def-" + id,
            "WorkflowDef",
            "Workflow Definition",
            name + " Definition",
            false,
            false,
            false);
    PSDeployableObject role =
        new PSDeployableObject(
            PSDependency.TYPE_SHARED,
            "role-" + id,
            "RoleDef",
            "Role Definition",
            "Admin",
            false,
            false,
            false);
    role.setIsIncluded(false);
    workflow.setDependencies(List.of(workflowDef, role).iterator());
    return workflow;
  }

  private static int countPackages(PSExportDescriptor descriptor) {
    int count = 0;
    for (var it = descriptor.getPackages(); it.hasNext(); it.next()) {
      count++;
    }
    return count;
  }

  private static class FakeCatalog implements PSPackageBuilder.Catalog {
    final List<PSPackageBuilderObjectType> types = new ArrayList<>();
    final Map<String, List<PSPackageBuilderObject>> objectsByType = new LinkedHashMap<>();
    final Map<String, PSDeployableElement> elements = new LinkedHashMap<>();
    boolean populated;
    boolean lastPopulatedIncluded;

    @Override
    public List<PSPackageBuilderObjectType> listTypes() {
      return types;
    }

    @Override
    public boolean isDeployableType(String objectType) {
      return "Workflow".equals(objectType)
          || "ContentEditor".equals(objectType)
          || objectsByType.containsKey(objectType)
          || types.stream().anyMatch(t -> t.getObjectType().equals(objectType));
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
      assertFalse(elements.isEmpty());
      lastPopulatedIncluded = elements.stream().allMatch(PSDeployableElement::isIncluded);
    }
  }
}
