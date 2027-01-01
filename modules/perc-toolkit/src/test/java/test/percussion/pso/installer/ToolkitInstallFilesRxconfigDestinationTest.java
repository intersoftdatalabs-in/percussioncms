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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package test.percussion.pso.installer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Pins the rxconfig copy destinations in {@code install-files.xml} (issue #9815).
 *
 * <p>The shipped payload {@code InstallDir/rxconfig} carries three files whose
 * runtime consumers read them from fixed locations under the install root:
 *
 * <ul>
 *   <li>{@code rxconfig/Server/fop.config} — toolkit {@code FopAssembler}
 *   <li>{@code rxconfig/Server/clientproxy.properties} — toolkit
 *       {@code HTTPProxyClientConfig}
 *   <li>{@code rxconfig/Workflow/dispatcher.properties} — toolkit
 *       {@code PSOWFActionDispatcher}
 * </ul>
 *
 * <p>Before #9815 the Ant {@code <copy>} used
 * {@code todir="${install.dir}/rxconfig/Workflow"} with a fileset rooted at
 * {@code InstallDir/rxconfig}, so every payload file landed one level too
 * deep ({@code rxconfig/Workflow/Server/...} and
 * {@code rxconfig/Workflow/Workflow/dispatcher.properties}) and the files
 * were absent at the paths their consumers (and the #9761/#9780 configuration
 * catalog) read.
 *
 * <p>This test parses the real {@code install-files.xml}, extracts the
 * rxconfig {@code <copy>} mapping, simulates the Ant copy into a temporary
 * install root using the real payload bytes, and asserts the assembled
 * destinations. Reintroducing the {@code /Workflow} todir suffix (or any
 * other subtree-shifting destination) fails here instead of degrading
 * silently on installed cells.
 */
public class ToolkitInstallFilesRxconfigDestinationTest {

  /** Install-relative destinations the runtime consumers read (portable segments). */
  private static final List<List<String>> EXPECTED_DESTINATIONS =
      List.of(
          List.of("rxconfig", "Server", "fop.config"),
          List.of("rxconfig", "Server", "clientproxy.properties"),
          List.of("rxconfig", "Workflow", "dispatcher.properties"));

  /** Destinations produced by the pre-#9815 misplacement; must never reappear. */
  private static final List<List<String>> MISPLACED_DESTINATIONS =
      List.of(
          List.of("rxconfig", "Workflow", "Server", "fop.config"),
          List.of("rxconfig", "Workflow", "Server", "clientproxy.properties"),
          List.of("rxconfig", "Workflow", "Workflow", "dispatcher.properties"));

  @TempDir Path installRoot;

  private static Path moduleResourcesDir() {
    List<Path> candidates =
        List.of(
            Path.of(System.getProperty("user.dir"), "src", "main", "resources"),
            Path.of(
                System.getProperty("user.dir"),
                "modules",
                "perc-toolkit",
                "src",
                "main",
                "resources"));
    for (Path candidate : candidates) {
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
    }
    fail("perc-toolkit resources not found under user.dir=" + System.getProperty("user.dir"));
    throw new IllegalStateException("unreachable");
  }

  private static Path resolveSegments(Path base, List<String> segments) {
    Path resolved = base;
    for (String segment : segments) {
      resolved = resolved.resolve(segment);
    }
    return resolved;
  }

  /** Strips the {@code ${install.dir}} Ant property, leaving install-relative segments. */
  private static List<String> installRelativeSegments(String antPath) {
    String path = antPath.replace('\\', '/').trim();
    String token = "${install.dir}";
    assertTrue(path.startsWith(token), "path must be rooted at ${install.dir}: " + antPath);
    List<String> segments = new ArrayList<>();
    for (String segment : path.substring(token.length()).split("/")) {
      if (!segment.isEmpty()) {
        segments.add(segment);
      }
    }
    return segments;
  }

  private static boolean endsWithSegments(String antPath, List<String> suffix) {
    if (antPath == null) {
      return false;
    }
    List<String> segments = new ArrayList<>();
    for (String segment : antPath.replace('\\', '/').split("/")) {
      if (!segment.isEmpty()) {
        segments.add(segment);
      }
    }
    int from = segments.size() - suffix.size();
    return from >= 0 && segments.subList(from, segments.size()).equals(suffix);
  }

  private static Document parseInstallFiles(Path installFiles) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    return factory.newDocumentBuilder().parse(installFiles.toFile());
  }

  /**
   * Finds the rxconfig {@code <copy>} (fileset dir ending
   * {@code InstallDir/rxconfig}) and returns its install-relative destination
   * segments. Fails the test if the copy is missing or ambiguous.
   */
  private static List<String> rxconfigCopyDestination(Path installFiles) throws Exception {
    Document document = parseInstallFiles(installFiles);
    NodeList copies = document.getElementsByTagName("copy");
    List<List<String>> matches = new ArrayList<>();
    for (int i = 0; i < copies.getLength(); i++) {
      Element copy = (Element) copies.item(i);
      NodeList filesets = copy.getElementsByTagName("fileset");
      for (int j = 0; j < filesets.getLength(); j++) {
        Element fileset = (Element) filesets.item(j);
        if (endsWithSegments(
            fileset.getAttribute("dir"), List.of("InstallDir", "rxconfig"))) {
          matches.add(installRelativeSegments(copy.getAttribute("todir")));
        }
      }
    }
    assertEquals(
        1,
        matches.size(),
        "install-files.xml must contain exactly one rxconfig <copy> "
            + "(fileset dir ending InstallDir/rxconfig); found "
            + matches.size());
    return matches.get(0);
  }

  /** Simulates the Ant copy: payload bytes under the fileset root land under todir. */
  private void simulateRxconfigCopy(List<String> destinationSegments) throws IOException {
    Path payloadRoot = moduleResourcesDir().resolve(Path.of("InstallDir", "rxconfig"));
    assertTrue(Files.isDirectory(payloadRoot), "payload root must exist: " + payloadRoot);
    Path destinationRoot = resolveSegments(installRoot, destinationSegments);
    try (var walk = Files.walk(payloadRoot)) {
      for (Path source :
          walk.filter(Files::isRegularFile).sorted().toList()) {
        Path target = destinationRoot.resolve(payloadRoot.relativize(source));
        Files.createDirectories(target.getParent());
        Files.copy(source, target);
      }
    }
  }

  @Test
  public void rxconfigCopyTargetsInstallRoot() throws Exception {
    List<String> destination =
        rxconfigCopyDestination(moduleResourcesDir().resolve("install-files.xml"));
    assertEquals(
        List.of("rxconfig"),
        destination,
        "rxconfig <copy> todir must be ${install.dir}/rxconfig so the Server/ and "
            + "Workflow/ subtrees keep their install-relative paths (#9815); got segments "
            + destination);
  }

  @Test
  public void assembledInstallHasServerAndWorkflowFilesAtConsumerPaths() throws Exception {
    simulateRxconfigCopy(rxconfigCopyDestination(moduleResourcesDir().resolve("install-files.xml")));

    for (List<String> segments : EXPECTED_DESTINATIONS) {
      Path assembled = resolveSegments(installRoot, segments);
      assertTrue(
          Files.isRegularFile(assembled),
          "assembled install must contain rxconfig consumer file: "
              + String.join("/", segments)
              + " (issue #9815)");
      // Bytes must survive the copy verbatim (no empty-placeholder regression).
      Path payload =
          moduleResourcesDir()
              .resolve("InstallDir")
              .resolve("rxconfig")
              .resolve(
                  Path.of(
                      segments.get(1),
                      segments.get(2)));
      assertEquals(
          Files.readString(payload, StandardCharsets.UTF_8),
          Files.readString(assembled, StandardCharsets.UTF_8),
          "assembled copy must match the shipped payload for: " + String.join("/", segments));
    }
  }

  @Test
  public void assembledInstallHasNoWorkflowMisplacedCopies() throws Exception {
    simulateRxconfigCopy(rxconfigCopyDestination(moduleResourcesDir().resolve("install-files.xml")));

    for (List<String> segments : MISPLACED_DESTINATIONS) {
      Path misplaced = resolveSegments(installRoot, segments);
      assertFalse(
          Files.exists(misplaced),
          "assembled install must not contain the pre-#9815 misplaced copy: "
              + String.join("/", segments));
    }
  }

  @Test
  public void payloadFilesExistAtExpectedSourceSubtrees() {
    Path payloadRoot = moduleResourcesDir().resolve(Path.of("InstallDir", "rxconfig"));
    for (List<String> segments : EXPECTED_DESTINATIONS) {
      // Source payload mirrors the destination subtree below rxconfig/.
      Path payloadFile =
          payloadRoot.resolve(Path.of(segments.get(1), segments.get(2)));
      assertTrue(
          Files.isRegularFile(payloadFile),
          "shipped payload must exist at InstallDir/rxconfig/"
              + segments.get(1)
              + "/"
              + segments.get(2));
    }
  }
}
