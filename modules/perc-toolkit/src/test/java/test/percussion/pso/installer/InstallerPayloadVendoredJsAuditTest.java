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

import static org.junit.jupiter.api.Assertions.assertEquals;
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
 * Pins the installer-payload JavaScript inventory audited under issue #6069
 * (parent audit #5627).
 *
 * <p>The {@code InstallDir} tree under
 * {@code modules/perc-toolkit/src/main/resources} is assembled verbatim into
 * the CMS distribution by {@code perc-distribution-tree}, so any third-party
 * {@code .js} checked in here ships to customers invisible to {@code npm
 * audit} and Dependabot. The #6069 audit found 8 files — 5 third-party, 3
 * first-party PSO glue — with migration follow-ons #6273 (image-crop cluster:
 * Jcrop + jquery-color) and #6274 (editor legacy cluster: Interface Elements +
 * jquery-form).
 *
 * <p>Slice-2 re-sweep (#7166, 2026-11-27): inventory re-verified live on the
 * tip - still exactly the 6 files pinned below (the two dead-upstream
 * Interface Elements libraries stayed deleted), zero additional
 * {@code .min.js}, zero CDN {@code <script src>} loads anywhere in the
 * payload (see {@link InstallerPayloadCdnGuardTest}), zero {@code .js} in
 * {@code perc-distribution-tree} (non-target), and all four audit issues
 * closed (#6069, #6071, #6273, #6274). No new migration issue: every
 * third-party row below is already npm-tracked via
 * {@code modules/perc-toolkit/package.json} with a committed
 * {@code package-lock.json} for Dependabot.
 *
 * <p>Slice 5B re-sweep (#7376, 2026-11-27): inventory re-verified live on
 * tip {@code ad5d50380f} - still exactly the 6 files pinned below, zero
 * additional {@code .min.js}, zero CDN {@code <script src>} loads in the
 * payload (see {@link InstallerPayloadCdnGuardTest}), zero {@code .js} in
 * {@code perc-distribution-tree} (non-target, owned by slice 5C #7377),
 * and zero in-scope-tree changes since the slice-2 base {@code ddafe888b8}.
 * No new migration issue: every third-party row below stays npm-tracked.
 *
 * <p>Slice 3 (issue #7575, parent audit #5627) executes the replacement
 * planned in #7501 ({@code docs/ai-generated/tasks/7501-jcrop-replacement-plan.md},
 * cropperjs v1 line wins the slice-2 spike over v2): the EOL Jcrop 0.9.12
 * payload ({@code jquery.Jcrop.min.js} + CSS + {@code Jcrop.gif}) is deleted
 * and {@code cropperjs@1.6.2} ships instead ({@code cropper.min.js} +
 * {@code cropper.min.css}, Dependabot-visible via {@code package.json}).
 * The crop-selection contract stays locked behaviorally in
 * {@link ImageCropSelectionContractLockTest} (postback keys, restore
 * semantics, manual-input sync, successor shading, XSL field names).
 * No keep-pinned-forever decision is recorded; this migration removes the
 * dead-upstream pin outright.
 *
 * <p>Inventory (path relative to InstallDir | version | license | consumer):
 * <ul>
 * <li>{@code rx_resources/js/cropper.min.js} - v1.6.2, MIT (Chen Fengyuan) -
 *     image-crop control UI via {@code rx_ImageCroppingControl.xsl};
 *     npm-pinned ({@code cropperjs@1.6.2}) with a Percussion provenance
 *     banner, refreshed via {@code npm run sync} (#7575, plan #7501).</li>
 * <li>{@code rx_resources/css/cropper.min.css} - v1.6.2, MIT - crop-region
 *     shading for the cropper UI (own modal/face selectors, no jquery-color
 *     dependency); npm-synced from {@code cropperjs@1.6.2} (#7575).</li>
 * <li>{@code rx_resources/js/jquery.color.js} - v3.0.0, MIT (OpenJS) -
 *     color-animation step hooks for the editor shading flows that load it;
 *     npm-synced from {@code jquery-color@3.0.0} via {@code npm run sync}
 *     (#6273). The crop UI shades itself via {@code cropper.min.css} since
 *     #7575 and no longer depends on this pin — it stays for the other
 *     flows (verified: no other consumer to drop blindly).</li>
 * <li>{@code rx_resources/addins/psoimageeditor/js/form.js} - v4.5.0,
 *     LGPL-2.1+ OR MIT, MIT option taken (Kevin Morris / M. Alsup) - async
 *     submit path of the editor glue ({@code ajaxSubmit}); npm-synced from
 *     {@code jquery-form@4.5.0} (#6274).</li>
 * <li>{@code rx_resources/js/cropper_custom.js} - first-party Percussion glue -
 *     drives the cropperjs v1 selection contract and posts x/y/w/h JSON
 *     back (width/height translated at the stringify boundary, #7575).</li>
 * <li>{@code rx_resources/addins/psoimageeditor/js/image_editor_general.js} -
 *     first-party PSO glue - crop-box interaction on jQuery UI
 *     resizable + draggable (npm {@code jquery-ui}, #5660) since #6274.</li>
 * <li>{@code rx_resources/addins/psoimageeditor/js/psoimageeditor.js} -
 *     first-party PSO glue - dirty-flag / close-confirm helpers.</li>
 * </ul>
 *
 * <p>#6274 disposition (this test): the Interface Elements libraries
 * ({@code iutil.js}/{@code iresizable.js}, upstream dead since 2006, no npm
 * artifact) are deleted and the first-party glue ({@code
 * image_editor_general.js}) drives the crop box through jQuery UI
 * resizable + draggable (npm {@code jquery-ui}, already tracked in WebUI per
 * #5660) instead; {@code form.js} is byte-synced from npm {@code
 * jquery-form@4.5.0} via {@code npm run sync} so Dependabot sees the pin.
 * Nothing in the payload may reference the retired {@code jQuery.iUtil} /
 * {@code jQuery.iResize} globals anymore.
 *
 * <p>This test fails when a {@code .js} file is added to or removed from the
 * payload, or when a pinned version banner changes, so the inventory can only
 * drift together with an audit update. A migration PR that legitimately
 * removes a vendored copy must update {@link #EXPECTED_JS_FILES} and the
 * banner pins in the same change.
 */
public class InstallerPayloadVendoredJsAuditTest {

  /** Third-party .js shipped in the installer payload (paths relative to InstallDir).
   * Image-crop cluster migrated to cropperjs in #7575 (Jcrop 0.9.12 payload
   * deleted; cropper 1.6.2 npm-synced with provenance banner); editor-legacy
   * cluster retired in #6274 (Interface Elements deleted with no npm
   * successor; jquery-form npm-synced to 4.5.0). */
  private static final Set<String> EXPECTED_THIRD_PARTY_JS =
      Set.of(
          "rx_resources/js/cropper.min.js",
          "rx_resources/js/jquery.color.js",
          "rx_resources/addins/psoimageeditor/js/form.js");

  /** First-party PSO glue in the payload — recorded so additions stand out, not migrated. */
  private static final Set<String> EXPECTED_FIRST_PARTY_JS =
      Set.of(
          "rx_resources/js/cropper_custom.js",
          "rx_resources/addins/psoimageeditor/js/image_editor_general.js",
          "rx_resources/addins/psoimageeditor/js/psoimageeditor.js");

  private static final Set<String> EXPECTED_JS_FILES =
      Stream.concat(EXPECTED_THIRD_PARTY_JS.stream(), EXPECTED_FIRST_PARTY_JS.stream())
          .collect(Collectors.toUnmodifiableSet());

  /** The only minified bundle the audit allows; any other *.min.js is a new vendored lib. */
  private static final String ALLOWED_MINIFIED_BUNDLE = "rx_resources/js/cropper.min.js";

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

  private static Set<String> collectPayloadJs(Path root) throws IOException {
    Set<String> found = new TreeSet<>();
    try (Stream<Path> walk = Files.walk(root)) {
      walk.filter(Files::isRegularFile)
          .filter(p -> p.getFileName().toString().endsWith(".js"))
          .map(root::relativize)
          .map(p -> p.toString().replace(java.io.File.separatorChar, '/'))
          .forEach(found::add);
    }
    return found;
  }

  private static String readPayloadFile(Path file) throws IOException {
    return Files.readString(file, StandardCharsets.UTF_8);
  }

  @Test
  public void payloadJsInventoryMatchesAudit6069() throws IOException {
    Path root = installDir();
    Set<String> actual = collectPayloadJs(root);
    assertEquals(
        new TreeSet<>(EXPECTED_JS_FILES),
        actual,
        "Installer-payload .js inventory drifted from the #6069 audit. "
            + "New third-party .js must go through audit #5627 (migration issue + npm tracking); "
            + "legitimate migrations (#6273/#6274) update EXPECTED_JS_FILES in the same PR.");
  }

  @Test
  public void thirdPartyVersionBannersArePinned() throws IOException {
    Path root = installDir();

    String cropper = readPayloadFile(root.resolve("rx_resources/js/cropper.min.js"));
    assertTrue(cropper.contains("Cropper.js v1.6.2"), "cropper banner must identify v1.6.2 (#7575)");
    assertTrue(
        cropper.contains("Released under the MIT license"),
        "cropper banner must still record the MIT grant");
    assertTrue(
        cropper.contains("cropperjs@1.6.2"),
        "cropper must carry the Percussion npm-provenance banner (#7575)");

    String color = readPayloadFile(root.resolve("rx_resources/js/jquery.color.js"));
    assertTrue(color.contains("v3.0.0"), "jquery.color banner must identify npm v3.0.0 (#6273)");
    assertTrue(
        color.contains("Released under the MIT license"),
        "jquery.color banner must still record the MIT grant");
    assertTrue(
        color.contains("jquery-color@3.0.0"),
        "jquery.color must carry the Percussion npm-provenance banner (#6273)");
    assertTrue(
        !color.contains("v2.0pre"), "jquery.color 2.0pre must be gone after the #6273 upgrade");

    String form = readPayloadFile(root.resolve("rx_resources/addins/psoimageeditor/js/form.js"));
    assertTrue(
        form.contains("version: 4.5.0"), "form.js banner must identify npm jquery-form 4.5.0 (#6274)");
    assertTrue(
        form.contains("jquery-form@4.5.0"),
        "form.js must carry the Percussion npm-provenance banner (#6274)");
    assertTrue(
        form.contains("Dual licensed under the LGPL-2.1+ or MIT licenses"),
        "form.js banner must still record the MIT license option");
    assertTrue(
        form.contains("$.fn.ajaxSubmit"),
        "form.js must still expose the ajaxSubmit submit path used by the editor glue");
    assertTrue(
        !form.contains("jQuery.browser"),
        "npm jquery-form 4.5.0 must not use the removed jQuery.browser API "
            + "the ~2012 vendored copy relied on");
  }

  @Test
  public void interfaceElementsAreRetired() throws IOException {
    Path root = installDir();

    // The dead-upstream Interface copies must be gone from the payload (#6274).
    for (String retired :
        List.of(
            "rx_resources/addins/psoimageeditor/js/iutil.js",
            "rx_resources/addins/psoimageeditor/js/iresizable.js")) {
      assertTrue(
          Files.notExists(root.resolve(retired)),
          retired + " must stay deleted: Interface Elements has no npm artifact (see #6274)");
    }

    // And nothing shipped may bind the retired plugin surface anymore. Block
    // comments are stripped first so the Interface-to-jQuery-UI mapping note
    // in image_editor_general.js documents history without tripping the pin;
    // string literals in these files carry none of the tokens either.
    Set<String> addinJs =
        collectPayloadJs(root).stream()
            .filter(p -> p.startsWith("rx_resources/addins/psoimageeditor/js/"))
            .collect(Collectors.toCollection(TreeSet::new));
    assertTrue(!addinJs.isEmpty(), "psoimageeditor addin JS must still ship");
    for (String rel : addinJs) {
      String code =
          readPayloadFile(root.resolve(rel)).replaceAll("(?s)/\\*.*?\\*/", "");
      for (String token :
          List.of("jQuery.iUtil", "jQuery.iResize", ".Resizable(", "ResizeConstraint")) {
        assertTrue(
            !code.contains(token),
            rel + " must not reference the retired Interface API (" + token + ", see #6274)");
      }
    }
  }

  @Test
  public void editorGlueBindsNpmTrackedApis() throws IOException {
    Path root = installDir();

    // The first-party crop-box glue must drive jQuery UI (npm jquery-ui,
    // already tracked in WebUI per #5660) now that Interface is retired, and
    // the async submit path must survive the jquery-form npm swap.
    String glue =
        readPayloadFile(root.resolve("rx_resources/addins/psoimageeditor/js/image_editor_general.js"));
    for (String api :
        List.of(
            ".resizable(",
            ".draggable(",
            "cropBoxRatio",
            "setCropBoxConstraint",
            "ajaxSubmit")) {
      assertTrue(glue.contains(api), "image_editor_general.js must bind " + api + " (#6274)");
    }
  }

  @Test
  public void noNewMinifiedBundlesBeyondCropper() throws IOException {
    Path root = installDir();
    Set<String> minified =
        collectPayloadJs(root).stream()
            .filter(p -> p.endsWith(".min.js"))
            .collect(Collectors.toCollection(TreeSet::new));
    assertEquals(
        Set.of(ALLOWED_MINIFIED_BUNDLE),
        minified,
        "Only cropper.min.js may ship minified in the installer payload; "
            + "any other *.min.js is an un-audited vendored bundle (see #5627).");
  }

  @Test
  public void packageJsonPinsMatchPayload() throws IOException {
    Path root = installDir();
    // InstallDir is <module>/src/main/resources/InstallDir in both layouts.
    Path moduleDir = root.getParent().getParent().getParent().getParent();
    Path packageJson = moduleDir.resolve("package.json");
    assertTrue(
        Files.isRegularFile(packageJson),
        "modules/perc-toolkit/package.json must exist so Dependabot tracks the payload pins");
    String pins = readPayloadFile(packageJson);
    assertTrue(
        pins.contains("\"cropperjs\": \"1.6.2\""),
        "package.json must pin the cropperjs successor (1.6.2, #7575)");
    assertTrue(
        !pins.contains("jcrop-0.9.12"),
        "package.json must drop the retired Jcrop pin (slice 4, #7575)");
    assertTrue(
        pins.contains("\"jquery-color\": \"3.0.0\""),
        "package.json must pin the jquery-color upgrade (3.0.0)");
    assertTrue(
        pins.contains("\"jquery-form\": \"4.5.0\""),
        "package.json must pin the jquery-form npm swap (4.5.0, #6274)");
    assertTrue(
        Files.isRegularFile(moduleDir.resolve("package-lock.json")),
        "package-lock.json must be committed so Dependabot resolves the pins");
  }

  @Test
  public void imageCropControlRefsResolveToPayload() throws IOException {
    Path root = installDir();
    Path xsl =
        root.resolve("rx_resources/stylesheets/controls/rx_ImageCroppingControl.xsl");
    assertTrue(Files.isRegularFile(xsl), "rx_ImageCroppingControl.xsl must exist in the payload");
    String content = readPayloadFile(xsl);
    Set<String> locations = new TreeSet<>();
    java.util.regex.Matcher matcher =
        java.util.regex.Pattern.compile("<psxctl:FileLocation>([^<]+)</psxctl:FileLocation>")
            .matcher(content);
    while (matcher.find()) {
      locations.add(matcher.group(1).trim());
    }
    assertTrue(
        locations.contains("../rx_resources/js/cropper.min.js"),
        "XSL must keep loading the crop provider; got: " + locations);
    assertTrue(
        locations.contains("../rx_resources/js/jquery.color.js"),
        "XSL must keep loading jquery-color; got: " + locations);
    assertTrue(
        locations.contains("../rx_resources/js/cropper_custom.js"),
        "XSL must keep loading the first-party crop glue; got: " + locations);
    for (String location : locations) {
      if (!location.startsWith("../rx_resources/")) {
        continue;
      }
      // FileLocations are runtime refs relative to the rx_resources web
      // context, not to the XSL file: strip the leading "../" and resolve
      // against the InstallDir payload root.
      Path target = root.resolve(location.substring("../".length())).normalize();
      assertTrue(
          Files.isRegularFile(target),
          "XSL FileLocation must resolve to a shipped payload file: " + location);
    }
  }

  @Test
  public void imageCropRendersCropperAndColorAnimates() throws IOException {
    Path root = installDir();

    // cropperjs v1 selection API consumed by cropper_custom.js (Cropper /
    // setData / getData / crop detail) must survive the npm sync.
    String cropper = readPayloadFile(root.resolve("rx_resources/js/cropper.min.js"));
    for (String api : List.of("Cropper", "setData", "getData")) {
      assertTrue(cropper.contains(api), "cropper payload must expose the v1 " + api + " API");
    }

    // jquery-color 3.0.0 stays pinned for the other editor shading flows
    // that load it (the cropper UI shades itself via cropper.min.css now).
    String color = readPayloadFile(root.resolve("rx_resources/js/jquery.color.js"));
    for (String api :
        List.of("jQuery.Color", "jQuery.fx.step", "backgroundColor", "transition")) {
      assertTrue(color.contains(api), "jquery-color payload must expose " + api);
    }
    // Known cosmetic delta of the 2.0pre -> 3.0.0 upgrade: toRgbaString joins
    // with ", " instead of ",". Valid CSS, tolerated by every color parser in
    // the lib — pinned here so a future bump changing it is a conscious diff.
    assertTrue(
        color.contains("rgba.join( \", \" )") || color.contains("rgba.join(\", \")"),
        "jquery-color 3.0.0 must serialize with spaced joins (known #6273 delta)");

    // First-party glue must still drive the crop-region contract: cropper
    // binding plus the x/y/w/h JSON fields the control posts back.
    String glue = readPayloadFile(root.resolve("rx_resources/js/cropper_custom.js"));
    for (String api : List.of("Cropper", "setData", "_x", "_y", "_w", "_h", "JSON.stringify")) {
      assertTrue(glue.contains(api), "cropper_custom.js glue must still use " + api);
    }
  }
}
