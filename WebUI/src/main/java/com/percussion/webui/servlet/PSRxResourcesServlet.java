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
import jakarta.servlet.ServletContext;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.JarURLConnection;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;

/**
 * Serves the install {@code rx_resources}, {@code sys_resources} and {@code web_resources}
 * trees statically (#8129, #9012).
 *
 * <p>Package installs deploy files to {@code <RxDir>/rx_resources} (content-type icons,
 * widget assets, login banners), {@code <RxDir>/sys_resources}, and
 * {@code <RxDir>/web_resources} (theme stylesheets, common UI bundles, widget assets), but
 * the Rhythmyx webapp document root contains none of those trees, so the container default
 * servlet 404s every request under {@code /Rhythmyx/<tree>/*}. {@code PSDispatcherFilter}
 * already forwards those paths into this webapp (see its {@code resourcePaths}); this
 * servlet resolves them against the install RxDir ({@code rxdeploydir} system property via
 * {@link PathUtils#getRxDir()}, the same root {@code PSServer} uses) instead of the WAR.
 * Theme stylesheets requested by the page-template preview (#8965) and legacy theme links
 * ({@code PSRenderLinkService.makeThemeURL}) resolve to the installed
 * {@code web_resources/themes} tree and are served as {@code text/css}.
 *
 * <p>When the install trees do not contain the requested file, the servlet falls back to
 * the webapp's own resources through {@link ServletContext#getResource(String)}. That is
 * how Servlet 3 {@code META-INF/resources} assets packaged in WEB-INF/lib JARs (for
 * example the CodeMirror npm bundle in {@code perc-common-ui-bundle}) stay reachable
 * under {@code /sys_resources} now that this servlet owns the path prefix (#8382).
 *
 * <p>Security: the request path is normalized with {@link Path#normalize()} and then
 * canonicalized with {@link Path#toRealPath()} alongside the owning tree, so unnormalized
 * RxDir spellings, {@code ..} segments, and symlinks escaping the tree all fail the
 * {@code startsWith} containment check and 404; {@code NUL}, {@code \}, and {@code :} are
 * rejected outright so Windows alternate-separator and ADS spellings cannot escape;
 * directories and non-regular files 404; {@code .jsp}/{@code .jspx} are never served as
 * static source (checked against the canonical file name for install-tree files and for
 * the webapp fallback alike, so symlink and Windows trailing-dot/space aliases of a JSP
 * still refuse). Anonymous access matches the existing
 * {@code system-security-conf.xml} ({@code /rx_resources/*}, {@code /sys_resources/*}) and
 * CSRFGuard unprotected entries; {@code web_resources} keeps the explicit {@code form}
 * authentication entry so theme files require the preview's logged-in session.
 */
public class PSRxResourcesServlet extends HttpServlet {

  private static final long serialVersionUID = 1L;

  /** Init-param overriding the install root (absolute path); tests only. */
  public static final String PARAM_RX_DIR = "rxDir";

  /** Prefix {@code PSDispatcherFilter} strips before forwarding into this webapp. */
  private static final String RHYTHMYX_PREFIX = "/Rhythmyx";

  /** Install trees this servlet owns, by first path segment. */
  private static final Set<String> ROOTS =
      Set.of("rx_resources", "sys_resources", "web_resources");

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
    Asset asset = resolve(req);
    if (asset == null) {
      resp.sendError(HttpServletResponse.SC_NOT_FOUND);
      return;
    }
    long size = asset.size();
    long lastModified = asset.lastModified();

    resp.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
    if (lastModified > 0) {
      resp.setDateHeader("Last-Modified", lastModified);
    }

    long ifModifiedSince = -1;
    try {
      ifModifiedSince = req.getDateHeader("If-Modified-Since");
    } catch (IllegalArgumentException notADate) {
      // Malformed conditional header: ignore it and send the body.
      ifModifiedSince = -1;
    }
    if (lastModified > 0 && ifModifiedSince >= 0 && lastModified - ifModifiedSince < 1000) {
      resp.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
      return;
    }

    String contentType = contentType(asset);
    if (contentType != null) {
      resp.setContentType(contentType);
    }
    if (size >= 0) {
      resp.setContentLengthLong(size);
    }

