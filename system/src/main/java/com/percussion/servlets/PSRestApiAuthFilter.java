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

package com.percussion.servlets;

import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.utils.jspel.PSRoleUtilities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.Stream;
import org.apache.commons.io.IOUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/** Provides an authorization filter for the REST API / API Docs */
public class PSRestApiAuthFilter implements ContainerRequestFilter {

  private static final Logger log = LogManager.getLogger(PSRestApiAuthFilter.class);

  /**
   * Filter method called before a request has been dispatched to a resource.
   *
   * <p>Filters in the filter chain are ordered according to their {@code
   * jakarta.annotation.Priority} class-level annotation value. If a request filter produces a
   * response by calling {@link ContainerRequestContext#abortWith} method, the execution of the
   * (either pre-match or post-match) request filter chain is stopped and the response is passed to
   * the corresponding response filter chain (either pre-match or post-match). For example, a
   * pre-match caching filter may produce a response in this way, which would effectively skip any
   * post-match request filters as well as post-match response filters. Note however that a
   * responses produced in this manner would still be processed by the pre-match response filter
   * chain.
   *
   * @param requestContext request context.
   * @throws IOException if an I/O exception occurs.
   */
  @Override
  public void filter(ContainerRequestContext requestContext) throws IOException {

    // SCIM 2.0 provisioning (#9124) is bearer-token authenticated by the SCIM resources
    // themselves (hashed token, SCIM 401 error schema) and never carries a CMS Admin
    // session. Exempt /scim/v2/* here so provisioning clients reach the resources; the
    // Admin session check below still guards every other REST resource.
    if (isScimProvisioningPath(requestContext.getUriInfo().getPath(true))) {
      return;
    }

    String fullrolestr = PSRoleUtilities.getUserRoles();
    boolean auth =
        isAuthorized(
            fullrolestr,
            requestContext.getUriInfo().getPath(true),
            requestContext.getMethod());

    boolean allowedURLParam = false;
    allowedURLParam = isPathAllowed(requestContext);
    if (!auth || !allowedURLParam) {
      URI uri = null;
      try {
        uri = new URI("../ui/default-error.html");
      } catch (URISyntaxException e) {
        log.error("Unable to set the default error URI: {}", PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
      log.debug("Not allowing API access for user with Roles: {}", fullrolestr);
      Response.ResponseBuilder st = Response.status(Response.Status.NOT_FOUND);
      if (uri != null) {
        st.location(uri);
        st.contentLocation(uri);
        st.entity(get404Content(uri));
      }
      st.type(MediaType.TEXT_HTML_TYPE);

      requestContext.abortWith(st.build());
    }
  }

  /**
   * Whether the (server-relative, decoded) request path targets the SCIM 2.0 provisioning
   * endpoints. Package-visible for unit testing.
   *
   * <p>Matching is case-sensitive so it cannot diverge from {@link
   * PSSecurityFilter#isScimProvisioningRequest(String)} or from the case-sensitive JAX-RS resource
   * paths ({@code @Path("/scim/v2/Users")}, {@code @Path("/scim/v2/Groups")}, issue #9149).
   *
   * @param path JAX-RS path relative to the server address, may be {@code null}
   * @return {@code true} only for the lowercase {@code scim/v2} subtree
   */
  static boolean isScimProvisioningPath(String path) {
    if (path == null) {
      return false;
    }
    String normalized = path.startsWith("/") ? path.substring(1) : path;
    return normalized.equals("scim/v2") || normalized.startsWith("scim/v2/");
  }

  /**
   * Session authorization decision for non-SCIM REST paths. Package-visible for unit testing.
   *
   * <p>Admin sessions are admitted to every path (the pre-existing gate). Configuration catalog
   * reads ({@code #9067} contract, {@code #9214}): the catalog resource is Admin-or-Designer for
   * reads with Designer-only visibility filtering enforced in the sitemanage adaptor, but this
   * filter aborted every non-Admin caller with the HTML 404 page before the resource could run.
   * So a Designer session is additionally admitted to {@link #isConfigCatalogReadRequest read
   * (GET/HEAD)} catalog requests, letting the adaptor's fail-closed RBAC govern: list/export/
   * single-key reads return DEVELOPER entries only (ADMIN keys 404), and the Admin-only
   * audit/history reads still answer 403 for Designers. Writes (PUT/POST import/rollback) and
   * every other REST path stay Admin-only here, exactly as before. A {@code null} role string
   * is never admitted.
   *
   * @param fullRoleString comma-joined session roles ({@link PSRoleUtilities#getUserRoles()}),
   *     may be {@code null}
   * @param path JAX-RS path relative to the server address, may be {@code null}
   * @param method HTTP method, may be {@code null}
   * @return {@code true} when the session may proceed to the resource
   */
  static boolean isAuthorized(String fullRoleString, String path, String method) {
    if (fullRoleString == null) {
      return false;
    }
    if (fullRoleString.contains("Admin")) {
      return true;
    }
    return fullRoleString.contains("Designer") && isConfigCatalogReadRequest(path, method);
  }

  /**
   * Whether the request is a read (GET/HEAD) against the configuration catalog endpoints
   * ({@code configcatalog}, {@code #9029}). Package-visible for unit testing.
   *
   * <p>Path matching is case-sensitive, mirroring {@link #isScimProvisioningPath(String)} and
   * the case-sensitive JAX-RS resource path ({@code @Path("/configcatalog")}); a differently
   * cased path cannot dispatch to the resource, so it must not be admitted here either. Only
   * GET/HEAD qualify — PUT/POST writes stay behind the Admin gate in {@link #filter} (and the
   * adaptor's own Admin check). A {@code null} path or method never qualifies (fail-closed).
   *
   * @param path JAX-RS path relative to the server address, may be {@code null}
   * @param method HTTP method, may be {@code null}
   * @return {@code true} only for GET/HEAD requests under the lowercase {@code configcatalog}
   *     subtree
   */
  static boolean isConfigCatalogReadRequest(String path, String method) {
    if (path == null || method == null) {
      return false;
    }
    if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
      return false;
    }
    String normalized = path.startsWith("/") ? path.substring(1) : path;
    return normalized.equals("configcatalog") || normalized.startsWith("configcatalog/");
  }

  private boolean isPathAllowed(ContainerRequestContext requestContext) {
    if (requestContext.getUriInfo().getPath(true).equalsIgnoreCase("api-docs")) {
      List<String> urls = requestContext.getUriInfo().getQueryParameters().get("url");
      String url = null;

      if (urls != null) {
        url = urls.get(0);
      }

      if (url != null) {
        if (Stream.of(allowedPaths).anyMatch(url::equalsIgnoreCase)) {
          return true;
        } else {
          return false;
        }
      }
      return false;
    } else {
      return true;
    }
  }

  String get404Content(URI uri) {
    String ret = "";

    try (InputStream is =
        Thread.currentThread().getContextClassLoader().getResourceAsStream("/default-error.html")) {
      if (is != null) {
        ret = IOUtils.toString(is, StandardCharsets.UTF_8);
      }
    } catch (IOException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
    }
    return ret;
  }

  private static String[] allowedPaths = {
    // OpenAPI/Swagger endpoint moved to perc-openapi-webapp for build-time generation.
    // This decouples OpenAPI delivery from the main Rhythmyx runtime.
  };
}
