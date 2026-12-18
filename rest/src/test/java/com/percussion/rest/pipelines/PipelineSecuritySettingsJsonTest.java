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

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for {@link PipelineSecuritySettings} under WRAP_ROOT_VALUE / UNWRAP_ROOT_VALUE
 * (APP-09 / §5.11, parent #1690): ACL entries, encryptor policy, and notifier fields round-trip
 * through the REST JSON provider.
 */
@Tag("UnitTest")
public class PipelineSecuritySettingsJsonTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(PipelineSecuritySettings.class);

  @Test
  public void serializesUnderPipelineSecuritySettingsRoot() {
    PipelineSecuritySettings settings = sample();
    String json = mapper.writeValueAsString(settings);
    assertTrue(json.contains("\"PipelineSecuritySettings\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"acl\""), json);
    assertTrue(json.contains("\"encryptorRequired\""), json);
    assertTrue(json.contains("\"notifierRecipients\""), json);
  }

  @Test
  public void deserializesWrappedBodyWithAclEncryptorNotifier() {
    // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #8403, same as #7495/#7457) — JSON wire payload literal; backslashes are Java string escapes, not an OS path join.
    String json = "{\"PipelineSecuritySettings\":{\"acl\":[{\"name\":\"Admin\",\"type\":\"ROLE\",\"accessLevel\":255},{\"name\":\"Default\",\"type\":\"USER\",\"accessLevel\":1}],\"aclMultiMembership\":\"mergeMaximumAccess\",\"encryptorRequired\":true,\"encryptorKeyStrength\":128,\"notifierProviderType\":1,\"notifierServer\":\"smtp.example.test\",\"notifierFrom\":\"pipe@example.test\",\"notifierRecipients\":[{\"name\":\"ops@example.test\",\"sendEnabled\":true}]}}";
    PipelineSecuritySettings settings =
        mapper.readValue(json, PipelineSecuritySettings.class);
    assertEquals(
        List.of(255, 1),
        settings.getAcl().stream().map(PipelineAclEntry::getAccessLevel).toList());
    assertEquals("ROLE", settings.getAcl().get(0).getType());
    assertEquals("mergeMaximumAccess", settings.getAclMultiMembership());
    assertEquals(Boolean.TRUE, settings.getEncryptorRequired());
    assertEquals(Integer.valueOf(128), settings.getEncryptorKeyStrength());
    assertEquals(Integer.valueOf(1), settings.getNotifierProviderType());
    assertEquals("smtp.example.test", settings.getNotifierServer());
    assertEquals("pipe@example.test", settings.getNotifierFrom());
    assertEquals("ops@example.test", settings.getNotifierRecipients().get(0).getName());
    assertEquals(Boolean.TRUE, settings.getNotifierRecipients().get(0).getSendEnabled());
  }

  private static PipelineSecuritySettings sample() {
    PipelineSecuritySettings settings = new PipelineSecuritySettings();
    settings.setAcl(List.of(new PipelineAclEntry("Admin", "ROLE", 255)));
    settings.setEncryptorRequired(Boolean.TRUE);
    settings.setEncryptorKeyStrength(128);
    settings.setNotifierProviderType(1);
    settings.setNotifierServer("smtp.example.test");
    settings.setNotifierFrom("pipe@example.test");
    settings.setNotifierRecipients(
        List.of(new PipelineNotifierRecipient("ops@example.test", Boolean.TRUE)));
    return settings;
  }
}
