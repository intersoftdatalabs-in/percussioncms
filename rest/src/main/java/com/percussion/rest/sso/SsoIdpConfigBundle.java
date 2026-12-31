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

package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Secret-redacted SSO identity-provider configuration bundle (#9568, parent #8977) used by {@code
 * GET /sso/idp-configs/export}.
 *
 * <p>The envelope carries every stored provider's non-secret configuration plus a {@link
 * #REDACTED} placeholder for each <em>configured</em> secret (client secret, SP signing/encryption
 * private keys, staged secondary keypairs). Raw secret values are never emitted: the provider DTO
 * marks secret fields write-only, and {@link #toRedactedJson()} injects placeholders from the
 * {@code *Configured} flags instead of any stored value. Importing the bundle back (or into
 * another environment) previews creates/updates/errors first and, on apply, treats a redacted
 * placeholder as "preserve the stored secret" so promotion never loses existing secrets and never
 * stores the placeholder text as a secret.
 */
@XmlRootElement(name = "SsoIdpConfigBundle")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(
    description =
        "SSO identity provider configuration bundle (secret-redacted export envelope; configured"
            + " secrets carry a ***REDACTED*** placeholder)")
public class SsoIdpConfigBundle {

  /** Envelope format marker; import rejects unknown values. */
  public static final String FORMAT = "percussion-sso-idp-config-bundle";

  /** Envelope schema version emitted by this release; bump on breaking shape changes. */
  public static final String SCHEMA_VERSION = "1";

  /**
   * Placeholder emitted for every configured secret on export and recognized by import as
   * "preserve the stored value". The literal is never stored as a secret.
   */
  public static final String REDACTED = "***REDACTED***";

  private static final ObjectMapper EXPORT_MAPPER = JsonMapper.builder().build();

  private String format;
  private String schemaVersion;
  private String exportedAt;
  private List<SsoIdpConfig> providers = new ArrayList<>();

  public SsoIdpConfigBundle() {}

  public SsoIdpConfigBundle(
      String format, String schemaVersion, String exportedAt, List<SsoIdpConfig> providers) {
    this.format = format;
    this.schemaVersion = schemaVersion;
    this.exportedAt = exportedAt;
    setProviders(providers);
  }

  public String getFormat() {
    return format;
  }

  public void setFormat(String format) {
    this.format = format;
  }

  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  /** ISO-8601 instant the snapshot was produced (informational only on import). */
  public String getExportedAt() {
    return exportedAt;
  }

  public void setExportedAt(String exportedAt) {
    this.exportedAt = exportedAt;
  }

  @Schema(description = "Stored providers; secrets are omitted and replaced by placeholders")
  public List<SsoIdpConfig> getProviders() {
    return providers;
  }

  public void setProviders(List<SsoIdpConfig> providers) {
    this.providers = providers != null ? new ArrayList<>(providers) : new ArrayList<>();
  }

  /**
   * Renders the export envelope as pretty-printed JSON. Secret fields stay omitted by their
   * write-only DTO annotations; every configured secret is represented by the {@link #REDACTED}
   * placeholder driven by its {@code *Configured} flag, so a stored secret value can never reach
   * the export body even when a producer populated the write-only field in memory.
   */
  public String toRedactedJson() {
    ObjectNode root = EXPORT_MAPPER.createObjectNode();
    root.put("format", format != null && !format.isBlank() ? format : FORMAT);
    root.put(
        "schemaVersion",
        schemaVersion != null && !schemaVersion.isBlank() ? schemaVersion : SCHEMA_VERSION);
    if (exportedAt != null) {
      root.put("exportedAt", exportedAt);
    }
    var nodes = root.putArray("providers");
    if (providers != null) {
      for (SsoIdpConfig provider : providers) {
        if (provider == null) {
          continue;
        }
        ObjectNode node = EXPORT_MAPPER.valueToTree(provider);
        // Defense in depth: valueToTree honors the write-only annotations, but strip any
        // write-only value a future edit might expose before adding the marker.
        node.remove("clientSecret");
        node.remove("signingPrivateKey");
        node.remove("encryptionPrivateKey");
        node.remove("secondarySigningPrivateKey");
        node.remove("secondaryEncryptionPrivateKey");
        putRedactedMarker(node, "clientSecret", provider.getClientSecretConfigured());
        putRedactedMarker(node, "signingPrivateKey", provider.getSigningPrivateKeyConfigured());
        putRedactedMarker(
            node, "encryptionPrivateKey", provider.getEncryptionPrivateKeyConfigured());
        putRedactedMarker(
            node, "secondarySigningPrivateKey", provider.getSecondarySigningPrivateKeyConfigured());
        putRedactedMarker(
            node,
            "secondaryEncryptionPrivateKey",
            provider.getSecondaryEncryptionPrivateKeyConfigured());
        nodes.add(node);
      }
    }
    try {
      return EXPORT_MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(root) + "\n";
    } catch (Exception e) {
      throw new IllegalStateException("Failed to serialize SSO configuration bundle", e);
    }
  }

  private static void putRedactedMarker(ObjectNode node, String field, Boolean configured) {
    if (Boolean.TRUE.equals(configured)) {
      node.put(field, REDACTED);
    }
  }
}
