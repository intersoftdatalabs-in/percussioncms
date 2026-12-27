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

package com.percussion.category.web.service;

import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.StringUtils.removeEnd;
import static org.apache.commons.lang3.StringUtils.removeStart;
import static org.apache.commons.lang3.Validate.isTrue;
import static org.apache.commons.lang3.Validate.notEmpty;

import com.percussion.category.data.PSCategory;
import com.percussion.share.test.PSRestTestCase;
import com.percussion.system.utils.IPSHtmlParameters;
import jakarta.ws.rs.client.Client;
import jakarta.ws.rs.client.ClientBuilder;
import jakarta.ws.rs.client.ClientRequestContext;
import jakarta.ws.rs.client.ClientRequestFilter;
import jakarta.ws.rs.client.Entity;
import jakarta.ws.rs.client.WebTarget;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.xml.bind.DatatypeConverter;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/** Jersey REST client for integration testing. */
public class PSJerseyRestClient {

  private static final Logger log = LogManager.getLogger(PSJerseyRestClient.class);
  private static String baseUrl;

  private static Client client;
  private static WebTarget webTarget;

  /**
   * Lazily creates the JAX-RS client so class loading (for example to use {@link #concatPath} or
   * the auth filter in unit tests) does not require a JAX-RS provider on the classpath.
   */
  private static synchronized Client getClient() {
    if (client == null) {
      client = ClientBuilder.newClient();
    }
    return client;
  }

  static {
    if (baseUrl == null) {
      var cactusProps = new Properties();
      try (InputStream stream = PSRestTestCase.class.getResourceAsStream("/cactus.properties")) {
        if (stream == null) throw new RuntimeException("Cannot find cactus.properties");
        cactusProps.load(stream);
        baseUrl = cactusProps.getProperty("cactus.contextURL");
      } catch (IOException e) {
        log.error("IO exception occurred during getting the cactus properties!", e);
      }
    }
  }

  public PSCategory getData(String path) {
    webTarget = getClient().target(path);
    var response =
        webTarget
            .request(MediaType.APPLICATION_JSON_TYPE)
            .header(IPSHtmlParameters.SYS_USE_BASIC_AUTH, Boolean.TRUE)
            .get(PSCategory.class);

    System.out.println("Output from Server .... \n");
    System.out.println(response);

    return response;
  }

  public PSCategory postData(String path, PSCategory data) {
    webTarget = getClient().target(path);
    var response =
        webTarget
            .request(MediaType.APPLICATION_JSON_TYPE)
            .header(IPSHtmlParameters.SYS_USE_BASIC_AUTH, Boolean.TRUE)
            .post(Entity.entity(data, MediaType.APPLICATION_JSON_TYPE), PSCategory.class);

    System.out.println("Output from Server .... \n");
    System.out.println(response);

    return response;
  }

  public String concatPath(String start, String... end) {
    isTrue(isNotBlank(start), "start cannot be blank");
    notEmpty(end, "Must have end paths.");
    var path = start;
    for (var p : end) {
      path = removeEnd(path, "/") + "/" + removeStart(p, "/");
    }
    return baseUrl + path;
  }

  public void login(String userName, String password) {
    var authFilter = new HTTPBasicAuthFilter(userName, password);
    getClient().register(authFilter);
  }

  public static class HTTPBasicAuthFilter implements ClientRequestFilter {

    private final String user;
    private final String password;

    public HTTPBasicAuthFilter(String user, String password) {
      this.user = user;
      this.password = password;
    }

    @Override
    public void filter(ClientRequestContext requestContext) throws IOException {
      MultivaluedMap<String, Object> headers = requestContext.getHeaders();
      final String basicAuthentication = getBasicAuthentication();
      headers.add("Authorization", basicAuthentication);
    }

    private String getBasicAuthentication() {
      var token = this.user + ":" + this.password;
      return "BASIC " + DatatypeConverter.printBase64Binary(token.getBytes(StandardCharsets.UTF_8));
    }
  }
}
