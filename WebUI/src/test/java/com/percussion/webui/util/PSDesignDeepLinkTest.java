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
package com.percussion.webui.util;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Behavioral tests for retired editTemplate bridge → SPA Design selection (#8074). */
public class PSDesignDeepLinkTest {

  @Test
  public void parseTemplateIdAllowlistsSpaCharset() {
    assertEquals("551", PSDesignDeepLink.parseTemplateId("551"));
    assertEquals("tmpl-1_x", PSDesignDeepLink.parseTemplateId(" tmpl-1_x "));
    assertNull(PSDesignDeepLink.parseTemplateId(null));
    assertNull(PSDesignDeepLink.parseTemplateId(""));
    assertNull(PSDesignDeepLink.parseTemplateId("null"));
    assertNull(PSDesignDeepLink.parseTemplateId("1;DROP"));
    assertNull(PSDesignDeepLink.parseTemplateId("../../etc"));
    assertNull(PSDesignDeepLink.parseTemplateId("a b"));
  }

  @Test
  public void parseMementoTemplateIdReadsLegacyMemento() {
    assertEquals(
        "551",
        PSDesignDeepLink.parseMementoTemplateId(
            "{\"templateName\":\"Base\",\"templateId\":551,\"pageId\":701,"
                + "\"view\":\"catalog\",\"tabId\":\"perc-tab-layout\"}"));
    assertEquals(
        "tmpl-9",
        PSDesignDeepLink.parseMementoTemplateId("{\"templateId\" : \"tmpl-9\"}"));
    assertNull(PSDesignDeepLink.parseMementoTemplateId(null));
    assertNull(PSDesignDeepLink.parseMementoTemplateId(""));
    assertNull(PSDesignDeepLink.parseMementoTemplateId("{}"));
    assertNull(PSDesignDeepLink.parseMementoTemplateId("{\"pageId\":701}"));
    assertNull(
        PSDesignDeepLink.parseMementoTemplateId("{\"templateId\":\"../../x\"}"));
  }

  @Test
  public void resolvePrefersExplicitParamOverMemento() {
    assertEquals(
        "42",
        PSDesignDeepLink.resolveDesignTemplateId("42", null, "{\"templateId\":551}"));
    assertEquals(
        "77",
        PSDesignDeepLink.resolveDesignTemplateId(null, "77", "{\"templateId\":551}"));
    assertEquals(
        "551",
        PSDesignDeepLink.resolveDesignTemplateId(null, null, "{\"templateId\":551}"));
    assertNull(PSDesignDeepLink.resolveDesignTemplateId(null, null, null));
    assertNull(PSDesignDeepLink.resolveDesignTemplateId(";;", null, "not json"));
  }
}
