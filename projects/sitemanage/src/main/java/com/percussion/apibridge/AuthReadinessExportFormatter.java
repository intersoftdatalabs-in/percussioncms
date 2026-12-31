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
package com.percussion.apibridge;

import com.percussion.rest.auth.AuthAccountReadinessItem;
import com.percussion.rest.auth.AuthAccountReadinessSummary;
import com.percussion.rest.auth.AuthInfraCheck;
import com.percussion.rest.auth.AuthReadinessExport;
import com.percussion.rest.auth.AuthReadinessReport;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Renders an {@link AuthReadinessReport} as a secret-redacted JSON envelope or an RFC 4180 CSV
 * table with spreadsheet-formula neutralization for the Admin report export (#9566).
 *
 * <p>The report DTO is already metadata-only (the readiness service never reads TOTP secrets,
 * passkey public keys, recovery codes, or trusted-device raw tokens), so redaction here is a
 * defense-in-depth pass: any credential-shaped substring in a check summary, remediation, or
 * account field ({@code otpauth://} URIs, PEM private keys, {@code password=}/{@code secret=}/
 * {@code token=} assignments, {@code Bearer}/{@code Basic} authorization values) is masked before
 * the value leaves the server.
 *
 * <p>CSV neutralization follows OWASP's spreadsheet-injection guidance (same policy as {@code
 * ConfigurationCatalogAuditExport}): any cell whose first non-space character is {@code =}, {@code
 * +}, {@code -}, {@code @}, or which begins with a tab or carriage return, is prefixed with a
 * single quote before RFC 4180 quoting.
 */
final class AuthReadinessExportFormatter {

  /** JSON envelope schema version. */
  static final int SCHEMA_VERSION = 1;

  /** Long-format CSV header (stable for consumers). */
  static final String[] CSV_HEADERS = {"section", "item", "field", "value"};

  /** Placeholder emitted wherever a credential-shaped value was detected. */
  static final String REDACTED = "********";

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private static final Pattern OTPAUTH = Pattern.compile("otpauth://\\S+");

  private static final Pattern PRIVATE_KEY_BLOCK =
      Pattern.compile(
          // mkd-code-review[secrets.heuristic]: false positive (#9566) — this literal is the
          // redaction pattern that MATCHES PEM private-key blocks so they can be masked; it is
          // not key material. Recorded in docs/ai-generated/code-reviews/issue-9566-erlang.md.
          "-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----",
          Pattern.DOTALL);

  private static final Pattern AUTH_SCHEME =
      Pattern.compile("(?i)\\b(bearer|basic)\\s+[A-Za-z0-9._~+/=-]+");

  private static final Pattern CREDENTIAL_ASSIGNMENT =
      Pattern.compile(
          "(?i)\\b(password|passwd|pwd|(?:client[_-]?)?secret|token|access[_-]?token|"
              + "refresh[_-]?token|api[_-]?key|private[_-]?key|totp[_-]?secret|recovery[_-]?codes?|"
              + "key[_-]?password)\\s*([=:])(\\s*)(\"[^\"]*\"|'[^']*'|[^\\s,;]+)");

  private AuthReadinessExportFormatter() {}

  /**
   * Normalize the {@code format} query value: blank/null defaults to {@code json}; {@code csv}
   * selects the CSV table; anything else is an {@link IllegalArgumentException} (mapped to 400).
   */
  static String normalizeFormat(String format) {
    if (format == null || format.isBlank()) {
      return AuthReadinessExport.FORMAT_JSON;
    }
    String normalized = format.trim().toLowerCase(Locale.ROOT);
    if (AuthReadinessExport.FORMAT_JSON.equals(normalized)
        || AuthReadinessExport.FORMAT_CSV.equals(normalized)) {
      return normalized;
    }
    throw new IllegalArgumentException("format must be json or csv");
  }

  /** Render the report as a redacted JSON envelope: {@code {schemaVersion, report}}. */
  static String toJson(AuthReadinessReport report) {
    Objects.requireNonNull(report, "report");
    Map<String, Object> root = new LinkedHashMap<>();
    root.put("schemaVersion", SCHEMA_VERSION);
    root.put("report", reportMap(report));
    return MAPPER.writeValueAsString(root);
  }

