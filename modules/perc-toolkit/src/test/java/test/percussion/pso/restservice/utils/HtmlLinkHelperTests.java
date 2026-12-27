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
package test.percussion.pso.restservice.utils;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.pso.restservice.utils.HtmlLinkHelper;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.MalformedURLException;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import javax.xml.parsers.ParserConfigurationException;
import javax.xml.transform.TransformerException;
import org.junit.jupiter.api.Test;
import org.xml.sax.SAXException;

public class HtmlLinkHelperTests {

  @Test
  public void testConvertToAbsoluteLink1() throws URISyntaxException, MalformedURLException {

    String test = HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "image1.jpg");
    assertEquals("http://www.somedomain.com/image1.jpg", test);
  }

  @Test
  public void testDotRelative() throws MalformedURLException, URISyntaxException {

    String test =
        HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "./image1.jpg");
    assertEquals("http://www.somedomain.com/image1.jpg", test);
  }

  @Test
  public void testRootAbsoluteFile() throws MalformedURLException, URISyntaxException {

    String test = HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "/image1.jpg");
    assertEquals("http://www.somedomain.com/image1.jpg", test);
  }

  @Test
  public void testRelativeDir() throws MalformedURLException, URISyntaxException {

    String test = HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "images");
    assertEquals("http://www.somedomain.com/images", test);
  }

  @Test
  public void testRelativeDirTrailingSlash() throws MalformedURLException, URISyntaxException {

    String test = HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "images/");
    assertEquals("http://www.somedomain.com/images/", test);
  }

  @Test
  public void testRelativeDirTrailingSlashFile() throws MalformedURLException, URISyntaxException {

    String test =
        HtmlLinkHelper.convertToAbsoluteLink("http://www.somedomain.com/", "images/file1.docx");
    assertEquals("http://www.somedomain.com/images/file1.docx", test);
  }

  @Test
  public void testRelativeDirTrailingSlashFileBookmark()
      throws MalformedURLException, URISyntaxException {

    String test =
        HtmlLinkHelper.convertToAbsoluteLink(
            "http://www.somedomain.com/", "images/file1.html#234.78");
    assertEquals("http://www.somedomain.com/images/file1.html#234.78", test);
  }

  @Test
  public void testGetBaseLink() throws URISyntaxException, MalformedURLException {

    String test =
        HtmlLinkHelper.getBaseLink("http://www.somewhere.gov/news/about.html?month=03&year=2011");

    assertEquals("http://www.somewhere.gov/", test);
  }

  @Test
  public void testBaseWithPort() throws MalformedURLException, URISyntaxException {
    String test =
        HtmlLinkHelper.getBaseLink(
            "http://www.somewhere.gov:8793/news/about.html?month=03&year=2011");

    assertEquals("http://www.somewhere.gov:8793/", test);
  }

  @Test
  public void testFixLinksRandom()
      throws IOException,
          TransformerException,
          ParserConfigurationException,
          SAXException,
          URISyntaxException {

    // The former assertion expected the document to be unchanged, but the fixture
    // contains relative links (index.php, images/...) that convertLinksToAbsolute
    // is defined to absolutize (a/img/script/link), and Jsoup re-serializes the
    // document. The corrected expectation asserts that conversion actually happens.
    InputStream is = this.getClass().getResourceAsStream("randomcar.html");
    assertNotNull(is, "randomcar.html test fixture must be on the test classpath");

    String original;
    try (Reader reader =
        new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
      StringBuilder builder = new StringBuilder();
      char[] buffer = new char[8192];
      int read;
      while ((read = reader.read(buffer, 0, buffer.length)) > 0) {
        builder.append(buffer, 0, read);
      }
      original = builder.toString();
    }

    String n =
        HtmlLinkHelper.convertLinksToAbsolute(
            "https://www.percussion.com/randomcar.html", original);

    assertNotEquals(original, n);
    // Relative hrefs/srcs are resolved against https://www.percussion.com/
    assertTrue(n.contains("https://www.percussion.com/index.php"), n);
    assertTrue(n.contains("https://www.percussion.com/images/top_left_corner.jpg"), n);
    assertFalse(n.contains("href=\"index.php\""), n);
    assertFalse(n.contains("src=\"images/top_left_corner.jpg\""), n);
    // Already-absolute links are preserved.
    assertTrue(
        n.contains("http://ucn.dealernet.com.au/stocklist.php?clientno=6163"), n);
  }
}
