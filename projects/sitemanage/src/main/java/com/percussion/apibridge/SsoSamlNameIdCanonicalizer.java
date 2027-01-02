/*
 * Copyright (c) 2027 Intersoft Data Labs, Inc.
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

import com.percussion.rest.sso.SsoIdpConfig;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import javax.naming.InvalidNameException;
import javax.naming.ldap.LdapName;
import javax.naming.ldap.Rdn;
import org.apache.commons.lang3.StringUtils;

/**
 * Format-specific parsing, canonicalization, and validation for the extended SAML NameID
 * formats — {@code kerberos}, {@code X509SubjectName}, and {@code
 * WindowsDomainQualifiedName} (#9952, parent #8977; follow-on to #9317/#9354).
 *
 * <p>Before #9952 the three standard URNs were defined on {@link SsoIdpConfig} but rejected
 * on save because their subject semantics were undefined: accepting them would have saved a
 * configuration whose conforming sign-ins could not resolve a stable account-link key. The
 * canonical forms defined here are the link keys (and, when they happen to match the CMS
 * user-name pattern, the user-name candidates):
 *
 * <ul>
 *   <li><b>kerberos</b> ({@code name[/instance@REALM]}, SAML 2.0 Core §8.3.5): the realm is
 *       case-insensitive and canonicalizes to upper case; principal/instance components keep
 *       their asserted case (Kerberos principals are case-sensitive).
 *   <li><b>X509SubjectName</b> (RFC 2253 DN, §8.3.3): parsed with {@link LdapName} so
 *       separator spacing is normalized away; attribute types canonicalize to upper case
 *       (well-known OIDs map to their short names), multi-valued RDN components sort, and
 *       RDN order — which is significant in a DN — is preserved.
 *   <li><b>WindowsDomainQualifiedName</b> ({@code DOMAIN&#92;user}, §8.3.4): the domain is
 *       case-insensitive and canonicalizes to upper case; the user part keeps its asserted
 *       case and must not carry characters Windows forbids in account names.
 * </ul>
 *
 * <p>Malformed values fail closed with {@link IllegalArgumentException} whose message never
 * echoes the asserted value (account-identifying IdP data). Backslash-escaped Kerberos
 * components and binary (hexstring) DN values are rejected rather than guessed at: enterprise
 * IdPs (ADFS/Kerberos/smart-card) assert the plain forms above, and a value outside them
 * cannot be canonicalized unambiguously.
 */
final class SsoSamlNameIdCanonicalizer {

  /** The extended NameID formats this canonicalizer serves (#9952). */
  static final Set<String> EXTENDED_FORMATS =
      Set.of(
          SsoIdpConfig.NAMEID_FORMAT_KERBEROS,
          SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME,
          SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME);

  /** Kerberos principal/instance component: printable token without separators or escapes. */
  private static final Pattern KERBEROS_COMPONENT = Pattern.compile("[A-Za-z0-9._%+\\-]+");