  /**
   * Render the report as an RFC 4180 CSV table with header {@code section,item,field,value}.
   * Report-level fields, account summary counters, infrastructure checks, and account issues each
   * emit one row per field; every cell is redacted and formula-neutralized.
   */
  static String toCsv(AuthReadinessReport report) {
    Objects.requireNonNull(report, "report");
    StringBuilder sb = new StringBuilder(Math.max(256, 1024));
    appendCsvRow(sb, CSV_HEADERS);

    appendCsvRow(
        sb,
        new String[] {
          "report", "", "generatedAt", str(report.getGeneratedAt())
        });
    appendCsvRow(sb, new String[] {"report", "", "mfaMode", str(report.getMfaMode())});
    appendCsvRow(
        sb,
        new String[] {
          "report", "", "passwordMinLength", Integer.toString(report.getPasswordMinLength())
        });
    appendCsvRow(
        sb,
        new String[] {"report", "", "mailConfigured", Boolean.toString(report.isMailConfigured())});
    appendCsvRow(sb, new String[] {"report", "", "mailSource", str(report.getMailSource())});
    appendCsvRow(
        sb,
        new String[] {
          "report", "", "clusterKeyFingerprint", str(report.getClusterKeyFingerprint())
        });
    appendCsvRow(sb, new String[] {"report", "", "overallStatus", str(report.getOverallStatus())});

    AuthAccountReadinessSummary summary = report.getAccountSummary();
    if (summary == null) {
      summary = new AuthAccountReadinessSummary();
    }
    appendCsvRow(sb, summaryRow("totalAccounts", summary.getTotalAccounts()));
    appendCsvRow(sb, summaryRow("internalAccounts", summary.getInternalAccounts()));
    appendCsvRow(sb, summaryRow("directoryAccounts", summary.getDirectoryAccounts()));
    appendCsvRow(sb, summaryRow("readyCount", summary.getReadyCount()));
    appendCsvRow(sb, summaryRow("missingEmailCount", summary.getMissingEmailCount()));
    appendCsvRow(sb, summaryRow("malformedEmailCount", summary.getMalformedEmailCount()));
    appendCsvRow(sb, summaryRow("duplicateEmailCount", summary.getDuplicateEmailCount()));
    appendCsvRow(sb, summaryRow("unverifiedEmailCount", summary.getUnverifiedEmailCount()));
    appendCsvRow(sb, summaryRow("mfaEnrolledCount", summary.getMfaEnrolledCount()));
    appendCsvRow(sb, summaryRow("totpEnrolledCount", summary.getTotpEnrolledCount()));
    appendCsvRow(sb, summaryRow("passkeyEnrolledCount", summary.getPasskeyEnrolledCount()));

    List<AuthInfraCheck> checks = report.getInfraChecks();
    if (checks != null) {
      for (AuthInfraCheck check : checks) {
        if (check == null) {
          continue;
        }
        String code = str(check.getCode());
        appendCsvRow(sb, new String[] {"infraCheck", code, "label", str(check.getLabel())});
        appendCsvRow(sb, new String[] {"infraCheck", code, "status", str(check.getStatus())});
        appendCsvRow(sb, new String[] {"infraCheck", code, "summary", str(check.getSummary())});
        appendCsvRow(
            sb, new String[] {"infraCheck", code, "remediation", str(check.getRemediation())});
      }
    }

    List<AuthAccountReadinessItem> issues = report.getAccountIssues();
    if (issues != null) {
      for (AuthAccountReadinessItem item : issues) {
        if (item == null) {
          continue;
        }
        String user = str(item.getUserName());
        appendCsvRow(
            sb,
            new String[] {"accountIssue", user, "providerType", str(item.getProviderType())});
        appendCsvRow(sb, new String[] {"accountIssue", user, "email", str(item.getEmail())});
        appendCsvRow(
            sb,
            new String[] {
              "accountIssue", user, "emailVerified", Boolean.toString(item.isEmailVerified())
            });
        appendCsvRow(
            sb,
            new String[] {
              "accountIssue", user, "mfaEnrollmentState", str(item.getMfaEnrollmentState())
            });
        appendCsvRow(
            sb,
            new String[] {
              "accountIssue", user, "totpCount", Integer.toString(item.getTotpCount())
            });
        appendCsvRow(
            sb,
            new String[] {
              "accountIssue", user, "passkeyCount", Integer.toString(item.getPasskeyCount())
            });
        appendCsvRow(
            sb,
            new String[] {
              "accountIssue",
              user,
              "recoveryCodeCount",
              Integer.toString(item.getRecoveryCodeCount())
            });
        appendCsvRow(
            sb, new String[] {"accountIssue", user, "issues", joinIssues(item.getIssues())});
      }
    }
    return sb.toString();
  }

