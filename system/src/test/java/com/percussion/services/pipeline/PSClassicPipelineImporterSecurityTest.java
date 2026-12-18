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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineAppMeta;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Classic import + Native IR JSON round-trip for application security (APP-09 / §5.11, parent
 * #1690): ACL entries, multi-membership mode, data encryptor policy, and notifier config.
 */
@DisplayName("Pipeline classic import security (ACL, encryptor, notifier)")
class PSClassicPipelineImporterSecurityTest {

  private static final String FIXTURE =
      "/com/percussion/services/pipeline/fixtures/sys_adminCataloger.xml";

  @Test
  @DisplayName("classic ACL imports entries + multi-membership mode")
  void importClassic_mapsAclEntriesAndMultiMembership() throws Exception {
    PipelineIrDocument ir;
    try (InputStream in = openFixture()) {
      ir = PSClassicPipelineImporter.importFromXml(in);
    }
    PipelineAppMeta meta = ir.getApp();
    assertEquals(2, meta.getAcl().size());
    PipelineAclEntryIr defaultEntry = meta.getAcl().get(0);
    assertEquals("Default", defaultEntry.getName());
    assertEquals(PipelineAclEntryIr.TYPE_USER, defaultEntry.getType());
    assertEquals(0x1, defaultEntry.getAccessLevel(), "Default data query only");
    PipelineAclEntryIr admin = meta.getAcl().get(1);
    assertEquals("Admin", admin.getName());
    assertEquals(PipelineAclEntryIr.TYPE_ROLE, admin.getType());
    assertEquals(0xFF, admin.getAccessLevel(), "Admin has full data + design access");
    assertEquals(PipelineAppMeta.MERGE_MERGE_MAX, meta.getAclMultiMembership());
    assertNull(meta.getEncryptor(), "fixture has no data encryptor");
  }

  @Test
  @DisplayName("classic encryptor + notifier import and Native IR JSON round-trip")
  void importClassic_mapsEncryptorAndNotifier_andJsonRoundTrips() throws Exception {
    PipelineIrDocument ir = importXml(withSecurityBlocks(fixtureText()));
    PipelineAppMeta meta = ir.getApp();

    PipelineEncryptorIr encryptor = meta.getEncryptor();
    assertNotNull(encryptor);
    assertTrue(encryptor.isSslRequired());
    assertEquals(128, encryptor.getKeyStrength());

    PipelineNotifierIr notifier = meta.getNotifier();
    assertNotNull(notifier);
    assertEquals(PipelineNotifierIr.PROVIDER_SMTP, notifier.getProviderType());
    assertEquals("smtp.example.test", notifier.getServer());
    assertEquals("pipe@example.test", notifier.getFrom());
    assertEquals(1, notifier.getRecipients().size());
    assertEquals("ops@example.test", notifier.getRecipients().get(0).getName());
    assertTrue(notifier.getRecipients().get(0).isSendEnabled());

    String json = PSPipelineIrJsonCodec.toJson(ir);
    PipelineIrDocument decoded = PSPipelineIrJsonCodec.fromJson(json);
    assertEquals(ir, decoded, "ACL/encryptor/notifier must round-trip through Native IR JSON");
    assertEquals(encryptor, decoded.getApp().getEncryptor());
    assertEquals(notifier, decoded.getApp().getNotifier());
    assertEquals(meta.getAcl(), decoded.getApp().getAcl());
  }

  private static PipelineIrDocument importXml(String xml) throws Exception {
    try (InputStream in = new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8))) {
      return PSClassicPipelineImporter.importFromXml(in);
    }
  }

  private static InputStream openFixture() {
    InputStream in = PSClassicPipelineImporterSecurityTest.class.getResourceAsStream(FIXTURE);
    assertNotNull(in, "missing fixture " + FIXTURE);
    return in;
  }

  private static String fixtureText() throws Exception {
    try (InputStream in = openFixture()) {
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  private static String withSecurityBlocks(String xml) {
    String notifier =
        "<PSXNotifier id=\"10\">\n"
            + "  <providerType>SMTP</providerType>\n"
            + "  <server>smtp.example.test</server>\n"
            + "  <from>pipe@example.test</from>\n"
            + "  <PSXRecipient id=\"0\" enabled=\"yes\">\n"
            + "    <name>ops@example.test</name>\n"
            + "  </PSXRecipient>\n"
            + "</PSXNotifier>";
    String encryptor =
        "<PSXDataEncryptor id=\"0\">\n"
            + "  <SSLRequired>yes</SSLRequired>\n"
            + "  <keyStrength>128</keyStrength>\n"
            + "</PSXDataEncryptor>\n";
    String withNotifier = xml.replaceAll("(?s)<PSXNotifier.*?</PSXNotifier>", notifier);
    return withNotifier.replace("<PSXNotifier", encryptor + "<PSXNotifier");
  }
}
