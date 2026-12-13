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
package com.percussion.webui.servlet;

import com.percussion.utils.io.PathUtils;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Serves the install {@code rx_resources} and {@code sys_resources} trees statically (#8129).
 *
 * <p>Package installs deploy files to {@code <RxDir>/rx_resources} (content-type icons,
 * widget assets, login banners) and {@code <RxDir>/sys_resources}, but the Rhythmyx webapp
 * document root contains neither tree, so the container default servlet 404s every request
 * under {@code /Rhythmyx/rx_resources/*} and {@code /Rhythmyx/sys_resources/*} — including
 * long-standing assets such as the login banner and FileIcons. {@code PSDispatcherFilter}
 * already forwards those paths into this webapp (see its {@code resourcePaths}); this
 * servlet resolves them against the install RxDir ({@code rxdeploydir} system property via
 * {@link PathUtils#getRxDir()}, the same root {@code PSServer} uses) instead of the WAR.
 *
 * <p>Security: the request path is normalized with {@link Path#normalize()} and then
 * canonicalized with {@link Path#toRealPath()} alongside the owning tree, so unnormalized
 * RxDir spellings, {@code ..} segments, and symlinks escaping the tree all fail the
 * {@code startsWith} containment check and 404; {@code NUL}, {@code \}, and {@code :} are
 * rejected outright so Windows alternate-separator and ADS spellings cannot escape;
 * directories and non-regular files 404; {@code .jsp}/{@code .jspx} are never served as
 * static source (checked against the canonical file name, so Windows trailing-dot/space
 * spellings that alias a JSP still refuse). Anonymous access matches the existing
 * {@code system-security-conf.xml} ({@code /rx_resources/*}, {@code /sys_resources/*}) and
 * CSRFGuard unprotected entries, so no security-config change is needed.
 */
public class PSRxResourcesServlet extends HttpServlet {

  private static final long serialVersionUID = 1L;

  /** Init-param overriding the install root (absolute path); tests only. */
  public static final String PARAM_RX_DIR = "rxDir";

  /** Prefix {@code PSDispatcherFilter} strips before forwarding into this webapp. */
  private static final String RHYTHMYX_PREFIX = "/Rhythmyx";

  /** Install trees this servlet owns, by first path segment. */
  private static final Set<String> ROOTS = Set.of("rx_resources", "sys_resources");

  /** Never serve server-executed page source as static bytes. */
  private static final Set<String> REFUSED_EXTENSIONS = Set.of("jsp", "jspx");

  /**
   * Deterministic content-type fallback when neither the servlet container mime map nor
   * {@link Files#probeContentType(Path)} knows the extension (keeps unit tests portable).
   */
  private static final Map<String, String> CONTENT_TYPES =
      Map.ofEntries(
          Map.entry("png", "image/png"),
          Map.entry("gif", "image/gif"),
          Map.entry("jpg", "image/jpeg"),
          Map.entry("jpeg", "image/jpeg"),
          Map.entry("ico", "image/x-icon"),
          Map.entry("svg", "image/svg+xml"),
          Map.entry("css", "text/css"),
          Map.entry("js", "application/javascript"),
          Map.entry("html", "text/html"),
          Map.entry("htm", "text/html"),
          Map.entry("txt", "text/plain"),
          Map.entry("xml", "text/xml"),
          Map.entry("xsl", "text/xml"),
          Map.entry("json", "application/json"));

  /** Default constructor for servlet container instantiation. */
  public PSRxResourcesServlet() {}

  @Override
  protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
    serve(req, resp, false);
  }

  @Override
  protected void doHead(HttpServletRequest req, HttpServletResponse resp) throws IOException {
    serve(req, resp, true);
  }

  private void serve(HttpServletRequest req, HttpServletResponse resp, boolean headOnly)
      throws IOException {
    Path file = resolve(req);
    if (file == null) {
      resp.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    long size = Files.size(file);
    long lastModified = Files.getLastModifiedTime(file).toMillis();

    resp.setDateHeader("Last-Modified", lastModified);
    resp.setHeader("Cache-Control", "public, max-age=60, must-revalidate");

    long ifModifiedSince = -1;
    try {
      ifModifiedSince = req.getDateHeader("If-Modified-Since");
    } catch (IllegalArgumentException notADate) {
      // Malformed conditional header: ignore it and send the body.
      ifModifiedSince = -1;
    }
    if (ifModifiedSince >= 0 && lastModified - ifModifiedSince < 1000) {
      resp.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
      return;
    }

    String contentType = contentType(file);
    if (contentType != null) {
      resp.setContentType(contentType);
    }
    resp.setContentLengthLong(size);

    if (!headOnly) {
      try (InputStream in = Files.newInputStream(file);
          OutputStream out = resp.getOutputStream()) {
        in.transferTo(out);
      }
    }
  }

  /**
   * Maps the request to a canonical regular file under {@code <RxDir>/rx_resources} or
   * {@code <RxDir>/sys_resources}, or {@code null} when the request must 404.
   */
  private Path resolve(HttpServletRequest req) {
    String servletPath = req.getServletPath() == null ? "" : req.getServletPath();
    String pathInfo = req.getPathInfo() == null ? "" : req.getPathInfo();
    String combined = servletPath + pathInfo;
    if (combined.startsWith(RHYTHMYX_PREFIX + "/")) {
      combined = combined.substring(RHYTHMYX_PREFIX.length());
    }
    if (!combined.startsWith("/")) {
      return null;
    }
    String[] segments = combined.substring(1).split("/", -1);
    if (segments.length < 2 || !ROOTS.contains(segments[0])) {
      return null;
    }
    String root = segments[0];
    String relative = combined.substring(root.length() + 2);
    if (relative.isEmpty()
        || relative.startsWith("/")
        || relative.indexOf('\0') >= 0
        || relative.indexOf('\\') >= 0
        || relative.indexOf(':') >= 0) {
      return null;
    }
    Path base = rxDir();
    if (base == null) {
      return null;
    }
    Path realBase;
    Path realFile;
    try {
      realBase = base.resolve(root).toRealPath();
      realFile = base.resolve(root).resolve(relative).normalize().toRealPath();
    } catch (IOException | InvalidPathException unresolved) {
      return null;
    }
    if (!realFile.startsWith(realBase) || !Files.isRegularFile(realFile)) {
      return null;
    }
    String name = realFile.getFileName().toString();
    int dot = name.lastIndexOf('.');
    if (dot >= 0 && REFUSED_EXTENSIONS.contains(name.substring(dot + 1).toLowerCase(Locale.ROOT))) {
      return null;
    }
    return realFile;
  }

  /** Install root: test init-param override, else the canonical RxDir. */
  private Path rxDir() {
    String override = getInitParameter(PARAM_RX_DIR);
    if (override != null && !override.isBlank()) {
      Path candidate = Path.of(override.trim());
      return Files.isDirectory(candidate) ? candidate : null;
    }
    try {
      java.io.File rx = PathUtils.getRxDir();
      if (rx != null) {
        return rx.toPath();
      }
    } catch (RuntimeException undetectable) {
      getServletContext().log("PSRxResourcesServlet: RxDir unavailable", undetectable);
    }
    return null;
  }

  private String contentType(Path file) {
    String name = file.getFileName().toString();
    String mapped = getServletContext().getMimeType(name);
    if (mapped != null) {
      return mapped;
    }
    try {
      String probed = Files.probeContentType(file);
      if (probed != null) {
        return probed;
      }
    } catch (IOException ignored) {
      // Fall through to the static map.
    }
    int dot = name.lastIndexOf('.');
    if (dot >= 0) {
      String known = CONTENT_TYPES.get(name.substring(dot + 1).toLowerCase(Locale.ROOT));
      if (known != null) {
        return known;
      }
    }
    return "application/octet-stream";
  }
}
