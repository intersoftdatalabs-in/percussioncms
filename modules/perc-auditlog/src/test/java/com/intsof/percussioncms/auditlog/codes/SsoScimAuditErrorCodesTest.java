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
package com.intsof.percussioncms.auditlog.codes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.auditlog.AuditEventType;
import com.intsof.percussioncms.auditlog.AuditModule;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * SSO/SCIM audit catalog (#9238): dedicated {@code SSO}/{@code SCIM} modules so the audit-log
 * viewer can preset-filter by module, every code auditable with an event type, and numeric codes
 * unique within each module.
 */
class SsoScimAuditErrorCodesTest {

  @Test
  void ssoCodesHaveSsoModuleUniqueNumericsAndTemplates() {
    Set<Integer> seen = new HashSet<>();
    for (SsoAuditErrorCodes code : SsoAuditErrorCodes.values()) {
      assertEquals(AuditModule.SSO, code.module(), code.name());
      assertEquals("SSO", code.module().code(), code.name());
      assertTrue(code.numericCode() > 0, code.name());
      assertTrue(seen.add(code.numericCode()), "duplicate numeric: " + code.numericCode());
      assertNotNull(code.userMessageTemplate(), code.name());
      assertTrue(code.qualifiedCode().startsWith("SSO-"), code.name());
      // Log templates take actor/target/detail params from PSSystemAuditLogger.ssoEvent.
      assertEquals(3, countPlaceholders(code.logMessageTemplate()), code.name());
    }
    assertEquals(14, SsoAuditErrorCodes.values().length);
  }

  @Test
  void scimCodesHaveScimModuleUniqueNumericsAndTemplates() {
    Set<Integer> seen = new HashSet<>();
    for (ScimAuditErrorCodes code : ScimAuditErrorCodes.values()) {
      assertEquals(AuditModule.SCIM, code.module(), code.name());
      assertEquals("SCIM", code.module().code(), code.name());
      assertTrue(code.numericCode() > 0, code.name());
      assertTrue(seen.add(code.numericCode()), "duplicate numeric: " + code.numericCode());
      assertNotNull(code.userMessageTemplate(), code.name());
      assertTrue(code.qualifiedCode().startsWith("SCIM-"), code.name());
      assertEquals(3, countPlaceholders(code.logMessageTemplate()), code.name());
    }
    assertEquals(15, ScimAuditErrorCodes.values().length);
  }

  @Test
  void everySsoScimCodeIsAuditableWithEventType() {
    for (SsoAuditErrorCodes code : SsoAuditErrorCodes.values()) {
      assertTrue(code.isAuditable(), code.name());
      assertNotNull(code.eventType(), code.name());
    }
    for (ScimAuditErrorCodes code : ScimAuditErrorCodes.values()) {
      assertTrue(code.isAuditable(), code.name());
      assertNotNull(code.eventType(), code.name());
    }
  }

  @Test
  void mutationCodesMapToCatalogEventTypes() {
    assertEquals(
        AuditEventType.CONFIG_CHANGE, SsoAuditErrorCodes.CONFIG_CREATED.eventType());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, SsoAuditErrorCodes.SECRET_ROTATED.eventType());
    assertEquals(
        AuditEventType.USER_CREATE, SsoAuditErrorCodes.JIT_PROVISIONED.eventType());
    assertEquals(AuditEventType.ROLE_ASSIGN, SsoAuditErrorCodes.ROLE_SYNCED.eventType());
    assertEquals(
        AuditEventType.AUTH_LOGIN, SsoAuditErrorCodes.IDP_INITIATED_LOGIN.eventType());
    assertEquals(2011, SsoAuditErrorCodes.IDP_INITIATED_LOGIN.numericCode());
    assertEquals("SSO-2011", SsoAuditErrorCodes.IDP_INITIATED_LOGIN.qualifiedCode());
    assertEquals(
        AuditEventType.AUTH_LOGOUT, SsoAuditErrorCodes.SESSIONS_REVOKED.eventType());
    assertEquals(2012, SsoAuditErrorCodes.SESSIONS_REVOKED.numericCode());
    assertEquals("SSO-2012", SsoAuditErrorCodes.SESSIONS_REVOKED.qualifiedCode());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, SsoAuditErrorCodes.KEYPAIR_PROMOTED.eventType());
    assertEquals(2013, SsoAuditErrorCodes.KEYPAIR_PROMOTED.numericCode());
    assertEquals("SSO-2013", SsoAuditErrorCodes.KEYPAIR_PROMOTED.qualifiedCode());
    assertEquals(
        AuditEventType.AUTH_LOGOUT, SsoAuditErrorCodes.PROVIDER_SESSIONS_REVOKED.eventType());
    assertEquals(2014, SsoAuditErrorCodes.PROVIDER_SESSIONS_REVOKED.numericCode());
    assertEquals(
        "SSO-2014", SsoAuditErrorCodes.PROVIDER_SESSIONS_REVOKED.qualifiedCode());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, ScimAuditErrorCodes.TOKEN_GENERATED.eventType());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, ScimAuditErrorCodes.TOKEN_REVOKED.eventType());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, ScimAuditErrorCodes.PREVIOUS_TOKEN_REVOKED.eventType());
    assertEquals(3005, ScimAuditErrorCodes.PREVIOUS_TOKEN_REVOKED.numericCode());
    assertEquals(
        "SCIM-3005", ScimAuditErrorCodes.PREVIOUS_TOKEN_REVOKED.qualifiedCode());
    assertEquals(
        AuditEventType.USER_UPDATE, ScimAuditErrorCodes.USER_REACTIVATED.eventType());
    assertEquals(3104, ScimAuditErrorCodes.USER_REACTIVATED.numericCode());
    assertEquals("SCIM-3104", ScimAuditErrorCodes.USER_REACTIVATED.qualifiedCode());
    assertEquals(AuditEventType.ACCESS_DENIED, ScimAuditErrorCodes.SCOPE_DENIED.eventType());
    assertEquals(3006, ScimAuditErrorCodes.SCOPE_DENIED.numericCode());
    assertEquals("SCIM-3006", ScimAuditErrorCodes.SCOPE_DENIED.qualifiedCode());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, ScimAuditErrorCodes.TOKEN_UPDATED.eventType());
    assertEquals(3007, ScimAuditErrorCodes.TOKEN_UPDATED.numericCode());
    assertEquals("SCIM-3007", ScimAuditErrorCodes.TOKEN_UPDATED.qualifiedCode());
    assertEquals(
        AuditEventType.CONFIG_CHANGE, ScimAuditErrorCodes.TOKEN_ROTATED.eventType());
    assertEquals(3008, ScimAuditErrorCodes.TOKEN_ROTATED.numericCode());
    assertEquals("SCIM-3008", ScimAuditErrorCodes.TOKEN_ROTATED.qualifiedCode());
    assertEquals(AuditEventType.USER_CREATE, ScimAuditErrorCodes.USER_CREATED.eventType());
    assertEquals(AuditEventType.USER_DELETE, ScimAuditErrorCodes.USER_DELETED.eventType());
    assertEquals(AuditEventType.ROLE_ASSIGN, ScimAuditErrorCodes.GROUP_UPDATED.eventType());
  }

  @Test
  void modulesResolveFromViewerPresetCodes() {
    assertEquals(AuditModule.SSO, AuditModule.fromCode("SSO"));
    assertEquals(AuditModule.SCIM, AuditModule.fromCode("scim"));
  }

  private static int countPlaceholders(String template) {
    int count = 0;
    for (int i = 0; i + 1 < template.length(); i++) {
      if (template.charAt(i) == '{' && template.charAt(i + 1) == '}') {
        count++;
      }
    }
    return count;
  }
}
