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
package com.percussion.services.audit;

import com.intsof.percussioncms.auditlog.AuditContext;
import com.intsof.percussioncms.auditlog.AuditLogId;
import com.intsof.percussioncms.auditlog.AuditLogService;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.LegacyErrorCodeRegistry;
import com.intsof.percussioncms.auditlog.SystemErrorCode;
import com.intsof.percussioncms.auditlog.codes.AuditSubsystemErrorCodes;
import com.intsof.percussioncms.auditlog.codes.AuthenticationErrorCodes;
import com.intsof.percussioncms.auditlog.codes.ContentErrorCodes;
import com.intsof.percussioncms.auditlog.codes.DesignErrorCodes;
import com.intsof.percussioncms.auditlog.codes.ScimAuditErrorCodes;
import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.intsof.percussioncms.auditlog.codes.UserManagementErrorCodes;
import com.intsof.percussioncms.auditlog.codes.WorkflowErrorCodes;
import jakarta.servlet.http.HttpServletRequest;

/**
 * Thin facade for system and sitemanage code to emit system-wide audit events without depending on
 * Spring at the call site. Uses {@link DefaultAuditLogService.Holder} (Log4j + memory until JPA
 * repository registers). Production API is {@code com.intsof.percussioncms.auditlog} only (CADF /
 * former file-JSON audit types removed in Phase 2c).
 *
 * <p>Phase 2b: use {@link #logLegacyIfAuditable(int, AuditContext, Object...)} for legacy {@code
 * IPS*Errors} ints so non-auditable codes never dual-write.
 */
public final class PSSystemAuditLogger {

  private PSSystemAuditLogger() {}

  public static AuditLogService service() {
    return DefaultAuditLogService.Holder.get();
  }

  public static void log(
      SystemErrorCode code, AuditContext context, AuditOutcome outcome, Object... params) {
    service().log(code, context == null ? AuditContext.empty() : context, outcome, params);
  }

  /**
   * Resolve a legacy {@code IPS*Errors} int via {@link LegacyErrorCodeRegistry} and dual-write only
   * when the catalog marks the code {@code isAuditable}. Unregistered or non-auditable codes are a
   * no-op (returns the skipped audit id).
   */
  public static AuditLogId logLegacyIfAuditable(
      int legacyErrorCode, AuditContext context, Object... params) {
    return LegacyErrorCodeRegistry.logIfAuditable(
        service(), legacyErrorCode, context == null ? AuditContext.empty() : context, params);
  }

  /**
   * Same as {@link #logLegacyIfAuditable(int, AuditContext, Object...)} with an explicit outcome.
   */
  public static AuditLogId logLegacyIfAuditable(
      int legacyErrorCode, AuditContext context, AuditOutcome outcome, Object... params) {
    return LegacyErrorCodeRegistry.logIfAuditable(
        service(),
        legacyErrorCode,
        context == null ? AuditContext.empty() : context,
        outcome,
        params);
  }

  public static void loginSuccess(HttpServletRequest request, String username) {
    String actor = nullToEmpty(username);
    String ip = clientIp(request);
    log(
        AuthenticationErrorCodes.LOGIN_SUCCESS,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        ip);
  }

  public static void loginFailure(HttpServletRequest request, String username, String reason) {
    String actor = nullToEmpty(username);
    String ip = clientIp(request);
    log(
        AuthenticationErrorCodes.LOGIN_FAILURE,
        context(request, actor),
        AuditOutcome.FAILURE,
        actor,
        nullToEmpty(reason),
        ip);
  }

  public static void logout(HttpServletRequest request, String username) {
    String actor = nullToEmpty(username);
    String ip = clientIp(request);
    log(
        AuthenticationErrorCodes.LOGOUT,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        ip);
  }

  /**
   * Session near-timeout revoke (formerly {@code PSAuthenticationEvent} with action {@code
   * revoke}).
   */
  public static void sessionRevoke(HttpServletRequest request, String username) {
    String actor = nullToEmpty(username);
    String ip = clientIp(request);
    log(
        AuthenticationErrorCodes.SESSION_REVOKE,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        ip);
  }

