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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.extension.IPSExtensionDef;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.extension.IPSUdfProcessor;
import com.percussion.extension.PSExtensionRef;
import com.percussion.server.IPSRequestContext;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Characterization pins for the issue-8616 behavior-preserving extraction of {@code
 * PSPipelineUdfRegistry.requestContextProxy}: every dispatched IPSRequestContext accessor and
 * default branch must stay identical for extension-backed UDF invocations.
 */
@DisplayName("Pipeline UDF request-context proxy edge cases (#8616)")
class PSPipelineUdfRegistryProxyEdgeTest {

  @BeforeEach
  @AfterEach
  void clearRegistry() {
    PSPipelineUdfRegistry.clear();
  }

  @Test
  @DisplayName("extension UDF proxy dispatches params, cookies, headers, user context, roles, and Object methods")
  void proxyDispatchesAllAccessors() throws Throwable {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("edgeprobe");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/edgeprobe");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("proxy probe");
    when(def.getRuntimeParameterNames()).thenReturn(List.<String>of().iterator());
    AtomicReference<IPSRequestContext> captured = new AtomicReference<>();
    IPSUdfProcessor processor = mock(IPSUdfProcessor.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    when(manager.prepareExtension(eq(ref), eq(null))).thenReturn(processor);
    when(processor.processUdf(any(Object[].class), any(IPSRequestContext.class)))
        .thenAnswer(
            invocation -> {
              captured.set(invocation.getArgument(1));
              return "ok";
            });

    PSPipelineUdfRegistry.discover(manager);
    PipelineExecuteRequest request = PipelineExecuteRequest.empty();
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("user", "nate");
    params.put("multi", List.of("a", "b"));
    params.put("arr", new String[] {"x", "y"});
    params.put("scalar", "one");
    request.setParams(params);
    Map<String, Object> headers = new LinkedHashMap<>();
    headers.put("X-Test", "yes");
    headers.put("Accept", "application/json");
    request.setHeaders(headers);
    request.setCookies(new LinkedHashMap<>(Map.of("sid", "cookie-1")));
    request.setUserContext(
        new LinkedHashMap<>(Map.of("name", "nate", "roles", Arrays.asList("Admin", null, "Editor"))));

    Object result =
        PSPipelineMappingEvaluator.applyTransform(
            "edgeprobe", List.of(), null, Map.of(), request);
    assertEquals("ok", result);

    IPSRequestContext ctx = captured.get();
    assertNotNull(ctx);
    assertEquals("nate", ctx.getParameter("USER"));
    assertEquals("fallback", ctx.getParameter("missing", "fallback"));
    assertNull(ctx.getParameter("missing"));
    assertEquals("nate", ctx.getParameterObject("user"));
    assertEquals("fallback", ctx.getParameterObject("missing", "fallback"));
    assertNull(ctx.getParameterObject("missing"));
    assertEquals(params, ctx.getParameters());
    assertArrayEquals(new Object[] {"a", "b"}, ctx.getParameterList("multi"));
    assertArrayEquals(new Object[] {"x", "y"}, ctx.getParameterList("arr"));
    assertArrayEquals(new Object[] {"one"}, ctx.getParameterList("scalar"));
    assertNull(ctx.getParameterList("missing"));
    assertEquals("cookie-1", ctx.getRequestCookie("SID"));
    assertEquals("cookie-fallback", ctx.getRequestCookie("missing", "cookie-fallback"));
    assertNull(ctx.getRequestCookie("missing"));
    assertEquals(
        List.of("X-Test", "Accept"), Collections.list(ctx.getHeaders()));
    assertEquals("yes", ctx.getCgiVariable("HTTP_X_TEST"));
    Method cgiVariable = IPSRequestContext.class.getMethod("getCgiVariable", String.class);
    assertNull(Proxy.getInvocationHandler(ctx).invoke(ctx, cgiVariable, null));
    assertEquals("nate", ctx.getUserName());
    assertEquals("en-us", ctx.getUserLocale());
    assertEquals(List.of("Admin", "Editor"), ctx.getRoles());
    assertFalse(ctx.isTraceEnabled());
    assertEquals("PSPipelineRequestMappingContext", ctx.toString());
    assertEquals(System.identityHashCode(ctx), ctx.hashCode());
    assertTrue(ctx.equals(ctx));
    assertFalse(ctx.equals("other"));
    assertFalse(ctx.equals(null));
    assertNull(ctx.getServerHostAddress());
    assertEquals(0, ctx.getServerListenerPort());
    assertFalse(ctx.hasMultiValuesForAnyParameter());
  }

  @Test
  @DisplayName("proxy roles fall back to empty list and scalar values")
  void proxyRolesFallbackAndScalar() throws Exception {
    IPSExtensionManager manager = mock(IPSExtensionManager.class);
    PSExtensionRef ref = mock(PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("roleprobe");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/roleprobe");
    IPSExtensionDef def = mock(IPSExtensionDef.class);
    when(def.getRuntimeParameterNames()).thenReturn(List.<String>of().iterator());
    AtomicReference<IPSRequestContext> captured = new AtomicReference<>();
    IPSUdfProcessor processor = mock(IPSUdfProcessor.class);
    when(manager.getExtensionNames(eq(null), eq(null), eq(IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(List.<PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    when(manager.prepareExtension(eq(ref), eq(null))).thenReturn(processor);
    when(processor.processUdf(any(Object[].class), any(IPSRequestContext.class)))
        .thenAnswer(
            invocation -> {
              captured.set(invocation.getArgument(1));
              return "ok";
            });

    PSPipelineUdfRegistry.discover(manager);
    PipelineExecuteRequest request = PipelineExecuteRequest.empty();
    request.setParams(new LinkedHashMap<>(Map.of()));
    PSPipelineMappingEvaluator.applyTransform("roleprobe", new ArrayList<>(), null, Map.of(), request);
    assertTrue(captured.get().getRoles().isEmpty());

    request.setUserContext(new LinkedHashMap<>(Map.of("roles", "Admin")));
    PSPipelineMappingEvaluator.applyTransform("roleprobe", new ArrayList<>(), null, Map.of(), request);
    assertEquals(List.of("Admin"), captured.get().getRoles());
  }
}