    if (!headOnly) {
      try (InputStream in = asset.open();
          OutputStream out = resp.getOutputStream()) {
        in.transferTo(out);
      }
    }
  }

  /**
   * Maps the request to an asset under {@code rx_resources} / {@code sys_resources}, or
   * {@code null} when the request must 404. The install tree wins; the webapp resource
   * path (Servlet 3 {@code META-INF/resources} in WEB-INF/lib JARs) is the fallback.
   */
  private Asset resolve(HttpServletRequest req) {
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
    Asset installed = resolveInstall(root, relative);
    return installed != null ? installed : resolveWebResource(root, relative);
  }

  /** Canonical regular file under {@code <RxDir>/<root>}, or {@code null}. */
  private Asset resolveInstall(String root, String relative) {
    Path base = rxDir();
    if (base == null) {
      return null;
    }
    Path treeBase = base.resolve(root);
    Path realBase;
    Path realFile;
    try {
      realBase = treeBase.toRealPath();
      realFile = treeBase.resolve(relative).normalize().toRealPath();
    } catch (IOException | InvalidPathException unresolved) {
      return null;
    }
    if (!realFile.startsWith(realBase) || !Files.isRegularFile(realFile)) {
      return null;
    }
    if (refusedName(realFile.getFileName().toString())) {
      return null;
    }
    return new PathAsset(realFile);
  }

  /**
   * Webapp resource under {@code /<root>/<relative>} (WAR contents and Servlet 3
   * {@code META-INF/resources} from WEB-INF/lib JARs), or {@code null}. Path segments are
   * validated before the lookup so {@code .}/{@code ..}/empty segments never reach the
   * container's path resolution.
   */
  private Asset resolveWebResource(String root, String relative) {
    String name = relative.substring(relative.lastIndexOf('/') + 1);
    if (refusedName(name)) {
      return null;
    }
    for (String segment : relative.split("/", -1)) {
      if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
        return null;
      }
    }
    ServletContext context = getServletContext();
    if (context == null) {
      return null;
    }
    try {
      URL url = context.getResource("/" + root + "/" + relative);
      return url == null ? null : webAsset(url, name);
    } catch (IOException | RuntimeException unusable) {
      return null;
    }
  }

  private static boolean refusedName(String name) {
    int dot = name.lastIndexOf('.');
    return dot >= 0
        && REFUSED_EXTENSIONS.contains(name.substring(dot + 1).toLowerCase(Locale.ROOT));
  }

  /**
   * Wraps one container resource URL as a servable asset, or returns {@code null} when it
   * is not a regular file. {@code file:} URLs are canonicalized first, so symlink and
   * Windows trailing-dot/space aliases cannot smuggle a refused ({@code .jsp}/{@code .jspx})
   * name past the check. {@code jar:} entries are validated and their {@link JarFile}
   * closed before returning, so a request never leaks a descriptor (or holds a Windows
   * lock on a WEB-INF/lib JAR).
   */
  private static Asset webAsset(URL url, String requestedName) {
    String protocol = url.getProtocol();
    if ("file".equals(protocol)) {
      try {
        Path real = Path.of(url.toURI()).toRealPath();
        if (!Files.isRegularFile(real) || refusedName(real.getFileName().toString())) {
          return null;
        }
        return new PathAsset(real);
      } catch (URISyntaxException | IOException | IllegalArgumentException unusable) {
        return null;
      }
    }
    if ("jar".equals(protocol)) {
      try {
        JarURLConnection connection = (JarURLConnection) url.openConnection();
        connection.setUseCaches(false);
        JarFile jar = connection.getJarFile();
        try {
          JarEntry entry = connection.getJarEntry();
          if (entry == null || entry.isDirectory()) {
            return null;
          }
          String entryName = entry.getName();
          String name = entryName.substring(entryName.lastIndexOf('/') + 1);
          if (refusedName(name)) {
            return null;
          }
          return new JarAsset(url, name, entry.getSize(), entry.getTime());
        } finally {
          jar.close();
        }
      } catch (IOException | RuntimeException unusable) {
        return null;
      }
    }
    String urlPath = url.getPath();
    if (urlPath.endsWith("/")
        || refusedName(urlPath.substring(urlPath.lastIndexOf('/') + 1))) {
      return null;
    }
    return new UrlAsset(url, requestedName);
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

  private String contentType(Asset asset) {
    String name = asset.name();
    String mapped = getServletContext().getMimeType(name);
    if (mapped != null) {
      return mapped;
    }
    if (asset instanceof PathAsset pathAsset) {
      try {
        String probed = Files.probeContentType(pathAsset.file());
        if (probed != null) {
          return probed;
        }
      } catch (IOException ignored) {
        // Fall through to the static map.
      }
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

  /** A servable static asset: a file in the install tree or a webapp resource. */
  private interface Asset {
    String name();

    long size() throws IOException;

    long lastModified() throws IOException;

    InputStream open() throws IOException;
  }

  /** Install-tree file (canonical, regular, inside the owning resource tree). */
  private record PathAsset(Path file) implements Asset {
    @Override
    public String name() {
      return file.getFileName().toString();
    }

    @Override
    public long size() throws IOException {
      return Files.size(file);
    }

    @Override
    public long lastModified() throws IOException {
      return Files.getLastModifiedTime(file).toMillis();
    }

    @Override
    public InputStream open() throws IOException {
      return Files.newInputStream(file);
    }
  }

  /**
   * Servlet 3 {@code META-INF/resources} JAR entry from WEB-INF/lib. Metadata is read
   * once at lookup time; {@link #open()} reopens the entry and closes its {@link JarFile}
   * when the stream closes, so no handle outlives the request.
   */
  private static final class JarAsset implements Asset {
    private final URL url;
    private final String name;
    private final long size;
    private final long lastModified;

    JarAsset(URL url, String name, long size, long lastModified) {
      this.url = url;
      this.name = name;
      this.size = size;
      this.lastModified = lastModified;
    }

    @Override
    public String name() {
      return name;
    }

    @Override
    public long size() {
      return size;
    }

    @Override
    public long lastModified() {
      return lastModified;
    }

    @Override
    public InputStream open() throws IOException {
      JarURLConnection connection = (JarURLConnection) url.openConnection();
      connection.setUseCaches(false);
      JarFile jar = connection.getJarFile();
      try {
        InputStream stream = jar.getInputStream(connection.getJarEntry());
        return new FilterInputStream(stream) {
          @Override
          public void close() throws IOException {
            try {
              super.close();
            } finally {
              jar.close();
            }
          }
        };
      } catch (IOException | RuntimeException failed) {
        try {
          jar.close();
        } catch (IOException suppressed) {
          failed.addSuppressed(suppressed);
        }
        throw failed;
      }
    }
  }

  /** Container resource without inspectable metadata (e.g. a streamed protocol). */
  private static final class UrlAsset implements Asset {
    private final URL url;
    private final String name;

    UrlAsset(URL url, String name) {
      this.url = url;
      this.name = name;
    }

    @Override
    public String name() {
      return name;
    }

    @Override
    public long size() {
      return -1;
    }

    @Override
    public long lastModified() {
      return 0;
    }

    @Override
    public InputStream open() throws IOException {
      return url.openStream();
    }
  }
}
