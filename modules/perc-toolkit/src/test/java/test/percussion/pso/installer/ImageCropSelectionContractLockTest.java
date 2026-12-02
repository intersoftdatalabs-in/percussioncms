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
 * cropperjs v1 boundary (issue #7575, parent audit #5627, plan
 * {@code docs/ai-generated/tasks/7501-jcrop-replacement-plan.md}).
 *
 * <p>The control posts the crop selection as JSON in a hidden
 * {@code {param}} field — keys {@code x, y, w, h} plus optional integer
 * {@code resize_w / resize_h} — which the server maps onto
 * {@code ImageBean} x/y/width/height. That key set, the
 * {@code setData {x, y, width, height}} restore semantics, and the
 * manual-input sync through the {@code cropper_api_controls} registry are the
 * acceptance bar the migration preserves from the retired Jcrop 0.9.12
 * binding: the width/height -&gt; w/h translation happens at the
 * {@code JSON.stringify} boundary in the glue so the server keys never
 * change.
 *
 * <p>This slice swaps the payload bytes to the maintained successor: every
 * assertion below reads the cropperjs 1.6.2 payload + rewritten first-party
 * glue + updated XSL descriptor. A future provider swap updates these
 * assertions to the new API in the same change (peer:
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
    String cropper = readPayloadFile(root.resolve("rx_resources/js/cropper.min.js"));

    // Pin: the maintained successor this migration lands on.
    assertTrue(cropper.contains("Cropper.js v1.6.2"), "cropper payload must still identify v1.6.2");
    assertTrue(
        cropper.contains("Released under the MIT license"),
        "cropper payload must still record the MIT license");

    // The v1 selection API the first-party glue binds (plan §Inventory row 1):
    // global Cropper construction, crop-event detail, getData/setData, and
    // the destroy release path.
    for (String api : List.of("Cropper", "setData", "getData", "destroy")) {
      assertTrue(cropper.contains(api), "cropper payload must expose the v1 " + api + " API");
    }
  }

  @Test
  public void gluePostsFrozenPostbackKeys() throws IOException {
    Path root = installDir();
    String glue = readPayloadFile(root.resolve("rx_resources/js/cropper_custom.js"));

    // Postback shape (plan §Inventory rows 3+6): the hidden {param} field
    // carries JSON.stringify({x, y, w, h[, resize_w, resize_h]}). These keys
    // are the server contract — the successor's native width/height shape is
    // translated at this boundary.
    for (String key : List.of("JSON.stringify", "\"resize_w\"", "\"resize_h\"")) {
      assertTrue(glue.contains(key), "cropper_custom.js postback must still build " + key);
    }
    for (String key : List.of("data.width", "data.height", "Math.round(data.x + width)")) {
      assertTrue(
          glue.contains(key),
          "cropper_custom.js must translate the cropper width/height detail to " + key);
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
    // via setData {x, y, width, height} in the ready callback; malformed
    // JSON falls back to the empty-crop init instead of throwing.
    assertTrue(
        glue.contains("cropper_api_controls"), "glue must keep the per-control api registry");
    assertTrue(
        glue.contains("new Cropper("), "glue must construct the successor Cropper (row 1)");
    assertTrue(
        glue.contains("viewMode: 1"),
        "glue must bound the selection to the source image (getSubimage parity)");
    assertTrue(
        glue.contains("readyFired"),
        "glue must suppress the init auto-crop postback on an empty control (no-preselect parity)");
    assertTrue(
        glue.contains("width: json_values.w") && glue.contains("height: json_values.h"),
        "glue must map the stored w/h to setData width/height on restore");
    assertTrue(
        glue.contains("catch (e)"),
        "glue must silently fall back when the hidden JSON is malformed");

    // Manual-input sync (plan §Inventory row 4): typing x/y/w/h re-drives
    // the selection through the stored api handle.
    assertTrue(
        glue.contains("cropper_api_controls[target].setData"),
        "glue must sync manual input edits back through the stored api handle");
    assertTrue(
        glue.contains(".image_cropper_inputs input"),
        "glue must keep the manual-input change handler");
  }

  @Test
  public void glueKeepsEmptyControlEmptyAcrossRedraw() throws IOException {
    Path root = installDir();
    String glue = readPayloadFile(root.resolve("rx_resources/js/cropper_custom.js"));

    // Issue #7598: an empty control must not acquire a crop on a responsive
    // redraw. After ready, a resize re-renders the canvas and Cropper emits
    // another crop event for the default rectangle, which the readyFired
    // guard no longer covers. Empty controls therefore start with no crop
    // box (autoCrop off — Jcrop no-preselect parity) and post only after an
    // explicit selection tracked in cropper_selection_active: a restored
    // value, a user drag (cropstart), or an accepted manual edit
    // (activate_cropper shows the box first, because setData is a no-op
    // until the box exists).
    assertTrue(
        glue.contains("autoCrop"),
        "glue must disable the initial crop box on empty controls (#7598)");
    assertTrue(
        glue.contains("cropstart"),
        "glue must treat a user drag as the explicit selection (#7598)");
    assertTrue(
        glue.contains("cropper_selection_active"),
        "glue must gate crop-event postback on an explicit selection (#7598)");
    assertTrue(
        glue.contains("activate_cropper"),
        "glue must explicitly activate cropping when manual input is accepted (#7598)");
    assertTrue(
        glue.contains("e.detail.width > 0"),
        "glue must ignore the empty rectangle of a selection-less gesture (#7598)");
  }

  @Test
  public void shadingComesFromSuccessorCss() throws IOException {
    Path root = installDir();

    // Shading (plan §Inventory row 5): cropperjs draws its own crop-region
    // shading via its CSS (.cropper-modal/.cropper-face) — the animated
    // jquery-color hook the Jcrop binding probed is no longer on this path.
    // jquery-color stays pinned in the payload for the other editor shading
    // flows that load it (see InstallerPayloadVendoredJsAuditTest), but the
    // crop UI no longer depends on it.
    String css = readPayloadFile(root.resolve("rx_resources/css/cropper.min.css"));
    assertTrue(
        css.contains("Cropper.js v1.6.2"), "cropper CSS payload must still identify v1.6.2");
    for (String selector : List.of(".cropper-modal", ".cropper-face", ".cropper-view-box")) {
      assertTrue(
          css.contains(selector), "cropper CSS payload must still provide " + selector);
    }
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

    // Provider load order: cropper + shading CSS + jquery-color + glue
    // descriptors resolve; the EOL Jcrop entries are gone.
    Set<String> locations = new TreeSet<>();
    java.util.regex.Matcher matcher =
        java.util.regex.Pattern.compile("<psxctl:FileLocation>([^<]+)</psxctl:FileLocation>")
            .matcher(content);
    while (matcher.find()) {
      locations.add(matcher.group(1).trim());
    }
    Set<String> expected =
        Stream.of(
                "../rx_resources/js/cropper.min.js",
                "../rx_resources/css/cropper.min.css",
                "../rx_resources/js/jquery.color.js",
                "../rx_resources/js/cropper_custom.js")
            .collect(Collectors.toCollection(TreeSet::new));
    assertTrue(
        locations.containsAll(expected),
        "XSL must keep loading the crop provider chain; got: " + locations);
    assertTrue(
        locations.stream().noneMatch(l -> l.contains("Crop")),
        "XSL must no longer reference the retired Jcrop payload; got: " + locations);
  }
}
