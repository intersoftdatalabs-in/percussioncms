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

export const ADMIN_MSG = {
  /**
   * Shell page title for Admin tools (#2784 / #2953).
   * Reuses the localized dashboard modern key so operators see "Admin tools"
   * (not "Administration") when top-nav Admin lands on {@code /admin}.
   */
  ADMIN_TITLE: "perc.ui.dashboard.modern@Admin tools",
  TAB_TASKS: "perc.ui.admin@Scheduled Tasks",
  TAB_LOGS: "perc.ui.admin@Execution Logs",
  TAB_NOTIFICATIONS: "perc.ui.admin@Notification Settings",
  
  CREATE_TASK: "perc.ui.admin@Create Task",
  EDIT_TASK: "perc.ui.admin@Edit Task",
  DELETE_TASK: "perc.ui.admin@Delete Task",
  CONFIRM_DELETE_TASK: "perc.ui.admin@Are you sure you want to delete task \"{0}\"?",
  
  TASK_NAME: "perc.ui.admin@Task Name",
  CRON_EXPRESSION: "perc.ui.admin@Cron Expression",
  TASK_TYPE: "perc.ui.admin@Task Type",
  NOTIFY_WHEN: "perc.ui.admin@Notify When",
  EMAIL_ADDRESSES: "perc.ui.admin@Email Addresses",
  NOTIFICATION_TEMPLATE: "perc.ui.admin@Notification Template",
  ENABLED: "perc.ui.admin@Enabled",
  SERVER: "perc.ui.admin@Server",
  
  RUN_NOW: "perc.ui.admin@Run Now",
  /** Inline success notice after Run Now (#8768: was a hardcoded native alert). */
  TASK_TRIGGERED: "perc.ui.admin@Task execution triggered successfully.",
  PURGE_LOGS: "perc.ui.admin@Purge Logs",
  CONFIRM_PURGE_LOGS: "perc.ui.admin@Are you sure you want to purge all execution logs?",
  
  LOG_TIME: "perc.ui.admin@Log Time",
  STATUS: "perc.ui.admin@Status",
  MESSAGE: "perc.ui.admin@Message",
  SERVER_NAME: "perc.ui.admin@Server Name",
  /** Per-log detail affordance (#6160: React replacement for TaskDetailLog.jsp). */
  LOG_START_TIME: "perc.ui.admin@Start Time",
  LOG_END_TIME: "perc.ui.admin@End Time",
  LOG_ELAPSED: "perc.ui.admin@Elapsed (HH:mm:ss)",
  LOG_DETAIL_MESSAGE: "perc.ui.admin@Detail Message",
  LOG_SHOW_DETAILS: "perc.ui.admin@Show log details",
  LOG_HIDE_DETAILS: "perc.ui.admin@Hide log details",
  
  NAME_REQUIRED: "perc.ui.admin@Task name is required.",
  CRON_REQUIRED: "perc.ui.admin@Cron expression is required.",
  TYPE_REQUIRED: "perc.ui.admin@Task type is required.",
  /** Custom task-class input placeholder; reuses the catalogued shell.task key (#8823). */
  TASK_CLASS_NAME_PLACEHOLDER:
    "perc.ui.admin.shell.task@Enter fully-qualified class name",
  /** #8950 JSX externalization. Keys already catalogued except TASK_NO_NOTIFICATION, added by #8950. */
  TASK_CRON_LABEL: "perc.ui.admin.shell.task@Cron:",
  TASK_CLASS_LABEL: "perc.ui.admin.shell.task@Class:",
  TASK_OPTION_PURGE_SCHEDULED_TASK_LOG:
    "perc.ui.admin.shell.task.option@Purge Scheduled Task Log",
  TASK_OPTION_RUN_EDITION: "perc.ui.admin.shell.task.option@Run Edition",
  TASK_OPTION_PURGE_REVISIONS: "perc.ui.admin.shell.task.option@Purge Revisions",
  TASK_OPTION_RUN_COMMAND: "perc.ui.admin.shell.task.option@Run Command",
  TASK_OPTION_PURGE_PUBLISHING_LOG:
    "perc.ui.admin.shell.task.option@Purge Publishing Log",
  TASK_OPTION_PURGE_EXPIRED_LOG:
    "perc.ui.admin.shell.task.option@Purge Expired Log",
  TASK_OPTION_CUSTOM: "perc.ui.admin.shell.task.option@Custom...",
  TASK_NO_NOTIFICATION: "perc.ui.admin.shell.task.option@-- No Notification --",
  /** #9097 JSX externalization (multi-line/expression text). */
  TASK_TYPE_EXTENSION_CLASS: "perc.ui.admin@Task Type (Extension Class)",
  TASK_SEND_ALERTS: "perc.ui.admin@Send Alerts",
  TASK_EDIT: "perc.ui.admin.shell.task@Edit",
  TASK_DELETE: "perc.ui.admin.shell.task@Delete",
  
  TEMPLATE_NAME: "perc.ui.admin@Template Name",
  SUBJECT: "perc.ui.admin@Subject",
  BODY: "perc.ui.admin@Body",
  SAVE: "perc.ui.admin@Save",
  CANCEL: "perc.ui.admin@Cancel",
  LOADING: "perc.ui.admin@Loading...",
  ERROR_GENERIC: "perc.ui.admin@An unexpected error occurred.",

  /** System tools tab chrome */
  TAB_TOOLS: "perc.ui.admin@System Tools",
  TOOL_CONSISTENCY: "perc.ui.admin.tools@Consistency Checker",
  TOOL_SECURITY_AUDIT: "perc.ui.admin.tools@Security Audit Log",
  TOOL_AUTH_READINESS: "perc.ui.admin.tools@Auth & MFA Readiness",
  TOOL_SERVER_CONSOLE: "perc.ui.admin.tools@Server Console",
  /** Unified Doctor + Variant Migration tools (#8197, #8176) */
  TOOL_DOCTOR: "perc.ui.admin.tools@Doctor",
  TOOL_VARIANT_MIGRATION: "perc.ui.admin.tools@Variant Migration",

  DOCTOR_TITLE: "perc.ui.admin.doctor@Doctor",
  DOCTOR_DESCRIPTION:
    "perc.ui.admin.doctor@Run diagnostics, cleanups, and repository fixes with dry-run preview. Requires the Admin role.",
  DOCTOR_DIAGNOSTICS_TITLE: "perc.ui.admin.doctor@Diagnostics & Cleanups",
  DOCTOR_COMMAND_LABEL: "perc.ui.admin.doctor@Command",
  DOCTOR_RUN_COMMAND: "perc.ui.admin.doctor@Run command",
  DOCTOR_PREVIEW_COMMAND: "perc.ui.admin.doctor@Preview (dry run)",
  DOCTOR_APPLY_COMMAND: "perc.ui.admin.doctor@Confirm & Apply",
  DOCTOR_COMMANDS_LOADING: "perc.ui.admin.doctor@Loading commands...",
  DOCTOR_COMMANDS_EMPTY: "perc.ui.admin.doctor@No doctor commands are available.",
  DOCTOR_FIXES_TITLE: "perc.ui.admin.doctor@Repository Fixes",
  DOCTOR_FIXES_DESCRIPTION:
    "perc.ui.admin.doctor@Preview and apply PSRxFix repository/DB repair modules. Requires the Admin role.",
  DOCTOR_PREVIEW: "perc.ui.admin.doctor@Preview",
  DOCTOR_EXECUTE: "perc.ui.admin.doctor@Confirm & Run",
  DOCTOR_RESET: "perc.ui.admin.doctor@Reset",
  DOCTOR_FIXES_EMPTY:
    "perc.ui.admin.doctor@No repository fix modules are available.",
  DOCTOR_NO_CHANGES: "perc.ui.admin.doctor@No changes reported.",
  DOCTOR_FORBIDDEN:
    "perc.ui.admin.doctor@You do not have permission to run Doctor.",
  DOCTOR_COL_FIX: "perc.ui.admin.doctor@Fix",
  DOCTOR_COL_STATUS: "perc.ui.admin.doctor@Status",
  DOCTOR_COL_ITEM: "perc.ui.admin.doctor@Item",
  DOCTOR_COL_MESSAGE: "perc.ui.admin.doctor@Message",

  VARIANT_TITLE: "perc.ui.admin.variantmigration@Variant Migration",
  VARIANT_DESCRIPTION:
    "perc.ui.admin.variantmigration@Convert legacy XSL variants into shared templates. Requires the Admin role.",
  VARIANT_CONVERT: "perc.ui.admin.variantmigration@Convert",
  VARIANT_EMPTY:
    "perc.ui.admin.variantmigration@No migratable variants were found.",
  VARIANT_NO_RESULTS:
    "perc.ui.admin.variantmigration@No variants were converted.",
  VARIANT_BACK:
    "perc.ui.admin.variantmigration@Back to Variants Selection",
  VARIANT_FORBIDDEN:
    "perc.ui.admin.variantmigration@You do not have permission to migrate variants.",
  VARIANT_COL_SELECTED: "perc.ui.admin.variantmigration@Selected",
  /** Row-checkbox accessible name (a11y nit, #8244). Arg {0} is the variant name. */
  VARIANT_ROW_SELECT: "perc.ui.admin.variantmigration@Select variant {0}",
  VARIANT_COL_NAME: "perc.ui.admin.variantmigration@Variant Name",
  VARIANT_COL_TEMPLATE: "perc.ui.admin.variantmigration@Template Name",
  VARIANT_COL_RESOURCE: "perc.ui.admin.variantmigration@Resource",
  VARIANT_COL_CONTENT_TYPES: "perc.ui.admin.variantmigration@Content Type IDs",
  VARIANT_COL_STATUS: "perc.ui.admin.variantmigration@Status",
  VARIANT_PROCESSED: "perc.ui.admin.variantmigration@Already Processed",
  VARIANT_RESULTS: "perc.ui.admin.variantmigration@Conversion Results",
  /**
   * Isolated tab/tool failure (#3195 / peer #3229). Arg {0} is the section label.
   */
  SECTION_LOAD_FAILED:
    "perc.ui.admin@Unable to load {0}. Other Admin tabs remain available.",

  /** Security Audit Log viewer (Phase 4 / #2619) */
  AUDIT_TITLE: "perc.ui.admin.auditlog@Security Audit Log",
  AUDIT_DESCRIPTION:
    "perc.ui.admin.auditlog@Review durable system security audit events. Requires Admin or the sys_securityAuditLogViewer role property.",
  AUDIT_FILTER_FROM: "perc.ui.admin.auditlog@From",
  AUDIT_FILTER_TO: "perc.ui.admin.auditlog@To",
  AUDIT_FILTER_MODULE: "perc.ui.admin.auditlog@Module",
  /** Module filter example input (#8823): language-neutral audit module code token. */
  AUDIT_FILTER_MODULE_PLACEHOLDER: "perc.ui.admin.auditlog@AUTH",
  AUDIT_FILTER_EVENT_TYPE: "perc.ui.admin.auditlog@Event type",
  AUDIT_FILTER_OUTCOME: "perc.ui.admin.auditlog@Outcome",
  AUDIT_FILTER_ACTOR: "perc.ui.admin.auditlog@Actor",
  AUDIT_FILTER_ALL: "perc.ui.admin.auditlog@All",
  AUDIT_APPLY_FILTERS: "perc.ui.admin.auditlog@Apply filters",
  AUDIT_RESET_FILTERS: "perc.ui.admin.auditlog@Reset",
  /** Quick filter presets for SSO/SCIM audit modules (#9238). */
  AUDIT_PRESETS_LABEL: "perc.ui.admin.auditlog@Quick filters",
  AUDIT_PRESET_SSO: "perc.ui.admin.auditlog@SSO events",
  AUDIT_PRESET_SCIM: "perc.ui.admin.auditlog@SCIM events",
  AUDIT_PAGE_SIZE: "perc.ui.admin.auditlog@Page size",
  AUDIT_PREV: "perc.ui.admin.auditlog@Previous",
  AUDIT_NEXT: "perc.ui.admin.auditlog@Next",
  /** Args: {0}=start, {1}=end, {2}=total */
  AUDIT_PAGE_SUMMARY: "perc.ui.admin.auditlog@Showing {0}–{1} of {2}",
  AUDIT_EMPTY: "perc.ui.admin.auditlog@No audit log entries match the current filters.",
  AUDIT_FORBIDDEN:
    "perc.ui.admin.auditlog@You do not have permission to view the security audit log.",
  AUDIT_EXPORT_CSV: "perc.ui.admin.auditlog@Export CSV",
  AUDIT_EXPORT_JSON: "perc.ui.admin.auditlog@Export JSON",
  AUDIT_EXPORT_LABEL: "perc.ui.admin.auditlog@Export audit log",
  AUDIT_EXPORTING: "perc.ui.admin.auditlog@Exporting…",
  AUDIT_EXPORT_FAILED: "perc.ui.admin.auditlog@Audit log export failed.",
  AUDIT_DETAIL_TITLE: "perc.ui.admin.auditlog@Entry detail",
  AUDIT_COL_TIME: "perc.ui.admin.auditlog@Time",
  AUDIT_COL_MODULE: "perc.ui.admin.auditlog@Module",
  AUDIT_COL_EVENT_TYPE: "perc.ui.admin.auditlog@Event type",
  AUDIT_COL_OUTCOME: "perc.ui.admin.auditlog@Outcome",
  AUDIT_COL_ACTOR: "perc.ui.admin.auditlog@Actor",
  AUDIT_COL_TARGET: "perc.ui.admin.auditlog@Target",
  AUDIT_COL_USER_MESSAGE: "perc.ui.admin.auditlog@User message",
  AUDIT_COL_LOG_MESSAGE: "perc.ui.admin.auditlog@Log message",
  AUDIT_COL_ID: "perc.ui.admin.auditlog@Audit ID",
  AUDIT_COL_SOURCE_IP: "perc.ui.admin.auditlog@Source IP",
  AUDIT_COL_SERVER: "perc.ui.admin.auditlog@Server",

  /** Server Console tool (#8175: React replacement for ui/admin/console.jsp) */
  SERVER_CONSOLE_DESCRIPTION:
    "perc.ui.admin.serverconsole@Run Rhythmyx server console commands. Requires the Admin role; every command executes with server privileges.",
  SERVER_CONSOLE_COMMAND_LABEL: "perc.ui.admin.serverconsole@Command",
  SERVER_CONSOLE_PLACEHOLDER: "perc.ui.admin.serverconsole@e.g. show version",
  SERVER_CONSOLE_RUN: "perc.ui.admin.serverconsole@Run",
  SERVER_CONSOLE_RUNNING: "perc.ui.admin.serverconsole@Running…",
  SERVER_CONSOLE_APPEND: "perc.ui.admin.serverconsole@Append command output",
  SERVER_CONSOLE_CLEAR: "perc.ui.admin.serverconsole@Clear",
  SERVER_CONSOLE_COPY: "perc.ui.admin.serverconsole@Copy",
  SERVER_CONSOLE_EMPTY:
    "perc.ui.admin.serverconsole@No commands run yet. Enter a command above and press Enter.",
  /** Arg {0} is the number of history entries shown. */
  SERVER_CONSOLE_HISTORY: "perc.ui.admin.serverconsole@{0} command(s) in history",

  /** Auth & MFA Readiness tool (Milestone 1) */
  AUTH_READINESS_TITLE: "perc.ui.admin.authreadiness@Auth & MFA Readiness",
  AUTH_READINESS_DESCRIPTION:
    "perc.ui.admin.authreadiness@Inspect transactional auth mail, WebAuthn origins, cluster encryption key fingerprint, schema tables, and account email/MFA coverage before enforcing MFA.",
  AUTH_READINESS_REFRESH: "perc.ui.admin.authreadiness@Refresh",
  /** Readiness report download buttons (#9566). */
  AUTH_READINESS_EXPORT_JSON: "perc.ui.admin.authreadiness@Download JSON",
  AUTH_READINESS_EXPORT_CSV: "perc.ui.admin.authreadiness@Download CSV",
  AUTH_READINESS_EXPORTING: "perc.ui.admin.authreadiness@Exporting…",
  AUTH_READINESS_FORBIDDEN:
    "perc.ui.admin.authreadiness@Admin role is required to view authentication readiness.",
  AUTH_READINESS_OVERALL_STATUS: "perc.ui.admin.authreadiness@Overall status",
  AUTH_READINESS_MFA_MODE: "perc.ui.admin.authreadiness@MFA mode",
  AUTH_READINESS_PASSWORD_POLICY: "perc.ui.admin.authreadiness@Min password length",
  AUTH_READINESS_KEY_FINGERPRINT: "perc.ui.admin.authreadiness@Cluster key fingerprint",
  AUTH_READINESS_TOTAL_ACCOUNTS: "perc.ui.admin.authreadiness@Total accounts",
  AUTH_READINESS_READY_ACCOUNTS: "perc.ui.admin.authreadiness@Ready accounts",
  AUTH_READINESS_MFA_ENROLLED: "perc.ui.admin.authreadiness@MFA enrolled",
  AUTH_READINESS_EMAIL_ISSUES: "perc.ui.admin.authreadiness@Email issues",
  AUTH_READINESS_INFRA_TITLE: "perc.ui.admin.authreadiness@Infrastructure prerequisites",
  AUTH_READINESS_COL_CHECK: "perc.ui.admin.authreadiness@Check",
  AUTH_READINESS_COL_STATUS: "perc.ui.admin.authreadiness@Status",
  AUTH_READINESS_COL_SUMMARY: "perc.ui.admin.authreadiness@Summary",
  AUTH_READINESS_COL_REMEDIATION: "perc.ui.admin.authreadiness@Remediation",
  AUTH_READINESS_MAIL_TEST_TITLE: "perc.ui.admin.authreadiness@Send test auth email",
  AUTH_READINESS_MAIL_TEST_LABEL: "perc.ui.admin.authreadiness@Recipient email",
  /** Example recipient address placeholder (#9203). */
  AUTH_READINESS_MAIL_TEST_PLACEHOLDER:
    "perc.ui.admin.authreadiness@admin@example.com",
  AUTH_READINESS_MAIL_TEST_SEND: "perc.ui.admin.authreadiness@Send test email",
  AUTH_READINESS_MAIL_TEST_SENDING: "perc.ui.admin.authreadiness@Sending…",
  AUTH_READINESS_ACCOUNTS_TITLE: "perc.ui.admin.authreadiness@Accounts requiring remediation",
  AUTH_READINESS_ISSUE_FILTER: "perc.ui.admin.authreadiness@Filter by issue",
  AUTH_READINESS_FILTER_ALL: "perc.ui.admin.authreadiness@All issues",
  AUTH_READINESS_NO_ISSUES:
    "perc.ui.admin.authreadiness@All evaluated accounts satisfy email and MFA readiness checks.",
  AUTH_READINESS_COL_USER: "perc.ui.admin.authreadiness@User",
  AUTH_READINESS_COL_PROVIDER: "perc.ui.admin.authreadiness@Provider",
  AUTH_READINESS_COL_EMAIL: "perc.ui.admin.authreadiness@Email",
  AUTH_READINESS_COL_VERIFIED: "perc.ui.admin.authreadiness@Verified",
  AUTH_READINESS_COL_FACTORS: "perc.ui.admin.authreadiness@MFA factors",
  AUTH_READINESS_COL_ISSUES: "perc.ui.admin.authreadiness@Issues",
  AUTH_READINESS_COL_ACTIONS: "perc.ui.admin.authreadiness@Actions",
  AUTH_READINESS_RECOVER_BTN: "perc.ui.admin.authreadiness@Recover MFA",
  /** SSO provider health section (#9276): SAML certificate expiry + OIDC completeness. */
  AUTH_READINESS_SSO_TITLE: "perc.ui.admin.authreadiness@SSO provider health",
  AUTH_READINESS_SSO_HINT:
    "perc.ui.admin.authreadiness@Enabled SAML certificates expiring within 30 days and incomplete OIDC settings are reported above. Open SSO Providers to refresh metadata or replace certificates.",
  AUTH_READINESS_SSO_OPEN_BTN: "perc.ui.admin.authreadiness@Open SSO Providers",
  /** SCIM bearer token expiry hint (#9433) shown alongside the SSO provider health section. */
  AUTH_READINESS_SCIM_HINT:
    "perc.ui.admin.authreadiness@Enabled SCIM provisioning bearer tokens expiring within 30 days or already expired are reported above. Open SSO Providers and use SCIM Provisioning to rotate or revoke tokens.",
  AUTH_RECOVERY_TITLE: "perc.ui.admin.authreadiness@Break-glass MFA recovery",
  AUTH_RECOVERY_DESC:
    "perc.ui.admin.authreadiness@Assist a user who lost all authenticators and recovery codes after confirming their identity out-of-band. Every action is written to the security audit log and invalidates active sessions upon reset.",
  AUTH_RECOVERY_TARGET_LABEL: "perc.ui.admin.authreadiness@Target username",
  AUTH_RECOVERY_NOTE_LABEL:
    "perc.ui.admin.authreadiness@Identity verification note (min 10 chars)",
  AUTH_RECOVERY_NOTE_PLACEHOLDER:
    "perc.ui.admin.authreadiness@e.g. Verified via video call and manager approval ticket #1234",
  AUTH_RECOVERY_IMMEDIATE_LABEL:
    "perc.ui.admin.authreadiness@Reset MFA factors immediately without sending email link",
  AUTH_RECOVERY_SUBMIT: "perc.ui.admin.authreadiness@Initiate break-glass recovery",
  AUTH_RECOVERY_SUBMITTING: "perc.ui.admin.authreadiness@Processing recovery…",

  /** Admin passkey & MFA factor inspector with selective revocation (#9240) */
  AUTH_FACTOR_TITLE: "perc.ui.admin.authreadiness@Factor inspector",
  AUTH_FACTOR_DESC:
    "perc.ui.admin.authreadiness@Look up a user's enrolled passkeys and authenticator app. Credential secrets are never shown. Every revocation or reset requires recent step-up verification and is written to the security audit log.",
  AUTH_FACTOR_TARGET_LABEL: "perc.ui.admin.authreadiness@Username to inspect",
  AUTH_FACTOR_INSPECT_BTN: "perc.ui.admin.authreadiness@Inspect factors",
  AUTH_FACTOR_NO_PASSKEYS:
    "perc.ui.admin.authreadiness@No passkeys enrolled for this user.",
  AUTH_FACTOR_NO_TOTP:
    "perc.ui.admin.authreadiness@No authenticator app enrolled for this user.",
  AUTH_FACTOR_PASSKEYS_TITLE: "perc.ui.admin.authreadiness@Passkeys",
  AUTH_FACTOR_TOTP_TITLE: "perc.ui.admin.authreadiness@Authenticator app (TOTP)",
  AUTH_FACTOR_COL_CREATED: "perc.ui.admin.authreadiness@Created at",
  AUTH_FACTOR_COL_LAST_USED: "perc.ui.admin.authreadiness@Last used at",
  AUTH_FACTOR_REVOKE_BTN: "perc.ui.admin.authreadiness@Revoke passkey",
  AUTH_FACTOR_REVOKE_CONFIRM: "perc.ui.admin.authreadiness@Confirm revoke",
  AUTH_FACTOR_CANCEL_BTN: "perc.ui.admin.authreadiness@Cancel",
  AUTH_FACTOR_RESET_TOTP_BTN: "perc.ui.admin.authreadiness@Reset authenticator app",
  AUTH_FACTOR_RESET_CONFIRM: "perc.ui.admin.authreadiness@Confirm reset",
  AUTH_FACTOR_BUSY_REVOKE: "perc.ui.admin.authreadiness@Revoking…",
  AUTH_FACTOR_BUSY_RESET: "perc.ui.admin.authreadiness@Resetting…",
  AUTH_FACTOR_RECOVERY_CODES:
    "perc.ui.admin.authreadiness@Unused recovery codes remaining",
  AUTH_FACTOR_TARGET_REQUIRED:
    "perc.ui.admin.authreadiness@Target username is required.",
  /** Admin trusted-device inspection/revocation (#9402) */
  AUTH_FACTOR_TRUSTED_TITLE: "perc.ui.profile.modern@Trusted devices",
  AUTH_FACTOR_TRUSTED_DESC:
    "perc.ui.admin.authreadiness@Remembered devices can skip two-step verification for this user. Revoking a device requires recent step-up verification and is written to the security audit log.",
  AUTH_FACTOR_TRUSTED_EMPTY:
    "perc.ui.admin.authreadiness@No trusted devices registered for this user.",
  AUTH_FACTOR_TRUSTED_SINCE: "perc.ui.profile.modern@Trusted since {0}",
  AUTH_FACTOR_TRUSTED_EXPIRES: "perc.ui.profile.modern@Expires {0}",
  AUTH_FACTOR_TRUSTED_REVOKE_BTN: "perc.ui.profile.modern@Revoke",
  AUTH_FACTOR_TRUSTED_REVOKE_ALL_BTN: "perc.ui.profile.modern@Revoke all",
  AUTH_FACTOR_TRUSTED_CONFIRM_REVOKE_ALL:
    "perc.ui.admin.authreadiness@Confirm revoke all",
  /** Admin per-user account security policy & MFA cohort management (#9400) */
  AUTH_POLICY_TITLE: "perc.ui.admin.authreadiness@Account security policy",
  AUTH_POLICY_DESC:
    "perc.ui.admin.authreadiness@Set the account policy and MFA enforcement cohort for this user. Changes require confirmation, recent step-up verification, and are written to the security audit log.",
  AUTH_POLICY_ACCOUNT_POLICY_LABEL:
    "perc.ui.admin.authreadiness@Account policy",
  AUTH_POLICY_OPT_INTERACTIVE:
    "perc.ui.admin.authreadiness@Interactive MFA required",
  AUTH_POLICY_OPT_SSO: "perc.ui.admin.authreadiness@SSO external MFA",
  AUTH_POLICY_OPT_SERVICE:
    "perc.ui.admin.authreadiness@Non-interactive service",
  AUTH_POLICY_COHORT_LABEL:
    "perc.ui.admin.authreadiness@MFA enforcement cohort",
  AUTH_POLICY_COHORT_INVALID:
    "perc.ui.admin.authreadiness@Cohort must be 1-64 characters: letters, digits, \".\", \"_\" or \"-\", starting with a letter or digit.",
  AUTH_POLICY_SAVE_BTN: "perc.ui.admin.authreadiness@Save policy",
  AUTH_POLICY_SAVE_CONFIRM: "perc.ui.admin.authreadiness@Confirm save policy",
  AUTH_POLICY_UPDATED: "perc.ui.admin.authreadiness@Account policy updated.",
  AUTH_POLICY_SYSTEM_USER:
    "perc.ui.admin.authreadiness@System service accounts cannot have their account policy changed.",
  /** PR #9758 additions to the unified #9400 policy editor. */
  AUTH_POLICY_COHORT_PLACEHOLDER:
    "perc.ui.admin.authreadiness@Leave blank for no cohort",
  AUTH_POLICY_BUSY_SAVE: "perc.ui.admin.authreadiness@Saving…",
  AUTH_POLICY_SYSTEM_READONLY:
    "perc.ui.admin.authreadiness@System service accounts keep the forced non-interactive service policy and cannot be changed here.",
  AUTH_POLICY_CURRENT: "perc.ui.admin.authreadiness@Current policy",
  /** Admin SSO account-link inspection/force-unlink (#9401) */
  AUTH_FACTOR_SSO_LINKS_TITLE:
    "perc.ui.admin.authreadiness@Linked SSO accounts",
  AUTH_FACTOR_SSO_LINKS_DESC:
    "perc.ui.admin.authreadiness@External identities linked to this user's account. Force-unlinking requires recent step-up verification and is written to the security audit log.",
  AUTH_FACTOR_SSO_LINKS_EMPTY:
    "perc.ui.admin.authreadiness@No linked SSO accounts for this user.",
  AUTH_FACTOR_SSO_UNLINK_BTN: "perc.ui.profile.modern@Unlink",
  AUTH_FACTOR_SSO_UNLINK_CONFIRM: "perc.ui.profile.modern@Confirm unlink",
  AUTH_FACTOR_SSO_LINKED_AT: "perc.ui.profile.modern@Linked {0}",
  /** Admin active SSO session inspection & force sign-out everywhere (#9657) */
  AUTH_FACTOR_SSO_SESSIONS_TITLE:
    "perc.ui.admin.authreadiness@Active SSO sessions",
  AUTH_FACTOR_SSO_SESSIONS_DESC:
    "perc.ui.admin.authreadiness@SSO sign-in sessions registered for this user across all cluster nodes. Signing out everywhere requires recent step-up verification, terminates active sessions, clears the registrations, and is written to the security audit log.",
  AUTH_FACTOR_SSO_SESSIONS_EMPTY:
    "perc.ui.admin.authreadiness@No active SSO sessions registered for this user.",
  AUTH_FACTOR_SSO_SESSION_REF:
    "perc.ui.admin.authreadiness@Ref {0}",
  AUTH_FACTOR_SSO_SIGN_OUT_ALL_BTN:
    "perc.ui.admin.authreadiness@Sign out all sessions",
  AUTH_FACTOR_SSO_SIGN_OUT_ALL_CONFIRM:
    "perc.ui.admin.authreadiness@Confirm sign out all",
  /** Admin single-session SSO revocation (#9951) */
  AUTH_FACTOR_SSO_SESSION_REVOKE_BTN: "perc.ui.profile.modern@Revoke",
  AUTH_FACTOR_SSO_SESSION_CONFIRM_PROMPT:
    "perc.ui.admin.authreadiness@Revoke this SSO session? Other sessions for this user stay signed in.",
  AUTH_FACTOR_SSO_SESSION_REVOKE_CONFIRM: "perc.ui.profile.modern@Confirm revoke",

  /** Package Manager tab & grid (#8046 / #8052) */
  TAB_PACKAGES: "perc.ui.admin@Packages",
  PKG_TITLE: "perc.ui.admin.packages@Package Manager",
  PKG_DESCRIPTION:
    "perc.ui.admin.packages@Inspect installed CMS packages, upload and install .ppkg archives, build new packages from design objects, view package elements, export packages, verify integrity, reapply configuration or community visibility, convert unlocked packages to source, or uninstall user packages.",
  PKG_FILTER_LABEL: "perc.ui.admin.packages@Filter packages",
  PKG_FILTER_PLACEHOLDER:
    "perc.ui.admin.packages@Filter by name, publisher, or description...",
  PKG_CATEGORY_FILTER: "perc.ui.admin.packages@Category",
  PKG_CATEGORY_ALL: "perc.ui.admin.packages@All categories",
  PKG_CATEGORY_USER: "perc.ui.admin.packages@User",
  PKG_CATEGORY_SYSTEM: "perc.ui.admin.packages@System",
  PKG_REFRESH: "perc.ui.admin.packages@Refresh",
  PKG_VERIFY: "perc.ui.admin.packages@Verify",
  PKG_UNINSTALL: "perc.ui.admin.packages@Uninstall",
  PKG_CONVERT_TO_SOURCE: "perc.ui.admin.packages@Convert to Source",
  PKG_REAPPLY_CONFIG: "perc.ui.admin.packages@Reapply Configuration",
  PKG_REAPPLY_VISIBILITY: "perc.ui.admin.packages@Reapply Visibility",
  PKG_SELECTED_COUNT: "perc.ui.admin.packages@{0} selected",
  PKG_SELECT_ALL: "perc.ui.admin.packages@Select all selectable packages",
  PKG_SELECT_ROW: "perc.ui.admin.packages@Select package {0}",
  PKG_COL_NAME: "perc.ui.admin.packages@Name",
  PKG_COL_DESC: "perc.ui.admin.packages@Description",
  PKG_COL_PUBLISHER: "perc.ui.admin.packages@Publisher",
  PKG_COL_VERSION: "perc.ui.admin.packages@Version",
  PKG_COL_INSTALL_DATE: "perc.ui.admin.packages@Install Date",
  PKG_COL_INSTALLER: "perc.ui.admin.packages@Installer",
  PKG_COL_PACKAGE_STATUS: "perc.ui.admin.packages@Package Status",
  PKG_COL_CONFIG_STATUS: "perc.ui.admin.packages@Config Status",
  PKG_COL_CATEGORY: "perc.ui.admin.packages@Category",
  PKG_COL_LOCK_STATUS: "perc.ui.admin.packages@Lock Status",
  PKG_EMPTY: "perc.ui.admin.packages@No packages match the current filter.",
  PKG_DISMISS: "perc.ui.admin.packages@Dismiss",
  PKG_CLOSE: "perc.ui.admin.packages@Close",
  PKG_VERIFY_TITLE: "perc.ui.admin.packages@Verify Package: {0}",
  PKG_VERIFY_LOADING: "perc.ui.admin.packages@Verifying package...",
  PKG_VERIFY_SUCCESS_DEFAULT:
    "perc.ui.admin.packages@Package verification completed with no issues.",
  PKG_VERIFY_FAILURE_DEFAULT:
    "perc.ui.admin.packages@Package verification failed with no additional details.",
  PKG_UNINSTALL_TITLE: "perc.ui.admin.packages@Uninstall Package: {0}",
  PKG_UNINSTALL_SYSTEM_GUARD:
    "perc.ui.admin.packages@{0} is a System package and cannot be uninstalled.",
  PKG_UNINSTALL_CONFIRM:
    "perc.ui.admin.packages@Are you sure you want to completely remove {0} and all of its components and configuration files?",
  PKG_UNINSTALL_CHECKING_DEPS:
    "perc.ui.admin.packages@Checking package dependencies...",
  PKG_UNINSTALL_DEPS_FOUND:
    "perc.ui.admin.packages@Dependencies were found for {0}. Review the warnings below before proceeding:",
  PKG_UNINSTALL_RUNNING: "perc.ui.admin.packages@Uninstalling package...",
  PKG_UNINSTALL_PROCEED: "perc.ui.admin.packages@Confirm Uninstall",
  PKG_UNINSTALL_CONTINUE: "perc.ui.admin.packages@Uninstall Anyway",
  PKG_UNINSTALL_DONE: "perc.ui.admin.packages@Uninstall completed.",
  PKG_UNINSTALL_FAILED:
    "perc.ui.admin.packages@Uninstall completed with errors. Review the messages below.",
  PKG_CONVERT_TITLE: "perc.ui.admin.packages@Convert to Source: {0}",
  PKG_CONVERT_LOCKED_GUARD:
    "perc.ui.admin.packages@{0} is locked and cannot be converted to source.",
  PKG_CONVERT_CONFIRM:
    "perc.ui.admin.packages@Convert {0} to a source package? This allows editing its definition in Developer tools.",
  PKG_CONVERT_RUNNING: "perc.ui.admin.packages@Converting package to source...",
  PKG_CONVERT_SUBMIT: "perc.ui.admin.packages@Convert to Source",
  PKG_REAPPLY_RUNNING: "perc.ui.admin.packages@Applying...",
  PKG_REAPPLY_CONFIG_OK:
    "perc.ui.admin.packages@Configuration reapplied successfully.",
  PKG_REAPPLY_VISIBILITY_OK:
    "perc.ui.admin.packages@Visibility reapplied successfully.",
  PKG_MSG_TYPE: "perc.ui.admin.packages@Type",
  PKG_MSG_BODY: "perc.ui.admin.packages@Message",
  PKG_SUBTAB_PACKAGES: "perc.ui.admin.packages@Installed Packages",
  PKG_SUBTAB_VISIBILITY: "perc.ui.admin.packages@Visibility",
  PKG_VIS_MODE_LABEL: "perc.ui.admin.packages@Visibility view mode",
  PKG_VIS_BY_PACKAGE: "perc.ui.admin.packages@By Package",
  PKG_VIS_BY_COMMUNITY: "perc.ui.admin.packages@By Community",
  PKG_VIS_MASTER_FILTER: "perc.ui.admin.packages@Filter items",
  PKG_VIS_MASTER_FILTER_PKG_PLACEHOLDER:
    "perc.ui.admin.packages@Filter packages...",
  PKG_VIS_MASTER_FILTER_COMM_PLACEHOLDER:
    "perc.ui.admin.packages@Filter communities...",
  PKG_VIS_PACKAGES_LIST: "perc.ui.admin.packages@Packages",
  PKG_VIS_COMMUNITIES_LIST: "perc.ui.admin.packages@Communities",
  PKG_VIS_NO_MASTER_MATCH: "perc.ui.admin.packages@No matching items.",
  PKG_VIS_SELECT_PROMPT:
    "perc.ui.admin.packages@Select an item from the list to manage its visibility assignments.",
  PKG_VIS_EDITING_PACKAGE:
    "perc.ui.admin.packages@Communities for package: {0}",
  PKG_VIS_EDITING_COMMUNITY:
    "perc.ui.admin.packages@Packages for community: {0}",
  PKG_VIS_AVAILABLE_COMMS: "perc.ui.admin.packages@Available communities",
  PKG_VIS_ASSIGNED_COMMS: "perc.ui.admin.packages@Assigned communities",
  PKG_VIS_AVAILABLE_PKGS: "perc.ui.admin.packages@Available packages",
  PKG_VIS_ASSIGNED_PKGS: "perc.ui.admin.packages@Assigned packages",
  PKG_VIS_ADD: "perc.ui.admin.packages@Add",
  PKG_VIS_ADD_ALL: "perc.ui.admin.packages@Add all",
  PKG_VIS_REMOVE: "perc.ui.admin.packages@Remove",
  PKG_VIS_REMOVE_ALL: "perc.ui.admin.packages@Remove all",
  PKG_VIS_DIRTY_INDICATOR: "perc.ui.admin.packages@Unsaved changes",
  PKG_VIS_SAVE: "perc.ui.admin.packages@Save Visibility",
  PKG_VIS_SAVING: "perc.ui.admin.packages@Saving...",
  PKG_VIS_RESET: "perc.ui.admin.packages@Discard Changes",
  PKG_VIS_SAVE_OK:
    "perc.ui.admin.packages@Visibility associations saved successfully.",
  PKG_UPLOAD: "perc.ui.admin.packages@Upload & Install .ppkg",
  PKG_UPLOAD_TITLE:
    "perc.ui.admin.packages@Upload & Install .ppkg Package",
  PKG_UPLOAD_DESCRIPTION:
    "perc.ui.admin.packages@Select a .ppkg package archive to upload and install on the server.",
  PKG_UPLOAD_FILE_LABEL:
    "perc.ui.admin.packages@Package file (.ppkg)",
  PKG_UPLOAD_NO_FILE:
    "perc.ui.admin.packages@Choose a .ppkg file to upload.",
  PKG_UPLOAD_INVALID_EXTENSION:
    "perc.ui.admin.packages@Only .ppkg package files can be uploaded.",
  PKG_UPLOAD_SUBMIT: "perc.ui.admin.packages@Upload & Install",
  PKG_UPLOAD_RUNNING:
    "perc.ui.admin.packages@Uploading and installing package...",
  PKG_UPLOAD_DONE:
    "perc.ui.admin.packages@Package uploaded and installed successfully.",
  PKG_UPLOAD_FAILED:
    "perc.ui.admin.packages@Package upload or install failed.",
  PKG_ELEMENTS: "perc.ui.admin.packages@View Elements",
  PKG_ELEMENTS_TITLE:
    "perc.ui.admin.packages@Package Elements: {0}",
  PKG_ELEMENTS_LOADING:
    "perc.ui.admin.packages@Loading package elements...",
  PKG_ELEMENTS_EMPTY:
    "perc.ui.admin.packages@This package has no recorded elements.",
  PKG_ELEMENTS_COL_TYPE: "perc.ui.admin.packages@Element Type",
  PKG_ELEMENTS_COL_GUID: "perc.ui.admin.packages@Object GUID",
  PKG_ELEMENTS_COL_VERSION: "perc.ui.admin.packages@Version",
  PKG_EXPORT: "perc.ui.admin.packages@Export .ppkg",
  PKG_EXPORT_OK: "perc.ui.admin.packages@Package exported as {0}.",
  PKG_EXPORT_FAILED:
    "perc.ui.admin.packages@Package export failed.",
  /** Package Builder (#8549) */
  PKG_SUBTAB_BUILDER: "perc.ui.admin.packages@Package Builder",
  PKG_BUILDER_DESCRIPTION:
    "perc.ui.admin.packages@Author a new .ppkg package from CMS design objects, preview its dependencies, and download the archive.",
  PKG_BUILDER_METADATA_HEADING:
    "perc.ui.admin.packages@Package Metadata",
  PKG_BUILDER_NAME: "perc.ui.admin.packages@Package Name",
  PKG_BUILDER_NAME_PLACEHOLDER:
    "perc.ui.admin.packages@e.g. acme.my.package",
  PKG_BUILDER_PUBLISHER: "perc.ui.admin.packages@Publisher",
  PKG_BUILDER_PUBLISHER_PLACEHOLDER:
    "perc.ui.admin.packages@Publisher name",
  PKG_BUILDER_VERSION: "perc.ui.admin.packages@Version",
  PKG_BUILDER_VERSION_PLACEHOLDER: "perc.ui.admin.packages@1.0.0",
  PKG_BUILDER_DESCRIPTION_LABEL: "perc.ui.admin.packages@Description",
  PKG_BUILDER_DESCRIPTION_PLACEHOLDER:
    "perc.ui.admin.packages@Describe what this package contains",
  PKG_BUILDER_OBJECTS_HEADING: "perc.ui.admin.packages@Design Objects",
  PKG_BUILDER_OBJECT_TYPE_LABEL:
    "perc.ui.admin.packages@Design Object Type",
  PKG_BUILDER_OBJECT_TYPE_PLACEHOLDER:
    "perc.ui.admin.packages@Select design object type",
  PKG_BUILDER_TYPES_LOADING:
    "perc.ui.admin.packages@Loading design object types...",
  PKG_BUILDER_TYPES_ERROR:
    "perc.ui.admin.packages@Failed to load design object types.",
  PKG_BUILDER_OBJECT_FILTER_LABEL:
    "perc.ui.admin.packages@Filter design objects",
  PKG_BUILDER_OBJECT_FILTER_PLACEHOLDER:
    "perc.ui.admin.packages@Filter by name or ID...",
  PKG_BUILDER_OBJECTS_LOADING:
    "perc.ui.admin.packages@Loading design objects...",
  PKG_BUILDER_OBJECTS_EMPTY:
    "perc.ui.admin.packages@No design objects of this type are available.",
  PKG_BUILDER_OBJECTS_ERROR:
    "perc.ui.admin.packages@Failed to load design objects.",
  PKG_BUILDER_SELECT_OBJECT:
    "perc.ui.admin.packages@Select {0}",
  PKG_BUILDER_SELECTED_HEADING:
    "perc.ui.admin.packages@Selected Design Objects ({0})",
  PKG_BUILDER_SELECTED_EMPTY:
    "perc.ui.admin.packages@No design objects selected yet.",
  PKG_BUILDER_REMOVE_SELECTED:
    "perc.ui.admin.packages@Remove {0}",
  PKG_BUILDER_PREVIEW:
    "perc.ui.admin.packages@Preview Dependencies",
  PKG_BUILDER_PREVIEWING:
    "perc.ui.admin.packages@Resolving dependencies...",
  PKG_BUILDER_PREVIEW_HEADING:
    "perc.ui.admin.packages@Dependency Preview",
  PKG_BUILDER_PREVIEW_SUMMARY:
    "perc.ui.admin.packages@{0} resolved design objects",
  PKG_BUILDER_PREVIEW_MISSING:
    "perc.ui.admin.packages@Missing design objects: {0}",
  PKG_BUILDER_PREVIEW_EMPTY:
    "perc.ui.admin.packages@Preview dependencies to see what will be included.",
  PKG_BUILDER_PREVIEW_COL_TYPE: "perc.ui.admin.packages@Type",
  PKG_BUILDER_PREVIEW_COL_NAME: "perc.ui.admin.packages@Name",
  PKG_BUILDER_PREVIEW_COL_DEPENDENCY:
    "perc.ui.admin.packages@Dependency",
  PKG_BUILDER_PREVIEW_COL_INCLUDED: "perc.ui.admin.packages@Included",
  PKG_BUILDER_PREVIEW_INCLUDED_YES:
    "perc.ui.admin.packages@Included",
  PKG_BUILDER_PREVIEW_INCLUDED_NO:
    "perc.ui.admin.packages@Excluded",
  PKG_BUILDER_PREVIEW_FAILED:
    "perc.ui.admin.packages@Failed to resolve package dependencies.",
  PKG_BUILDER_BUILD:
    "perc.ui.admin.packages@Build & Download .ppkg",
  PKG_BUILDER_BUILDING:
    "perc.ui.admin.packages@Building package...",
  PKG_BUILDER_BUILD_OK:
    "perc.ui.admin.packages@Package built as {0}.",
  PKG_BUILDER_BUILD_FAILED:
    "perc.ui.admin.packages@Failed to build package.",
  PKG_BUILDER_NAME_REQUIRED:
    "perc.ui.admin.packages@Package name is required.",
  PKG_BUILDER_SELECTION_REQUIRED:
    "perc.ui.admin.packages@Select at least one design object.",

  /** SSO identity providers tab & panel (#8978, parent #8977 Track A) */
  TAB_SSO: "perc.ui.admin.sso@SSO Providers",
  SSO_TITLE: "perc.ui.admin.sso@SSO Identity Providers",
  SSO_DESCRIPTION:
    "perc.ui.admin.sso@Configure OpenID Connect and SAML 2.0 identity providers for single sign-on. Requires the Admin role; secrets are encrypted at rest and never shown.",
  SSO_ADD: "perc.ui.admin.sso@Add Provider",
  SSO_EDIT: "perc.ui.admin.sso@Edit",
  SSO_TEST: "perc.ui.admin.sso@Test",
  SSO_DELETE: "perc.ui.admin.sso@Delete",
  SSO_CONFIRM_DELETE: "perc.ui.admin.sso@Confirm Delete",
  SSO_DELETE_PROMPT: "perc.ui.admin.sso@Delete provider {0}?",
  SSO_EMPTY: "perc.ui.admin.sso@No SSO identity providers are configured yet.",
  SSO_FORBIDDEN:
    "perc.ui.admin.sso@You do not have permission to manage SSO identity providers.",
  SSO_SAVED: "perc.ui.admin.sso@SSO identity provider saved.",
  SSO_DELETED: "perc.ui.admin.sso@SSO identity provider deleted.",
  SSO_COL_NAME: "perc.ui.admin.sso@Name",
  SSO_COL_TYPE: "perc.ui.admin.sso@Type",
  SSO_COL_POLICY: "perc.ui.admin.sso@Policy",
  SSO_COL_ENABLED: "perc.ui.admin.sso@Enabled",
  SSO_COL_SECRET: "perc.ui.admin.sso@Secret",
  SSO_SECRET_CONFIGURED: "perc.ui.admin.sso@Configured",
  SSO_SECRET_MISSING: "perc.ui.admin.sso@Missing",
  SSO_ENABLED_YES: "perc.ui.admin.sso@Yes",
  SSO_ENABLED_NO: "perc.ui.admin.sso@No",
  SSO_FORM_ID: "perc.ui.admin.sso@Provider ID",
  SSO_FORM_DISPLAY_NAME: "perc.ui.admin.sso@Display Name",
  /** Display order on the sign-in page and provider list (#9567). */
  SSO_FORM_DISPLAY_ORDER: "perc.ui.admin.sso@Display Order (optional)",
  SSO_DISPLAY_ORDER_HELP:
    "perc.ui.admin.sso@Providers with a display order come first, lowest first, in this list and on the sign-in page; providers without one follow in provider ID order, and ties break by provider ID.",
  SSO_ERR_DISPLAY_ORDER:
    "perc.ui.admin.sso@Display order must be a whole number.",
  SSO_FORM_TYPE: "perc.ui.admin.sso@Provider Type",
  SSO_FORM_ENABLED: "perc.ui.admin.sso@Enabled for sign-in",
  SSO_FORM_POLICY: "perc.ui.admin.sso@Login Policy",
  SSO_POLICY_HYBRID: "perc.ui.admin.sso@Hybrid (local passwords remain)",
  SSO_POLICY_SSO_ONLY: "perc.ui.admin.sso@SSO only",
  SSO_FORM_BREAK_GLASS: "perc.ui.admin.sso@Allow break-glass local admin sign-in",
  SSO_FORM_JIT: "perc.ui.admin.sso@Provision new users on first SSO sign-in (JIT)",
  SSO_FORM_ROLE_SYNC_MODE: "perc.ui.admin.sso@SSO Role Sync Mode",
  SSO_ROLE_SYNC_ADDITIVE: "perc.ui.admin.sso@Additive (roles are only added)",
  SSO_ROLE_SYNC_AUTHORITATIVE:
    "perc.ui.admin.sso@Authoritative (mapped roles are revoked when removed at the IdP)",
  SSO_ROLE_SYNC_HELP:
    "perc.ui.admin.sso@In authoritative mode, a mapped CMS role is removed on next sign-in when the user is no longer in the IdP group. The local Admin role and roles that are not mapped by this provider are never removed.",
  SSO_FORM_ISSUER: "perc.ui.admin.sso@Issuer URL",
  SSO_FORM_CLIENT_ID: "perc.ui.admin.sso@Client ID",
  SSO_FORM_CLIENT_SECRET: "perc.ui.admin.sso@Client Secret",
  SSO_FORM_CLIENT_SECRET_KEEP:
    "perc.ui.admin.sso@Leave blank to keep the stored secret.",
  SSO_FORM_SCOPES: "perc.ui.admin.sso@Scopes (space separated)",
  SSO_FORM_TOKEN_AUTH_METHOD: "perc.ui.admin.sso@Token Endpoint Auth Method",
  SSO_TOKEN_AUTH_AUTO: "perc.ui.admin.sso@Automatic (from discovery)",
  SSO_TOKEN_AUTH_BASIC: "perc.ui.admin.sso@Client secret (HTTP Basic header)",
  SSO_TOKEN_AUTH_POST: "perc.ui.admin.sso@Client secret (form body)",
  SSO_TOKEN_AUTH_PRIVATE_KEY_JWT: "perc.ui.admin.sso@Private key JWT (private_key_jwt)",
  SSO_ERR_PRIVATE_KEY_JWT_KEY_REQUIRED:
    "perc.ui.admin.sso@A signing certificate and private key are required for private_key_jwt.",
  SSO_FORM_ENTITY_ID: "perc.ui.admin.sso@IdP Entity ID",
  SSO_FORM_SSO_URL: "perc.ui.admin.sso@IdP SSO URL",
  SSO_FORM_SSO_BINDING: "perc.ui.admin.sso@IdP SSO Binding",
  SSO_FORM_SLO_URL: "perc.ui.admin.sso@IdP SLO URL (optional)",
  SSO_FORM_SLO_BINDING: "perc.ui.admin.sso@IdP SLO Binding",
  SSO_FORM_IDP_CERT: "perc.ui.admin.sso@IdP Signing Certificate",
  SSO_FORM_SIGNING_CERT: "perc.ui.admin.sso@SP Signing Certificate",
  SSO_FORM_SIGNING_KEY: "perc.ui.admin.sso@SP Signing Private Key",
  SSO_FORM_SIGNING_KEY_KEEP:
    "perc.ui.admin.sso@Leave blank to keep the stored private key.",
  SSO_FORM_SIGNING_CLEAR:
    "perc.ui.admin.sso@Clear the SP signing keypair on save",
  SSO_SP_JWKS_ACTIONS_HINT:
    "perc.ui.admin.sso@IdP registration artifacts from the saved SP signing certificate (public key material only).",
  SSO_SP_JWKS_URL_LABEL:
    "perc.ui.admin.sso@SP JWKS URL (public, for IdP JWKS-URI registration)",
  SSO_SP_JWKS_DOWNLOAD:
    "perc.ui.admin.sso@Download SP JWKS (JSON)",
  SSO_SP_CERT_DOWNLOAD:
    "perc.ui.admin.sso@Download signing certificate (PEM)",
  SSO_SP_SECONDARY_CERT_DOWNLOAD:
    "perc.ui.admin.sso@Download secondary SP signing certificate (PEM)",
  SSO_SP_PUBLICATION_FAILED:
    "perc.ui.admin.sso@The SP signing certificate download failed.",
  SSO_FORM_ENCRYPTION_CERT: "perc.ui.admin.sso@SP Encryption Certificate",
  SSO_FORM_ENCRYPTION_KEY: "perc.ui.admin.sso@SP Encryption Private Key",
  SSO_FORM_ENCRYPTION_KEY_KEEP:
    "perc.ui.admin.sso@Leave blank to keep the stored encryption private key.",
  SSO_FORM_ENCRYPTION_CLEAR:
    "perc.ui.admin.sso@Clear the SP encryption keypair on save",
  SSO_MAPPINGS_TITLE: "perc.ui.admin.sso@Claim Role Mappings",
  SSO_MAPPING_CLAIM: "perc.ui.admin.sso@Claim or Attribute",
  SSO_MAPPING_VALUE: "perc.ui.admin.sso@External Value (optional)",
  SSO_MAPPING_ROLE: "perc.ui.admin.sso@CMS Role",
  SSO_MAPPING_ADD: "perc.ui.admin.sso@Add Mapping",
  SSO_MAPPING_REMOVE: "perc.ui.admin.sso@Remove",
  SSO_ERR_ID_REQUIRED: "perc.ui.admin.sso@Provider ID is required.",
  SSO_ERR_ISSUER_REQUIRED: "perc.ui.admin.sso@OIDC issuer URL is required.",
  SSO_ERR_CLIENT_ID_REQUIRED: "perc.ui.admin.sso@Client ID is required.",
  SSO_ERR_CLIENT_SECRET_REQUIRED:
    "perc.ui.admin.sso@Client secret is required for a new provider.",
  SSO_ERR_ENTITY_REQUIRED: "perc.ui.admin.sso@IdP Entity ID is required.",
  SSO_ERR_SSO_URL_REQUIRED: "perc.ui.admin.sso@IdP SSO URL is required.",
  SSO_ERR_IDP_CERT_REQUIRED:
    "perc.ui.admin.sso@IdP signing certificate is required.",
  SSO_ERR_URL_HTTPS:
    "perc.ui.admin.sso@Service URLs must use https (http only for localhost).",
  SSO_ERR_MAPPING_INCOMPLETE:
    "perc.ui.admin.sso@Every mapping needs a claim and a CMS role.",
  SSO_ERR_SIGNING_PAIR:
    "perc.ui.admin.sso@SP signing certificate and private key must be supplied together.",
  SSO_ERR_ENCRYPTION_PAIR:
    "perc.ui.admin.sso@SP encryption certificate and private key must be supplied together, or clear the encryption keypair.",
  SSO_TEST_TITLE: "perc.ui.admin.sso@Configuration Test",
  SSO_TEST_VALID: "perc.ui.admin.sso@Configuration is valid.",
  SSO_TEST_INVALID: "perc.ui.admin.sso@Configuration has problems:",
  SSO_TEST_LIVE: "perc.ui.admin.sso@Test Live",
  SSO_TEST_LIVE_TITLE: "perc.ui.admin.sso@Live Connectivity Test",
  SSO_METADATA_DOWNLOAD: "perc.ui.admin.sso@Download SP Metadata",
  /** OIDC back-channel logout endpoint and JWKS rotation diagnostics (#9192). */
  SSO_JWKS_ACTION: "perc.ui.admin.sso@JWKS Diagnostics",
  SSO_JWKS_BACKCHANNEL_LABEL: "perc.ui.admin.sso@Back-channel logout endpoint",
  SSO_JWKS_FRONTCHANNEL_LABEL: "perc.ui.admin.sso@Front-channel logout endpoint",
  SSO_JWKS_COPY: "perc.ui.admin.sso@Copy",
  SSO_JWKS_COPIED: "perc.ui.admin.sso@Copied",
  SSO_JWKS_KIDS_LABEL: "perc.ui.admin.sso@Cached signing keys (kid)",
  SSO_JWKS_NO_KIDS: "perc.ui.admin.sso@No signing keys are cached yet.",
  SSO_JWKS_LAST_FETCH: "perc.ui.admin.sso@Last fetched",
  SSO_JWKS_NEXT_REFRESH: "perc.ui.admin.sso@Next refresh",
  SSO_JWKS_LAST_ERROR: "perc.ui.admin.sso@Last JWKS error",
  SSO_JWKS_LAST_SIGNATURE_ERROR: "perc.ui.admin.sso@Last signature error",
  SSO_JWKS_REFRESH: "perc.ui.admin.sso@Refresh JWKS",
  SSO_JWKS_NOT_FETCHED: "perc.ui.admin.sso@JWKS has not been fetched yet.",
  SSO_FORM_IDP_CERTS_ADD: "perc.ui.admin.sso@Additional IdP Signing Certificates",
  SSO_FORM_IDP_CERT_ADD: "perc.ui.admin.sso@Add Certificate",
  SSO_FORM_IDP_CERT_EXPIRY: "perc.ui.admin.sso@Expires: {0}",
  SSO_METADATA_IMPORT_LABEL: "perc.ui.admin.sso@IdP Metadata XML",
  SSO_METADATA_IMPORT_BUTTON: "perc.ui.admin.sso@Import Metadata",
  SSO_METADATA_IMPORTED: "perc.ui.admin.sso@IdP metadata imported.",
  SSO_METADATA_REFRESH_LABEL: "perc.ui.admin.sso@IdP Metadata URL (https)",
  SSO_METADATA_REFRESH_BUTTON: "perc.ui.admin.sso@Refresh Metadata",
  SSO_METADATA_REFRESHED: "perc.ui.admin.sso@IdP metadata refreshed.",
  /** Persisted SAML metadata refresh schedule and its last result (#9364). */
  SSO_FORM_METADATA_URL: "perc.ui.admin.sso@IdP Metadata URL (https, optional)",
  SSO_FORM_METADATA_INTERVAL:
    "perc.ui.admin.sso@Metadata Refresh Interval (hours, 0 = manual only)",
  SSO_FORM_METADATA_LAST_REFRESHED: "perc.ui.admin.sso@Last metadata refresh:",
  SSO_FORM_METADATA_LAST_ERROR: "perc.ui.admin.sso@Last metadata refresh error:",
  SSO_ERR_METADATA_INTERVAL:
    "perc.ui.admin.sso@Metadata refresh interval must be a whole number of hours between 0 and 720 (0 = manual refresh only).",
  /** Configurable OIDC claim names and dry-run preview (#9241). */
  SSO_FORM_USERNAME_CLAIM: "perc.ui.admin.sso@Username Claim (optional)",
  SSO_FORM_EMAIL_CLAIM: "perc.ui.admin.sso@Email Claim (optional)",
  SSO_FORM_GROUPS_CLAIM: "perc.ui.admin.sso@Groups Claim (optional)",
  /** OIDC authentication-policy controls (#9318). */
  SSO_FORM_OIDC_PROMPT: "perc.ui.admin.sso@OIDC Prompt (optional)",
  SSO_FORM_ACR_VALUES:
    "perc.ui.admin.sso@Requested acr Values (space separated, optional)",
  SSO_FORM_REQUIRED_ACR:
    "perc.ui.admin.sso@Required acr Values (space separated, optional)",
  SSO_FORM_MAX_AGE: "perc.ui.admin.sso@OIDC Max Age (seconds, optional)",
  SSO_ERR_OIDC_PROMPT:
    "perc.ui.admin.sso@OIDC prompt must be a space-separated combination of none, login, consent, and select_account; none cannot be combined with other values.",
  SSO_ERR_OIDC_MAX_AGE:
    "perc.ui.admin.sso@OIDC max_age must be a whole number of seconds between 0 and 604800.",
  SSO_CLAIM_PREVIEW_TITLE: "perc.ui.admin.sso@Claim Mapping Dry-Run Preview",
  SSO_CLAIM_PREVIEW_LABEL: "perc.ui.admin.sso@Sample Claims JSON",
  SSO_CLAIM_PREVIEW_RUN: "perc.ui.admin.sso@Run Dry-Run Preview",
  SSO_CLAIM_PREVIEW_USERNAME: "perc.ui.admin.sso@Resolved user name",
  SSO_CLAIM_PREVIEW_EMAIL: "perc.ui.admin.sso@Resolved email",
  SSO_CLAIM_PREVIEW_GROUPS: "perc.ui.admin.sso@Group values",
  SSO_CLAIM_PREVIEW_MATCHED: "perc.ui.admin.sso@Matched roles",
  SSO_CLAIM_PREVIEW_UNMATCHED: "perc.ui.admin.sso@Unmatched roles",
  SSO_CLAIM_PREVIEW_NONE: "perc.ui.admin.sso@None",
  SSO_CLAIM_PREVIEW_INVALID_JSON:
    "perc.ui.admin.sso@Sample claims must be a valid JSON object.",
  SSO_CLAIM_PREVIEW_UNRESOLVED:
    "perc.ui.admin.sso@No user name could be resolved from the sample claims.",
  SSO_CLAIM_PREVIEW_NOTICE:
    "perc.ui.admin.sso@Dry-run preview only: no users, roles, or configuration were changed.",
  SSO_CLAIM_PREVIEW_ROLES_UNAVAILABLE:
    "perc.ui.admin.sso@CMS role directory is unavailable; role names are shown as configured without canonicalization.",
  /** SAML claim-mapping dry-run preview (#9564): sample attribute/NameID hint and result copy. */
  SSO_CLAIM_PREVIEW_SAML_LABEL: "perc.ui.admin.sso@Sample SAML Attributes JSON",
  SSO_CLAIM_PREVIEW_SAML_NAMEID: "perc.ui.admin.sso@Sample NameID (optional)",
  SSO_CLAIM_PREVIEW_SAML_HINT:
    "perc.ui.admin.sso@Enter sample SAML attributes as a JSON object (attribute name to a string or array of strings) and an optional NameID. Preview resolves the user name from the stable attribute when configured, otherwise the NameID, and maps roles from the listed attributes.",
  SSO_CLAIM_PREVIEW_SAML_INVALID_JSON:
    "perc.ui.admin.sso@Sample SAML attributes must be a valid JSON object.",
  SSO_CLAIM_PREVIEW_DISPLAY_NAME: "perc.ui.admin.sso@Resolved display name",
  SSO_CLAIM_PREVIEW_SAML_UNRESOLVED:
    "perc.ui.admin.sso@No user name could be resolved from the sample NameID or stable attribute.",
  SSO_CLAIM_REASON_ABSENT:
    "perc.ui.admin.sso@Claim {0} is absent or empty in the sample claims",
  SSO_CLAIM_REASON_VALUE_MISMATCH:
    "perc.ui.admin.sso@Claim {0} does not contain the required value {1}",
  SSO_CLAIM_REASON_UNKNOWN_ROLE:
    "perc.ui.admin.sso@CMS role {0} is not a defined role",
  SSO_CLAIM_REASON_INCOMPLETE:
    "perc.ui.admin.sso@Every mapping needs a source claim and a CMS role",
  /** OIDC discovery auto-import / refresh (#9273). */
  SSO_DISCOVERY_HINT:
    "perc.ui.admin.sso@Populate OIDC endpoints from the issuer discovery document.",
  SSO_DISCOVERY_FETCH: "perc.ui.admin.sso@Fetch from discovery",
  SSO_DISCOVERY_REFRESH: "perc.ui.admin.sso@Refresh discovery",
  SSO_DISCOVERY_BUSY: "perc.ui.admin.sso@Fetching discovery...",
  SSO_DISCOVERY_UPDATED: "perc.ui.admin.sso@Discovery updated {0} field(s).",
  SSO_DISCOVERY_NO_CHANGES: "perc.ui.admin.sso@Discovery returned no changes.",
  SSO_DISCOVERY_CHANGE_LINE: "perc.ui.admin.sso@{0}: {1} -> {2}",
  SSO_DISCOVERY_ISSUER_UNSAVED:
    "perc.ui.admin.sso@Save issuer changes before fetching discovery.",
  SSO_DISCOVERY_ISSUER_CHANGED:
    "perc.ui.admin.sso@The issuer changed during the discovery refresh. Save it and refresh discovery again.",

  /** Secret-redacted configuration bundle export/import (#9568, parent #8977). */
  SSO_BUNDLE_TITLE: "perc.ui.admin.sso@Configuration Bundle",
  SSO_BUNDLE_HINT:
    "perc.ui.admin.sso@Export downloads a secret-redacted backup of every provider. Import previews changes before applying them, and stored secrets are preserved when the bundle contains redacted placeholders.",
  SSO_BUNDLE_EXPORT: "perc.ui.admin.sso@Export Bundle",
  SSO_BUNDLE_IMPORT: "perc.ui.admin.sso@Import Bundle",
  SSO_BUNDLE_FILE_LABEL: "perc.ui.admin.sso@Bundle file (JSON)",
  SSO_BUNDLE_PREVIEW: "perc.ui.admin.sso@Preview Import",
  SSO_BUNDLE_APPLY: "perc.ui.admin.sso@Apply Import",
  SSO_BUNDLE_EXPORTED: "perc.ui.admin.sso@Configuration bundle exported.",
  SSO_BUNDLE_PREVIEWED:
    "perc.ui.admin.sso@Import preview complete. Review the rows below, then apply the import.",
  SSO_BUNDLE_APPLIED: "perc.ui.admin.sso@Import applied.",
  SSO_BUNDLE_INVALID_JSON:
    "perc.ui.admin.sso@The selected file is not a valid JSON object.",
  SSO_BUNDLE_FAILED:
    "perc.ui.admin.sso@The configuration bundle operation failed.",
  SSO_BUNDLE_ACTION_CREATE: "perc.ui.admin.sso@Create",
  SSO_BUNDLE_ACTION_UPDATE: "perc.ui.admin.sso@Update",
  SSO_BUNDLE_ACTION_ERROR: "perc.ui.admin.sso@Error",
  SSO_BUNDLE_SECRET_PRESERVED: "perc.ui.admin.sso@stored secrets preserved",

  /** SAML 2.0 protocol options and secondary SP key rollover (#9317). */
  SSO_FORM_NAMEID_FORMAT: "perc.ui.admin.sso@NameID Format (optional)",
  SSO_FORM_STABLE_ATTRIBUTE: "perc.ui.admin.sso@Stable Attribute (optional)",
  SSO_FORM_TRANSIENT_STABLE_HELP:
    "perc.ui.admin.sso@Transient NameID requires a Stable Attribute; account selection then uses the stable attribute instead of the ephemeral NameID.",
  SSO_ERR_TRANSIENT_STABLE_REQUIRED:
    "perc.ui.admin.sso@The transient NameID format requires a Stable Attribute.",
  SSO_FORM_FORCE_AUTHN: "perc.ui.admin.sso@Force authentication at the IdP (ForceAuthn)",
  /** IdP-initiated (unsolicited) SAML SSO opt-in (#9363): label plus the security warning shown while enabled. */
  SSO_FORM_ALLOW_IDP_INITIATED:
    "perc.ui.admin.sso@Allow IdP-initiated SSO (unsolicited SAML responses)",
  SSO_FORM_ALLOW_IDP_INITIATED_WARNING:
    "perc.ui.admin.sso@Security warning: enabling this accepts SAML assertions sent directly by the IdP without an SP sign-in request (for example from an IdP app tile). Only enable this for a trusted IdP; every assertion is still signature-checked and replay-protected.",
  SSO_FORM_AUTHN_CONTEXT: "perc.ui.admin.sso@Required AuthnContext ClassRef (optional)",
  SSO_FORM_SECONDARY_SIGNING_CERT:
    "perc.ui.admin.sso@Secondary SP Signing Certificate (rollover)",
  SSO_FORM_SECONDARY_SIGNING_KEY: "perc.ui.admin.sso@Secondary SP Signing Private Key",
  SSO_FORM_SECONDARY_SIGNING_KEY_KEEP:
    "perc.ui.admin.sso@Leave blank to keep the stored secondary signing private key.",
  SSO_FORM_SECONDARY_SIGNING_CLEAR:
    "perc.ui.admin.sso@Clear the secondary SP signing keypair on save",
  SSO_FORM_SECONDARY_ENCRYPTION_CERT:
    "perc.ui.admin.sso@Secondary SP Encryption Certificate (rollover)",
  SSO_FORM_SECONDARY_ENCRYPTION_KEY: "perc.ui.admin.sso@Secondary SP Encryption Private Key",
  SSO_FORM_SECONDARY_ENCRYPTION_KEY_KEEP:
    "perc.ui.admin.sso@Leave blank to keep the stored secondary encryption private key.",
  SSO_FORM_SECONDARY_ENCRYPTION_CLEAR:
    "perc.ui.admin.sso@Clear the secondary SP encryption keypair on save",
  SSO_ERR_SECONDARY_SIGNING_PAIR:
    "perc.ui.admin.sso@Secondary SP signing certificate and private key must be supplied together, or clear the secondary signing keypair.",
  SSO_ERR_SECONDARY_ENCRYPTION_PAIR:
    "perc.ui.admin.sso@Secondary SP encryption certificate and private key must be supplied together, or clear the secondary encryption keypair.",
  SSO_FORM_SAML_ROLLOVER_HELP:
    "perc.ui.admin.sso@Secondary SP certificates are published in SP metadata as additional KeyDescriptors so the IdP can trust the new keys before rollover.",
  SSO_FORM_OIDC_ROLLOVER_HELP:
    "perc.ui.admin.sso@The secondary SP signing certificate is published in the SP JWKS document as an additional public key so the IdP can trust the new key before rollover.",

  /** SP keypair promotion (#9799, parent #8977): staged secondary pair becomes primary. */
  SSO_PROMOTE_TO_PRIMARY: "perc.ui.admin.sso@Promote to primary",
  SSO_PROMOTE_CONFIRM_TITLE:
    "perc.ui.admin.sso@Promote staged SP keypair to primary?",
  SSO_PROMOTE_SIGNING_CONFIRM:
    "perc.ui.admin.sso@Promote the staged secondary SP signing keypair to primary? The current primary SP signing certificate and private key are replaced, and the staged pair is cleared. Confirm the IdP already trusts the new certificate before continuing.",
  SSO_PROMOTE_ENCRYPTION_CONFIRM:
    "perc.ui.admin.sso@Promote the staged secondary SP encryption keypair to primary? The current primary SP encryption certificate and private key are replaced, and the staged pair is cleared.",
  SSO_PROMOTE_CONFIRM: "perc.ui.admin.sso@Promote keypair",
  SSO_PROMOTED: "perc.ui.admin.sso@Staged SP keypair promoted to primary.",

  /** Provider-scoped active SSO session inspection and emergency kill switch (#9911, parent #8977). */
  SSO_SESSIONS_COL: "perc.ui.admin.sso@Active sessions",
  SSO_SESSIONS_COUNT: "perc.ui.admin.sso@{0} active",
  SSO_SESSIONS_SIGN_OUT_ALL: "perc.ui.admin.sso@Sign Out All Users",
  SSO_SESSIONS_CONFIRM_PROMPT:
    "perc.ui.admin.sso@Sign out all {0} active SSO sessions for {1}?",
  SSO_SESSIONS_CONFIRM: "perc.ui.admin.sso@Confirm Sign Out All",
  SSO_SESSIONS_REVOKED: "perc.ui.admin.sso@Signed out {0} active sessions for {1}.",

  /** SCIM 2.0 provisioning panel (#9124, parent #8977) */
  SCIM_TITLE: "perc.ui.admin.scim@SCIM Provisioning",
  SCIM_DESCRIPTION:
    "perc.ui.admin.scim@Allow identity providers to provision and deprovision users and groups automatically over SCIM 2.0. Requires the Admin role; the bearer token is stored hashed and shown only once.",
  SCIM_ENABLED: "perc.ui.admin.scim@Enable SCIM provisioning",
  SCIM_BASE_URL: "perc.ui.admin.scim@SCIM base URL",
  SCIM_DISCOVERY_ENDPOINTS: "perc.ui.admin.scim@Discovery endpoints",
  SCIM_TOKEN_STATUS: "perc.ui.admin.scim@Bearer token",
  SCIM_TOKEN_TABLE: "perc.ui.admin.scim@SCIM bearer tokens",
  SCIM_TOKEN_CONFIGURED: "perc.ui.admin.scim@Configured",
  SCIM_TOKEN_MISSING: "perc.ui.admin.scim@Not configured",
  SCIM_TOKEN_CREATED: "perc.ui.admin.scim@Created {0}",
  SCIM_GENERATE_TOKEN: "perc.ui.admin.scim@Generate token",
  SCIM_ROTATE_TOKEN: "perc.ui.admin.scim@Rotate token",
  SCIM_REVOKE_TOKEN: "perc.ui.admin.scim@Revoke token",
  SCIM_REVOKE_PROMPT:
    "perc.ui.admin.scim@Revoke the current bearer token? Provisioning clients will stop working until a new token is issued.",
  SCIM_TOKEN_SHOWN_ONCE:
    "perc.ui.admin.scim@Copy this token now. It will not be shown again.",
  SCIM_SAVED: "perc.ui.admin.scim@SCIM provisioning saved.",
  SCIM_TOKEN_GENERATED: "perc.ui.admin.scim@New bearer token generated.",
  SCIM_TOKEN_REVOKED: "perc.ui.admin.scim@Bearer token revoked.",
  SCIM_FORBIDDEN:
    "perc.ui.admin.scim@You do not have permission to manage SCIM provisioning.",
  SCIM_EXPIRES_IN_DAYS: "perc.ui.admin.scim@Token expiry (days, blank = never)",
  SCIM_OVERLAP_MINUTES: "perc.ui.admin.scim@Overlap grace (minutes, 0 = immediate)",
  SCIM_TOKEN_EXPIRES_AT: "perc.ui.admin.scim@Expires {0}",
  SCIM_TOKEN_EXPIRING_SOON: "perc.ui.admin.scim@Token expires soon",
  SCIM_TOKEN_EXPIRED: "perc.ui.admin.scim@Token expired",
  SCIM_PREVIOUS_TOKEN_VALID_UNTIL:
    "perc.ui.admin.scim@Previous token valid until {0} ({1} minutes remaining)",
  SCIM_REVOKE_PREVIOUS_TOKEN: "perc.ui.admin.scim@Revoke previous token",
  SCIM_REVOKE_PREVIOUS_PROMPT:
    "perc.ui.admin.scim@Revoke the previous token now? Identity providers still using it will fail with 401.",
  SCIM_PREVIOUS_TOKEN_REVOKED: "perc.ui.admin.scim@Previous token revoked.",
  SCIM_SCOPES: "perc.ui.admin.scim@Scopes",
  SCIM_EXPIRES_COL: "perc.ui.admin.scim@Expires",
  SCIM_NEVER: "perc.ui.admin.scim@Never",
  SCIM_NAME_REQUIRED: "perc.ui.admin.scim@Token name is required.",
  SCIM_SCOPE_REQUIRED: "perc.ui.admin.scim@Select at least one scope.",
  SCIM_REVOKE_NAMED_PROMPT:
    "perc.ui.admin.scim@Revoke token {0}? Identity providers still using it will fail with 401.",
  /** SCIM token metadata edit and rotation (#9910, parent #8977) */
  SCIM_ROTATE_PROMPT:
    "perc.ui.admin.scim@Rotate token {0}? The new secret is shown only once.",
  SCIM_TOKEN_UPDATED: "perc.ui.admin.scim@Bearer token updated.",
  SCIM_CLEAR_EXPIRY: "perc.ui.admin.scim@Never expires (clear expiry)",
  SCIM_EDIT_EXPIRES_IN_DAYS:
    "perc.ui.admin.scim@New expiry (days, blank = keep current)",
  /** SCIM deactivated-user registry visibility and reactivation (#9660, parent #8977) */
  SCIM_DEACTIVATED_TITLE: "perc.ui.admin.scim@Deactivated users",
  SCIM_DEACTIVATED_DESCRIPTION:
    "perc.ui.admin.scim@Users deprovisioned by the identity provider over SCIM (active=false). Clear an entry to reactivate a user after their account is restored locally.",
  SCIM_DEACTIVATED_EMPTY: "perc.ui.admin.scim@No SCIM-deactivated users.",
  SCIM_REACTIVATE_USER: "perc.ui.admin.scim@Reactivate",
  SCIM_REACTIVATE_PROMPT:
    "perc.ui.admin.scim@Clear the SCIM deactivation for {0}? The user can sign in again after their account is restored.",
  SCIM_REACTIVATED: "perc.ui.admin.scim@Deactivated user cleared.",

  /** Configuration catalog tab & browser (#9029 Slice 1, read-only Server/JVM domain) */
  TAB_CONFIGURATION: "perc.ui.admin.configcatalog@Configuration",
  CONFIG_TITLE: "perc.ui.admin.configcatalog@Configuration",
  CONFIG_DESCRIPTION:
    "perc.ui.admin.configcatalog@Search, inspect, and edit Server and JVM configuration (server.properties and config.xml) in one catalog. Secret values are write-only: always masked, never shown; leaving a secret blank keeps the stored value. Admin role is required to save changes.",
  CONFIG_SEARCH_LABEL: "perc.ui.admin.configcatalog@Search configuration",
  CONFIG_SEARCH_PLACEHOLDER:
    "perc.ui.admin.configcatalog@Search by key, name, or description...",
  CONFIG_CATEGORY_LABEL: "perc.ui.admin.configcatalog@Category",
  CONFIG_CATEGORY_ALL: "perc.ui.admin.configcatalog@All categories",
  CONFIG_SOURCE_LABEL: "perc.ui.admin.configcatalog@Source file",
  CONFIG_SOURCE_ALL: "perc.ui.admin.configcatalog@All source files",
  CONFIG_MODIFIED_ONLY: "perc.ui.admin.configcatalog@Modified from default only",
  // Browse filter parity pills (#9358): writability group + pending-restart toggle + clear.
  CONFIG_SHOW_LABEL: "perc.ui.admin.configcatalog@Show",
  CONFIG_ACCESS_ALL: "perc.ui.admin.configcatalog@All",
  CONFIG_ACCESS_WRITABLE: "perc.ui.admin.configcatalog@Writable",
  CONFIG_PENDING_RESTART_ONLY: "perc.ui.admin.configcatalog@Pending restart only",
  CONFIG_CLEAR_FILTERS: "perc.ui.admin.configcatalog@Clear filters",
  CONFIG_REFRESH: "perc.ui.admin.configcatalog@Refresh",
  CONFIG_LOADING: "perc.ui.admin.configcatalog@Loading configuration...",
  CONFIG_EMPTY: "perc.ui.admin.configcatalog@No configuration entries match the current filters.",
  CONFIG_FORBIDDEN:
    "perc.ui.admin.configcatalog@Admin or Developer (Designer) role is required to view the configuration catalog.",
  CONFIG_RESTART_REQUIRED: "perc.ui.admin.configcatalog@Restart required",
  CONFIG_RESTART_NOT_REQUIRED: "perc.ui.admin.configcatalog@No restart required",
  CONFIG_NOT_SET: "perc.ui.admin.configcatalog@Not set",
  CONFIG_COL_KEY: "perc.ui.admin.configcatalog@Key",
  CONFIG_COL_CURRENT: "perc.ui.admin.configcatalog@Current value",
  CONFIG_COL_CATEGORY2: "perc.ui.admin.configcatalog@Category",
  CONFIG_COL_SOURCE: "perc.ui.admin.configcatalog@Source",
  CONFIG_COL_TYPE: "perc.ui.admin.configcatalog@Type",
  CONFIG_COL_RESTART: "perc.ui.admin.configcatalog@Restart",
  CONFIG_COL_MODIFIED: "perc.ui.admin.configcatalog@Modified",
  CONFIG_INSPECT: "perc.ui.admin.configcatalog@Inspect {0}",
  CONFIG_DETAIL_TITLE: "perc.ui.admin.configcatalog@Configuration detail",
  CONFIG_DETAIL_CLOSE: "perc.ui.admin.configcatalog@Close detail",
  CONFIG_FIELD_DEFAULT: "perc.ui.admin.configcatalog@Default value",
  CONFIG_FIELD_CURRENT: "perc.ui.admin.configcatalog@Current value",
  CONFIG_FIELD_DATATYPE: "perc.ui.admin.configcatalog@Data type",
  CONFIG_FIELD_VISIBILITY: "perc.ui.admin.configcatalog@Visibility",
  CONFIG_FIELD_SECRET: "perc.ui.admin.configcatalog@Secret",
  CONFIG_SECRET_CONFIGURED: "perc.ui.admin.configcatalog@Configured (masked)",
  CONFIG_SECRET_NOT_CONFIGURED: "perc.ui.admin.configcatalog@Not configured",
  CONFIG_YES: "perc.ui.admin.configcatalog@Yes",
  CONFIG_NO: "perc.ui.admin.configcatalog@No",
  CONFIG_EDIT_VALUE_LABEL: "perc.ui.admin.configcatalog@New value",
  // Schema-driven editor constraint hints and client validation (#9397).
  CONFIG_CONSTRAINT_RANGE: "perc.ui.admin.configcatalog@Allowed range: {0} to {1}",
  CONFIG_CONSTRAINT_MIN: "perc.ui.admin.configcatalog@Minimum: {0}",
  CONFIG_CONSTRAINT_MAX: "perc.ui.admin.configcatalog@Maximum: {0}",
  CONFIG_CONSTRAINT_MIN_ERROR: "perc.ui.admin.configcatalog@Value must be at least {0}",
  CONFIG_CONSTRAINT_MAX_ERROR: "perc.ui.admin.configcatalog@Value must be at most {0}",
  /** Reuses the existing cross-namespace whole-number validation term (#9397). */
  CONFIG_VALIDATION_WHOLE_NUMBER: "perc.ui.assembly@Enter a whole number.",
  // Schema-driven multi-token / chip editor for list keys (#9483).
  CONFIG_LIST_ADD: "perc.ui.admin.configcatalog@Add entry",
  CONFIG_LIST_REMOVE_ENTRY: "perc.ui.admin.configcatalog@Remove {0}",
  CONFIG_LIST_EMPTY_ERROR: "perc.ui.admin.configcatalog@List entries must not be blank.",
  CONFIG_LIST_DUPLICATE_ERROR: "perc.ui.admin.configcatalog@Duplicate entry: {0}",
  CONFIG_LIST_HINT_GENERIC:
    "perc.ui.admin.configcatalog@Entries are saved as comma-separated values, one entry per chip.",
  CONFIG_LIST_HINT_ORIGIN:
    "perc.ui.admin.configcatalog@Enter an origin URL such as https://example.com, or * to allow any origin.",
  // WebAuthn origins: PSWebAuthnConfigResolver rejects '*' (no scheme/host), so no wildcard advice.
  CONFIG_LIST_HINT_WEBAUTHN_ORIGIN:
    "perc.ui.admin.configcatalog@Enter an origin URL such as https://example.com. The * wildcard is not allowed for WebAuthn origins.",
  CONFIG_LIST_HINT_AAGUID:
    "perc.ui.admin.configcatalog@Enter an authenticator AAGUID UUID such as 123e4567-e89b-12d3-a456-426614174000.",
  CONFIG_SAVE: "perc.ui.admin.configcatalog@Save",
  CONFIG_SAVING: "perc.ui.admin.configcatalog@Saving...",
  CONFIG_ROLLBACK: "perc.ui.admin.configcatalog@Roll back last change",
  CONFIG_ROLLING_BACK: "perc.ui.admin.configcatalog@Rolling back...",
  CONFIG_SAVE_OK: "perc.ui.admin.configcatalog@Configuration value saved.",
  // Optimistic-concurrency conflict banner (#9794): a stale token on save (409) keeps the
  // draft; Reload discards it for the latest server value, Overwrite retries with a fresh
  // token. TMX serialization for these keys follows the owning pass (cf. #9702 precedent).
  CONFIG_CONFLICT_HEADING:
    "perc.ui.admin.configcatalog@This configuration changed since you loaded it. Your draft has not been saved.",
  CONFIG_CONFLICT_RELOAD: "perc.ui.admin.configcatalog@Reload latest server value",
  CONFIG_CONFLICT_OVERWRITE: "perc.ui.admin.configcatalog@Overwrite with my draft",
  // Optimistic concurrency on the other write paths (#9905): import, bulk reset, and single-key
  // actions (reset / rollback / clear-secret) surface an actionable conflict banner instead of
  // silently overwriting. TMX serialization for these keys follows the owning pass (cf. #9794
  // precedent; residual #9818 sweeps pending perc.ui.admin.configcatalog keys).
  CONFIG_CONFLICT_REPREVIEW: "perc.ui.admin.configcatalog@Re-preview latest server values",
  CONFIG_IMPORT_CONFLICT_HEADING:
    "perc.ui.admin.configcatalog@This configuration changed since the preview. Nothing was imported.",
  CONFIG_BULK_RESET_CONFLICT_HEADING:
    "perc.ui.admin.configcatalog@This configuration changed since the preview. No keys were reset.",
  CONFIG_ACTION_CONFLICT_HEADING:
    "perc.ui.admin.configcatalog@This configuration changed since it was loaded. The action was not applied.",
  CONFIG_ROLLBACK_OK: "perc.ui.admin.configcatalog@Rolled back to the previous backup.",
  // One-click reset to the shipped catalog default (#9481).
  CONFIG_RESET: "perc.ui.admin.configcatalog@Reset to default",
  CONFIG_RESETTING: "perc.ui.admin.configcatalog@Resetting...",
  CONFIG_RESET_OK: "perc.ui.admin.configcatalog@Reset to the shipped default value.",
  CONFIG_RESET_CONFIRM:
    "perc.ui.admin.configcatalog@Reset '{0}' to its shipped default value? The current file is backed up first, so this reset can be rolled back.",
  // Last-modified metadata and explicit clear-secret (#9797). TMX serialization for these keys
  // follows the owning pass (cf. #9794 precedent).
  CONFIG_FIELD_LAST_MODIFIED: "perc.ui.admin.configcatalog@Last modified",
  CONFIG_LAST_MODIFIED_DETAIL:
    "perc.ui.admin.configcatalog@{0} by {1}",
  CONFIG_SECRET_ROTATION_AGE:
    "perc.ui.admin.configcatalog@(last rotated {0} days ago)",
  CONFIG_CLEAR_SECRET: "perc.ui.admin.configcatalog@Clear secret",
  CONFIG_CLEARING_SECRET: "perc.ui.admin.configcatalog@Clearing secret...",
  CONFIG_CLEAR_SECRET_OK:
    "perc.ui.admin.configcatalog@Secret cleared. The key is now not configured.",
  CONFIG_CLEAR_SECRET_CONFIRM:
    "perc.ui.admin.configcatalog@Clear the stored secret for '{0}'? The key will be removed (not configured). The current file is backed up first, so this clear can be rolled back.",
  // Live in-memory vs on-disk drift detection (#9838). TMX serialization for these keys follows
  // the owning pass (cf. #9794/#9797 precedent).
  CONFIG_DRIFTED_ONLY: "perc.ui.admin.configcatalog@Drifted from disk only",
  // Facet filters (#9908): secret / restart-required toggles + data-type dropdown. TMX
  // serialization for these keys follows the owning pass (cf. #9794/#9838 precedent).
  CONFIG_SECRET_ONLY: "perc.ui.admin.configcatalog@Secret only",
  CONFIG_RESTART_REQUIRED_ONLY: "perc.ui.admin.configcatalog@Restart required only",
  CONFIG_DATA_TYPE_LABEL: "perc.ui.admin.configcatalog@Data type",
  CONFIG_DATA_TYPE_ALL: "perc.ui.admin.configcatalog@All data types",
  CONFIG_DRIFT_BADGE: "perc.ui.admin.configcatalog@Drifted",
  CONFIG_DRIFT_BADGE_HINT:
    "perc.ui.admin.configcatalog@The running in-memory value differs from the value on disk",
  CONFIG_FIELD_ON_DISK: "perc.ui.admin.configcatalog@On-disk value",
  CONFIG_FIELD_DRIFT: "perc.ui.admin.configcatalog@In-memory vs disk",
  CONFIG_DRIFT_DETECTED:
    "perc.ui.admin.configcatalog@Drifted — the running value differs from the value on disk",
  CONFIG_DRIFT_IN_SYNC:
    "perc.ui.admin.configcatalog@In sync — the running value matches the value on disk",
  CONFIG_DRIFT_EMPTY: "perc.ui.admin.configcatalog@(not set)",
  // Bulk reset-to-default with dry-run preview and explicit apply (#9655).
  CONFIG_BULK_RESET_SELECTED: "perc.ui.admin.configcatalog@Reset selected ({0})",
  CONFIG_BULK_SELECT_ALL: "perc.ui.admin.configcatalog@Select all modified writable entries",
  CONFIG_BULK_SELECT_KEY: "perc.ui.admin.configcatalog@Select {0} for bulk reset",
  CONFIG_BULK_RESET_TITLE: "perc.ui.admin.configcatalog@Bulk reset to default",
  CONFIG_BULK_RESET_HINT:
    "perc.ui.admin.configcatalog@Preview the current-to-default diffs for the selected keys before resetting. Apply backs up each touched source file and records a RESET audit entry per key.",
  CONFIG_BULK_RESET_LOADING: "perc.ui.admin.configcatalog@Loading bulk reset preview...",
  CONFIG_BULK_RESET_SUMMARY:
    "perc.ui.admin.configcatalog@Bulk reset preview: {0} to reset, {1} unchanged, {2} invalid",
  CONFIG_BULK_RESET_APPLY: "perc.ui.admin.configcatalog@Apply bulk reset",
  CONFIG_BULK_RESET_APPLYING: "perc.ui.admin.configcatalog@Applying bulk reset...",
  CONFIG_BULK_RESET_CONFIRM:
    "perc.ui.admin.configcatalog@Reset {0} selected keys to their shipped defaults? Each touched source file is backed up first, so the reset can be rolled back.",
  CONFIG_BULK_RESET_APPLIED:
    "perc.ui.admin.configcatalog@Bulk reset applied ({0} keys reset).",
  CONFIG_BULK_RESET_ERROR: "perc.ui.admin.configcatalog@Bulk reset failed.",
  CONFIG_BULK_RESET_CLOSE: "perc.ui.admin.configcatalog@Close bulk reset",
  CONFIG_BULK_RESET_BLOCKED:
    "perc.ui.admin.configcatalog@Bulk reset is blocked while any selected key is invalid, read-only, or unknown.",
  CONFIG_EDIT_FORBIDDEN:
    "perc.ui.admin.configcatalog@Admin role is required to change server configuration.",
  CONFIG_SECRET_KEEP_HINT:
    "perc.ui.admin.configcatalog@Leave blank to keep the currently stored secret.",
  CONFIG_RESTART_PENDING_BANNER:
    "perc.ui.admin.configcatalog@Restart required: edited settings marked pending-restart take full effect only after a CMS restart: {0}",
  CONFIG_PENDING_RESTART: "perc.ui.admin.configcatalog@Pending restart",
  CONFIG_PENDING_RESTART_DETAIL:
    "perc.ui.admin.configcatalog@Pending restart since {0} by {1}",
  CONFIG_LIVE_RELOAD: "perc.ui.admin.configcatalog@Live-reload (no restart)",
  CONFIG_VISIBILITY_LABEL: "perc.ui.admin.configcatalog@Visibility",
  CONFIG_VISIBILITY_ALL: "perc.ui.admin.configcatalog@All visibilities",
  CONFIG_VISIBILITY_ADMIN: "perc.ui.admin.configcatalog@Admin",
  CONFIG_VISIBILITY_DEVELOPER: "perc.ui.admin.configcatalog@Developer",
  CONFIG_COL_VISIBILITY: "perc.ui.admin.configcatalog@Visibility",
  // Browse-table pagination (#9654): result-count summary + page-size selector label.
  // Previous/Next reuse CONFIG_AUDIT_PREV / CONFIG_AUDIT_NEXT (same precedent as
  // CONFIG_EXPORT_CSV reusing the audit export key).
  CONFIG_PAGE_SUMMARY: "perc.ui.admin.configcatalog@Showing {0}–{1} of {2} entries",
  CONFIG_PAGE_SIZE_LABEL: "perc.ui.admin.configcatalog@Entries per page",
  CONFIG_EXPORT: "perc.ui.admin.configcatalog@Export redacted JSON",
  CONFIG_EXPORT_FORMAT_LABEL: "perc.ui.admin.configcatalog@Export format",
  // Same TMX key as CONFIG_AUDIT_EXPORT_CSV (#9558): the catalog CSV button shares its text.
  CONFIG_EXPORT_CSV: "perc.ui.admin.configcatalog@Export CSV",
  CONFIG_EXPORT_PROPERTIES: "perc.ui.admin.configcatalog@Export .properties",
  CONFIG_EXPORTING: "perc.ui.admin.configcatalog@Exporting...",
  CONFIG_EXPORT_OK:
    "perc.ui.admin.configcatalog@Redacted configuration catalog exported ({0} entries).",
  CONFIG_EXPORT_ERROR: "perc.ui.admin.configcatalog@Configuration catalog export failed.",
  CONFIG_IMPORT: "perc.ui.admin.configcatalog@Import JSON",
  CONFIG_IMPORT_TITLE: "perc.ui.admin.configcatalog@Import configuration JSON",
  CONFIG_IMPORT_HINT:
    "perc.ui.admin.configcatalog@Paste a redacted export JSON or choose a file, then preview the diff before applying. Blank or masked (********) secrets are skipped so stored secrets are never overwritten.",
  CONFIG_IMPORT_FORMAT_HINT:
    "perc.ui.admin.configcatalog@JSON, .properties, and CSV formats are detected automatically.",
  CONFIG_IMPORT_PASTE_LABEL: "perc.ui.admin.configcatalog@Paste JSON",
  CONFIG_IMPORT_PLACEHOLDER:
    "perc.ui.admin.configcatalog@Paste configuration-catalog-export.json here...",
  CONFIG_IMPORT_FILE_LABEL: "perc.ui.admin.configcatalog@Choose JSON file",
  CONFIG_IMPORT_PREVIEW: "perc.ui.admin.configcatalog@Preview diff",
  CONFIG_IMPORT_PREVIEWING: "perc.ui.admin.configcatalog@Previewing...",
  CONFIG_IMPORT_APPLY: "perc.ui.admin.configcatalog@Apply changes",
  CONFIG_IMPORT_CONFIRM: "perc.ui.admin.configcatalog@Confirm apply",
  CONFIG_IMPORT_APPLYING: "perc.ui.admin.configcatalog@Applying...",
  CONFIG_IMPORT_CONFIRM_HINT:
    "perc.ui.admin.configcatalog@Review the diff above. Apply backs up each touched source file, writes the valid changes atomically, and requires a restart for restart-required keys.",
  CONFIG_IMPORT_CLOSE: "perc.ui.admin.configcatalog@Close import",
  CONFIG_IMPORT_CANCEL: "perc.ui.admin.configcatalog@Cancel",
  CONFIG_IMPORT_APPLIED:
    "perc.ui.admin.configcatalog@Configuration import applied ({0} keys changed).",
  CONFIG_IMPORT_SUMMARY:
    "perc.ui.admin.configcatalog@Diff: {0} changed, {1} unchanged, {2} invalid, {3} skipped secret",
  CONFIG_IMPORT_ERROR: "perc.ui.admin.configcatalog@Configuration import failed.",
  CONFIG_IMPORT_COL_KEY: "perc.ui.admin.configcatalog@Key",
  CONFIG_IMPORT_COL_SOURCE: "perc.ui.admin.configcatalog@Source",
  CONFIG_IMPORT_COL_CURRENT: "perc.ui.admin.configcatalog@Current value",
  CONFIG_IMPORT_COL_PROPOSED: "perc.ui.admin.configcatalog@Proposed value",
  CONFIG_IMPORT_COL_STATUS: "perc.ui.admin.configcatalog@Status",
  CONFIG_IMPORT_COL_RESTART: "perc.ui.admin.configcatalog@Restart",
  CONFIG_IMPORT_COL_ERROR: "perc.ui.admin.configcatalog@Validation",
  CONFIG_IMPORT_NO_ROWS: "perc.ui.admin.configcatalog@No entries found in the import payload.",
  CONFIG_IMPORT_BACKUPS: "perc.ui.admin.configcatalog@Backups: {0}",
  // Selective import (#9703): changed/issue-only diff filter + per-row selection for apply.
  CONFIG_IMPORT_CHANGED_ONLY: "perc.ui.admin.configcatalog@Show changed / issues only",
  CONFIG_IMPORT_SELECT_ALL_VISIBLE:
    "perc.ui.admin.configcatalog@Select all visible changed import rows",
  CONFIG_IMPORT_SELECT_KEY: "perc.ui.admin.configcatalog@Select {0} for import",
  CONFIG_IMPORT_APPLY_SELECTED: "perc.ui.admin.configcatalog@Apply selected ({0})",
  CONFIG_READ_ONLY: "perc.ui.admin.configcatalog@Read-only",
  CONFIG_READ_ONLY_HINT:
    "perc.ui.admin.configcatalog@Read-only — discovered from {0}; edit that file and restart to change this value.",
  // Role-aware read-only mode for Designer callers (#9653): canEdit=false from facets.
  CONFIG_READ_ONLY_CALLER:
    "perc.ui.admin.configcatalog@Read-only mode: Designer role can browse the configuration catalog but cannot make changes.",
  CONFIG_FIELD_READ_ONLY: "perc.ui.admin.configcatalog@Read-only",
  CONFIG_HISTORY: "perc.ui.admin.configcatalog@Backup history",
  CONFIG_HISTORY_LOADING: "perc.ui.admin.configcatalog@Loading backup history...",
  CONFIG_HISTORY_EMPTY:
    "perc.ui.admin.configcatalog@No backups available for this configuration file.",
  CONFIG_HISTORY_ERROR: "perc.ui.admin.configcatalog@Failed to load backup history.",
  CONFIG_HISTORY_TIMESTAMP: "perc.ui.admin.configcatalog@Backup time",
  CONFIG_HISTORY_BACKUP_ID: "perc.ui.admin.configcatalog@Backup",
  CONFIG_HISTORY_BEFORE:
    "perc.ui.admin.configcatalog@Current value (before rollback)",
  CONFIG_HISTORY_AFTER:
    "perc.ui.admin.configcatalog@Backup value (after rollback)",
  CONFIG_HISTORY_CHANGED: "perc.ui.admin.configcatalog@Changed",
  CONFIG_HISTORY_ROLLBACK:
    "perc.ui.admin.configcatalog@Roll back to this backup",
  CONFIG_HISTORY_ROLLBACKING: "perc.ui.admin.configcatalog@Rolling back...",
  CONFIG_HISTORY_ROLLBACK_OK:
    "perc.ui.admin.configcatalog@Rolled back to the selected backup.",
  // Backup snapshot comparison + redacted snapshot download (#9796). TMX entries are serialized
  // from these keys by the owning i18n pass; until then message() falls back to the English segment.
  CONFIG_HISTORY_COMPARE_TITLE: "perc.ui.admin.configcatalog@Compare snapshots",
  CONFIG_HISTORY_COMPARE_FROM: "perc.ui.admin.configcatalog@From snapshot",
  CONFIG_HISTORY_COMPARE_TO: "perc.ui.admin.configcatalog@To snapshot",
  CONFIG_HISTORY_COMPARE_BUTTON: "perc.ui.admin.configcatalog@Compare",
  CONFIG_HISTORY_COMPARE_LOADING: "perc.ui.admin.configcatalog@Comparing snapshots...",
  CONFIG_HISTORY_COMPARE_ERROR:
    "perc.ui.admin.configcatalog@Failed to compare the selected snapshots.",
  CONFIG_HISTORY_COMPARE_EMPTY:
    "perc.ui.admin.configcatalog@No catalog keys differ between the selected snapshots.",
  CONFIG_HISTORY_COMPARE_FROM_VALUE: "perc.ui.admin.configcatalog@From value",
  CONFIG_HISTORY_COMPARE_TO_VALUE: "perc.ui.admin.configcatalog@To value",
  CONFIG_HISTORY_DOWNLOAD: "perc.ui.admin.configcatalog@Download (redacted)",
  CONFIG_HISTORY_DOWNLOADING: "perc.ui.admin.configcatalog@Downloading...",
  CONFIG_HISTORY_DOWNLOAD_OK:
    "perc.ui.admin.configcatalog@Downloaded redacted backup snapshot ({0} entries).",
  CONFIG_HISTORY_DOWNLOAD_ERROR:
    "perc.ui.admin.configcatalog@Failed to download the redacted backup snapshot.",
  // File-wide rollback confirmation (#9702): rollback restores the entire source
  // file, so the dialog previews every affected catalog key (secrets masked)
  // before any write. TMX entries are serialized from these keys by the owning
  // i18n pass; until then message() falls back to the English segment.
  CONFIG_ROLLBACK_CONFIRM_TITLE: "perc.ui.admin.configcatalog@Confirm rollback",
  CONFIG_ROLLBACK_CONFIRM_BODY:
    "perc.ui.admin.configcatalog@Roll back '{0}' in {1}? The entire source file is restored from the backup, so the keys below revert to their backup values. The current file is backed up first, so this rollback can be undone.",
  CONFIG_ROLLBACK_CONFIRM_SIBLINGS:
    "perc.ui.admin.configcatalog@Warning: {0} sibling key(s) in this file will also revert.",
  CONFIG_ROLLBACK_DIFF_EMPTY:
    "perc.ui.admin.configcatalog@No catalog keys in this file differ from the backup.",
  CONFIG_AUDIT: "perc.ui.admin.configcatalog@Audit history",
  CONFIG_AUDIT_TITLE: "perc.ui.admin.configcatalog@Configuration change audit history",
  CONFIG_AUDIT_HINT:
    "perc.ui.admin.configcatalog@Durable history of accepted updates, imports, and rollbacks with secret-masked before/after values. Admin role required; rejected and dry-run changes are not recorded.",
  CONFIG_AUDIT_KEY_LABEL: "perc.ui.admin.configcatalog@Key",
  CONFIG_AUDIT_ACTOR_LABEL: "perc.ui.admin.configcatalog@Actor",
  CONFIG_AUDIT_SOURCE_LABEL: "perc.ui.admin.configcatalog@Source file",
  CONFIG_AUDIT_SINCE_LABEL: "perc.ui.admin.configcatalog@Since (ISO-8601)",
  CONFIG_AUDIT_UNTIL_LABEL: "perc.ui.admin.configcatalog@Until (ISO-8601)",
  CONFIG_AUDIT_SINCE_PLACEHOLDER: "perc.ui.admin.configcatalog@2026-01-01T00:00:00Z",
  CONFIG_AUDIT_UNTIL_PLACEHOLDER: "perc.ui.admin.configcatalog@2026-12-31T23:59:59Z",
  CONFIG_AUDIT_APPLY: "perc.ui.admin.configcatalog@Apply filters",
  // Retention health + clear-filters (#9839). TMX entries are serialized from these keys by the
  // owning i18n pass; until then message() falls back to the English segment.
  CONFIG_AUDIT_CLEAR_FILTERS: "perc.ui.admin.configcatalog@Clear filters",
  CONFIG_AUDIT_RETENTION_SUMMARY:
    "perc.ui.admin.configcatalog@Audit retention: {0} of {1} entries retained (oldest {2}, newest {3}).",
  CONFIG_AUDIT_RETENTION_PRUNED:
    "perc.ui.admin.configcatalog@Retention pruning has occurred: {0} earlier audit record(s) were pruned; {1} pruned record(s) are kept in the bounded rotated archive.",
  CONFIG_AUDIT_CLOSE: "perc.ui.admin.configcatalog@Close audit",
  CONFIG_AUDIT_LOADING: "perc.ui.admin.configcatalog@Loading audit history...",
  CONFIG_AUDIT_EMPTY:
    "perc.ui.admin.configcatalog@No configuration changes match these filters.",
  CONFIG_AUDIT_ERROR: "perc.ui.admin.configcatalog@Failed to load audit history.",
  CONFIG_AUDIT_FORBIDDEN:
    "perc.ui.admin.configcatalog@Admin role is required to view configuration audit history.",
  CONFIG_AUDIT_SUMMARY:
    "perc.ui.admin.configcatalog@Showing {0}-{1} of {2} configuration changes",
  CONFIG_AUDIT_PREV: "perc.ui.admin.configcatalog@Previous",
  CONFIG_AUDIT_NEXT: "perc.ui.admin.configcatalog@Next",
  CONFIG_AUDIT_COL_TIMESTAMP: "perc.ui.admin.configcatalog@Time",
  CONFIG_AUDIT_COL_KEY: "perc.ui.admin.configcatalog@Key",
  CONFIG_AUDIT_COL_ACTION: "perc.ui.admin.configcatalog@Action",
  CONFIG_AUDIT_COL_ACTOR: "perc.ui.admin.configcatalog@Actor",
  CONFIG_AUDIT_COL_SOURCE: "perc.ui.admin.configcatalog@Source",
  CONFIG_AUDIT_COL_BEFORE: "perc.ui.admin.configcatalog@Before (masked)",
  CONFIG_AUDIT_COL_AFTER: "perc.ui.admin.configcatalog@After (masked)",
  CONFIG_AUDIT_COL_BACKUP: "perc.ui.admin.configcatalog@Backup",
  CONFIG_AUDIT_ACTION_ALL: "perc.ui.admin.configcatalog@All actions",
  CONFIG_AUDIT_EXPORT_CSV: "perc.ui.admin.configcatalog@Export CSV",
  CONFIG_AUDIT_EXPORT_JSON: "perc.ui.admin.configcatalog@Export JSON",
  CONFIG_AUDIT_EXPORT_OK: "perc.ui.admin.configcatalog@Audit history exported ({0} entries).",
  CONFIG_AUDIT_EXPORT_ERROR: "perc.ui.admin.configcatalog@Audit history export failed.",
  // Pending-restart cluster inspection and clearing (#9704). TMX entries are serialized from
  // these keys by the owning i18n pass; until then message() falls back to the English segment.
  CONFIG_PENDING_RESTART_CLUSTER_TOGGLE_SHOW:
    "perc.ui.admin.configcatalog@Show cluster details",
  CONFIG_PENDING_RESTART_CLUSTER_TOGGLE_HIDE:
    "perc.ui.admin.configcatalog@Hide cluster details",
  CONFIG_PENDING_RESTART_CLUSTER_LOADING:
    "perc.ui.admin.configcatalog@Loading cluster details...",
  // Per-key audit shortcut + cluster table accessible name (#9795). TMX entries are serialized
  // from these keys by the owning i18n pass (residual #9818); until then message() falls back
  // to the English segment, same precedent as the #9704 cluster keys above.
  CONFIG_VIEW_AUDIT_HISTORY: "perc.ui.admin.configcatalog@View audit history",
  CONFIG_PENDING_RESTART_CLUSTER_TABLE_LABEL:
    "perc.ui.admin.configcatalog@Pending-restart cluster details",
  CONFIG_PENDING_RESTART_CLUSTER_ERROR:
    "perc.ui.admin.configcatalog@Failed to load pending-restart cluster details.",
  CONFIG_PENDING_RESTART_CLUSTER_EMPTY:
    "perc.ui.admin.configcatalog@No pending-restart records found.",
  CONFIG_PENDING_RESTART_CLUSTER_NODE:
    "perc.ui.admin.configcatalog@Node",
  CONFIG_PENDING_RESTART_CLUSTER_CHANGED_BY:
    "perc.ui.admin.configcatalog@Changed by",
  CONFIG_PENDING_RESTART_CLUSTER_CHANGED_AT:
    "perc.ui.admin.configcatalog@Changed at",
  CONFIG_PENDING_RESTART_CLUSTER_UNKNOWN_NODE:
    "perc.ui.admin.configcatalog@Unknown node",
  CONFIG_PENDING_RESTART_CLEAR:
    "perc.ui.admin.configcatalog@Clear stale entry",
  CONFIG_PENDING_RESTART_CLEARING:
    "perc.ui.admin.configcatalog@Clearing...",
  CONFIG_PENDING_RESTART_CLEAR_CONFIRM_BODY:
    "perc.ui.admin.configcatalog@Clear the pending-restart entry for '{0}' recorded by node '{1}'? This only clears the pending-restart marker; configuration files and values are not changed. The clear is audit-logged.",
  CONFIG_PENDING_RESTART_CLEAR_OK:
    "perc.ui.admin.configcatalog@Pending-restart entry for {0} cleared.",
  CONFIG_PENDING_RESTART_CLEAR_ERROR:
    "perc.ui.admin.configcatalog@Failed to clear the pending-restart entry.",
  // Pre-save confirmation with a masked diff for high-impact edits + Revert draft (#9821).
  // TMX serialization for these keys follows the owning pass (cf. #9794/#9797 precedent);
  // until then message() falls back to the English segment after the '@'.
  CONFIG_REVERT_DRAFT: "perc.ui.admin.configcatalog@Revert draft",
  CONFIG_SAVE_CONFIRM_TITLE:
    "perc.ui.admin.configcatalog@Confirm high-impact configuration change",
  CONFIG_SAVE_CONFIRM_BODY:
    "perc.ui.admin.configcatalog@Review the masked changes to '{0}' before saving. Nothing is written until you confirm.",
  CONFIG_SAVE_CONFIRM_RESTART:
    "perc.ui.admin.configcatalog@This key is restart-required: the new value only takes effect after a CMS restart.",
  CONFIG_SAVE_CONFIRM_SECRET:
    "perc.ui.admin.configcatalog@The stored secret will be rotated. The new secret value is never displayed.",
  CONFIG_SAVE_CONFIRM_SECRET_AFTER:
    "perc.ui.admin.configcatalog@******** (rotated)",
  CONFIG_SAVE_CONFIRM_PAIRED_CORS:
    "perc.ui.admin.configcatalog@Allowed origins '*' cannot be paired with allowCredentials enabled; the server rejects this pair.",
  CONFIG_SAVE_CONFIRM_PAIRED_CACHE:
    "perc.ui.admin.configcatalog@maxMemory and maxDiskSpace cannot both be 0; the server rejects this pair.",
  CONFIG_SAVE_CONFIRM_OK: "perc.ui.admin.configcatalog@Confirm & save",
  /**
   * Panel Escape dirty-state guard (#9562): reuses the existing cross-namespace TMX TU (no new
   * translation unit / no configcatalog parity count change).
   */
  CONFIG_UNSAVED_CHANGES_CONFIRM: "perc.ui.content.viewer@Unsaved Changes Question",
} as const;