  /** Kerberos realm / Windows domain: starts alphanumeric, no trailing separator characters. */
  private static final Pattern DOMAIN_OR_REALM = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]*");

  /** Characters Windows forbids in a {@code DOMAIN&#92;user} user part (sAMAccountName rules). */
  private static final String WINDOWS_USER_FORBIDDEN = "\"/[]:;|=,+*?<>@\\";

  /** DN attribute-type shape after upper-casing (short name or dotted OID). */
  private static final Pattern DN_TYPE = Pattern.compile("[A-Z0-9]+(-[A-Z0-9]+)*(\\.[0-9]+)*");

  /** Well-known DN OIDs canonicalized to their short attribute names. */
  private static final Map<String, String> DN_OID_SHORT_NAMES =
      Map.ofEntries(
          Map.entry("2.5.4.3", "CN"),
          Map.entry("2.5.4.4", "SN"),
          Map.entry("2.5.4.5", "SERIALNUMBER"),
          Map.entry("2.5.4.6", "C"),
          Map.entry("2.5.4.7", "L"),
          Map.entry("2.5.4.8", "ST"),
          Map.entry("2.5.4.10", "O"),
          Map.entry("2.5.4.11", "OU"),
          Map.entry("2.5.4.17", "POSTALCODE"),
          Map.entry("2.5.4.42", "GN"),
          Map.entry("0.9.2342.19200300.100.1.3", "UID"),
          Map.entry("0.9.2342.19200300.100.1.25", "DC"));

  private SsoSamlNameIdCanonicalizer() {}

  /** Whether {@code format} is one of the extended formats served here. */
  static boolean isExtendedFormat(String format) {
    return format != null && EXTENDED_FORMATS.contains(format.trim());
  }

  /**
   * Canonicalizes {@code rawValue} for an extended {@code format}, or returns {@code null}
   * when the format is not extended (callers keep their existing raw-subject handling).
   *
   * @throws IllegalArgumentException when the value is malformed for the format
   */
  static String canonicalize(String format, String rawValue) {
    if (!isExtendedFormat(format)) {
      return null;
    }
    String value = StringUtils.trimToNull(rawValue);
    if (value == null || value.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
      throw new IllegalArgumentException("SAML NameID is not usable");
    }
    String trimmedFormat = format.trim();
    if (SsoIdpConfig.NAMEID_FORMAT_KERBEROS.equals(trimmedFormat)) {
      return canonicalizeKerberos(value);
    }
    if (SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME.equals(trimmedFormat)) {
      return canonicalizeX509SubjectName(value);
    }
    return canonicalizeWindowsDomainQualifiedName(value);
  }

  /** {@code name[/instance@REALM]} with the realm upper-cased (§8.3.5). */
  private static String canonicalizeKerberos(String value) {
    int at = value.indexOf('@');
    if (at <= 0 || at != value.lastIndexOf('@') || at == value.length() - 1) {
      throw kerberosMalformed();
    }
    String principal = value.substring(0, at);
    String realm = value.substring(at + 1);
    if (!isDomainOrRealm(realm)) {
      throw kerberosMalformed();
    }
    String[] components = principal.split("/", -1);
    if (components.length > 2) {
      throw kerberosMalformed();
    }
    for (String component : components) {
      if (!KERBEROS_COMPONENT.matcher(component).matches()
          || ".".equals(component)
          || "..".equals(component)) {
        throw kerberosMalformed();
      }
    }
    return principal + "@" + realm.toUpperCase(Locale.ROOT);
  }

  /** RFC 2253 DN with normalized types/spacing and sorted multi-valued RDNs (§8.3.3). */
  private static String canonicalizeX509SubjectName(String value) {
    LdapName dn;
    try {
      dn = new LdapName(value);
    } catch (InvalidNameException | IndexOutOfBoundsException e) {
      // IndexOutOfBoundsException: the JDK parser surfaces some truncated DNs (trailing
      // separator) that way instead of InvalidNameException — malformed either way.
      throw x509Malformed();
    }
    List<Rdn> rdns = new ArrayList<>(dn.getRdns());
    if (rdns.isEmpty()) {
      throw x509Malformed();
    }
    // LdapName.getRdns() returns least-specific first; reverse back to the RFC 2253
    // string order (most-specific first) the IdP asserted, so the canonical form is the
    // familiar DN spelling.
    Collections.reverse(rdns);
    List<String> canonicalRdns = new ArrayList<>(rdns.size());
    for (Rdn rdn : rdns) {
      Object rdnValue;
      try {
        rdnValue = rdn.getValue();
      } catch (IndexOutOfBoundsException e) {
        // A trailing separator parses to an empty RDN whose getValue() throws this
        // instead of InvalidNameException — malformed either way.
        throw x509Malformed();
      }
      // Binary (hexstring) values surface as byte[]; they have no stable textual canonical
      // form here, so they fail closed instead of being guessed at.
      if (!(rdnValue instanceof String) || StringUtils.isBlank((String) rdnValue)) {
        throw x509Malformed();
      }
      List<String> canonicalAvas = new ArrayList<>();
      for (String ava : splitUnescaped(rdn.toString(), '+')) {
        canonicalAvas.add(canonicalAva(ava));
      }
      Collections.sort(canonicalAvas);
      canonicalRdns.add(String.join("+", canonicalAvas));
    }
    String canonical = String.join(",", canonicalRdns);
    if (canonical.isEmpty()) {
      throw x509Malformed();
    }
    return canonical;
  }

  /** One {@code TYPE=value} component with the type upper-cased (OIDs mapped to short names). */
  private static String canonicalAva(String ava) {
    int eq = indexOfUnescaped(ava, '=');
    if (eq <= 0 || eq == ava.length() - 1) {
      throw x509Malformed();
    }
    String type = ava.substring(0, eq).trim().toUpperCase(Locale.ROOT);
    String oidShortName = DN_OID_SHORT_NAMES.get(type);
    if (oidShortName != null) {
      type = oidShortName;
    }
    // LdapName's RDN rendering already strips unescaped separator spacing around the value;
    // an escaped trailing space is significant and survives this trim.
    String avaValue = ava.substring(eq + 1).trim();
    if (!DN_TYPE.matcher(type).matches() || avaValue.isEmpty()) {
      throw x509Malformed();
    }
    return type + "=" + avaValue;
  }

  /** {@code DOMAIN&#92;user} with the domain upper-cased (§8.3.4). */
  private static String canonicalizeWindowsDomainQualifiedName(String value) {
    int separator = value.indexOf('\\');
    if (separator <= 0
        || separator != value.lastIndexOf('\\')
        || separator == value.length() - 1) {
      throw windowsMalformed();
    }
    String domain = value.substring(0, separator);
    String user = value.substring(separator + 1);
    if (!isDomainOrRealm(domain) || !isWindowsUser(user)) {
      throw windowsMalformed();
    }
    return domain.toUpperCase(Locale.ROOT) + "\\" + user;
  }

  private static boolean isDomainOrRealm(String value) {
    return DOMAIN_OR_REALM.matcher(value).matches()
        && !value.endsWith(".")
        && !value.endsWith("-");
  }

  private static boolean isWindowsUser(String user) {
    if (user.isEmpty()
        || ".".equals(user)
        || "..".equals(user)
        || user.chars().anyMatch(c -> Character.isWhitespace(c) || c < 0x20 || c == 0x7F)) {
      return false;
    }
    for (int i = 0; i < user.length(); i++) {
      if (WINDOWS_USER_FORBIDDEN.indexOf(user.charAt(i)) >= 0) {
        return false;
      }
    }
    return true;
  }

  /** Splits on {@code separator} occurrences not preceded by a backslash escape. */
  private static List<String> splitUnescaped(String value, char separator) {
    List<String> parts = new ArrayList<>();
    StringBuilder current = new StringBuilder();
    boolean escaped = false;
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!escaped && c == separator) {
        parts.add(current.toString());
        current.setLength(0);
        continue;
      }
      current.append(c);
      escaped = !escaped && c == '\\';
    }
    parts.add(current.toString());
    return parts;
  }

  /** Index of the first unescaped {@code target}, or -1. */
  private static int indexOfUnescaped(String value, char target) {
    boolean escaped = false;
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!escaped && c == target) {
        return i;
      }
      escaped = !escaped && c == '\\';
    }
    return -1;
  }

  private static IllegalArgumentException kerberosMalformed() {
    return new IllegalArgumentException(
        "kerberos NameID is not a usable principal (expected name[/instance@REALM])");
  }

  private static IllegalArgumentException x509Malformed() {
    return new IllegalArgumentException(
        "X509SubjectName NameID is not a valid distinguished name");
  }

  private static IllegalArgumentException windowsMalformed() {
    return new IllegalArgumentException(
        "WindowsDomainQualifiedName NameID is not a usable DOMAIN\\user value");
  }
}
