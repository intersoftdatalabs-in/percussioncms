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

package com.percussion.rest.extensions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the Developer Extensions parity fields (#9408, parent #1690): {@code
 * restoreRequestParamsOnError} presence marker, {@code resourceLocations}, {@code
 * suppliedResources}, and {@code requiredApplications}. Presence marker accessors must stay off
 * the wire, and an explicit {@code false} must be distinguishable from an omitted property.
 */
@Tag("UnitTest")
public class ExtensionWriteSettingsSerialTest {

  private final ObjectMapper mapper = new JacksonContextResolver().getContext(Extension.class);

  @Test
  public void extensionSerializesResourceListsAndRestoreFlag() {
    Extension ext = new Extension();
    ext.setExtensionName("my_user_ext");
    ext.setRestoreRequestParamsOnError(true);
    ext.setResourceLocations(List.of("file:sys_resources/ext/res.html"));
    ext.setSuppliedResources(List.of("https://example.com/supplied.js"));
    ext.setRequiredApplications(List.of("Java/global/percussion/generic/sys_ToUpperCase"));

    String json = mapper.writeValueAsString(ext);

    for (String prop :
        new String[] {
          "restoreRequestParamsOnError",
          "resourceLocations",
          "suppliedResources",
          "requiredApplications"
        }) {
      assertTrue(json.contains("\"" + prop + "\""), prop + " missing from " + json);
    }
    assertFalse(
        json.contains("restoreRequestParamsOnErrorSpecified"),
        "presence marker leaked into wire JSON: " + json);
  }

  @Test
  public void omittedRestoreFlagStaysUnspecifiedAfterParse() {
    Extension ext =
        mapper.readValue("{\"Extension\":{\"extensionName\":\"my_user_ext\"}}", Extension.class);

    assertEquals("my_user_ext", ext.getExtensionName());
    assertFalse(ext.isRestoreRequestParamsOnErrorSpecified());
    assertFalse(ext.isRestoreRequestParamsOnError());
  }

  @Test
  public void explicitRestoreFlagAndResourceListsAreSpecifiedAfterParse() {
    Extension ext =
        mapper.readValue(
            "{\"Extension\":{\"extensionName\":\"my_user_ext\","
                + "\"restoreRequestParamsOnError\":true,"
                + "\"resourceLocations\":[\"file:sys_resources/ext/res.html\"],"
                + "\"suppliedResources\":[\"https://example.com/supplied.js\"],"
                + "\"requiredApplications\":[\"Java/global/percussion/generic/sys_ToUpperCase\"]}}",
            Extension.class);

    assertTrue(ext.isRestoreRequestParamsOnErrorSpecified());
    assertTrue(ext.isRestoreRequestParamsOnError());
    assertNotNull(ext.getResourceLocations());
    assertEquals(List.of("file:sys_resources/ext/res.html"), ext.getResourceLocations());
    assertNotNull(ext.getSuppliedResources());
    assertEquals(List.of("https://example.com/supplied.js"), ext.getSuppliedResources());
    assertNotNull(ext.getRequiredApplications());
    assertEquals(
        List.of("Java/global/percussion/generic/sys_ToUpperCase"),
        ext.getRequiredApplications());
  }

  @Test
  public void explicitFalseRestoreFlagIsSpecifiedAfterParse() {
    Extension ext =
        mapper.readValue(
            "{\"Extension\":{\"extensionName\":\"my_user_ext\","
                + "\"restoreRequestParamsOnError\":false,\"resourceLocations\":[\"\"]}}",
            Extension.class);

    assertTrue(ext.isRestoreRequestParamsOnErrorSpecified());
    assertFalse(ext.isRestoreRequestParamsOnError());
    assertNotNull(ext.getResourceLocations());
    assertEquals(List.of(""), ext.getResourceLocations());
  }

  @Test
  public void jexlExtensionSchemaIsReadOnlyAndDocumentsDerivation() throws Exception {
    // #9806: the OpenAPI schema must say the flag is read-only and derived
    // from supportedInterfaces, so integrators do not write it expecting an
    // effect (ExtensionAdaptor ignores it on register/update).
    Schema schema =
        Extension.class.getDeclaredField("jexlExtension").getAnnotation(Schema.class);
    assertNotNull(schema);
    assertTrue(schema.readOnly(), "jexlExtension must be marked readOnly in the OpenAPI schema");
    assertTrue(
        schema.description().contains("com.percussion.extension.IPSJexlExpression"),
        schema.description());
    assertTrue(schema.description().contains("supportedInterfaces"), schema.description());
  }
}
