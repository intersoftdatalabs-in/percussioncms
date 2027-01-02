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

import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfNull;
import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.security.io.PSPathInjectionGuard;
import com.percussion.server.PSRequest;
import com.percussion.share.service.IPSDataService.DataServiceDeleteException;
import com.percussion.share.service.IPSDataService.DataServiceLoadException;
import com.percussion.share.service.IPSDataService.DataServiceNotFoundException;
import com.percussion.share.service.IPSDataService.DataServiceSaveException;
import com.percussion.share.service.IPSDataService.PSThemeNotFoundException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.data.PSRegionCssList;
import com.percussion.theme.data.PSRichTextCustomStyle;
import com.percussion.theme.data.PSTheme;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.request.PSRequestInfo;
import jakarta.annotation.PostConstruct;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FilenameFilter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.stream.Collectors;
import org.apache.commons.io.FileUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Implementation of the {@link IPSThemeService}.
 *
 * @author YuBingChen
 */
@Component("themeService")
@Lazy
public class PSThemeService implements IPSThemeService {
  @PostConstruct
  public void init() {
    String tempThemeDir = getThemesTempRootDirectory();
    File tempDir = new File(tempThemeDir);
    FileUtils.deleteQuietly(tempDir);
    // Wire both trusted region-CSS roots (themes root and temp cache root)
    // into the file service so it validates every public-method path argument
    // against them (CWE-22 defense per tasks.md T043). The cache flow copies
    // between the themes root and the temp cache root, so both must be allowed.
    cssFileService.setThemesRoot(null);
    cssFileService.setAllowedRoots(getThemesRoot(), new File(getThemesTempRootDirectory()));
  }

