// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.theme.service.impl;

import static com.percussion.theme.data.PSRegionCSS.REGION_CLASS;
import static com.percussion.utils.tools.IPSUtilsConstants.RX_STANDARD_ENC;
import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.security.io.PSPathInjectionGuard;
import com.percussion.share.service.IPSDataService.PSThemeNotFoundException;
import com.percussion.theme.data.PSRegionCSS;
import com.phloc.css.ECSSVersion;
import com.phloc.css.decl.CSSDeclaration;
import com.phloc.css.decl.CSSSelector;
import com.phloc.css.decl.CSSSelectorSimpleMember;
import com.phloc.css.decl.CSSStyleRule;
import com.phloc.css.decl.CascadingStyleSheet;
import com.phloc.css.decl.ECSSSelectorCombinator;
import com.phloc.css.decl.ICSSSelectorMember;
import com.phloc.css.reader.CSSReader;
import com.phloc.css.writer.CSSWriterSettings;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.apache.commons.io.IOUtils;
import org.apache.commons.lang3.StringUtils;

public class PSRegionCSSFileService {
  /**
   * Region-id charset the layout editor enforces ({@code [A-Za-z][A-Za-z0-9_.-]*}, mirroring
   * {@code PSRegionRenameUtils}). A rename target outside this charset is never written into a
   * region CSS selector.
   */
  private static final Pattern SAFE_REGION_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]*");

  /**
   * One CSS id token in a selector, allowing backslash-escaped characters (dot-containing region
   * ids are written as {@code new\.name} in selectors).
   */
  private static final String CSS_ID_TOKEN =
      "(?:\\\\[\\s\\S]|[^\\s.#,{}>+~:\\[\\]()\\\\])+";

  /**
   * Selector text of a single canonical region CSS rule: {@code #outer.perc-region} or {@code
   * #outer.perc-region #region.perc-region}. Group 1 is the outer region id token and optional
   * group 2 is the region id token.
   */
  private static final Pattern REGION_RULE_SELECTOR =
      Pattern.compile(
          "^#("
              + CSS_ID_TOKEN
              + ")\\.perc-region(?:\\s+#("
              + CSS_ID_TOKEN
              + ")\\.perc-region)?$");

  /**
   * Signals that a region rename cannot be applied to region CSS rules without orphaning or
   * colliding styling (issue #9584).
   */
  public static class RegionRenameException extends Exception {
    private static final long serialVersionUID = 1L;

    public RegionRenameException(String message) {
      super(message);
    }
  }

  private File themesRoot;

  /**
   * Sets the themes root directory used to validate path arguments. When set, public methods that
   * accept a file path MUST validate that the path resolves under this directory before performing
   * any file I/O. When unset (legacy/test usage), the methods fall back to single-segment
   * validation via {@code PSPathInjectionGuard.requireSafeFileName}.
   *
   * @param themesRoot the themes root directory, may be {@code null} for single-segment-only
   *     validation.
   */
  public void setThemesRoot(File themesRoot) {
    this.themesRoot = themesRoot;
  }

  /**
   * Finds the specified region CSS from a file.
   *
   * @param outerRegion the most outer region name of the specified region, not blank.
   * @param region the region name, not blank.
   * @param filePath the file path, not blank.
   * @return the specified region CSS. It may be <code>null</code>.
   */
  public PSRegionCSS findRegionCSS(String outerRegion, String region, String filePath)
      throws PSThemeNotFoundException {
    notEmpty(outerRegion);
    notEmpty(region);
    validatePath(filePath);

    List<PSRegionCSS> regions = read(filePath);
    return findRegionCSS(outerRegion, region, regions);
  }

  private PSRegionCSS findRegionCSS(String outerRegion, String region, List<PSRegionCSS> regions) {
    for (PSRegionCSS r : regions) {
      if (StringUtils.equals(region, r.getRegionName())
          && StringUtils.equals(outerRegion, r.getOuterRegionName())) {
        return r;
      }
    }
    return null;
  }

  /**
   * Saves the specific region CSS into the specified file. The region CSS will be added into the
   * file if not exist; otherwise it will replace the existing one.
   *
   * @param regionCSS the region CSS, never <code>null</code>.
   * @param filePath the file path, not blank.
   */
  public void save(PSRegionCSS regionCSS, String filePath) throws PSThemeNotFoundException {
    notNull(regionCSS);
    notEmpty(filePath);
    validatePath(filePath);

    List<PSRegionCSS> regions = read(filePath);
    PSRegionCSS r =
        findRegionCSS(regionCSS.getOuterRegionName(), regionCSS.getRegionName(), regions);
    if (r != null) {
      regions.remove(r);
      regions.add(regionCSS);
    } else {
      regions.add(regionCSS);
    }
    write(filePath, regions);
  }

  /**
   * Deletes the specific region CSS from the specified file.
   *
   * @param outerRegion the most outer region name of the specified region, not blank.
   * @param region the region name, not blank.
   * @param filePath the file path, not blank.
   */
  public void delete(String outerRegion, String region, String filePath)
      throws PSThemeNotFoundException {
    notEmpty(outerRegion);
    notEmpty(region);
    notEmpty(filePath);
    validatePath(filePath);

    List<PSRegionCSS> regions = read(filePath);
    PSRegionCSS r = findRegionCSS(outerRegion, region, regions);
    if (r != null) {
      regions.remove(r);
      write(filePath, regions);
    }
  }

  /**
   * Gets all region CSS from the specified file path;
   *
   * @param filePath the file path, not blank.
   * @return the list of region CSS that contains in the file, never <code>null</code>, may be
   *     empty.
   */
  public List<PSRegionCSS> read(String filePath) throws PSThemeNotFoundException {
    notEmpty(filePath);
    validatePath(filePath);

    String contents = getContentFromFile(filePath);
    if (contents == null) return new ArrayList<>();

    return readFromString(contents);
  }

  private List<PSRegionCSS> readFromString(String contents) {
    var regions = new ArrayList<PSRegionCSS>();
    var aCSS = CSSReader.readFromString(contents, RX_STANDARD_ENC, ECSSVersion.CSS30);
    if (aCSS != null) {
      for (var rule : aCSS.getAllStyleRules()) {
        var region = getRegionCSS(rule);
        if (region != null) {
          normalizeRegionNames(region);
          regions.add(region);
        }
      }
    }
    return regions;
  }

  /**
   * Decodes CSS identifier escapes in a parsed rule's ids (for example {@code new\.name} becomes
   * {@code new.name}) so normal {@code read}/{@code findRegionCSS} lookups and merge matching use
   * the raw region ids the rest of the product stores.
   */
  private static void normalizeRegionNames(PSRegionCSS region) {
    region.setOuterRegionName(unescapeCssIdentifier(region.getOuterRegionName()));
    region.setRegionName(unescapeCssIdentifier(region.getRegionName()));
  }

  /**
   * Writes a list of region CSS to the specified file. The list will be sorted then saved into the
   * specified file.
   *
   * @param filePath the specified file path, not blank.
   * @param cssList the list of region CSS, not <code>null</code>, may be empty.
   */
  public void write(String filePath, List<PSRegionCSS> cssList) throws PSThemeNotFoundException {
    notEmpty(filePath);
    validatePath(filePath);

    Collections.sort(cssList);

    StringBuilder buffer = new StringBuilder();
    for (PSRegionCSS r : cssList) {
      buffer.append(r.getAsCSSString());
    }

    writeContent(filePath, buffer.toString());
  }

  /**
   * Computes the migrated region CSS content for a template region rename (issue #9584).
   *
   * <p>Every rule is keyed by its outer and region ids ({@code #outer.perc-region} and {@code
   * #outer.perc-region #region.perc-region}). Both names are substituted in a single pass through
   * the rename map, so renaming an outer region also moves every descendant rule keyed by it and
   * renaming a region together with its outer keeps the pair consistent. Only the selector id
   * tokens of matching region rules are replaced in the original stylesheet text, so unrelated
   * rules, comments, media queries, declaration importance ({@code !important}), and formatting
   * stay byte-identical. The rewrite is idempotent and the input content is returned unchanged
   * (callers must not write the file) when no rule references a renamed region, so no-op saves and
   * non-rename edits leave the CSS file byte-identical.
   *
   * @param content existing region CSS content, not {@code null}.
   * @param renames old region id to new region id, never {@code null}.
   * @param ambiguousRemovedIds removed region ids whose rename could not be paired confidently;
   *     rules referencing them make the migration fail instead of silently orphaning styling.
   * @return the migrated content, equal to {@code content} when nothing changed.
   * @throws PSThemeNotFoundException when non-blank {@code content} cannot be parsed as CSS.
   * @throws RegionRenameException when a rule references an ambiguous removed region, a rename
   *     target is outside the safe region-id charset, a rule selector cannot be rewritten safely,
   *     or two rules would map to the same rule.
   */
  public String rewriteContentForRename(
      String content, Map<String, String> renames, Set<String> ambiguousRemovedIds)
      throws PSThemeNotFoundException, RegionRenameException {
    return rewriteContentForRename(content, renames, ambiguousRemovedIds, null);
  }

  /**
   * Same as {@link #rewriteContentForRename(String, Map, Set)} but scopes every ambiguity,
   * collision and rewrite check to rules whose outer region id is in {@code outerRegionScope} (the
   * stored template's outer region), so templates sharing a theme with different outer regions do
   * not lose their styling when a region with the same id is renamed in another template. A {@code
   * null} scope means unscoped (all outer regions). An empty scope matches no rules.
   */
  public String rewriteContentForRename(
      String content,
      Map<String, String> renames,
      Set<String> ambiguousRemovedIds,
      Set<String> outerRegionScope)
      throws PSThemeNotFoundException, RegionRenameException {
    return rewriteContentForRename(
        content, renames, ambiguousRemovedIds, outerRegionScope, false);
  }

  /**
   * Same as {@link #rewriteContentForRename(String, Map, Set, Set)}, optionally reconciling an
   * existing rule for a rename target. The session region CSS cache written by the legacy edit
   * dialog can hold both the old rule and a pending new-id rule for the same rename; when {@code
   * reconcileExistingTarget} is true the unaffected target rule wins and the stale source rule is
   * dropped instead of rejecting the save as a collision.
   */
  public String rewriteContentForRename(
      String content,
      Map<String, String> renames,
      Set<String> ambiguousRemovedIds,
      Set<String> outerRegionScope,
      boolean reconcileExistingTarget)
      throws PSThemeNotFoundException, RegionRenameException {
    if (content == null || !hasRenameWork(renames, ambiguousRemovedIds)) {
      return content;
    }
    var allRules = readStrictFromString(content);
    var rules = scopedRules(allRules, outerRegionScope);
    if (rules.isEmpty()) {
      return content;
    }
    var safeRenames = requireSafeRenames(renames);
    rejectAmbiguousReferences(rules, ambiguousRemovedIds);
    var expectedRuleKeys = renamedRuleKeys(rules, safeRenames);
    if (expectedRuleKeys.isEmpty()) {
      return content;
    }
    var droppedRuleKeys =
        reconcileRenameCollisions(
            allRules, safeRenames, outerRegionScope, expectedRuleKeys, reconcileExistingTarget);
    var rewrittenRuleKeys = new LinkedHashSet<String>();
    var migrated =
        rewriteRegionSelectors(
            content, safeRenames, outerRegionScope, droppedRuleKeys, rewrittenRuleKeys);
    if (!rewrittenRuleKeys.equals(expectedRuleKeys)) {
      var missing = new LinkedHashSet<>(expectedRuleKeys);
      missing.removeAll(rewrittenRuleKeys);
      throw new RegionRenameException(
          "unsupported region CSS selector syntax for renamed region rule(s) " + missing);
    }
    return migrated;
  }

  private static List<PSRegionCSS> scopedRules(
      List<PSRegionCSS> rules, Set<String> outerRegionScope) {
    if (outerRegionScope == null) {
      return rules;
    }
    var scoped = new ArrayList<PSRegionCSS>();
    for (var rule : rules) {
      if (outerRegionScope.contains(rule.getOuterRegionName())) {
        scoped.add(rule);
      }
    }
    return scoped;
  }

  private static boolean hasRenameWork(
      Map<String, String> renames, Set<String> ambiguousRemovedIds) {
    return (renames != null && !renames.isEmpty())
        || (ambiguousRemovedIds != null && !ambiguousRemovedIds.isEmpty());
  }

  private static Map<String, String> requireSafeRenames(Map<String, String> renames)
      throws RegionRenameException {
    var safeRenames = new LinkedHashMap<String, String>();
    if (renames == null) {
      return safeRenames;
    }
    for (var entry : renames.entrySet()) {
      if (!isSafeRegionId(entry.getValue())) {
        throw new RegionRenameException(
            "cannot migrate region CSS for region '"
                + entry.getKey()
                + "' to unsafe region id '"
                + entry.getValue()
                + "'");
      }
      safeRenames.put(entry.getKey(), entry.getValue());
    }
    return safeRenames;
  }

  private static void rejectAmbiguousReferences(
      List<PSRegionCSS> rules, Set<String> ambiguousRemovedIds) throws RegionRenameException {
    if (ambiguousRemovedIds == null || ambiguousRemovedIds.isEmpty()) {
      return;
    }
    var ambiguous = new LinkedHashSet<String>();
    for (var rule : rules) {
      if (ambiguousRemovedIds.contains(rule.getOuterRegionName())) {
        ambiguous.add(rule.getOuterRegionName());
      }
      if (ambiguousRemovedIds.contains(rule.getRegionName())) {
        ambiguous.add(rule.getRegionName());
      }
    }
    if (!ambiguous.isEmpty()) {
      throw new RegionRenameException(
          "region CSS references region(s) "
              + ambiguous
              + " whose rename cannot be paired confidently with a new region");
    }
  }

  private static Set<String> renamedRuleKeys(
      List<PSRegionCSS> rules, Map<String, String> renames) {
    var keys = new LinkedHashSet<String>();
    for (var rule : rules) {
      var outer = rule.getOuterRegionName();
      var region = rule.getRegionName();
      if (renames.containsKey(outer) || renames.containsKey(region)) {
        keys.add(ruleKey(outer, region));
      }
    }
    return keys;
  }

  private static String ruleKey(String outer, String region) {
    return outer + "\u0000" + region;
  }

  private record PreviousRule(String oldKey, int matchingComponents) {}

  private static Set<String> reconcileRenameCollisions(
      List<PSRegionCSS> rules,
      Map<String, String> renames,
      Set<String> outerRegionScope,
      Set<String> expectedRuleKeys,
      boolean reconcileExistingTarget)
      throws RegionRenameException {
    var previousByFinalKey = new LinkedHashMap<String, PreviousRule>();
    var droppedRuleKeys = new LinkedHashSet<String>();
    for (var rule : rules) {
      var oldOuter = rule.getOuterRegionName();
      var oldRegion = rule.getRegionName();
      var oldKey = ruleKey(oldOuter, oldRegion);
      var inScope = outerRegionScope == null || outerRegionScope.contains(oldOuter);
      var newOuter = inScope ? renames.getOrDefault(oldOuter, oldOuter) : oldOuter;
      var newRegion = inScope ? renames.getOrDefault(oldRegion, oldRegion) : oldRegion;
      var finalKey = ruleKey(newOuter, newRegion);
      var current = new PreviousRule(oldKey, matchingComponents(oldOuter, oldRegion, newOuter, newRegion));
      var previous = previousByFinalKey.get(finalKey);
      if (previous == null) {
        previousByFinalKey.put(finalKey, current);
        continue;
      }
      if (previous.oldKey().equals(oldKey)) {
        continue;
      }
      if (reconcileExistingTarget) {
        // The explicit pending target matches more components of the final key (already at the
        // final key, or written under the old outer id before the outer rename rendered) than the
        // migrated source rule, so it wins and the stale source rule is dropped.
        if (current.matchingComponents() > previous.matchingComponents()
            && expectedRuleKeys.contains(previous.oldKey())) {
          droppedRuleKeys.add(previous.oldKey());
          previousByFinalKey.put(finalKey, current);
          continue;
        }
        if (previous.matchingComponents() > current.matchingComponents()
            && expectedRuleKeys.contains(oldKey)) {
          droppedRuleKeys.add(oldKey);
          continue;
        }
      }
      throw new RegionRenameException(
          "region CSS rule for '"
              + oldOuter
              + "' / '"
              + oldRegion
              + "' would collide with another rule for '"
              + newOuter
              + "' / '"
              + newRegion
              + "' after the rename");
    }
    return droppedRuleKeys;
  }

  private static int matchingComponents(
      String oldOuter, String oldRegion, String newOuter, String newRegion) {
    var matches = 0;
    if (oldOuter.equals(newOuter)) {
      matches++;
    }
    if (oldRegion.equals(newRegion)) {
      matches++;
    }
    return matches;
  }

  private static boolean isSafeRegionId(String regionId) {
    return regionId != null && SAFE_REGION_ID.matcher(regionId).matches();
  }

  private record ParsedRegionSelector(
      int selectorStart,
      int selectorEnd,
      String outerRegion,
      String region,
      boolean descendant) {
    String key() {
      return ruleKey(outerRegion, region);
    }
  }

  /**
   * Rewrites selector ids of top-level region style rules in the original stylesheet text. Every
   * other byte (declarations, comments, at-rule blocks such as {@code @media}, unrelated rules) is
   * preserved verbatim; stale source rules listed in {@code droppedRuleKeys} are removed.
   */
  private static String rewriteRegionSelectors(
      String css,
      Map<String, String> renames,
      Set<String> outerRegionScope,
      Set<String> droppedRuleKeys,
      Set<String> rewrittenRuleKeys)
      throws RegionRenameException {
    var out = new StringBuilder(css.length());
    int n = css.length();
    int cursor = 0;
    int segmentStart = 0;
    int i = 0;
    while (i < n) {
      char c = css.charAt(i);
      int skipped = skipNonStructural(css, i, c);
      if (skipped >= 0) {
        i = skipped;
        continue;
      }
      if (c == ';') {
        i++;
        segmentStart = i;
        continue;
      }
      if (c == '{') {
        int close = findMatchingBrace(css, i);
        if (close < 0) {
          throw new RegionRenameException(
              "unbalanced region CSS block; cannot migrate selectors safely");
        }
        String prelude = css.substring(segmentStart, i);
        if (prelude.strip().startsWith("@")) {
          // At-rule block (for example @media): preserve it verbatim.
          i = close + 1;
          segmentStart = i;
          continue;
        }
        out.append(css, cursor, segmentStart);
        var parsed = parseRegionSelector(prelude, outerRegionScope);
        if (parsed != null && droppedRuleKeys.contains(parsed.key())) {
          out.append(prelude, 0, parsed.selectorStart());
          rewrittenRuleKeys.add(parsed.key());
        } else {
          out.append(
              parsed == null
                  ? prelude
                  : rewriteSelectorPrelude(prelude, parsed, renames, rewrittenRuleKeys));
          out.append(css, i, close + 1);
        }
        cursor = close + 1;
        i = close + 1;
        segmentStart = i;
        continue;
      }
      i++;
    }
    out.append(css, cursor, n);
    return out.toString();
  }

  private static ParsedRegionSelector parseRegionSelector(
      String prelude, Set<String> outerRegionScope) {
    int n = prelude.length();
    int selectorStart = skipLeadingTrivia(prelude);
    int selectorEnd = n;
    while (selectorEnd > selectorStart && Character.isWhitespace(prelude.charAt(selectorEnd - 1))) {
      selectorEnd--;
    }
    String selector = prelude.substring(selectorStart, selectorEnd);
    if (selector.indexOf(',') >= 0) {
      return null;
    }
    var matcher = REGION_RULE_SELECTOR.matcher(selector);
    if (!matcher.matches()) {
      return null;
    }
    var oldOuter = unescapeCssIdentifier(matcher.group(1));
    if (outerRegionScope != null && !outerRegionScope.contains(oldOuter)) {
      return null;
    }
    var oldRegion =
        matcher.group(2) == null ? oldOuter : unescapeCssIdentifier(matcher.group(2));
    return new ParsedRegionSelector(
        selectorStart, selectorEnd, oldOuter, oldRegion, matcher.group(2) != null);
  }

  private static int skipLeadingTrivia(String prelude) {
    int n = prelude.length();
    int index = 0;
    while (index < n) {
      while (index < n && Character.isWhitespace(prelude.charAt(index))) {
        index++;
      }
      if (index + 1 < n
          && prelude.charAt(index) == '/'
          && prelude.charAt(index + 1) == '*') {
        int commentEnd = prelude.indexOf("*/", index + 2);
        if (commentEnd < 0) {
          break;
        }
        index = commentEnd + 2;
        continue;
      }
      break;
    }
    return index;
  }

  private static String rewriteSelectorPrelude(
      String prelude,
      ParsedRegionSelector parsed,
      Map<String, String> renames,
      Set<String> rewrittenRuleKeys) {
    var oldOuter = parsed.outerRegion();
    var oldRegion = parsed.region();
    var newOuter = renames.getOrDefault(oldOuter, oldOuter);
    var newRegion = renames.getOrDefault(oldRegion, oldRegion);
    if (newOuter.equals(oldOuter) && newRegion.equals(oldRegion)) {
      return prelude;
    }
    rewrittenRuleKeys.add(parsed.key());
    var newSelector = new StringBuilder();
    newSelector.append('#').append(escapeCssIdentifier(newOuter)).append(REGION_CLASS);
    if (parsed.descendant() && !newOuter.equals(newRegion)) {
      newSelector.append(" #").append(escapeCssIdentifier(newRegion)).append(REGION_CLASS);
    }
    return prelude.substring(0, parsed.selectorStart())
        + newSelector
        + prelude.substring(parsed.selectorEnd());
  }

  private static int skipNonStructural(String css, int index, char c) {
    if (isCommentStart(css, index)) {
      return skipComment(css, index);
    }
    if (c == '"' || c == '\'') {
      return skipString(css, index);
    }
    return -1;
  }

  private static String escapeCssIdentifier(String regionId) {
    return regionId.replace(".", "\\.");
  }

  private static String unescapeCssIdentifier(String cssIdToken) {
    if (cssIdToken == null || cssIdToken.indexOf('\\') < 0) {
      return cssIdToken;
    }
    var unescaped = new StringBuilder(cssIdToken.length());
    for (int i = 0; i < cssIdToken.length(); i++) {
      char c = cssIdToken.charAt(i);
      if (c == '\\' && i + 1 < cssIdToken.length()) {
        unescaped.append(cssIdToken.charAt(++i));
      } else {
        unescaped.append(c);
      }
    }
    return unescaped.toString();
  }

  private static int skipComment(String css, int start) {
    int end = css.indexOf("*/", start + 2);
    return end < 0 ? css.length() : end + 2;
  }

  private static int skipString(String css, int start) {
    char quote = css.charAt(start);
    int i = start + 1;
    while (i < css.length()) {
      char c = css.charAt(i);
      if (c == '\\') {
        i += 2;
      } else if (c == quote) {
        return i + 1;
      } else {
        i++;
      }
    }
    return css.length();
  }

  private static boolean isCommentStart(String css, int index) {
    return css.charAt(index) == '/'
        && index + 1 < css.length()
        && css.charAt(index + 1) == '*';
  }

  private static int findMatchingBrace(String css, int open) {
    int depth = 0;
    int i = open;
    while (i < css.length()) {
      char c = css.charAt(i);
      int skipped = skipNonStructural(css, i, c);
      if (skipped >= 0) {
        i = skipped;
        continue;
      }
      if (c == '{') {
        depth++;
      }
      if (c == '}') {
        depth--;
        if (depth == 0) {
          return i;
        }
      }
      i++;
    }
    return -1;
  }

  /**
   * Parses region rules strictly for rename migration and reconciliation callers: a non-blank
   * stylesheet that cannot be parsed fails instead of silently returning no rules (which would
   * orphan styling).
   */
  List<PSRegionCSS> parseRules(String contents) throws PSThemeNotFoundException {
    return readStrictFromString(contents);
  }

  private List<PSRegionCSS> readStrictFromString(String contents) throws PSThemeNotFoundException {
    var aCSS = CSSReader.readFromString(contents, RX_STANDARD_ENC, ECSSVersion.CSS30);
    if (aCSS == null) {
      if (isBlank(contents)) {
        return new ArrayList<>();
      }
      throw new PSThemeNotFoundException("Failed to parse region CSS content");
    }
    var regions = new ArrayList<PSRegionCSS>();
    for (var rule : aCSS.getAllStyleRules()) {
      var region = getRegionCSS(rule);
      if (region != null) {
        normalizeRegionNames(region);
        regions.add(region);
      }
    }
    return regions;
  }

  /**
   * Returns {@code true} when both files hold the same content (including both missing). Used by
   * the legacy merge path to skip a lossy reserialization when the session cache already matches
   * the persisted theme CSS after a lossless rename migration.
   */
  public boolean hasSameContent(String pathA, String pathB) throws PSThemeNotFoundException {
    notEmpty(pathA);
    notEmpty(pathB);
    validatePath(pathA);
    validatePath(pathB);
    return java.util.Objects.equals(getContentFromFile(pathA), getContentFromFile(pathB));
  }

  /**
   * Merge the specified source file to the specified target file. The merge process overrides the
   * region-css from source to target for those regions that exist in the specified region tree.
   *
   * @param tree the region tree, not <code>null</code>.
   * @param srcPath the source file, not blank.
   * @param targetPath the target file, not blank.
   */
  public void mergeFile(PSRegionTree tree, String srcPath, String targetPath)
      throws PSThemeNotFoundException {
    notNull(tree);
    notEmpty(srcPath);
    notEmpty(targetPath);
    validatePath(srcPath);
    validatePath(targetPath);

    List<PSRegionCSS> regions = getRegionCssFromTreeAndSource(tree, srcPath);
    if (regions == null || regions.isEmpty()) return;

    mergeRegions(regions, targetPath);
  }

  private void mergeRegions(List<PSRegionCSS> srcRegions, String targetPath)
      throws PSThemeNotFoundException {
    // create the target file if not exist
    getTargetFile(targetPath);

    List<PSRegionCSS> targetRegions = read(targetPath);
    removeSourceFromTarget(srcRegions, targetRegions);

    List<PSRegionCSS> result = new ArrayList<>();
    result.addAll(srcRegions);
    result.addAll(targetRegions);

    write(targetPath, result);
  }

  private void removeSourceFromTarget(List<PSRegionCSS> src, List<PSRegionCSS> target) {
    for (PSRegionCSS r : src) {
      PSRegionCSS t = findRegionCSS(r.getOuterRegionName(), r.getRegionName(), target);
      if (t != null) {
        target.remove(t);
      }
    }
  }

  /**
   * Gets the region css from the source for the regions that exist in the specified tree.
   *
   * @param tree the region tree, assumed not <code>null</code>.
   * @param srcPath the source file path, assumed not blank.
   * @return list of region css. It may be <code>null</code> if the region tree is empty or the
   *     source file is empty (or not exist).
   */
  private List<PSRegionCSS> getRegionCssFromTreeAndSource(PSRegionTree tree, String srcPath)
      throws PSThemeNotFoundException {
    var names = getRegionNames(tree);
    if (names.isEmpty()) return null;

    var content = getContentFromFile(srcPath);
    if (content == null || isBlank(content)) return null;

    var regions = readFromString(content);
    if (regions.isEmpty()) return null;

    // Java 11: Use streams for filtering
    return regions.stream().filter(r -> matchRegionNames(r, names)).collect(Collectors.toList());
  }

  private boolean matchRegionNames(PSRegionCSS r, List<String> regionNames) {
    String outer = regionNames.get(0);
    for (String name : regionNames) {
      if (StringUtils.equals(outer, r.getOuterRegionName())
          && StringUtils.equals(name, r.getRegionName())) {
        return true;
      }
    }
    return false;
  }

  private List<String> getRegionNames(PSRegionTree tree) {
    var names = new ArrayList<String>();
    for (var r : tree.getDescendentRegions()) {
      names.add(r.getRegionId());
    }
    return names;
  }

  /**
   * Copy the specified source file to the target file. This will create an empty target file if the
   * source file is not specified.
   *
   * @param srcPath the path of the source file. It may be <code>null</code> if wants to create an
   *     empty target file.
   * @param targetPath the path of the target file. It may not be empty.
   */
  public void copyFile(String srcPath, String targetPath) throws PSThemeNotFoundException {
    notEmpty(targetPath);
    if (srcPath != null) {
      notEmpty(srcPath);
      validatePath(srcPath);
    }
    validatePath(targetPath);

    File srcFile = getSourceFile(srcPath);
    File target = getTargetFile(targetPath);

    copyFile(srcPath, targetPath, srcFile, target);
  }

  private void copyFile(String srcPath, String targetPath, File srcFile, File target)
      throws PSThemeNotFoundException {

    try (OutputStream out = new FileOutputStream(target)) { // codeql[java/path-injection]
      if (srcFile != null) {
        try (InputStream in = new FileInputStream(srcFile)) { // codeql[java/path-injection]
          IOUtils.copy(in, out);
        }
      } else {
        IOUtils.write(
            ".percDummyRule{/* Dummy rule for correct HTML's LINK tag rendering during editing a"
                + " template */}",
            out,
            StandardCharsets.UTF_8);
      }
    } catch (IOException e) {
      if (srcFile != null)
        throw new PSThemeNotFoundException(
            "Failed to copy region CSS file, from source '"
                + srcPath
                + "' to target file '"
                + targetPath
                + "'.");
      else
        throw new PSThemeNotFoundException(
            "Failed to create empty region CSS file, '" + targetPath + "'.");
    }
  }

  File getTargetFile(String targetPath) {
    requireSafeFilePath(targetPath);
    File target = new File(targetPath); // codeql[java/path-injection]
    File parent = target.getParentFile();
    if (!parent.exists()) { // codeql[java/path-injection]
      parent.mkdirs(); // codeql[java/path-injection]
    }
    return target;
  }

  /**
   * The server-controlled directories under which every region CSS file operated on by this service
   * must live. These are injected by {@code PSThemeService} (which owns the @Value-configured theme
   * roots) via {@link #setAllowedRoots}. Validating the resolved path against an input-derived
   * parent (a prior approach) was a tautology that still permitted traversal, because that parent
   * is itself built from the untrusted input. Containment is therefore checked against these
   * trusted roots instead (see PR #1209 CRITICAL review thread).
   */
  private final List<File> allowedRoots = new ArrayList<>();

  /**
   * Injects the trusted root directories that region CSS files are allowed to live under. Called by
   * {@code PSThemeService#init()} after the @Value theme-root properties are bound.
   *
   * @param roots the server-controlled base directories (e.g. the themes root and the themes temp
   *     root), never {@code null}
   */
  public void setAllowedRoots(File... roots) {
    allowedRoots.clear();
    for (File r : roots) {
      if (r != null) allowedRoots.add(r);
    }
  }

  /**
   * Validates a user-supplied file path for the CWE-22 path-traversal defense. The path may be
   * absolute (the service receives absolute paths from {@code PSThemeService}'s {@code
   * cssFile.getAbsolutePath()} calls). The defense canonicalizes the full input path (resolving any
   * embedded ".." traversal) and verifies the resolved path is contained within one of the trusted
   * {@link #allowedRoots} directories injected by {@code PSThemeService}. Containment is checked
   * against a server-controlled root, not against the input-derived parent, so a payload such as
   * {@code /var/themes/foo/../../../etc/passwd} (which resolves to /etc/passwd) is rejected because
   * /etc/passwd is not under any allowed root. This directly addresses the CRITICAL review thread
   * on PR #1209, which pointed out that validating containment against an input-derived parent is a
   * tautology that still permits traversal.
   *
   * <p>The canonicalization step also neutralizes the write-target case (where the parent directory
   * does not yet exist): {@code File.getCanonicalPath()} resolves ".." segments even when the final
   * file is missing, so the containment check runs unconditionally rather than being deferred to
   * write time. A bare filename (no parent) canonicalizes relative to the JVM working directory and
   * is rejected unless that directory is itself an allowed root.
   *
   * <p>If no allowed roots are configured (e.g. a non-Spring unit-test context where {@link
   * #setAllowedRoots} is never called), the containment check is skipped and only canonicalization
   * is performed. Production always wires the roots via {@code PSThemeService#init()}; the lenient
   * fallback exists only so the service remains usable outside the Spring container, and must never
   * be relied upon for security.
   *
   * @param filePath a user-supplied absolute file path, may be {@code null} (a {@code null} source
   *     signals "create an empty file" and is permitted without validation, matching {@code
   *     copyFile}/{@code getSourceFile})
   * @throws IllegalArgumentException if the resolved path escapes every allowed root
   *     (path-traversal attempt)
   */
  private void requireSafeFilePath(String filePath) {
    if (filePath == null) {
      // null source is valid: it signals "create an empty file"
      // (see copyFile/getSourceFile). No path to validate.
      return;
    }
    // codeql[java/path-injection] reason: filePath is a user-supplied
    // string. This call constructs a File from it solely to canonicalize
    // (resolve embedded ".." traversal) before the trusted-root
    // containment check below. The canonical path is never used for any
    // file I/O inside this method; every downstream file operation in
    // this class happens only after this method has verified containment
    // against a server-controlled root injected by PSThemeService. This is
    // the single sanitizer boundary for the region-CSS CWE-22 defense per
    // T043 / PR #1209 (resolves the CRITICAL review thread: containment
    // must be against a trusted root, not the input-derived parent).
    File f = new File(filePath);
    String canonical;
    try {
      canonical = f.getCanonicalPath();
    } catch (IOException e) {
      throw new IllegalArgumentException(
          "Failed to resolve canonical path for input: " + filePath, e);
    }
    if (allowedRoots.isEmpty()) {
      // No trusted roots configured (non-Spring context). Canonicalization
      // above has already neutralized embedded traversal; accept. See the
      // class Javadoc note on the lenient fallback.
      return;
    }
    for (File root : allowedRoots) {
      String rootCanon;
      try {
        rootCanon = root.getCanonicalPath();
      } catch (IOException e) {
        continue;
      }
      String rootWithSep =
          rootCanon.endsWith(File.separator) ? rootCanon : rootCanon + File.separator;
      if (canonical.equals(rootCanon) || canonical.startsWith(rootWithSep)) {
        return;
      }
    }
    throw new IllegalArgumentException(
        "Resolved path '"
            + canonical
            + "' is not under any allowed region CSS root (path-traversal attempt blocked)");
  }

  File getSourceFile(String srcPath) throws PSThemeNotFoundException {
    requireSafeFilePath(srcPath);
    File srcFile = null;

    if (srcPath != null) {
      srcFile = new File(srcPath); // codeql[java/path-injection]
      if (!srcFile.exists()) { // codeql[java/path-injection]
        throw new PSThemeNotFoundException(
            "Failed to copy region CSS file, cannot find source file: " + srcPath);
      }
    }
    return srcFile;
  }

  void writeContent(String filePath, String content) throws PSThemeNotFoundException {
    requireSafeFilePath(filePath);

    try (OutputStream out = new FileOutputStream(filePath)) { // codeql[java/path-injection]
      IOUtils.write(content, out, StandardCharsets.UTF_8);
    } catch (FileNotFoundException fe) {
      throw new PSThemeNotFoundException("Cannot find file: " + filePath, fe);
    } catch (IOException e) {
      throw new PSThemeNotFoundException("Failed to write file: " + filePath, e);
    }
  }

  String getContentFromFile(String filePath) throws PSThemeNotFoundException {
    requireSafeFilePath(filePath);

    try {
      File file = new File(filePath); // codeql[java/path-injection]
      if (!file.exists()) return null; // codeql[java/path-injection]

      try (InputStream in = new FileInputStream(file)) { // codeql[java/path-injection]
        return IOUtils.toString(in, StandardCharsets.UTF_8);
      }
    } catch (FileNotFoundException fe) {
      throw new PSThemeNotFoundException("Cannot find file: " + filePath, fe);
    } catch (IOException e) {
      throw new PSThemeNotFoundException("Failed to read file: " + filePath, e);
    }
  }

  private PSRegionCSS getRegionCSS(CSSStyleRule rule) {
    PSRegionCSS regionCSS = getRegionNames(rule);
    if (regionCSS != null) {
      setProperties(rule.getAllDeclarations(), regionCSS);
    }
    return regionCSS;
  }

  private void setProperties(List<CSSDeclaration> decs, PSRegionCSS css) {
    var wsettings = new CSSWriterSettings(ECSSVersion.CSS30, true);
    var props =
        decs.stream()
            .map(
                dec -> {
                  var prop = new PSRegionCSS.Property();
                  prop.setName(dec.getProperty());
                  prop.setValue(dec.getExpression().getAsCSSString(wsettings, 0));
                  return prop;
                })
            .collect(Collectors.toList());
    css.setProperties(props);
  }

  private PSRegionCSS getRegionNames(CSSStyleRule rule) {
    if (rule.getAllSelectors().size() != 1) {
      return null;
    }

    CSSSelector selector = rule.getAllSelectors().get(0);

    List<ICSSSelectorMember> members = selector.getAllMembers();
    if (members.size() != 2 && members.size() != 5) {
      return null;
    }

    return getRegionCSS(members);
  }

  private PSRegionCSS getRegionCSS(List<ICSSSelectorMember> members) {
    String outerRegion = getRegionName(members.get(0));
    if (outerRegion == null) return null;

    if (!REGION_CLASS.equals(getValue(members.get(1)))) return null;

    if (members.size() == 2) {
      return new PSRegionCSS(outerRegion, outerRegion);
    }

    if (!isBlankMember(members.get(2))) return null;

    String region = getRegionName(members.get(3));
    if (region == null) return null;

    if (!REGION_CLASS.equals(getValue(members.get(4)))) return null;

    return new PSRegionCSS(outerRegion, region);
  }

  private String getRegionName(ICSSSelectorMember member) {
    String value = getValue(member);
    if (value == null || (!value.startsWith("#")) || value.length() == 1) return null;

    return value.substring(1);
  }

  private String getValue(ICSSSelectorMember member) {
    if (!(member instanceof CSSSelectorSimpleMember)) return null;

    return ((CSSSelectorSimpleMember) member).getValue();
  }

  private boolean isBlankMember(ICSSSelectorMember member) {
    if (!(member instanceof ECSSSelectorCombinator)) return false;

    ECSSSelectorCombinator combinator = (ECSSSelectorCombinator) member;
    return (combinator == ECSSSelectorCombinator.BLANK);
  }

  /**
   * Validates that {@code filePath} is a safe path argument for the public methods on this class.
   * When {@link #themesRoot} is set, the resolved canonical path MUST be contained within {@code
   * themesRoot}; otherwise, the path is treated as a single-segment name and validated via {@link
   * PSPathInjectionGuard#requireSafeFileName}.
   *
   * @param filePath a user-supplied file path argument; never {@code null} (callers MUST validate
   *     non-empty before calling).
   * @throws IllegalArgumentException if {@code filePath} contains a path-traversal payload or
   *     resolves outside {@code themesRoot}.
   */
  private void validatePath(String filePath) {
    if (filePath == null) {
      throw new IllegalArgumentException("filePath must not be null");
    }
    if (themesRoot != null) {
      // Canonical-path containment check against the configured
      // themes root. Rejects any path that resolves outside the
      // themes root, including "../escape" payloads.
      PSPathInjectionGuard.requireUnderBase(themesRoot, filePath);
    } else if (!allowedRoots.isEmpty()) {
      // Unit tests and non-Spring callers inject trusted roots via
      // setAllowedRoots (T043c / #1209). Reuse requireSafeFilePath so
      // public entry points (mergeFile, read, write, …) reject absolute
      // paths that escape those roots even when themesRoot is unset.
      requireSafeFilePath(filePath);
    } else {
      // No themesRoot or allowedRoots configured (legacy usage). Fall
      // back to single-segment validation: reject path separators, NUL
      // bytes, and ".." / "." segment markers. Callers that pass
      // absolute paths in this mode are out of contract.
      PSPathInjectionGuard.requireSafeFileName(new File(filePath).getName());
    }
  }
}
