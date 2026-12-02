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
package test.percussion.pso.installer;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Locks the installer image-crop selection contract consumed across the
 * Jcrop 0.9.12 boundary (issue #7501, parent audit #5627, plan
 * {@code docs/ai-generated/tasks/7501-jcrop-replacement-plan.md}).
 *
 * <p>The control posts the crop selection as JSON in a hidden
 * {@code {param}} field — keys {@code x, y, w, h} plus optional integer
 * {@code resize_w / resize_h} — which the server maps onto
 * {@code ImageBean} x/y/width/height. That key set, the
 * {@code setSelect [x, y, x+w, y+h]} restore semantics, and the
 * manual-input sync through the {@code jcrop_api_controls} registry are the
 * acceptance bar the maintained successor (cropperjs line, see the plan)
 * must preserve: port this file to the new API in the migration slice and
 * keep it green.
 *
 * <p>This slice changes no payload bytes: every assertion below reads the
 * current 0.9.12 payload + first-party glue + XSL descriptor. A migration
 * PR that legitimately swaps the provider updates these assertions to the
 * successor API in the same change (peer:
 * {@link InstallerPayloadVendoredJsAuditTest}).
 */
public class ImageCropSelectionContractLockTest {

  private static Path installDir() {
    List<Path> candidates =
        List.of(
            Path.of(System.getProperty("user.dir"), "src", "main", "resources", "InstallDir"),
            Path.of(
                System.getProperty("user.dir"),
                "modules",
                "perc-toolkit",
                "src",
                "main",
                "resources",
                "InstallDir"));
    for (Path candidate : candidates) {
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
    }
    fail("InstallDir payload not found under user.dir=" + System.getProperty("user.dir"));
    throw new IllegalStateException("unreachable");
  }

  private static String readPayloadFile(Path file) throws IOException {
    return Files.readString(file, StandardCharsets.UTF_8);
  }

  @Test
  public void providerExposesConsumedSelectionApi() throws IOException {
    Path root = installDir();
    String jcrop = readPayloadFile(root.resolve("rx_resources/js/jquery.Jcrop.min.js"));

    // Banner pin: the exact EOL build this plan replaces.
    assertTrue(jcrop.contains("v0.9.12"), "Jcrop payload must still identify v0.9.12");
    assertTrue(jcrop.contains("MIT License"), "Jcrop payload must still record the MIT license");

    // The 0.9.x selection API the first-party glue binds (plan §Inventory row 1).
    for (String api : List.of("Jcrop", "setSelect", "onSelect", "onChange")) {
      assertTrue(jcrop.contains(api), "Jcrop payload must expose the 0.9.x " + api + " API");
    }
  }

  @Test
  public void gluePostsFrozenPostbackKeys() throws IOException {
    Path root = installDir();
    String glue = readPayloadFile(root.resolve("rx_resources/js/cropper_custom.js"));

    // Postback shape (plan §Inventory rows 3+6): the hidden {param} field
    // carries JSON.stringify({x, y, w, h[, resize_w, resize_h]}). These keys
    // are the server contract — the successor translates at this boundary.
    for (String key : List.of("x: c.x", "y: c.y", "w: c.w", "h: c.h", "JSON.stringify")) {
      assertTrue(glue.contains(key), "cropper_custom.js postback must still build " + key);
    }
    for (String resize : List.of("resize_w", "resize_h", "parseInt")) {
      assertTrue(
          glue.contains(resize), "cropper_custom.js postback must still handle " + resize);
    }
    for (String suffix : List.of("_x", "_y", "_w", "_h", "_resize_w", "_resize_h")) {
      assertTrue(
          glue.contains(suffix),
          "cropper_custom.js must still address the " + suffix + " crop field");
    }
  }

  @Test
  public void glueRestoresSelectionAndSyncsManualInputs() throws IOException {
    Path root = installDir();
    String glue = readPayloadFile(root.resolve("rx_resources/js/cropper_custom.js"));

    // Restore semantics (plan §Inventory row 2): parsed JSON re-preselects
    // via setSelect corners [x, y, x+w, y+h]; malformed JSON falls back to
    // the no-preselect init instead of throwing.
    assertTrue(
        glue.contains("jcrop_api_controls"), "glue must keep the per-control api registry");
    assertTrue(
        glue.contains("json_values.x + json_values.w")
            && glue.contains("json_values.y + json_values.h"),
        "glue must recompute setSelect corners from x/y/w/h on restore");
    assertTrue(
        glue.contains("catch (e)"),
        "glue must silently fall back when the hidden JSON is malformed");

    // Manual-input sync (plan §Inventory row 4): typing x/y/w/h re-drives
    // the selection through the stored api handle.
    assertTrue(
        glue.contains("jcrop_api_controls[target].setSelect"),
        "glue must sync manual input edits back through the stored api handle");
    assertTrue(
        glue.contains(".image_cropper_inputs input"),
        "glue must keep the manual-input change handler");
  }

  @Test
  public void shadingHookStaysAvailable() throws IOException {
    Path root = installDir();

    // Animated shading (plan §Inventory row 5): Jcrop animates the crop
    // region only when jQuery.fx.step carries backgroundColor (its
    // hasOwnProperty probe); jquery-color@3.0.0 provides it. Cosmetic-only,
    // but the migration must know whether the successor needs the pin.
    String jcrop = readPayloadFile(root.resolve("rx_resources/js/jquery.Jcrop.min.js"));
    assertTrue(
        jcrop.contains("backgroundColor"),
        "Jcrop payload must still probe the backgroundColor shading hook");
    String color = readPayloadFile(root.resolve("rx_resources/js/jquery.color.js"));
    for (String api : List.of("jQuery.Color", "jQuery.fx.step", "backgroundColor")) {
      assertTrue(color.contains(api), "jquery.color.js must still provide " + api);
    }
  }

  @Test
  public void xslDescriptorKeepsContractFieldNames() throws IOException {
    Path root = installDir();
    Path xsl = root.resolve("rx_resources/stylesheets/controls/rx_ImageCroppingControl.xsl");
    assertTrue(Files.isRegularFile(xsl), "rx_ImageCroppingControl.xsl must exist in the payload");
    String content = readPayloadFile(xsl);

    // Rendered field names (plan §Inventory row 7): the glue selectors and
    // the server form binding both key off these suffixes.
    for (String suffix : List.of("_x", "_y", "_w", "_h", "_resize_w", "_resize_h")) {
      assertTrue(
          content.contains("{@paramName}" + suffix),
          "XSL must still render the " + suffix + " crop field");
    }
    assertTrue(
        content.contains("class=\"image_cropper\""),
        "XSL must still render the image_cropper selection container");
    assertTrue(
        content.contains("class=\"image_cropper_inputs\""),
        "XSL must still render the image_cropper_inputs manual fields");

    // Provider load order: Jcrop + shading + glue descriptors resolve.
    Set<String> locations = new TreeSet<>();
    java.util.regex.Matcher matcher =
        java.util.regex.Pattern.compile("<psxctl:FileLocation>([^<]+)</psxctl:FileLocation>")
            .matcher(content);
    while (matcher.find()) {
      locations.add(matcher.group(1).trim());
    }
    Set<String> expected =
        Stream.of(
                "../rx_resources/js/jquery.Jcrop.min.js",
                "../rx_resources/js/jquery.color.js",
                "../rx_resources/js/cropper_custom.js")
            .collect(Collectors.toCollection(TreeSet::new));
    assertTrue(
        locations.containsAll(expected),
        "XSL must keep loading the crop provider chain; got: " + locations);
  }
}
