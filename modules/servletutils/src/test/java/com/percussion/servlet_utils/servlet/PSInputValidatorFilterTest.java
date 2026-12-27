/*
 * Copyright (c) 2025 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.servlet_utils.servlet;

import static com.percussion.servlet_utils.servlet.PSInputValidatorFilter.RESPONSE_ERROR_STATUS;
import static com.percussion.servlet_utils.servlet.PSInputValidatorFilter.VALIDATOR_CONFIG_RESOURCE_PROP_NAME;
import static com.percussion.servlet_utils.servlet.PSInputValidatorFilter.VALIDATOR_ENABLE_PROP_NAME;
import static com.percussion.util.PSResourceUtils.getResourcePath;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.servlet.FilterChain;
import jakarta.servlet.FilterConfig;
import jakarta.servlet.ServletContext;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.File;
import java.io.IOException;
import java.net.URL;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * @author erikserating
 * @author adamgent
 */
@ExtendWith(MockitoExtension.class)
public class PSInputValidatorFilterTest {

  private PSInputValidatorFilter filter;

  @Mock private HttpServletResponse response;

  @Mock private FilterChain filterChain;

  @Mock private FilterConfig filterConfig;

  private int responseStatus;

  /*
   * (non-Javadoc)
   *
   * @see junit.framework.TestCase#setUp()
   */
  @BeforeEach
  protected void setUp() throws Exception {
    String filePath =
        getResourcePath(
            PSInputValidatorFilterTest.class,
            "/com/percussion/servlet_utils/servlet/" + getClass().getSimpleName() + ".properties");

    URL url = new File(filePath).toURI().toURL();
    setupFilter("true", url.toExternalForm());
  }

  private void setupFilter(String enable, String customConfigPath)
      throws ServletException, IOException {
    filter = new PSInputValidatorFilter();

    // The filter reports rejection via sendError(422, ...) (it no longer
    // writes a body through getWriter()/setStatus()); capture that status.
    responseStatus = 200;
    // lenient: pass-through cases (e.g. testNoRestrict) never send the error.
    lenient()
        .doAnswer(
            invocation -> {
              responseStatus = invocation.getArgument(0);
              return null;
            })
        .when(response)
        .sendError(anyInt(), anyString());

    // Setup mock FilterConfig with ServletContext
    ServletContext mockServletContext = mock(ServletContext.class);
    when(filterConfig.getServletContext()).thenReturn(mockServletContext);

    if (enable != null) {
      when(mockServletContext.getInitParameter(VALIDATOR_ENABLE_PROP_NAME)).thenReturn(enable);
    }
    if (customConfigPath != null) {
      when(mockServletContext.getInitParameter(VALIDATOR_CONFIG_RESOURCE_PROP_NAME))
          .thenReturn(customConfigPath);
    }

    filter.init(filterConfig);
  }

  // Parameter name constants from test properties
  private static final String PARAM_TEST_NUMERIC = "testNumeric";
  private static final String PARAM_TEST_BOOLEAN = "testBool";
  private static final String PARAM_TEST_GUID = "testGuid";
  private static final String PARAM_TEST_MULTI_NO = "testNoCcNoLtGtNoQ";
  private static final String PARAM_TEST_NOLTGT = "testNoLtGt";
  private static final String PARAM_TEST_NOCC = "testNoCc";
  private static final String PARAM_TEST_NOQUOTES = "testNoQ";
  private static final String PARAM_TEST_NORESTRICT = "testNoRestrict";
  private static final String PARAM_TEST_SINGLE_REGEX = "testSingleRegex"; // [^Z]*
  private static final String PARAM_TEST_MULTI_REGEX = "testMultiRegex"; // [^X]* and [^Y]*
  private static final String PARAM_TEST_REGEX_NOLTGT = "testRegexNoLtGt"; // [^T]*

  /*
   * (non-Javadoc)
   *
   * @see junit.framework.TestCase#tearDown()
   */
  @AfterEach
  protected void tearDown() throws Exception {}

