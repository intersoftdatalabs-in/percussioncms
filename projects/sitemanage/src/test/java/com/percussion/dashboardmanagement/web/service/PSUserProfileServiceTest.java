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
package com.percussion.dashboardmanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.dashboardmanagement.data.PSUserProfile;
import com.percussion.dashboardmanagement.service.impl.PSUserProfileService;
import com.percussion.share.test.PSDataServiceRestClient;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the disabled live-server integration test was replaced with hermetic tests
 * of the production {@link PSUserProfileService} contract plus loopback REST-client GET/POST path
 * and JAXB XML coverage for the user-profile endpoints.
 */
public class PSUserProfileServiceTest {

  private record RecordedRequest(String method, String uri, String body) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private volatile String responseBody = "";

  @BeforeEach
  void startServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          String body =
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          requests.add(
              new RecordedRequest(
                  exchange.getRequestMethod(), exchange.getRequestURI().toString(), body));
          byte[] payload = responseBody.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, payload.length == 0 ? -1 : payload.length);
          if (payload.length > 0) {
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(payload);
            }
          } else {
            exchange.close();
          }
        });
    server.start();
    baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  @AfterEach
  void stopServer() {
    server.stop(0);
  }

  @Test
  public void save_returnsTheSameProfile() throws Exception {
    var service = new PSUserProfileService();
    var profile = new PSUserProfile();
    profile.setUserName("alice");

    assertSame(profile, service.save(profile));
  }

  @Test
  public void findAndLoad_returnProfileForRequestedUserName() throws Exception {
    var service = new PSUserProfileService();

    PSUserProfile found = service.find("alice");
    PSUserProfile loaded = service.load("bob");

    assertNotNull(found);
    assertEquals("alice", found.getUserName());
    assertEquals("bob", loaded.getUserName());
  }

  @Test
  public void findAllDeleteAndValidate_areNotSupported() {
    var service = new PSUserProfileService();

    assertThrows(UnsupportedOperationException.class, service::findAll);
    assertThrows(UnsupportedOperationException.class, () -> service.delete("id"));
    assertThrows(UnsupportedOperationException.class, () -> service.validate(new PSUserProfile()));
  }

  @Test
  public void testGet_requestsUserScopedPathAndParsesXml() throws Exception {
    responseBody = "<UserProfile><userName>test</userName></UserProfile>";
    var restClient = new UserProfileRestClient(baseUrl);

    PSUserProfile profile = restClient.get("test");

    assertNotNull(profile);
    assertEquals("test", profile.getUserName());
    assertEquals(
        "/Rhythmyx/services/dashboardmanagement/userprofile/user/test", requests.get(0).uri());
  }

  @Test
  public void testSave_postsProfileXmlToCollectionPath() throws Exception {
    responseBody = "<UserProfile><userName>test2</userName></UserProfile>";
    var restClient = new UserProfileRestClient(baseUrl);
    var profile = new PSUserProfile();
    profile.setUserName("test2");

    PSUserProfile saved = restClient.save(profile);

    assertNotNull(saved);
    assertEquals("test2", saved.getUserName());
    assertEquals(
        "/Rhythmyx/services/dashboardmanagement/userprofile/", requests.get(0).uri());
    assertEquals("POST", requests.get(0).method());
    assertTrue(requests.get(0).body().contains("test2"));
  }

  public static class UserProfileRestClient extends PSDataServiceRestClient<PSUserProfile> {
    public UserProfileRestClient(String url) {
      super(PSUserProfile.class, url, "/Rhythmyx/services/dashboardmanagement/userprofile/");
    }

    @Override
    protected String getGetPath(String id) {
      return getPath() + "user/" + id;
    }
  }
}