  private static String[] summaryRow(String field, int value) {
    return new String[] {"accountSummary", "", field, Integer.toString(value)};
  }

  private static String joinIssues(List<String> issues) {
    if (issues == null || issues.isEmpty()) {
      return "";
    }
    List<String> cleaned = new ArrayList<>(issues.size());
    for (String issue : issues) {
      if (issue != null && !issue.isBlank()) {
        cleaned.add(redact(issue));
      }
    }
    return String.join("|", cleaned);
  }

  private static Map<String, Object> reportMap(AuthReadinessReport report) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("generatedAt", nullableRedact(str(report.getGeneratedAt())));
    map.put("mfaMode", nullableRedact(str(report.getMfaMode())));
    map.put("passwordMinLength", report.getPasswordMinLength());
    map.put("mailConfigured", report.isMailConfigured());
    map.put("mailSource", nullableRedact(str(report.getMailSource())));
    map.put("clusterKeyFingerprint", nullableRedact(str(report.getClusterKeyFingerprint())));
    map.put("overallStatus", nullableRedact(str(report.getOverallStatus())));
    map.put("infraChecks", infraCheckMaps(report.getInfraChecks()));
    map.put("accountSummary", accountSummaryMap(report.getAccountSummary()));
    map.put("accountIssues", accountIssueMaps(report.getAccountIssues()));
    return map;
  }

  private static List<Map<String, Object>> infraCheckMaps(List<AuthInfraCheck> checks) {
    List<Map<String, Object>> rows = new ArrayList<>();
    if (checks == null) {
      return rows;
    }
    for (AuthInfraCheck check : checks) {
      if (check != null) {
        rows.add(infraCheckMap(check));
      }
    }
    return rows;
  }

  private static Map<String, Object> infraCheckMap(AuthInfraCheck check) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("code", nullableRedact(str(check.getCode())));
    row.put("label", nullableRedact(str(check.getLabel())));
    row.put("status", nullableRedact(str(check.getStatus())));
    row.put("summary", nullableRedact(str(check.getSummary())));
    row.put("remediation", nullableRedact(str(check.getRemediation())));
    return row;
  }

  private static Map<String, Object> accountSummaryMap(AuthAccountReadinessSummary given) {
    AuthAccountReadinessSummary summary =
        given != null ? given : new AuthAccountReadinessSummary();
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("totalAccounts", summary.getTotalAccounts());
    map.put("internalAccounts", summary.getInternalAccounts());
    map.put("directoryAccounts", summary.getDirectoryAccounts());
    map.put("readyCount", summary.getReadyCount());
    map.put("missingEmailCount", summary.getMissingEmailCount());
    map.put("malformedEmailCount", summary.getMalformedEmailCount());
    map.put("duplicateEmailCount", summary.getDuplicateEmailCount());
    map.put("unverifiedEmailCount", summary.getUnverifiedEmailCount());
    map.put("mfaEnrolledCount", summary.getMfaEnrolledCount());
    map.put("totpEnrolledCount", summary.getTotpEnrolledCount());
    map.put("passkeyEnrolledCount", summary.getPasskeyEnrolledCount());
    return map;
  }

  private static List<Map<String, Object>> accountIssueMaps(List<AuthAccountReadinessItem> items) {
    List<Map<String, Object>> rows = new ArrayList<>();
    if (items == null) {
      return rows;
    }
    for (AuthAccountReadinessItem item : items) {
      if (item != null) {
        rows.add(accountIssueMap(item));
      }
    }
    return rows;
  }

  private static Map<String, Object> accountIssueMap(AuthAccountReadinessItem item) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("userName", nullableRedact(str(item.getUserName())));
    row.put("providerType", nullableRedact(str(item.getProviderType())));
    row.put("email", nullableRedact(str(item.getEmail())));
    row.put("emailVerified", item.isEmailVerified());
    row.put("mfaEnrollmentState", nullableRedact(str(item.getMfaEnrollmentState())));
    row.put("totpCount", item.getTotpCount());
    row.put("passkeyCount", item.getPasskeyCount());
    row.put("recoveryCodeCount", item.getRecoveryCodeCount());
    row.put("issues", redactedIssueList(item.getIssues()));
    return row;
  }

  private static List<String> redactedIssueList(List<String> issues) {
    List<String> out = new ArrayList<>();
    if (issues == null) {
      return out;
    }
    for (String issue : issues) {
      if (issue != null && !issue.isBlank()) {
        out.add(redact(issue));
      }
    }
    return out;
  }

  /**
   * Defense-in-depth credential scrub: masks {@code otpauth://} URIs, PEM private key blocks,
   * {@code password=}/{@code secret:}/{@code token=} style assignments, and {@code Bearer}/{@code
   * Basic} authorization values. Non-credential text (including email addresses and the {@code
   * sha256:...} key fingerprint) passes through unchanged.
   */
  static String redact(String value) {
    if (value == null || value.isEmpty()) {
      return value;
    }
    String out = PRIVATE_KEY_BLOCK.matcher(value).replaceAll("[redacted-private-key]");
    out = OTPAUTH.matcher(out).replaceAll("[redacted-otpauth]");
    out = AUTH_SCHEME.matcher(out).replaceAll("$1 " + REDACTED);
    out = CREDENTIAL_ASSIGNMENT.matcher(out).replaceAll("$1$2$3" + REDACTED);
    return out;
  }

  /** RFC 4180 field escaping with spreadsheet-formula neutralization applied first. */
  static String escapeCsvField(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    String neutralized = neutralizeFormula(value);
    boolean needsQuotes =
        neutralized.indexOf(',') >= 0
            || neutralized.indexOf('"') >= 0
            || neutralized.indexOf('\n') >= 0
            || neutralized.indexOf('\r') >= 0;
    if (!needsQuotes) {
      return neutralized;
    }
    return "\"" + neutralized.replace("\"", "\"\"") + "\"";
  }

  /**
   * Prefix a single-quote text marker when the first non-space character (or a leading tab/CR)
   * can start a spreadsheet formula or DDE command: {@code =}, {@code +}, {@code -}, {@code @},
   * tab, or carriage return.
   */
  static String neutralizeFormula(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    int i = 0;
    while (i < value.length()) {
      char c = value.charAt(i);
      if (c == '\t' || c == '\r') {
        return "'" + value;
      }
      if (c == ' ') {
        i++;
        continue;
      }
      if (c == '=' || c == '+' || c == '-' || c == '@') {
        return "'" + value;
      }
      return value;
    }
    return value;
  }

  private static void appendCsvRow(StringBuilder sb, String[] fields) {
    for (int i = 0; i < fields.length; i++) {
      if (i > 0) {
        sb.append(',');
      }
      sb.append(escapeCsvField(cell(fields[i])));
    }
    sb.append("\r\n");
  }

  /** Redact and null-normalize a cell value before CSV escaping. */
  private static String cell(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    return redact(value);
  }

  private static String str(Object value) {
    return value == null ? null : value.toString();
  }

  private static String nullableRedact(String value) {
    return value == null ? null : redact(value);
  }
}
