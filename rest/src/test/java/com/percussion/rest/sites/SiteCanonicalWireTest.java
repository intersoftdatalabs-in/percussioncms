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

package com.percussion.rest.sites;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the writable canonical flag on {@link Site} (#9851, parent #1690): the wire
 * property {@code canonical} must serialize and parse, an explicit {@code false} must be
 * distinguishable from an omitted property via {@code isCanonicalSpecified()}, the presence marker
 * must stay off the wire, and {@code isCanonical} is accepted as an input alias.
 */
@Tag("UnitTest")
public class SiteCanonicalWireTest {

  private final ObjectMapper mapper = new JacksonContextResolver().getContext(Site.class);

  @Test
  public void canonicalSerializesOnWireAndMarkerStaysOff() {
    Site site = new Site();
    site.setName("NightlySite");
    site.setCanonical(false);

    String json = mapper.writeValueAsString(site);

    assertTrue(json.contains("\"canonical\":false"), json);
    assertFalse(json.contains("canonicalSpecified"), json);
    assertFalse(json.contains("\"isCanonical\""), json);
  }

  @Test
  public void omittedCanonicalStaysUnspecifiedAfterParse() {
    Site site = SiteJsonReader.parse("{\"Site\":{\"name\":\"NightlySite\"}}");

    assertTrue(site.isCanonical());
    assertFalse(site.isCanonicalSpecified());
  }

  @Test
  public void explicitCanonicalFalseIsSpecifiedAfterParse() {
    Site site =
        SiteJsonReader.parse("{\"Site\":{\"name\":\"NightlySite\",\"canonical\":false}}");

    assertFalse(site.isCanonical());
    assertTrue(site.isCanonicalSpecified());
  }

  @Test
  public void explicitCanonicalTrueIsSpecifiedAfterParse() {
    Site site = SiteJsonReader.parse("{\"Site\":{\"name\":\"NightlySite\",\"canonical\":true}}");

    assertTrue(site.isCanonical());
    assertTrue(site.isCanonicalSpecified());
  }

  @Test
  public void isCanonicalAliasIsAcceptedOnParse() {
    Site site =
        SiteJsonReader.parse("{\"Site\":{\"name\":\"NightlySite\",\"isCanonical\":false}}");

    assertFalse(site.isCanonical());
    assertTrue(site.isCanonicalSpecified());
  }

  @Test
  public void canonicalRoundTripsThroughProductionMapper() {
    Site site = new Site();
    site.setName("NightlySite");
    site.setCanonical(false);

    String json = mapper.writeValueAsString(site);
    Site parsed = mapper.readValue(json, Site.class);

    assertEquals("NightlySite", parsed.getName());
    assertFalse(parsed.isCanonical());
    assertTrue(parsed.isCanonicalSpecified());
  }
}
