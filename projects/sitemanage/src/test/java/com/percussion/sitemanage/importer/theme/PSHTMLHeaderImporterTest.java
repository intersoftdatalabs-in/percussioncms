// REFACTORED: CP-JAVA11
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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.sitemanage.importer.theme;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.importer.IPSSiteImportLogger;
import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import com.percussion.sitemanage.importer.PSSiteImportLogger;
import java.nio.file.Path;
import org.apache.commons.lang3.StringUtils;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Hermetic unit tests for {@link PSHTMLHeaderImporter} (issue #9200).
 *
 * <p>The previous version of this test was disabled with "Uses P.com": its fixture document was an
 * empty shell, while its assertions expected the links, scripts, images, and flash files of a
 * live fetch from {@code www.percussion.com}. This rewrite builds the same kinds of elements into
 * a local HTML fixture parsed with a fixed base URI, uses a JUnit {@code @TempDir} as the theme
 * root instead of a hard-coded Windows install path, and asserts the same conversion rules: same
 * site CSS/scripts become theme links, external resources stay absolute, and images/flash files
 * move under the CMS assets import folder. No network access is required.
 */
class PSHTMLHeaderImporterTest {

  private static final String SITE_URL = "http://www.percussion.com";
  private static final String SITE_NAME = "www.percussion.com";
  private static final String THEME_NAME = "www.percussion.com";
  private static final String THEME_PATH = "/web_resources/themes/" + THEME_NAME;

  @TempDir Path themeRoot;

  private IPSSiteImportLogger logger;
  private Document sourceDoc;
  private Element docHeader;
  private Element docBody;
  private PSHTMLHeaderImporter headerImporter;

  private static String fixtureHtml() {
    return "<!DOCTYPE html><html><head>"
        + "<link rel=\"stylesheet\" href=\"/Rhythmyx/web_resources/cm/css/perc_decoration.css\">"
        + "<link rel=\"stylesheet\" href=\"perc_theme.css\">"
        + "<link rel=\"stylesheet\" href=\"http://www.percussion.com/css/0.1/screen/common/masthead.css\">"
        + "<link rel=\"stylesheet\" href=\"http://www.functravel.com/css/0.1/screen/common/masthead.css\">"
        + "<link rel=\"shortcut icon\" href=\"/favicon.ico\">"
        + "<link rel=\"stylesheet\" href=\"http://cache.boston.com/universal/newsprojects/widgets/slider/slider.css\">"
        + "<style>.h { background: url(images/ui-bg_highlight-soft_100_eeeeee_1x100.png); }</style>"
        + "<script src=\"/Rhythmyx/web_resources/cm/jslib/jquery.js\"></script>"
        + "<script src=\"http://www.percussion.com/js/scriptaculous.js\"></script>"
        + "<script src=\"http://www.functravel.com/js/utils/myscript.js\"></script>"
        + "</head><body>"
        + "<style>.b { background: url(images/grad.gif); }</style>"
        + "<div style=\"background: url(images/grad3.gif)\"></div>"
        + "<img src=\"/homepage/2011/047.jpg\">"
        + "<img src=\"http://www.percussion.com/homepage/giveToCentral.gif\">"
        + "<img src=\"http://img.centralcollege.info/homepage/2011/049.jpg\">"
        + "<img src=\"images/menu/goteal.gif\">"
        + "<object data=\"images/media/your_flash_file.swf\">"
        + "<param name=\"movie\" value=\"images/media/your_flash_file.swf\">"
        + "<embed src=\"images/media/your_flash_file.swf\">"
        + "</object>"
        + "<object data=\"flash_slider/slider.swf\">"
        + "<param name=\"movie\" value=\"flash_slider/slider.swf\">"
        + "<embed src=\"flash_slider/slider.swf\">"
        + "</object>"
        + "<script src=\"/templates/percussion/js/jquery.hoverIntent.minified.js\"></script>"
        + "</body></html>";
  }

  @BeforeEach
  void setup() {
    logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    sourceDoc = Jsoup.parse(fixtureHtml(), SITE_URL);
    docHeader = sourceDoc.head();
    docBody = sourceDoc.body();
    headerImporter =
        new PSHTMLHeaderImporter(
            sourceDoc, SITE_URL, SITE_NAME, themeRoot.toString(), THEME_PATH, logger);
  }

  @Test
  void testGetLinks() {
    var originalLinks = docHeader.select("link");
    assertEquals("/Rhythmyx/web_resources/cm/css/perc_decoration.css", originalLinks.get(0).attr("href"));
    assertEquals("perc_theme.css", originalLinks.get(1).attr("href"));
    assertEquals(
        "http://www.percussion.com/css/0.1/screen/common/masthead.css",
        originalLinks.get(2).attr("href"));
    assertEquals(
        "http://www.functravel.com/css/0.1/screen/common/masthead.css",
        originalLinks.get(3).attr("href"));

    var linkPaths = headerImporter.getLinkPaths();

    assertNotNull(linkPaths);
    assertEquals(6, linkPaths.size());
    // Same-site stylesheet becomes a theme link; its filesystem path stays under the theme root.
    assertTrue(
        Path.of(linkPaths.get("http://www.percussion.com/Rhythmyx/web_resources/cm/css/perc_decoration.css"))
            .endsWith(
                Path.of(
                    "import",
                    "www.percussion.com",
                    "Rhythmyx",
                    "web_resources",
                    "cm",
                    "css",
                    "perc_decoration.css")));

    var links = docHeader.select("link");
    assertEquals(
        THEME_PATH + "/import/www.percussion.com/Rhythmyx/web_resources/cm/css/perc_decoration.css",
        links.get(0).attr("href"));
    assertEquals(THEME_PATH + "/import/www.percussion.com/perc_theme.css", links.get(1).attr("href"));
    assertEquals(
        THEME_PATH + "/import/www.percussion.com/css/0.1/screen/common/masthead.css",
        links.get(2).attr("href"));
    // External stylesheets are left absolute and unchanged.
    assertEquals(
        "http://www.functravel.com/css/0.1/screen/common/masthead.css", links.get(3).attr("href"));
    assertEquals(THEME_PATH + "/import/www.percussion.com/favicon.ico", links.get(4).attr("href"));
    assertEquals(
        "http://cache.boston.com/universal/newsprojects/widgets/slider/slider.css",
        links.get(5).attr("href"));
  }

  @Test
  void testGetScripts() {
    assertTrue(docHeader.toString().contains("http://www.functravel.com/js/utils/myscript.js"));
    assertEquals("/Rhythmyx/web_resources/cm/jslib/jquery.js", docHeader.select("script").get(0).attr("src"));
    assertEquals(
        "/templates/percussion/js/jquery.hoverIntent.minified.js",
        docBody.select("script").get(0).attr("src"));

    var scriptPaths = headerImporter.getScriptPaths();

    assertNotNull(scriptPaths);
    assertEquals(4, scriptPaths.size());

    var headerScripts = docHeader.select("script");
    assertEquals(
        THEME_PATH + "/import/www.percussion.com/Rhythmyx/web_resources/cm/jslib/jquery.js",
        headerScripts.get(0).attr("src"));
    assertEquals(
        THEME_PATH + "/import/www.percussion.com/js/scriptaculous.js",
        headerScripts.get(1).attr("src"));
    // External scripts stay absolute.
    assertEquals("http://www.functravel.com/js/utils/myscript.js", headerScripts.get(2).attr("src"));

    var bodyScripts = docBody.select("script");
    assertEquals(
        THEME_PATH + "/import/www.percussion.com/templates/percussion/js/jquery.hoverIntent.minified.js",
        bodyScripts.get(0).attr("src"));
  }

  @Test
  void testProcessInlineImages() {
    var inlineImages = headerImporter.processInlineStyles();

    assertNotNull(inlineImages);
    assertFalse(inlineImages.isEmpty());
    assertEquals(3, inlineImages.size());

    assertTrue(
        inlineImages.containsKey(
            "http://www.percussion.com/images/ui-bg_highlight-soft_100_eeeeee_1x100.png"));
    assertTrue(inlineImages.containsKey("http://www.percussion.com/images/grad.gif"));
    assertTrue(inlineImages.containsKey("http://www.percussion.com/images/grad3.gif"));
    assertTrue(
        Path.of(
                inlineImages.get(
                    "http://www.percussion.com/images/ui-bg_highlight-soft_100_eeeeee_1x100.png"))
            .endsWith(
                Path.of(
                    "import",
                    "www.percussion.com",
                    "images",
                    "ui-bg_highlight-soft_100_eeeeee_1x100.png")));

    assertTrue(
        StringUtils.contains(
            docHeader.toString(),
            THEME_PATH
                + "/import/www.percussion.com/images/ui-bg_highlight-soft_100_eeeeee_1x100.png"));
    assertTrue(
        StringUtils.contains(
            docBody.toString(),
            THEME_PATH + "/import/www.percussion.com/images/grad.gif"));
    assertTrue(
        StringUtils.contains(
            docBody.toString(),
            THEME_PATH + "/import/www.percussion.com/images/grad3.gif"));
  }

  @Test
  void testProcessHeaderAndBodyImages() {
    var imgElements = docBody.getElementsByTag("img");
    assertEquals(4, imgElements.size());
    assertEquals("/homepage/2011/047.jpg", imgElements.get(0).attr("src"));
    assertEquals(
        "http://www.percussion.com/homepage/giveToCentral.gif", imgElements.get(1).attr("src"));
    assertEquals(
        "http://img.centralcollege.info/homepage/2011/049.jpg", imgElements.get(2).attr("src"));

    var bodyImages = headerImporter.processHeaderAndBodyImages();

    assertNotNull(bodyImages);
    assertEquals(4, bodyImages.size());
    assertTrue(bodyImages.containsKey("http://www.percussion.com/homepage/2011/047.jpg"));
    assertFalse(bodyImages.containsKey("http://www.percussion.com/homepage/studentProfiles/2011/KatieTokle.jpg"));
    assertEquals(
        "/Assets/uploads/www.percussion.com/import/www.percussion.com/homepage/2011/047.jpg",
        bodyImages.get("http://www.percussion.com/homepage/2011/047.jpg"));
    assertEquals(
        "/Assets/uploads/www.percussion.com/import/www.percussion.com/images/menu/goteal.gif",
        bodyImages.get("http://www.percussion.com/images/menu/goteal.gif"));
    assertEquals(
        "/Assets/uploads/www.percussion.com/import/img.centralcollege.info/homepage/2011/049.jpg",
        bodyImages.get("http://img.centralcollege.info/homepage/2011/049.jpg"));

    assertTrue(
        StringUtils.contains(
            docBody.toString(),
            "/Assets/uploads/www.percussion.com/import/www.percussion.com/images/menu/goteal.gif"));
    assertTrue(
        StringUtils.contains(
            docBody.toString(),
            "/Assets/uploads/www.percussion.com/import/www.percussion.com/homepage/2011/047.jpg"));
  }

  @Test
  void testGetFlashFiles() {
    var originalFlashFiles = docBody.select("embed");
    assertEquals("images/media/your_flash_file.swf", originalFlashFiles.get(0).attr("src"));

    var flashPaths = headerImporter.processFlashFiles(THEME_NAME);

    assertNotNull(flashPaths);
    assertFalse(flashPaths.isEmpty());
    assertEquals(2, flashPaths.size());

    var objectFlash = docBody.select("object");
    var bodyFlashFiles = docBody.select("embed");
    var movieFlashFiles = docBody.select("param[name=movie]");

    String expectedFirst =
        "/Assets/uploads/www.percussion.com/import/www.percussion.com/images/media/your_flash_file.swf";
    assertEquals(expectedFirst, bodyFlashFiles.get(0).attr("src"));
    assertEquals(expectedFirst, movieFlashFiles.get(0).attr("value"));
    assertEquals(expectedFirst, objectFlash.get(0).attr("data"));

    String expectedSecond =
        "/Assets/uploads/www.percussion.com/import/www.percussion.com/flash_slider/slider.swf";
    assertEquals(expectedSecond, bodyFlashFiles.get(1).attr("src"));
    assertEquals(expectedSecond, movieFlashFiles.get(1).attr("value"));
    assertEquals(expectedSecond, objectFlash.get(1).attr("data"));
  }
}
