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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * 21-locale ship-matrix parity guard for the Admin slice of {@code CmsUi.tmx}
 * (issue #8892, parent #4530).
 *
 * <p>Scope is every {@code perc.ui.admin} / {@code perc.ui.admin.*} translation unit
 * except {@code perc.ui.admin.sso.*}: 326 TUs at #8892 (+1 from #8950 = 327). The 62 SSO TUs merged via #8996 are
 * excluded deliberately; their 21-locale backfill (issue #9013) is guarded by
 * {@code PSAdminSsoMessagesTmxParityTest}. Including them here would
 * also break the unique-en-source assumption behind {@code SENSE_PINS} (e.g. SSO
 * {@code @Enabled}). On {@code main} at the #8892 baseline 293 admin TUs were incomplete across
 * the 21 ship-matrix locales; between the baseline and the backfill, four {@code Status} TUs
 * ({@code perc.ui.admin@Status}, {@code ...authreadiness@Status}, {@code ...doctor@Status},
 * {@code ...variantmigration@Status}) were completed by an unrelated change, leaving
 * 289 incomplete TUs that this slice backfills.
 *
 * <p>Asserts every in-scope TU ships non-blank segments for {@code en-us} and the 21
 * ship-matrix non-en locales, placeholders ({@code {0}} etc.) survive exactly, embedded
 * technical literals ({@code MFA}, {@code .ppkg}, {@code PSRxFix}, {@code WebAuthn},
 * {@code XSL}, {@code GUID}, {@code HH:mm:ss}, {@code Rhythmyx}, {@code Admin},
 * {@code Doctor}, command/identifier examples) are never translated, identity sources stay
 * verbatim ({@code AUTH}, {@code 1.0.0}, {@code Doctor} — the product feature name),
 * product-sense pins hold, and the checked-in translation cache agrees with the shipped
 * segments so a re-run cannot resurrect a wrong sense.
 *
 * <p>{@code zh-tw} derives from {@code zh-cn} via OpenCC {@code s2tw}; {@code lou}
 * comes from the offline {@code i18n_lou_draft} seed.
 */
public class PSAdminMessagesTmxParityTest {

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #8892). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Total {@code perc.ui.admin*} TUs at #8892 (326), plus 1 added by #8950 (-- No Notification --)
   * and 2 added by #9097 (Send Alerts, Task Type (Extension Class)), plus 17 added by #9124
   * ({@code perc.ui.admin.scim@*} SCIM provisioning panel; the 17 SCIM TUs shipped en-us text in
   * every locale from #9124, and issue #9142 replaced those fallbacks with real per-locale
   * segments (see {@link #scimTus_carryRealTranslations()})), plus 76 added by #9119
   * ({@code perc.ui.admin.configcatalog@*} Configuration Catalog strings, full
   * 21-locale parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 1 added by #9194
   * ({@code perc.ui.admin.scim@Discovery endpoints} SCIM discovery panel label, full
   * 21-locale parity with the real translations shipped in the same PR), plus 1 added by #9203
   * ({@code perc.ui.admin.authreadiness@admin@example.com} mail-test placeholder token), plus 31
   * added by #9234 ({@code perc.ui.admin.configcatalog@*} pending-restart/backup-history/
   * audit-history keys, full 21-locale parity pinned by
   * PSAdminConfigCatalogMessagesTmxParityTest), plus 9 added by #9239
   * ({@code perc.ui.admin.scim@*} token expiry / overlap-rotation panel strings, full 21-locale
   * parity shipped in the same PR), plus 3 added by #9238
   * ({@code perc.ui.admin.auditlog@Quick filters}, {@code @SSO events}, and {@code @SCIM events}
   * audit-log viewer presets, full 21-locale parity), plus 5 added by #9269
   * ({@code perc.ui.admin.configcatalog@*} audit action/export keys, full 21-locale parity pinned
   * by PSAdminConfigCatalogMessagesTmxParityTest), plus 2 added by #9268
   * ({@code perc.ui.admin.configcatalog@2026-01-01T00:00:00Z} and
   * {@code @2026-12-31T23:59:59Z} ISO-8601 audit-filter placeholder examples, full 21-locale
   * parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 19 added by #9240
   * ({@code perc.ui.admin.authreadiness@*} factor-inspector strings), plus 5 added by #9358
   * ({@code perc.ui.admin.configcatalog@*} browse-filter keys, full 21-locale parity pinned
   * by PSAdminConfigCatalogMessagesTmxParityTest), plus 5 added by #9397
   * ({@code perc.ui.admin.configcatalog@*} constraint-editor keys, full 21-locale parity pinned
   * by PSAdminConfigCatalogMessagesTmxParityTest), plus 3 added by #9276
   * ({@code perc.ui.admin.authreadiness@*} SSO provider health strings), plus 3 added by #9402
   * ({@code perc.ui.admin.authreadiness@*} admin trusted-device revocation strings), plus 6 added
   * by #9366 ({@code perc.ui.admin.scim@*} named scoped-token management strings, full 21-locale
   * parity), plus 4 added by #9481 ({@code perc.ui.admin.configcatalog@*} reset-to-default
   * keys, full 21-locale parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 7
   * added by #9483 ({@code perc.ui.admin.configcatalog@*} list chip-editor keys, full 21-locale
   * parity pinned by PSAdminConfigCatalogMessagesTmxParityTest; pin updated by the #9483
   * Erlang-fix follow-up, which also adds 1 wildcard-free WebAuthn origin hint key), plus 1
   * added by #9433 ({@code perc.ui.admin.authreadiness@*} SCIM bearer token expiry hint, full
   * 21-locale parity), plus 2 added by #9558 ({@code perc.ui.admin.configcatalog@*} export-format
   * keys, full 21-locale parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 1
   * added by #9561 ({@code perc.ui.admin.configcatalog@*} .properties import format hint, full
   * 21-locale parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 3 added by
   * #9401 ({@code perc.ui.admin.authreadiness@*} admin SSO account-link inspector strings, full
   * 21-locale parity), plus 1 added by #9653 ({@code perc.ui.admin.configcatalog@*} role-aware
   * read-only mode banner for Designer callers, full 21-locale parity), plus 2 added by #9654
   * ({@code perc.ui.admin.configcatalog@*} browse-table pagination keys, full 21-locale parity
   * pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 14 added by #9655
   * ({@code perc.ui.admin.configcatalog@*} bulk reset-to-default keys, full 21-locale parity
   * pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 3 added by #9566
   * ({@code perc.ui.admin.authreadiness@*} readiness report download button strings, full
   * 21-locale parity), plus 6 added by #9660
   * ({@code perc.ui.admin.scim@*} SCIM deactivated-user registry strings, full 21-locale parity),
   * plus 4 added by #9703 ({@code perc.ui.admin.configcatalog@*} selective-import keys, full
   * 21-locale parity pinned by PSAdminConfigCatalogMessagesTmxParityTest), plus 1 added by
   * #9569 ({@code perc.ui.admin.scim@SCIM bearer tokens} token-table accessible name, full
   * 21-locale parity), plus 4 added by the #9400 rebase of PR #9758
   * ({@code perc.ui.admin.authreadiness@*} policy-editor placeholder/busy/current/
   * system-readonly strings, full 21-locale parity), plus 6 added by #9657
   * ({@code perc.ui.admin.authreadiness@*} admin active SSO session inspection / force
   * sign-out strings, full 21-locale parity), plus 4 added by #9910
   * ({@code perc.ui.admin.scim@*} SCIM token metadata edit / rotation strings, full 21-locale
   * parity), plus 1 added by #9951 ({@code perc.ui.admin.authreadiness@*} admin single-session
   * SSO revocation confirmation prompt, full 21-locale parity).
   */
  private static final int EXPECTED_TOTAL_COUNT = 592;

  /** Namespace pinned by issue #9142: SCIM provisioning Admin surface in CmsUi.tmx. */
  private static final String SCIM_PREFIX = "perc.ui.admin.scim@";

  /** Total {@code perc.ui.admin.scim@*} translation units in {@code CmsUi.tmx} (#9142, #9194, #9239, #9366, #9660, #9569, #9910). */
  private static final int EXPECTED_SCIM_COUNT = 44;

  /**
   * TUs backfilled by #8892 (incomplete on {@code main} at the slice start; 289), plus the 17
   * {@code perc.ui.admin.scim@*} TUs whose en-us fallbacks were backfilled by #9142, plus the
   * #9194 {@code perc.ui.admin.scim@Discovery endpoints} TU (307), plus the 9 #9239
   * {@code perc.ui.admin.scim@*} expiry/overlap TUs (316), plus the 19 #9240
   * {@code perc.ui.admin.authreadiness@*} factor-inspector TUs (335), plus the 3 #9276
   * {@code perc.ui.admin.authreadiness@*} SSO provider health TUs (338), plus the 3 #9402
   * {@code perc.ui.admin.authreadiness@*} admin trusted-device revocation TUs (341), plus the 1
   * #9433 {@code perc.ui.admin.authreadiness@*} SCIM bearer token expiry hint TU (342), plus the
   * 12 #9400 {@code perc.ui.admin.authreadiness@*} admin account-policy TUs (354), plus the
   * 3 #9401 {@code perc.ui.admin.authreadiness@*} admin SSO account-link TUs (357), plus the
   * 3 #9566 {@code perc.ui.admin.authreadiness@*} readiness report export-button TUs (360),
   * plus the 6 #9660 {@code perc.ui.admin.scim@*} deactivated-user registry TUs (366), plus the
   * 1 #9569 {@code perc.ui.admin.scim@SCIM bearer tokens} token-table accessible-name TU (367),
   * plus the 4 #9400/PR #9758 policy-editor TUs (371), plus the 6 #9657
   * {@code perc.ui.admin.authreadiness@*} admin SSO session TUs (377), plus the 4 #9910
   * {@code perc.ui.admin.scim@*} token metadata edit / rotation TUs (381).
   */
  private static final int EXPECTED_BACKFILLED_COUNT = 381;

  /** Sources that must stay byte-identical to en-us for every locale. */
  private static final Set<String> IDENTITY_SOURCES = Set.of("AUTH", "1.0.0", "Doctor");

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Technical literals that must survive translation verbatim. */
  private static final List<String> EMBEDDED_LITERALS =
      List.of(
          "MFA", "PSRxFix", "acme.my.package", "show version", "#1234", ".ppkg", "HH:mm:ss",
          "XSL", "GUID", "WebAuthn", "CSV", "JSON", "CMS", "Rhythmyx", "Admin", "Doctor");

  /**
   * TUs backfilled by #8892 (incomplete on {@code main} before this change), plus the 17 SCIM TUs
   * backfilled by #9142.
   */
  private static final Set<String> BACKFILLED_TUIDS =
      Set.of(
          "perc.ui.admin.auditlog@AUTH",
          "perc.ui.admin.auditlog@Audit log export failed.",
          "perc.ui.admin.auditlog@Export CSV",
          "perc.ui.admin.auditlog@Export JSON",
          "perc.ui.admin.auditlog@Export audit log",
          "perc.ui.admin.auditlog@Exporting…",
          "perc.ui.admin.authreadiness@Accounts requiring remediation",
          "perc.ui.admin.authreadiness@Actions",
          "perc.ui.admin.authreadiness@Admin role is required to view authentication readiness.",
          "perc.ui.admin.authreadiness@All evaluated accounts satisfy email and MFA readiness checks.",
          "perc.ui.admin.authreadiness@All issues",
          "perc.ui.admin.authreadiness@Assist a user who lost all authenticators and recovery codes after confirming their identity out-of-band. Every action is written to the security audit log and invalidates active sessions upon reset.",
          "perc.ui.admin.authreadiness@Auth & MFA Readiness",
          "perc.ui.admin.authreadiness@Break-glass MFA recovery",
          "perc.ui.admin.authreadiness@Check",
          "perc.ui.admin.authreadiness@Cluster key fingerprint",
          "perc.ui.admin.authreadiness@Email",
          "perc.ui.admin.authreadiness@Email issues",
          "perc.ui.admin.authreadiness@Filter by issue",
          "perc.ui.admin.authreadiness@Identity verification note (min 10 chars)",
          "perc.ui.admin.authreadiness@Infrastructure prerequisites",
          "perc.ui.admin.authreadiness@Initiate break-glass recovery",
          "perc.ui.admin.authreadiness@Inspect transactional auth mail, WebAuthn origins, cluster encryption key fingerprint, schema tables, and account email/MFA coverage before enforcing MFA.",
          "perc.ui.admin.authreadiness@Issues",
          "perc.ui.admin.authreadiness@MFA enrolled",
          "perc.ui.admin.authreadiness@MFA factors",
          "perc.ui.admin.authreadiness@MFA mode",
          "perc.ui.admin.authreadiness@Min password length",
          "perc.ui.admin.authreadiness@Overall status",
          "perc.ui.admin.authreadiness@Processing recovery…",
          "perc.ui.admin.authreadiness@Provider",
          "perc.ui.admin.authreadiness@Ready accounts",
          "perc.ui.admin.authreadiness@Recipient email",
          "perc.ui.admin.authreadiness@Recover MFA",
          "perc.ui.admin.authreadiness@Refresh",
          "perc.ui.admin.authreadiness@Remediation",
          "perc.ui.admin.authreadiness@Reset MFA factors immediately without sending email link",
          "perc.ui.admin.authreadiness@Send test auth email",
          "perc.ui.admin.authreadiness@Send test email",
          "perc.ui.admin.authreadiness@Sending…",
          "perc.ui.admin.authreadiness@Summary",
          "perc.ui.admin.authreadiness@Target username",
          "perc.ui.admin.authreadiness@Total accounts",
          "perc.ui.admin.authreadiness@User",
          "perc.ui.admin.authreadiness@Verified",
          "perc.ui.admin.authreadiness@e.g. Verified via video call and manager approval ticket #1234",
          "perc.ui.admin.authreadiness@Factor inspector",
          "perc.ui.admin.authreadiness@Look up a user's enrolled passkeys and authenticator app. Credential secrets are never shown. Every revocation or reset requires recent step-up verification and is written to the security audit log.",
          "perc.ui.admin.authreadiness@Username to inspect",
          "perc.ui.admin.authreadiness@Inspect factors",
          "perc.ui.admin.authreadiness@No passkeys enrolled for this user.",
          "perc.ui.admin.authreadiness@No authenticator app enrolled for this user.",
          "perc.ui.admin.authreadiness@Passkeys",
          "perc.ui.admin.authreadiness@Authenticator app (TOTP)",
          "perc.ui.admin.authreadiness@Created at",
          "perc.ui.admin.authreadiness@Last used at",
          "perc.ui.admin.authreadiness@Revoke passkey",
          "perc.ui.admin.authreadiness@Confirm revoke",
          "perc.ui.admin.authreadiness@Cancel",
          "perc.ui.admin.authreadiness@Reset authenticator app",
          "perc.ui.admin.authreadiness@Confirm reset",
          "perc.ui.admin.authreadiness@Revoking…",
          "perc.ui.admin.authreadiness@Resetting…",
          "perc.ui.admin.authreadiness@Unused recovery codes remaining",
          "perc.ui.admin.authreadiness@Target username is required.",
          "perc.ui.admin.authreadiness@SSO provider health",
          "perc.ui.admin.authreadiness@Enabled SAML certificates expiring within 30 days and incomplete OIDC settings are reported above. Open SSO Providers to refresh metadata or replace certificates.",
          "perc.ui.admin.authreadiness@Open SSO Providers",
          "perc.ui.admin.authreadiness@Enabled SCIM provisioning bearer tokens expiring within 30 days or already expired are reported above. Open SSO Providers and use SCIM Provisioning to rotate or revoke tokens.",
          "perc.ui.admin.authreadiness@No trusted devices registered for this user.",
          "perc.ui.admin.authreadiness@Confirm revoke all",
          "perc.ui.admin.authreadiness@Remembered devices can skip two-step verification for this user. Revoking a device requires recent step-up verification and is written to the security audit log.",
          "perc.ui.admin.authreadiness@Account security policy",
          "perc.ui.admin.authreadiness@Set the account policy and MFA enforcement cohort for this user. Changes require confirmation, recent step-up verification, and are written to the security audit log.",
          "perc.ui.admin.authreadiness@Account policy",
          "perc.ui.admin.authreadiness@Interactive MFA required",
          "perc.ui.admin.authreadiness@SSO external MFA",
          "perc.ui.admin.authreadiness@Non-interactive service",
          "perc.ui.admin.authreadiness@MFA enforcement cohort",
          "perc.ui.admin.authreadiness@Cohort must be 1-64 characters: letters, digits, \".\", \"_\" or \"-\", starting with a letter or digit.",
          "perc.ui.admin.authreadiness@Save policy",
          "perc.ui.admin.authreadiness@Confirm save policy",
          "perc.ui.admin.authreadiness@Account policy updated.",
          "perc.ui.admin.authreadiness@System service accounts cannot have their account policy changed.",
          "perc.ui.admin.authreadiness@Leave blank for no cohort",
          "perc.ui.admin.authreadiness@Saving\u2026",
          "perc.ui.admin.authreadiness@System service accounts keep the forced non-interactive service policy and cannot be changed here.",
          "perc.ui.admin.authreadiness@Current policy",
          "perc.ui.admin.authreadiness@Download JSON",
          "perc.ui.admin.authreadiness@Download CSV",
          "perc.ui.admin.authreadiness@Exporting…",
          "perc.ui.admin.authreadiness@Linked SSO accounts",
          "perc.ui.admin.authreadiness@External identities linked to this user's account. Force-unlinking requires recent step-up verification and is written to the security audit log.",
          "perc.ui.admin.authreadiness@No linked SSO accounts for this user.",
          "perc.ui.admin.authreadiness@Active SSO sessions",
          "perc.ui.admin.authreadiness@SSO sign-in sessions registered for this user across all cluster nodes. Signing out everywhere requires recent step-up verification, terminates active sessions, clears the registrations, and is written to the security audit log.",
          "perc.ui.admin.authreadiness@No active SSO sessions registered for this user.",
          "perc.ui.admin.authreadiness@Ref {0}",
          "perc.ui.admin.authreadiness@Sign out all sessions",
          "perc.ui.admin.authreadiness@Confirm sign out all",
          "perc.ui.admin.doctor@Command",
          "perc.ui.admin.doctor@Confirm & Apply",
          "perc.ui.admin.doctor@Confirm & Run",
          "perc.ui.admin.doctor@Diagnostics & Cleanups",
          "perc.ui.admin.doctor@Doctor",
          "perc.ui.admin.doctor@Fix",
          "perc.ui.admin.doctor@Item",
          "perc.ui.admin.doctor@Loading commands...",
          "perc.ui.admin.doctor@Message",
          "perc.ui.admin.doctor@No changes reported.",
          "perc.ui.admin.doctor@No doctor commands are available.",
          "perc.ui.admin.doctor@No repository fix modules are available.",
          "perc.ui.admin.doctor@Preview",
          "perc.ui.admin.doctor@Preview (dry run)",
          "perc.ui.admin.doctor@Preview and apply PSRxFix repository/DB repair modules. Requires the Admin role.",
          "perc.ui.admin.doctor@Repository Fixes",
          "perc.ui.admin.doctor@Reset",
          "perc.ui.admin.doctor@Run command",
          "perc.ui.admin.doctor@Run diagnostics, cleanups, and repository fixes with dry-run preview. Requires the Admin role.",
          "perc.ui.admin.doctor@You do not have permission to run Doctor.",
          "perc.ui.admin.packages@1.0.0",
          "perc.ui.admin.packages@Add",
          "perc.ui.admin.packages@Add all",
          "perc.ui.admin.packages@All categories",
          "perc.ui.admin.packages@Applying...",
          "perc.ui.admin.packages@Are you sure you want to completely remove {0} and all of its components and configuration files?",
          "perc.ui.admin.packages@Assigned communities",
          "perc.ui.admin.packages@Assigned packages",
          "perc.ui.admin.packages@Author a new .ppkg package from CMS design objects, preview its dependencies, and download the archive.",
          "perc.ui.admin.packages@Available communities",
          "perc.ui.admin.packages@Available packages",
          "perc.ui.admin.packages@Build & Download .ppkg",
          "perc.ui.admin.packages@Building package...",
          "perc.ui.admin.packages@By Community",
          "perc.ui.admin.packages@By Package",
          "perc.ui.admin.packages@Category",
          "perc.ui.admin.packages@Checking package dependencies...",
          "perc.ui.admin.packages@Choose a .ppkg file to upload.",
          "perc.ui.admin.packages@Close",
          "perc.ui.admin.packages@Communities",
          "perc.ui.admin.packages@Communities for package: {0}",
          "perc.ui.admin.packages@Config Status",
          "perc.ui.admin.packages@Configuration reapplied successfully.",
          "perc.ui.admin.packages@Confirm Uninstall",
          "perc.ui.admin.packages@Convert to Source",
          "perc.ui.admin.packages@Convert to Source: {0}",
          "perc.ui.admin.packages@Convert {0} to a source package? This allows editing its definition in Developer tools.",
          "perc.ui.admin.packages@Converting package to source...",
          "perc.ui.admin.packages@Dependencies were found for {0}. Review the warnings below before proceeding:",
          "perc.ui.admin.packages@Dependency",
          "perc.ui.admin.packages@Dependency Preview",
          "perc.ui.admin.packages@Describe what this package contains",
          "perc.ui.admin.packages@Description",
          "perc.ui.admin.packages@Design Object Type",
          "perc.ui.admin.packages@Design Objects",
          "perc.ui.admin.packages@Discard Changes",
          "perc.ui.admin.packages@Dismiss",
          "perc.ui.admin.packages@Element Type",
          "perc.ui.admin.packages@Excluded",
          "perc.ui.admin.packages@Export .ppkg",
          "perc.ui.admin.packages@Failed to build package.",
          "perc.ui.admin.packages@Failed to load design object types.",
          "perc.ui.admin.packages@Failed to load design objects.",
          "perc.ui.admin.packages@Failed to resolve package dependencies.",
          "perc.ui.admin.packages@Filter by name or ID...",
          "perc.ui.admin.packages@Filter by name, publisher, or description...",
          "perc.ui.admin.packages@Filter communities...",
          "perc.ui.admin.packages@Filter design objects",
          "perc.ui.admin.packages@Filter items",
          "perc.ui.admin.packages@Filter packages",
          "perc.ui.admin.packages@Filter packages...",
          "perc.ui.admin.packages@Included",
          "perc.ui.admin.packages@Inspect installed CMS packages, upload and install .ppkg archives, build new packages from design objects, view package elements, export packages, verify integrity, reapply configuration or community visibility, convert unlocked packages to source, or uninstall user packages.",
          "perc.ui.admin.packages@Install Date",
          "perc.ui.admin.packages@Installed Packages",
          "perc.ui.admin.packages@Installer",
          "perc.ui.admin.packages@Loading design object types...",
          "perc.ui.admin.packages@Loading design objects...",
          "perc.ui.admin.packages@Loading package elements...",
          "perc.ui.admin.packages@Lock Status",
          "perc.ui.admin.packages@Message",
          "perc.ui.admin.packages@Missing design objects: {0}",
          "perc.ui.admin.packages@Name",
          "perc.ui.admin.packages@No design objects of this type are available.",
          "perc.ui.admin.packages@No design objects selected yet.",
          "perc.ui.admin.packages@No matching items.",
          "perc.ui.admin.packages@No packages match the current filter.",
          "perc.ui.admin.packages@Object GUID",
          "perc.ui.admin.packages@Only .ppkg package files can be uploaded.",
          "perc.ui.admin.packages@Package Builder",
          "perc.ui.admin.packages@Package Elements: {0}",
          "perc.ui.admin.packages@Package Manager",
          "perc.ui.admin.packages@Package Metadata",
          "perc.ui.admin.packages@Package Name",
          "perc.ui.admin.packages@Package Status",
          "perc.ui.admin.packages@Package built as {0}.",
          "perc.ui.admin.packages@Package export failed.",
          "perc.ui.admin.packages@Package exported as {0}.",
          "perc.ui.admin.packages@Package file (.ppkg)",
          "perc.ui.admin.packages@Package name is required.",
          "perc.ui.admin.packages@Package upload or install failed.",
          "perc.ui.admin.packages@Package uploaded and installed successfully.",
          "perc.ui.admin.packages@Package verification completed with no issues.",
          "perc.ui.admin.packages@Package verification failed with no additional details.",
          "perc.ui.admin.packages@Packages",
          "perc.ui.admin.packages@Packages for community: {0}",
          "perc.ui.admin.packages@Preview Dependencies",
          "perc.ui.admin.packages@Preview dependencies to see what will be included.",
          "perc.ui.admin.packages@Publisher",
          "perc.ui.admin.packages@Publisher name",
          "perc.ui.admin.packages@Reapply Configuration",
          "perc.ui.admin.packages@Reapply Visibility",
          "perc.ui.admin.packages@Refresh",
          "perc.ui.admin.packages@Remove",
          "perc.ui.admin.packages@Remove all",
          "perc.ui.admin.packages@Remove {0}",
          "perc.ui.admin.packages@Resolving dependencies...",
          "perc.ui.admin.packages@Save Visibility",
          "perc.ui.admin.packages@Saving...",
          "perc.ui.admin.packages@Select a .ppkg package archive to upload and install on the server.",
          "perc.ui.admin.packages@Select all selectable packages",
          "perc.ui.admin.packages@Select an item from the list to manage its visibility assignments.",
          "perc.ui.admin.packages@Select at least one design object.",
          "perc.ui.admin.packages@Select design object type",
          "perc.ui.admin.packages@Select package {0}",
          "perc.ui.admin.packages@Select {0}",
          "perc.ui.admin.packages@Selected Design Objects ({0})",
          "perc.ui.admin.packages@System",
          "perc.ui.admin.packages@This package has no recorded elements.",
          "perc.ui.admin.packages@Type",
          "perc.ui.admin.packages@Uninstall",
          "perc.ui.admin.packages@Uninstall Anyway",
          "perc.ui.admin.packages@Uninstall Package: {0}",
          "perc.ui.admin.packages@Uninstall completed with errors. Review the messages below.",
          "perc.ui.admin.packages@Uninstall completed.",
          "perc.ui.admin.packages@Uninstalling package...",
          "perc.ui.admin.packages@Unsaved changes",
          "perc.ui.admin.packages@Upload & Install",
          "perc.ui.admin.packages@Upload & Install .ppkg",
          "perc.ui.admin.packages@Upload & Install .ppkg Package",
          "perc.ui.admin.packages@Uploading and installing package...",
          "perc.ui.admin.packages@User",
          "perc.ui.admin.packages@Verify",
          "perc.ui.admin.packages@Verify Package: {0}",
          "perc.ui.admin.packages@Verifying package...",
          "perc.ui.admin.packages@Version",
          "perc.ui.admin.packages@View Elements",
          "perc.ui.admin.packages@Visibility",
          "perc.ui.admin.packages@Visibility associations saved successfully.",
          "perc.ui.admin.packages@Visibility reapplied successfully.",
          "perc.ui.admin.packages@Visibility view mode",
          "perc.ui.admin.packages@e.g. acme.my.package",
          "perc.ui.admin.packages@{0} is a System package and cannot be uninstalled.",
          "perc.ui.admin.packages@{0} is locked and cannot be converted to source.",
          "perc.ui.admin.packages@{0} resolved design objects",
          "perc.ui.admin.packages@{0} selected",
          "perc.ui.admin.scim@Allow identity providers to provision and deprovision users and groups automatically over SCIM 2.0. Requires the Admin role; the bearer token is stored hashed and shown only once.",
          "perc.ui.admin.scim@Bearer token",
          "perc.ui.admin.scim@Bearer token revoked.",
          "perc.ui.admin.scim@Configured",
          "perc.ui.admin.scim@Copy this token now. It will not be shown again.",
          "perc.ui.admin.scim@Created {0}",
          "perc.ui.admin.scim@Discovery endpoints",
          "perc.ui.admin.scim@Enable SCIM provisioning",
          "perc.ui.admin.scim@Generate token",
          "perc.ui.admin.scim@New bearer token generated.",
          "perc.ui.admin.scim@Not configured",
          "perc.ui.admin.scim@Revoke the current bearer token? Provisioning clients will stop working until a new token is issued.",
          "perc.ui.admin.scim@Revoke token",
          "perc.ui.admin.scim@Rotate token",
          "perc.ui.admin.scim@SCIM Provisioning",
          "perc.ui.admin.scim@SCIM base URL",
          "perc.ui.admin.scim@SCIM provisioning saved.",
          "perc.ui.admin.scim@You do not have permission to manage SCIM provisioning.",
          "perc.ui.admin.scim@Token expiry (days, blank = never)",
          "perc.ui.admin.scim@Overlap grace (minutes, 0 = immediate)",
          "perc.ui.admin.scim@Expires {0}",
          "perc.ui.admin.scim@Token expires soon",
          "perc.ui.admin.scim@Token expired",
          "perc.ui.admin.scim@Previous token valid until {0} ({1} minutes remaining)",
          "perc.ui.admin.scim@Revoke previous token",
          "perc.ui.admin.scim@Revoke the previous token now? Identity providers still using it will fail with 401.",
          "perc.ui.admin.scim@Previous token revoked.",
          "perc.ui.admin.scim@Deactivated users",
          "perc.ui.admin.scim@Users deprovisioned by the identity provider over SCIM (active=false). Clear an entry to reactivate a user after their account is restored locally.",
          "perc.ui.admin.scim@No SCIM-deactivated users.",
          "perc.ui.admin.scim@Reactivate",
          "perc.ui.admin.scim@Clear the SCIM deactivation for {0}? The user can sign in again after their account is restored.",
          "perc.ui.admin.scim@Deactivated user cleared.",
          "perc.ui.admin.scim@SCIM bearer tokens",
          "perc.ui.admin.scim@Rotate token {0}? The new secret is shown only once.",
          "perc.ui.admin.scim@Bearer token updated.",
          "perc.ui.admin.scim@Never expires (clear expiry)",
          "perc.ui.admin.scim@New expiry (days, blank = keep current)",
          "perc.ui.admin.serverconsole@Append command output",
          "perc.ui.admin.serverconsole@Clear",
          "perc.ui.admin.serverconsole@Command",
          "perc.ui.admin.serverconsole@Copy",
          "perc.ui.admin.serverconsole@No commands run yet. Enter a command above and press Enter.",
          "perc.ui.admin.serverconsole@Run",
          "perc.ui.admin.serverconsole@Run Rhythmyx server console commands. Requires the Admin role; every command executes with server privileges.",
          "perc.ui.admin.serverconsole@Running…",
          "perc.ui.admin.serverconsole@e.g. show version",
          "perc.ui.admin.serverconsole@{0} command(s) in history",
          "perc.ui.admin.shell.task.option@Custom...",
          "perc.ui.admin.shell.task.option@Purge Expired Log",
          "perc.ui.admin.shell.task.option@Purge Publishing Log",
          "perc.ui.admin.shell.task.option@Purge Revisions",
          "perc.ui.admin.shell.task.option@Purge Scheduled Task Log",
          "perc.ui.admin.shell.task.option@Run Command",
          "perc.ui.admin.shell.task.option@Run Edition",
          "perc.ui.admin.shell.task@Class:",
          "perc.ui.admin.shell.task@Cron:",
          "perc.ui.admin.shell.task@Delete",
          "perc.ui.admin.shell.task@Edit",
          "perc.ui.admin.shell.task@Enter fully-qualified class name",
          "perc.ui.admin.shell.task@Subject:",
          "perc.ui.admin.tools.consistencychecker@No consistency issues found. System is fully aligned.",
          "perc.ui.admin.tools.consistencychecker@Reported Issues",
          "perc.ui.admin.tools.consistencychecker@Run Consistency Check",
          "perc.ui.admin.tools.consistencychecker@Status:",
          "perc.ui.admin.tools.consistencychecker@System Consistency Checker",
          "perc.ui.admin.tools@Auth & MFA Readiness",
          "perc.ui.admin.tools@Doctor",
          "perc.ui.admin.tools@Server Console",
          "perc.ui.admin.tools@Variant Migration",
          "perc.ui.admin.variantmigration@Already Processed",
          "perc.ui.admin.variantmigration@Back to Variants Selection",
          "perc.ui.admin.variantmigration@Content Type IDs",
          "perc.ui.admin.variantmigration@Conversion Results",
          "perc.ui.admin.variantmigration@Convert",
          "perc.ui.admin.variantmigration@Convert legacy XSL variants into shared templates. Requires the Admin role.",
          "perc.ui.admin.variantmigration@No migratable variants were found.",
          "perc.ui.admin.variantmigration@No variants were converted.",
          "perc.ui.admin.variantmigration@Resource",
          "perc.ui.admin.variantmigration@Select variant {0}",
          "perc.ui.admin.variantmigration@Selected",
          "perc.ui.admin.variantmigration@Template Name",
          "perc.ui.admin.variantmigration@Variant Migration",
          "perc.ui.admin.variantmigration@Variant Name",
          "perc.ui.admin.variantmigration@You do not have permission to migrate variants.",
          "perc.ui.admin@An unexpected error occurred.",
          "perc.ui.admin@Are you sure you want to delete task \"{0}\"?",
          "perc.ui.admin@Are you sure you want to purge all execution logs?",
          "perc.ui.admin@Body",
          "perc.ui.admin@Cancel",
          "perc.ui.admin@Create Task",
          "perc.ui.admin@Cron Expression",
          "perc.ui.admin@Cron expression is required.",
          "perc.ui.admin@Delete Task",
          "perc.ui.admin@Detail Message",
          "perc.ui.admin@Edit Task",
          "perc.ui.admin@Elapsed (HH:mm:ss)",
          "perc.ui.admin@Email Addresses",
          "perc.ui.admin@Enabled",
          "perc.ui.admin@End Time",
          "perc.ui.admin@Execution Logs",
          "perc.ui.admin@Hide log details",
          "perc.ui.admin@Loading...",
          "perc.ui.admin@Log Time",
          "perc.ui.admin@Message",
          "perc.ui.admin@Notification Settings",
          "perc.ui.admin@Notification Template",
          "perc.ui.admin@Notify When",
          "perc.ui.admin@Packages",
          "perc.ui.admin@Purge Logs",
          "perc.ui.admin@Run Now",
          "perc.ui.admin@Save",
          "perc.ui.admin@Scheduled Tasks",
          "perc.ui.admin@Server",
          "perc.ui.admin@Server Name",
          "perc.ui.admin@Show log details",
          "perc.ui.admin@Start Time",
          "perc.ui.admin@Subject",
          "perc.ui.admin@Task Name",
          "perc.ui.admin@Task Type",
          "perc.ui.admin@Task execution triggered successfully.",
          "perc.ui.admin@Task name is required.",
          "perc.ui.admin@Task type is required.",
          "perc.ui.admin@Template Name",
          "perc.ui.admin@Unable to load {0}. Other Admin tabs remain available."
      );

  /**
   * Reviewed product-sense pins (source en-us -> locale -> expected segment). Pins the
   * wrong-sense repairs applied during the #8892 review (email Body, plain Command, MFA
   * acronym, break-glass recovery, Doctor product name, Auth & MFA Readiness, and the
   * cache-hit label corrections), plus the Erlang-review repairs on PR #8997 (apply-changes
   * vs. application for Confirm & Apply / Applying..., task execution for Run Now, package
   * creation for Building package..., and design-object identifier for Filter by name or ID...),
   * plus the round-2 repairs on PR #8997 (Server Console command execution for Run / Running…,
   * scheduler Cron for Cron Expression, and package access visibility for Visibility),
   * plus the round-3 repairs on PR #8997 (scheduler Cron for Cron: — zh krone-currency and
   * it chronology senses corrected — Doctor repository-repair Fix for perc.ui.admin.doctor@Fix,
   * and doctor Item aligned to the merged #8995 canonical Élément family on rebase),
   * plus the #9142 SCIM repairs (latin Admin role literal restored in the long bearer-token
   * sentence, credential-rotation sense for Rotate token, token (not ficha/marker) terminology,
   * and Created {0} aligned to the tokenCreatedAt date sense).
   */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
      Map.entry(
      "Applying...",
          Map.ofEntries(
            Map.entry("ar", "جارٍ التطبيق..."),
            Map.entry("bn", "প্রয়োগ করা হচ্ছে..."),
            Map.entry("de", "Anwenden..."),
            Map.entry("fr", "Application des modifications..."),
            Map.entry("he", "מחיל..."),
            Map.entry("hi", "लागू किया जा रहा है..."),
            Map.entry("it", "Applicazione in corso..."),
            Map.entry("ja-jp", "適用中..."),
            Map.entry("nb", "Bruker..."),
            Map.entry("sv", "Verkställer..."),
            Map.entry("te", "వర్తింపజేస్తోంది..."),
            Map.entry("tr", "Uygulanıyor..."),
            Map.entry("zh-cn", "正在应用..."),
            Map.entry("zh-tw", "正在應用...")
          )
      ),
      Map.entry(
      "Assigned packages",
          Map.ofEntries(
            Map.entry("fr", "Packages attribués")
          )
      ),
      Map.entry(
      "Assist a user who lost all authenticators and recovery codes after confirming their identity out-of-band. Every action is written to the security audit log and invalidates active sessions upon reset.",
          Map.ofEntries(
            Map.entry("de", "Unterstützen Sie einen Benutzer, der alle Authentifikatoren und Wiederherstellungscodes verloren hat, nachdem seine Identität über einen separaten Kanal bestätigt wurde. Jede Aktion wird in das Sicherheitsüberwachungsprotokoll geschrieben und macht aktive Sitzungen beim Zurücksetzen ungültig.")
          )
      ),
      Map.entry(
      "Auth & MFA Readiness",
          Map.ofEntries(
            Map.entry("ar", "جاهزية المصادقة و MFA"),
            Map.entry("bn", "প্রমাণীকরণ ও MFA প্রস্তুতি"),
            Map.entry("de", "Authentifizierungs- und MFA-Bereitschaft"),
            Map.entry("es", "Preparación de autenticación y MFA"),
            Map.entry("fr", "Préparation à l'authentification et au MFA"),
            Map.entry("he", "מוכנות אימות ו-MFA"),
            Map.entry("hi", "प्रमाणीकरण और MFA तैयारी"),
            Map.entry("it", "Idoneità di autenticazione e MFA"),
            Map.entry("ja-jp", "認証と MFA の準備状況"),
            Map.entry("nb", "Autentiserings- og MFA-beredskap"),
            Map.entry("nl", "Gereedheid voor authenticatie en MFA"),
            Map.entry("pl", "Gotowość uwierzytelniania i MFA"),
            Map.entry("pt", "Prontidão de autenticação e MFA"),
            Map.entry("ru", "Готовность аутентификации и MFA"),
            Map.entry("sv", "Autentiserings- och MFA-beredskap"),
            Map.entry("te", "ప్రామాణీకరణ మరియు MFA సన్నద్ధత"),
            Map.entry("tr", "Kimlik doğrulama ve MFA hazırlığı"),
            Map.entry("uk", "Готовність автентифікації та MFA"),
            Map.entry("zh-cn", "认证与 MFA 就绪状态"),
            Map.entry("zh-tw", "認證與 MFA 就緒狀態")
          )
      ),
      Map.entry(
      "Author a new .ppkg package from CMS design objects, preview its dependencies, and download the archive.",
          Map.ofEntries(
            Map.entry("zh-cn", "从 CMS 设计对象创建新的 .ppkg 软件包，预览其依赖项，然后下载存档。"),
            Map.entry("zh-tw", "從 CMS 設計對象建立新的 .ppkg 軟件包，預覽其依賴項，然後下載存檔。")
          )
      ),
      Map.entry(
      "Available packages",
          Map.ofEntries(
            Map.entry("fr", "Packages disponibles"),
            Map.entry("zh-cn", "可用软件包"),
            Map.entry("zh-tw", "可用軟件包")
          )
      ),
      Map.entry(
      "Body",
          Map.ofEntries(
            Map.entry("ar", "نص الرسالة"),
            Map.entry("bn", "বার্তার মূল অংশ"),
            Map.entry("de", "Inhalt"),
            Map.entry("es", "Cuerpo del mensaje"),
            Map.entry("fr", "Corps du message"),
            Map.entry("he", "גוף ההודעה"),
            Map.entry("hi", "संदेश का मुख्य भाग"),
            Map.entry("it", "Corpo del messaggio"),
            Map.entry("ja-jp", "本文"),
            Map.entry("nb", "Brødtekst"),
            Map.entry("nl", "Berichttekst"),
            Map.entry("pl", "Treść"),
            Map.entry("pt", "Corpo da mensagem"),
            Map.entry("ru", "Текст сообщения"),
            Map.entry("sv", "Brödtext"),
            Map.entry("te", "సందేశం ముఖ్యభాగం"),
            Map.entry("tr", "İleti gövdesi"),
            Map.entry("uk", "Тіло повідомлення"),
            Map.entry("zh-cn", "正文"),
            Map.entry("zh-tw", "內文")
          )
      ),
      Map.entry(
      "Break-glass MFA recovery",
          Map.ofEntries(
            Map.entry("ar", "استرداد MFA بحالة break-glass"),
            Map.entry("bn", "ব্রেক-গ্লাস MFA পুনরুদ্ধার"),
            Map.entry("de", "Break-Glass-MFA-Wiederherstellung"),
            Map.entry("es", "Recuperación de MFA break-glass"),
            Map.entry("fr", "Récupération MFA break-glass"),
            Map.entry("he", "שחזור break-glass MFA"),
            Map.entry("hi", "ब्रेक-ग्लास MFA पुनर्प्राप्ति"),
            Map.entry("it", "Ripristino MFA break-glass"),
            Map.entry("ja-jp", "ブレークグラス MFA 回復"),
            Map.entry("nb", "Break-glass MFA-gjenoppretting"),
            Map.entry("nl", "Break-glass MFA-herstel"),
            Map.entry("pl", "Odzyskiwanie MFA break-glass"),
            Map.entry("pt", "Recuperação de MFA break-glass"),
            Map.entry("ru", "Восстановление MFA break-glass"),
            Map.entry("sv", "Break-glass MFA-återställning"),
            Map.entry("te", "బ్రేక్-గ్లాస్ MFA రికవరీ"),
            Map.entry("tr", "Break-glass MFA kurtarma"),
            Map.entry("uk", "Відновлення MFA break-glass"),
            Map.entry("zh-cn", "break-glass MFA 恢复"),
            Map.entry("zh-tw", "break-glass MFA 恢復")
          )
      ),
      Map.entry(
      "Building package...",
          Map.ofEntries(
            Map.entry("ar", "جارٍ إنشاء الحزمة..."),
            Map.entry("bn", "প্যাকেজ তৈরি করা হচ্ছে..."),
            Map.entry("de", "Paket wird erstellt..."),
            Map.entry("es", "Creando paquete..."),
            Map.entry("fr", "Création du package..."),
            Map.entry("he", "יוצר חבילה..."),
            Map.entry("hi", "पैकेज बनाया जा रहा है..."),
            Map.entry("it", "Creazione del pacchetto..."),
            Map.entry("nb", "Oppretter pakke..."),
            Map.entry("nl", "Pakket wordt aangemaakt..."),
            Map.entry("pl", "Tworzenie pakietu..."),
            Map.entry("pt", "Criando pacote..."),
            Map.entry("ru", "Создание пакета..."),
            Map.entry("sv", "Skapar paket..."),
            Map.entry("te", "ప్యాకేజీని సృష్టిస్తోంది..."),
            Map.entry("tr", "Paket oluşturuluyor..."),
            Map.entry("zh-cn", "正在构建软件包..."),
            Map.entry("zh-tw", "正在建置軟件包...")
          )
      ),
      Map.entry(
      "By Community",
          Map.ofEntries(
            Map.entry("de", "Nach Community")
          )
      ),
      Map.entry(
      "By Package",
          Map.ofEntries(
            Map.entry("fr", "Par package"),
            Map.entry("ru", "По пакету"),
            Map.entry("zh-cn", "按软件包"),
            Map.entry("zh-tw", "按軟件包")
          )
      ),
      Map.entry(
      "Checking package dependencies...",
          Map.ofEntries(
            Map.entry("zh-cn", "正在检查软件包依赖关系..."),
            Map.entry("zh-tw", "正在檢查軟件包依賴關係...")
          )
      ),
      Map.entry(
      "Choose a .ppkg file to upload.",
          Map.ofEntries(
            Map.entry("fr", "Choisissez un fichier .ppkg à téléverser.")
          )
      ),
      Map.entry(
      "Command",
          Map.ofEntries(
            Map.entry("ar", "الأمر"),
            Map.entry("bn", "কমান্ড"),
            Map.entry("de", "Befehl"),
            Map.entry("es", "Comando"),
            Map.entry("fr", "Commande"),
            Map.entry("he", "פקודה"),
            Map.entry("hi", "कमांड"),
            Map.entry("it", "Comando"),
            Map.entry("ja-jp", "コマンド"),
            Map.entry("nb", "Kommando"),
            Map.entry("nl", "Opdracht"),
            Map.entry("pl", "Polecenie"),
            Map.entry("pt", "Comando"),
            Map.entry("ru", "Команда"),
            Map.entry("sv", "Kommando"),
            Map.entry("te", "కమాండ్"),
            Map.entry("tr", "Komut"),
            Map.entry("uk", "Команда"),
            Map.entry("zh-cn", "命令"),
            Map.entry("zh-tw", "命令")
          )
      ),
      Map.entry(
      "Communities for package: {0}",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包的社区：{0}"),
            Map.entry("zh-tw", "軟件包的社區：{0}")
          )
      ),
      Map.entry(
      "Confirm & Apply",
          Map.ofEntries(
            Map.entry("bn", "নিশ্চিত করুন এবং প্রয়োগ করুন"),
            Map.entry("fr", "Confirmer et appliquer"),
            Map.entry("hi", "पुष्टि करें और लागू करें"),
            Map.entry("ja-jp", "確認して適用する"),
            Map.entry("pt", "Confirmar e aplicar"),
            Map.entry("sv", "Bekräfta och verkställ"),
            Map.entry("te", "నిర్ధారించండి & వర్తింపజేయండి"),
            Map.entry("zh-cn", "确认并应用"),
            Map.entry("zh-tw", "確認並應用")
          )
      ),
      Map.entry(
      "Convert {0} to a source package? This allows editing its definition in Developer tools.",
          Map.ofEntries(
            Map.entry("zh-cn", "将 {0} 转换为源软件包？这允许在开发人员工具中编辑其定义。"),
            Map.entry("zh-tw", "將 {0} 轉換為源軟件包？這允許在開發人員工具中編輯其定義。")
          )
      ),
      Map.entry(
      "Converting package to source...",
          Map.ofEntries(
            Map.entry("zh-cn", "正在将软件包转换为源..."),
            Map.entry("zh-tw", "正在將軟件包轉換為源...")
          )
      ),
      Map.entry(
      "Cron Expression",
          Map.ofEntries(
            Map.entry("zh-cn", "Cron 表达式"),
            Map.entry("zh-tw", "Cron 表達式")
          )
      ),
      Map.entry(
      "Cron:",
          Map.ofEntries(
            Map.entry("it", "Cron:"),
            Map.entry("zh-cn", "Cron："),
            Map.entry("zh-tw", "Cron：")
          )
      ),
      Map.entry(
      "Describe what this package contains",
          Map.ofEntries(
            Map.entry("fr", "Décrivez ce que contient ce package")
          )
      ),
      Map.entry(
      "Email",
          Map.ofEntries(
            Map.entry("he", "דוא״ל")
          )
      ),
      Map.entry(
      "Enabled",
          Map.ofEntries(
            Map.entry("de", "Aktiviert"),
            Map.entry("te", "ఎనేబుల్ చేయబడింది")
          )
      ),
      Map.entry(
      "Export CSV",
          Map.ofEntries(
            Map.entry("hi", "CSV निर्यात करें")
          )
      ),
      Map.entry(
      "Exporting…",
          Map.ofEntries(
            Map.entry("es", "Exportando…"),
            Map.entry("pl", "Eksportowanie…"),
            Map.entry("pt", "Exportando…"),
            Map.entry("uk", "Експортування…"),
            Map.entry("zh-cn", "正在导出…"),
            Map.entry("zh-tw", "正在匯出…")
          )
      ),
      Map.entry(
      "Failed to build package.",
          Map.ofEntries(
            Map.entry("zh-cn", "构建软件包失败。"),
            Map.entry("zh-tw", "建置軟件包失敗。")
          )
      ),
      Map.entry(
      "Failed to resolve package dependencies.",
          Map.ofEntries(
            Map.entry("zh-cn", "无法解析软件包依赖关系。"),
            Map.entry("zh-tw", "無法解析軟件包依賴關係。")
          )
      ),
      Map.entry(
      "Filter packages",
          Map.ofEntries(
            Map.entry("zh-cn", "过滤软件包"),
            Map.entry("zh-tw", "過濾軟件包")
          )
      ),
      Map.entry(
      "Filter packages...",
          Map.ofEntries(
            Map.entry("fr", "Filtrer les packages...")
          )
      ),
      Map.entry(
      "Filter by name or ID...",
          Map.ofEntries(
            Map.entry("ar", "التصفية حسب الاسم أو المعرّف..."),
            Map.entry("es", "Filtrar por nombre o ID...")
          )
      ),
      Map.entry(
      "Fix",
          Map.ofEntries(
            Map.entry("he", "לתקן"),
            Map.entry("nb", "Reparere"),
            Map.entry("zh-cn", "修复"),
            Map.entry("zh-tw", "修復")
          )
      ),
      Map.entry(
      "Initiate break-glass recovery",
          Map.ofEntries(
            Map.entry("ar", "بدء استرداد break-glass"),
            Map.entry("bn", "ব্রেক-গ্লাস পুনরুদ্ধার শুরু করুন"),
            Map.entry("de", "Break-Glass-Wiederherstellung starten"),
            Map.entry("es", "Iniciar la recuperación break-glass"),
            Map.entry("fr", "Lancer la récupération break-glass"),
            Map.entry("he", "התחל שחזור break-glass"),
            Map.entry("hi", "ब्रेक-ग्लास रिकवरी आरंभ करें"),
            Map.entry("it", "Avvia il ripristino break-glass"),
            Map.entry("ja-jp", "ブレークグラス回復を開始"),
            Map.entry("nb", "Start break-glass-gjenoppretting"),
            Map.entry("nl", "Break-glass-herstel starten"),
            Map.entry("pl", "Rozpocznij odzyskiwanie break-glass"),
            Map.entry("pt", "Iniciar recuperação break-glass"),
            Map.entry("ru", "Запустить восстановление break-glass"),
            Map.entry("sv", "Starta break-glass-återställning"),
            Map.entry("te", "బ్రేక్-గ్లాస్ రికవరీని ప్రారంభించండి"),
            Map.entry("tr", "Break-glass kurtarmayı başlat"),
            Map.entry("uk", "Запустити відновлення break-glass"),
            Map.entry("zh-cn", "启动 break-glass 恢复"),
            Map.entry("zh-tw", "啟動 break-glass 恢復")
          )
      ),
      Map.entry(
      "Installed Packages",
          Map.ofEntries(
            Map.entry("fr", "Packages installés")
          )
      ),
      Map.entry(
      "Issues",
          Map.ofEntries(
            Map.entry("bn", "সমস্যা"),
            Map.entry("es", "Problemas"),
            Map.entry("pl", "Problemy"),
            Map.entry("sv", "Problem"),
            Map.entry("uk", "Проблеми")
          )
      ),
      Map.entry(
      "Item",
          Map.ofEntries(
            Map.entry("es", "Elemento"),
            Map.entry("fr", "Élément"),
            Map.entry("it", "Elemento"),
            Map.entry("pl", "Element"),
            Map.entry("zh-cn", "项目"),
            Map.entry("zh-tw", "項目")
          )
      ),
      Map.entry(
      "Loading package elements...",
          Map.ofEntries(
            Map.entry("zh-cn", "正在加载软件包元素..."),
            Map.entry("zh-tw", "正在載入軟件包元素...")
          )
      ),
      Map.entry(
      "Loading...",
          Map.ofEntries(
            Map.entry("he", "טוען..."),
            Map.entry("pl", "Ładowanie..."),
            Map.entry("sv", "Laddar...")
          )
      ),
      Map.entry(
      "MFA enrolled",
          Map.ofEntries(
            Map.entry("ar", "تم تسجيل MFA"),
            Map.entry("bn", "MFA নিবন্ধিত"),
            Map.entry("de", "MFA registriert"),
            Map.entry("es", "MFA registrado"),
            Map.entry("fr", "MFA enregistré"),
            Map.entry("he", "MFA רשום"),
            Map.entry("hi", "MFA पंजीकृत"),
            Map.entry("it", "MFA registrato"),
            Map.entry("ja-jp", "MFA 登録済み"),
            Map.entry("nb", "MFA registrert"),
            Map.entry("nl", "MFA geregistreerd"),
            Map.entry("pl", "MFA zarejestrowane"),
            Map.entry("pt", "MFA registrado"),
            Map.entry("ru", "MFA зарегистрирован"),
            Map.entry("sv", "MFA registrerad"),
            Map.entry("te", "MFA నమోదు చేయబడింది"),
            Map.entry("tr", "MFA kayıtlı"),
            Map.entry("uk", "MFA зареєстровано"),
            Map.entry("zh-cn", "已注册 MFA"),
            Map.entry("zh-tw", "已註冊 MFA")
          )
      ),
      Map.entry(
      "MFA factors",
          Map.ofEntries(
            Map.entry("ar", "عوامل MFA"),
            Map.entry("bn", "MFA ফ্যাক্টর"),
            Map.entry("de", "MFA-Faktoren"),
            Map.entry("es", "Factores MFA"),
            Map.entry("fr", "Facteurs MFA"),
            Map.entry("he", "גורמי MFA"),
            Map.entry("hi", "MFA कारक"),
            Map.entry("it", "Fattori MFA"),
            Map.entry("ja-jp", "MFA 要素"),
            Map.entry("nb", "MFA-faktorer"),
            Map.entry("nl", "MFA-factoren"),
            Map.entry("pl", "Czynniki MFA"),
            Map.entry("pt", "Fatores MFA"),
            Map.entry("ru", "Факторы MFA"),
            Map.entry("sv", "MFA-faktorer"),
            Map.entry("te", "MFA కారకాలు"),
            Map.entry("tr", "MFA faktörleri"),
            Map.entry("uk", "Фактори MFA"),
            Map.entry("zh-cn", "MFA 因素"),
            Map.entry("zh-tw", "MFA 因素")
          )
      ),
      Map.entry(
      "MFA mode",
          Map.ofEntries(
            Map.entry("ar", "وضع MFA"),
            Map.entry("bn", "MFA মোড"),
            Map.entry("de", "MFA-Modus"),
            Map.entry("es", "Modo MFA"),
            Map.entry("fr", "Mode MFA"),
            Map.entry("he", "מצב MFA"),
            Map.entry("hi", "MFA मोड"),
            Map.entry("it", "Modalità MFA"),
            Map.entry("ja-jp", "MFA モード"),
            Map.entry("nb", "MFA-modus"),
            Map.entry("nl", "MFA-modus"),
            Map.entry("pl", "Tryb MFA"),
            Map.entry("pt", "Modo MFA"),
            Map.entry("ru", "Режим MFA"),
            Map.entry("sv", "MFA-läge"),
            Map.entry("te", "MFA మోడ్"),
            Map.entry("tr", "MFA modu"),
            Map.entry("uk", "Режим MFA")
          )
      ),
      Map.entry(
      "Message",
          Map.ofEntries(
            Map.entry("uk", "Повідомлення"),
            Map.entry("zh-cn", "消息"),
            Map.entry("zh-tw", "訊息")
          )
      ),
      Map.entry(
      "No doctor commands are available.",
          Map.ofEntries(
            Map.entry("ar", "لا توجد أوامر Doctor متاحة."),
            Map.entry("bn", "কোনো Doctor কমান্ড উপলব্ধ নেই।"),
            Map.entry("de", "Keine Doctor-Befehle verfügbar."),
            Map.entry("es", "No hay comandos de Doctor disponibles."),
            Map.entry("fr", "Aucune commande Doctor disponible."),
            Map.entry("he", "אין פקודות Doctor זמינות."),
            Map.entry("hi", "कोई Doctor कमांड उपलब्ध नहीं है।"),
            Map.entry("it", "Nessun comando Doctor disponibile."),
            Map.entry("ja-jp", "利用可能な Doctor コマンドはありません。"),
            Map.entry("nb", "Ingen Doctor-kommandoer er tilgjengelige."),
            Map.entry("nl", "Er zijn geen Doctor-opdrachten beschikbaar."),
            Map.entry("pl", "Brak dostępnych poleceń Doctor."),
            Map.entry("pt", "Nenhum comando Doctor disponível."),
            Map.entry("ru", "Команды Doctor недоступны."),
            Map.entry("sv", "Inga Doctor-kommandon är tillgängliga."),
            Map.entry("te", "Doctor ఆదేశాలు అందుబాటులో లేవు."),
            Map.entry("tr", "Kullanılabilir Doctor komutu yok."),
            Map.entry("uk", "Команди Doctor недоступні."),
            Map.entry("zh-cn", "没有可用的 Doctor 命令。"),
            Map.entry("zh-tw", "沒有可用的 Doctor 命令。")
          )
      ),
      Map.entry(
      "No migratable variants were found.",
          Map.ofEntries(
            Map.entry("es", "No se encontraron variantes migrables."),
            Map.entry("fr", "Aucune variante migrable n'a été trouvée."),
            Map.entry("tr", "Taşınabilir varyant bulunamadı.")
          )
      ),
      Map.entry(
      "No packages match the current filter.",
          Map.ofEntries(
            Map.entry("zh-cn", "没有软件包与当前过滤器匹配。"),
            Map.entry("zh-tw", "沒有軟件包與當前過濾器匹配。")
          )
      ),
      Map.entry(
      "Only .ppkg package files can be uploaded.",
          Map.ofEntries(
            Map.entry("fr", "Seuls les fichiers de package .ppkg peuvent être téléversés."),
            Map.entry("zh-cn", "只能上传.ppkg软件包文件。"),
            Map.entry("zh-tw", "只能上傳.ppkg軟件包文件。")
          )
      ),
      Map.entry(
      "Package Builder",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包生成器"),
            Map.entry("zh-tw", "軟件包生成器")
          )
      ),
      Map.entry(
      "Package Elements: {0}",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包元素：{0}"),
            Map.entry("zh-tw", "軟件包元素：{0}")
          )
      ),
      Map.entry(
      "Package Manager",
          Map.ofEntries(
            Map.entry("fr", "Gestionnaire de packages"),
            Map.entry("zh-cn", "软件包管理器"),
            Map.entry("zh-tw", "軟件包管理器")
          )
      ),
      Map.entry(
      "Package Metadata",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包元数据"),
            Map.entry("zh-tw", "軟件包元數據")
          )
      ),
      Map.entry(
      "Package Name",
          Map.ofEntries(
            Map.entry("fr", "Nom du package"),
            Map.entry("zh-cn", "软件包名称"),
            Map.entry("zh-tw", "軟件包名稱")
          )
      ),
      Map.entry(
      "Package Status",
          Map.ofEntries(
            Map.entry("fr", "Statut du package"),
            Map.entry("zh-cn", "软件包状态"),
            Map.entry("zh-tw", "軟件包狀態")
          )
      ),
      Map.entry(
      "Package built as {0}.",
          Map.ofEntries(
            Map.entry("fr", "Package créé sous {0}."),
            Map.entry("zh-cn", "软件包已构建为 {0}。"),
            Map.entry("zh-tw", "軟件包已建置為 {0}。")
          )
      ),
      Map.entry(
      "Package export failed.",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包导出失败。"),
            Map.entry("zh-tw", "軟件包匯出失敗。")
          )
      ),
      Map.entry(
      "Package exported as {0}.",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包已导出为 {0}。"),
            Map.entry("zh-tw", "軟件包已匯出為 {0}。")
          )
      ),
      Map.entry(
      "Package file (.ppkg)",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包文件（.ppkg）"),
            Map.entry("zh-tw", "軟件包文件（.ppkg）")
          )
      ),
      Map.entry(
      "Package name is required.",
          Map.ofEntries(
            Map.entry("zh-cn", "软件包名称为必填项。"),
            Map.entry("zh-tw", "軟件包名稱為必填項。")
          )
      ),
      Map.entry(
      "Package upload or install failed.",
          Map.ofEntries(
            Map.entry("fr", "Le téléversement ou l'installation du package a échoué."),
            Map.entry("zh-cn", "软件包上传或安装失败。"),
            Map.entry("zh-tw", "軟件包上傳或安裝失敗。")
          )
      ),
      Map.entry(
      "Package uploaded and installed successfully.",
          Map.ofEntries(
            Map.entry("fr", "Package téléversé et installé avec succès."),
            Map.entry("zh-cn", "软件包上传并安装成功。"),
            Map.entry("zh-tw", "軟件包上傳並安裝成功。")
          )
      ),
      Map.entry(
      "Package verification completed with no issues.",
          Map.ofEntries(
            Map.entry("fr", "Vérification du package terminée sans problème."),
            Map.entry("zh-cn", "软件包验证完成，没有问题。"),
            Map.entry("zh-tw", "軟件包驗證完成，沒有問題。")
          )
      ),
      Map.entry(
      "Package verification failed with no additional details.",
          Map.ofEntries(
            Map.entry("fr", "La vérification du package a échoué sans détails supplémentaires."),
            Map.entry("zh-cn", "软件包验证失败，没有更多详细信息。"),
            Map.entry("zh-tw", "軟件包驗證失敗，沒有更多詳細資訊。")
          )
      ),
      Map.entry(
      "Packages",
          Map.ofEntries(
            Map.entry("fr", "Packages"),
            Map.entry("zh-cn", "软件包"),
            Map.entry("zh-tw", "軟件包")
          )
      ),
      Map.entry(
      "Packages for community: {0}",
          Map.ofEntries(
            Map.entry("fr", "Packages pour la communauté : {0}")
          )
      ),
      Map.entry(
      "Preview and apply PSRxFix repository/DB repair modules. Requires the Admin role.",
          Map.ofEntries(
            Map.entry("zh-cn", "预览并应用 PSRxFix 存储库/DB 修复模块。需要 Admin 角色。"),
            Map.entry("zh-tw", "預覽並應用 PSRxFix 儲存庫/DB 修復模組。需要 Admin 角色。")
          )
      ),
      Map.entry(
      "Purge Revisions",
          Map.ofEntries(
            Map.entry("es", "Purgar revisiones"),
            Map.entry("tr", "Revizyonları Temizle")
          )
      ),
      Map.entry(
      "Ready accounts",
          Map.ofEntries(
            Map.entry("de", "Bereite Konten"),
            Map.entry("zh-cn", "就绪账户"),
            Map.entry("zh-tw", "就緒帳戶")
          )
      ),
      Map.entry(
      "Recover MFA",
          Map.ofEntries(
            Map.entry("hi", "MFA पुनर्प्राप्त करें")
          )
      ),
      Map.entry(
      "Refresh",
          Map.ofEntries(
            Map.entry("ar", "تحديث"),
            Map.entry("nb", "Oppdater")
          )
      ),
      Map.entry(
      "Reset",
          Map.ofEntries(
            Map.entry("es", "Restablecer"),
            Map.entry("pl", "Resetuj"),
            Map.entry("pt", "Redefinir"),
            Map.entry("ru", "Сбросить")
          )
      ),
      Map.entry(
      "Reset MFA factors immediately without sending email link",
          Map.ofEntries(
            Map.entry("pl", "Natychmiast zresetuj czynniki MFA bez wysyłania linku e-mail.")
          )
      ),
      Map.entry(
      "Resource",
          Map.ofEntries(
            Map.entry("nl", "Resource"),
            Map.entry("pl", "Zasób")
          )
      ),
      Map.entry(
      "Run",
          Map.ofEntries(
            Map.entry("ar", "تشغيل"),
            Map.entry("he", "הרץ"),
            Map.entry("hi", "चलाएँ"),
            Map.entry("ja-jp", "実行"),
            Map.entry("ru", "Выполнить"),
            Map.entry("te", "అమలు చేయండి"),
            Map.entry("uk", "Виконати"),
            Map.entry("zh-cn", "运行"),
            Map.entry("zh-tw", "運行")
          )
      ),
      Map.entry(
      "Run Edition",
          Map.ofEntries(
            Map.entry("ar", "تشغيل الإصدار"),
            Map.entry("de", "Edition ausführen"),
            Map.entry("ja-jp", "エディションを実行"),
            Map.entry("ru", "Запустить выпуск"),
            Map.entry("zh-cn", "运行发行版"),
            Map.entry("zh-tw", "執行發行版")
          )
      ),
      Map.entry(
      "Run Now",
          Map.ofEntries(
            Map.entry("fr", "Exécuter maintenant"),
            Map.entry("hi", "अभी चलाएँ"),
            Map.entry("it", "Esegui ora"),
            Map.entry("nl", "Nu uitvoeren"),
            Map.entry("pt", "Executar agora"),
            Map.entry("ru", "Выполнить сейчас"),
            Map.entry("uk", "Виконати зараз")
          )
      ),
      Map.entry(
      "Running…",
          Map.ofEntries(
            Map.entry("ar", "قيد التشغيل…"),
            Map.entry("es", "En ejecución…"),
            Map.entry("he", "פועל…"),
            Map.entry("hi", "चल रहा है…"),
            Map.entry("it", "In esecuzione…"),
            Map.entry("nl", "Uitvoeren…"),
            Map.entry("pt", "Em execução…"),
            Map.entry("ru", "Выполняется…"),
            Map.entry("sv", "Kör…"),
            Map.entry("te", "అమలవుతోంది…"),
            Map.entry("tr", "Çalıştırılıyor…"),
            Map.entry("zh-cn", "正在运行…"),
            Map.entry("zh-tw", "正在運行…")
          )
      ),
      Map.entry(
      "Select a .ppkg package archive to upload and install on the server.",
          Map.ofEntries(
            Map.entry("fr", "Sélectionnez une archive de package .ppkg à téléverser et à installer sur le serveur.")
          )
      ),
      Map.entry(
      "Select all selectable packages",
          Map.ofEntries(
            Map.entry("zh-cn", "选择所有可选软件包"),
            Map.entry("zh-tw", "選擇所有可選軟件包")
          )
      ),
      Map.entry(
      "Select package {0}",
          Map.ofEntries(
            Map.entry("fr", "Sélectionner le package {0}"),
            Map.entry("zh-cn", "选择软件包 {0}"),
            Map.entry("zh-tw", "選擇軟件包 {0}")
          )
      ),
      Map.entry(
      "Selected",
          Map.ofEntries(
            Map.entry("fr", "Sélectionné"),
            Map.entry("nl", "Geselecteerd")
          )
      ),
      Map.entry(
      "Start Time",
          Map.ofEntries(
            Map.entry("hi", "प्रारंभ समय")
          )
      ),
      Map.entry(
      "Status:",
          Map.ofEntries(
            Map.entry("zh-cn", "状态："),
            Map.entry("zh-tw", "狀態：")
          )
      ),
      Map.entry(
      "System",
          Map.ofEntries(
            Map.entry("uk", "Система")
          )
      ),
      Map.entry(
      "This package has no recorded elements.",
          Map.ofEntries(
            Map.entry("zh-cn", "此软件包没有记录的元素。"),
            Map.entry("zh-tw", "此軟件包沒有記錄的元素。")
          )
      ),
      Map.entry(
      "Upload & Install",
          Map.ofEntries(
            Map.entry("fr", "Téléverser et installer")
          )
      ),
      Map.entry(
      "Upload & Install .ppkg",
          Map.ofEntries(
            Map.entry("fr", "Téléverser et installer .ppkg")
          )
      ),
      Map.entry(
      "Upload & Install .ppkg Package",
          Map.ofEntries(
            Map.entry("fr", "Téléverser et installer le package .ppkg")
          )
      ),
      Map.entry(
      "Uploading and installing package...",
          Map.ofEntries(
            Map.entry("fr", "Téléversement et installation du package..."),
            Map.entry("zh-cn", "正在上传并安装软件包..."),
            Map.entry("zh-tw", "正在上傳並安裝軟件包...")
          )
      ),
      Map.entry(
      "Verify Package: {0}",
          Map.ofEntries(
            Map.entry("zh-cn", "验证软件包：{0}"),
            Map.entry("zh-tw", "驗證軟件包：{0}")
          )
      ),
      Map.entry(
      "Verified",
          Map.ofEntries(
            Map.entry("ar", "تم التحقق منه"),
            Map.entry("de", "Verifiziert"),
            Map.entry("he", "מְאוּמָת"),
            Map.entry("nb", "Verifisert"),
            Map.entry("ru", "Проверено"),
            Map.entry("uk", "Перевірено")
          )
      ),
      Map.entry(
      "Verifying package...",
          Map.ofEntries(
            Map.entry("fr", "Vérification du package...")
          )
      ),
      Map.entry(
      "Visibility",
          Map.ofEntries(
            Map.entry("de", "Sichtbarkeit"),
            Map.entry("zh-cn", "可见性"),
            Map.entry("zh-tw", "可見性")
          )
      ),
      Map.entry(
      "e.g. acme.my.package",
          Map.ofEntries(
            Map.entry("fr", "p. ex. acme.my.package"),
            Map.entry("it", "es. acme.my.package"),
            Map.entry("nl", "bijv. acme.my.package")
          )
      ),
      Map.entry(
      "e.g. show version",
          Map.ofEntries(
            Map.entry("hi", "उदा. show version")
          )
      ),
      // #9142 SCIM backfill repairs (see scimTus_carryRealTranslations).
      Map.entry(
      "SCIM Provisioning",
          Map.ofEntries(
            Map.entry("sv", "SCIM-provisionering"),
            Map.entry("hi", "SCIM प्रावधान")
          )
      ),
      Map.entry(
      "SCIM base URL",
          Map.ofEntries(
            Map.entry("bn", "SCIM বেস URL"),
            Map.entry("he", "כתובת ה-URL הבסיסית של SCIM")
          )
      ),
      Map.entry(
      "Bearer token",
          Map.ofEntries(
            Map.entry("es", "token al portador"),
            Map.entry("nb", "Bærertoken")
          )
      ),
      Map.entry(
      "Rotate token",
          Map.ofEntries(
            Map.entry("de", "Token rotieren"),
            Map.entry("es", "Rotar token"),
            Map.entry("fr", "Renouveler le jeton"),
            Map.entry("pt", "Rotacionar token")
          )
      ),
      Map.entry(
      "Bearer token revoked.",
          Map.ofEntries(
            Map.entry("sv", "Bärartoken återkallad.")
          )
      ),
      Map.entry(
      "Created {0}",
          Map.ofEntries(
            Map.entry("fr", "Créé le {0}")
          )
      ),
      Map.entry(
      "Allow identity providers to provision and deprovision users and groups automatically over SCIM 2.0. Requires the Admin role; the bearer token is stored hashed and shown only once.",
          Map.ofEntries(
            Map.entry(
                "es",
                "Permita que los proveedores de identidades aprovisionen y desaprovisionen usuarios y grupos automáticamente a través de SCIM 2.0. Requiere el rol Admin; el token de portador se almacena con hash y se muestra solo una vez."),
            Map.entry(
                "fr",
                "Autorisez les fournisseurs d’identité à provisionner et déprovisionner automatiquement les utilisateurs et les groupes via SCIM 2.0. Nécessite le rôle Admin\u00A0; le jeton du porteur est stocké haché et affiché une seule fois.")
          )
      )
      );

  @Test
  public void adminSlice_coversShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    assertEquals(
        EXPECTED_TOTAL_COUNT,
        segsByTuid.size(),
        "perc.ui.admin* TU count changed: update the #8892 parity pin deliberately");
    int backfilledPresent = 0;
    for (String tuid : BACKFILLED_TUIDS) {
      if (segsByTuid.containsKey(tuid)) {
        backfilledPresent++;
      }
    }
    assertEquals(
        EXPECTED_BACKFILLED_COUNT, backfilledPresent, "Backfilled #8892/#9142 TU set drifted");

    List<String> gaps = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> segs = entry.getValue();
      if (isBlank(segs.get("en-us"))) {
        gaps.add(entry.getKey() + " [en-us]");
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if (isBlank(segs.get(lang))) {
          gaps.add(entry.getKey() + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx admin TUs missing ship-matrix segments (#8892): " + gaps);
  }

  @Test
  public void backfilledTus_preservePlaceholders() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      String en = segs.get("en-us");
      List<String> expected = placeholderTokens(en == null ? "" : en);
      if (expected.isEmpty()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        List<String> actual = placeholderTokens(segs.getOrDefault(lang, ""));
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx admin placeholders not preserved (#8892): " + offenders);
  }

  @Test
  public void backfilledTus_preserveEmbeddedLiterals() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        continue;
      }
      String en = segs.get("en-us");
      if (en == null) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        for (String literal : EMBEDDED_LITERALS) {
          int enCount = countOccurrences(en, literal);
          if (enCount == 0) {
            continue;
          }
          int got = countOccurrences(seg, literal);
          if (got != enCount) {
            offenders.add(
                tuid + " [" + lang + "] literal " + literal + " en=" + enCount + " got=" + got);
          }
        }
        if (en.matches("(?s).*\\bDB\\b.*") && !hasCleanOccurrence(seg, "DB")) {
          offenders.add(tuid + " [" + lang + "] literal DB lost");
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx admin embedded literals not preserved (#8892): " + offenders);
  }

  @Test
  public void identitySources_stayVerbatim() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        continue;
      }
      String en = segs.get("en-us");
      if (en == null || !IDENTITY_SOURCES.contains(en)) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (!en.equals(seg)) {
          offenders.add(tuid + " [" + lang + "] expected=" + en + " actual=" + seg);
        }
      }
    }
    assertTrue(offenders.isEmpty(), "CmsUi.tmx admin identity sources drifted (#8892): " + offenders);
  }

  @Test
  public void adminSensePins_hold() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      String en = pin.getKey();
      boolean matchedAnyTu = false;
      for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
        Map<String, String> segs = entry.getValue();
        if (!en.equals(segs.get("en-us"))) {
          continue;
        }
        matchedAnyTu = true;
        for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
          String actual = segs.get(e.getKey());
          if (!e.getValue().equals(actual)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + e.getKey()
                    + "] expected="
                    + e.getValue()
                    + " actual="
                    + actual);
          }
        }
      }
      if (!matchedAnyTu) {
        offenders.add("pin source not found in admin TUs: " + en);
      }
    }
    assertTrue(offenders.isEmpty(), "CmsUi.tmx admin product-sense pins failed (#8892): " + offenders);
  }

  @Test
  public void adminCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        continue;
      }
      String en = segs.get("en-us");
      if (en == null || en.isBlank() || IDENTITY_SOURCES.contains(en)) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!seg.equals(cachedValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8892): " + offenders);
  }

  /**
   * #9142 guard: the 17 {@code perc.ui.admin.scim@*} TUs added by #9124 shipped en-us text in
   * every locale. Each ship-matrix locale (except the {@code lou} offline draft mirror, which
   * stays at the en-us source by design) must now carry a real, non-English segment. The
   * placeholder, embedded-literal ({@code Admin}), sense-pin, and cache-agreement guards above
   * cover the SCIM TUs through {@code BACKFILLED_TUIDS}. The 18th TU ({@code Discovery endpoints},
   * #9194) ships real translations and the matching cache entries in the same change.
   */
  @Test
  public void scimTus_carryRealTranslations() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadAdminSegsByTuid();
    Map<String, Map<String, String>> scimSegs = new LinkedHashMap<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      if (entry.getKey().startsWith(SCIM_PREFIX)) {
        scimSegs.put(entry.getKey(), entry.getValue());
      }
    }
    assertEquals(
        EXPECTED_SCIM_COUNT,
        scimSegs.size(),
        "perc.ui.admin.scim@* TU count changed: update the #9142 parity pin deliberately");
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : scimSegs.entrySet()) {
      String en = entry.getValue().get("en-us");
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String seg = entry.getValue().get(lang);
        if (seg == null || seg.isBlank() || seg.equals(en)) {
          offenders.add(entry.getKey() + " [" + lang + "] en-us fallback: " + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.scim translations are en-us fallbacks (#9142): " + offenders);
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
  }

  private static List<String> placeholderTokens(String seg) {
    List<String> tokens = new ArrayList<>();
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int idx = haystack.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = haystack.indexOf(needle, idx + needle.length());
    }
    return count;
  }

  private static boolean hasCleanOccurrence(String seg, String token) {
    int idx = seg.indexOf(token);
    while (idx >= 0) {
      boolean beforeGlued = idx > 0 && isBoundaryGlue(seg.codePointBefore(idx));
      int afterIdx = idx + token.length();
      boolean afterGlued = afterIdx < seg.length() && isBoundaryGlue(seg.codePointAt(afterIdx));
      if (!beforeGlued && !afterGlued) {
        return true;
      }
      idx = seg.indexOf(token, idx + 1);
    }
    return false;
  }

  private static boolean isBoundaryGlue(int codePoint) {
    int type = Character.getType(codePoint);
    return type == Character.UPPERCASE_LETTER
        || type == Character.LOWERCASE_LETTER
        || type == Character.TITLECASE_LETTER
        || type == Character.MODIFIER_LETTER
        || type == Character.OTHER_LETTER
        || type == Character.DECIMAL_DIGIT_NUMBER
        || type == Character.LETTER_NUMBER
        || type == Character.OTHER_NUMBER
        || type == Character.COMBINING_SPACING_MARK
        || type == Character.NON_SPACING_MARK
        || type == Character.ENCLOSING_MARK
        || type == Character.CONNECTOR_PUNCTUATION;
  }

  private static boolean isInScope(String tuid) {
    // perc.ui.admin.sso.* (#8996) is backfilled and guarded by
    // PSAdminSsoMessagesTmxParityTest (#9013); excluding it keeps the #8892
    // 326-TU pin and unique-en SENSE_PINS honest.
    if (tuid.startsWith("perc.ui.admin.sso@") || tuid.startsWith("perc.ui.admin.sso.")) {
      return false;
    }
    return tuid.equals("perc.ui.admin")
        || tuid.startsWith("perc.ui.admin@")
        || tuid.startsWith("perc.ui.admin.");
  }

  private static Map<String, Map<String, String>> loadAdminSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!isInScope(tuid)) {
        continue;
      }
      Map<String, String> segs = segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        if (lang.isBlank()) {
          continue;
        }
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segs.putIfAbsent(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSAdminMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Path resolveTranslateCache() {
    Path[] candidates =
        new Path[] {
          Paths.get("scripts", "cache", "i18n_translate.json"),
          Paths.get("modules", "perc-i18n", "scripts", "cache", "i18n_translate.json"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Document parse(Path tmx) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var reader = Files.newBufferedReader(tmx)) {
      return factory.newDocumentBuilder().parse(new InputSource(reader));
    }
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("xml:lang");
    }
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("lang");
    }
    return lang != null ? lang : "";
  }

  private static String normalizeLang(String raw) {
    if (raw == null || raw.isBlank()) {
      return "";
    }
    return raw.trim().toLowerCase(Locale.ROOT).replace('_', '-');
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    expect(raw, pos, '{');
    skipWs(raw, pos);
    if (peek(raw, pos) == '}') {
      return map;
    }
    while (true) {
      skipWs(raw, pos);
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      expect(raw, pos, ':');
      skipWs(raw, pos);
      String value = readJsonString(raw, pos);
      map.put(key, value);
      skipWs(raw, pos);
      char c = peek(raw, pos);
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c == '}') {
        break;
      }
      throw new IllegalArgumentException("Unexpected char '" + c + "' in cache JSON");
    }
    return map;
  }

  private static void skipWs(String raw, int[] pos) {
    while (pos[0] < raw.length()
        && (raw.charAt(pos[0]) == ' '
            || raw.charAt(pos[0]) == '\n'
            || raw.charAt(pos[0]) == '\r'
            || raw.charAt(pos[0]) == '\t')) {
      pos[0]++;
    }
  }

  private static char peek(String raw, int[] pos) {
    if (pos[0] >= raw.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return raw.charAt(pos[0]);
  }

  private static void expect(String raw, int[] pos, char want) {
    if (peek(raw, pos) != want) {
      throw new IllegalArgumentException("Expected '" + want + "' in cache JSON");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (true) {
      char c = peek(raw, pos);
      if (c == '"') {
        pos[0]++;
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        pos[0]++;
        continue;
      }
      pos[0]++;
      char e = peek(raw, pos);
      pos[0]++;
      switch (e) {
        case '"':
          sb.append('"');
          break;
        case '\\':
          sb.append('\\');
          break;
        case 'f':
          sb.append('\f');
          break;
        case 'n':
          sb.append('\n');
          break;
        case 'r':
          sb.append('\r');
          break;
        case 't':
          sb.append('\t');
          break;
        case 'b':
          sb.append('\b');
          break;
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape in cache JSON");
      }
    }
  }
}
