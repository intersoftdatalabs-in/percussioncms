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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Semantic-sense parity pin for the bounded batch-B TMX QA tail of issue #9701 (residual
 * prerequisite for PR #9671 / issue #8487, parent #4530).
 *
 * <p>PR #9671 back-filled ten batch-B locales across every remaining {@code perc.ui.explorer@}
 * key. Codex semantic review found two remaining sense defects in the PR-added cells: the
 * unapprove outcome messages for {@code zh-cn}/{@code zh-tw}/{@code ja-jp} were translated as a
 * state ("not approved" / "未承認" / "未被批准") or a refusal ("拒绝") instead of the approval
 * revocation outcome ("取消批准" / "承認が取り消されました"), and the Clear scheduled dates family
 * used the adjective sense of "clear" ({@code 明确的预定日期}) instead of the action label
 * ({@code 清除预定日期}).
 *
 * <p>The shared translate cache ({@code scripts/cache/i18n_translate.json}) is keyed by {@code
 * sha256(target + NUL + en-us source)} only, so the cache entries must ship in lockstep with the
 * TMX or a re-translate would resurrect the wrong sense.
 */
public class PSCmsUiUnapproveScheduledSenseTmxTest {

  private static final String PREFIX = "perc.ui.explorer@";
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^}]+\\}");

  /** Pinned #9701 cells: English source -> (locale -> expected corrected segment). */
  private static final Map<String, Map<String, String>> PINNED_9701 = new LinkedHashMap<>();

  static {
    Map<String, String> unapprovedOnQueue = new LinkedHashMap<>();
    unapprovedOnQueue.put("zh-cn", "已在增量队列中取消批准");
    unapprovedOnQueue.put("zh-tw", "已在增量隊列中取消批准");
    unapprovedOnQueue.put("ja-jp", "増分キューで承認が取り消されました");
    PINNED_9701.put("Unapproved on the incremental queue", unapprovedOnQueue);

    Map<String, String> foldersNotUnapprovedOnQueue = new LinkedHashMap<>();
    foldersNotUnapprovedOnQueue.put("zh-cn", "增量队列中的文件夹不会取消批准");
    foldersNotUnapprovedOnQueue.put("zh-tw", "增量隊列中的文件夾不會取消批准");
    foldersNotUnapprovedOnQueue.put("ja-jp", "増分キューではフォルダーの承認は取り消されません");
    PINNED_9701.put("Folders are not unapproved on the incremental queue", foldersNotUnapprovedOnQueue);

    Map<String, String> onlyPageUnapproved = new LinkedHashMap<>();
    onlyPageUnapproved.put(
        "ja-jp", "増分キュー上のページまたはアセットのみ承認を取り消すことができます");
    PINNED_9701.put(
        "Only a page or asset on the incremental queue can be unapproved", onlyPageUnapproved);

    Map<String, String> unapproveSelected = new LinkedHashMap<>();
    unapproveSelected.put(
        "zh-cn",
        "取消批准增量发布队列中的 {count} 个选定项目？选择中的文件夹不会取消批准。");
    unapproveSelected.put(
        "zh-tw",
        "取消批准增量發布隊列中的 {count} 個選定項目？選擇中的文件夾不會取消批准。");
    unapproveSelected.put(
        "ja-jp",
        "増分公開キューで選択した {count} 個のアイテムの承認を取り消しますか?選択したフォルダーの承認は取り消されません。");
    PINNED_9701.put(
        "Unapprove {count} selected items on the incremental publish queue? Folders in the"
            + " selection are not unapproved.",
        unapproveSelected);

    Map<String, String> foldersNotUnapproved = new LinkedHashMap<>();
    foldersNotUnapproved.put("zh-cn", "文件夹未取消批准：{names}");
    foldersNotUnapproved.put("zh-tw", "文件夾未取消批准：{names}");
    foldersNotUnapproved.put("ja-jp", "フォルダーの承認は取り消されていません: {names}");
    PINNED_9701.put("Folders are not unapproved: {names}", foldersNotUnapproved);

    Map<String, String> notEverySelected = new LinkedHashMap<>();
    notEverySelected.put("zh-cn", "并非所有选定的项目都已取消批准。 {detail}");
    notEverySelected.put("zh-tw", "並非所有選定的項目都已取消批准。 {detail}");
    notEverySelected.put(
        "ja-jp", "選択したアイテムのすべての承認が取り消されたわけではありません。 {detail}");
    PINNED_9701.put("Not every selected item was unapproved. {detail}", notEverySelected);

    Map<String, String> nothingCanBeUnapproved = new LinkedHashMap<>();
    nothingCanBeUnapproved.put("zh-cn", "所选内容中没有任何项目可以取消批准。文件夹不会取消批准。");
    nothingCanBeUnapproved.put("zh-tw", "所選內容中沒有任何項目可以取消批准。文件夾不會取消批准。");
    nothingCanBeUnapproved.put(
        "ja-jp", "選択内容の中で承認を取り消せるものはありません。フォルダーの承認は取り消されません。");
    PINNED_9701.put(
        "Nothing in the selection can be unapproved. Folders are not unapproved.",
        nothingCanBeUnapproved);

    Map<String, String> clearScheduledApplies = new LinkedHashMap<>();
    clearScheduledApplies.put("zh-cn", "清除预定日期仅适用于一个所选项目。");
    clearScheduledApplies.put("zh-tw", "清除預定日期僅適用於一個所選項目。");
    PINNED_9701.put("Clear scheduled dates applies to one selected item.", clearScheduledApplies);

    Map<String, String> enterPublishDate = new LinkedHashMap<>();
    enterPublishDate.put(
        "zh-cn", "输入发布日期、删除日期或两者。要删除这两个日期，请使用“清除预定日期”。");
    enterPublishDate.put(
        "zh-tw", "輸入發布日期、刪除日期或兩者。要刪除這兩個日期，請使用“清除預定日期”。");
    PINNED_9701.put(
        "Enter a publish date, a removal date, or both. To remove both dates, use Clear"
            + " scheduled dates.",
        enterPublishDate);
  }

  @Test
  public void cmsUiUnapproveScheduledSense_pinsCorrectedCellsAndCache() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cache = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : PINNED_9701.entrySet()) {
      String en = entry.getKey();
      String tuid = PREFIX + en;
      Map<String, String> langs = segments.get(tuid);
      if (langs == null) {
        offenders.add(tuid + " missing from CmsUi.tmx");
        continue;
      }
      if (!en.equals(langs.get("en-us"))) {
        offenders.add(tuid + " en-us source expected=" + en + " actual=" + langs.get("en-us"));
      }
      for (Map.Entry<String, String> pin : entry.getValue().entrySet()) {
        String lang = pin.getKey();
        String expected = pin.getValue();
        String actual = langs.get(lang);
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
        String cached = cache.get(translateCacheKey(en, lang));
        if (!expected.equals(cached)) {
          offenders.add(
              tuid + " [" + lang + "] cache expected=" + expected + " actual=" + cached);
        }
        if (!placeholders(en).equals(placeholders(actual))) {
          offenders.add(
              tuid
                  + " ["
                  + lang
                  + "] placeholder drift expected="
                  + placeholders(en)
                  + " actual="
                  + placeholders(actual));
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx #9701 semantic-sense pins failed (unapprove revocation / Clear scheduled"
            + " dates action sense): "
            + offenders);

    assertEquals(
        cache.get(translateCacheKey("Folders are not unapproved: {names}", "ja-jp")),
        "フォルダーの承認は取り消されていません: {names}",
        "cache ja-jp for Folders are not unapproved: {names} must carry the revocation outcome");
    assertEquals(
        cache.get(translateCacheKey("Clear scheduled dates applies to one selected item.", "zh-cn")),
        "清除预定日期仅适用于一个所选项目。",
        "cache zh-cn for Clear scheduled dates applies to one selected item. must carry the action"
            + " label");
  }

  private static String placeholders(String text) {
    if (text == null) {
      return "";
    }
    List<String> found = new ArrayList<>();
    Matcher m = PLACEHOLDER.matcher(text);
    while (m.find()) {
      found.add(m.group());
    }
    return found.toString();
  }

  /** Parse a TMX file with XXE hardening (mirrors the peer parity tests). */
  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (InputStream in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /** Map {@code tuid} to its {@code xml:lang} -> segment text map (inline {@code tuv} only). */
  private static Map<String, Map<String, String>> loadSegmentsByTuid(Document doc) {
    Map<String, Map<String, String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      Map<String, String> langs = new LinkedHashMap<>();
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() == 0) {
          continue;
        }
        langs.put(tuv.getAttribute("xml:lang"), segs.item(0).getTextContent());
      }
      out.put(tuid, langs);
    }
    return out;
  }

  /** Resolve a canonical TMX file portably: classpath resource, then module/repo-relative paths. */
  private static Path resolveTmx(String fileName) throws URISyntaxException {
    URL url = PSCmsUiUnapproveScheduledSenseTmxTest.class.getResource("/i18n/" + fileName);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", fileName),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", fileName),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /**
   * Resolve {@code scripts/cache/i18n_translate.json} portably: prefer the module-relative path
   * (Maven surefire runs with the module dir as CWD), then fall back to repo-root-relative.
   */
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

  /** Mirror of {@code i18n_cache.cache_key}: {@code sha256(target + "\\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /** Parse the flat {@code {"key": "value"}} string cache (mirrors the peer parity tests). */
  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    if (pos[0] >= raw.length() || raw.charAt(pos[0]) != '{') {
      return map;
    }
    pos[0]++;
    while (true) {
      skipWs(raw, pos);
      if (pos[0] >= raw.length()) {
        break;
      }
      char c = raw.charAt(pos[0]);
      if (c == '}') {
        break;
      }
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c != '"') {
        throw new IllegalArgumentException("Expected JSON key at " + pos[0]);
      }
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      if (pos[0] >= raw.length() || raw.charAt(pos[0]) != ':') {
        throw new IllegalArgumentException("Expected ':' at " + pos[0]);
      }
      pos[0]++;
      skipWs(raw, pos);
      if (pos[0] >= raw.length() || raw.charAt(pos[0]) != '"') {
        throw new IllegalArgumentException("Expected JSON value at " + pos[0]);
      }
      String value = readJsonString(raw, pos);
      map.put(key, value);
    }
    return map;
  }

  private static void skipWs(String s, int[] pos) {
    while (pos[0] < s.length() && Character.isWhitespace(s.charAt(pos[0]))) {
      pos[0]++;
    }
  }

  private static String readJsonString(String s, int[] pos) {
    pos[0]++; // opening quote
    StringBuilder out = new StringBuilder();
    while (pos[0] < s.length()) {
      char ch = s.charAt(pos[0]++);
      if (ch == '"') {
        return out.toString();
      }
      if (ch != '\\') {
        out.append(ch);
        continue;
      }
      char next = s.charAt(pos[0]++);
      switch (next) {
        case '"' -> out.append('"');
        case '\\' -> out.append('\\');
        case '/' -> out.append('/');
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'u' -> {
          out.append((char) Integer.parseInt(s.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
        }
        default -> out.append(next);
      }
    }
    return out.toString();
  }
}
