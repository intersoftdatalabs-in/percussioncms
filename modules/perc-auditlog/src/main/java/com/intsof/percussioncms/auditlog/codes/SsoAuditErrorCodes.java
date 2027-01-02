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

import com.intsof.percussioncms.auditlog.AuditEventType;
import com.intsof.percussioncms.auditlog.AuditModule;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.intsof.percussioncms.auditlog.SystemErrorCode;

/**
 * Structured audit events for SSO (OIDC/SAML) administration and provisioning (#9238, parent
 * #8977): IdP configuration lifecycle, secret rotation, external account linking, JIT user
 * provisioning, and claim-driven role sync.
 *
 * <p>Log-template parameters are always {@code actor}, {@code target}, {@code detail}. Callers
 * must never pass raw client secrets, signing private keys, certificates, tokens, or SAML
 * assertions as parameters — {@code detail} carries only redacted summaries (type, enabled,
 * policy, break-glass and JIT flags, role names, and booleans such as {@code secretChanged}).
 * {@code AuditRedactor} still scrubs every field before sinks as defense in depth.
 *
 * <p>Every constant sets {@link #isAuditable()} explicitly.
 */
public enum SsoAuditErrorCodes implements SystemErrorCode {
  CONFIG_CREATED(
      2001,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO identity provider created by {}",
      "SSO config created actor={} target={} detail={}"),

  CONFIG_UPDATED(
      2002,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO identity provider updated by {}",
      "SSO config updated actor={} target={} detail={}"),

  CONFIG_DELETED(
      2003,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO identity provider deleted by {}",
      "SSO config deleted actor={} target={} detail={}"),

  SECRET_ROTATED(
      2004,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO identity provider secret rotated by {}",
      "SSO secret rotated actor={} target={} detail={}"),

  ACCOUNT_LINKED(
      2005,
      true,
      AuditEventType.USER_UPDATE,
      AuditOutcome.SUCCESS,
      "External identity linked for user {}",
      "SSO account linked actor={} target={} detail={}"),

  ACCOUNT_UNLINKED(
      2006,
      true,
      AuditEventType.USER_UPDATE,
      AuditOutcome.SUCCESS,
      "External identity unlinked for user {}",
      "SSO account unlinked actor={} target={} detail={}"),

  JIT_PROVISIONED(
      2007,
      true,
      AuditEventType.USER_CREATE,
      AuditOutcome.SUCCESS,
      "SSO just-in-time user provisioned for {}",
      "SSO JIT provisioned actor={} target={} detail={}"),

  ROLE_SYNCED(
      2008,
      true,
      AuditEventType.ROLE_ASSIGN,
      AuditOutcome.SUCCESS,
      "SSO claim-driven roles synchronized for user {}",
      "SSO role sync actor={} target={} detail={}"),

  METADATA_REFRESH_SUCCEEDED(
      2009,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO SAML IdP metadata refreshed by {}",
      "SSO metadata refreshed actor={} target={} detail={}"),

  METADATA_REFRESH_FAILED(
      2010,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.FAILURE,
      "SSO SAML IdP metadata refresh failed for {}",
      "SSO metadata refresh failed actor={} target={} detail={}"),

  IDP_INITIATED_LOGIN(
      2011,
      true,
      AuditEventType.AUTH_LOGIN,
      AuditOutcome.SUCCESS,
      "SSO IdP-initiated SAML login for user {}",
      "SSO IdP-initiated login actor={} target={} detail={}"),

  SESSIONS_REVOKED(
      2012,
      true,
      AuditEventType.AUTH_LOGOUT,
      AuditOutcome.SUCCESS,
      "SSO sessions revoked for user {}",
      "SSO sessions revoked actor={} target={} detail={}"),

  KEYPAIR_PROMOTED(
      2013,
      true,
      AuditEventType.CONFIG_CHANGE,
      AuditOutcome.SUCCESS,
      "SSO SP keypair promoted by {}",
      "SSO keypair promoted actor={} target={} detail={}"),

  PROVIDER_SESSIONS_REVOKED(
      2014,
      true,
      AuditEventType.AUTH_LOGOUT,
      AuditOutcome.SUCCESS,
      "SSO sessions revoked for identity provider {}",
      "SSO provider sessions revoked actor={} target={} detail={}");

  private final int numericCode;
  private final boolean auditable;
  private final AuditEventType eventType;
  private final AuditOutcome defaultOutcome;
  private final String userMessageTemplate;
  private final String logMessageTemplate;

  SsoAuditErrorCodes(
      int numericCode,
      boolean auditable,
      AuditEventType eventType,
      AuditOutcome defaultOutcome,
      String userMessageTemplate,
      String logMessageTemplate) {
    this.numericCode = numericCode;
    this.auditable = auditable;
    this.eventType = eventType;
    this.defaultOutcome = defaultOutcome;
    this.userMessageTemplate = userMessageTemplate;
    this.logMessageTemplate = logMessageTemplate;
  }

  @Override
  public AuditModule module() {
    return AuditModule.SSO;
  }

  @Override
  public int numericCode() {
    return numericCode;
  }

  @Override
  public String userMessageTemplate() {
    return userMessageTemplate;
  }

  @Override
  public String logMessageTemplate() {
    return logMessageTemplate;
  }

  @Override
  public boolean isAuditable() {
    return auditable;
  }

  @Override
  public AuditEventType eventType() {
    return eventType;
  }

  @Override
  public AuditOutcome defaultOutcome() {
    return defaultOutcome;
  }
}