  private void assertErrorStatus() {
    assertEquals(RESPONSE_ERROR_STATUS, responseStatus, "status should be 422");
  }

  private void assertOkStatus() {
    assertEquals(200, responseStatus, "status should be 200");
  }

  @Test
  public void testRestrictToGuid() throws Exception {
    // sys_contentid is mapped to GUID in the shipped filter properties;
    // sys_folderid=334 is a bare numeric GUID and must not be flagged.
    HttpServletRequest req =
        createMockRequest("sys_contentid", "NonGuidValue", "sys_folderid", "334");

    PSInputValidatorFilter.ParamError error = filter.validateRequest(req);
    assertNotNull(error, "Non-GUID sys_contentid value should be rejected");
    assertEquals("sys_contentid", error.getParameterName());
    assertFalse(error.isIllegalParameterName());

    filter.doFilter(req, response, filterChain);
    assertErrorStatus();
    verify(filterChain, never()).doFilter(any(), any());
  }

  @Test
  public void testEmptyGuidParamAllowed() throws Exception {
    // Legacy flows submit optional ID params empty (sys_folderid=, sys_siteid=);
    // empty means absent and must not be rejected, while a non-empty malformed
    // GUID in the same request is still flagged.
    HttpServletRequest req = createMockRequest("sys_folderid", "", "sys_siteid", "");
    assertNull(filter.validateRequest(req), "Empty GUID parameters should pass validation");
    filter.doFilter(req, response, filterChain);
    assertOkStatus();
    verify(filterChain).doFilter(any(), any());

    HttpServletRequest badReq = createMockRequest("sys_folderid", "", "sys_contentid", "bad-id!");
    PSInputValidatorFilter.ParamError error = filter.validateRequest(badReq);
    assertNotNull(error, "Malformed non-empty GUID should still be rejected");
    assertEquals("sys_contentid", error.getParameterName());
  }

  @Test
  public void testNoRestrict() throws Exception {
    HttpServletRequest req = createMockRequest(PARAM_TEST_NORESTRICT, "NonGuidValue <");

    assertNull(
        filter.validateRequest(req),
        "Parameter with no restriction should pass even with otherwise-illegal value");
    filter.doFilter(req, response, filterChain);
    assertOkStatus();
    verify(filterChain).doFilter(any(), any());
  }

  @Test
  public void testInvalidParamNameRemoval() throws Exception {
    HttpServletRequest req =
        createMockRequest("<script>alert('')</script>", "NonGuidValue", "sys_folderid", "334");

    PSInputValidatorFilter.ParamError error = filter.validateRequest(req);
    assertNotNull(error, "Parameter with illegal name should be rejected");
    assertEquals("<script>alert('')</script>", error.getParameterName());
    assertTrue(error.isIllegalParameterName());

    filter.doFilter(req, response, filterChain);
    assertErrorStatus();
    verify(filterChain, never()).doFilter(any(), any());
  }

  //
  @Test
  public void testNoControlChars() throws Exception {
    // If this test fails then the custom property files
    // is probably not loading.

    HttpServletRequest req = createMockRequest(PARAM_TEST_NOCC, "\u0000NonGuidValue");

    PSInputValidatorFilter.ParamError error = filter.validateRequest(req);
    assertNotNull(error, "Control character in restricted parameter should be rejected");
    assertEquals(PARAM_TEST_NOCC, error.getParameterName());

    filter.doFilter(req, response, filterChain);
    assertErrorStatus();
    verify(filterChain, never()).doFilter(any(), any());
  }

  private HttpServletRequest createMockRequest(String... params) {
    // Production validation reads getParameterMap() only; stubbing
    // getParameterNames()/getParameter() (as the old @Disabled harness did)
    // left the map null and NPE'd inside validateRequest.
    Map<String, String[]> paramMap = new LinkedHashMap<>();
    for (int i = 0; i < (params.length - 1); i += 2) {
      paramMap.put(params[i], new String[] {params[i + 1]});
    }

    HttpServletRequest request = mock(HttpServletRequest.class);
    when(request.getParameterMap()).thenReturn(paramMap);
    return request;
  }
}
