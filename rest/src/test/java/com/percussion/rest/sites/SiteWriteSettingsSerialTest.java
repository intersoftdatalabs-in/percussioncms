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

package com.percussion.rest.sites;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the writable injection/protocol fields added to {@link Site} (#9407, parent
 * #1690): {@code overrideSystemJQuery}, {@code overrideSystemJQueryUI},
 * {@code siteAdditionalHeadContent}, {@code siteAfterBodyOpenContent},
 * {@code siteBeforeBodyCloseContent}, {@code siteProtocol}, {@code defaultDocument}, and
 * {@code defaultFileExtention}. Presence marker accessors must stay off the wire, and an
 * explicit {@code false}/value must be distinguishable from an omitted property.
 */
@Tag("UnitTest")
public class SiteWriteSettingsSerialTest {

  private final ObjectMapper mapper = new JacksonContextResolver().getContext(Site.class);

  @Test
  public void siteSerializesInjectionAndProtocolSettings() {
    Site site = new Site();
    site.setName("NightlySite");
    site.setOverrideSystemJQuery(true);
    site.setOverrideSystemJQueryUI(true);
    site.setSiteAdditionalHeadContent("<meta name=\"head\">");
    site.setSiteAfterBodyOpenContent("<div id=\"open\">");
    site.setSiteBeforeBodyCloseContent("<div id=\"close\">");
    site.setSiteProtocol("http");
    site.setDefaultDocument("home.html");
    site.setDefaultFileExtention("htm");

    String json = mapper.writeValueAsString(site);

    for (String prop :
        new String[] {
          "overrideSystemJQuery",
          "overrideSystemJQueryUI",
          "siteAdditionalHeadContent",
          "siteAfterBodyOpenContent",
          "siteBeforeBodyCloseContent",
          "siteProtocol",
          "defaultDocument",
          "defaultFileExtention"
        }) {
      assertTrue(json.contains("\"" + prop + "\""), prop + " missing from " + json);
    }
    for (String internal :
        new String[] {
          "overrideSystemJQuerySpecified",
          "overrideSystemJQueryUISpecified",
          "siteProtocolSpecified",
          "defaultDocumentSpecified",
          "defaultFileExtentionSpecified"
        }) {
      assertFalse(json.contains(internal), internal + " leaked into wire JSON: " + json);
    }
  }

  @Test
  public void omittedSettingsStayUnspecifiedAfterParse() {
    Site site = SiteJsonReader.parse("{\"Site\":{\"name\":\"NightlySite\"}}");

    assertEquals("NightlySite", site.getName());
    assertFalse(site.isOverrideSystemJQuerySpecified());
    assertFalse(site.isOverrideSystemJQueryUISpecified());
    assertFalse(site.isSiteProtocolSpecified());
    assertFalse(site.isDefaultDocumentSpecified());
    assertFalse(site.isDefaultFileExtentionSpecified());
  }

  @Test
  public void explicitSettingsAreSpecifiedAfterParse() {
    Site site =
        SiteJsonReader.parse(
            "{\"Site\":{\"name\":\"NightlySite\",\"overrideSystemJQuery\":false,"
                + "\"overrideSystemJQueryUI\":true,\"siteProtocol\":\"http\","
                + "\"defaultDocument\":\"home.html\",\"defaultFileExtention\":\"\","
                + "\"siteAfterBodyOpenContent\":\"<div>\"}}");

    assertTrue(site.isOverrideSystemJQuerySpecified());
    assertFalse(site.isOverrideSystemJQuery());
    assertTrue(site.isOverrideSystemJQueryUISpecified());
    assertTrue(site.isOverrideSystemJQueryUI());
    assertTrue(site.isSiteProtocolSpecified());
    assertEquals("http", site.getSiteProtocol());
    assertTrue(site.isDefaultDocumentSpecified());
    assertEquals("home.html", site.getDefaultDocument());
    assertTrue(site.isDefaultFileExtentionSpecified());
    assertEquals("", site.getDefaultFileExtention());
    assertEquals("<div>", site.getSiteAfterBodyOpenContent());
  }
}