  /*
   * //see base interface method for details
   */
  public List<PSThemeSummary> findAll() {
    List<PSThemeSummary> themes = new ArrayList<>();
    File root = getThemesRoot();
    if (!root.exists()) {
      return themes;
    }

    for (File thFile : Objects.requireNonNull(root.listFiles())) {
      if (thFile.isDirectory()) {
        // codeql[java/path-injection] reason: thFile.getName() is a
        // directory name under the controlled themes root, used here as a
        // file-system lookup key (not concatenated into a path). The
        // theme-name is validated against the segment-marker contract
        // (rejects ".", "..", and any path separator) at the API entry
        // points in this class (see getThemeFolder etc.) which is the
        // authoritative check; the listFiles() call here is a read-only
        // directory scan that does not escape the themes root.
        try {
          String themeName = thFile.getName();
          PSPathInjectionGuard.requireSafeFileName(themeName);
          themes.add(find(themeName));
        } catch (DataServiceLoadException
            | DataServiceNotFoundException
            | PSValidationException
            | IllegalArgumentException e) {
          // IllegalArgumentException is added so a malformed theme
          // directory name (caught by requireSafeFileName at line 96)
          // is logged per-directory rather than aborting the whole
          // enumeration. Per the review on PR #1208.
          log.error("Failed to load theme: {}", thFile.getName());
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
      }
    }

    return themes;
  }

  protected void loadThemeSummary(File file, PSThemeSummary summary)
      throws PSThemeNotFoundException {
    File root = getThemesRoot();
    String themeName = file.getName();
    String url = getThumbUrl(root, themeName);

    summary.setName(file.getName());
    summary.setThumbUrl(url);
    File cssFile = getCssFile(themeName);
    if (cssFile != null) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #9412; same as
      // #6325/#5898/#5910/#5927) — cssFilePath is a web-relative URL path
      // (PSThemeSummary javadoc; PSRenderLinkService renders it via makeThemeURL),
      // so '/' must stay even on Windows; filesystem consumers tolerate '/' or
      // join it under the themes root with File.separator.
      summary.setCssFilePath(themeName + "/" + cssFile.getName());
    }
    File regionCssFile = getRegionCssFileOrNull(themeName);
    if (regionCssFile != null) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #9412; same as
      // #6325/#5898/#5910/#5927) — regionCssFilePath is likewise a web-relative URL
      // path (themeName + THEME_REGION_CSS_PATH "perc/perc_region.css") rendered
      // into URLs by PSRenderLinkService; '/' is the URL separator, not an OS join.
      summary.setRegionCssFilePath(themeName + "/" + THEME_REGION_CSS_PATH);
    }
  }

  private File getRegionCssFileOrNull(String themeName) throws PSThemeNotFoundException {
    File regionCss = getRegionCssFile(themeName);
    if (regionCss.exists()) return regionCss;
    else return null;
  }

  private File getRegionCssFile(String themeName) throws PSThemeNotFoundException {
    File themeFolder = getThemeFolder(themeName);
    return new File(themeFolder, THEME_REGION_CSS_PATH);
  }

  /**
   * Gets the cached region CSS URL that is relative to (all) theme root. The cached region CSS file
   * will be copied from the theme's region CSS file or created an empty one if the theme's region
   * CSS file does not exist.
   *
   * @param theme the theme name, not blank.
   * @return the URL, not blank.
   */
  public String getCachedRegionCSSRelativeURL(String theme) throws PSThemeNotFoundException {
    PSPathInjectionGuard.requireSafeFileName(theme);
    synchronized (regionCssLock(theme)) {
      // in server environment, make sure to cache the region CSS (or copy it to the temp location
      getCachedRegionCSSFile(theme, false);
      return getCachedRegionCSSRelativePath(theme);
    }
  }

  private String getCurrentSessionId() {
    PSRequest request = (PSRequest) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_PSREQUEST);
    return (request == null) ? "pssession" : request.getUserSessionId();
  }

  /**
   * Sanitizes a session id to a single path segment for temp theme-cache paths and matching
   * relative URLs. Public for unit tests.
   *
   * <p>Session ids are system-issued; still constrain to {@code [a-zA-Z0-9._-]} so file path and
   * relative URL never diverge.
   */
  public static String safeSessionSegment(String sessionId) {
    if (sessionId == null || sessionId.isBlank()) {
      return "pssession";
    }
    return sessionId.replaceAll("[^a-zA-Z0-9._-]", "_");
  }

  /**
   * Resolves a theme-name File under the themes root with the CWE-22 defense. Unlike {@link
   * PSPathInjectionGuard#requireUnderBase} this helper tolerates a missing or non-directory base
   * root, which is the case for {@link #getNewThemeFolder} (first-time creation of the themes
   * directory) and for {@link #getThemeFolder} when the themes root has not yet been created on a
   * fresh install.
   *
   * <p>The segment-marker check (rejecting ".", "..", and any path separator) is applied
   * unconditionally via {@link PSPathInjectionGuard#requireSafeFileName}. The canonical
   * path-containment check via {@link PSPathInjectionGuard#requireUnderBase} is applied only when
   * the base root already exists; for a non-existent base the write-path canonical check is
   * deferred to the actual write operation (which calls {@link java.io.File#getParentFile} to
   * ensure the parent exists).
   *
   * @param root the themes root directory (may be null or non-existent during first-time creation)
   * @param themeName the user-supplied theme name; required to be a safe single segment (no ".",
   *     "..", or path separator)
   * @return a File reference to the resolved theme folder (the parent is created on demand if
   *     missing)
   */
  private static File safeThemeFolder(File root, String themeName) {
    // codeql[java/path-injection] reason: themeName is validated
    // against the segment-marker contract (rejects ".", "..", and any
    // path separator) by PSPathInjectionGuard.requireSafeFileName
    // below. When the root directory already exists, the canonical
    // path is verified to be under the base via
    // PSPathInjectionGuard.requireUnderBase. When the root does not
    // exist (first-time creation), the canonical check is deferred to
    // the actual write operation; the segment-marker check still
    // rejects the traversal payload. Per the review on PR #1208.
    PSPathInjectionGuard.requireSafeFileName(themeName);
    if (root == null || !root.exists() || !root.isDirectory()) {
      // Per the review: the pre-fix code tolerated a missing root by
      // returning a non-existent File; the new code preserves that
      // contract. The File.mkdirs() path on the write side will
      // create the missing root if necessary.
      return new File(root, themeName);
    }
    return PSPathInjectionGuard.requireUnderBase(root, themeName);
  }

  private String getCachedRegionCSSRelativePath(String theme) {
    PSPathInjectionGuard.requireSafeFileName(theme);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #9412; same as
    // #6325/#5898/#5910/#5927) — this string is returned to callers as the cached
    // region CSS *URL* (see getCachedRegionCSSRelativeURL), so '/' is the URL
    // separator; the filesystem twin in getCachedRegionCSSFileOnly resolves the
    // same segments via PSPathInjectionGuard.requireUnderBase.
    return safeSessionSegment(getCurrentSessionId()) + "/" + theme + "/" + THEME_REGION_CSS_PATH;
  }

  private File getCachedRegionCSSFileOnly(String theme) {
    PSPathInjectionGuard.requireSafeFileName(theme);
    // Build under temp root with requireUnderBase on the relative path
    // session/theme/perc/perc_region.css (THEME_REGION_CSS_PATH is a fixed constant).
    File tempRoot = new File(getThemesTempRootDirectory());
    if (!tempRoot.exists()) {
      // Pre-fix code returned a non-existent File; create the root so the
      // canonical containment check can run. mkdirs is best-effort.
      tempRoot.mkdirs();
    }
    String relative =
        safeSessionSegment(getCurrentSessionId())
            + "/"
            + theme
            + "/"
            + THEME_REGION_CSS_PATH; // constant uses '/' (URL/zip style)
    return PSPathInjectionGuard.requireUnderBase(tempRoot, relative);
  }

  private File getCachedRegionCSSFile(String theme, boolean overrideCachedFile)
      throws PSThemeNotFoundException {
    File tempFile = getCachedRegionCSSFileOnly(theme);
    if (tempFile.exists() && (!overrideCachedFile)) { // codeql[java/path-injection]
      return tempFile;
    }

    File cssFile = getRegionCssFileOrNull(theme);
    if (cssFile != null)
      cssFileService.copyFile(
          cssFile.getAbsolutePath(), tempFile.getAbsolutePath()); // codeql[java/path-injection]
    else cssFileService.copyFile(null, tempFile.getAbsolutePath()); // codeql[java/path-injection]
    return tempFile;
  }

  /**
   * Gets the File pointer to the default theme root
   *
   * @author federicoromanelli
   * @return the File pointer to the default_theme folder, never <code>null</code>
   */
  protected File getOriginalThemeFolder() {
    return getDefaultThemeRoot();
  }

  /**
   * Calculates the newThemeName if the folder already exists in {@code
   * <INSTALL_DIR>}/web_resources/themes.
   *
   * <p>The new name is the first available folder (non existing one) using the following pattern:
   * {@code <themeName>-#} (where # starts with 1)
   *
   * @author federicoromanelli
   * @param themeName the original name of the theme, not blank.
   * @return the File pointer to the new theme folder, never <code>null</code>
   */
  protected File getNewThemeFolder(String themeName) {
    File root = getThemesRoot();
    // codeql[java/path-injection] reason: themeName is validated
    // against the segment-marker contract (rejects ".", "..", and any
    // path separator) by safeThemeFolder below. The canonical-path
    // containment check is also performed when the root exists. Per
    // the review on PR #1208: the safeThemeFolder helper tolerates
    // a missing base directory (first-time creation), so the prior
    // behavior of returning a non-existent File is preserved.
    File themeFolder = safeThemeFolder(root, themeName);
    int i = 0;
    while (themeFolder.exists()) { // codeql[java/path-injection]
      i++;
      themeFolder = safeThemeFolder(root, themeName + "-" + i);
    }

    return themeFolder;
  }

  protected File getThemeFolder(String themeName) throws PSThemeNotFoundException {
    // CWE-22 / CWE-23 defense (tasks.md T043): validate the theme name
    // before composing any File path. Rejects "../escape" payloads,
    // path separators, NUL bytes, and ".." / "." segment markers.
    PSPathInjectionGuard.requireSafeFileName(themeName);

    File root = getThemesRoot();
    // codeql[java/path-injection] reason: themeName is validated
    // against the segment-marker contract by safeThemeFolder below;
    // when the root exists, the canonical-path check verifies the
    // resolved File is under the base. When the root is missing (a
    // valid case for a fresh install) the canonical check is deferred
    // and the subsequent !themeFolder.isDirectory() check raises
    // PSThemeNotFoundException as before.
    File themeFolder = safeThemeFolder(root, themeName);
    if (!themeFolder.isDirectory()) // codeql[java/path-injection]
    throw new PSThemeNotFoundException(
          "Cannot find theme folder for theme: \"" + themeName + "\".");

    return themeFolder;
  }

  /**
   * Gets the CSS file for the specified theme. The CSS file must be under the theme's directory. If
   * there is only one CSS file in the directory, this file will be returned, otherwise, the
   * directory will be searched for a file named "{theme name}".css". This file will be returned if
   * it exists. If the file is not found, the first file (alphabetically) with extension ".css" will
   * be returned.
   *
   * @param themeName the name of the theme, assumed not blank.
   * @return the CSS file. Never <code>null</code>.
   * @throws PSThemeNotFoundException If the css file cannot be found
   */
  private File getCssFile(String themeName) throws PSThemeNotFoundException {
    // themeName is validated transitively via getThemeFolder which calls
    // requireSafeFileName; no need to re-validate here.
    File themeFolder = getThemeFolder(themeName);
    ThemeFileFilter filter = new ThemeFileFilter(new String[] {THEME_CSS_EXTENSION});
    File[] cssFiles = themeFolder.listFiles(filter);
    if (cssFiles != null && cssFiles.length == 1) {
      return cssFiles[0];
    }

    // themeName validated via getThemeFolder → safeThemeFolder / requireSafeFileName
    File namedCssFile =
        new File(themeFolder, themeName + THEME_CSS_EXTENSION); // codeql[java/path-injection]
    if (namedCssFile.exists()) { // codeql[java/path-injection]
      return namedCssFile;
    }

    if (cssFiles != null && cssFiles.length > 0) {
      Arrays.sort(cssFiles);
      return cssFiles[0];
    }

    String msg = "Cannot find CSS file for theme: \"" + themeName + "\".";
    log.warn(msg);
    throw new PSThemeNotFoundException(msg);
  }

  /*
   * //see base interface method for details
   */
  public PSTheme load(String name)
      throws DataServiceLoadException, DataServiceNotFoundException, PSValidationException {
    PSPathInjectionGuard.requireSafeFileName(name);
    PSTheme themeCSS = new PSTheme();
    themeCSS.setTheme(name);

    // if the css file cannot be found, the PSThemeNotFoundException is thrown
    PSThemeSummary sum = find(name);
    File cssFile = getCssFile(sum.getName());

    String css;
    try {
      css = FileUtils.readFileToString(cssFile, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new DataServiceLoadException("Failed to load theme: " + name, e);
    }

    themeCSS.setCSS(css);

    return themeCSS;
  }

  /**
   * The filter used to look for the thumb image or CSS files for a given theme.
   *
   * @author YuBingChen
   */
  private class ThemeFileFilter implements FilenameFilter {
    private String[] validExtensions;

    /**
     * Creates an instance of the theme name filter.
     *
     * @param validExtensions the valid file extensions for the filter, it is either {@link
     *     #THEME_CSS_EXTENSION} or {@link #THEME_THUMB_EXTENSIONS}.
     */
    public ThemeFileFilter(String[] validExtensions) {
      notNull(validExtensions);
      notEmpty(validExtensions);

      this.validExtensions = validExtensions;
    }

    /*
     * //see base interface method for details
     */
    public boolean accept(File dir, String nameAndExtension) {
      for (String extension : validExtensions) {
        if (nameAndExtension.endsWith(extension)) return true;
      }

      return false;
    }
  }

  /**
   * Gets the URL of the thumb image of the given theme. The image file is the 1st file find under
   * the theme directory and the file extension must be one of the {@link #THEME_THUMB_EXTENSIONS}.
   *
   * @param themesRoot the root of all themes, assumed not <code>null</code>.
   * @param themeName the name of the theme, not blank.
   * @return the URL of the thumb image, may be <code>null</code> if the thumb image does not exist
   *     for the specified theme.
   */
  private String getThumbUrl(File themesRoot, String themeName) {
    PSPathInjectionGuard.requireSafeFileName(themeName);
    String imgDirPath = File.separator + themeName;
    File imgDir = safeThemeFolder(themesRoot, themeName);
    if (!imgDir.exists()) return null; // codeql[java/path-injection]

    ThemeFileFilter filter = new ThemeFileFilter(THEME_THUMB_EXTENSIONS);
    File[] imgs = imgDir.listFiles(filter);
    if (imgs != null) {
      if (imgs.length > 0) {
        File imgFile = imgs[0];
        return getThemesRootRelativeUrl() + imgDirPath + "/" + imgFile.getName();
      }
    }
    log.debug("Cannot find thumbnail image for theme '{}'", themeName);

    return null;
  }

  @Override
  public PSThemeSummary find(String id)
      throws DataServiceLoadException, DataServiceNotFoundException, PSValidationException {
    rejectIfNull("find", "id", id);

    File themeFolder = getThemeFolder(id);
    PSThemeSummary sum = new PSThemeSummary();
    loadThemeSummary(themeFolder, sum);
    return sum;
  }

  public PSThemeSummary create(String newTheme, String existingTheme)
      throws DataServiceLoadException, DataServiceNotFoundException, DataServiceSaveException {
    notEmpty(newTheme);
    notEmpty(existingTheme);
    // CWE-22/CWE-23: segment-check both names before any File construction under themes root
    PSPathInjectionGuard.requireSafeFileName(newTheme);
    PSPathInjectionGuard.requireSafeFileName(existingTheme);
    // A create must never merge into an existing theme folder: copyDirectory
    // would overwrite the existing theme's files. Match case-insensitively so
    // a name differing only by case cannot collide on Windows/macOS volumes
    // (issue #9822 review).
    rejectExistingThemeName(newTheme);

    // get the existing theme directory
    File existingThemeFolder = getThemeFolder(existingTheme);

    // get the new theme directory (requireUnderBase / safeThemeFolder — not raw new File)
    File newThemeFolder = safeThemeFolder(getThemesRoot(), newTheme);

    try {
      // create the new theme directory and copy the theme
      FileUtils.copyDirectory(
          existingThemeFolder, newThemeFolder, false); // codeql[java/path-injection]

      // A re-created theme must never inherit region CSS cached for a previous
      // folder of the same name (issue #9822 review).
      clearThemeSessionStateAndCache(newTheme);
      return find(newTheme);
    } catch (IOException | PSValidationException e) {
      throw new DataServiceSaveException("Could not create theme : " + newTheme, e);
    }
  }

  /**
   * Rejects a create whose target name already exists under the themes root, matching
   * case-insensitively so names that collide on case-insensitive filesystems are refused on every
   * platform. The theme directory is never created or modified when this throws.
   *
   * @param themeName the validated single-segment theme name, not blank
   * @throws DataServiceSaveException when a theme with an equivalent name already exists
   */
  private void rejectExistingThemeName(String themeName) throws DataServiceSaveException {
    File root = getThemesRoot();
    File[] children = root.isDirectory() ? root.listFiles() : null;
    if (children == null) {
      return;
    }
    for (File child : children) {
      if (child.isDirectory() && child.getName().equalsIgnoreCase(themeName)) {
        throw new DataServiceSaveException("Theme already exists: " + themeName);
      }
    }
  }

  /* (non-Javadoc)
   * @see com.percussion.theme.service.IPSThemeService#createFromDefault(java.lang.String)
   */
  public PSThemeSummary createFromDefault(String newTheme)
      throws DataServiceLoadException, DataServiceNotFoundException, DataServiceSaveException {
    notEmpty(newTheme);
    // CWE-22/CWE-23: segment-check at the entry point, mirroring create()/delete()
    // (alert #2166; previously validation happened only transitively via
    // getNewThemeFolder after the default-theme root was resolved)
    PSPathInjectionGuard.requireSafeFileName(newTheme);

    // get the existing theme directory
    File existingThemeFolder = getOriginalThemeFolder();

    // get the new theme directory
    File newThemeFolder = getNewThemeFolder(newTheme);

    try {
      // create the new theme directory and copy the theme
      FileUtils.copyDirectory(
          existingThemeFolder, newThemeFolder, false); // codeql[java/path-injection]

      // A re-created theme must never inherit region CSS cached for a previous
      // folder of the same (possibly suffixed) name (issue #9822 review).
      clearThemeSessionStateAndCache(newThemeFolder.getName());
      return find(newThemeFolder.getName());
    } catch (IOException | PSValidationException e) {
      throw new DataServiceSaveException("Could not create theme : " + newTheme, e);
    }
  }

  public void delete(String theme) throws DataServiceNotFoundException, DataServiceDeleteException {
    notEmpty(theme);
    PSPathInjectionGuard.requireSafeFileName(theme);

    // check if the theme folder exists or not
    File themeFolder = null;

    try {
      // get the theme directory
      themeFolder = getThemeFolder(theme);
    } catch (PSThemeNotFoundException e) {
      /*
       * This means that the folder does not exist. So we can silently
       * ignore this exception and return. Issue CM-276
       */
      clearThemeSessionStateAndCache(theme);
      return;
    }

    try {
      // At this point we can be sure that the folder exists, so we can delete it
      FileUtils.deleteDirectory(themeFolder); // codeql[java/path-injection]
    } catch (IOException e) {
      throw new DataServiceDeleteException("Could not delete theme : " + theme, e);
    }
    // Drop the session's cached region CSS copy and any rename/deletion
    // session state for the deleted theme: a theme later re-created under the
    // same name must never read or merge the previous folder's cached rules
    // (issue #9822 review).
    clearThemeSessionStateAndCache(theme);
  }

  /**
   * Drops the current session's region-CSS cache copy and rename/deletion session state for one
   * theme name. Called when a theme is deleted or created so a theme re-created under the same
   * name can never load or merge region CSS cached for the previous folder (issue #9822 review).
   *
   * @param theme the validated single-segment theme name, not blank
   */
  private void clearThemeSessionStateAndCache(String theme) {
    synchronized (regionCssLock(theme)) {
      removeSessionState(renameSessionThemeKey(theme));
      File tempRoot = new File(getThemesTempRootDirectory());
      if (!tempRoot.exists() || !tempRoot.isDirectory()) {
        return;
      }
      File themeCacheDir =
          PSPathInjectionGuard.requireUnderBase(
              tempRoot, Path.of(safeSessionSegment(getCurrentSessionId()), theme).toString());
      if (themeCacheDir.exists()) { // codeql[java/path-injection]
        FileUtils.deleteQuietly(themeCacheDir); // codeql[java/path-injection]
      }
    }
  }

  public String getThemeRootUrl(String themeName) {
    notEmpty(themeName);

    return getThemesRootRelativeUrl() + "/" + themeName;
  }

  public String getThemeRootDirectory(String themeName) {
    notEmpty(themeName);

    // Genuine filesystem directory (unlike getThemeRootUrl above): resolve with
    // NIO Path so Windows gets '\' and a trailing separator on the configured
    // root never doubles — see issue #9412 adjudication.
    return Path.of(getThemesRootDirectory()).resolve(themeName).toString();
  }

  public PSRegionCSS getRegionCSS(
      String theme, String templatename, String outerregion, String region)
      throws PSThemeNotFoundException {
    synchronized (regionCssLock(theme)) {
      File cssFile = getCachedRegionCSSFile(theme, false);
      PSRegionCSS regionCSS =
          cssFileService.findRegionCSS(outerregion, region, cssFile.getAbsolutePath());
      if (regionCSS == null) return new PSRegionCSS();

      return regionCSS;
    }
  }

  public void saveRegionCSS(String theme, String templatename, PSRegionCSS regionCSS)
      throws PSThemeNotFoundException {
    log.debug(
        "save region CSS: " + regionCSS.getOuterRegionName() + ", " + regionCSS.getRegionName());
    synchronized (regionCssLock(theme)) {
      touchSessionState(renameSessionThemeKey(theme));
      File cssFile = getCachedRegionCSSFile(theme, false);
      cssFileService.save(regionCSS, cssFile.getAbsolutePath());
      for (var owner :
          resolveActiveDeletionOwners(
              theme, templatename, regionCSS.getOuterRegionName())) {
        var activeDeletions = activeDeletionKeys.get(activeDeletionKey(theme, owner));
        if (activeDeletions != null) {
          activeDeletions.remove(
              themeRuleKey(regionCSS.getOuterRegionName(), regionCSS.getRegionName()));
        }
      }
    }
  }

  public void deleteRegionCSS(String theme, String templatename, String outerregion, String region)
      throws PSThemeNotFoundException {
    log.debug("delete region CSS:{} , {}", outerregion, region);
    synchronized (regionCssLock(theme)) {
      var sessionThemeKey = renameSessionThemeKey(theme);
      touchSessionState(sessionThemeKey);
      File cssFile = getCachedRegionCSSFile(theme, false);
      cssFileService.delete(outerregion, region, cssFile.getAbsolutePath());
      var ruleKey = themeRuleKey(outerregion, region);
      for (var owner : resolveActiveDeletionOwners(theme, templatename, outerregion)) {
        activeDeletionKeys
            .computeIfAbsent(activeDeletionKey(theme, owner), key -> new HashSet<>())
            .add(ruleKey);
      }
      var consumed = consumedDeletionKeys.get(sessionThemeKey);
      if (consumed != null) {
        consumed.remove(ruleKey);
      }
    }
  }

  public void mergeRegionCSS(String theme, String templateId, PSRegionCssList deletedRegions)
      throws PSDataServiceException {
    log.debug("merge region CSS: {} {} ", theme, templateId);
    synchronized (regionCssLock(theme)) {
      var sessionThemeKey = renameSessionThemeKey(theme);
      touchSessionState(sessionThemeKey);
      File tempFile = getCachedRegionCSSFile(theme, false);
      File cssFile = getRegionCssFile(theme);
      var activeDeletionPrefix = sessionThemeKey + "\u0000";
      var hasActiveDeletions =
          activeDeletionKeys.keySet().stream().anyMatch(key -> key.startsWith(activeDeletionPrefix));
      PSTemplate template = null;
      if (templateService != null && hasActiveDeletions) {
        try {
          template = templateService.load(templateId);
        } catch (RuntimeException e) {
          log.debug(
              "Could not load template {} for region CSS merge: {}", templateId, e.getMessage());
        }
      }
      var templateOwner =
          template != null && !isBlank(template.getName()) ? template.getName() : templateId;
      if (templateService != null) {
        // this is in server environment; skip the lossy model reserialization when the cache
        // already matches the persisted theme CSS after a lossless rename migration
        if (!cssFileService.hasSameContent(
            tempFile.getAbsolutePath(), cssFile.getAbsolutePath())) {
          if (template == null) {
            template = templateService.load(templateId);
          }
          cssFileService.mergeFile(
              template.getRegionTree(), tempFile.getAbsolutePath(), cssFile.getAbsolutePath());
        }
      } else {
        // this is in unit test environment
        cssFileService.copyFile(tempFile.getAbsolutePath(), cssFile.getAbsolutePath());
      }
      var templateKey = renameSessionTemplateKey(theme, templateId);
      var pending = composedPendingRename(templateKey);
      var consumed = consumedDeletionKeys.computeIfAbsent(sessionThemeKey, key -> new HashSet<>());
      var newlyConsumed = new HashSet<String>();
      var activeKeys = activeDeletionKeyCandidates(theme, templateId, templateOwner);
      var activeDeletions =
          effectiveDeletedRegions(
              activeKeys, allowedOuterIds(template, pending), deletedRegions);
      remapAndDeleteMergedRegions(
          activeDeletions,
          pending,
          consumed,
          newlyConsumed,
          tempFile,
          cssFile);
      consumed.addAll(newlyConsumed);
      for (var activeKey : activeKeys) {
        var active = activeDeletionKeys.get(activeKey);
        if (active != null) {
          active.removeAll(activeDeletions.freshRuleKeys());
        }
      }
      pendingRenameFrames.remove(templateKey);
    }
  }

  private record ActiveDeletions(
      List<PSRegionCSS> regions, Set<String> freshRuleKeys, boolean trackedByServer) {}

  private Set<String> allowedOuterIds(PSTemplate template, PendingRegionRename pending) {
    if (template == null) {
      return null;
    }
    var scope = templateOuterScope(template);
    if (scope.isEmpty()) {
      return null;
    }
    var allowed = new HashSet<>(scope);
    if (pending != null && pending.renames() != null && !pending.renames().isEmpty()) {
      for (var outer : new HashSet<>(allowed)) {
        allowed.add(pending.renames().getOrDefault(outer, outer));
      }
    }
    return allowed;
  }

  private Set<String> resolveActiveDeletionOwners(
      String theme, String templateNameOrId, String outerRegion) {
    if (templateService == null || isBlank(templateNameOrId)) {
      return Set.of(templateNameOrId == null ? "" : templateNameOrId);
    }
    try {
      var summaries = templateService.findAllUserTemplates();
      if (summaries == null) {
        return Set.of(templateNameOrId);
      }
      var candidateIds = new HashSet<String>();
      var directIdMatches = new HashSet<String>();
      for (var summary : summaries) {
        if (summary == null || summary.getId() == null) {
          continue;
        }
        var idMatch = templateNameOrId.equals(summary.getId());
        if (idMatch || templateNameOrId.equals(summary.getName())) {
          candidateIds.add(summary.getId());
          if (idMatch) {
            directIdMatches.add(summary.getId());
          }
        }
      }
      var matchingIds = new HashSet<String>();
      for (var id : candidateIds) {
        var candidate = templateService.load(id);
        if (candidate == null || !theme.equals(candidate.getTheme())) {
          continue;
        }
        if (!directIdMatches.contains(id)
            && !isBlank(outerRegion)
            && !templateOuterScope(candidate).contains(outerRegion)) {
          continue;
        }
        matchingIds.add(id);
      }
      if (!matchingIds.isEmpty()) {
        return matchingIds;
      }
    } catch (Exception e) {
      log.debug(
          "Could not resolve template id for '{}' in theme '{}': {}",
          templateNameOrId,
          theme,
          e.getMessage());
    }
    return Set.of(templateNameOrId);
  }

  private static Set<String> templateOuterScope(PSTemplate template) {
    var scope = new HashSet<String>();
    if (template == null
        || template.getRegionTree() == null
        || template.getRegionTree().getRootRegion() == null
        || template.getRegionTree().getRootRegion().getChildren() == null) {
      return scope;
    }
    for (var child : template.getRegionTree().getRootRegion().getChildren()) {
      if (child instanceof com.percussion.pagemanagement.data.PSRegion region
          && !isBlank(region.getRegionId())) {
        scope.add(region.getRegionId());
      }
    }
    return scope;
  }

  private List<String> activeDeletionKeyCandidates(
      String theme, String templateId, String templateOwner) {
    var keys = new ArrayList<String>();
    keys.add(activeDeletionKey(theme, templateId));
    if (templateOwner != null && !templateOwner.equals(templateId)) {
      keys.add(activeDeletionKey(theme, templateOwner));
    }
    return keys;
  }

  private ActiveDeletions effectiveDeletedRegions(
      List<String> activeKeys, Set<String> allowedOuterIds, PSRegionCssList deletedRegions) {
    var effective = new ArrayList<PSRegionCSS>();
    var freshRuleKeys = new HashSet<String>();
    var foundActive = false;
    for (var activeKey : activeKeys) {
      var active = activeDeletionKeys.get(activeKey);
      if (active == null) {
        continue;
      }
      foundActive = true;
      for (var key : active) {
        var separator = key.indexOf('\u0000');
        if (separator <= 0 || separator + 1 >= key.length()) {
          continue;
        }
        var outer = key.substring(0, separator);
        if (allowedOuterIds != null && !allowedOuterIds.contains(outer)) {
          continue;
        }
        effective.add(new PSRegionCSS(outer, key.substring(separator + 1)));
        freshRuleKeys.add(key);
      }
    }
    if (foundActive) {
      return new ActiveDeletions(effective, freshRuleKeys, true);
    }
    return new ActiveDeletions(
        deletedRegions == null ? null : deletedRegions.getRegions(), Set.of(), false);
  }

  private record PendingRenameFrame(
      Map<String, String> renames, Set<String> explicitTargetKeys) {}

  private record PendingRegionRename(
      Map<String, String> renames, Set<String> explicitTargetKeys) {}

  private PendingRegionRename composedPendingRename(String key) {
    var frames = pendingRenameFrames.get(key);
    if (frames == null || frames.isEmpty()) {
      return null;
    }
    PendingRegionRename composed = null;
    for (var frame : frames) {
      composed = composePendingRename(composed, frame);
    }
    return composed;
  }

  private static PendingRegionRename composePendingRename(
      PendingRegionRename previous, PendingRenameFrame frame) {
    if (previous == null) {
      return new PendingRegionRename(frame.renames(), frame.explicitTargetKeys());
    }
    var composedRenames = new LinkedHashMap<String, String>();
    for (var entry : previous.renames().entrySet()) {
      var intermediate = entry.getValue();
      composedRenames.put(entry.getKey(), frame.renames().getOrDefault(intermediate, intermediate));
    }
    for (var entry : frame.renames().entrySet()) {
      composedRenames.putIfAbsent(entry.getKey(), entry.getValue());
    }
    var composedExplicit = new HashSet<String>();
    for (var explicitKey : previous.explicitTargetKeys()) {
      composedExplicit.add(mapRuleKeyThroughRenames(explicitKey, frame.renames()));
    }
    composedExplicit.addAll(frame.explicitTargetKeys());
    return new PendingRegionRename(composedRenames, composedExplicit);
  }

  private static String mapRuleKeyThroughRenames(
      String ruleKey, Map<String, String> renames) {
    var separator = ruleKey.indexOf('\u0000');
    if (separator < 0) {
      return ruleKey;
    }
    var outer = ruleKey.substring(0, separator);
    var region = ruleKey.substring(separator + 1);
    return themeRuleKey(
        renames.getOrDefault(outer, outer), renames.getOrDefault(region, region));
  }

  /**
   * The legacy editor's deleted-region list is authoritative, and pending deletions may still name
   * a region id that this save renamed: translate the deleted ids through the rename map recorded
   * by the migration, then remove both the original and migrated pairs from the temp cache and the
   * persisted theme CSS so explicitly cleared styling can never be resurrected by a migrated cache
   * rule. An explicitly edited target rule present in the cache before migration wins over a stale
   * old-id deletion entry.
   */
  private void remapAndDeleteMergedRegions(
      ActiveDeletions activeDeletions,
      PendingRegionRename pending,
      Set<String> consumedDeletionKeys,
      Set<String> newlyConsumed,
      File tempFile,
      File cssFile)
      throws PSThemeNotFoundException {
    var deletedRegions = activeDeletions.regions();
    if (deletedRegions == null) {
      return;
    }
    var freshRuleKeys = activeDeletions.freshRuleKeys();
    var renames = pending == null ? Map.<String, String>of() : pending.renames();
    var explicitTargets = pending == null ? Set.<String>of() : pending.explicitTargetKeys();
    var seenInRequest = new HashSet<String>();
    for (var deletedRegion : deletedRegions) {
      if (deletedRegion == null) {
        continue;
      }
      var outer = deletedRegion.getOuterRegionName();
      var region = deletedRegion.getRegionName();
      if (isBlank(outer) || isBlank(region)) {
        continue;
      }
      var deletionKey = themeRuleKey(outer, region);
      if (consumedDeletionKeys.contains(deletionKey) || !seenInRequest.add(deletionKey)) {
        // Stale deletion entry resubmitted by the legacy editor after an earlier merge.
        continue;
      }
      var fresh = freshRuleKeys.contains(deletionKey);
      if (fresh || !explicitTargets.contains(deletionKey)) {
        deleteMergedRegionPair(outer, region, tempFile, cssFile);
      }
      if (!renames.isEmpty()) {
        var mappedOuter = renames.getOrDefault(outer, outer);
        var mappedRegion = renames.getOrDefault(region, region);
        var mappedKey = themeRuleKey(mappedOuter, mappedRegion);
        if ((!mappedOuter.equals(outer) || !mappedRegion.equals(region))
            && (!explicitTargets.contains(mappedKey) || freshRuleKeys.contains(mappedKey))) {
          deleteMergedRegionPair(mappedOuter, mappedRegion, tempFile, cssFile);
        }
      }
      newlyConsumed.add(deletionKey);
    }
  }

  private void deleteMergedRegionPair(
      String outer, String region, File tempFile, File cssFile) throws PSThemeNotFoundException {
    cssFileService.delete(outer, region, tempFile.getAbsolutePath());
    cssFileService.delete(outer, region, cssFile.getAbsolutePath());
  }

  private Set<String> explicitCachedTargetKeys(PSRegionCSSMigration migration) {
    var content = migration.getCachedOriginalContent();
    var renames = migration.getRenames();
    if (content == null
        || content.isBlank()
        || renames == null
        || renames.isEmpty()) {
      return Set.of();
    }
    var rulesByFinalKey = new HashMap<String, List<CachedRuleProjection>>();
    try {
      for (var rule : cssFileService.parseRules(content)) {
        var oldOuter = rule.getOuterRegionName();
        var oldRegion = rule.getRegionName();
        var newOuter = renames.getOrDefault(oldOuter, oldOuter);
        var newRegion = renames.getOrDefault(oldRegion, oldRegion);
        var finalKey = themeRuleKey(newOuter, newRegion);
        var matches = 0;
        if (oldOuter.equals(newOuter)) {
          matches++;
        }
        if (oldRegion.equals(newRegion)) {
          matches++;
        }
        rulesByFinalKey
            .computeIfAbsent(finalKey, key -> new ArrayList<>())
            .add(new CachedRuleProjection(themeRuleKey(oldOuter, oldRegion), matches));
      }
    } catch (PSThemeNotFoundException e) {
      log.debug("Could not inspect cached region CSS for explicit target rules: {}", e.getMessage());
      return Set.of();
    }
    var explicitKeys = new HashSet<String>();
    for (var entry : rulesByFinalKey.entrySet()) {
      var finalKey = entry.getKey();
      var projections = entry.getValue();
      var hasFinalKeyRule =
          projections.stream().anyMatch(projection -> projection.oldKey().equals(finalKey));
      if (hasFinalKeyRule
          || (projections.size() > 1
              && projections.stream()
                      .mapToInt(CachedRuleProjection::matchingComponents)
                      .distinct()
                      .count()
                  > 1)) {
        explicitKeys.add(finalKey);
      }
    }
    return explicitKeys;
  }

  private record CachedRuleProjection(String oldKey, int matchingComponents) {}

  private static String themeRuleKey(String outer, String region) {
    return outer + "\u0000" + region;
  }

  private void removePendingRenameIfMatches(String theme, PSRegionCSSMigration migration) {
    var key = renameSessionTemplateKey(theme, migration.getTemplateId());
    var frames = pendingRenameFrames.get(key);
    if (frames == null) {
      return;
    }
    for (int i = frames.size() - 1; i >= 0; i--) {
      if (frames.get(i).renames().equals(migration.getRenames())) {
        frames.remove(i);
        break;
      }
    }
    if (frames.isEmpty()) {
      pendingRenameFrames.remove(key);
    }
  }

  private String renameSessionThemeKey(String theme) {
    return safeSessionSegment(getCurrentSessionId()) + "\u0000" + theme;
  }

  private String renameSessionTemplateKey(String theme, String templateId) {
    return renameSessionThemeKey(theme) + "\u0000" + (templateId == null ? "" : templateId);
  }

  private String activeDeletionKey(String theme, String templateOwner) {
    return renameSessionThemeKey(theme) + "\u0000" + (templateOwner == null ? "" : templateOwner);
  }

  /**
   * Bounds and expires cron-accumulated session state (pending renames, consumed/active deletion
   * keys) for sessions that close or expire without calling clearCacheRegionCSS. Must be called
   * under the region CSS monitor.
   */
  private void touchSessionState(String sessionThemeKey) {
    var now = System.currentTimeMillis();
    pruneExpiredSessionStates(now);
    sessionStateTouchedAt.put(sessionThemeKey, now);
    if (sessionStateTouchedAt.size() > MAX_SESSION_STATES) {
      String oldestKey = null;
      long oldest = Long.MAX_VALUE;
      for (var entry : sessionStateTouchedAt.entrySet()) {
        if (entry.getValue() < oldest) {
          oldest = entry.getValue();
          oldestKey = entry.getKey();
        }
      }
      if (oldestKey != null) {
        removeSessionState(oldestKey);
      }
    }
  }

  private void pruneExpiredSessionStates(long now) {
    var expired = new ArrayList<String>();
    for (var entry : sessionStateTouchedAt.entrySet()) {
      if (now - entry.getValue() > SESSION_STATE_TTL_MILLIS) {
        expired.add(entry.getKey());
      }
    }
    for (var key : expired) {
      removeSessionState(key);
    }
  }

  private void removeSessionState(String sessionThemeKey) {
    var prefix = sessionThemeKey + "\u0000";
    sessionStateTouchedAt.remove(sessionThemeKey);
    pendingRenameFrames.keySet().removeIf(key -> key.startsWith(prefix));
    consumedDeletionKeys.remove(sessionThemeKey);
    activeDeletionKeys.keySet().removeIf(key -> key.startsWith(prefix));
  }

  public void prepareForEditRegionCSS(String theme, String templatename)
      throws PSThemeNotFoundException {
    log.debug("prepareForEdit for '{}'", theme);
    synchronized (regionCssLock(theme)) {
      touchSessionState(renameSessionThemeKey(theme));
      getCachedRegionCSSFile(theme, true);
      // Re-preparing the cache (for example after a layout Cancel) restores the persisted rules,
      // so client-side pending deletion entries from the discarded edit are no longer active.
      for (var owner : resolveActiveDeletionOwners(theme, templatename, null)) {
        activeDeletionKeys.computeIfPresent(
            activeDeletionKey(theme, owner), (key, deletions) -> new HashSet<>());
      }
    }
  }

  public void clearCacheRegionCSS(String theme, String templatename) {
    log.debug("clearCache for '{}", theme);
    if (theme != null && !theme.isBlank()) {
      PSPathInjectionGuard.requireSafeFileName(theme);
    }
    synchronized (regionCssLock(theme)) {
      File tempRoot = new File(getThemesTempRootDirectory());
      if (!tempRoot.exists() || !tempRoot.isDirectory()) {
        return; // nothing to clear
      }
      File sessionDir =
          PSPathInjectionGuard.requireUnderBase(
              tempRoot, safeSessionSegment(getCurrentSessionId()));
      if (sessionDir.exists()) { // codeql[java/path-injection]
        FileUtils.deleteQuietly(sessionDir); // codeql[java/path-injection]
      }
      var sessionPrefix = safeSessionSegment(getCurrentSessionId()) + "\u0000";
      pendingRenameFrames.keySet().removeIf(key -> key.startsWith(sessionPrefix));
      consumedDeletionKeys.keySet().removeIf(key -> key.startsWith(sessionPrefix));
      activeDeletionKeys.keySet().removeIf(key -> key.startsWith(sessionPrefix));
      sessionStateTouchedAt.keySet().removeIf(key -> key.startsWith(sessionPrefix));
    }
  }

  @Override
  public PSRegionCSSMigration planRegionCSSRename(
      String theme,
      String templateId,
      Map<String, String> renames,
      Set<String> ambiguousRemovedIds,
      Set<String> outerRegionScope)
      throws PSDataServiceException {
    if (theme == null
        || theme.isBlank()
        || ((renames == null || renames.isEmpty())
            && (ambiguousRemovedIds == null || ambiguousRemovedIds.isEmpty()))) {
      return PSRegionCSSMigration.unchanged(theme);
    }
    synchronized (regionCssLock(theme)) {
      return planRegionCSSRenameLocked(
          theme, templateId, renames, ambiguousRemovedIds, outerRegionScope);
    }
  }

  private PSRegionCSSMigration planRegionCSSRenameLocked(
      String theme,
      String templateId,
      Map<String, String> renames,
      Set<String> ambiguousRemovedIds,
      Set<String> outerRegionScope)
      throws PSDataServiceException {
    touchSessionState(renameSessionThemeKey(theme));
    File cssFile;
    try {
      cssFile = getRegionCssFile(theme);
    } catch (PSThemeNotFoundException | IllegalArgumentException e) {
      // No theme folder to migrate (or an invalid theme name): nothing can be orphaned.
      log.debug("Skipping region CSS rename migration for theme '{}': {}", theme, e.getMessage());
      return PSRegionCSSMigration.unchanged(theme);
    }
    String persistedOriginal = readRegionCssForMigration(cssFile, theme, "persisted");
    String persistedMigrated =
        migrateRegionCssContent(
            persistedOriginal,
            renames,
            ambiguousRemovedIds,
            outerRegionScope,
            false,
            theme,
            "persisted");
    File cachedFile = getCachedRegionCssFileOrNull(theme);
    String cachedOriginal = null;
    String cachedMigrated = null;
    if (cachedFile != null) {
      cachedOriginal = readRegionCssForMigration(cachedFile, theme, "cached");
      if (cachedOriginal == null) {
        cachedFile = null;
      } else {
        cachedMigrated =
            migrateRegionCssContent(
                cachedOriginal,
                renames,
                ambiguousRemovedIds,
                expandedOuterScope(outerRegionScope, renames),
                true,
                theme,
                "cached");
      }
    }
    var persistedChanged =
        persistedOriginal != null
            && persistedMigrated != null
            && !persistedOriginal.equals(persistedMigrated);
    var cachedChanged =
        cachedOriginal != null && cachedMigrated != null && !cachedOriginal.equals(cachedMigrated);
    if (!persistedChanged && !cachedChanged) {
      return PSRegionCSSMigration.unchanged(theme);
    }
    var renameMap = renames == null ? Map.<String, String>of() : renames;
    var oldRuleKeys = new LinkedHashSet<String>();
    var newRuleKeys = new LinkedHashSet<String>();
    collectAffectedRuleKeys(
        persistedOriginal, renameMap, outerRegionScope, oldRuleKeys, newRuleKeys);
    collectAffectedRuleKeys(
        cachedOriginal,
        renameMap,
        expandedOuterScope(outerRegionScope, renameMap),
        oldRuleKeys,
        newRuleKeys);
    PSRegionCSSMigration plan =
        cachedFile != null
            ? PSRegionCSSMigration.changedWithCached(
                theme,
                templateId,
                persistedOriginal,
                persistedMigrated,
                cachedOriginal,
                cachedMigrated,
                renameMap)
            : PSRegionCSSMigration.changed(
                theme, templateId, persistedOriginal, persistedMigrated, renameMap);
    return plan.withAffectedRuleKeys(oldRuleKeys, newRuleKeys);
  }

  private void collectAffectedRuleKeys(
      String content,
      Map<String, String> renames,
      Set<String> outerRegionScope,
      Set<String> oldRuleKeys,
      Set<String> newRuleKeys)
      throws PSDataServiceException {
    if (content == null || content.isBlank() || renames == null || renames.isEmpty()) {
      return;
    }
    try {
      for (var rule : cssFileService.parseRules(content)) {
        var oldOuter = rule.getOuterRegionName();
        var oldRegion = rule.getRegionName();
        if (outerRegionScope != null && !outerRegionScope.contains(oldOuter)) {
          continue;
        }
        if (!renames.containsKey(oldOuter) && !renames.containsKey(oldRegion)) {
          continue;
        }
        oldRuleKeys.add(themeRuleKey(oldOuter, oldRegion));
        newRuleKeys.add(
            themeRuleKey(
                renames.getOrDefault(oldOuter, oldOuter),
                renames.getOrDefault(oldRegion, oldRegion)));
      }
    } catch (PSThemeNotFoundException e) {
      throw new DataServiceSaveException(
          "Failed to parse region CSS while collecting affected selector keys", e);
    }
  }

  private static Set<String> expandedOuterScope(
      Set<String> outerScope, Map<String, String> renames) {
    if (outerScope == null || outerScope.isEmpty() || renames == null || renames.isEmpty()) {
      return outerScope;
    }
    var scope = new LinkedHashSet<>(outerScope);
    for (var outer : outerScope) {
      scope.add(renames.getOrDefault(outer, outer));
    }
    return scope;
  }

  private String readRegionCssForMigration(File cssFile, String theme, String scope)
      throws PSDataServiceException {
    try {
      return cssFileService.getContentFromFile(cssFile.getAbsolutePath());
    } catch (PSThemeNotFoundException e) {
      throw new DataServiceSaveException(
          "Failed to read "
              + scope
              + " region CSS for theme '"
              + theme
              + "' while migrating renamed regions",
          e);
    }
  }

  private String migrateRegionCssContent(
      String content,
      Map<String, String> renames,
      Set<String> ambiguousRemovedIds,
      Set<String> outerRegionScope,
      boolean reconcileExistingTarget,
      String theme,
      String scope)
      throws PSDataServiceException {
    if (content == null) {
      return null;
    }
    try {
      return cssFileService.rewriteContentForRename(
          content, renames, ambiguousRemovedIds, outerRegionScope, reconcileExistingTarget);
    } catch (PSRegionCSSFileService.RegionRenameException e) {
      throw new DataServiceSaveException(
          "Cannot migrate theme '"
              + theme
              + "' "
              + scope
              + " region CSS for template region rename: "
              + e.getMessage(),
          e);
    } catch (PSThemeNotFoundException e) {
      throw new DataServiceSaveException(
          "Failed to parse theme '"
              + theme
              + "' "
              + scope
              + " region CSS while migrating renamed regions",
          e);
    }
  }

  private File getCachedRegionCssFileOrNull(String theme) {
    var tempRoot = getThemesTempRootDirectory();
    if (tempRoot == null || tempRoot.isBlank()) {
      return null;
    }
    try {
      File cached = getCachedRegionCSSFileOnly(theme);
      return cached.exists() ? cached : null;
    } catch (IllegalArgumentException e) {
      log.debug("Skipping cached region CSS migration for theme '{}': {}", theme, e.getMessage());
      return null;
    }
  }

  @Override
  public void applyRegionCSSRename(PSRegionCSSMigration migration) throws PSDataServiceException {
    if (migration == null || !migration.isChanged()) {
      return;
    }
    synchronized (regionCssLock(migration.getTheme())) {
      applyRegionCSSRenameLocked(migration);
    }
  }

  private void applyRegionCSSRenameLocked(PSRegionCSSMigration migration)
      throws PSDataServiceException {
    var theme = migration.getTheme();
    touchSessionState(renameSessionThemeKey(theme));
    var persistedAttempted = false;
    var cachedAttempted = false;
    try {
      if (migration.isPersistedChanged()) {
        File cssFile = requireRegionCssFile(theme);
        verifyRegionCssUnchanged(cssFile, migration.getOriginalContent(), theme, "persisted");
        persistedAttempted = true;
        writeRegionCssForMigration(cssFile, migration.getMigratedContent(), theme, "persisted");
        log.info(
            "Migrated persisted region CSS for theme '{}' after template region rename", theme);
      }
      if (migration.isCachedChanged()) {
        File cachedFile = requireCachedRegionCssFile(theme);
        verifyRegionCssUnchanged(cachedFile, migration.getCachedOriginalContent(), theme, "cached");
        cachedAttempted = true;
        writeRegionCssForMigration(
            cachedFile, migration.getCachedMigratedContent(), theme, "cached");
        log.info("Migrated cached region CSS for theme '{}' after template region rename", theme);
      }
      if (migration.hasCachedContent() && !migration.getRenames().isEmpty()) {
        pendingRenameFrames
            .computeIfAbsent(
                renameSessionTemplateKey(theme, migration.getTemplateId()),
                key -> new ArrayList<>())
            .add(
                new PendingRenameFrame(
                    new LinkedHashMap<>(migration.getRenames()),
                    explicitCachedTargetKeys(migration)));
      }
    } catch (PSDataServiceException | RuntimeException e) {
      restoreAttemptedSides(migration, persistedAttempted, cachedAttempted);
      throw e;
    }
  }

  /**
   * Rolls back only the region CSS sides this apply invocation attempted to write (including a
   * file left partially written by a failed write), without touching a migration another save may
   * own.
   */
  private void restoreAttemptedSides(
      PSRegionCSSMigration migration, boolean persistedAttempted, boolean cachedAttempted) {
    var theme = migration.getTheme();
    if (persistedAttempted) {
      try {
        File cssFile = requireRegionCssFile(theme);
        cssFileService.writeContent(cssFile.getAbsolutePath(), migration.getOriginalContent());
      } catch (PSDataServiceException e) {
        log.error(
            "Failed to roll back partially applied persisted region CSS for theme '{}': {}",
            theme,
            e.getMessage());
      }
    }
    if (cachedAttempted) {
      try {
        File cachedFile = requireCachedRegionCssFile(theme);
        cssFileService.writeContent(
            cachedFile.getAbsolutePath(), migration.getCachedOriginalContent());
      } catch (PSDataServiceException e) {
        log.error(
            "Failed to roll back partially applied cached region CSS for theme '{}': {}",
            theme,
            e.getMessage());
      }
    }
  }

  @Override
  public void restoreRegionCSS(PSRegionCSSMigration migration) throws PSDataServiceException {
    if (migration == null || !migration.isChanged()) {
      return;
    }
    synchronized (regionCssLock(migration.getTheme())) {
      restoreRegionCSSLocked(migration);
    }
  }

  private void restoreRegionCSSLocked(PSRegionCSSMigration migration)
      throws PSDataServiceException {
    var theme = migration.getTheme();
    touchSessionState(renameSessionThemeKey(theme));
    removePendingRenameIfMatches(theme, migration);
    DataServiceSaveException failure = null;
    if (migration.isPersistedChanged()) {
      try {
        File cssFile = requireRegionCssFile(theme);
        verifyRegionCssUnchanged(
            cssFile, migration.getMigratedContent(), theme, "persisted");
        writeRegionCssForMigration(cssFile, migration.getOriginalContent(), theme, "persisted");
        log.info("Restored persisted region CSS for theme '{}' after rename rollback", theme);
      } catch (DataServiceSaveException e) {
        failure = e;
        log.error("Could not restore persisted region CSS for theme '{}': {}", theme, e.getMessage());
      }
    }
    if (migration.isCachedChanged()) {
      try {
        File cachedFile = requireCachedRegionCssFile(theme);
        verifyRegionCssUnchanged(
            cachedFile, migration.getCachedMigratedContent(), theme, "cached");
        writeRegionCssForMigration(
            cachedFile, migration.getCachedOriginalContent(), theme, "cached");
        log.info("Restored cached region CSS for theme '{}' after rename rollback", theme);
      } catch (DataServiceSaveException e) {
        if (failure == null) {
          failure = e;
        }
        log.error("Could not restore cached region CSS for theme '{}': {}", theme, e.getMessage());
      }
    }
    if (failure != null) {
      throw failure;
    }
  }

  /**
   * Conflict check before writing a migration or restoring a snapshot: the file must still contain
   * exactly the content the plan expected (its original content for apply, or its migrated content
   * for restore). If another template save changed the shared theme CSS in the meantime, fail
   * instead of overwriting that newer migration.
   */
  private void verifyRegionCssUnchanged(
      File file, String expectedContent, String theme, String scope) throws PSDataServiceException {
    String current;
    try {
      current = cssFileService.getContentFromFile(file.getAbsolutePath());
    } catch (PSThemeNotFoundException e) {
      throw new DataServiceSaveException(
          "Failed to read "
              + scope
              + " region CSS for theme '"
              + theme
              + "' before writing the rename migration",
          e);
    }
    if (!java.util.Objects.equals(current, expectedContent)) {
      throw new DataServiceSaveException(
          "Theme '"
              + theme
              + "' "
              + scope
              + " region CSS changed after the template region rename migration was planned."
              + " No CSS was overwritten; save the template again.");
    }
  }

  private void writeRegionCssForMigration(
      File file, String content, String theme, String scope) throws PSDataServiceException {
    try {
      cssFileService.writeContent(file.getAbsolutePath(), content);
    } catch (PSThemeNotFoundException e) {
      throw new DataServiceSaveException(
          "Failed to write "
              + scope
              + " region CSS for theme '"
              + theme
              + "' during template region rename",
          e);
    }
  }

  /**
   * Shared monitor serializing region CSS plan/apply/restore file access with the existing cache
   * and merge writers so overlapping template saves sharing a theme cannot both pass the snapshot
   * conflict check and then overwrite each other's migration (and cache clearing cannot race an
   * in-flight merge).
   */
  private Object regionCssLock(String theme) {
    return regionCssIoLock;
  }

  private File requireRegionCssFile(String theme) throws PSDataServiceException {
    try {
      return getRegionCssFile(theme);
    } catch (PSThemeNotFoundException | IllegalArgumentException e) {
      throw new DataServiceSaveException(
          "Cannot resolve region CSS file for theme '" + theme + "'", e);
    }
  }

  private File requireCachedRegionCssFile(String theme) throws PSDataServiceException {
    var tempRoot = getThemesTempRootDirectory();
    if (tempRoot == null || tempRoot.isBlank()) {
      throw new DataServiceSaveException(
          "Cannot resolve cached region CSS file for theme '" + theme + "': temp root unset");
    }
    try {
      return getCachedRegionCSSFileOnly(theme);
    } catch (IllegalArgumentException e) {
      throw new DataServiceSaveException(
          "Cannot resolve cached region CSS file for theme '" + theme + "'", e);
    }
  }

  @Override
  public List<PSRichTextCustomStyle> getRichTextCustomStyles() {
    return getCustomStyles();
  }

  /**
   * Builds the list of rich text custom styles by loading the properties file, optimizes it by
   * checking the lastModified date, the style file is locally cached in the service. If there is
   * any error loading the file logs the error and returns an empty list.
   *
   * @return List of PSRichTextCustomStyle never <code>null</code>, may be empty.
   */
  private List<PSRichTextCustomStyle> getCustomStyles() {
    var rtStyles = new ArrayList<PSRichTextCustomStyle>();
    if (richTextStylesFile == null) {
      try {
        richTextStylesFile =
            new File(
                getCustomStylesFolderPath()
                    + File.separator
                    + "PercRichTextCustomStyles.properties");
      } catch (IllegalArgumentException ie) {
        log.error(
            "PercRichTextCustomStyles.properties file does not exist under rx_resources\\css"
                + " folder, custom formats for rich text editors will be blank.",
            ie);
      }
    }
    // If the file doesn't exist return empty styles list
    if (richTextStylesFile == null) return rtStyles;

    // Load the file if not loaded or modified after the last load
    if (richTextStylesLastModified == null
        || richTextStylesFile.lastModified() > richTextStylesLastModified) {
      var props = new Properties();
      try (var fis = new FileInputStream(richTextStylesFile)) {
        props.load(fis);

        richTextStylesLastModified = richTextStylesFile.lastModified();
        rtStyles =
            props.entrySet().stream()
                .map(
                    prop -> {
                      var rtStyle = new PSRichTextCustomStyle();
                      rtStyle.setClassName((String) prop.getKey());
                      rtStyle.setClassLabel((String) prop.getValue());
                      return rtStyle;
                    })
                .collect(Collectors.toCollection(ArrayList::new));
        rtCustomStyles.clear();
        rtCustomStyles.addAll(rtStyles);
      } catch (FileNotFoundException e) {
        log.error(
            "PercRichTextCustomStyles.properties file does not exist under rx_resources\\css"
                + " folder, custom formats for rich text editors will be blank.",
            e);
      } catch (IOException e) {
        log.error(
            "Exception occurred while reading PercRichTextCustomStyles.properties file from"
                + " rx_resources\\css folder, custom formats for rich text editors will be blank.",
            e);
      }
    } else {
      rtStyles.addAll(rtCustomStyles);
    }
    // Java 11: Use Comparator.comparing for sorting
    rtStyles.sort(Comparator.comparing(PSRichTextCustomStyle::getClassLabel));
    return rtStyles;
  }

  public void setTemplateService(IPSTemplateService templateServce) {
    this.templateService = templateServce;
  }

  /**
   * The root of all themes.
   *
   * @return the root, never <code>null</code>.
   */
  private File getThemesRoot() {
    if (themesRoot == null) return new File(getThemesRootDirectory());

    return themesRoot;
  }

  private File getDefaultThemeRoot() {
    return new File(getDefaultThemeRootDirectory());
  }

  public String getThemesRootRelativeUrl() {
    return themesRootRelativeUrl;
  }

  @Value("/web_resources/themes")
  public void setThemesRootRelativeUrl(String themesRootRelativeUrl) {
    this.themesRootRelativeUrl = themesRootRelativeUrl;
  }

  public String getThemesRootDirectory() {
    return themesRootDirectory;
  }

  @Value("${rxdeploydir}/web_resources/themes")
  public void setThemesRootDirectory(String themesRootDirectory) {
    this.themesRootDirectory = themesRootDirectory;
  }

  public String getDefaultThemeRootDirectory() {
    return defaultThemeRootDirectory;
  }

  @Value("${rxdeploydir}/rx_resources/default_theme")
  public void setDefaultThemeRootDirectory(String defaultThemesRootDirectory) {
    this.defaultThemeRootDirectory = defaultThemesRootDirectory;
  }

  public String getThemesTempRootDirectory() {
    return themesTempRootDirector;
  }

  @Value("${rxdeploydir}/sys_resources/temp/themes")
  public void setThemesTempRootDirectory(String tempRootDir) {
    themesTempRootDirector = tempRootDir;
  }

  public String getThemesTempRootRelativeUrl() {
    return themesTempRootRelativeUrl;
  }

  @Value("/sys_resources/temp/themes")
  public void setThemesTempRootRelativeUrl(String url) {
    themesTempRootRelativeUrl = url;
  }

  public String getCustomStylesFolderPath() {
    return customStylesFolderPath;
  }

  @Value("${rxdeploydir}/rx_resources/css")
  public void setCustomStylesFolderPath(String csFolderPath) {
    this.customStylesFolderPath = csFolderPath;
  }

  private String themesRootRelativeUrl;
  private String themesRootDirectory;
  private String defaultThemeRootDirectory;
  private String themesTempRootDirector;
  private String themesTempRootRelativeUrl;
  private Long richTextStylesLastModified;
  private File richTextStylesFile;
  private List<PSRichTextCustomStyle> rtCustomStyles = new ArrayList<>();
  private String customStylesFolderPath;
  private final Object regionCssIoLock = new Object();
  private final Map<String, List<PendingRenameFrame>> pendingRenameFrames = new HashMap<>();
  private final Map<String, Set<String>> consumedDeletionKeys = new HashMap<>();
  private final Map<String, Set<String>> activeDeletionKeys = new HashMap<>();
  private final Map<String, Long> sessionStateTouchedAt = new HashMap<>();
  private static final long SESSION_STATE_TTL_MILLIS = 30L * 60L * 1000L;
  private static final int MAX_SESSION_STATES = 256;

  private PSRegionCSSFileService cssFileService = new PSRegionCSSFileService();

  /**
   * The root directory of all themes, initialized by {@link #getThemesRoot()}, never modified after
   * that.
   */
  private File themesRoot = null;

  /** Template service, expected to be set (or wired) by sprint. */
  private IPSTemplateService templateService = null;

  /** The file extension for the master CSS file of a theme. */
  private static final String THEME_CSS_EXTENSION = ".css";

  /** The set file extensions that can be used for the thumb-nail image of a theme. */
  private static final String[] THEME_THUMB_EXTENSIONS =
      new String[] {".png", ".gif", ".jpg", ".jpeg"};

  /** The relative path to the region CSS file. This is relative to current theme folder. */
  public static final String THEME_REGION_CSS_PATH = "perc/perc_region.css";

  /** Logger for this service. */
  public static final Logger log = LogManager.getLogger(PSThemeService.class);
}