  public static void mfaChallengeSuccess(
      HttpServletRequest request, String username, String factor) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_CHALLENGE_SUCCESS,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(factor),
        clientIp(request));
  }

  public static void mfaChallengeFailure(
      HttpServletRequest request, String username, String factor, String reason) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_CHALLENGE_FAILURE,
        context(request, actor),
        AuditOutcome.FAILURE,
        actor,
        nullToEmpty(factor),
        nullToEmpty(reason),
        clientIp(request));
  }

  public static void mfaLockout(HttpServletRequest request, String username, int attempts) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_LOCKOUT,
        context(request, actor),
        AuditOutcome.FAILURE,
        actor,
        attempts,
        clientIp(request));
  }

  public static void mfaFactorEnrolled(
      HttpServletRequest request, String username, String factor) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_FACTOR_ENROLLED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(factor),
        clientIp(request));
  }

  public static void mfaFactorRemoved(
      HttpServletRequest request, String username, String factor) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_FACTOR_REMOVED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(factor),
        clientIp(request));
  }

  public static void mfaRecoveryCodeUsed(
      HttpServletRequest request, String username, long remaining) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_RECOVERY_CODE_USED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        remaining,
        clientIp(request));
  }

  public static void mfaRecoveryCodesRegenerated(
      HttpServletRequest request, String username, int count) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_RECOVERY_CODES_REGENERATED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        count,
        clientIp(request));
  }

  /** #9320: a trusted device was issued after a successful MFA challenge. Never logs the token. */
  public static void mfaTrustedDeviceIssued(
      HttpServletRequest request, String username, String deviceId) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_TRUSTED_DEVICE_ISSUED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(deviceId),
        clientIp(request));
  }

  /** #9320: trusted device(s) revoked (self-service, password change, or admin recovery). */
  public static void mfaTrustedDeviceRevoked(
      HttpServletRequest request, String username, String deviceId) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_TRUSTED_DEVICE_REVOKED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(deviceId),
        clientIp(request));
  }

  public static void mfaPolicyBlocked(
      HttpServletRequest request, String username, String channel) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.MFA_POLICY_BLOCKED,
        context(request, actor),
        AuditOutcome.FAILURE,
        actor,
        nullToEmpty(channel),
        clientIp(request));
  }

  public static void sessionVersionInvalidated(
      HttpServletRequest request, String username, long sessionVersion, long currentVersion) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.SESSION_VERSION_INVALIDATED,
        context(request, actor),
        AuditOutcome.SUCCESS,
        actor,
        sessionVersion,
        currentVersion,
        clientIp(request));
  }

  public static void passwordResetEvent(
      HttpServletRequest request, String username, String activity, AuditOutcome outcome) {
    passwordResetEvent(username, activity, clientIp(request), outcome, context(request, nullToEmpty(username)));
  }

  public static void passwordResetEvent(
      String username, String activity, String sourceIp, AuditOutcome outcome) {
    String actor = nullToEmpty(username);
    AuditContext ctx =
        AuditContext.builder().actor(actor).sourceIp(nullToEmpty(sourceIp)).build();
    passwordResetEvent(actor, activity, sourceIp, outcome, ctx);
  }

  private static void passwordResetEvent(
      String username,
      String activity,
      String sourceIp,
      AuditOutcome outcome,
      AuditContext ctx) {
    String actor = nullToEmpty(username);
    log(
        AuthenticationErrorCodes.PASSWORD_RESET_EVENT,
        ctx,
        outcome != null ? outcome : AuditOutcome.SUCCESS,
        actor,
        nullToEmpty(activity),
        nullToEmpty(sourceIp));
  }

  public static void adminRecoveryEvent(
      HttpServletRequest request,
      String actorAdmin,
      String targetUser,
      String activity,
      AuditOutcome outcome) {
    String actor = nullToEmpty(actorAdmin);
    String target = nullToEmpty(targetUser);
    AuditContext ctx =
        AuditContext.builder()
            .actor(actor)
            .target(target)
            .sourceIp(clientIp(request))
            .sourceHost(sourceHost(request))
            .build();
    adminRecoveryEvent(actor, target, activity, clientIp(request), outcome, ctx);
  }

  public static void adminRecoveryEvent(
      String actorAdmin,
      String targetUser,
      String activity,
      String sourceIp,
      AuditOutcome outcome) {
    String actor = nullToEmpty(actorAdmin);
    String target = nullToEmpty(targetUser);
    AuditContext ctx =
        AuditContext.builder()
            .actor(actor)
            .target(target)
            .sourceIp(nullToEmpty(sourceIp))
            .build();
    adminRecoveryEvent(actor, target, activity, sourceIp, outcome, ctx);
  }

  private static void adminRecoveryEvent(
      String actorAdmin,
      String targetUser,
      String activity,
      String sourceIp,
      AuditOutcome outcome,
      AuditContext ctx) {
    log(
        AuthenticationErrorCodes.ADMIN_RECOVERY_EVENT,
        ctx,
        outcome != null ? outcome : AuditOutcome.SUCCESS,
        nullToEmpty(actorAdmin),
        nullToEmpty(targetUser),
        nullToEmpty(activity),
        nullToEmpty(sourceIp));
  }

  /** Content create / update / delete / recycle / schedule dual-write. */
  public static void content(
      ContentErrorCodes code,
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    String g = nullToEmpty(guid);
    String cid = nullToEmpty(contentId);
    String p = nullToEmpty(path);
    AuditOutcome o = outcome != null ? outcome : code.defaultOutcome();
    log(code, contentContext(request, g), o, g, cid, p);
  }

  public static void contentCreate(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.CREATE, request, outcome, guid, contentId, path);
  }

  public static void contentUpdate(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.UPDATE, request, outcome, guid, contentId, path);
  }

  public static void contentDelete(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.DELETE, request, outcome, guid, contentId, path);
  }

  public static void contentRecycle(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.RECYCLE, request, outcome, guid, contentId, path);
  }

  public static void pagePublishSchedule(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.PAGE_PUBLISH_SCHEDULE, request, outcome, guid, contentId, path);
  }

  public static void pageRemovalSchedule(
      HttpServletRequest request,
      AuditOutcome outcome,
      String guid,
      String contentId,
      String path) {
    content(ContentErrorCodes.PAGE_REMOVAL_SCHEDULE, request, outcome, guid, contentId, path);
  }

  /**
   * User-management dual-write. {@code targetUser} is the account being acted on; actor comes from
   * the request remote user when present.
   */
  public static void userManagement(
      UserManagementErrorCodes code,
      HttpServletRequest request,
      AuditOutcome outcome,
      String targetUser,
      String activity) {
    userManagement(code, request, outcome, targetUser, activity, null);
  }

  /**
   * User-management dual-write with an optional explicit actor (e.g. {@code "system"} for automated
   * password re-encryption during authentication when {@link HttpServletRequest#getRemoteUser()} is
   * not yet the operator of record).
   *
   * @param actorOverride when non-blank, used as the audit actor instead of {@code
   *     request.getRemoteUser()}
   */
  public static void userManagement(
      UserManagementErrorCodes code,
      HttpServletRequest request,
      AuditOutcome outcome,
      String targetUser,
      String activity,
      String actorOverride) {
    String actor =
        (actorOverride != null && !actorOverride.isBlank())
            ? actorOverride.trim()
            : remoteUser(request);
    String target = nullToEmpty(targetUser);
    if (target.isEmpty()) {
      target = actor;
    }
    AuditOutcome o = outcome != null ? outcome : code.defaultOutcome();
    AuditContext ctx =
        AuditContext.builder()
            .actor(actor)
            .target(target)
            .sourceIp(clientIp(request))
            .sourceHost(sourceHost(request))
            .attribute("activity", nullToEmpty(activity))
            .build();
    if (code == UserManagementErrorCodes.CREATE || code == UserManagementErrorCodes.DELETE) {
      log(code, ctx, o, actor, target);
    } else {
      log(code, ctx, o, actor, target, nullToEmpty(activity));
    }
  }

  public static void userCreate(
      HttpServletRequest request, AuditOutcome outcome, String targetUser) {
    userManagement(UserManagementErrorCodes.CREATE, request, outcome, targetUser, "");
  }

  public static void userUpdate(
      HttpServletRequest request, AuditOutcome outcome, String targetUser, String activity) {
    userManagement(UserManagementErrorCodes.UPDATE, request, outcome, targetUser, activity);
  }

  /**
   * User update with an explicit actor (use {@code "system"} for automated security maintenance).
   */
  public static void userUpdate(
      HttpServletRequest request,
      AuditOutcome outcome,
      String targetUser,
      String activity,
      String actor) {
    userManagement(UserManagementErrorCodes.UPDATE, request, outcome, targetUser, activity, actor);
  }

  public static void userDelete(
      HttpServletRequest request, AuditOutcome outcome, String targetUser) {
    userManagement(UserManagementErrorCodes.DELETE, request, outcome, targetUser, "");
  }

  /** Workflow transition dual-write. */
  public static void workflowTransition(
      HttpServletRequest request,
      AuditOutcome outcome,
      String contentId,
      String guid,
      String fromState,
      String toState) {
    String cid = nullToEmpty(contentId);
    String g = nullToEmpty(guid);
    String from = nullToEmpty(fromState);
    String to = nullToEmpty(toState);
    AuditOutcome o = outcome != null ? outcome : AuditOutcome.SUCCESS;
    AuditContext ctx =
        AuditContext.builder()
            .actor(remoteUser(request))
            .target(g.isEmpty() ? cid : g)
            .sourceIp(clientIp(request))
            .sourceHost(sourceHost(request))
            .attribute("contentId", cid)
            .attribute("fromState", from)
            .attribute("toState", to)
            .build();
    log(WorkflowErrorCodes.TRANSITION, ctx, o, cid, g, from, to);
  }

  /**
   * Design-object lifecycle dual-write (DESN-2901..2903). Used by {@code PSDesignObjectAuditor} so
   * design save/delete events land in {@code PSX_SYSTEM_AUDIT_LOG} (and Log4j) alongside the legacy
   * design audit table.
   *
   * <p>Message params match {@link DesignErrorCodes} templates: {@code type}, {@code name}, {@code
   * guid}.
   *
   * @param code one of {@link DesignErrorCodes#CREATE}, {@link DesignErrorCodes#UPDATE}, or {@link
   *     DesignErrorCodes#DELETE}
   * @param actor authenticated operator; blank becomes {@code "unknown"}
   * @param type design object type label (e.g. {@code CONTENT_LIST})
   * @param name design object name when known; may be blank
   * @param guid string form of the design object GUID
   */
  public static void design(
      DesignErrorCodes code, String actor, String type, String name, String guid) {
    if (code == null) {
      return;
    }
    String a = (actor == null || actor.isBlank()) ? "unknown" : actor.trim();
    String t = nullToEmpty(type);
    String n = nullToEmpty(name);
    String g = nullToEmpty(guid);
    AuditOutcome o = code.defaultOutcome() != null ? code.defaultOutcome() : AuditOutcome.SUCCESS;
    AuditContext ctx =
        AuditContext.builder()
            .actor(a)
            .target(g.isEmpty() ? t : g)
            .attribute("type", t)
            .attribute("name", n)
            .build();
    log(code, ctx, o, t, n, g);
  }

  /** Design object create (DESN-2901). */
  public static void designCreate(String actor, String type, String name, String guid) {
    design(DesignErrorCodes.CREATE, actor, type, name, guid);
  }

  /** Design object update/save (DESN-2902). */
  public static void designUpdate(String actor, String type, String name, String guid) {
    design(DesignErrorCodes.UPDATE, actor, type, name, guid);
  }

  /** Design object delete (DESN-2903). */
  public static void designDelete(String actor, String type, String name, String guid) {
    design(DesignErrorCodes.DELETE, actor, type, name, guid);
  }

  /**
   * Audit-of-audit: successful list or detail view of the system security audit log (Phase 5 /
   * #2716). Nested dual-write is suppressed by {@link DefaultAuditLogService} reentrancy guard.
   *
   * @param actor principal who viewed the log (blank → {@code "unknown"})
   * @param action short action label such as {@code list} or {@code detail}
   * @param detail free-form filter summary or audit id (may be blank)
   */
  public static void auditViewerAccess(String actor, String action, String detail) {
    String a = blankToUnknown(actor);
    String act = nullToEmpty(action);
    String d = nullToEmpty(detail);
    AuditContext ctx =
        AuditContext.builder()
            .actor(a)
            .target(act)
            .attribute("action", act)
            .attribute("detail", d)
            .build();
    log(AuditSubsystemErrorCodes.VIEWER_ACCESS, ctx, AuditOutcome.SUCCESS, a, act, d);
  }

  /**
   * Audit-of-audit: explicit deny when a principal lacks Admin / {@code
   * sys_securityAuditLogViewer} for list/detail access.
   */
  public static void auditViewerAccessDenied(String actor, String action, String reason) {
    String a = blankToUnknown(actor);
    String act = nullToEmpty(action);
    String r = nullToEmpty(reason);
    AuditContext ctx =
        AuditContext.builder()
            .actor(a)
            .target(act)
            .attribute("action", act)
            .attribute("reason", r)
            .build();
    log(AuditSubsystemErrorCodes.VIEWER_ACCESS_DENIED, ctx, AuditOutcome.FAILURE, a, act, r);
  }

  /**
   * Audit-of-audit: successful CSV/JSON export of the system security audit log. Ready for the
   * export API (#2715) to call; does not implement export itself.
   *
   * @param format normalized format ({@code csv} / {@code json}); may be blank
   * @param detail free-form filter summary (may be blank)
   */
  public static void auditExportAccess(String actor, String format, String detail) {
    String a = blankToUnknown(actor);
    String f = nullToEmpty(format);
    String d = nullToEmpty(detail);
    AuditContext ctx =
        AuditContext.builder()
            .actor(a)
            .target(f)
            .attribute("format", f)
            .attribute("detail", d)
            .build();
    log(AuditSubsystemErrorCodes.EXPORT_ACCESS, ctx, AuditOutcome.SUCCESS, a, f, d);
  }

  /**
   * Audit-of-audit: explicit deny on export when the principal is not authorized.
   */
  public static void auditExportAccessDenied(String actor, String reason) {
    String a = blankToUnknown(actor);
    String r = nullToEmpty(reason);
    AuditContext ctx =
        AuditContext.builder().actor(a).attribute("reason", r).build();
    log(AuditSubsystemErrorCodes.EXPORT_ACCESS_DENIED, ctx, AuditOutcome.FAILURE, a, r);
  }

  /**
   * SSO administration / provisioning event (#9238): IdP config lifecycle, secret rotation,
   * account linking, JIT provisioning, and claim-driven role sync.
   *
   * <p>{@code actor} is the Admin who changed configuration, or the CMS user account for
   * link/JIT/role-sync events (blank → {@code "unknown"}). {@code target} is the provider id or
   * CMS user name. {@code detail} must be a redacted summary only — never a client secret,
   * signing private key, certificate, token, or SAML assertion.
   *
   * @param code one of {@link SsoAuditErrorCodes}
   * @param actor authenticated operator or affected account; blank becomes {@code "unknown"}
   * @param target provider id or CMS user name; may be blank
   * @param detail redacted summary (flags/role names only); may be blank
   */
  public static void ssoEvent(SsoAuditErrorCodes code, String actor, String target, String detail) {
    if (code == null) {
      return;
    }
    String a = blankToUnknown(actor);
    String t = nullToEmpty(target);
    String d = nullToEmpty(detail);
    AuditOutcome o = code.defaultOutcome() != null ? code.defaultOutcome() : AuditOutcome.SUCCESS;
    AuditContext ctx =
        AuditContext.builder().actor(a).target(t).attribute("detail", d).build();
    log(code, ctx, o, a, t, d);
  }

  /**
   * SCIM administration / provisioning event (#9238): enable/disable, bearer-token lifecycle,
   * and IdP-driven user/group mutations.
   *
   * <p>{@code actor} is the Admin for configuration/token events, or {@code "scim"} for
   * bearer-authenticated provisioning mutations (blank → {@code "unknown"}). {@code target} is
   * the CMS user name, role (group) name, or {@code "scim"} for service-level events. {@code
   * detail} must be a redacted summary only — never a bearer token, token hash, or password.
   *
   * @param code one of {@link ScimAuditErrorCodes}
   * @param actor authenticated operator or integration identity; blank becomes {@code "unknown"}
   * @param target user/group name or service label; may be blank
   * @param detail redacted summary (flags/role names/counts only); may be blank
   */
  public static void scimEvent(
      ScimAuditErrorCodes code, String actor, String target, String detail) {
    if (code == null) {
      return;
    }
    String a = blankToUnknown(actor);
    String t = nullToEmpty(target);
    String d = nullToEmpty(detail);
    AuditOutcome o = code.defaultOutcome() != null ? code.defaultOutcome() : AuditOutcome.SUCCESS;
    AuditContext ctx =
        AuditContext.builder().actor(a).target(t).attribute("detail", d).build();
    log(code, ctx, o, a, t, d);
  }

  private static String blankToUnknown(String actor) {
    if (actor == null || actor.isBlank()) {
      return "unknown";
    }
    return actor.trim();
  }

  private static AuditContext contentContext(HttpServletRequest request, String guid) {
    return AuditContext.builder()
        .actor(remoteUser(request))
        .target(nullToEmpty(guid))
        .sourceIp(clientIp(request))
        .sourceHost(sourceHost(request))
        .build();
  }

  private static AuditContext context(HttpServletRequest request, String actor) {
    AuditContext.Builder b = AuditContext.builder().actor(actor);
    if (request != null) {
      b.sourceIp(clientIp(request)).sourceHost(request.getRemoteHost());
    }
    return b.build();
  }

  private static String remoteUser(HttpServletRequest request) {
    if (request == null) {
      return "";
    }
    return nullToEmpty(request.getRemoteUser());
  }

  private static String sourceHost(HttpServletRequest request) {
    if (request == null) {
      return "";
    }
    return nullToEmpty(request.getRemoteHost());
  }

  private static String clientIp(HttpServletRequest request) {
    if (request == null) {
      return "";
    }
    return nullToEmpty(request.getRemoteAddr());
  }

  private static String nullToEmpty(String s) {
    return s == null ? "" : s;
  }
}
