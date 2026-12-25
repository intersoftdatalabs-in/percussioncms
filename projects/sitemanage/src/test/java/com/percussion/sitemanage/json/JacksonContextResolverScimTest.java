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

package com.percussion.sitemanage.json;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.percussion.rest.scim.ScimUser;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;

/**
 * SCIM types use a flat (no root wrap/unwrap), unknown-tolerant mapper in production (#9124);
 * non-SCIM types keep the shared wrap/unwrap mapper.
 */
@Tag("UnitTest")
class JacksonContextResolverScimTest {

  private final JacksonContextResolver resolver = new JacksonContextResolver();

  @Test
  void scimTypesGetFlatUnknownTolerantMapper() throws Exception {
    ObjectMapper scimMapper = resolver.getContext(ScimUser.class);

    assertFalse(scimMapper.isEnabled(SerializationFeature.WRAP_ROOT_VALUE));
    assertFalse(scimMapper.isEnabled(DeserializationFeature.UNWRAP_ROOT_VALUE));
    assertFalse(scimMapper.isEnabled(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES));

    ScimUser parsed =
        scimMapper.readValue(
            "{\"userName\":\"alice\",\"unknownExtension\":{\"x\":1}}", ScimUser.class);
    assertEquals("alice", parsed.getUserName());

    String json = scimMapper.writeValueAsString(parsed);
    assertFalse(json.contains("ScimUser"), "SCIM wire JSON must be flat: " + json);
  }

  @Test
  void nonScimTypesKeepSharedMapper() {
    ObjectMapper shared = resolver.getContext(String.class);
    assertFalse(shared == resolver.getContext(ScimUser.class));
  }
}
